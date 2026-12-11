// Course Report ▸ Report Type: Assessment.
//
// The team's consolidated assessment sheet ("Consolidated TA"), drawn from the
// same results the rest of the Course Report reads:
//
//   Basic Details                    | Scores
//   S.No · Name · Reg No · Email ·   | Assessment 01 … 07 | Average | Level | Project I … | Average | Level
//   Phase · Batch                    |  (date, name)      |         |       |             |         |
//
// One column per assessment, grouped by the course's own activity name
// ("Assessment", "Coding Test", "Project"), each group closed by the
// student's Average and Performance Level — the way the sheet groups its
// Technical Assessments, Projects and Tool Tests. A score is out of 100 (or
// the marks scored, on request); a student who never sat an assessment that
// has closed is "A" (Absent) and counts as 0 in the average, as the sheet
// does; one still open and not yet started is left out of it.
//
// The marks are `resultFor`'s — the Live Dashboard's own marks functions.

import { scaleForPercent, type GradeBand } from "@/app/lms/pages/courses/liveDashboard/utils/computeStudentMarks";
import { appliesTo, DEFAULT_GRADE_BANDS, type ReportExercise, type StudentResult } from "./reportData";
import type { StudentLine } from "./courseReportPrint";

/** What a score cell shows: out of 100, or the marks scored. */
export type ScoreMode = "percent" | "marks";

export interface AssessmentGroup {
  /** The activity key (`ReportExercise.activityKey`). */
  key: string;
  /** The course's own name for it ("Assessment", "Coding Test"). */
  label: string;
  exercises: ReportExercise[];
  /** The group's grade bands — its exercises' own when they all agree. */
  bands: GradeBand[];
}

export type CellKind =
  /** Started (finished or not): has a score. */
  | "score"
  /** Never started, and it has closed. */
  | "absent"
  /** Never started, still open. */
  | "open"
  /** Not set for this student's batch. */
  | "na";

export interface AssessmentCell {
  kind: CellKind;
  /** Out of 100 — null unless `kind` is "score". */
  percent: number | null;
  /** Marks scored — null unless `kind` is "score". */
  marks: number | null;
  total: number;
  /** A finished attempt (Submit, or ended by the system). */
  completed: boolean;
  /** The exercise's band for a finished attempt; "In Progress" for an
   *  unfinished one, "Absent", or "" (open / not set). */
  level: string;
}

export interface Standing {
  /** Mean score out of 100; null when nothing counted yet. */
  average: number | null;
  level: string;
  /** Assessments that went into the average. */
  counted: number;
}

export interface AssessmentRow {
  line: StudentLine;
  /** By exercise id. */
  cells: Map<string, AssessmentCell>;
  /** By group key. */
  groups: Map<string, Standing>;
  /** Across every group — shown when there is more than one. */
  overall: Standing;
}

export interface AssessmentReport {
  groups: AssessmentGroup[];
  /** Every assessment, in column order. */
  exercises: ReportExercise[];
  rows: AssessmentRow[];
  /** Exercise id → level → students (each student once). */
  levelCounts: Map<string, Map<string, number>>;
  /** The grade-scale table's rows, best level first. */
  levelLabels: string[];
}

export const ABSENT = "Absent";
export const IN_PROGRESS = "In Progress";
export const YET_TO_ATTEMPT = "Yet to Attempt";

/** The assessments a report covers. With no Activity or Exercise picked,
 *  the graded You Do work (the course's assessments) — or, in a course
 *  whose You Do has none, every graded exercise. A pick is taken as it is,
 *  graded exercises only: a non-graded one has no marks to report. */
export function assessmentExercises(filtered: ReportExercise[], picked: boolean): ReportExercise[] {
  const graded = filtered.filter((ex) => ex.graded);
  if (picked) return graded;
  const youDo = graded.filter((ex) => ex.section === "You_Do");
  return youDo.length ? youDo : graded;
}

const sameBands = (a: GradeBand[], b: GradeBand[]) => JSON.stringify(a) === JSON.stringify(b);

const bandsOfAll = (exercises: ReportExercise[]): GradeBand[] => {
  const first = exercises[0]?.bands;
  return first && exercises.every((ex) => sameBands(ex.bands, first)) ? first : DEFAULT_GRADE_BANDS;
};

const startOf = (ex: ReportExercise) => {
  const t = ex.startDate ? Date.parse(ex.startDate) : NaN;
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
};

/** Groups by activity, in the order the activities first appear; within a
 *  group, by start date (undated last), then syllabus order. */
export function groupAssessments(exercises: ReportExercise[]): AssessmentGroup[] {
  const byKey = new Map<string, { label: string; list: { ex: ReportExercise; i: number }[] }>();
  exercises.forEach((ex, i) => {
    if (!byKey.has(ex.activityKey)) byKey.set(ex.activityKey, { label: ex.activity, list: [] });
    byKey.get(ex.activityKey)!.list.push({ ex, i });
  });
  return [...byKey.entries()].map(([key, g]) => {
    const list = g.list.sort((a, b) => startOf(a.ex) - startOf(b.ex) || a.i - b.i).map((x) => x.ex);
    return { key, label: g.label, exercises: list, bands: bandsOfAll(list) };
  });
}

function cellFor(ex: ReportExercise, line: StudentLine, r: StudentResult, now: number): AssessmentCell {
  const blank = { percent: null, marks: null, total: ex.totalMarks, completed: false };
  if (!appliesTo(ex, line.student)) return { kind: "na", ...blank, level: "" };
  if (r.status === "not-started") {
    const end = ex.endDate ? Date.parse(ex.endDate) : NaN;
    const closed = !Number.isNaN(end) && end <= now;
    return closed ? { kind: "absent", ...blank, level: ABSENT } : { kind: "open", ...blank, level: "" };
  }
  const completed = r.status === "completed";
  const percent = r.percent ?? (r.total > 0 ? (r.scored / r.total) * 100 : 0);
  return {
    kind: "score",
    percent,
    marks: r.scored,
    total: r.total || ex.totalMarks,
    completed,
    level: completed ? r.scale || scaleForPercent(percent, ex.bands) : IN_PROGRESS,
  };
}

/** The mean of the counted cells: a score as it stands, an absence as 0. */
function standingOf(cells: AssessmentCell[], bands: GradeBand[]): Standing {
  let sum = 0;
  let counted = 0;
  let sat = 0;
  for (const c of cells) {
    if (c.kind === "score") { sum += c.percent ?? 0; counted += 1; sat += 1; }
    else if (c.kind === "absent") counted += 1;
  }
  if (!counted) return { average: null, level: "", counted: 0 };
  const average = sum / counted;
  return { average, level: sat ? scaleForPercent(average, bands) : ABSENT, counted };
}

export function buildAssessmentReport(
  exercises: ReportExercise[],
  lines: StudentLine[],
  resultOf: (exerciseId: string, studentId: string) => StudentResult,
  now: number = Date.now(),
): AssessmentReport {
  const groups = groupAssessments(exercises);
  const ordered = groups.flatMap((g) => g.exercises);
  const overallBands = bandsOfAll(ordered);

  const rows: AssessmentRow[] = lines.map((line) => {
    const cells = new Map<string, AssessmentCell>();
    for (const ex of ordered) cells.set(ex.id, cellFor(ex, line, resultOf(ex.id, line.student.id), now));
    const standings = new Map<string, Standing>();
    for (const g of groups) standings.set(g.key, standingOf(g.exercises.map((ex) => cells.get(ex.id)!), g.bands));
    return { line, cells, groups: standings, overall: standingOf([...cells.values()], overallBands) };
  });

  // The grade scale: per assessment, how many students reached each level.
  // A student listed under two batches is counted once.
  const levelCounts = new Map<string, Map<string, number>>();
  for (const ex of ordered) {
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    for (const row of rows) {
      if (seen.has(row.line.student.id)) continue;
      seen.add(row.line.student.id);
      const c = row.cells.get(ex.id)!;
      const level = c.kind === "na" ? "" : c.kind === "open" ? YET_TO_ATTEMPT : c.level || "—";
      if (level) counts.set(level, (counts.get(level) || 0) + 1);
    }
    levelCounts.set(ex.id, counts);
  }

  // Best band first (by where each band starts), then the states.
  const rank = new Map<string, number>();
  for (const ex of ordered) {
    for (const b of ex.bands) rank.set(b.label, Math.max(rank.get(b.label) ?? -1, b.fromPercent));
  }
  const used = new Set([...levelCounts.values()].flatMap((m) => [...m.keys()]));
  const bandLabels = [...rank.keys()].sort((a, b) => rank.get(b)! - rank.get(a)!);
  const states = [IN_PROGRESS, ABSENT, YET_TO_ATTEMPT];
  const others = [...used].filter((l) => !rank.has(l) && !states.includes(l));
  const levelLabels = [...bandLabels, ...others, ...states.filter((s) => used.has(s))];

  return { groups, exercises: ordered, rows, levelCounts, levelLabels };
}

/** "09 Dec 2026", or "09 Dec 2026 – 11 Dec 2026"; "" with no dates. */
export function assessmentDates(ex: ReportExercise): string {
  const fmt = (iso: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  };
  const a = fmt(ex.startDate);
  const b = fmt(ex.endDate);
  if (!a && !b) return "";
  if (!a || !b || a === b) return a || b;
  return `${a} – ${b}`;
}
