// report/feedbackPrintSheets.ts
//
// The Feedback Report page's Print / Preview sheets — the same data the
// on-page report and the Excel / PDF downloads carry (Consolidated Report,
// Master Data, submission status), shaped as FeedbackPrintSpecs for the
// shared Print / Preview modal so the reader can pick and reorder columns,
// see the paged sheet on the institution's letterhead, and print.
//
// "Overall report" prints all three, one table after the other, and its Excel
// has a sheet for each. The Excel View and the Excel download are the same
// workbook (feedbackReportExcel.ts).

import type { Feedback } from '../types/feedback';
import type { ReportAppendix } from '@/app/lms/pages/servicemapping/components/serviceReport';
import type { FieldRow } from '@/app/lms/pages/businessreports/components/PrintPreviewModal';
import type { Workbook } from './workbookShared';
import { sheetFileBase, type FeedbackPrintSpec } from './FeedbackPrintPreview';
import { dateTimeOf, feedbackDetails } from './feedbackReportDetails';
import { buildFeedbackWorkbook, type FeedbackSheet } from './feedbackReportExcel';

type SheetKind = 'consolidated' | 'responses' | 'submission';
export type FormSheetKind = 'overall' | SheetKind;

export const FORM_SHEETS: { kind: FormSheetKind; label: string; hint: string }[] = [
  { kind: 'overall', label: 'Overall report', hint: 'All three reports below in one file' },
  { kind: 'consolidated', label: 'Consolidated report', hint: 'Grade counts and percentage per parameter' },
  { kind: 'responses', label: 'Responses (Master Data)', hint: 'One row per response — pick questions & columns' },
  { kind: 'submission', label: 'Submission status', hint: 'Who submitted and who has not' },
];

export type FormSheetContext = {
  feedback: Feedback;
  wb: Workbook;
  audience: { id: string; name: string }[];
  notSubmitted: { id: string; name: string }[];
  courseName: string;
  /** The form's title, or "All forms (3)" for a combined report. */
  feedbackName: string;
  batchLabel: string;
  trainerLabel: string;
  filtersText: string;
};

const field = (key: string, label: string, column = label, required = false): FieldRow => ({
  key,
  label,
  ...(required ? { required: true } : {}),
  scope: 'service',
  column,
  dataKey: key,
});

/** One of the three tables, before it becomes a printed sheet. */
function buildSheet(kind: SheetKind, ctx: FormSheetContext): FeedbackSheet {
  const { feedback, wb } = ctx;

  if (kind === 'consolidated') {
    const fields: FieldRow[] = [
      field('code', 'Question No.', 'Q. No.'),
      field('parameter', 'Parameter', 'Parameter', true),
      ...wb.grades.map((g) => field(`g${g}`, `Grade ${g} — no. of trainees`, String(g))),
      field('total', 'Total responses', 'Total'),
      // "(%)" keeps the printed column wide enough for its heading.
      field('percentage', 'Percentage', 'Percentage (%)'),
    ];
    return {
      name: 'Consolidated Report',
      fields,
      // S. No. already numbers the questions.
      defaultEnabled: new Set(fields.filter((f) => f.key !== 'code').map((f) => f.key)),
      rows: wb.consolidated.map((row, qi) => ({
        code: `Q${row.sno}`,
        parameter: row.parameter,
        ...Object.fromEntries(wb.grades.map((g, gi) => [`g${g}`, String(row.counts[gi])])),
        total: String(wb.columnTotals[qi]),
        percentage: `${row.percentage.toFixed(2)}%`,
      })),
    };
  }

  if (kind === 'responses') {
    // Q1 is the Consolidated sheet's S. No. 1.
    const questionFields = wb.ratingQuestions.map((q, i) => field(`q${i}`, `Q${i + 1} · ${q.questionText}`, `Q${i + 1}`));
    const written = (feedback.questions || [])
      .filter((q) => q.questionType === 'text')
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((q) => q.questionText);
    const fields: FieldRow[] = [
      field('completion', 'Completion Time', 'Completed On'),
      field('name', 'Trainee Name', 'Trainee Name', true),
      field('email', 'Email'),
      field('track', 'Track / Batch', 'Batch'),
      ...questionFields,
      field('avg', 'Average Rating', 'Avg'),
      field('comments', 'Comments'),
    ];
    return {
      name: 'Feedback Responses',
      fields,
      defaultEnabled: new Set(['name', ...questionFields.map((f) => f.key), 'avg', 'comments']),
      // The written questions the comments answer, else the line the student's
      // form opens with.
      headings: { comments: written.join(' | ') || `Your feedback helps us improve ${ctx.courseName || 'the course'}.` },
      rows: wb.masterRows.map((m) => {
        const rated = m.ratings.filter((v): v is number => v !== null);
        return {
          completion: dateTimeOf(m.submittedAt),
          name: m.name,
          email: m.email || '—',
          track: m.track,
          ...Object.fromEntries(m.ratings.map((v, i) => [`q${i}`, v === null ? '—' : String(v)])),
          avg: rated.length ? (rated.reduce((s, v) => s + v, 0) / rated.length).toFixed(2) : '—',
          comments: m.comments || '—',
        };
      }),
    };
  }

  // Submission status — who in the audience has / hasn't responded ("AB").
  const pending = new Set(ctx.notSubmitted.map((s) => s.id));
  const submittedAt = new Map<string, string>();
  (feedback.studentResponses || []).forEach((r: { studentId?: unknown; submittedAt?: string }) => {
    if (r?.studentId != null) submittedAt.set(String(r.studentId), r.submittedAt || '');
  });
  const fields: FieldRow[] = [
    field('name', 'Student Name', 'Student Name', true),
    field('batch', 'Batch'),
    field('status', 'Status'),
    field('submitted', 'Submitted On'),
  ];
  return {
    name: 'Submission Status',
    fields,
    // The batch is the same on every row and heads the report.
    defaultEnabled: new Set(fields.filter((f) => f.key !== 'batch').map((f) => f.key)),
    rows: [...ctx.audience]
      .sort((a, b) => Number(!pending.has(a.id)) - Number(!pending.has(b.id)) || a.name.localeCompare(b.name))
      .map((s) => ({
        name: s.name,
        batch: ctx.batchLabel || '—',
        status: pending.has(s.id) ? 'AB' : 'Submitted',
        submitted: pending.has(s.id) ? '—' : dateTimeOf(submittedAt.get(s.id)),
      })),
  };
}

/** The columns a sheet has until the reader picks others. */
const usualFields = (sheet: FeedbackSheet) => sheet.fields.filter((f) => sheet.defaultEnabled.has(f.key));

// Relative column widths of a table printed under the first one.
const WIDE: Record<string, number> = { parameter: 34, name: 22, comments: 28, submitted: 22, batch: 20, status: 16, percentage: 13 };

/** A table printed after the first one, under its own title. */
function appendixOf(sheet: FeedbackSheet): ReportAppendix {
  const fields = usualFields(sheet);
  const weights = [6, ...fields.map((f) => WIDE[f.key] ?? 8)];
  const total = weights.reduce((sum, w) => sum + w, 0);
  return {
    title: sheet.name,
    headers: ['S. No.', ...fields.map((f) => f.column)],
    widths: weights.map((w) => (w / total) * 100),
    leftAligned: fields.flatMap((f, i) => (WIDE[f.key] && f.key !== 'percentage' ? [i + 1] : [])),
    ...(sheet.rows.length ? {} : { note: 'No records yet.' }),
    rows: sheet.rows.map((row, i) => ({ cells: [String(i + 1), ...fields.map((f) => row[f.dataKey] || '—')] })),
  };
}

const TITLES: Record<FormSheetKind, string> = {
  overall: 'Overall Report',
  consolidated: 'Consolidated Report',
  responses: 'Feedback Responses',
  submission: 'Submission Status',
};

// Fields / defaults are built per call; the caller keeps the spec in state,
// so their identity is stable for as long as the sheet is open.
export function buildFormSheetSpec(kind: FormSheetKind, ctx: FormSheetContext): FeedbackPrintSpec {
  const title = [ctx.courseName, TITLES[kind]].filter(Boolean).join(' — ');
  const details = feedbackDetails({
    course: ctx.courseName,
    feedback: ctx.feedbackName,
    // An account's name can be in small letters.
    trainer: ctx.trainerLabel.replace(/(^|\s)[a-z]/g, (start) => start.toUpperCase()),
    batch: ctx.batchLabel,
    responses: `${ctx.wb.responses.length} of ${ctx.audience.length} responded`,
    start: ctx.feedback.startDate,
    end: ctx.feedback.endDate,
  });

  const kinds: SheetKind[] = kind === 'overall' ? ['consolidated', 'responses', 'submission'] : [kind];
  const sheets = kinds.map((k) => buildSheet(k, ctx));
  // The first table with rows leads (a form with no rating question has no
  // consolidated rows); its columns are the ones Customize Fields changes.
  const lead = sheets.find((s) => s.rows.length) ?? sheets[0];
  const others = sheets.filter((s) => s !== lead);

  return {
    title,
    scope: ctx.courseName,
    details,
    filters: ctx.filtersText,
    filenameBase: sheetFileBase(ctx.courseName, ctx.feedbackName, kind),
    fields: lead.fields,
    defaultEnabled: lead.defaultEnabled,
    rows: lead.rows,
    ...(others.length ? { appendix: others.map(appendixOf) } : {}),
    // The lead sheet follows the ticked columns; the others carry their usual ones.
    buildExcel: (fieldKeys) =>
      buildFeedbackWorkbook(
        sheets.map((sheet) => ({ sheet, keys: sheet === lead ? fieldKeys : usualFields(sheet).map((f) => f.key) })),
        { details, filters: ctx.filtersText },
      ),
  };
}
