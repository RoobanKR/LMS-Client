// report/feedbackReportDetails.ts
//
// What a feedback report is about — course, feedback, trainer, batch, and when
// the feedback opens and closes. The same coloured lines head the PDF, the
// printout and every Excel sheet.

import { format as formatDate } from 'date-fns';
import type { jsPDF } from 'jspdf';
import { newElement, type ReportElement, type ReportFormat } from '@/app/lms/pages/reportsettings/api/reportSettingsService';

export type ReportDetail = {
  label: string;
  value: string;
  /** "#rrggbb" of the value. */
  color: string;
};

export const REPORT_ACCENT = '#C2410C';

/** "01 Dec 2026, 10:00 AM", or a dash. */
export const dateTimeOf = (iso?: string | null) =>
  iso && !Number.isNaN(Date.parse(iso)) ? formatDate(new Date(iso), 'dd MMM yyyy, h:mm a') : '—';

/** The earliest / latest of some ISO dates; null when none is set. */
export const dateEdge = (dates: (string | null | undefined)[], edge: 'first' | 'last'): string | null => {
  const times = dates.map((d) => (d ? Date.parse(d) : NaN)).filter((t) => !Number.isNaN(t));
  if (!times.length) return null;
  return new Date(edge === 'first' ? Math.min(...times) : Math.max(...times)).toISOString();
};

/** The lines every feedback report is headed by, in their order and colours. */
export function feedbackDetails(about: {
  course: string;
  feedback: string;
  trainer: string;
  batch: string;
  responses?: string;
  start?: string | null;
  end?: string | null;
  filters?: string;
}): ReportDetail[] {
  return [
    { label: 'Course name', value: about.course || '—', color: REPORT_ACCENT },
    { label: 'Feedback name', value: about.feedback || 'Feedback', color: '#1D4ED8' },
    { label: 'Trainer name', value: about.trainer || '—', color: '#6D28D9' },
    { label: 'Phase / Batch', value: about.batch || '—', color: '#0F766E' },
    ...(about.responses ? [{ label: 'Responses', value: about.responses, color: '#344054' }] : []),
    { label: 'Start date & time', value: dateTimeOf(about.start), color: '#15803D' },
    { label: 'End date & time', value: about.end ? dateTimeOf(about.end) : 'No end date', color: '#B91C1C' },
    ...(about.filters ? [{ label: 'Filters', value: about.filters, color: '#475467' }] : []),
  ];
}

/** The same lines for a report over several forms: names up to three, then a
 *  count, and the dates from the first start to the last end. */
export function formsDetails(
  forms: { course: string; feedback: string; trainer: string; batch: string; start?: string | null; end?: string | null }[],
  responses?: string,
): ReportDetail[] {
  const names = (values: string[], noun: string) => {
    const unique = [...new Set(values.filter((v) => v && v !== '—'))];
    return unique.length > 3 ? `${unique.length} ${noun}` : unique.join(', ');
  };
  return feedbackDetails({
    course: names(forms.map((f) => f.course), 'courses'),
    feedback: forms.length === 1 ? forms[0].feedback : `${forms.length} forms`,
    trainer: names(forms.map((f) => f.trainer), 'trainers'),
    batch: names(forms.map((f) => f.batch), 'batches'),
    responses,
    start: dateEdge(forms.map((f) => f.start), 'first'),
    end: dateEdge(forms.map((f) => f.end), 'last'),
  });
}

/** The course on a line of its own, the rest in pairs; the start date always
 *  begins a line, so the end date sits beside it. */
const detailRows = (details: ReportDetail[]): ReportDetail[][] => {
  const rows: ReportDetail[][] = [];
  details.forEach((d, i) => {
    const last = rows[rows.length - 1];
    if (i < 2 || last.length === 2 || d.label.startsWith('Start date')) rows.push([d]);
    else last.push(d);
  });
  return rows;
};

/** Draws the lines on a jsPDF page, two to a row; returns the y below them. */
export function drawReportDetails(doc: jsPDF, details: ReportDetail[], x: number, y: number, width: number): number {
  const labelW = 88;
  doc.setFontSize(9);
  const rows = detailRows(details);
  rows.forEach((row, r) => {
    const cell = width / (r === 0 ? 1 : 2);
    let lines = 1;
    row.forEach((d, c) => {
      const left = x + c * cell;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(LABEL_COLOR);
      doc.text(`${d.label}:`, left, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(d.color);
      const text: string[] = doc.splitTextToSize(d.value, cell - labelW - 8);
      doc.text(text, left + labelW, y);
      lines = Math.max(lines, text.length);
    });
    y += 4 + lines * 10.5;
  });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(0);
  return y;
}
const LABEL_COLOR = '#475467';
const LEFT = 4.5;
const WIDTH = 91;
const LINE_H = 2;

/** The institution's print design with the report's details under its title, in
 *  place of the "scope · Generated" line. Only for this printout: the saved
 *  design is not changed. A design without a title or table is left as it is. */
export function withReportDetails(format: ReportFormat, details: ReportDetail[], titleText: string): ReportFormat {
  const title = format.elements.find((e) => e.kind === 'text' && !e.everyPage && e.text.includes('{title}'));
  const table = format.elements.find((e) => e.kind === 'table');
  if (!title || !table || table.y < title.y || !details.length) return format;

  const added: ReportElement[] = [];
  const text = (id: string, body: string, x: number, y: number, w: number, h: number, color: string, bold: boolean): ReportElement => ({
    ...newElement('text', id), text: body, x, y, w, h, color, bold, fontSize: 8.5,
  });

  // A long course name takes the title to a second line.
  const titleH = Math.max(title.h, 3) * Math.max(1, Math.ceil(titleText.length / 62));
  let y = title.y + titleH;
  const rows = detailRows(details);
  rows.forEach((row, r) => {
    const cell = WIDTH / (r === 0 ? 1 : 2);
    const labelW = 14;
    const valueW = cell - labelW - 1;
    const lines = Math.max(...row.map((d) => Math.ceil(d.value.length / (valueW * 1.1))), 1);
    row.forEach((d, c) => {
      const x = LEFT + c * cell;
      added.push(text(`detail-${r}-${c}-label`, `${d.label}:`, x, y, labelW, LINE_H, LABEL_COLOR, false));
      added.push(text(`detail-${r}-${c}`, d.value, x + labelW, y, valueW, LINE_H * lines, d.color, true));
    });
    y += LINE_H * lines;
  });

  // The filter line keeps its place under the details; the table starts below.
  const filters = format.elements.find((e) => e.kind === 'text' && e.text.includes('{filters}'));
  const filtersY = y + 0.2;
  const top = Math.max(table.y, filtersY + 2.2);
  return {
    ...format,
    elements: [
      ...format.elements
        .filter((e) => !(e.kind === 'text' && !e.everyPage && /\{(scope|generated)\}/.test(e.text)))
        .map((e) => {
          if (e === title) return { ...e, x: LEFT, w: WIDTH, h: titleH, color: REPORT_ACCENT };
          if (e === filters) return { ...e, y: filtersY };
          if (e === table) return { ...e, y: top, h: e.h - (top - e.y) };
          return e;
        }),
      ...added,
    ],
  };
}
