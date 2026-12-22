// report/feedbackReportExcel.ts
//
// The Feedback Report's Excel workbook: one sheet per report, each with its
// title, what it covers, a filterable header row and the records. The print
// preview's Excel View draws this same workbook, so what staff see is the file
// they download.

import type { Workbook } from 'exceljs';
import type { FieldRow } from '@/app/lms/pages/businessreports/components/PrintPreviewModal';

export type FeedbackSheet = {
  /** Sheet tab and heading (Excel allows 31 characters). */
  name: string;
  fields: FieldRow[];
  defaultEnabled: Set<string>;
  /** Keyed by FieldRow.dataKey. */
  rows: Record<string, string>[];
};

const WIDTHS: Record<string, number> = {
  parameter: 48, name: 26, email: 32, comments: 48, completion: 24, submitted: 24, track: 20, batch: 22, status: 16, percentage: 14, code: 9, avg: 10,
};
const LINE_PT = 15;
const isQuestion = (key: string) => /^q\d+$/.test(key);
const isNumber = (key: string) => /^(g|q)\d+$/.test(key) || key === 'total' || key === 'avg';
const isCentred = (key: string) => isNumber(key) || key === 'code' || key === 'percentage';
const widthOf = (key: string) => WIDTHS[key] ?? (isQuestion(key) ? 22 : 10);
// Lines a text takes in a column — Excel does not size a row whose height is
// left out until it is edited, and the Excel View never does.
const linesIn = (text: string, width: number) =>
  text.split('\n').reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / Math.max(1, width - 2))), 0);

export async function buildFeedbackWorkbook(
  sheets: { sheet: FeedbackSheet; keys: string[] }[],
  meta: { form: string; scope: string; filters: string },
): Promise<Workbook> {
  const ExcelJS = (await import('exceljs')).default;
  const book = new ExcelJS.Workbook();
  book.created = new Date();
  const generated = `Generated: ${new Date().toLocaleString()}`;
  const line = { style: 'thin' as const, color: { argb: 'FFD0D5DD' } };
  const border = { top: line, bottom: line, left: line, right: line };

  for (const { sheet, keys } of sheets) {
    const ws = book.addWorksheet(sheet.name.slice(0, 31));
    const byKey = new Map(sheet.fields.map((f) => [f.key, f]));
    const fields = keys.map((k) => byKey.get(k)).filter((f): f is FieldRow => Boolean(f));
    const columns = fields.length + 1;
    const widths = [10, ...fields.map((f) => widthOf(f.key))];
    widths.forEach((width, i) => { ws.getColumn(i + 1).width = width; });
    const totalWidth = widths.reduce((sum, w) => sum + w, 0);

    // ── Title block ──
    let row = 1;
    const heading = (text: string, font: { bold?: boolean; size: number; color: { argb: string } }) => {
      if (!text) return;
      if (columns > 1) ws.mergeCells(row, 1, row, columns);
      const cell = ws.getCell(row, 1);
      cell.value = text;
      cell.font = font;
      cell.alignment = { vertical: 'middle', wrapText: true };
      ws.getRow(row).height = linesIn(text, totalWidth * (10 / font.size)) * (font.size + 6);
      row++;
    };
    heading(`${sheet.name} — ${meta.form}`, { bold: true, size: 14, color: { argb: 'FF101828' } });
    [meta.scope, generated, meta.filters].forEach((text) => heading(text, { size: 10, color: { argb: 'FF64748B' } }));
    row++;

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
        if (key === 'status') cell.font = { bold: true, color: { argb: text === 'Submitted' ? 'FF15803D' : 'FFB91C1C' } };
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
    ws.views = [{ state: 'frozen', ySplit: headerRow }];
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }

  return book;
}
