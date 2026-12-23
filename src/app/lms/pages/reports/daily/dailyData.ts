// Daily Report — the data layer.
//
// Two reads give everything:
//   - the course payload the Course Report reads (`fetchReportPayload`): the
//     roster with every student's stored answers, every We Do / You Do
//     exercise, and every I Do file with its slide quizzes (MCQs);
//   - `/slide-exercises/course/:id/report`: the slide exercises and who ran
//     which of their questions on which day.
// The report itself is a pure function of those two, a date range and a
// Phase / Batch pick.
//
// What a date range takes in ("conducted"):
//   - a We Do / You Do exercise with a schedule: its start day is in the range;
//   - anything without a schedule (an exercise with no dates, a slide
//     exercise, a slide quiz): a student worked on it on a day in the range.
//     The Program Calendar's day plan is drawn in the browser and stored
//     nowhere, so it cannot date them.
// What counts as done: everything the student has stored on it, up to now.
// A slide exercise is not marked: a question the student ran is "attended",
// and that counts as both submitted and solved.
// A student's own figures (the Students table, the Student-wise sheet) count
// only the items that student attended — submitted at least one question in,
// Submit Exercise or not: two exercises of 10 attended = 20 questions,
// whatever else ran in the range.
//
// The We Do / You Do counts come from `getStudentQuestionsBreakdown`, the
// function behind the Course Report's question table, so "submitted" and
// "solved" here are what that table shows.

import axios from "axios";
import { API_ORIGIN } from "@/lib/apiBase";
import { getStudentQuestionsBreakdown } from "@/app/lms/pages/courses/liveDashboard/utils/computeStudentMarks";
import { fetchReportPayload, liveBatches, type ExerciseView } from "@/app/lms/pages/courses/courseReport/reportApi";
import { phaseOrdinal } from "@/lib/phaseGroups";
import {
  appliesTo, batchLabel, collectExercises, collectStudents,
  type ReportStudent,
} from "@/app/lms/pages/courses/courseReport/reportData";

type Loose = Record<string, any>;

// ─── Sections ───────────────────────────────────────────────────────────────

export type DailySection = "idoEx" | "idoMcq" | "weDo" | "youDo";

export interface SectionInfo {
  key: DailySection;
  label: string;
  /** Column prefix on the printed sheet ("I Do Ex Questions"). */
  short: string;
  /** A stored answer ("Submitted"; "Answered" for a quiz, "Attended" for a slide exercise). */
  submitted: string;
  /** A fully right answer ("Solved"; "Correct" for a quiz; a slide exercise only knows "Attended"). */
  solved: string;
  /** One item of the section, for the item list. */
  noun: string;
}

export const SECTIONS: SectionInfo[] = [
  { key: "idoEx", label: "I Do Exercises", short: "I Do Ex", submitted: "Attended", solved: "Attended", noun: "Slide exercise" },
  { key: "idoMcq", label: "I Do MCQs", short: "I Do MCQ", submitted: "Answered", solved: "Correct", noun: "Slide quiz" },
  { key: "weDo", label: "We Do", short: "We Do", submitted: "Submitted", solved: "Solved", noun: "We Do" },
  { key: "youDo", label: "You Do", short: "You Do", submitted: "Submitted", solved: "Solved", noun: "You Do" },
];

export const SECTION_BY_KEY = Object.fromEntries(SECTIONS.map((s) => [s.key, s])) as Record<DailySection, SectionInfo>;

// ─── Model ──────────────────────────────────────────────────────────────────

export interface Progress {
  submitted: number;
  solved: number;
  /** When each answer was stored (ms): what dates an unscheduled item. */
  times: number[];
}

export interface DailyItem {
  key: string;
  section: DailySection;
  /** The exercise's name, or the file's for a slide exercise / quiz. */
  name: string;
  /** The course's activity name ("Practical"), or where on the file ("Slide 2"). */
  detail: string;
  location: string;
  /** The module it sits under, and that module's id (its title when it has
   *  none) — what the Course Report's Module report groups by. */
  module?: string;
  moduleId?: string;
  questions: number;
  /** When a We Do / You Do exercise opens (ms); null when it has no schedule. */
  scheduledAt: number | null;
  /** The batches it is set for; null when every batch has it. */
  batchIds: Set<string> | null;
  /** Its module's phase, lower-cased ("phase ii"): the work of that phase's
   *  batches. "" = every batch's (a course whose modules have no phases). */
  phase: string;
  /** Each student's stored work on it, by student id (absent = nothing). */
  progress: Map<string, Progress>;
  /** Syllabus order within its section. */
  order: number;
}

/** A batch for the filters: its own name ("Batch I") and its phase
 *  ("Phase II"; "" in a course that runs in no phases). */
export interface BatchOption { id: string; name: string; phase: string }

export interface DailyModel {
  courseId: string;
  courseName: string;
  students: ReportStudent[];
  batches: BatchOption[];
  /** Every batch's phase, lower-cased, by batch id (archived ones too). */
  phaseByBatch: Map<string, string>;
  items: DailyItem[];
  /** False when the slide exercises could not be read (an older server). */
  slideExercisesRead: boolean;
  loadedAt: number;
}

// ─── Small helpers ──────────────────────────────────────────────────────────

const idOf = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object") {
    const o = v as Loose;
    if (typeof o.$oid === "string") return o.$oid;
    if (o._id != null) return idOf(o._id);
  }
  return String(v);
};

const text = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  if (Array.isArray(v)) return v.map(text).filter(Boolean).join(" ");
  if (typeof v === "object") return text((v as Loose).value ?? (v as Loose).text ?? "");
  return String(v);
};

const timeOf = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const t = typeof v === "number" ? v : Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
};

const authHeaders = (): Record<string, string> => {
  const token = typeof window === "undefined" ? null : localStorage.getItem("smartcliff_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

type FileKind = "ppt" | "pdf" | "word" | "video" | "";

const kindOf = (file: Loose): FileKind => {
  const s = [file?.fileType, file?.type, file?.mimeType, file?.fileName, file?.fileUrl, file?.url]
    .filter((v) => typeof v === "string")
    .join(" ")
    .toLowerCase();
  if (/\.(pptx?|ppsx?|odp)\b|powerpoint|presentation|\bppt\b/.test(s)) return "ppt";
  if (/\.pdf\b|\bpdf\b/.test(s)) return "pdf";
  if (/\.(docx?|odt|rtf)\b|msword|wordprocessing|\bword\b|\bdocx?\b/.test(s)) return "word";
  if (/\.(mp4|webm|mov|m4v|mkv|avi)\b|\bvideo\b/.test(s)) return "video";
  return "";
};

/** "Slide 2", "Page 3", "1:05" — where on the file. */
const placeLabel = (kind: FileKind, position: number) =>
  kind === "video" ? clock(position) : position > 0 ? `${kind === "ppt" ? "Slide" : "Page"} ${position}` : "Quiz";

/** Course Setup › PPT / PDF / Video / Word: MCQ on unless turned off,
 *  Exercise off unless turned on (as the student's viewer reads them). */
const toolsFor = (course: Loose, kind: FileKind) => {
  const cfg = kind ? (course?.resourcesType?.iDo?.[kind] as { mcq?: boolean; exercise?: boolean } | undefined) : undefined;
  return { mcq: cfg?.mcq !== false, exercise: cfg?.exercise === true };
};

/** Hidden from students (Course Resources ⋮ Hide): a hidden folder hides
 *  everything in it. */
const hidden = (x: Loose | null | undefined) => x?.fileSettings?.showToStudents === false;

/** An exercise held back by an approval workflow, or hidden from students by
 *  the trainer (assessment card ⋮ Hide), is not shown to students. */
export const visibleToStudents = (exercise: Loose) => {
  if (exercise?.hiddenFromStudents === true || exercise?.hiddenFromStudents === "true") return false;
  const wf = exercise?.approvalWorkflow;
  return !wf?.steps?.length || !!wf.studentVisible;
};

// ─── Reads ──────────────────────────────────────────────────────────────────

export interface SlideReport { exercises: Loose[]; attempts: Loose[] }

export async function fetchSlideReport(courseId: string): Promise<SlideReport | null> {
  try {
    const res = await axios.get(`${API_ORIGIN}/slide-exercises/course/${courseId}/report`, { headers: authHeaders() });
    const d = res.data?.data;
    return {
      exercises: Array.isArray(d?.exercises) ? d.exercises : [],
      attempts: Array.isArray(d?.attempts) ? d.attempts : [],
    };
  } catch {
    return null;
  }
}

/** A course's phases in order (Phase I, II, …): those its service mapping
 *  configures (`phaseNames`, on the full read), then any a batch or a module
 *  names. Empty for a course that runs in none. */
const phaseList = (...lists: unknown[][]): string[] => {
  const seen = new Map<string, string>();
  for (const list of lists) {
    for (const v of list) {
      const n = text(v);
      if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
    }
  }
  return [...seen.values()]
    .map((name, i) => ({ name, i }))
    .sort((a, b) => phaseOrdinal(a.name) - phaseOrdinal(b.name) || a.i - b.i)
    .map((p) => p.name);
};

/** A batch's phase. One without a phase, in a course that has phases, is
 *  the first phase's — as the Course Report and the course sidebars file it. */
const phaseOfBatch = (b: Loose, phases: string[]) => text(b?.phase) || phases[0] || "";

const batchOptions = (course: Loose | null | undefined, modulePhases: string[] = []): BatchOption[] => {
  const all = ((course?.batchAndParticipants || []) as Loose[]).filter(Boolean);
  const phases = phaseList((course?.phaseNames || []) as unknown[], all.map((b) => b?.phase), modulePhases);
  return liveBatches(course).map((b) => ({
    id: idOf(b._id),
    name: text(b.batchName) || batchLabel(b) || "Batch",
    phase: phaseOfBatch(b, phases),
  }));
};

/** The phases the batches run in, in order — the Phase filter's choices. */
export const phasesOf = (batches: BatchOption[]): string[] =>
  phaseList(batches.map((b) => b.phase));

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The batch names in a phase ("" = every phase), Phase I's first — the
 *  Batch filter's choices. "Batch I" stands for every phase's Batch I. */
export const batchNamesIn = (batches: BatchOption[], phase: string): string[] => {
  const order = phasesOf(batches).map((p) => p.toLowerCase());
  const names: string[] = [];
  [...batches]
    .filter((b) => !phase || sameName(b.phase, phase))
    .sort((a, b) => order.indexOf(a.phase.toLowerCase()) - order.indexOf(b.phase.toLowerCase()))
    .forEach((b) => { if (!names.some((n) => sameName(n, b.name))) names.push(b.name); });
  return names;
};

/** The Phase / Batch pick. Both "" = the whole course. */
export interface BatchScope { phase: string; batch: string }

/** The batches a pick takes in: Phase II + All = Phase II's batches;
 *  All + Batch I = every phase's Batch I; null = every batch. */
export const pickedBatches = (batches: BatchOption[], scope: BatchScope): Set<string> | null =>
  scope.phase || scope.batch
    ? new Set(batches
      .filter((b) => (!scope.phase || sameName(b.phase, scope.phase)) && (!scope.batch || sameName(b.name, scope.batch)))
      .map((b) => b.id))
    : null;

/** The course's batches, from the light roster read — for the Batch filter
 *  before the report is generated. */
export async function fetchBatchOptions(courseId: string): Promise<BatchOption[]> {
  const res = await axios.get(`${API_ORIGIN}/getAll/courses-data/${courseId}`, {
    params: { roster: "1" },
    headers: authHeaders(),
  });
  return batchOptions(res.data?.data);
}

export async function loadDailyModel(courseId: string): Promise<DailyModel> {
  const [payload, slide] = await Promise.all([
    fetchReportPayload(courseId, { tabs: ["I_Do", "We_Do", "You_Do"] }),
    fetchSlideReport(courseId),
  ]);
  const { course, views } = payload;
  const students = collectStudents(course);
  const items = [
    ...slideExerciseItems(course, views, students, slide),
    ...slideQuizItems(courseId, course, views, students),
    ...exerciseItems(courseId, views, students),
  ];
  const { phaseByBatch, modulePhases } = settlePhases(course, views, items);

  return {
    courseId,
    courseName: text(course?.courseName) || "Course",
    students,
    batches: batchOptions(course, modulePhases),
    phaseByBatch,
    items,
    slideExercisesRead: slide !== null,
    loadedAt: Date.now(),
  };
}

/** Phases: a module of Phase II is the work of Phase II's batches — once
 *  the course files its modules under phases (a module without one sits
 *  under the first phase, as the sidebars show it). A phase no batch runs
 *  in scopes nothing: its items stay everyone's rather than vanish. Sets
 *  each item's `phase` to that (lower-cased) and returns every batch's
 *  phase, lower-cased, by batch id. */
export function settlePhases(
  course: Loose,
  views: ExerciseView[],
  items: { phase: string }[],
): { phaseByBatch: Map<string, string>; modulePhases: string[] } {
  const modulePhases = views.flatMap((v) => ((v.data?.modules || []) as Loose[]).map((m) => text(m?.phase)));
  const allBatches = ((course?.batchAndParticipants || []) as Loose[]).filter(Boolean);
  const phases = phaseList((course?.phaseNames || []) as unknown[], allBatches.map((b) => b?.phase), modulePhases);
  const phaseByBatch = new Map(allBatches.map((b) => [idOf(b._id), phaseOfBatch(b, phases).toLowerCase()]));
  const batchPhases = new Set([...phaseByBatch.values()].filter(Boolean));
  const modulesPhased = modulePhases.some(Boolean);
  for (const item of items) {
    const p = modulesPhased ? (item.phase || phases[0] || "").toLowerCase() : "";
    item.phase = batchPhases.has(p) ? p : "";
  }
  return { phaseByBatch, modulePhases };
}

// ─── We Do / You Do ─────────────────────────────────────────────────────────

function exerciseItems(courseId: string, views: ExerciseView[], students: ReportStudent[]): DailyItem[] {
  return collectExercises(views)
    .filter((ex) => visibleToStudents(ex.raw))
    .map((ex, order): DailyItem => {
      const progress = new Map<string, Progress>();
      for (const st of students) {
        if (!appliesTo(ex, st)) continue;
        const rows = getStudentQuestionsBreakdown({
          courseData: ex.mini,
          courseId,
          exerciseId: ex.id,
          participant: st.participant,
        });
        const p: Progress = { submitted: 0, solved: 0, times: [] };
        for (const r of rows) {
          if (r.status !== "submitted" && r.status !== "evaluated") continue;
          p.submitted += 1;
          if (r.correct) p.solved += 1;
          const t = timeOf(r.submittedAt);
          if (t != null) p.times.push(t);
        }
        if (p.submitted) progress.set(st.id, p);
      }
      return {
        key: `ex:${ex.id}`,
        section: ex.section === "We_Do" ? "weDo" : "youDo",
        name: ex.name,
        detail: ex.activity,
        location: ex.location,
        module: ex.module,
        moduleId: ex.moduleId,
        questions: ex.questionCount,
        scheduledAt: timeOf(ex.startDate),
        batchIds: ex.batchIds,
        phase: ex.phase,
        progress,
        order,
      };
    });
}

// ─── I Do files ─────────────────────────────────────────────────────────────

interface FileHit {
  fileId: string;
  file: Loose;
  tab: string;
  kind: FileKind;
  location: string;
  module: string;
  moduleId: string;
  batchIds: Set<string> | null;
  /** The module's phase ("" = none). */
  phase: string;
  order: number;
}

/** Every file students can open, in syllabus order, as the batches see them
 *  (one view per batch when the material differs per batch). Walks the same
 *  levels the Course Report does. */
function collectFiles(views: ExerciseView[]): Map<string, FileHit> {
  const byId = new Map<string, FileHit>();
  for (const view of views) {
    const data = view.data;
    if (!data || !Array.isArray(data.modules)) continue;
    let nodeSeq = 0;
    const walk = (container: Loose, visit: (file: Loose) => void) => {
      for (const f of (container.files || []) as Loose[]) if (f && typeof f === "object" && !hidden(f)) visit(f);
      for (const key of ["folders", "subfolders"]) {
        for (const folder of (container[key] || []) as Loose[]) {
          if (folder && typeof folder === "object" && !hidden(folder)) walk(folder, visit);
        }
      }
    };
    const take = (pedagogy: Loose | undefined, location: string, phase: string, module: { title: string; id: string }) => {
      nodeSeq += 1;
      if (!pedagogy) return;
      let pos = 0;
      for (const tab of ["I_Do", "We_Do", "You_Do"]) {
        const map = pedagogy[tab];
        if (!map || typeof map !== "object") continue;
        for (const container of Object.values(map as Loose)) {
          if (!container || typeof container !== "object" || Array.isArray(container)) continue;
          walk(container as Loose, (file) => {
            pos += 1;
            const fileId = idOf(file._id);
            if (!fileId) return;
            const known = byId.get(fileId);
            if (known) {
              if (known.batchIds && view.batchIds) view.batchIds.forEach((b) => known.batchIds!.add(b));
              else known.batchIds = null;
              return;
            }
            byId.set(fileId, {
              fileId,
              file,
              tab,
              kind: kindOf(file),
              location,
              module: module.title,
              moduleId: module.id,
              batchIds: view.batchIds ? new Set(view.batchIds) : null,
              phase,
              order: nodeSeq * 1e5 + pos,
            });
          });
        }
      }
    };
    for (const mod of data.modules as Loose[]) {
      const module = text(mod?.title);
      const phase = text(mod?.phase);
      const own = { title: module, id: idOf(mod?._id) || module };
      take(mod?.pedagogy, module, phase, own);
      const topicsUnder = (topics: Loose[] | undefined, subModule: string) => {
        for (const topic of topics || []) {
          const topicName = text(topic?.title);
          take(topic?.pedagogy, [module, subModule, topicName].filter(Boolean).join(" › "), phase, own);
          for (const st of topic?.subTopics || []) {
            take(st?.pedagogy, [module, subModule, topicName, text(st?.title)].filter(Boolean).join(" › "), phase, own);
          }
        }
      };
      topicsUnder(mod?.topics, "");
      for (const sub of mod?.subModules || []) {
        const subModule = text(sub?.title);
        take(sub?.pedagogy, [module, subModule].filter(Boolean).join(" › "), phase, own);
        topicsUnder(sub?.topics, subModule);
      }
    }
  }
  return byId;
}

const fileName = (hit: FileHit, fallback = "") =>
  text(hit.file.fileName) || text(hit.file.name) || fallback || "Untitled file";

/** A student's course record (answers live under it). */
const courseRecord = (st: ReportStudent, courseId: string): Loose | undefined =>
  ((st.participant?.user?.courses || []) as Loose[]).find((c) => idOf(c?.courseId) === courseId);

/** Slide quizzes: one item per slide / page / moment that has quiz questions. */
export function slideQuizItems(courseId: string, course: Loose, views: ExerciseView[], students: ReportStudent[]): DailyItem[] {
  const files = [...collectFiles(views).values()].sort((a, b) => a.order - b.order);
  const records = new Map(students.map((st) => [st.id, courseRecord(st, courseId)]));
  const items: DailyItem[] = [];
  for (const hit of files) {
    if (!toolsFor(course, hit.kind).mcq) continue;
    const mcqs = ((hit.file.mcqQuestions || []) as Loose[]).filter((q) => q && q.isActive !== false && idOf(q._id));
    if (!mcqs.length) continue;
    // Grouped by where they pop up (the same position the server keeps
    // progress by: page number, else the video second).
    const byPlace = new Map<number, Set<string>>();
    for (const q of mcqs) {
      const raw = q.pageNumber || q.videoTimestamp || q.timestamp || 0;
      const at = typeof raw === "number" ? Math.round(raw) : parseInt(String(raw), 10) || 0;
      if (!byPlace.has(at)) byPlace.set(at, new Set());
      byPlace.get(at)!.add(idOf(q._id));
    }
    for (const [at, ids] of [...byPlace.entries()].sort((a, b) => a[0] - b[0])) {
      const progress = new Map<string, Progress>();
      for (const st of students) {
        if (hit.batchIds && !st.batchIds.some((b) => hit.batchIds!.has(b))) continue;
        const stored = records.get(st.id)?.answers?.[hit.tab]?.[hit.fileId];
        const list = stored && typeof stored === "object" && !Array.isArray(stored) && Array.isArray(stored.answers)
          ? (stored.answers as Loose[])
          : [];
        // The latest answer to each question counts (as the student's
        // activity report reads them); every answer dates the work.
        const latest = new Map<string, Loose>();
        const times: number[] = [];
        for (const r of list) {
          const qid = idOf(r?.questionId);
          if (!qid || !ids.has(qid)) continue;
          const t = timeOf(r?.submittedAt);
          if (t != null) times.push(t);
          const prev = latest.get(qid);
          if (!prev || (t ?? 0) >= (timeOf(prev.submittedAt) ?? 0)) latest.set(qid, r);
        }
        if (!latest.size) continue;
        progress.set(st.id, {
          submitted: latest.size,
          solved: [...latest.values()].filter((r) => r?.isCorrect === true).length,
          times,
        });
      }
      items.push({
        key: `mcq:${hit.fileId}:${at}`,
        section: "idoMcq",
        name: fileName(hit),
        detail: placeLabel(hit.kind, at),
        location: hit.location,
        module: hit.module,
        moduleId: hit.moduleId,
        questions: ids.size,
        scheduledAt: null,
        batchIds: hit.batchIds,
        phase: hit.phase,
        progress,
        order: hit.order * 1e4 + at,
      });
    }
  }
  return items;
}

/** Slide exercises: one item per slide exercise still on a file students can
 *  open, in a course whose Course Setup turns exercises on for that file type. */
export function slideExerciseItems(course: Loose, views: ExerciseView[], students: ReportStudent[], slide: SlideReport | null): DailyItem[] {
  if (!slide || !slide.exercises.length) return [];
  const files = collectFiles(views);
  // attempts: exercise → student → question → the times they worked on it
  const byExercise = new Map<string, Map<string, Map<string, number[]>>>();
  for (const a of slide.attempts) {
    const ex = idOf(a?.exerciseId), user = idOf(a?.userId), q = idOf(a?.questionId);
    if (!ex || !user || !q) continue;
    if (!byExercise.has(ex)) byExercise.set(ex, new Map());
    const byUser = byExercise.get(ex)!;
    if (!byUser.has(user)) byUser.set(user, new Map());
    const byQ = byUser.get(user)!;
    const times = byQ.get(q) || [];
    const t = timeOf(a?.submittedAt);
    if (t != null) times.push(t);
    byQ.set(q, times);
  }
  const items: DailyItem[] = [];
  for (const ex of slide.exercises) {
    const hit = files.get(idOf(ex?.fileId));
    if (!hit) continue; // the file is gone or hidden from students
    const kind = (["ppt", "pdf", "word", "video"].includes(ex?.fileType) ? ex.fileType : hit.kind) as FileKind;
    if (!toolsFor(course, kind).exercise) continue;
    const qids = new Set(((ex?.questions || []) as Loose[]).map((q) => idOf(q?._id)).filter(Boolean));
    if (!qids.size) continue;
    const byUser = byExercise.get(idOf(ex._id));
    const progress = new Map<string, Progress>();
    for (const st of students) {
      if (hit.batchIds && !st.batchIds.some((b) => hit.batchIds!.has(b))) continue;
      const byQ = byUser?.get(st.id);
      if (!byQ) continue;
      const p: Progress = { submitted: 0, solved: 0, times: [] };
      for (const [q, times] of byQ) {
        if (!qids.has(q)) continue;
        p.submitted += 1;
        p.solved += 1;
        p.times.push(...times);
      }
      if (p.submitted) progress.set(st.id, p);
    }
    const position = Number(ex?.position) || 0;
    items.push({
      key: `sx:${idOf(ex._id)}`,
      section: "idoEx",
      name: fileName(hit, text(ex?.fileName)),
      detail: text(ex?.place) || placeLabel(kind, position),
      location: hit.location,
      module: hit.module,
      moduleId: hit.moduleId,
      questions: qids.size,
      scheduledAt: null,
      batchIds: hit.batchIds,
      phase: hit.phase,
      progress,
      order: hit.order * 1e4 + position,
    });
  }
  return items;
}

// ─── The report for a range ─────────────────────────────────────────────────

/** [from, to) in ms — local midnights. */
export interface DayRange { from: number; to: number }

export interface Tally { questions: number; submitted: number; solved: number }

const zero = (): Tally => ({ questions: 0, submitted: 0, solved: 0 });
const add = (t: Tally, q: number, p: Progress | undefined) => {
  t.questions += q;
  t.submitted += Math.min(q, p?.submitted ?? 0);
  t.solved += Math.min(q, p?.solved ?? 0);
};

/** A student's figures in a section. `questions` holds only the items they
 *  attended (submitted at least one question in, Submit Exercise or not), so
 *  `submitted` of `questions` is how much of what they took up they did. */
export interface StudentTally extends Tally {
  /** Items in the range set for them, and how many of those they attended. */
  items: number;
  attended: number;
  /** Every question of the items set for them, attended or not. */
  offered: number;
}

const zeroStudent = (): StudentTally => ({ ...zero(), items: 0, attended: 0, offered: 0 });
const addAttended = (t: StudentTally, q: number, p: Progress | undefined) => {
  t.items += 1;
  t.offered += q;
  if (!p?.submitted) return;
  t.attended += 1;
  add(t, q, p);
};

export interface ItemLine {
  item: DailyItem;
  /** The scheduled start, or the first answer in the range. */
  when: number;
  how: "scheduled" | "worked";
  /** Students it is set for, who answered something, who got every question right. */
  students: number;
  attempted: number;
  solvedAll: number;
  slots: Tally;
}

export interface StudentLine {
  student: ReportStudent;
  by: Record<DailySection, StudentTally>;
  total: StudentTally;
}

export interface SectionFigures { items: number; questions: number; slots: Tally }

export interface DailyReportData {
  items: ItemLine[];
  students: StudentLine[];
  sections: Record<DailySection, SectionFigures>;
  total: SectionFigures;
}

const SECTION_ORDER: Record<DailySection, number> = { idoEx: 0, idoMcq: 1, weDo: 2, youDo: 3 };

export function buildReport(model: DailyModel, range: DayRange, scope: BatchScope): DailyReportData {
  const picked = pickedBatches(model.batches, scope);
  /** A student's batches the pick takes in (all of them with no pick). */
  const ownBatches = (st: ReportStudent) => (picked ? st.batchIds.filter((b) => picked.has(b)) : st.batchIds);
  const students = picked ? model.students.filter((s) => ownBatches(s).length) : model.students;
  const inScope = new Set(students.map((s) => s.id));
  // An item is a student's when one of their (picked) batches has it: it is
  // set for that batch (or for every batch), and of that batch's phase.
  const setFor = (item: DailyItem, st: ReportStudent) => {
    const own = ownBatches(st);
    return (!item.batchIds || own.some((b) => item.batchIds!.has(b)))
      && (!item.phase || own.some((b) => model.phaseByBatch.get(b) === item.phase));
  };

  const items: ItemLine[] = [];
  for (const item of model.items) {
    const set = students.filter((st) => setFor(item, st));
    if (!set.length) continue;
    let when: number | null = null;
    let how: ItemLine["how"] = "scheduled";
    if (item.scheduledAt != null) {
      if (item.scheduledAt >= range.from && item.scheduledAt < range.to) when = item.scheduledAt;
    } else {
      how = "worked";
      for (const [sid, p] of item.progress) {
        if (!inScope.has(sid)) continue;
        for (const t of p.times) if (t >= range.from && t < range.to && (when == null || t < when)) when = t;
      }
    }
    if (when == null) continue;
    const line: ItemLine = { item, when, how, students: set.length, attempted: 0, solvedAll: 0, slots: zero() };
    for (const st of set) {
      const p = item.progress.get(st.id);
      add(line.slots, item.questions, p);
      if (p?.submitted) line.attempted += 1;
      if (p && p.solved >= item.questions) line.solvedAll += 1;
    }
    items.push(line);
  }
  // By day, then I Do → We Do → You Do, then syllabus order.
  const day = (ms: number) => new Date(ms).toDateString();
  items.sort((a, b) =>
    (day(a.when) === day(b.when) ? 0 : a.when - b.when)
    || SECTION_ORDER[a.item.section] - SECTION_ORDER[b.item.section]
    || a.item.order - b.item.order);

  const lines: StudentLine[] = students.map((student) => {
    const by = { idoEx: zeroStudent(), idoMcq: zeroStudent(), weDo: zeroStudent(), youDo: zeroStudent() } as Record<DailySection, StudentTally>;
    const total = zeroStudent();
    for (const l of items) {
      if (!setFor(l.item, student)) continue;
      const p = l.item.progress.get(student.id);
      addAttended(by[l.item.section], l.item.questions, p);
      addAttended(total, l.item.questions, p);
    }
    if (!picked) return { student, by, total };
    // The Batch column shows the batches the pick took in.
    const own = ownBatches(student);
    const names = model.batches.filter((b) => own.includes(b.id)).map((b) => [b.phase, b.name].filter(Boolean).join(" · "));
    return { student: { ...student, batchIds: own, batch: names.join(", ") || student.batch }, by, total };
  });
  // Batch by batch (the printed sheet merges the Batch cell), then by name.
  lines.sort((a, b) =>
    a.student.batch.localeCompare(b.student.batch, undefined, { numeric: true, sensitivity: "base" })
    || a.student.name.localeCompare(b.student.name, undefined, { sensitivity: "base" }));

  const figures = (pick: (l: ItemLine) => boolean): SectionFigures => {
    const f: SectionFigures = { items: 0, questions: 0, slots: zero() };
    for (const l of items) {
      if (!pick(l)) continue;
      f.items += 1;
      f.questions += l.item.questions;
      f.slots.questions += l.slots.questions;
      f.slots.submitted += l.slots.submitted;
      f.slots.solved += l.slots.solved;
    }
    return f;
  };
  const sections = Object.fromEntries(
    SECTIONS.map((s) => [s.key, figures((l) => l.item.section === s.key)]),
  ) as Record<DailySection, SectionFigures>;
  return { items, students: lines, sections, total: figures(() => true) };
}

// ─── Dates ──────────────────────────────────────────────────────────────────

/** "2026-12-06" (a date input's value) → local midnight, ms. */
export const dayStart = (ymd: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || "");
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
};

export const ymdOf = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The range from two date-input values, both days included. */
export const rangeOf = (fromYmd: string, toYmd: string): DayRange | null => {
  const a = dayStart(fromYmd);
  const b = dayStart(toYmd || fromYmd);
  if (a == null || b == null) return null;
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  const end = new Date(hi);
  end.setDate(end.getDate() + 1);
  return { from: lo, to: end.getTime() };
};

export const formatDay = (ms: number): string =>
  new Date(ms).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });

export const formatDayTime = (ms: number): string =>
  new Date(ms).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });

/** "06 Dec 2026" or "01 Dec 2026 – 06 Dec 2026". */
export const rangeText = (r: DayRange): string => {
  const last = r.to - 1;
  return new Date(r.from).toDateString() === new Date(last).toDateString()
    ? formatDay(r.from)
    : `${formatDay(r.from)} – ${formatDay(last)}`;
};

export const percentOf = (part: number, whole: number): number | null =>
  whole > 0 ? (part / whole) * 100 : null;
