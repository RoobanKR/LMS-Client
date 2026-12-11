// Course Report ▸ Report Type: Module.
//
// The team's assignment tracker, module by module:
//
//   S.No · Reg No · Name · Email · Phase · Batch · Trainer |
//     Module 1: I Do (n) · We Do (n) · You Do (n) · Assessment (n) | … |
//     Consolidated: I Do (N) · We Do (N) · You Do (N) · Assessment (N) · Total
//
// The header carries how much the module holds; a student's cell, how much
// of it they did:
//   I Do   — every slide quiz question (MCQ) and slide program on the
//            module's files; done = answered / submitted (the Daily Report's
//            own reading of them).
//   We Do  — every exercise; done = completed (submitted, or ended by the
//   You Do   system) — the Course Report's "Completed". You Do leaves out the
//            module's assessments (You Do › Assessment), which are counted
//   Assessment  on their own the same way.
// Everything is counted only where it is set for the student's batch, and
// of that batch's phase, so the counts follow the course as each batch has it.

import { fetchReportPayload, type ExerciseView } from "./reportApi";
import { appliesTo, collectExercises, collectStudents, isAssessment, resultFor, runDateOf, type RunDate } from "./reportData";
import type { StudentLine } from "./courseReportPrint";
import {
  fetchSlideReport, settlePhases, slideExerciseItems, slideQuizItems, visibleToStudents,
} from "@/app/lms/pages/reports/daily/dailyData";

// The course payload is loosely shaped, as everywhere in the report code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

export type ModuleSection = "iDo" | "weDo" | "youDo" | "assessment";
export const MODULE_SECTIONS: { key: ModuleSection; label: string }[] = [
  { key: "iDo", label: "I Do" },
  { key: "weDo", label: "We Do" },
  { key: "youDo", label: "You Do" },
  { key: "assessment", label: "Assessment" },
];

/** One countable piece of a module's work. */
export interface ModuleTask {
  section: ModuleSection;
  /** How many it counts for: an I Do item's questions; 1 for an exercise. */
  units: number;
  /** The batches it is set for; null = every batch. */
  batchIds: Set<string> | null;
  /** Its module's phase, lower-cased; "" = every batch's. */
  phase: string;
  /** Units done, by student id (absent = none). */
  done: Map<string, number>;
  /** When it is scheduled to start (an exercise's availability); null for
   *  I Do items and undated exercises. */
  startDate: string | null;
}

export interface ModuleInfo {
  id: string;
  title: string;
  /** As the course names it ("Phase II"); "" when modules have no phases. */
  phase: string;
  tasks: ModuleTask[];
}

export interface ModuleModel {
  modules: ModuleInfo[];
  /** Every batch's phase, lower-cased, by batch id. */
  phaseByBatch: Map<string, string>;
  /** False when the slide programs could not be read (an older server). */
  slideExercisesRead: boolean;
}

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

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());

/** The course's modules in order, as the report lists them. */
export function courseModules(course: Loose | null | undefined): { id: string; title: string; phase: string }[] {
  const seen = new Set<string>();
  const out: { id: string; title: string; phase: string }[] = [];
  for (const m of (course?.modules || []) as Loose[]) {
    const title = text(m?.title);
    const id = idOf(m?._id) || title;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, title: title || "Module", phase: text(m?.phase) });
  }
  return out;
}

export async function loadModuleModel(courseId: string): Promise<ModuleModel> {
  const [payload, slide] = await Promise.all([
    fetchReportPayload(courseId, { tabs: ["I_Do", "We_Do", "You_Do"] }),
    fetchSlideReport(courseId),
  ]);
  return moduleModelFrom(courseId, payload.course, payload.views, slide);
}

/** The model from what was read — split out so it can be checked without a
 *  server. `slide` is null when the slide programs could not be read. */
export function moduleModelFrom(
  courseId: string,
  course: Loose,
  views: ExerciseView[],
  slide: Awaited<ReturnType<typeof fetchSlideReport>>,
): ModuleModel {
  const students = collectStudents(course);
  const tasksBy = new Map<string, ModuleTask[]>();
  const add = (moduleId: string | undefined, task: ModuleTask) => {
    const key = moduleId || "";
    if (!tasksBy.has(key)) tasksBy.set(key, []);
    tasksBy.get(key)!.push(task);
  };

  // I Do: slide programs and slide quizzes, counted by question.
  const iDo = [
    ...slideExerciseItems(course, views, students, slide),
    ...slideQuizItems(courseId, course, views, students),
  ];
  const iDoTasks = iDo.map((item) => {
    const done = new Map<string, number>();
    for (const [sid, p] of item.progress) {
      const n = Math.min(item.questions, p.submitted);
      if (n > 0) done.set(sid, n);
    }
    return {
      moduleId: item.moduleId,
      task: { section: "iDo" as const, units: item.questions, batchIds: item.batchIds, phase: item.phase, done, startDate: null },
    };
  });

  // We Do / You Do / Assessment: one per exercise students can see, done
  // once completed.
  const exTasks = collectExercises(views)
    .filter((ex) => visibleToStudents(ex.raw))
    .map((ex) => {
      const done = new Map<string, number>();
      for (const st of students) {
        if (!appliesTo(ex, st)) continue;
        if (resultFor(courseId, ex, st).status === "completed") done.set(st.id, 1);
      }
      const section: ModuleSection = isAssessment(ex) ? "assessment" : ex.section === "We_Do" ? "weDo" : "youDo";
      return {
        moduleId: ex.moduleId,
        task: { section, units: 1, batchIds: ex.batchIds, phase: ex.phase, done, startDate: ex.startDate },
      };
    });

  const all = [...iDoTasks, ...exTasks];
  const { phaseByBatch } = settlePhases(course, views, all.map((t) => t.task));
  for (const { moduleId, task } of all) add(moduleId, task);

  const modules: ModuleInfo[] = courseModules(course).map((m) => ({ ...m, tasks: tasksBy.get(m.id) || [] }));
  // Work under a module the full read did not list (should not happen) is
  // kept rather than lost.
  const known = new Set(modules.map((m) => m.id));
  for (const [id, tasks] of tasksBy) {
    if (!known.has(id)) modules.push({ id, title: id || "Other", phase: "", tasks });
  }
  return { modules, phaseByBatch, slideExercisesRead: slide !== null };
}

// ─── The report ─────────────────────────────────────────────────────────────

export interface Figure { total: number; done: number }
type Figures = Record<ModuleSection, Figure>;

const zero = (): Figures => ({
  iDo: { total: 0, done: 0 }, weDo: { total: 0, done: 0 }, youDo: { total: 0, done: 0 }, assessment: { total: 0, done: 0 },
});

/** The smallest and largest count across the listed students — the same
 *  for all unless their batches were set different work. */
export interface Span { min: number; max: number }

export interface ModuleLine {
  line: StudentLine;
  by: Map<string, Figures>;
  totals: Figures;
  /** Done across every section. */
  done: number;
  /** Set across every section. */
  set: number;
  /** The earliest and latest scheduled start of the work set for the line
   *  (empty when none is dated) — what a sheet of these lines is dated by. */
  dates: { startDate: string }[];
}

export interface ModuleReport {
  /** The modules with work for at least one listed student, in course order. */
  modules: ModuleInfo[];
  lines: ModuleLine[];
  /** Module id → section → how much it holds. */
  heads: Map<string, Record<ModuleSection, Span>>;
  totalHeads: Record<ModuleSection | "all", Span>;
  /** The columns each module gets: I Do, We Do, You Do always (the tracker's
   *  own three), Assessment when any listed student has one. */
  sections: { key: ModuleSection; label: string }[];
  /** When the work it covers was scheduled to start — null when none is dated. */
  when: RunDate | null;
}

const span = (values: number[]): Span =>
  values.length ? { min: Math.min(...values), max: Math.max(...values) } : { min: 0, max: 0 };

/** "36", "30–36" (batches set different work), or "Nil". */
export const spanText = (s: Span): string =>
  s.max === 0 ? "Nil" : s.min === s.max ? String(s.max) : `${s.min}–${s.max}`;

/** `moduleIds`: the Modules picked; empty = every module. */
export function buildModuleReport(model: ModuleModel, lines: StudentLine[], moduleIds: string[] = []): ModuleReport {
  const picked = moduleIds.length ? new Set(moduleIds) : null;
  const candidates = model.modules.filter((m) => !picked || picked.has(m.id));

  // A task is a line's when it is set for that line's batch, and of its phase.
  const batchesOf = (line: StudentLine): string[] => (line.batchId ? [line.batchId] : line.student.batchIds);
  const setFor = (task: ModuleTask, own: string[]) =>
    (!task.batchIds || own.some((b) => task.batchIds!.has(b)))
    && (!task.phase || own.some((b) => model.phaseByBatch.get(b) === task.phase));

  const out: ModuleLine[] = lines.map((line) => {
    const own = batchesOf(line);
    let first: { t: number; iso: string } | null = null;
    let last: { t: number; iso: string } | null = null;
    const by = new Map<string, Figures>();
    const totals = zero();
    for (const m of candidates) {
      const f = zero();
      for (const task of m.tasks) {
        if (!setFor(task, own)) continue;
        const t = task.startDate ? Date.parse(task.startDate) : NaN;
        if (!Number.isNaN(t)) {
          if (!first || t < first.t) first = { t, iso: task.startDate! };
          if (!last || t > last.t) last = { t, iso: task.startDate! };
        }
        const cell = f[task.section];
        cell.total += task.units;
        cell.done += Math.min(task.units, task.done.get(line.student.id) || 0);
      }
      by.set(m.id, f);
      for (const s of MODULE_SECTIONS) {
        totals[s.key].total += f[s.key].total;
        totals[s.key].done += f[s.key].done;
      }
    }
    const done = MODULE_SECTIONS.reduce((n, s) => n + totals[s.key].done, 0);
    const set = MODULE_SECTIONS.reduce((n, s) => n + totals[s.key].total, 0);
    const dates = first && last ? [{ startDate: first.iso }, { startDate: last.iso }] : [];
    return { line, by, totals, done, set, dates };
  });

  const modules = candidates.filter((m) =>
    out.some((l) => MODULE_SECTIONS.some((s) => (l.by.get(m.id)?.[s.key].total || 0) > 0)));
  const sectionSpans = (total: (key: ModuleSection) => number[]) =>
    Object.fromEntries(MODULE_SECTIONS.map((s) => [s.key, span(total(s.key))])) as Record<ModuleSection, Span>;
  const heads = new Map<string, Record<ModuleSection, Span>>();
  for (const m of modules) heads.set(m.id, sectionSpans((key) => out.map((l) => l.by.get(m.id)![key].total)));
  // A module left out holds nothing for anyone listed, so the totals are
  // the shown modules' totals.
  const totalHeads = {
    ...sectionSpans((key) => out.map((l) => l.totals[key].total)),
    all: span(out.map((l) => l.set)),
  };
  const sections = MODULE_SECTIONS.filter((s) => s.key !== "assessment" || totalHeads.assessment.max > 0);
  return { modules, lines: out, heads, totalHeads, sections, when: runDateOf(out.flatMap((l) => l.dates)) };
}
