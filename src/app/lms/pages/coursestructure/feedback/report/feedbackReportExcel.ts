// report/feedbackReportExcel.ts
//
// The Feedback Report's Excel workbook: one sheet per report, each headed by
// the course, feedback, trainer, batch and start / end date-time, then a
// filterable header row and the records, in the colours, columns and lines of
// the format the team sends out. The print preview's Excel View draws this
// same workbook, so what staff see is the file they download.

import type { Workbook, Worksheet } from 'exceljs';
import type { FieldRow } from '@/app/lms/pages/businessreports/components/PrintPreviewModal';
import type { ReportDetail } from './feedbackReportDetails';

export type FeedbackSheet = {
  /** Sheet tab and heading (Excel allows 31 characters). */
  name: string;
  fields: FieldRow[];
  defaultEnabled: Set<string>;
  /** By field key: an Excel heading that differs from the printed column's. */
  headings?: Record<string, string>;
  /** Keyed by FieldRow.dataKey. */
  rows: Record<string, string>[];
};

const WIDTHS: Record<string, number> = {
  title: 36, trainer: 26, trainers: 36, window: 28, created: 16, questions: 13, responses: 15, rate: 17, students: 13, forms: 11, published: 13, inactive: 12,
  parameter: 48, name: 30, email: 32, comments: 50, completion: 24, submitted: 24, track: 20, batch: 22, status: 16, percentage: 14, code: 9, avg: 17,
};
const LINE_PT = 15;
/** Holds "Start date & time", the longest of the details' labels. */
const LABEL_WIDTH = 18;
const STATUS_COLOR: Record<string, string> = { Submitted: 'FF15803D', 'Not submitted': 'FFB91C1C', AB: 'FFB91C1C' };
const thin = (argb: string) => ({ style: 'thin' as const, color: { argb } });
const black = thin('FF000000');
const border = { top: black, bottom: black, left: black, right: black };
const headBorder = { left: thin('FFD0D5DD'), right: thin('FFD0D5DD') };
const bold = (argb: string, size = 11) => ({ name: 'Calibri', bold: true, size, color: { argb } });
const solid = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });
const sum = (list: number[]) => list.reduce((total, n) => total + n, 0);
const isQuestion = (key: string) => /^q\d+$/.test(key);
const isNumber = (key: string) => /^(g|q)\d+$/.test(key) || key === 'total' || key === 'avg';
const isCentred = (key: string) => isNumber(key) || key === 'code' || key === 'percentage';
const widthOf = (key: string) => WIDTHS[key] ?? (isQuestion(key) ? 22 : 10);
// Lines a text takes in a column — Excel does not size a row whose height is
// left out until it is edited, and the Excel View never does.
// Words move to the next line whole. A column's width counts Calibri digits,
// so each letter is measured against a digit; one not listed is as wide.
const LETTERS: [RegExp, number][] = [
  [/[ijlI .,:;!'|·]/, 0.5],
  [/[f()[\]-]/, 0.6],
  [/[rtJ]/, 0.7],
  [/[csz/"L]/, 0.8],
  [/[aegkvxy]/, 0.95],
  [/[w%&]/, 1.4],
  [/m/, 1.6],
  [/[MW@]|[^ -ÿ]/, 1.8],
  [/[A-Z]/, 1.2],
];
const textWidth = (text: string) => sum([...text].map((ch) => LETTERS.find(([letters]) => letters.test(ch))?.[1] ?? 1));
const SPACE = 0.5;
const linesIn = (text: string, width: number) => {
  const room = Math.max(4, (width - 0.7) / 1.06);
  return text.split('\n').reduce((total, part) => {
    let lines = 1;
    let used = 0;
    for (const word of part.split(' ')) {
      const w = textWidth(word);
      if (used && used + SPACE + w > room) { lines++; used = 0; }
      if (w > room) { lines += Math.ceil(w / room) - 1; used = w % room; } else used += (used ? SPACE : 0) + w;
    }
    return total + lines;
  }, 0);
};
const argb = (hex: string) => `FF${hex.slice(1).toUpperCase()}`;

/** A coloured title bar and the report's details over an empty sheet's columns
 *  (`widths` are theirs). Returns the row right under them, where the table
 *  starts and `ws.addRow` continues. */
export function writeReportHead(
  ws: Worksheet,
  { title, details, widths }: { title: string; details: ReportDetail[]; widths: number[] },
): number {
  // On a screen scaled above 100%, Excel opens a sheet that has no view with
  // its rows too short for their text.
  if (!ws.views.length) ws.views = [{}];
  const columns = widths.length;
  let row = 1;
  if (columns > 1) ws.mergeCells(row, 1, row, columns);
  const heading = ws.getCell(row, 1);
  heading.value = title;
  heading.font = bold('FFFFFFFF', 15);
  heading.fill = solid('FF8DB4E2');
  heading.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(row).height = 19;
  row++;

  // The label takes as many of the first columns as it needs, the value the rest.
  let labelSpan = 1;
  while (labelSpan < columns - 1 && sum(widths.slice(0, labelSpan)) < LABEL_WIDTH) labelSpan++;
  const labelWidth = sum(widths.slice(0, labelSpan));
  const valueWidth = sum(widths.slice(labelSpan));
  details.forEach(({ label, value, color }) => {
    if (columns === 1) {
      const only = ws.getCell(row, 1);
      only.value = `${label}: ${value}`;
      only.font = { bold: true, color: { argb: argb(color) } };
      only.alignment = { vertical: 'middle', wrapText: true };
      ws.getRow(row).height = linesIn(`${label}: ${value}`, widths[0] * 0.9) * 16 + 4;
    } else {
      if (labelSpan > 1) ws.mergeCells(row, 1, row, labelSpan);
      if (columns > labelSpan + 1) ws.mergeCells(row, labelSpan + 1, row, columns);
      const name = ws.getCell(row, 1);
      name.value = label;
      name.font = bold('FF344054', 12);
      name.fill = solid('FFFFF7ED');
      name.alignment = { vertical: 'middle', wrapText: true };
      name.border = border;
      const cell = ws.getCell(row, labelSpan + 1);
      cell.value = value;
      cell.font = bold(argb(color), 12);
      cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      cell.border = border;
      ws.getRow(row).height = Math.max(linesIn(label, labelWidth * 0.92), linesIn(value, valueWidth * 0.9)) * LINE_PT;
    }
    row++;
  });
  return row;
}

export async function buildFeedbackWorkbook(
  sheets: { sheet: FeedbackSheet; keys: string[] }[],
  meta: { details: ReportDetail[]; filters: string },
): Promise<Workbook> {
  const ExcelJS = (await import('exceljs')).default;
  const book = new ExcelJS.Workbook();
  book.created = new Date();
  const details = [...meta.details, ...(meta.filters ? [{ label: 'Filters', value: meta.filters, color: '#475467' }] : [])];

  for (const { sheet, keys } of sheets) {
    const ws = book.addWorksheet(sheet.name.slice(0, 31));
    const byKey = new Map(sheet.fields.map((f) => [f.key, f]));
    const fields = keys.map((k) => byKey.get(k)).filter((f): f is FieldRow => Boolean(f));
    const columns = fields.length + 1;
    const own = fields.map((f) => widthOf(f.key));
    // The details' labels sit in the S. No. column, so it is as wide as they
    // need. A sheet of few columns keeps it slim — there the labels run over
    // the next column too — and its rows close together.
    const slim = fields.length <= 3 && sum(own.slice(1)) >= 36;
    const widths = [slim ? 10 : LABEL_WIDTH, ...own];
    widths.forEach((width, i) => { ws.getColumn(i + 1).width = width; });

    let row = writeReportHead(ws, { title: sheet.name, details, widths });

    // ── Header ── a question's column carries its full text here.
    const headerRow = row;
    const labels = ['S. No.', ...fields.map((f) => sheet.headings?.[f.key] ?? (isQuestion(f.key) ? f.label : f.column))];
    // Beside the questions, the name's heading is centred like theirs.
    const rated = fields.some((f) => isQuestion(f.key));
    labels.forEach((label, i) => {
      const cell = ws.getCell(row, i + 1);
      const key = i === 0 ? '' : fields[i - 1].key;
      cell.value = label;
      cell.font = bold('FFFFFFFF');
      cell.fill = solid('FF5A7690');
      cell.alignment = { horizontal: i === 0 || isCentred(key) || (rated && key === 'name') ? 'center' : 'left', vertical: 'middle', wrapText: true };
      cell.border = headBorder;
    });
    ws.getRow(row).height = Math.max(24, Math.max(...labels.map((l, i) => linesIn(l, widths[i]))) * LINE_PT);
    row++;

    // ── Records ── counts, ratings and percentages are real numbers.
    sheet.rows.forEach((record, index) => {
      const texts = [String(index + 1), ...fields.map((f) => record[f.dataKey] ?? '')];
      texts.forEach((text, i) => {
        const cell = ws.getCell(row, i + 1);
        const key = i === 0 ? '' : fields[i - 1].key;
        if (i === 0) cell.value = index + 1;
        else if (key === 'percentage' && text.endsWith('%')) {
          cell.value = Number((Number(text.slice(0, -1)) / 100).toFixed(4));
          cell.numFmt = '0%';
        } else if (isNumber(key) && text !== '' && !Number.isNaN(Number(text))) cell.value = Number(text);
        else cell.value = text;
        cell.alignment = { horizontal: i === 0 || isCentred(key) || key === 'status' ? 'center' : 'left', vertical: 'middle', wrapText: true };
        cell.border = border;
        if (key === 'status' && STATUS_COLOR[text]) cell.font = bold(STATUS_COLOR[text]);
      });
      // A long comment gets a line to spare: other screens wrap it a little differently.
      const lines = Math.max(...texts.map((t, i) => linesIn(t, widths[i])));
      ws.getRow(row).height = Math.min(400, Math.max(slim ? LINE_PT : 25, (lines > 3 ? lines + 1 : lines) * LINE_PT));
      row++;
    });

    if (sheet.rows.length) {
      ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: row - 1, column: columns } };
    } else {
      if (columns > 1) ws.mergeCells(row, 1, row, columns);
      const cell = ws.getCell(row, 1);
      cell.value = 'No records yet.';
      cell.font = { italic: true, color: { argb: 'FF64748B' } };
      cell.alignment = { horizontal: 'center' };
    }
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }

  return book;
}
