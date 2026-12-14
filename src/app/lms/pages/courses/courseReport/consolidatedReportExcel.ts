// Course Report ▸ Report Type ▸ Excel — the Assessment and Module reports,
// laid out like the sheets the team already keeps.
//
// Assessment ("Consolidated TA"):
//   Consolidated        title · "Consolidated Report / Trainer" · Basic Details
//                       | one block per activity: a date row over the
//                       assessment names, then Average and Performance
//                       Level · a Grade Scale count table under the students
//   Assessment Schedule one row per assessment: dates, marks, how it went
//   one sheet each      the students' Performance Level, Score (100), Marks
//                       and every question's marks
//
// Module ("Assignment Tracker"):
//   Consolidated        Reg. No · Name · Email · Phase · Batch · Trainer ·
//                       I Do (N) · We Do (N) · You Do (N) · Total completed
//   one sheet per batch the same students, module by module: I Do (n) ·
//                       We Do (n) · You Do (n) under each module's name,
//                       then the Consolidated block

import type { Workbook, Worksheet } from "exceljs";
import { bandLadder, levelFill, saveBook, SCALE_HEAD_FILL, sheetNameFor, type ExcelBatchInfo } from "./courseReportExcel";
import { round1, runDateOf, startDateTime, type QuestionRow, type ReportExercise, type ReportStudent } from "./reportData";
import { gradeScaleFrom } from "./gradeScale";
import type { StudentLine } from "./courseReportPrint";
import {
  ABSENT, assessmentDates, IN_PROGRESS, YET_TO_ATTEMPT,
  type AssessmentCell, type AssessmentReport, type ScoreMode,
} from "./assessmentReport";
import { spanText, type ModuleLine, type ModuleReport, type ModuleSection, type Span } from "./moduleReport";

type Cell = string | number | null;

// ── Look (the sample sheets' colours) ───────────────────────────────────────
const FONT = "Calibri";
const FILL_TITLE = "FFB4C6E7";
const FILL_SUBTITLE = "FFD9E1F2";
const FILL_GROUP = "FFF8CBAD";
const FILL_HEAD = "FF8EA9DB";
const FILL_DATE = "FFC6E0B4";
const FILL_NAME = "FFFFC000";
const FILL_TRACKER_HEAD = "FFFFE699";
const FILL_TRACKER_TITLE = "FFDDEBF7";
const FILL_NA = "FFF2F2F2";
const THIN = { style: "thin" as const, color: { argb: "FF808080" } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });

interface BaseInput {
  /** Band 1 — "Client – B.Sc" for a degree programme, else the course. */
  title: string;
  courseName: string;
  showPhase: boolean;
  batchInfo: (batchId: string) => ExcelBatchInfo | undefined;
  /** "Phase : Phase I | Batch : Batch A" — what the report was run for. */
  scopeLine: string;
  filename: string;
}

const newBook = async (): Promise<Workbook> => {
  const ExcelJS = (await import("exceljs")).default;
  return new ExcelJS.Workbook();
};

const trainersOf = (lines: StudentLine[], base: BaseInput): string[] => {
  const out: string[] = [];
  for (const l of lines) {
    for (const t of base.batchInfo(l.batchId)?.trainers || []) if (t && !out.includes(t)) out.push(t);
  }
  return out;
};

const batchName = (line: StudentLine, base: BaseInput) => base.batchInfo(line.batchId)?.name || line.batch || "No batch";

/** A cell's look in one go. */
function style(
  ws: Worksheet,
  row: number,
  col: number,
  value: Cell,
  opts: { bold?: boolean; size?: number; fill?: string; color?: string; align?: "left" | "center"; wrap?: boolean; italic?: boolean } = {},
) {
  const cell = ws.getCell(row, col);
  cell.value = value === null ? "" : value;
  cell.font = { name: FONT, size: opts.size ?? 11, bold: opts.bold, italic: opts.italic, color: { argb: opts.color ?? "FF000000" } };
  cell.alignment = { horizontal: opts.align ?? "center", vertical: "middle", wrapText: opts.wrap ?? true };
  if (opts.fill) cell.fill = solid(opts.fill);
  cell.border = BORDER;
  return cell;
}

/** A merged band across columns [c1, c2] (and rows [r1, r2]). */
function band(ws: Worksheet, r1: number, c1: number, r2: number, c2: number, value: Cell, opts: Parameters<typeof style>[4] = {}) {
  if (r2 > r1 || c2 > c1) ws.mergeCells(r1, c1, r2, c2);
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) ws.getCell(r, c).border = BORDER;
  return style(ws, r1, c1, value, opts);
}

/** Merges a column's runs of equal keys (Phase, Batch, Trainer) down the rows. */
function mergeRuns(ws: Worksheet, firstRow: number, col: number, keys: string[]) {
  for (let i = 0; i < keys.length;) {
    let j = i;
    while (j < keys.length && keys[j] === keys[i]) j++;
    if (j - i > 1) ws.mergeCells(firstRow + i, col, firstRow + j - 1, col);
    const cell = ws.getCell(firstRow + i, col);
    cell.font = { name: FONT, size: 11, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    i = j;
  }
}

const lineCount = (s: string) => s.split("\n").length;

// ── The student's own columns ───────────────────────────────────────────────
interface BasicCol { text: string; width: number; value: (l: StudentLine, i: number) => Cell; left?: boolean; merge?: (l: StudentLine) => string }

function basicColumns(base: BaseInput, opts: { trainer?: boolean } = {}): BasicCol[] {
  const cols: BasicCol[] = [
    { text: "S.No", width: 7, value: (_l, i) => i + 1 },
    { text: "Register Number", width: 20, value: (l) => l.student.regNo || "" },
    { text: "Name of the Student", width: 30, value: (l) => l.student.name, left: true },
    { text: "Email Id", width: 34, value: (l) => l.student.email || "", left: true },
  ];
  if (base.showPhase) cols.push({ text: "Phase", width: 14, value: (l) => l.phase || "", merge: (l) => l.phase });
  cols.push({ text: "Batch", width: 18, value: (l) => batchName(l, base), merge: (l) => `${l.phase}|${l.batchId}` });
  if (opts.trainer) {
    cols.push({
      text: "Trainer",
      width: 24,
      value: (l) => (base.batchInfo(l.batchId)?.trainers || []).join(" & "),
      merge: (l) => `${l.phase}|${l.batchId}`,
    });
  }
  return cols;
}

function writeBasic(ws: Worksheet, cols: BasicCol[], lines: StudentLine[], firstRow: number) {
  lines.forEach((l, i) => {
    cols.forEach((c, ci) => style(ws, firstRow + i, ci + 1, c.value(l, i), { align: c.left ? "left" : "center", wrap: !c.left }));
  });
  cols.forEach((c, ci) => { if (c.merge) mergeRuns(ws, firstRow, ci + 1, lines.map(c.merge)); });
}

// ═══ Assessment report ══════════════════════════════════════════════════════

export interface AssessmentExcelInput extends BaseInput {
  report: AssessmentReport;
  scoreMode: ScoreMode;
  questionsOf: (exercise: ReportExercise, student: ReportStudent) => QuestionRow[];
}

const scoreOf = (c: AssessmentCell, mode: ScoreMode): Cell => {
  if (c.kind === "absent") return "A";
  if (c.kind === "open") return "-";
  if (c.kind === "na") return "";
  return round1((mode === "marks" ? c.marks : c.percent) ?? 0);
};

const scoreHead = (ex: ReportExercise, mode: ScoreMode) =>
  mode === "marks" ? `Marks (${round1(ex.totalMarks)})` : "Score (100)";

function paintScore(ws: Worksheet, row: number, col: number, c: AssessmentCell, mode: ScoreMode) {
  const cell = style(ws, row, col, scoreOf(c, mode), {
    color: c.kind === "absent" ? "FFC00000" : c.kind === "open" ? "FF808080" : c.completed ? "FF000000" : "FF9C5700",
    bold: c.kind === "absent",
    italic: c.kind === "score" && !c.completed,
    fill: c.kind === "na" ? FILL_NA : undefined,
  });
  if (c.kind === "score" && !c.completed) cell.note = "In progress — not submitted yet";
}

function paintLevel(ws: Worksheet, row: number, col: number, level: string, ladder?: string[]) {
  const tone = level ? levelFill(level, ladder) : null;
  style(ws, row, col, level || "-", { bold: Boolean(level), fill: tone?.fill, color: tone?.font ?? "FF808080" });
}

export async function exportAssessmentWorkbook(input: AssessmentExcelInput) {
  const wb = await newBook();
  const used = new Set<string>();
  const { report, scoreMode } = input;
  const lines = report.rows.map((r) => r.line);
  const trainers = trainersOf(lines, input);
  const trainerLine = trainers.length ? `Trainer : ${trainers.join(", ")}` : "";
  const multi = report.groups.length > 1;

  // ── Consolidated ──
  {
    const basic = basicColumns(input);
    const nb = basic.length;
    const ws = wb.addWorksheet(sheetNameFor("Consolidated", used), { views: [{ state: "frozen", ySplit: 5, xSplit: 3 }] });
    basic.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });

    // Columns after the basic ones: per group, its assessments + Average + Level.
    type Slot = { kind: "score"; ex: ReportExercise } | { kind: "avg" | "level"; group: string | null };
    const slots: Slot[] = [];
    const groupSpans: { label: string; from: number; to: number }[] = [];
    for (const g of report.groups) {
      const from = nb + slots.length + 1;
      for (const ex of g.exercises) slots.push({ kind: "score", ex });
      slots.push({ kind: "avg", group: g.key }, { kind: "level", group: g.key });
      groupSpans.push({ label: g.label, from, to: nb + slots.length });
    }
    if (multi) {
      const from = nb + slots.length + 1;
      slots.push({ kind: "avg", group: null }, { kind: "level", group: null });
      groupSpans.push({ label: "Overall", from, to: nb + slots.length });
    }
    const last = nb + slots.length;
    slots.forEach((s, i) => { ws.getColumn(nb + i + 1).width = s.kind === "score" ? 22 : s.kind === "avg" ? 13 : 18; });

    const when = runDateOf(report.exercises);
    const subtitle = [
      "Consolidated Report", `Course : ${input.courseName}`, input.scopeLine, trainerLine,
      when ? `Date : ${when.text}` : "",
    ].filter(Boolean).join("\n");
    band(ws, 1, 1, 1, last, input.title, { bold: true, size: 20, fill: FILL_TITLE });
    ws.getRow(1).height = 34;
    band(ws, 2, 1, 2, last, subtitle, { bold: true, size: 14, fill: FILL_SUBTITLE });
    ws.getRow(2).height = Math.max(40, lineCount(subtitle) * 19 + 6);
    band(ws, 3, 1, 3, nb, "Basic Details", { bold: true, size: 13, fill: FILL_GROUP });
    for (const g of groupSpans) band(ws, 3, g.from, 3, g.to, g.label === "Overall" ? "Overall" : `Scores — ${g.label}`, { bold: true, size: 13, fill: FILL_GROUP });
    ws.getRow(3).height = 24;

    basic.forEach((c, i) => band(ws, 4, i + 1, 5, i + 1, c.text, { bold: true, size: 12, fill: FILL_HEAD }));
    slots.forEach((s, i) => {
      const col = nb + i + 1;
      if (s.kind === "score") {
        style(ws, 4, col, assessmentDates(s.ex) || "No dates", { bold: true, size: 11, fill: FILL_DATE });
        style(ws, 5, col, `${s.ex.name}\n${scoreHead(s.ex, scoreMode)}`, { bold: true, size: 11, fill: FILL_NAME });
      } else {
        band(ws, 4, col, 5, col, s.kind === "avg" ? "Average (100)" : "Performance Level", { bold: true, size: 12, fill: FILL_HEAD });
      }
    });
    ws.getRow(4).height = 30;
    const nameLines = Math.max(2, ...report.exercises.map((ex) => Math.ceil(ex.name.length / 20) + 1));
    ws.getRow(5).height = Math.min(nameLines, 6) * 16 + 6;

    const first = 6;
    writeBasic(ws, basic, lines, first);
    const ladder = bandLadder(report.exercises);
    report.rows.forEach((row, i) => {
      const r = first + i;
      slots.forEach((s, si) => {
        const col = nb + si + 1;
        if (s.kind === "score") { paintScore(ws, r, col, row.cells.get(s.ex.id)!, scoreMode); return; }
        const st = s.group ? row.groups.get(s.group)! : row.overall;
        if (s.kind === "avg") style(ws, r, col, st.average == null ? "-" : round1(st.average), { color: st.average == null ? "FF808080" : "FF000000" });
        else paintLevel(ws, r, col, st.level, ladder);
      });
    });

    // Grade scale: students per band of each assessment (its own bands,
    // with their ranges), Absent and Total — under the assessment's column.
    const top = first + report.rows.length + 2;
    const labelCol = nb;
    const scale = gradeScaleFrom(report, lines);
    if (scale) {
      const at = new Map(scale.exercises.map((ex, i) => [ex.id, i]));
      style(ws, top, labelCol, scale.title, { bold: true, fill: "FF344B63", color: "FFFFFFFF" });
      style(ws, top + 1, labelCol, "Grade Scale", { bold: true, fill: SCALE_HEAD_FILL });
      slots.forEach((s, si) => {
        if (s.kind === "score") style(ws, top + 1, nb + si + 1, `${s.ex.name} (100)`, { bold: true, fill: SCALE_HEAD_FILL });
      });
      ws.getRow(top + 1).height = Math.min(nameLines, 6) * 16;
      // The label cell takes the level's colour; the counts stay white. All black text.
      const scaleLadder = bandLadder(scale.exercises);
      scale.rows.forEach((row, li) => {
        const r = top + 2 + li;
        const tone = row.kind === "total" ? null : levelFill(row.level, scaleLadder);
        style(ws, r, labelCol, row.label, { bold: true, fill: tone?.fill, color: tone?.font, align: "left" });
        slots.forEach((s, si) => {
          if (s.kind !== "score") return;
          style(ws, r, nb + si + 1, row.values[at.get(s.ex.id) ?? -1] ?? 0, { bold: row.kind !== "band" });
        });
      });
    }
  }

  // ── Assessment Schedule ──
  {
    const ws = wb.addWorksheet(sheetNameFor("Assessment Schedule", used), { views: [{ state: "frozen", ySplit: 3 }] });
    const heads: [string, number][] = [
      ["S.No", 7], ["Assessment", 34], ["Activity", 16], ["Module › Topic", 34], ["Start Date & Time", 22], ["End Date & Time", 22],
      ["Questions", 11], ["Total Marks", 12], ["Students", 11], ["Attempted", 11], ["Completed", 12], ["Absent", 10], ["Average Score (100)", 14],
    ];
    heads.forEach(([, w], i) => { ws.getColumn(i + 1).width = w; });
    band(ws, 1, 1, 1, heads.length, input.title, { bold: true, size: 18, fill: FILL_TITLE });
    ws.getRow(1).height = 30;
    const sub = ["Assessment Schedule", `Course : ${input.courseName}`, input.scopeLine].filter(Boolean).join("\n");
    band(ws, 2, 1, 2, heads.length, sub, { bold: true, size: 13, fill: FILL_SUBTITLE });
    ws.getRow(2).height = lineCount(sub) * 18 + 6;
    heads.forEach(([t], i) => style(ws, 3, i + 1, t, { bold: true, fill: FILL_HEAD }));
    ws.getRow(3).height = 32;
    const day = (iso: string | null) => startDateTime(iso) || "-";
    report.exercises.forEach((ex, i) => {
      const seen = new Set<string>();
      let students = 0, attempted = 0, completed = 0, absent = 0, sum = 0, n = 0;
      for (const row of report.rows) {
        if (seen.has(row.line.student.id)) continue;
        seen.add(row.line.student.id);
        const c = row.cells.get(ex.id)!;
        if (c.kind === "na") continue;
        students += 1;
        if (c.kind === "absent") absent += 1;
        if (c.kind === "score") {
          attempted += 1;
          if (c.completed) { completed += 1; sum += c.percent ?? 0; n += 1; }
        }
      }
      const r = 4 + i;
      const values: Cell[] = [
        i + 1, ex.name, ex.activity, ex.location || "-", day(ex.startDate), day(ex.endDate),
        ex.questionCount, round1(ex.totalMarks), students, attempted, completed, absent, n ? round1(sum / n) : "-",
      ];
      values.forEach((v, ci) => style(ws, r, ci + 1, v, { align: ci === 1 || ci === 3 ? "left" : "center" }));
    });
  }

  // ── One sheet per assessment ──
  for (const ex of report.exercises) {
    const rows = report.rows.filter((r) => r.cells.get(ex.id)!.kind !== "na");
    const exLines = rows.map((r) => r.line);
    const basic = basicColumns(input);
    const nb = basic.length;

    // The questions, in order, from any student's rows.
    const qOf = new Map<string, QuestionRow[]>();
    const heads: { id: string; no: number; title: string; max: number }[] = [];
    for (const l of exLines) {
      if (qOf.has(l.student.id)) continue;
      const qs = input.questionsOf(ex, l.student);
      qOf.set(l.student.id, qs);
      for (const q of qs) if (!heads.some((h) => h.id === q.questionId)) heads.push({ id: q.questionId, no: q.no, title: q.title, max: q.max });
    }
    heads.sort((a, b) => a.no - b.no);

    const scoreCols = ["Status", "Performance Level", "Score (100)", `Marks (${round1(ex.totalMarks)})`];
    const last = nb + scoreCols.length + heads.length;
    const ws = wb.addWorksheet(sheetNameFor(ex.name, used), { views: [{ state: "frozen", ySplit: 4, xSplit: 3 }] });
    basic.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });
    [14, 18, 12, 12].forEach((w, i) => { ws.getColumn(nb + i + 1).width = w; });
    heads.forEach((_h, i) => { ws.getColumn(nb + scoreCols.length + i + 1).width = 20; });

    const exTrainers = trainersOf(exLines, input);
    const detail = [
      `${ex.activity} : ${ex.name}`,
      ex.location ? `Module : ${ex.location}` : "",
      [
        assessmentDates(ex) ? `Start : ${assessmentDates(ex)}` : "",
        startDateTime(ex.endDate) ? `End : ${startDateTime(ex.endDate)}` : "",
        `Total Marks : ${round1(ex.totalMarks)}`,
        `Questions : ${ex.questionCount}`,
      ]
        .filter(Boolean).join("   |   "),
      exTrainers.length ? `Trainer : ${exTrainers.join(", ")}` : "",
    ].filter(Boolean).join("\n");
    band(ws, 1, 1, 1, last, input.title, { bold: true, size: 18, fill: FILL_TITLE });
    ws.getRow(1).height = 30;
    band(ws, 2, 1, 2, last, detail, { bold: true, size: 13, fill: FILL_SUBTITLE });
    ws.getRow(2).height = lineCount(detail) * 18 + 8;
    band(ws, 3, 1, 3, nb, "Basic Details", { bold: true, size: 12, fill: FILL_GROUP });
    band(ws, 3, nb + 1, 3, nb + scoreCols.length, "Scores", { bold: true, size: 12, fill: FILL_GROUP });
    if (heads.length) band(ws, 3, nb + scoreCols.length + 1, 3, last, "Question-wise Marks", { bold: true, size: 12, fill: FILL_GROUP });
    basic.forEach((c, i) => style(ws, 4, i + 1, c.text, { bold: true, fill: FILL_HEAD }));
    scoreCols.forEach((t, i) => style(ws, 4, nb + i + 1, t, { bold: true, fill: FILL_HEAD }));
    heads.forEach((h, i) => style(ws, 4, nb + scoreCols.length + i + 1, `Q${h.no}. ${h.title} (${round1(h.max)})`, { bold: true, fill: FILL_NAME }));
    const longest = Math.max(1, ...heads.map((h) => Math.ceil((h.title.length + 10) / 18)));
    ws.getRow(4).height = Math.min(longest, 5) * 15 + 8;

    const first = 5;
    writeBasic(ws, basic, exLines, first);
    const exLadder = bandLadder([ex]);
    rows.forEach((row, i) => {
      const r = first + i;
      const c = row.cells.get(ex.id)!;
      const status = c.kind === "absent" ? ABSENT : c.kind === "open" ? YET_TO_ATTEMPT : c.completed ? "Completed" : IN_PROGRESS;
      style(ws, r, nb + 1, status, { color: c.kind === "absent" ? "FFC00000" : "FF000000" });
      paintLevel(ws, r, nb + 2, c.kind === "score" && c.completed ? c.level : c.kind === "absent" ? ABSENT : "", exLadder);
      style(ws, r, nb + 3, c.kind === "score" ? round1(c.percent ?? 0) : c.kind === "absent" ? "A" : "-");
      style(ws, r, nb + 4, c.kind === "score" ? round1(c.marks ?? 0) : c.kind === "absent" ? "A" : "-");
      const qs = qOf.get(row.line.student.id) || [];
      heads.forEach((h, hi) => {
        const q = qs.find((x) => x.questionId === h.id);
        const v: Cell = c.kind !== "score" ? (c.kind === "absent" ? 0 : "-")
          : !q || q.status === "pending" || q.status === "not_answered" ? 0 : round1(q.scored);
        style(ws, r, nb + scoreCols.length + hi + 1, v);
      });
    });
  }

  await saveBook(wb, input.filename);
}

// ═══ Module report ══════════════════════════════════════════════════════════

export interface ModuleExcelInput extends BaseInput {
  report: ModuleReport;
}

const spanOf = (values: number[]): Span =>
  values.length ? { min: Math.min(...values), max: Math.max(...values) } : { min: 0, max: 0 };

const headText = (label: string, s: Span) => `${label} (${spanText(s)})`;

const doneCell = (f: { total: number; done: number }): Cell => (f.total > 0 ? f.done : "Nil");

export async function exportModuleWorkbook(input: ModuleExcelInput) {
  const wb = await newBook();
  const used = new Set<string>();
  const { report } = input;
  const allLines = report.lines.map((l) => l.line);
  const sections = report.sections;
  const k = sections.length;
  const dateLine = (lines: ModuleLine[]) => {
    const when = runDateOf(lines.flatMap((l) => l.dates));
    return when ? `Date : ${when.text}` : "";
  };

  // ── Consolidated ──
  {
    const basic = basicColumns(input, { trainer: true });
    const nb = basic.length;
    const heads = [
      ...sections.map((s) => headText(s.label, report.totalHeads[s.key])),
      `Total No. of Completed (${spanText(report.totalHeads.all)})`,
    ];
    const last = nb + heads.length;
    const ws = wb.addWorksheet(sheetNameFor("Consolidated", used), { views: [{ state: "frozen", ySplit: 2, xSplit: 3 }] });
    basic.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });
    heads.forEach((_h, i) => { ws.getColumn(nb + i + 1).width = i === k ? 18 : 14; });

    const trainers = trainersOf(allLines, input);
    const title = [input.title, "Module Tracker", trainers.length ? `Trainers - ${trainers.join(" / ")}` : "", input.scopeLine, dateLine(report.lines)]
      .filter(Boolean).join("\n");
    band(ws, 1, 1, 1, last, title, { bold: true, size: 13, fill: FILL_TRACKER_TITLE });
    ws.getRow(1).height = lineCount(title) * 19 + 8;
    basic.forEach((c, i) => style(ws, 2, i + 1, c.text, { bold: true, size: 12, fill: FILL_TRACKER_HEAD }));
    heads.forEach((t, i) => style(ws, 2, nb + i + 1, t, { bold: true, size: 12, fill: FILL_TRACKER_HEAD }));
    ws.getRow(2).height = 36;

    writeBasic(ws, basic, allLines, 3);
    report.lines.forEach((l, i) => {
      sections.forEach((s, si) => style(ws, 3 + i, nb + si + 1, doneCell(l.totals[s.key])));
      style(ws, 3 + i, nb + k + 1, l.done, { bold: true });
    });
  }

  // ── One sheet per batch, module by module ──
  const groups: { key: string; lines: ModuleLine[] }[] = [];
  for (const l of report.lines) {
    const key = `${l.line.phase}|${l.line.batchId}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.lines.push(l);
    else groups.push({ key, lines: [l] });
  }
  for (const g of groups) {
    const lines = g.lines.map((l) => l.line);
    const first0 = lines[0];
    const basic = basicColumns(input, { trainer: true });
    const nb = basic.length;
    const modules = report.modules.filter((m) =>
      g.lines.some((l) => sections.some((s) => (l.by.get(m.id)?.[s.key].total || 0) > 0)));
    const sectionSpan = (moduleId: string, key: ModuleSection) => spanOf(g.lines.map((l) => l.by.get(moduleId)?.[key].total || 0));
    const totalSpan = (key: ModuleSection) => spanOf(g.lines.map((l) => l.totals[key].total));
    const last = nb + modules.length * k + k + 1;

    const name = [input.showPhase ? first0.phase : "", batchName(first0, input)].filter(Boolean).join(" · ");
    const ws = wb.addWorksheet(sheetNameFor(name || "Students", used), { views: [{ state: "frozen", ySplit: 3, xSplit: 3 }] });
    basic.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });
    for (let c = nb + 1; c <= last; c++) ws.getColumn(c).width = 12;
    ws.getColumn(last).width = 16;

    const trainers = trainersOf(lines, input);
    const title = [input.title, `Module Tracker — ${name || "Students"}`, trainers.length ? `Trainer - ${trainers.join(" / ")}` : "", dateLine(g.lines)]
      .filter(Boolean).join("\n");
    band(ws, 1, 1, 1, last, title, { bold: true, size: 13, fill: FILL_TRACKER_TITLE });
    ws.getRow(1).height = lineCount(title) * 19 + 8;
    basic.forEach((c, i) => band(ws, 2, i + 1, 3, i + 1, c.text, { bold: true, size: 12, fill: FILL_TRACKER_HEAD }));
    modules.forEach((m, mi) => {
      const c0 = nb + mi * k + 1;
      band(ws, 2, c0, 2, c0 + k - 1, m.phase && input.showPhase ? `${m.title}\n(${m.phase})` : m.title, { bold: true, size: 12, fill: FILL_TRACKER_HEAD });
      sections.forEach((s, si) => style(ws, 3, c0 + si, headText(s.label, sectionSpan(m.id, s.key)), { bold: true, fill: FILL_TRACKER_HEAD }));
    });
    const cons = nb + modules.length * k + 1;
    band(ws, 2, cons, 2, cons + k, "Consolidated", { bold: true, size: 12, fill: FILL_TRACKER_HEAD });
    sections.forEach((s, si) => style(ws, 3, cons + si, headText(s.label, totalSpan(s.key)), { bold: true, fill: FILL_TRACKER_HEAD }));
    style(ws, 3, cons + k, `Total No. of Completed (${spanText(spanOf(g.lines.map((l) => l.set)))})`, { bold: true, fill: FILL_TRACKER_HEAD });
    const longest = Math.max(1, ...modules.map((m) => Math.ceil(m.title.length / 30)));
    ws.getRow(2).height = Math.min(longest + (input.showPhase ? 1 : 0), 4) * 17 + 10;
    ws.getRow(3).height = 32;

    writeBasic(ws, basic, lines, 4);
    g.lines.forEach((l, i) => {
      const r = 4 + i;
      modules.forEach((m, mi) => {
        const f = l.by.get(m.id)!;
        sections.forEach((s, si) => style(ws, r, nb + mi * k + si + 1, doneCell(f[s.key])));
      });
      sections.forEach((s, si) => style(ws, r, cons + si, doneCell(l.totals[s.key]), { bold: true }));
      style(ws, r, cons + k, l.done, { bold: true });
    });
  }

  await saveBook(wb, input.filename);
}
