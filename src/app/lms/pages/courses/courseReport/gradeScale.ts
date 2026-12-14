// The Grade Scale: for each graded exercise in a report, how many students
// reached each of ITS grade bands (as set in the exercise's Grade bands), how
// many were absent, and the total — the table under every Course Report
// download:
//
//   Consolidated Report — Batch I & II
//   Grade Scale            | Pre-Assessment | TA-01
//   Excellent (>80%)       |       16       |   4
//   Very Good (71% - 80%)  |       13       |  21
//   …
//   Absent                 |        4       |   2
//   Total                  |       70       |  70
//
// Counted the Assessment Report's way (assessmentReport.ts): a completed
// attempt by its band, a started one as In Progress, none at all as Absent
// once the exercise has closed (Yet to Attempt while it is open). A student
// listed under two batches counts once.

import { ABSENT, buildAssessmentReport, IN_PROGRESS, YET_TO_ATTEMPT, type AssessmentReport } from "./assessmentReport";
import { bandLadder, levelFill, SCALE_HEAD_FILL } from "./courseReportExcel";
import type { StudentLine } from "./courseReportPrint";
import type { ReportExercise, StudentResult } from "./reportData";
import type { ReportAppendix } from "@/app/lms/pages/servicemapping/components/serviceReport";

export interface GradeScaleRow {
  /** "Excellent (>80%)", "Absent", "Total". */
  label: string;
  /** The level it counts ("Excellent"); "" for the Total row. */
  level: string;
  kind: "band" | "state" | "total";
  /** One count per exercise, in `exercises` order. */
  values: number[];
}

export interface GradeScale {
  /** "Consolidated Report — Batch I & II". */
  title: string;
  exercises: ReportExercise[];
  rows: GradeScaleRow[];
}

const num = (n: number) => String(Math.round(n * 10) / 10);

/** The band's range as the exercise set it: "(>80%)" for the top band,
 *  "(<=60%)" for the bottom one, "(71% - 80%)" between. */
function rangeText(label: string, exercises: ReportExercise[]): string {
  const ranges = new Set<string>();
  for (const ex of exercises) {
    const bands = [...ex.bands].sort((a, b) => a.fromPercent - b.fromPercent);
    const i = bands.findIndex((b) => b.label === label);
    if (i < 0) continue;
    const b = bands[i];
    if (bands.length > 1 && i === bands.length - 1 && b.toPercent >= 100) ranges.add(`>${num(bands[i - 1].toPercent)}%`);
    else if (bands.length > 1 && i === 0 && b.fromPercent <= 0) ranges.add(`<=${num(b.toPercent)}%`);
    else ranges.add(`${num(b.fromPercent)}% - ${num(b.toPercent)}%`);
  }
  // Exercises that set the same name over different ranges: the name alone.
  return ranges.size === 1 ? ` (${[...ranges][0]})` : "";
}

/** "Batch I & II" style scope from the lines' batches. */
function scopeOf(lines: StudentLine[]): string {
  const names = [...new Set(lines.map((l) => l.batch).filter(Boolean))];
  if (!names.length) return "";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

/** The scale from an Assessment Report already built over the same work. */
export function gradeScaleFrom(report: AssessmentReport, lines: StudentLine[]): GradeScale | null {
  const exercises = report.exercises;
  if (!exercises.length || !report.rows.length) return null;
  const count = (ex: ReportExercise, level: string) => report.levelCounts.get(ex.id)?.get(level) || 0;
  const states = new Set([IN_PROGRESS, ABSENT, YET_TO_ATTEMPT]);

  const rows: GradeScaleRow[] = [];
  for (const level of report.levelLabels) {
    if (states.has(level)) continue;
    rows.push({ label: `${level}${rangeText(level, exercises)}`, level, kind: "band", values: exercises.map((ex) => count(ex, level)) });
  }
  // Absent always (the sample's own row); the other states only when someone is in them.
  for (const level of [IN_PROGRESS, ABSENT, YET_TO_ATTEMPT]) {
    const values = exercises.map((ex) => count(ex, level));
    if (level === ABSENT || values.some((v) => v > 0)) rows.push({ label: level, level, kind: "state", values });
  }
  rows.push({
    label: "Total",
    level: "",
    kind: "total",
    values: exercises.map((ex) => [...(report.levelCounts.get(ex.id)?.values() || [])].reduce((a, b) => a + b, 0)),
  });

  const scope = scopeOf(lines);
  return { title: scope ? `Consolidated Report — ${scope}` : "Consolidated Report", exercises, rows };
}

/** The scale for these exercises and students — null when none of the
 *  exercises is graded (nothing to band) or no student is listed. */
export function buildGradeScale(
  exercises: ReportExercise[],
  lines: StudentLine[],
  resultOf: (exerciseId: string, studentId: string) => StudentResult,
  now: number = Date.now(),
): GradeScale | null {
  const graded = exercises.filter((ex) => ex.graded);
  if (!graded.length || !lines.length) return null;
  return gradeScaleFrom(buildAssessmentReport(graded, lines, resultOf, now), lines);
}

const hex = (argb: string) => `#${argb.slice(-6)}`;

/** For the PDF / print sheet: the scale as tables of at most `perTable`
 *  exercises each, so a long list still fits the page's width. */
export function gradeScaleAppendix(scale: GradeScale | null, perTable = 6): ReportAppendix[] {
  if (!scale) return [];
  const out: ReportAppendix[] = [];
  // As in the Excel: light-blue header, the label cell in the level's
  // colour, the counts white, all text black.
  const ladder = bandLadder(scale.exercises);
  for (let i = 0; i < scale.exercises.length; i += perTable) {
    const slice = scale.exercises.slice(i, i + perTable);
    const part = scale.exercises.length > perTable
      ? ` (${i / perTable + 1} of ${Math.ceil(scale.exercises.length / perTable)})`
      : "";
    out.push({
      title: `${scale.title}${part}`,
      headers: ["Grade Scale", ...slice.map((ex) => `${ex.name} (100)`)],
      headFill: hex(SCALE_HEAD_FILL),
      headColor: "#000000",
      rows: scale.rows.map((r) => {
        const tone = r.kind === "total" ? null : levelFill(r.level, ladder);
        return {
          cells: [r.label, ...r.values.slice(i, i + perTable).map(String)],
          fill: tone ? hex(tone.fill) : undefined,
          color: "#000000",
          bold: r.kind !== "band",
        };
      }),
    });
  }
  return out;
}
