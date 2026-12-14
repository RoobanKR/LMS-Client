// Course Report ▸ Excel.
//
// The shared designed export writes one flat row per record. A course report
// is read and sent as a laid-out sheet, so this builds the workbook the team
// already hand-makes (modelled on their "Skill Based Assessment" sheets):
//   · a title band (client – degree programme, else the course)
//   · a "Date : 23-Oct-2026" band and a Course / Batch / exercise band
//   · light-blue bold headers
//   · Phase and Batch merged down their students
//   · a Performance Level count table under the students
// The columns are the ones ticked in the preview's Customize Fields, in the
// order set there and with the preview's headers — the same as the PDF. A
// mark in one exercise carries that exercise's total in its header
// ("Total Marks (50)"), so the cell holds a plain number.
// One sheet per exercise; the totals layout is one sheet of course totals.

import { saveAs } from "file-saver";
import {
  QUESTION_STATUS_LABEL, round1, runDateOf, startDateTime, STATUS_LABEL,
  type QuestionRow, type ReportExercise, type ReportStudent, type StudentResult, type StudentTotals,
} from "./reportData";
import { activityFieldKey, type StudentLine } from "./courseReportPrint";
import { buildGradeScale, type GradeScale } from "./gradeScale";
import { answerCells, answerHeaders, answerSections } from "./answerDetails";

type Cell = string | number | null;

export interface ExcelBatchInfo {
  name: string;
  phase: string;
  trainers: string[];
}

/** A column ticked in the preview: its field key and the header it has there. */
export interface ExcelField {
  key: string;
  label: string;
}

export interface CourseExcelBase {
  /** Band 1 — "Client – B.Sc" for a degree programme, else the course. */
  title: string;
  courseName: string;
  showPhase: boolean;
  batchInfo: (batchId: string) => ExcelBatchInfo | undefined;
  phoneOf: (student: ReportStudent) => string;
  filename: string;
  /** The preview's ticked columns, in its order. */
  fields: ExcelField[];
}

// ── Look ───────────────────────────────────────────────────────────────────
const FONT = "Arial";
const FILL_DATE = "FFE39696";
const FILL_COURSE = "FFF0D3E6";
const FILL_HEAD = "FFC0EBF0";
const FILL_LEVEL = "FFEDEDED";
const THIN = { style: "thin" as const, color: { argb: "FF9CA3AF" } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });

// Performance Level colours, as the team's own Performance Level sheet has
// them: the best band light green, then light yellow and light blue, the
// lowest band light grey (FILL_LEVEL), Absent red — every one with black text.
// A fourth and fifth band above the lowest (rare) get peach and lavender.
const BAND_FILLS = ["FFCCFFCC", "FFFFFFCC", "FFB7DEE8", "FFFCE4D6", "FFE4DFEC"];
const ABSENT_FILL = "FFFF0000";
const NO_LEVEL_FILL = "FFFFFFFF";
const LEVEL_TEXT = "FF000000";
/** The Grade Scale's header row: the light blue of the sheet's headers. */
export const SCALE_HEAD_FILL = FILL_HEAD;

/** The grade bands of these exercises, best first (by where each starts) —
 *  the order a level's colour is read from. */
export function bandLadder(exercises: ReportExercise[]): string[] {
  const rank = new Map<string, number>();
  for (const ex of exercises) {
    for (const b of ex.bands) rank.set(b.label, Math.max(rank.get(b.label) ?? -1, b.fromPercent));
  }
  return [...rank.keys()].sort((a, b) => rank.get(b)! - rank.get(a)!);
}

/** A Performance Level's tint: by its place among the exercise's bands
 *  (`ladder`, from bandLadder) — so four bands always read light green,
 *  light yellow, light blue, light grey, whatever they are called — or, with
 *  no ladder, by the sheet's own names. */
export function levelFill(level: string, ladder?: string[]): { fill: string; font: string } {
  const l = level.trim().toLowerCase();
  const tone = (fill: string) => ({ fill, font: LEVEL_TEXT });
  if (l.startsWith("absent")) return tone(ABSENT_FILL);
  const at = ladder ? ladder.findIndex((b) => b.trim().toLowerCase() === l) : -1;
  if (at >= 0) {
    if (ladder!.length > 1 && at === ladder!.length - 1) return tone(FILL_LEVEL);
    return tone(BAND_FILLS[Math.min(at, BAND_FILLS.length - 1)]);
  }
  if (l.includes("excellent")) return tone(BAND_FILLS[0]);
  if (l.includes("very good")) return tone(BAND_FILLS[1]);
  if (l.includes("good")) return tone(BAND_FILLS[2]);
  if (l.includes("average") || l.includes("fair") || l.includes("poor")) return tone(FILL_LEVEL);
  // In Progress, Yet to Attempt, no level: untinted.
  return tone(NO_LEVEL_FILL);
}

const LEVEL_ORDER = ["excellent", "very good", "good", "average", "fair", "poor"];
const levelRank = (level: string) => {
  const i = LEVEL_ORDER.findIndex((k) => level.toLowerCase().startsWith(k));
  if (i >= 0) return i;
  if (/^absent/i.test(level)) return 50;
  if (/^in progress/i.test(level)) return 51;
  if (/^not started/i.test(level)) return 52;
  return 40;
};

/** Excel sheet names: 31 characters, none of []:*?/\ , unique in the book. */
export function sheetNameFor(name: string, used: Set<string>): string {
  const base = (name.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim() || "Sheet").slice(0, 31);
  let out = base;
  for (let n = 2; used.has(out.toLowerCase()); n++) {
    const tag = ` (${n})`;
    out = `${base.slice(0, 31 - tag.length)}${tag}`;
  }
  used.add(out.toLowerCase());
  return out;
}

const dateText = () => {
  const d = new Date();
  const mon = d.toLocaleString("en-US", { month: "short" });
  return `Date : ${String(d.getDate()).padStart(2, "0")}-${mon}-${d.getFullYear()}`;
};

/** "Batch I\nMs. Sundari & Mr. Ragu" — the batch with its trainers. */
const batchCell = (info: ExcelBatchInfo | undefined, fallback: string) => {
  const name = info?.name || fallback || "No batch";
  const trainers = (info?.trainers || []).filter(Boolean);
  return trainers.length ? `${name}\n${trainers.join(" & ")}` : name;
};

// ── Columns ────────────────────────────────────────────────────────────────
/** What a column does in the layout: names and emails read left-aligned,
 *  Phase and Batch merge down their students, the level column is tinted
 *  and counted under the table. */
type Role = "name" | "email" | "phase" | "batch" | "level";

interface Column<C> {
  /** One column per id — a non-graded sheet folds its marks into one Status. */
  id: string;
  text: string;
  width: number;
  role?: Role;
  value: (ctx: C) => Cell;
}

interface LineCtx {
  line: StudentLine;
}

/** The student's own columns, the same on every sheet. */
function studentColumn<C extends LineCtx>(key: string, text: string, base: CourseExcelBase): Column<C> | null {
  switch (key) {
    case "regNo": return { id: key, text, width: 18, value: ({ line }) => line.student.regNo || "" };
    case "student": return { id: key, text, width: 30, role: "name", value: ({ line }) => line.student.name };
    case "phase": return { id: key, text, width: 14, role: "phase", value: ({ line }) => line.phase || "" };
    case "batch": return { id: key, text, width: 26, role: "batch", value: ({ line }) => batchCell(base.batchInfo(line.batchId), line.batch) };
    case "email": return { id: key, text, width: 34, role: "email", value: ({ line }) => line.student.email || "" };
    case "phone": return { id: key, text, width: 17, value: ({ line }) => base.phoneOf(line.student) || "" };
    default: return null;
  }
}

/** Makes the first of `ids` present the level column (tinted and counted). */
function withLevel<C>(cols: Column<C>[], ids: string[]): Column<C>[] {
  const at = ids.map((id) => cols.findIndex((c) => c.id === id)).find((i) => i >= 0);
  return at === undefined ? cols : cols.map((c, i) => (i === at ? { ...c, role: "level" as const } : c));
}

interface SheetSpec {
  name: string;
  /** The Date band: when the exercise started ("09-Dec-2026, 10:00 AM"),
   *  or the span of the exercises' starts. Empty = today, for work with no
   *  start date. */
  date?: string;
  detail: string[];
  headers: { text: string; width: number; role?: Role }[];
  /** One entry per student line, cells in header order. */
  rows: { line: StudentLine; cells: Cell[] }[];
  /** What the count table's second column is headed. */
  summaryTitle: string;
  /** The exercise's Grade Scale, written under the table in place of the
   *  level column's plain counts. */
  gradeScale?: GradeScale | null;
}

/** The Grade Scale table: a title band, "Grade Scale | exercise…" headers,
 *  one row per band (the exercise's own, best first, with its range), then
 *  Absent (and In Progress / Yet to Attempt when anyone is), and Total.
 *  Returns the row after it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function writeGradeScale(ws: any, scale: GradeScale, top: number, labelCol: number, opts: { font?: string; valueWidth?: number } = {}) {
  const font = opts.font || FONT;
  const n = scale.exercises.length;
  const last = labelCol + n;
  for (let c = labelCol + 1; c <= last; c++) {
    const col = ws.getColumn(c);
    if (!col.width || col.width < (opts.valueWidth || 16)) col.width = opts.valueWidth || 16;
  }
  if (!ws.getColumn(labelCol).width || ws.getColumn(labelCol).width < 26) ws.getColumn(labelCol).width = 26;

  if (last > labelCol) ws.mergeCells(top, labelCol, top, last);
  const title = ws.getCell(top, labelCol);
  title.value = scale.title;
  title.font = { name: font, size: 12, bold: true, color: { argb: "FFFFFFFF" } };
  title.fill = solid("FF344B63");
  title.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  title.border = BORDER;
  ws.getRow(top).height = 22;

  const head = top + 1;
  const headCells = ["Grade Scale", ...scale.exercises.map((ex) => `${ex.name} (100)`)];
  headCells.forEach((text, i) => {
    const cell = ws.getCell(head, labelCol + i);
    cell.value = text;
    cell.font = { name: font, size: 11, bold: true, color: { argb: LEVEL_TEXT } };
    cell.fill = solid(SCALE_HEAD_FILL);
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = BORDER;
  });
  const longest = Math.max(1, ...headCells.slice(1).map((t) => Math.ceil(t.length / 14)));
  ws.getRow(head).height = Math.min(longest, 5) * 15 + 6;

  // The label cell takes the level's colour; the counts stay white. All black text.
  const ladder = bandLadder(scale.exercises);
  scale.rows.forEach((r, i) => {
    const row = head + 1 + i;
    const tone = r.kind === "total" ? null : levelFill(r.level, ladder);
    [r.label, ...r.values].forEach((v, c) => {
      const cell = ws.getCell(row, labelCol + c);
      cell.value = v;
      cell.font = { name: font, size: 11, bold: r.kind !== "band", color: { argb: LEVEL_TEXT } };
      if (tone && c === 0) cell.fill = solid(tone.fill);
      cell.alignment = { horizontal: c === 0 ? "left" : "center", vertical: "middle", wrapText: true };
      cell.border = BORDER;
    });
  });
  return head + 1 + scale.rows.length;
}

/** A sheet of its own for a workbook's Grade Scale over several exercises. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function writeGradeScaleSheet(wb: any, scale: GradeScale, base: CourseExcelBase, used: Set<string>, date?: string) {
  const ws = wb.addWorksheet(sheetNameFor("Grade Scale", used));
  const width = scale.exercises.length + 1;
  ws.getColumn(1).width = 30;
  const band = (row: number, text: string, size: number, fill?: string) => {
    if (width > 1) ws.mergeCells(row, 1, row, width);
    const cell = ws.getCell(row, 1);
    cell.value = text;
    cell.font = { name: FONT, size, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    if (fill) cell.fill = solid(fill);
    ws.getRow(row).height = size * 1.9;
  };
  band(1, base.title, 16);
  band(2, date ? `Date : ${date}` : dateText(), 12, FILL_DATE);
  writeGradeScale(ws, scale, 4, 1, { valueWidth: 18 });
}

/** Headers and rows of a sheet: S. No., then the columns. */
const sheetBody = <C extends LineCtx>(cols: Column<C>[], ctxs: C[]) => ({
  headers: [{ text: "S. No.", width: 7 }, ...cols.map(({ text, width, role }) => ({ text, width, role }))],
  rows: ctxs.map((ctx, i) => ({ line: ctx.line, cells: [i + 1, ...cols.map((c) => c.value(ctx))] as Cell[] })),
});

/** Lays one sheet out in the workbook. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function writeSheet(wb: any, spec: SheetSpec, base: CourseExcelBase, used: Set<string>) {
  const cols = spec.headers.length;
  const roleAt = (role: Role) => spec.headers.findIndex((h) => h.role === role);
  const nameCol = roleAt("name");
  const emailCol = roleAt("email");
  const levelCol = roleAt("level");
  // The bands and headers stay in view, and so do the columns up to the
  // student's name when it is near the front.
  const xSplit = nameCol >= 0 && nameCol <= 3 ? nameCol + 1 : 1;
  const ws = wb.addWorksheet(sheetNameFor(spec.name, used), { views: [{ state: "frozen", ySplit: 4, xSplit }] });
  spec.headers.forEach((h, i) => { ws.getColumn(i + 1).width = h.width; });

  // A band spans the table; with few columns its text takes more lines.
  const tableWidth = Math.max(1, spec.headers.reduce((n, h) => n + h.width, 0));
  const linesOf = (text: string, charWidth: number) =>
    text.split("\n").reduce((n, part) => n + Math.max(1, Math.ceil((part.length * charWidth) / tableWidth)), 0);
  const band = (row: number, text: string, opts: { size: number; fill?: string; height: number }) => {
    if (cols > 1) ws.mergeCells(row, 1, row, cols);
    const cell = ws.getCell(row, 1);
    cell.value = text;
    cell.font = { name: FONT, size: opts.size, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    if (opts.fill) cell.fill = solid(opts.fill);
    ws.getRow(row).height = opts.height;
  };
  const detail = spec.detail.join("\n");
  band(1, base.title, { size: 18, height: Math.max(34, linesOf(base.title, 1.9) * 24 + 8) });
  band(2, spec.date ? `Date : ${spec.date}` : dateText(), { size: 13, fill: FILL_DATE, height: 22 });
  band(3, detail, { size: 12, fill: FILL_COURSE, height: Math.max(22, linesOf(detail, 1.25) * 17 + 6) });

  // Headers
  const head = ws.getRow(4);
  spec.headers.forEach((h, i) => {
    const cell = head.getCell(i + 1);
    cell.value = h.text;
    cell.font = { name: FONT, size: 11, bold: true, color: { argb: "FF000000" } };
    cell.fill = solid(FILL_HEAD);
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  const headLines = Math.max(1, ...spec.headers.map((h) => Math.ceil((h.text.length * 1.25) / Math.max(1, h.width - 1))));
  head.height = Math.max(34, Math.min(headLines, 5) * 15 + 4);

  // Students — names and emails read left-aligned, everything else centred.
  const first = 5;
  const ladder = spec.gradeScale ? bandLadder(spec.gradeScale.exercises) : undefined;
  spec.rows.forEach((r, i) => {
    const row = ws.getRow(first + i);
    r.cells.forEach((v, c) => {
      const cell = row.getCell(c + 1);
      cell.value = v === null ? "" : v;
      cell.font = { name: FONT, size: 11 };
      cell.alignment = {
        horizontal: c === nameCol || c === emailCol ? "left" : "center",
        vertical: "middle",
        wrapText: c !== emailCol,
      };
    });
    if (levelCol >= 0) {
      const tone = levelFill(String(r.cells[levelCol] ?? ""), ladder);
      const levelCell = row.getCell(levelCol + 1);
      levelCell.fill = solid(tone.fill);
      levelCell.font = { name: FONT, size: 11, bold: true, color: { argb: tone.font } };
    }
  });

  // Phase / Batch merged down their students.
  const mergeRuns = (col: number, keyOf: (l: StudentLine) => string) => {
    for (let i = 0; i < spec.rows.length;) {
      let j = i;
      while (j < spec.rows.length && keyOf(spec.rows[j].line) === keyOf(spec.rows[i].line)) j++;
      if (j - i > 1) ws.mergeCells(first + i, col + 1, first + j - 1, col + 1);
      const cell = ws.getCell(first + i, col + 1);
      cell.font = { name: FONT, size: 11, bold: true };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      i = j;
    }
  };
  const phaseCol = roleAt("phase");
  const batchCol = roleAt("batch");
  if (phaseCol >= 0) mergeRuns(phaseCol, (l) => l.phase);
  if (batchCol >= 0) mergeRuns(batchCol, (l) => `${l.phase}|${l.batchId}`);

  // Borders on the whole table, bands included.
  const lastRow = first + spec.rows.length - 1;
  for (let r = 1; r <= Math.max(lastRow, 4); r++) {
    for (let c = 1; c <= cols; c++) ws.getCell(r, c).border = BORDER;
  }

  // The Grade Scale under the table — or, without one, the level column's counts.
  if (spec.gradeScale && spec.rows.length) {
    writeGradeScale(ws, spec.gradeScale, lastRow + 3, nameCol >= 0 ? nameCol + 1 : Math.min(2, cols));
  } else if (levelCol >= 0 && spec.rows.length) {
    const counts = new Map<string, number>();
    for (const r of spec.rows) {
      const level = String(r.cells[levelCol] || "—");
      counts.set(level, (counts.get(level) || 0) + 1);
    }
    const levels = [...counts.keys()].sort((a, b) => levelRank(a) - levelRank(b) || a.localeCompare(b));
    const top = lastRow + 3;
    const c1 = levelCol + 1;
    const c2 = c1 + 1;
    // The level column may be the last one: the count sits just past it.
    if (c2 > cols) ws.getColumn(c2).width = 16;
    const put = (row: number, label: string, value: Cell, bold: boolean, fill?: string) => {
      const a = ws.getCell(row, c1);
      const b = ws.getCell(row, c2);
      a.value = label;
      b.value = value;
      for (const cell of [a, b]) {
        cell.font = { name: FONT, size: 11, bold };
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        cell.border = BORDER;
        if (fill) cell.fill = solid(fill);
      }
    };
    put(top, spec.headers[levelCol].text, spec.summaryTitle, true, FILL_HEAD);
    levels.forEach((lvl, i) => {
      put(top + 1 + i, lvl, counts.get(lvl) || 0, false);
      const tone = levelFill(lvl);
      ws.getCell(top + 1 + i, c1).fill = solid(tone.fill);
    });
    put(top + 1 + levels.length, "Total", spec.rows.length, true);
  }
}

const batchLine = (lines: StudentLine[], base: CourseExcelBase) => {
  const phases = [...new Set(lines.map((l) => l.phase).filter(Boolean))];
  const batches = [...new Set(lines.map((l) => l.batch).filter(Boolean))];
  return [
    base.showPhase && phases.length ? `Phase : ${phases.join(", ")}` : "",
    batches.length ? `Batch : ${batches.join(", ")}` : "",
  ].filter(Boolean);
};

export const saveBook = async (wb: { xlsx: { writeBuffer: () => Promise<ArrayBuffer> } }, filename: string) => {
  const buffer = await wb.xlsx.writeBuffer();
  saveAs(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${filename}.xlsx`);
};

// ── Exercise sheets ─────────────────────────────────────────────────────────
interface ExerciseCtx extends LineCtx {
  r: StudentResult;
  started: boolean;
  /** Never started an exercise that has closed. */
  absent: boolean;
  questions: QuestionRow[];
}

interface QuestionHead { id: string; no: number; title: string; max: number }

const STATUS_KEYS = new Set(["status", "stStatus"]);
const MARK_KEYS = new Set(["marks", "stMarks", "exMarks"]);
const PERCENT_KEYS = new Set(["percent", "stPercent", "exPercent"]);
/** The preview's one-line-per-question columns: an exercise sheet has a
 *  column per question instead. */
const QUESTION_LINE_KEYS = new Set(["qNo", "question", "qType", "difficulty", "qSection", "qMax", "qScored", "qStatus"]);

const wantsQuestions = (fields: ExcelField[]) =>
  fields.some((f) => f.key.startsWith("q_") || QUESTION_LINE_KEYS.has(f.key));

// ── Answers sheet ("With question & answer details") ───────────────────────
// Each student in turn: their name on a dark band, their details under it,
// then a row per question — the question, their answer, the right answer,
// marks and result. The same sections the PDF prints (answerDetails.ts).
const ANSWER_WIDTHS_GRADED = [8, 38, 14, 70, 32, 10, 24];
const ANSWER_WIDTHS = [8, 40, 14, 74, 34, 24];
const FILL_STUDENT = "FF344B63";
const FILL_NOTE = "FFF2F2F2";
/** Question, the student's answer and the right answer read left-aligned. */
const ANSWER_LEFT = new Set([1, 3, 4]);
const ANSWER_COL = 3;
/** The tallest row Excel keeps, in points. */
const EXCEL_ROW_MAX = 409;
/** The most characters an Excel cell holds (32,767), less room for a note. */
const EXCEL_CELL_MAX = 32000;
const cellText = (text: string) =>
  text.length > EXCEL_CELL_MAX ? `${text.slice(0, EXCEL_CELL_MAX)}\n… (the rest is longer than an Excel cell holds)` : text;

function writeAnswerSheet(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  wb: any,
  ex: ReportExercise,
  lines: StudentLine[],
  input: CourseExcelBase & {
    resultOf: (exerciseId: string, studentId: string) => StudentResult;
    questionsOf: (exercise: ReportExercise, student: ReportStudent) => QuestionRow[];
  },
  used: Set<string>,
) {
  const graded = ex.graded;
  const headers = answerHeaders(graded);
  const widths = graded ? ANSWER_WIDTHS_GRADED : ANSWER_WIDTHS;
  const cols = headers.length;
  const tableWidth = widths.reduce((a, b) => a + b, 0);
  // "Answers" first: a sheet name stops at 31 characters, which a long
  // exercise name would fill.
  const ws = wb.addWorksheet(sheetNameFor(`Answers - ${ex.name}`, used), { views: [{ state: "frozen", ySplit: 2 }] });
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });

  // Lines a text takes in a column `width` characters wide.
  const linesIn = (text: string, width: number) =>
    String(text ?? "").split("\n").reduce((n, part) => n + Math.max(1, Math.ceil((part.length * 1.1) / Math.max(1, width - 1))), 0);
  const band = (row: number, text: string, opts: { size: number; fill?: string; color?: string; left?: boolean }) => {
    if (cols > 1) ws.mergeCells(row, 1, row, cols);
    const cell = ws.getCell(row, 1);
    cell.value = text;
    cell.font = { name: FONT, size: opts.size, bold: true, color: { argb: opts.color ?? "FF000000" } };
    cell.alignment = { horizontal: opts.left ? "left" : "center", vertical: "middle", wrapText: true };
    if (opts.fill) cell.fill = solid(opts.fill);
    cell.border = BORDER;
    ws.getRow(row).height = Math.max(20, linesIn(text, tableWidth) * (opts.size + 5) + 6);
  };

  band(1, input.title, { size: 16 });
  band(2, [
    `Course : ${input.courseName}`,
    ...batchLine(lines, input),
    `${ex.activity} : ${ex.name}`,
    ex.location ? `Module : ${ex.location}` : "",
    startDateTime(ex.startDate) ? `Date : ${startDateTime(ex.startDate)}` : "",
    graded ? `Total Marks : ${round1(ex.totalMarks)}` : "Non-graded",
    "Questions & Answers",
  ].filter(Boolean).join("   |   "), { size: 12, fill: FILL_COURSE });

  let row = 4;
  for (const s of answerSections(ex, lines, input.resultOf, input.questionsOf, { showPhase: input.showPhase, split: false })) {
    band(row++, s.title, { size: 12, fill: FILL_STUDENT, color: "FFFFFFFF", left: true });
    band(row++, s.note, { size: 10, fill: FILL_NOTE, left: true });
    headers.forEach((text, i) => {
      const cell = ws.getCell(row, i + 1);
      cell.value = text;
      cell.font = { name: FONT, size: 11, bold: true, color: { argb: "FF000000" } };
      cell.fill = solid(FILL_HEAD);
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = BORDER;
    });
    ws.getRow(row).height = 20;
    row++;
    // Each question is one row, its whole answer in one cell. An answer
    // taller than a row can be (409 points, about 27 lines of code) gets
    // a box merged down over as many rows as it needs — still one cell.
    for (const r of s.rows) {
      const cells = answerCells(r, graded).map(cellText);
      // Code (Consolas 10) takes about 14 points a line, other text 15.
      const tallest = Math.max(
        1,
        ...cells.map((value, i) => linesIn(value, widths[i]) * (i === ANSWER_COL && r.code ? 14 : 15)),
      );
      const height = Math.max(18, tallest + 6);
      const span = Math.ceil(height / EXCEL_ROW_MAX);
      cells.forEach((value, i) => {
        if (span > 1) ws.mergeCells(row, i + 1, row + span - 1, i + 1);
        const cell = ws.getCell(row, i + 1);
        cell.value = value;
        const code = i === ANSWER_COL && r.code;
        cell.font = { name: code ? "Consolas" : FONT, size: code ? 10 : 11, color: { argb: "FF000000" } };
        cell.alignment = { horizontal: ANSWER_LEFT.has(i) ? "left" : "center", vertical: "top", wrapText: true };
        // A merged box's edges are drawn from every cell it covers.
        for (let k = 0; k < span; k++) ws.getCell(row + k, i + 1).border = BORDER;
      });
      for (let k = 0; k < span; k++) ws.getRow(row + k).height = height / span;
      row += span;
    }
    row++;
  }
}

/** The ticked columns of one exercise's sheet. */
function exerciseColumns(
  input: CourseExcelBase & { totalsOf: (student: ReportStudent) => StudentTotals },
  ex: ReportExercise,
  questions: Map<string, QuestionHead>,
): Column<ExerciseCtx>[] {
  const graded = ex.graded;
  const total = round1(ex.totalMarks);
  const cols: Column<ExerciseCtx>[] = [];
  const add = (col: Column<ExerciseCtx> | null) => {
    if (col && !cols.some((c) => c.id === col.id)) cols.push(col);
  };
  // "Absent" once the exercise has closed on a student who never started.
  const status = (text: string): Column<ExerciseCtx> => ({
    id: "status", text, width: 16, value: (c) => (c.absent ? "Absent" : STATUS_LABEL[c.r.status]),
  });
  const mark = (of: (c: ExerciseCtx) => number) => (c: ExerciseCtx): Cell => (c.started ? of(c) : c.absent ? 0 : "");
  // Marks scored in the question (0 when not answered), or — non-graded —
  // the answer's status. Empty for a student who has not started.
  const question = (q: QuestionHead, text: string): Column<ExerciseCtx> => ({
    id: `q_${q.id}`,
    text,
    width: 24,
    value: (c) => {
      const row = c.questions.find((x) => x.questionId === q.id);
      if (!graded) return c.started && row ? QUESTION_STATUS_LABEL[row.status] : "";
      if (!c.started) return c.absent ? 0 : "";
      if (!row || row.status === "pending" || row.status === "not_answered") return row ? 0 : "";
      return round1(row.scored);
    },
  });
  const overall = (c: ExerciseCtx) => input.totalsOf(c.line.student);

  for (const { key, label } of input.fields) {
    const own = studentColumn<ExerciseCtx>(key, label, input);
    if (own) add(own);
    else if (STATUS_KEYS.has(key)) add(status(label));
    // A non-graded exercise records no marks: one Status column stands in.
    else if (!graded && (key === "scale" || MARK_KEYS.has(key) || PERCENT_KEYS.has(key))) add(status("Status"));
    else if (key === "scale") {
      add({
        id: key, text: label, width: 20,
        value: (c) => (c.absent ? "Absent" : c.r.status === "completed" ? c.r.scale || "—" : STATUS_LABEL[c.r.status]),
      });
    } else if (MARK_KEYS.has(key)) add({ id: key, text: `${label} (${total})`, width: 13, value: mark((c) => round1(c.r.scored)) });
    else if (PERCENT_KEYS.has(key)) add({ id: key, text: label, width: 12, value: mark((c) => round1(c.r.percent ?? 0)) });
    else if (key === "attempted") add({ id: key, text: label, width: 12, value: (c) => `${c.r.attempted} / ${c.r.totalQuestions}` });
    else if (key === "exercise") add({ id: key, text: label, width: 30, value: () => ex.name });
    else if (key === "type") add({ id: key, text: label, width: 16, value: () => ex.activity });
    else if (key === "location") add({ id: key, text: label, width: 28, value: () => ex.location || "" });
    else if (key === "overallMarks") {
      add({ id: key, text: label, width: 14, value: (c) => { const t = overall(c); return `${round1(t.scored)} / ${round1(t.total)}`; } });
    } else if (key === "overallPercent") {
      add({ id: key, text: label, width: 12, value: (c) => { const t = overall(c); return t.percent == null ? "" : round1(t.percent); } });
    } else if (key.startsWith("q_")) {
      const q = questions.get(key.slice(2));
      if (q) add(question(q, label));
    } else if (QUESTION_LINE_KEYS.has(key)) {
      for (const q of questions.values()) add(question(q, graded ? `${q.no}. ${q.title} (${round1(q.max)})` : `${q.no}. ${q.title}`));
    }
  }
  // The band tints and counts the Performance Level, else the status.
  return withLevel(cols, ["scale", "status"]);
}

export async function exportExerciseWorkbook(input: CourseExcelBase & {
  exercises: ReportExercise[];
  /** The students an exercise is set for, as list lines. */
  linesFor: (exercise: ReportExercise) => StudentLine[];
  resultOf: (exerciseId: string, studentId: string) => StudentResult;
  /** Read only when a question column is ticked. */
  questionsOf: (exercise: ReportExercise, student: ReportStudent) => QuestionRow[];
  /** For the Overall Marks / Overall % columns. */
  totalsOf: (student: ReportStudent) => StudentTotals;
  /** "With question & answer details": an Answers sheet after each
   *  exercise's sheet. */
  answers?: boolean;
}) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();
  const now = Date.now();
  const withQuestions = wantsQuestions(input.fields);

  // Over every exercise, first — when two or more of them are graded.
  if (input.exercises.filter((ex) => ex.graded).length > 1) {
    const seen = new Set<string>();
    const all: StudentLine[] = [];
    for (const ex of input.exercises) {
      for (const l of input.linesFor(ex)) {
        const key = `${l.student.id}|${l.batchId}`;
        if (!seen.has(key)) { seen.add(key); all.push(l); }
      }
    }
    const scale = buildGradeScale(input.exercises, all, input.resultOf, now);
    if (scale) writeGradeScaleSheet(wb, scale, input, used, runDateOf(scale.exercises)?.text);
  }

  for (const ex of input.exercises) {
    const lines = input.linesFor(ex);
    const closed = Boolean(ex.endDate && new Date(ex.endDate).getTime() < now);

    // The questions, in question order, from any student's rows.
    const qOf = new Map<string, QuestionRow[]>();
    const heads: QuestionHead[] = [];
    if (withQuestions) {
      for (const l of lines) {
        const rows = qOf.get(l.student.id) ?? input.questionsOf(ex, l.student);
        qOf.set(l.student.id, rows);
        for (const q of rows) {
          if (!heads.some((h) => h.id === q.questionId)) heads.push({ id: q.questionId, no: q.no, title: q.title, max: q.max });
        }
      }
    }
    heads.sort((a, b) => a.no - b.no);

    const ctxs: ExerciseCtx[] = lines.map((line) => {
      const r = input.resultOf(ex.id, line.student.id);
      const started = r.status !== "not-started";
      return { line, r, started, absent: !started && closed, questions: qOf.get(line.student.id) || [] };
    });
    const cols = exerciseColumns(input, ex, new Map(heads.map((h) => [h.id, h])));

    writeSheet(wb, {
      name: ex.name,
      date: startDateTime(ex.startDate),
      detail: [
        `Course : ${input.courseName}`,
        ...batchLine(lines, input),
        `${ex.activity} : ${ex.name}`,
        ex.location ? `Module : ${ex.location}` : "",
        ex.graded ? `Total Marks : ${round1(ex.totalMarks)}` : "Non-graded",
      ].filter(Boolean),
      ...sheetBody(cols, ctxs),
      summaryTitle: ex.name,
      gradeScale: buildGradeScale([ex], lines, input.resultOf, now),
    }, input, used);
    if (input.answers) writeAnswerSheet(wb, ex, lines, input, used);
  }

  if (!input.exercises.length) wb.addWorksheet("Report");
  await saveBook(wb, input.filename);
}

// ── Course totals (Totals only) ────────────────────────────────────────────
interface TotalsCtx extends LineCtx {
  t: StudentTotals;
}

export async function exportTotalsWorkbook(input: CourseExcelBase & {
  lines: StudentLine[];
  totalsOf: (student: ReportStudent) => StudentTotals;
  exerciseCount: number;
  /** One "completed / set" column each — the course's own names. */
  activities: { key: string; label: string }[];
  /** The exercises the totals cover — their start dates head the sheet. */
  exercises?: { startDate: string | null }[];
  /** The Grade Scale over those exercises — written on a sheet of its own. */
  gradeScale?: GradeScale | null;
}) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();

  const activityByField = new Map(input.activities.map((a) => [activityFieldKey(a.key), a]));
  const cols: Column<TotalsCtx>[] = [];
  for (const { key, label } of input.fields) {
    const own = studentColumn<TotalsCtx>(key, label, input);
    const activity = activityByField.get(key);
    if (own) cols.push(own);
    else if (activity) {
      cols.push({
        id: key, text: label, width: 14,
        value: ({ t }) => { const c = t.activities[activity.key]; return c ? `${c.done} / ${c.total}` : ""; },
      });
    } else if (key === "marks") cols.push({ id: key, text: label, width: 14, value: ({ t }) => `${round1(t.scored)} / ${round1(t.total)}` });
    else if (key === "percent") cols.push({ id: key, text: label, width: 12, value: ({ t }) => (t.percent == null ? "" : round1(t.percent)) });
    else if (key === "scale") {
      cols.push({ id: key, text: label, width: 20, value: ({ t }) => (t.percent == null ? STATUS_LABEL["not-started"] : t.scale || "—") });
    }
  }

  writeSheet(wb, {
    name: "Course Totals",
    date: input.exercises ? runDateOf(input.exercises)?.text : undefined,
    detail: [
      `Course : ${input.courseName}`,
      ...batchLine(input.lines, input),
      `Totals over ${input.exerciseCount} exercise${input.exerciseCount === 1 ? "" : "s"}`,
    ],
    ...sheetBody(withLevel(cols, ["scale"]), input.lines.map((line) => ({ line, t: input.totalsOf(line.student) }))),
    summaryTitle: "Students",
  }, input, used);
  if (input.gradeScale) writeGradeScaleSheet(wb, input.gradeScale, input, used, runDateOf(input.gradeScale.exercises)?.text);

  await saveBook(wb, input.filename);
}
