// Daily Report — the data layer.
//
// Two reads give everything:
//   - the course payload the Course Report reads (`fetchReportPayload`): the
//     roster with every student's stored answers, every We Do / You Do
//     exercise, and every I Do file with its slide quizzes (MCQs);
//   - `/slide-exercises/course/:id/report`: the slide exercises and every
//     attempt on them.
// The report itself is a pure function of those two, a date range and a batch.
//
// What a date range takes in ("conducted"):
//   - a We Do / You Do exercise with a schedule: its start day is in the range;
//   - anything without a schedule (an exercise with no dates, a slide
//     exercise, a slide quiz): a student worked on it on a day in the range.
//     The Program Calendar's day plan is drawn in the browser and stored
//     nowhere, so it cannot date them.
// What counts as done: everything the student has stored on it, up to now.
//
// The We Do / You Do counts come from `getStudentQuestionsBreakdown`, the
// function behind the Course Report's question table, so "submitted" and
// "solved" here are what that table shows.

import axios from "axios";
import { API_ORIGIN } from "@/lib/apiBase";
import { getStudentQuestionsBreakdown } from "@/app/lms/pages/courses/liveDashboard/utils/computeStudentMarks";
import { fetchReportPayload, liveBatches, type ExerciseView } from "@/app/lms/pages/courses/courseReport/reportApi";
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
  /** A stored answer ("Submitted"; "Answered" for a quiz). */
  submitted: string;
  /** A fully right answer ("Solved"; "Correct" for a quiz). */
  solved: string;
  /** One item of the section, for the item list. */
  noun: string;
}

export const SECTIONS: SectionInfo[] = [
  { key: "idoEx", label: "I Do Exercises", short: "I Do Ex", submitted: "Submitted", solved: "Solved", noun: "Slide exercise" },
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
  questions: number;
  /** When a We Do / You Do exercise opens (ms); null when it has no schedule. */
  scheduledAt: number | null;
  /** The batches it is set for; null when every batch has it. */
  batchIds: Set<string> | null;
  /** Each student's stored work on it, by student id (absent = nothing). */
  progress: Map<string, Progress>;
  /** Syllabus order within its section. */
  order: number;
}

export interface BatchOption { id: string; label: string }

export interface DailyModel {
  courseId: string;
  courseName: string;
  students: ReportStudent[];
  batches: BatchOption[];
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
const visibleToStudents = (exercise: Loose) => {
  if (exercise?.hiddenFromStudents === true || exercise?.hiddenFromStudents === "true") return false;
  const wf = exercise?.approvalWorkflow;
  return !wf?.steps?.length || !!wf.studentVisible;
};

// ─── Reads ──────────────────────────────────────────────────────────────────

interface SlideReport { exercises: Loose[]; attempts: Loose[] }

async function fetchSlideReport(courseId: string): Promise<SlideReport | null> {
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

const batchOptions = (course: Loose | null | undefined): BatchOption[] =>
  liveBatches(course).map((b) => ({ id: idOf(b._id), label: batchLabel(b) || "Batch" }));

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
  return {
    courseId,
    courseName: text(course?.courseName) || "Course",
    students,
    batches: batchOptions(course),
    items,
    slideExercisesRead: slide !== null,
    loadedAt: Date.now(),
  };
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
        questions: ex.questionCount,
        scheduledAt: timeOf(ex.startDate),
        batchIds: ex.batchIds,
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
  batchIds: Set<string> | null;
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
    const take = (pedagogy: Loose | undefined, location: string) => {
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
              batchIds: view.batchIds ? new Set(view.batchIds) : null,
              order: nodeSeq * 1e5 + pos,
            });
          });
        }
      }
    };
    for (const mod of data.modules as Loose[]) {
      const module = text(mod?.title);
      take(mod?.pedagogy, module);
      const topicsUnder = (topics: Loose[] | undefined, subModule: string) => {
        for (const topic of topics || []) {
          const topicName = text(topic?.title);
          take(topic?.pedagogy, [module, subModule, topicName].filter(Boolean).join(" › "));
          for (const st of topic?.subTopics || []) {
            take(st?.pedagogy, [module, subModule, topicName, text(st?.title)].filter(Boolean).join(" › "));
          }
        }
      };
      topicsUnder(mod?.topics, "");
      for (const sub of mod?.subModules || []) {
        const subModule = text(sub?.title);
        take(sub?.pedagogy, [module, subModule].filter(Boolean).join(" › "));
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
function slideQuizItems(courseId: string, course: Loose, views: ExerciseView[], students: ReportStudent[]): DailyItem[] {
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
        questions: ids.size,
        scheduledAt: null,
        batchIds: hit.batchIds,
        progress,
        order: hit.order * 1e4 + at,
      });
    }
  }
  return items;
}

/** Slide exercises: one item per slide exercise still on a file students can
 *  open, in a course whose Course Setup turns exercises on for that file type. */
function slideExerciseItems(course: Loose, views: ExerciseView[], students: ReportStudent[], slide: SlideReport | null): DailyItem[] {
  if (!slide || !slide.exercises.length) return [];
  const files = collectFiles(views);
  // attempts: exercise → student → question → { passed, times }
  const byExercise = new Map<string, Map<string, Map<string, { passed: boolean; times: number[] }>>>();
  for (const a of slide.attempts) {
    const ex = idOf(a?.exerciseId), user = idOf(a?.userId), q = idOf(a?.questionId);
    if (!ex || !user || !q) continue;
    if (!byExercise.has(ex)) byExercise.set(ex, new Map());
    const byUser = byExercise.get(ex)!;
    if (!byUser.has(user)) byUser.set(user, new Map());
    const byQ = byUser.get(user)!;
    const cell = byQ.get(q) || { passed: false, times: [] };
    const total = Number(a?.total) || 0;
    if (a?.status === "passed" || (total > 0 && Number(a?.passed) >= total)) cell.passed = true;
    const t = timeOf(a?.submittedAt);
    if (t != null) cell.times.push(t);
    byQ.set(q, cell);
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
      for (const [q, cell] of byQ) {
        if (!qids.has(q)) continue;
        p.submitted += 1;
        if (cell.passed) p.solved += 1;
        p.times.push(...cell.times);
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
      questions: qids.size,
      scheduledAt: null,
      batchIds: hit.batchIds,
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
  by: Record<DailySection, Tally>;
  total: Tally;
}

export interface SectionFigures { items: number; questions: number; slots: Tally }

export interface DailyReportData {
  items: ItemLine[];
  students: StudentLine[];
  sections: Record<DailySection, SectionFigures>;
  total: SectionFigures;
}

const SECTION_ORDER: Record<DailySection, number> = { idoEx: 0, idoMcq: 1, weDo: 2, youDo: 3 };

const setFor = (item: DailyItem, st: ReportStudent) =>
  !item.batchIds || st.batchIds.some((b) => item.batchIds!.has(b));

export function buildReport(model: DailyModel, range: DayRange, batchId: string): DailyReportData {
  const students = batchId ? model.students.filter((s) => s.batchIds.includes(batchId)) : model.students;
  const inScope = new Set(students.map((s) => s.id));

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
    const by = { idoEx: zero(), idoMcq: zero(), weDo: zero(), youDo: zero() } as Record<DailySection, Tally>;
    const total = zero();
    for (const l of items) {
      if (!setFor(l.item, student)) continue;
      const p = l.item.progress.get(student.id);
      add(by[l.item.section], l.item.questions, p);
      add(total, l.item.questions, p);
    }
    return { student, by, total };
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
