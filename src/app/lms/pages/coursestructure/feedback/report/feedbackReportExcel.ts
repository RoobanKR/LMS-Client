// report/feedbackReportExcel.ts
//
// The Feedback Report's Excel workbook: one sheet per report, each headed by
// the course, feedback, trainer, batch and start / end date-time, then a
// filterable header row and the records. The print preview's Excel View draws
// this same workbook, so what staff see is the file they download.

import type { Workbook, Worksheet } from 'exceljs';
import type { FieldRow } from '@/app/lms/pages/businessreports/components/PrintPreviewModal';
import { REPORT_ACCENT, type ReportDetail } from './feedbackReportDetails';

export type FeedbackSheet = {
  /** Sheet tab and heading (Excel allows 31 characters). */
  name: string;
  fields: FieldRow[];
  defaultEnabled: Set<string>;
  /** Keyed by FieldRow.dataKey. */
  rows: Record<string, string>[];
};

const WIDTHS: Record<string, number> = {
  title: 36, trainer: 26, trainers: 36, window: 28, created: 16, questions: 13, responses: 15, rate: 17, students: 13, forms: 11, published: 13, inactive: 12,
  parameter: 48, name: 30, email: 32, comments: 48, completion: 24, submitted: 24, track: 20, batch: 22, status: 16, percentage: 14, code: 9, avg: 10,
};
const LINE_PT = 15;
const STATUS_COLOR: Record<string, string> = { Submitted: 'FF15803D', 'Not submitted': 'FFB91C1C' };
const line = { style: 'thin' as const, color: { argb: 'FFD0D5DD' } };
const border = { top: line, bottom: line, left: line, right: line };
const isQuestion = (key: string) => /^q\d+$/.test(key);
const isNumber = (key: string) => /^(g|q)\d+$/.test(key) || key === 'total' || key === 'avg';
const isCentred = (key: string) => isNumber(key) || key === 'code' || key === 'percentage';
const widthOf = (key: string) => WIDTHS[key] ?? (isQuestion(key) ? 22 : 10);
// Lines a text takes in a column — Excel does not size a row whose height is
// left out until it is edited, and the Excel View never does.
// Words move to the next line whole, and capitals are wider than small letters.
const textWidth = (text: string) => [...text].reduce((sum, ch) => sum + (/[A-Z@%&—]/.test(ch) ? 1.3 : 1), 0);
const linesIn = (text: string, width: number) => {
  const room = Math.max(4, width - 2);
  return text.split('\n').reduce((total, part) => {
    let lines = 1;
    let used = 0;
    for (const word of part.split(' ')) {
      const w = textWidth(word);
      if (used && used + 1 + w > room) { lines++; used = 0; }
      if (w > room) { lines += Math.ceil(w / room) - 1; used = w % room; } else used += (used ? 1 : 0) + w;
    }
    return total + lines;
  }, 0);
};
const argb = (hex: string) => `FF${hex.slice(1).toUpperCase()}`;

/** A coloured title bar and the report's details over an empty sheet's columns
 *  (`widths` are theirs). Leaves one blank row and returns the row after it,
 *  which is also where `ws.addRow` continues. */
export function writeReportHead(
  ws: Worksheet,
  { title, details, widths }: { title: string; details: ReportDetail[]; widths: number[] },
): number {
  const columns = widths.length;
  let row = 1;
  if (columns > 1) ws.mergeCells(row, 1, row, columns);
  const heading = ws.getCell(row, 1);
  heading.value = title;
  heading.font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } };
  heading.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(REPORT_ACCENT) } };
  heading.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(row).height = 28;
  row++;

  // The label takes the first two columns, the value the rest.
  const labelSpan = columns > 2 ? 2 : 1;
  const sum = (list: number[]) => list.reduce((total, w) => total + w, 0);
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
      name.font = { bold: true, size: 11, color: { argb: 'FF344054' } };
      name.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7ED' } };
      name.alignment = { vertical: 'middle', wrapText: true };
      name.border = border;
      const cell = ws.getCell(row, labelSpan + 1);
      cell.value = value;
      cell.font = { bold: true, size: 12, color: { argb: argb(color) } };
      cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      cell.border = border;
      ws.getRow(row).height = Math.max(linesIn(label, labelWidth + 4), linesIn(value, valueWidth * 0.9)) * 16 + 4;
    }
    row++;
  });
  ws.getRow(row).height = 9;
  return row + 1;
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
    const widths = [10, ...fields.map((f) => widthOf(f.key))];
    widths.forEach((width, i) => { ws.getColumn(i + 1).width = width; });

    let row = writeReportHead(ws, { title: sheet.name, details, widths });

    // ── Header ── a question's column carries its full text here.
    const headerRow = row;
    const labels = ['S. No.', ...fields.map((f) => (isQuestion(f.key) ? f.label : f.column))];
    labels.forEach((label, i) => {
      const cell = ws.getCell(row, i + 1);
      cell.value = label;
      cell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5A7690' } };
      cell.alignment = { horizontal: i === 0 || isCentred(fields[i - 1].key) ? 'center' : 'left', vertical: 'middle', wrapText: true };
      cell.border = border;
    });
    ws.getRow(row).height = Math.max(22, Math.max(...labels.map((l, i) => linesIn(l, widths[i] - 2))) * LINE_PT + 6);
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
          cell.numFmt = '0.00%';
        } else if (isNumber(key) && text !== '' && !Number.isNaN(Number(text))) cell.value = Number(text);
        else cell.value = text;
        cell.alignment = { horizontal: i === 0 || isCentred(key) ? 'center' : 'left', vertical: 'middle', wrapText: true };
        cell.border = border;
        if (key === 'status' && STATUS_COLOR[text]) cell.font = { bold: true, color: { argb: STATUS_COLOR[text] } };
      });
      ws.getRow(row).height = Math.min(400, Math.max(...texts.map((t, i) => linesIn(t, widths[i]))) * LINE_PT + 3);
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
