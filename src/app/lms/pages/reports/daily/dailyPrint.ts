// Daily Report → the shared Print Preview (Business Reports' PrintPreviewModal),
// so it gets the same column picker, saved letterhead and PDF / Excel / Print
// output as the Course Report.
//
// Two sheets:
//   - Student-wise: one row per student; for each of I Do Exercises, I Do MCQs,
//     We Do and You Do the questions completed (the header carries the section's
//     question count) and that as a %, then the totals. The Batch cell merges
//     down its students.
//   - Item-wise: one row per exercise / slide quiz in the range; the Date cell
//     merges down that day's items.
//
// Column headers matter beyond the header: designedExport.ts sizes the count
// columns by these exact words (`DAILY_COUNT_COLUMN`).

import type { FieldRow } from "@/app/lms/pages/businessreports/components/PrintPreviewModal";
import type { ReportClientBlock } from "@/app/lms/pages/servicemapping/components/serviceReport";
import { GROUP_SPAN_KEY } from "@/app/lms/pages/businessreports/groupSpans";
import { round1 } from "@/app/lms/pages/courses/courseReport/reportData";
import {
  formatDay, formatDayTime, percentOf, SECTION_BY_KEY, SECTIONS, sharedQuestionCounts,
  type DailyReportData, type Tally,
} from "./dailyData";

export type DailyLayout = "students" | "items";

export const DAILY_LAYOUTS: { key: DailyLayout; label: string; hint: string }[] = [
  { key: "students", label: "Student-wise", hint: "One row per student: questions completed and % in each of I Do, We Do and You Do" },
  { key: "items", label: "Item-wise", hint: "One row per exercise or slide quiz, with how many students did it" },
];

const pct = (part: number, whole: number) => {
  const p = percentOf(part, whole);
  return p == null ? "—" : `${round1(p)}%`;
};

// ─── Student-wise ───────────────────────────────────────────────────────────

// Per section: the questions completed (submitted / answered), headed by the
// section's question count — every item in the range added up — and that as a
// % of the count. With batch-only items the count differs per student, so the
// cell carries the student's own ("8 / 10") and the header leaves it out.
const doneFields = (prefix: string, short: string, n: number | null): FieldRow[] => [
  { key: `${prefix}Done`, label: `${short} – Completed`, scope: "service", column: n == null ? `${short} Done` : `${short} Done (of ${n})`, dataKey: `${prefix}Done` },
  { key: `${prefix}Pct`, label: `${short} – Completed %`, scope: "service", column: `${short} %`, dataKey: `${prefix}Pct` },
];

export function studentFields(report: DailyReportData): FieldRow[] {
  const shared = sharedQuestionCounts(report.students);
  return [
    { key: "regNo", label: "Register No", scope: "service", column: "Reg No", dataKey: "regNo" },
    { key: "student", label: "Student Name", required: true, scope: "service", column: "Student", dataKey: "student" },
    { key: "batch", label: "Batch", scope: "service", column: "Batch", dataKey: "batch", mergeGroup: true },
    { key: "email", label: "Email", scope: "service", column: "Email", dataKey: "email" },
    ...SECTIONS.flatMap((s) => doneFields(s.key, s.short, shared[s.key])),
    ...doneFields("total", "Total", shared.total),
  ];
}

export const STUDENT_DEFAULTS = new Set([
  "regNo", "student", "batch",
  ...[...SECTIONS.map((s) => s.key as string), "total"].flatMap((k) => [`${k}Done`, `${k}Pct`]),
]);

const doneCells = (prefix: string, t: Tally, n: number | null): Record<string, string> => ({
  [`${prefix}Done`]: n == null ? `${t.submitted} / ${t.questions}` : String(t.submitted),
  [`${prefix}Pct`]: pct(t.submitted, t.questions),
});

export function studentBlocks(report: DailyReportData): ReportClientBlock[] {
  const shared = sharedQuestionCounts(report.students);
  const rows: Record<string, string>[] = report.students.map((l) => ({
    __batchId: l.student.batchIds.join(",") || "none",
    regNo: l.student.regNo || "—",
    student: l.student.name,
    batch: l.student.batch || "No batch",
    email: l.student.email || "—",
    ...Object.assign({}, ...SECTIONS.map((s) => doneCells(s.key, l.by[s.key], shared[s.key]))),
    ...doneCells("total", l.total, shared.total),
  }));
  // Mark each batch's run of rows so the Batch cell merges over it.
  for (let i = 0; i < rows.length;) {
    let j = i;
    while (j < rows.length && rows[j].__batchId === rows[i].__batchId) j++;
    rows[i][GROUP_SPAN_KEY] = String(j - i);
    for (let k = i + 1; k < j; k++) rows[k][GROUP_SPAN_KEY] = "0";
    i = j;
  }
  return rows.length ? [{ client: "", business: "", services: rows }] : [];
}

// ─── Item-wise ──────────────────────────────────────────────────────────────

export const ITEM_FIELDS: FieldRow[] = [
  { key: "date", label: "Date", required: true, scope: "client", column: "Date", dataKey: "client" },
  { key: "section", label: "Section", scope: "service", column: "Section", dataKey: "section" },
  { key: "item", label: "Exercise / File", required: true, scope: "service", column: "Item", dataKey: "item" },
  { key: "detail", label: "Activity / Slide", scope: "service", column: "Activity / Place", dataKey: "detail" },
  { key: "location", label: "Module › Topic", scope: "service", column: "Module › Topic", dataKey: "location" },
  { key: "when", label: "Scheduled / First Answer", scope: "service", column: "When", dataKey: "when" },
  { key: "questions", label: "No. of Questions", scope: "service", column: "No. of Questions", dataKey: "questions" },
  { key: "students", label: "Students", scope: "service", column: "Students", dataKey: "students" },
  { key: "attempted", label: "Attempted By", scope: "service", column: "Attempted By", dataKey: "attempted" },
  { key: "solvedAll", label: "Solved All", scope: "service", column: "Solved All", dataKey: "solvedAll" },
  { key: "solvedPct", label: "Solved %", scope: "service", column: "Solved %", dataKey: "solvedPct" },
];

export const ITEM_DEFAULTS = new Set(ITEM_FIELDS.map((f) => f.key).filter((k) => k !== "when"));

export function itemBlocks(report: DailyReportData): ReportClientBlock[] {
  const blocks: ReportClientBlock[] = [];
  let current: ReportClientBlock | null = null;
  for (const l of report.items) {
    const day = formatDay(l.when);
    if (!current || current.client !== day) {
      current = { client: day, business: "", services: [] };
      blocks.push(current);
    }
    current.services.push({
      section: SECTION_BY_KEY[l.item.section].label,
      item: l.item.name,
      detail: l.item.detail || "—",
      location: l.item.location || "—",
      when: `${l.how === "scheduled" ? "Scheduled" : "First answer"} ${formatDayTime(l.when)}`,
      questions: String(l.item.questions),
      students: String(l.students),
      attempted: String(l.attempted),
      solvedAll: String(l.solvedAll),
      solvedPct: pct(l.slots.solved, l.slots.questions),
    });
  }
  return blocks;
}
