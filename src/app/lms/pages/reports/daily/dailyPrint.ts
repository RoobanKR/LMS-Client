// Daily Report → the shared Print Preview (Business Reports' PrintPreviewModal),
// so it gets the same column picker, saved letterhead and PDF / Excel / Print
// output as the Course Report.
//
// Two sheets:
//   - Student-wise: one row per student; for each of I Do Exercises, I Do MCQs,
//     We Do and You Do its own Questions / Submitted / Solved columns, then the
//     totals. The Batch cell merges down its students.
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
  formatDay, formatDayTime, percentOf, SECTION_BY_KEY, SECTIONS,
  type DailyReportData, type Tally,
} from "./dailyData";

export type DailyLayout = "students" | "items";

export const DAILY_LAYOUTS: { key: DailyLayout; label: string; hint: string }[] = [
  { key: "students", label: "Student-wise", hint: "One row per student: questions, submitted and solved in each of I Do, We Do and You Do" },
  { key: "items", label: "Item-wise", hint: "One row per exercise or slide quiz, with how many students did it" },
];

const pct = (part: number, whole: number) => {
  const p = percentOf(part, whole);
  return p == null ? "—" : `${round1(p)}%`;
};

// ─── Student-wise ───────────────────────────────────────────────────────────

// Per section: "Solved / Qs" in one cell (on by default, so the sheet fits a
// page), and the three counts on their own (tick them in Customize Fields).
const countFields = (prefix: string, short: string, submitted: string, solved: string): FieldRow[] => [
  { key: `${prefix}Pair`, label: `${short} – ${solved} / Questions`, scope: "service", column: `${short} (${solved} / Qs)`, dataKey: `${prefix}Pair` },
  { key: `${prefix}Q`, label: `${short} – Questions`, scope: "service", column: `${short} Questions`, dataKey: `${prefix}Q` },
  { key: `${prefix}S`, label: `${short} – ${submitted}`, scope: "service", column: `${short} ${submitted}`, dataKey: `${prefix}S` },
  { key: `${prefix}C`, label: `${short} – ${solved}`, scope: "service", column: `${short} ${solved}`, dataKey: `${prefix}C` },
];

export const STUDENT_FIELDS: FieldRow[] = [
  { key: "regNo", label: "Register No", scope: "service", column: "Reg No", dataKey: "regNo" },
  { key: "student", label: "Student Name", required: true, scope: "service", column: "Student", dataKey: "student" },
  { key: "batch", label: "Batch", scope: "service", column: "Batch", dataKey: "batch", mergeGroup: true },
  { key: "email", label: "Email", scope: "service", column: "Email", dataKey: "email" },
  ...SECTIONS.flatMap((s) => countFields(s.key, s.short, s.submitted, s.solved)),
  ...countFields("total", "Total", "Submitted", "Solved"),
  { key: "totalP", label: "Solved %", scope: "service", column: "Solved %", dataKey: "totalP" },
];

export const STUDENT_DEFAULTS = new Set([
  "regNo", "student", "batch",
  ...SECTIONS.map((s) => `${s.key}Pair`),
  "totalQ", "totalS", "totalC", "totalP",
]);

const cells = (prefix: string, t: Tally): Record<string, string> => ({
  [`${prefix}Pair`]: `${t.solved} / ${t.questions}`,
  [`${prefix}Q`]: String(t.questions),
  [`${prefix}S`]: String(t.submitted),
  [`${prefix}C`]: String(t.solved),
});

export function studentBlocks(report: DailyReportData): ReportClientBlock[] {
  const rows: Record<string, string>[] = report.students.map((l) => ({
    __batchId: l.student.batchIds.join(",") || "none",
    regNo: l.student.regNo || "—",
    student: l.student.name,
    batch: l.student.batch || "No batch",
    email: l.student.email || "—",
    ...Object.assign({}, ...SECTIONS.map((s) => cells(s.key, l.by[s.key]))),
    ...cells("total", l.total),
    totalP: pct(l.total.solved, l.total.questions),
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
