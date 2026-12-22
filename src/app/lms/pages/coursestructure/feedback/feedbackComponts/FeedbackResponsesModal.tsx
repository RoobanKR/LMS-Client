// components/FeedbackResponsesModal.tsx

import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Star,
  User,
  Mail,
  Calendar,
  ChevronLeft,
  MessageSquare,
  FileText,
  Download,
  Search,
  ArrowUp,
  ArrowDown,
  Eye,
  Users,
  BellRing,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { Poppins } from 'next/font/google';
import { Feedback, QuestionType, ReminderChannels } from '../types/feedback';
import { format } from 'date-fns';
import { blinkOutside } from '@/app/lms/shared/ui/useModalBlink';
import { Modal } from '@/app/lms/shared/ui/Modal';
import { Switch } from '@/components/ui/switch';
import { useCourseRosterQuery, isStudentUser } from '@/queries/courseRoster';
import { useRemindFeedbackStudents } from '../hooks/useFeedback';
import { saveAs } from 'file-saver';
import toast from 'react-hot-toast';
import type { FieldRow } from '@/app/lms/pages/businessreports/components/PrintPreviewModal';
import { sheetFileBase } from '../report/FeedbackPrintPreview';
import { dateTimeOf, feedbackDetails } from '../report/feedbackReportDetails';
import { buildFeedbackWorkbook } from '../report/feedbackReportExcel';

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

interface FeedbackResponsesModalProps {
  feedback: Feedback | null;
  isOpen: boolean;
  onClose: () => void;
}

interface StudentResponse {
  _id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  answers: Array<{
    questionText: string;
    questionType: QuestionType;
    answer: any;
    reason?: string;
    _id: string;
  }>;
  overallReason: string;
  overallRating: number;
  isAnonymous: boolean;
  submittedAt: string;
}

const thinScroll =
  '[scrollbar-width:thin] [scrollbar-color:#cbd5e1_transparent] ' +
  '[&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent ' +
  '[&::-webkit-scrollbar-thumb]:bg-gray-300 [&::-webkit-scrollbar-thumb]:rounded-full ' +
  'hover:[&::-webkit-scrollbar-thumb]:bg-gray-400';

// Normalize to a 0–1 fraction so tone/label work for any scale (1–5, 1–10…)
const ratingFraction = (rating: number, max: number) => {
  if (!max || max <= 0) return 0;
  return Math.max(0, Math.min(1, rating / max));
};

const ratingTone = (rating: number, max: number) => {
  const f = ratingFraction(rating, max);
  if (f >= 0.8) return 'text-emerald-700 bg-emerald-50';
  if (f >= 0.6) return 'text-indigo-700 bg-indigo-50';
  if (f >= 0.4) return 'text-amber-700 bg-amber-50';
  if (f >= 0.2) return 'text-orange-700 bg-orange-50';
  return 'text-red-700 bg-red-50';
};

const ratingLabel = (rating: number, max: number) => {
  const f = ratingFraction(rating, max);
  if (f >= 0.8) return 'Excellent';
  if (f >= 0.6) return 'Good';
  if (f >= 0.4) return 'Average';
  if (f >= 0.2) return 'Poor';
  return 'Very Poor';
};

// ── Who hasn't answered ──────────────────────────────────────────────────────
type StatusFilter = 'all' | 'submitted' | 'pending';

/** A student of the form's batch with no response yet. */
interface PendingStudent {
  id: string;
  name: string;
  email: string;
  remindedAt: string | null;
  remindCount: number;
  /** Enrolment status when not active (dropped, suspended…): listed, never reminded. */
  inactive: string;
}

type Row =
  | { kind: 'submitted'; key: string; r: StudentResponse }
  | { kind: 'pending'; key: string; s: PendingStudent };

// "Phase I · Batch A" — a phased course repeats batch names, so the phase is
// part of the cohort (as on the server: utils/feedbackStudentNotify.js).
const cohortLabel = (phase: unknown, batchName: unknown) =>
  [String(phase || '').trim(), String(batchName || '').trim()].filter(Boolean).join(' · ').toLowerCase();

// The server skips a student reminded this recently; their row says so.
const REMIND_COOLDOWN_MS = 2 * 60 * 1000;

// Why reminders can't go for this form now — the server's own checks.
const remindBlocker = (fb: Feedback, now: number): string | null => {
  if (fb.isDraft === true) return "this form isn't finished yet";
  if (fb.isActive !== true || fb.isPublished !== true) return "this form isn't published";
  const start = fb.startDate ? new Date(fb.startDate).getTime() : NaN;
  if (Number.isFinite(start) && start > now) return "this form hasn't started yet";
  const end = fb.endDate ? new Date(fb.endDate).getTime() : NaN;
  if (Number.isFinite(end) && end <= now) return 'this form has already ended';
  if (!Array.isArray(fb.questions) || fb.questions.length === 0) return 'this form has no questions yet';
  return null;
};

const stripHtml = (s: string) => {
  if (!s) return '';
  if (typeof window === 'undefined') return s.replace(/<[^>]*>/g, '');
  const tmp = document.createElement('div');
  tmp.innerHTML = s;
  return (tmp.textContent || tmp.innerText || '').trim();
};

export const FeedbackResponsesModal: React.FC<FeedbackResponsesModalProps> = ({
  feedback,
  isOpen,
  onClose,
}) => {
  const [selectedStudent, setSelectedStudent] = useState<StudentResponse | null>(null);
  const [view, setView] = useState<'list' | 'detail'>('list');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'rating' | 'date'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [exporting, setExporting] = useState(false);
  // Ticked students (not submitted), and the ones the confirmation is about.
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null);
  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderMessage, setReminderMessage] = useState('');
  const [channels, setChannels] = useState<ReminderChannels>({ dashboard: true, email: false });
  // Re-read now and then, so "Reminded" turns back into "Remind".
  const [now, setNow] = useState(() => Date.now());
  const remindMutation = useRemindFeedbackStudents();

  // Another form opened: start from the full list again.
  useEffect(() => {
    if (!isOpen) return;
    setStatus('all');
    setPicked(new Set());
    setConfirmIds(null);
    setSearchTerm('');
    setNow(Date.now());
  }, [isOpen, feedback?._id]);
  useEffect(() => {
    if (!isOpen) return;
    const t = setInterval(() => setNow(Date.now()), 20000);
    return () => clearInterval(t);
  }, [isOpen]);

  const studentResponses = useMemo(() => feedback?.studentResponses || [], [feedback]);
  const questions = useMemo(() => feedback?.questions || [], [feedback]);

  // The course roster: the form's batch's students, to list who hasn't answered.
  const { data: roster, isLoading: rosterLoading } = useCourseRosterQuery(feedback?.courseId || '', isOpen && !!feedback);
  const pendingStudents = useMemo<PendingStudent[] | null>(() => {
    if (!feedback) return [];
    if (!roster) return null;
    // A form with no batch (older, course-wide) is for every batch.
    const wanted = String(feedback.batchName || '').trim() ? cohortLabel(feedback.phase, feedback.batchName) : null;
    const answered = new Set(studentResponses.map((r) => String(r?.studentId || '')).filter(Boolean));
    const reminders = new Map((feedback.studentReminders || []).map((r) => [String(r.studentId), r]));
    const seen = new Set<string>();
    const out: PendingStudent[] = [];
    for (const b of roster.batchAndParticipants || []) {
      if ((b as { archivedBySync?: boolean })?.archivedBySync) continue;
      if (wanted && cohortLabel(b.phase, b.batchName) !== wanted) continue;
      for (const e of b.users || []) {
        const u = e?.user;
        const id = String(u?._id || u?.id || '');
        if (!id || !isStudentUser(u) || seen.has(id) || answered.has(id)) continue;
        seen.add(id);
        const rem = reminders.get(id);
        out.push({
          id,
          name: `${u?.firstName || ''} ${u?.lastName || ''}`.trim() || u?.email || '—',
          email: u?.email || '',
          remindedAt: rem?.lastAt || null,
          remindCount: Number(rem?.count) || 0,
          // Counted as not submitted, as in the report; the server skips them.
          inactive: e?.status && e.status !== 'active' ? String(e.status) : '',
        });
      }
    }
    return out;
  }, [feedback, roster, studentResponses]);
  const isCooling = (st: PendingStudent) =>
    !!st.remindedAt && now - new Date(st.remindedAt).getTime() < REMIND_COOLDOWN_MS;

  // Derive the overall rating scale from the questions' actual maxRating.
  // Falls back to 5 (typical default in this app) if none of the questions
  // declare one.
  const ratingScale = useMemo(() => {
    const maxes = questions
      .map((q) => q.ratingConfig?.maxRating)
      .filter((n): n is number => typeof n === 'number' && n > 0);
    if (maxes.length === 0) return 5;
    return Math.max(...maxes);
  }, [questions]);

  const totalResponses = studentResponses.length;
  const averageOverallRating =
    totalResponses > 0
      ? studentResponses.reduce((acc, r) => acc + (r.overallRating || 0), 0) / totalResponses
      : 0;

  const filteredStudents = useMemo(() => {
    let filtered = studentResponses;
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (s) =>
          s.studentName?.toLowerCase().includes(term) ||
          s.studentEmail?.toLowerCase().includes(term) ||
          s.answers.some((a) => a.answer?.toString().toLowerCase().includes(term))
      );
    }
    filtered = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'name':
          cmp = (a.studentName || '').localeCompare(b.studentName || '');
          break;
        case 'rating':
          cmp = (a.overallRating || 0) - (b.overallRating || 0);
          break;
        case 'date':
          cmp = new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
          break;
      }
      return sortOrder === 'asc' ? cmp : -cmp;
    });
    return filtered;
  }, [studentResponses, searchTerm, sortBy, sortOrder]);

  // What the table shows: responses, then the students without one (by name;
  // with Sort by name, one list). The status filter picks either or both.
  const rows = useMemo<Row[]>(() => {
    const term = searchTerm.trim().toLowerCase();
    const sub: Row[] =
      status === 'pending'
        ? []
        : filteredStudents.map((r, i) => ({ kind: 'submitted' as const, key: `r-${r._id || i}`, r }));
    const pend: Row[] =
      status === 'submitted'
        ? []
        : (pendingStudents || [])
            .filter((st) => !term || st.name.toLowerCase().includes(term) || st.email.toLowerCase().includes(term))
            .sort((x, y) => x.name.localeCompare(y.name))
            .map((st) => ({ kind: 'pending' as const, key: `p-${st.id}`, s: st }));
    if (sortBy !== 'name') return [...sub, ...pend];
    const nameOf = (row: Row) => (row.kind === 'pending' ? row.s.name : row.r.studentName || '');
    return [...sub, ...pend].sort(
      (x, y) => nameOf(x).localeCompare(nameOf(y)) * (sortOrder === 'asc' ? 1 : -1)
    );
  }, [filteredStudents, pendingStudents, status, searchTerm, sortBy, sortOrder]);

  if (!feedback || !isOpen) return null;

  // Group questions by category for the detail view.
  const groupedAnswersForDetail = (student: StudentResponse) => {
    const groups: { category: string | null; rows: typeof student.answers }[] = [];
    const map = new Map<string, number>();
    student.answers.forEach((ans) => {
      const q = questions.find((q) => q.questionText === ans.questionText);
      const cat = (q as any)?.category?.trim?.() || null;
      const key = cat || '__ungrouped__';
      let idx = map.get(key);
      if (idx === undefined) {
        idx = groups.length;
        map.set(key, idx);
        groups.push({ category: cat, rows: [] });
      }
      groups[idx].rows.push(ans);
    });
    return groups;
  };

  const closeAndReset = () => {
    setView('list');
    setSelectedStudent(null);
    onClose();
  };

  const remindBlocked = remindBlocker(feedback, now);
  const eligibleIds = (pendingStudents || [])
    .filter((student) => !student.inactive && !isCooling(student))
    .map((student) => student.id);
  const openReminder = (ids: string[]) => {
    if (remindBlocked || remindMutation.isPending) return;
    const eligible = new Set(eligibleIds);
    const recipients = [...new Set(ids)].filter((id) => eligible.has(id));
    if (!recipients.length) return;
    const title = feedback.feedbackTitle || 'Course feedback';
    setReminderTitle(`Feedback pending: ${title}`.slice(0, 160));
    setReminderMessage(`Please complete your feedback for "${title}" in the LMS. Your feedback helps us improve the course. Thank you!`.slice(0, 2000));
    setChannels({ dashboard: true, email: false });
    setConfirmIds(recipients);
  };
  const canSendReminder = !!confirmIds?.length && !!reminderTitle.trim() && !!reminderMessage.trim() &&
    (channels.dashboard || channels.email) && !remindMutation.isPending && !remindBlocked;
  const confirmNames = (confirmIds || []).map(
    (id) => pendingStudents?.find((st) => st.id === id)?.name || 'Student'
  );
  const sendReminder = () => {
    if (!confirmIds || !canSendReminder) return;
    remindMutation.mutate(
      { feedbackId: feedback._id, studentIds: confirmIds, options: {
        title: reminderTitle.trim(),
        message: reminderMessage.trim(),
        channels,
      } },
      {
        onSuccess: () => {
          setConfirmIds(null);
          setPicked(new Set());
          setNow(Date.now());
        },
      }
    );
  };

  // The students the list shows now — status filter, search and sort included.
  const exportRows = async () => {
    if (!rows.length || exporting) return;
    setExporting(true);
    try {
      const pendingOnly = status === 'pending';
      const sheetName = status === 'all' ? 'Student Responses' : pendingOnly ? 'Not Submitted Students' : 'Submitted Responses';
      const reminded = rows.some((row) => row.kind === 'pending' && row.s.remindedAt);
      const field = (key: string, label: string): FieldRow => ({ key, label, scope: 'service', column: label, dataKey: key });
      const fields = [
        field('name', 'Student Name'),
        field('email', 'Email'),
        field('status', 'Status'),
        ...(pendingOnly
          ? []
          : [
              field('completion', 'Submitted On'),
              field('avg', 'Rating'),
              ...questions.map((q, i) => field(`q${i}`, `Q${i + 1} · ${stripHtml(q.questionText)}`)),
              field('comments', 'Overall Comment'),
            ]),
        ...(reminded ? [field('submitted', 'Last Reminder')] : []),
      ];
      const records = rows.map((row): Record<string, string> => {
        if (row.kind === 'pending') {
          return {
            name: row.s.name,
            email: row.s.email || '—',
            status: 'Not submitted',
            submitted: row.s.remindedAt ? dateTimeOf(row.s.remindedAt) : '',
          };
        }
        const r = row.r;
        return {
          name: r.isAnonymous ? 'Anonymous' : r.studentName || '—',
          email: r.isAnonymous ? '—' : r.studentEmail || '—',
          status: 'Submitted',
          completion: dateTimeOf(r.submittedAt),
          avg: r.overallRating ? String(r.overallRating) : '',
          comments: stripHtml(r.overallReason || ''),
          ...Object.fromEntries(
            questions.map((q, i) => [
              `q${i}`,
              stripHtml(r.answers.find((a) => a.questionText === q.questionText)?.answer?.toString() || ''),
            ])
          ),
        };
      });
      const course = String(roster?.courseName || '').trim();
      const everyone = totalResponses + (pendingStudents?.length || 0);
      const book = await buildFeedbackWorkbook(
        [{ sheet: { name: sheetName, fields, defaultEnabled: new Set<string>(), rows: records }, keys: fields.map((f) => f.key) }],
        {
          details: [
            ...feedbackDetails({
              course,
              feedback: feedback.feedbackTitle || '',
              trainer: feedback.trainerName || '',
              batch: [feedback.phase, feedback.batchName].filter(Boolean).join(' · '),
              start: feedback.startDate,
              end: feedback.endDate,
            }),
            { label: 'Students', value: `${rows.length} of ${everyone}`, color: '#344054' },
          ],
          filters: searchTerm.trim() ? `Search: "${searchTerm.trim()}"` : '',
        }
      );
      saveAs(
        new Blob([await book.xlsx.writeBuffer()], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        `${sheetFileBase(course, feedback.feedbackTitle, sheetName)}.xlsx`
      );
    } catch (err) {
      console.error(err);
      toast.error('Could not download the Excel file');
    } finally {
      setExporting(false);
    }
  };

  // ── Shared modal shell — both views render inside this so width/height
  // ── stay constant and the list↔detail transition is seamless.
  return (
    <div
      className={`${poppins.className} fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-sm`}
      onClick={blinkOutside}
    >
      <div
        className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-800 w-full max-w-5xl h-[92dvh] max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header (changes between views) ── */}
        {view === 'list' ? (
          <div className="flex-shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-3 border-b border-gray-200 dark:border-gray-800">
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold text-gray-900 dark:text-white tracking-tight">
                Student Responses
              </h2>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5">
                {feedback.feedbackTitle}
              </p>
            </div>
            <button
              onClick={closeAndReset}
              aria-label="Close"
              className="p-1.5 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          selectedStudent && (
            <div className="flex-shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-3 border-b border-gray-200 dark:border-gray-800">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  onClick={() => {
                    setView('list');
                    setSelectedStudent(null);
                  }}
                  className="p-1.5 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800 transition-colors"
                  aria-label="Back to list"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center text-[12px] font-semibold text-indigo-700 dark:text-indigo-300">
                  {selectedStudent.isAnonymous
                    ? 'A'
                    : (selectedStudent.studentName || '?').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h2 className="text-[14px] font-semibold text-gray-900 dark:text-white tracking-tight truncate">
                    {selectedStudent.isAnonymous ? 'Anonymous Student' : selectedStudent.studentName}
                  </h2>
                  {!selectedStudent.isAnonymous && selectedStudent.studentEmail && (
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate flex items-center gap-1 mt-0.5">
                      <Mail className="h-3 w-3" />
                      {selectedStudent.studentEmail}
                    </p>
                  )}
                </div>
              </div>
              <button
                onClick={closeAndReset}
                aria-label="Close"
                className="p-1.5 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )
        )}

        {/* ── Body ── */}
        {view === 'list' ? (
          <ListBody
            submittedCount={totalResponses}
            pendingCount={pendingStudents === null ? null : pendingStudents.length}
            averageOverallRating={averageOverallRating}
            questionsCount={questions.length}
            ratingScale={ratingScale}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            status={status}
            setStatus={setStatus}
            sortBy={sortBy}
            setSortBy={setSortBy}
            sortOrder={sortOrder}
            setSortOrder={setSortOrder}
            onExport={exportRows}
            exporting={exporting}
            rows={rows}
            rosterLoading={rosterLoading}
            picked={picked}
            setPicked={setPicked}
            remindBlocked={remindBlocked}
            eligibleIds={eligibleIds}
            isCooling={isCooling}
            onRemind={openReminder}
            onView={(s) => {
              setSelectedStudent(s);
              setView('detail');
            }}
          />
        ) : (
          selectedStudent && (
            <DetailBody
              student={selectedStudent}
              groupedAnswers={groupedAnswersForDetail(selectedStudent)}
              ratingScale={ratingScale}
              questions={questions}
            />
          )
        )}

        {/* ── Footer ── */}
        <div className="flex-shrink-0 px-3 sm:px-5 py-2.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/60 flex items-center justify-between gap-3">
          <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
            {view === 'list'
              ? `Showing ${rows.length} of ${totalResponses + (pendingStudents?.length || 0)} student${
                  totalResponses + (pendingStudents?.length || 0) !== 1 ? 's' : ''
                }`
              : selectedStudent?.submittedAt
              ? `Submitted ${format(new Date(selectedStudent.submittedAt), 'MMM d, yyyy h:mm a')}`
              : ''}
          </span>
          <div className="flex items-center gap-2">
            {view === 'detail' && (
              <button
                onClick={() => {
                  setView('list');
                  setSelectedStudent(null);
                }}
                className="h-7 px-3 text-[12px] font-medium text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-md transition-colors"
              >
                Back to list
              </button>
            )}
            <button
              onClick={closeAndReset}
              className="h-7 px-3 text-[12px] font-medium text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-md transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Remind → this confirmation → Send reminder. Closes from its own
          buttons, X or Esc; not on an outside click, not while sending. */}
      <Modal
        open={!!confirmIds}
        onClose={() => {
          if (!remindMutation.isPending) setConfirmIds(null);
        }}
        title="Send a reminder?"
        size="md"
        hideClose={remindMutation.isPending}
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmIds(null)}
              disabled={remindMutation.isPending}
              className="h-8 px-3.5 rounded-md border border-gray-200 bg-white text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={sendReminder}
              disabled={!canSendReminder}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-brand-700 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
            >
              <BellRing className="w-3.5 h-3.5" />
              {remindMutation.isPending ? 'Sending…' : 'Send reminder'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3">
            <p className="text-xs font-medium text-slate-500">Recipients · {feedback.feedbackTitle}</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {confirmNames.length === 1 ? confirmNames[0] : `${confirmNames.length} students`}
            </p>
            {confirmNames.length > 1 && (
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {confirmNames.slice(0, 5).join(', ')}
                {confirmNames.length > 5 ? ` and ${confirmNames.length - 5} more` : ''}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="feedback-reminder-title" className="text-sm font-medium text-slate-800">Title</label>
            <input
              id="feedback-reminder-title"
              value={reminderTitle}
              onChange={(event) => setReminderTitle(event.target.value)}
              maxLength={160}
              disabled={remindMutation.isPending}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="feedback-reminder-message" className="text-sm font-medium text-slate-800">Message</label>
            <textarea
              id="feedback-reminder-message"
              value={reminderMessage}
              onChange={(event) => setReminderMessage(event.target.value)}
              rows={3}
              maxLength={2000}
              disabled={remindMutation.isPending}
              className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
            />
            <p className="text-xs text-slate-500">Edit the default message before sending.</p>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-800">Delivery methods</p>
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
              <label htmlFor="feedback-reminder-dashboard" className="flex cursor-pointer items-center justify-between gap-4 px-3 py-3">
                <span className="flex min-w-0 items-start gap-2.5">
                  <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <span>
                    <span className="block text-sm font-medium text-slate-900">Dashboard notification</span>
                    <span className="block text-xs text-slate-500">Shown in student notifications, including live alerts.</span>
                  </span>
                </span>
                <Switch
                  id="feedback-reminder-dashboard"
                  checked={channels.dashboard}
                  disabled={remindMutation.isPending}
                  onCheckedChange={(dashboard) => setChannels((current) => ({ ...current, dashboard }))}
                  className="data-[state=checked]:bg-brand-700 data-[state=unchecked]:bg-slate-300"
                />
              </label>
              <label htmlFor="feedback-reminder-email" className="flex cursor-pointer items-center justify-between gap-4 px-3 py-3">
                <span className="flex min-w-0 items-start gap-2.5">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <span>
                    <span className="block text-sm font-medium text-slate-900">Email notification</span>
                    <span className="block text-xs text-slate-500">Sent to each student's registered email address.</span>
                  </span>
                </span>
                <Switch
                  id="feedback-reminder-email"
                  checked={channels.email}
                  disabled={remindMutation.isPending}
                  onCheckedChange={(email) => setChannels((current) => ({ ...current, email }))}
                  className="data-[state=checked]:bg-brand-700 data-[state=unchecked]:bg-slate-300"
                />
              </label>
            </div>
            {!channels.dashboard && !channels.email && (
              <p className="mt-2 text-xs text-red-600">Choose at least one delivery method.</p>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// List body — every student of the form's batch: who answered (their
// response) and who hasn't (tick or Remind them)
// ─────────────────────────────────────────────────────────────────────────────
interface ListBodyProps {
  submittedCount: number;
  pendingCount: number | null;
  averageOverallRating: number;
  questionsCount: number;
  ratingScale: number;
  searchTerm: string;
  setSearchTerm: (v: string) => void;
  status: StatusFilter;
  setStatus: (v: StatusFilter) => void;
  sortBy: 'name' | 'rating' | 'date';
  setSortBy: (v: 'name' | 'rating' | 'date') => void;
  sortOrder: 'asc' | 'desc';
  setSortOrder: (v: 'asc' | 'desc') => void;
  onExport: () => void;
  exporting: boolean;
  rows: Row[];
  rosterLoading: boolean;
  picked: Set<string>;
  setPicked: (next: Set<string>) => void;
  /** Why reminders can't go for this form now, or null. */
  remindBlocked: string | null;
  eligibleIds: string[];
  /** Reminded so recently that the server would skip them. */
  isCooling: (s: PendingStudent) => boolean;
  onRemind: (ids: string[]) => void;
  onView: (s: StudentResponse) => void;
}

const thCls =
  'px-4 py-2 text-left text-[10px] font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider border-r border-gray-200 dark:border-gray-800';
const tdCls = 'px-4 py-2.5 whitespace-nowrap border-r border-gray-100 dark:border-gray-800';
const boxCls =
  'h-3.5 w-3.5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40';

const ListBody: React.FC<ListBodyProps> = ({
  submittedCount,
  pendingCount,
  averageOverallRating,
  questionsCount,
  ratingScale,
  searchTerm,
  setSearchTerm,
  status,
  setStatus,
  sortBy,
  setSortBy,
  sortOrder,
  setSortOrder,
  onExport,
  exporting,
  rows,
  rosterLoading,
  picked,
  setPicked,
  remindBlocked,
  eligibleIds,
  isCooling,
  onRemind,
  onView,
}) => {
  // Selection follows eligible pending students, even when a search hides
  // some of the selected rows. The toolbar shows both counts.
  const eligible = new Set(eligibleIds);
  const selectedIds = [...picked].filter((id) => eligible.has(id));
  const selectedSet = new Set(selectedIds);
  const pickable = rows.flatMap((row) => row.kind === 'pending' && eligible.has(row.s.id) ? [row.s.id] : []);
  const allPicked = pickable.length > 0 && pickable.every((id) => selectedSet.has(id));
  const somePicked = pickable.some((id) => selectedSet.has(id));
  const hiddenSelected = selectedIds.length - pickable.filter((id) => selectedSet.has(id)).length;
  const allEligiblePicked = eligibleIds.length > 0 && selectedIds.length === eligibleIds.length;
  const toggleAll = () => {
    const next = new Set(picked);
    if (allPicked) pickable.forEach((id) => next.delete(id));
    else pickable.forEach((id) => next.add(id));
    setPicked(next);
  };
  const toggleOne = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  const showTicks = status !== 'submitted' && (pendingCount ?? 0) > 0;
  const blockedTip = remindBlocked ? remindBlocked.charAt(0).toUpperCase() + remindBlocked.slice(1) : null;
  const total = submittedCount + (pendingCount ?? 0);

  const filters: { key: StatusFilter; label: string; count: number | null }[] = [
    { key: 'all', label: 'All', count: pendingCount === null ? null : total },
    { key: 'submitted', label: 'Submitted', count: submittedCount },
    { key: 'pending', label: 'Not submitted', count: pendingCount },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-gray-900">
      {/* Stat strip + Export */}
      <div className="flex-shrink-0 flex flex-wrap items-center justify-between gap-3 px-3 sm:px-5 py-2.5 border-b border-gray-100 dark:border-gray-800">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
          <span>
            Submitted <span className="font-semibold text-emerald-700 dark:text-emerald-400">{submittedCount}</span>
          </span>
          <span className="h-3 w-px bg-gray-200 dark:bg-gray-700" />
          <span>
            Not submitted{' '}
            <span className="font-semibold text-amber-700 dark:text-amber-400">
              {pendingCount === null ? '…' : pendingCount}
            </span>
          </span>
          <span className="h-3 w-px bg-gray-200 dark:bg-gray-700" />
          <span className="inline-flex items-center gap-1">
            Avg{' '}
            <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
            <span className="font-semibold text-gray-900 dark:text-gray-100">
              {averageOverallRating > 0
                ? `${averageOverallRating.toFixed(1)} / ${ratingScale}`
                : 'N/A'}
            </span>
          </span>
          <span className="h-3 w-px bg-gray-200 dark:bg-gray-700" />
          <span>
            Questions <span className="font-semibold text-gray-900 dark:text-gray-100">{questionsCount}</span>
          </span>
        </div>
        <button
          type="button"
          onClick={onExport}
          // Not before the students are in, or the file would miss them.
          disabled={exporting || rows.length === 0 || (rosterLoading && status !== 'submitted')}
          title="Download the students listed below, with the filter and search applied"
          className="disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center gap-1.5 h-7 px-3 text-[12px] font-medium bg-indigo-600 hover:bg-indigo-700 text-white rounded-md transition-colors"
        >
          <Download className="h-3.5 w-3.5" />
          {exporting ? 'Exporting…' : 'Export Excel'}
        </button>
      </div>

      {/* Toolbar: status filter + search + sort */}
      <div className="flex-shrink-0 flex flex-col lg:flex-row lg:items-center gap-2 px-3 sm:px-5 py-2.5 border-b border-gray-100 dark:border-gray-800">
        <div
          role="group"
          aria-label="Show"
          className="inline-flex self-start items-center h-8 p-0.5 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
        >
          {filters.map((f) => {
            const on = status === f.key;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={on}
                onClick={() => setStatus(f.key)}
                className={`inline-flex items-center gap-1.5 h-full px-2.5 rounded text-[11.5px] transition-colors ${
                  on
                    ? 'bg-gray-900 text-white font-semibold dark:bg-white dark:text-gray-900'
                    : 'font-medium text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800'
                }`}
              >
                {f.label}
                <span className={`tabular-nums text-[10.5px] ${on ? 'opacity-80' : 'text-gray-400'}`}>
                  {f.count === null ? '…' : f.count}
                </span>
              </button>
            );
          })}
        </div>
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by name, email or answer…"
            className="w-full h-8 pl-8 pr-3 text-[12px] border border-gray-200 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-gray-500 dark:text-gray-400">Sort</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="h-7 px-2 text-[12px] border border-gray-200 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="date">Date</option>
            <option value="name">Name</option>
            <option value="rating">Rating</option>
          </select>
          <button
            onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
            className="h-7 w-7 inline-flex items-center justify-center border border-gray-200 dark:border-gray-700 rounded-md text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            title={sortOrder === 'asc' ? 'Ascending' : 'Descending'}
          >
            {sortOrder === 'asc' ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Always visible while the form has pending students. */}
      {showTicks && !remindBlocked && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-amber-100 bg-amber-50/70 px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-start gap-2.5">
            <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Send reminders</p>
              <p className="mt-0.5 text-xs text-slate-600">
                Select students using the checkboxes or select all eligible pending students.
              </p>
              {selectedIds.length > 0 && (
                <p className="mt-1 text-xs font-semibold text-brand-700">
                  {selectedIds.length} selected
                  {hiddenSelected > 0 ? ` · ${hiddenSelected} outside the current view` : ''}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setPicked(new Set())}
                className="rounded-md px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-white"
              >
                Clear selection
              </button>
            )}
            <button
              type="button"
              onClick={() => setPicked(new Set(eligibleIds))}
              disabled={!eligibleIds.length || allEligiblePicked}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-brand-500/40 bg-white px-3 text-xs font-semibold text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Select all pending ({eligibleIds.length})
            </button>
            <button
              type="button"
              onClick={() => onRemind(selectedIds)}
              disabled={!selectedIds.length}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand-700 px-3 text-xs font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <BellRing className="h-3.5 w-3.5" />
              Send to selected ({selectedIds.length})
            </button>
          </div>
        </div>
      )}
      {remindBlocked && status !== 'submitted' && (pendingCount ?? 0) > 0 && (
        <div className="flex-shrink-0 px-3 sm:px-5 py-1.5 border-b border-gray-100 dark:border-gray-800 text-[11px] text-gray-500 dark:text-gray-400">
          Reminders are off: {remindBlocked}.
        </div>
      )}

      {/* Table */}
      <div className={`flex-1 min-h-0 overflow-auto px-3 sm:px-5 py-3 ${thinScroll}`}>
        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-6">
            {searchTerm.trim() ? (
              <Search className="h-10 w-10 text-gray-300 dark:text-gray-600 mb-3" />
            ) : (
              <Users className="h-10 w-10 text-gray-300 dark:text-gray-600 mb-3" />
            )}
            <h3 className="text-[14px] font-semibold text-gray-900 dark:text-white">
              {searchTerm.trim()
                ? 'No matches'
                : status === 'pending'
                  ? rosterLoading
                    ? 'Loading students…'
                    : 'Everyone has submitted'
                  : status === 'submitted' || pendingCount === 0
                    ? 'No responses yet'
                    : rosterLoading
                      ? 'Loading students…'
                      : 'No students'}
            </h3>
            <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-1">
              {searchTerm.trim()
                ? 'Try a different search term.'
                : status === 'pending'
                  ? rosterLoading
                    ? ''
                    : 'Every student of this batch has answered this form.'
                  : "Students haven't submitted any responses for this feedback yet."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-md">
            <table className="w-full min-w-[720px] lg:min-w-0 border-collapse">
              <thead className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-800">
                <tr>
                  {showTicks && (
                    <th className="pl-3 pr-1 py-2 w-8 border-r border-gray-200 dark:border-gray-800">
                      <input
                        type="checkbox"
                        aria-label="Select all shown pending students"
                        title="Select everyone shown who hasn't submitted"
                        className={boxCls}
                        checked={allPicked}
                        ref={(el) => {
                          if (el) el.indeterminate = somePicked && !allPicked;
                        }}
                        disabled={!!remindBlocked || pickable.length === 0}
                        onChange={toggleAll}
                      />
                    </th>
                  )}
                  <th className={`${thCls} px-3 w-10`}>#</th>
                  <th className={thCls}>Student</th>
                  <th className={thCls}>Email</th>
                  <th className={`${thCls} w-28`}>Rating</th>
                  <th className={`${thCls} w-44`}>Status</th>
                  <th className="px-4 py-2 text-right text-[10px] font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wider w-32">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {rows.map((row, index) => {
                  const num = (
                    <td className={`${tdCls} px-3 text-[11px] font-mono text-gray-400 dark:text-gray-500`}>
                      {String(index + 1).padStart(2, '0')}
                    </td>
                  );
                  if (row.kind === 'pending') {
                    const st = row.s;
                    const cooling = isCooling(st);
                    const off = !!st.inactive;
                    return (
                      <tr
                        key={row.key}
                        className={`transition-colors ${selectedSet.has(st.id) ? 'bg-amber-50/60 dark:bg-amber-900/10' : 'hover:bg-gray-50 dark:hover:bg-gray-800/30'}`}
                      >
                        {showTicks && (
                          <td className="pl-3 pr-1 py-2.5 border-r border-gray-100 dark:border-gray-800">
                            <input
                              type="checkbox"
                              aria-label={`Select ${st.name}`}
                              className={boxCls}
                              checked={selectedSet.has(st.id)}
                              disabled={!!remindBlocked || cooling || off}
                              title={off ? `Enrolment ${st.inactive}: no reminder` : cooling ? 'Reminded in the last 2 minutes' : undefined}
                              onChange={() => toggleOne(st.id)}
                            />
                          </td>
                        )}
                        {num}
                        <td className={tdCls}>
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-500 dark:text-gray-400 font-semibold text-[11px]">
                              {(st.name || '?').charAt(0).toUpperCase()}
                            </div>
                            <span className="text-[13px] font-medium text-gray-700 dark:text-gray-200">{st.name}</span>
                          </div>
                        </td>
                        <td className={`${tdCls} text-[12px] text-gray-600 dark:text-gray-300`}>{st.email || '—'}</td>
                        <td className={`${tdCls} text-[12px] text-gray-400`}>—</td>
                        <td className={tdCls}>
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-800">
                            <Clock className="h-3 w-3" />
                            Not submitted
                          </span>
                          {off && (
                            <p className="mt-0.5 text-[10.5px] text-gray-500 dark:text-gray-400 capitalize">Enrolment {st.inactive}</p>
                          )}
                          {st.remindedAt && (
                            <p className="mt-0.5 text-[10.5px] text-gray-500 dark:text-gray-400" title={`${st.remindCount} reminder${st.remindCount === 1 ? '' : 's'} sent`}>
                              Reminded {format(new Date(st.remindedAt), 'MMM d, h:mm a')}
                              {st.remindCount > 1 ? ` · ${st.remindCount}×` : ''}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-right">
                          <button
                            type="button"
                            onClick={() => onRemind([st.id])}
                            disabled={!!remindBlocked || cooling || off}
                            title={
                              blockedTip ||
                              (off
                                ? `Enrolment ${st.inactive}: no reminder`
                                : cooling
                                  ? 'Reminded in the last 2 minutes'
                                  : `Send ${st.name} a "feedback pending" notification`)
                            }
                            className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-semibold text-brand-700 border border-brand-500/40 bg-white hover:bg-brand-50 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed dark:bg-transparent"
                          >
                            {cooling ? <CheckCircle2 className="h-3 w-3" /> : <BellRing className="h-3 w-3" />}
                            {cooling ? 'Reminded' : 'Remind'}
                          </button>
                        </td>
                      </tr>
                    );
                  }
                  const student = row.r;
                  return (
                    <tr
                      key={row.key}
                      className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors cursor-pointer"
                      onClick={() => onView(student)}
                    >
                      {showTicks && <td className="pl-3 pr-1 py-2.5 border-r border-gray-100 dark:border-gray-800" />}
                      {num}
                      <td className={tdCls}>
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center text-indigo-700 dark:text-indigo-300 font-semibold text-[11px]">
                            {student.isAnonymous
                              ? 'A'
                              : (student.studentName || '?').charAt(0).toUpperCase()}
                          </div>
                          <span className="text-[13px] font-medium text-gray-900 dark:text-white">
                            {student.isAnonymous ? 'Anonymous' : student.studentName || '—'}
                          </span>
                        </div>
                      </td>
                      <td className={`${tdCls} text-[12px] text-gray-600 dark:text-gray-300`}>
                        {student.isAnonymous ? '—' : student.studentEmail || '—'}
                      </td>
                      <td className={tdCls}>
                        {student.overallRating > 0 ? (
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded ${ratingTone(
                              student.overallRating,
                              ratingScale
                            )}`}
                          >
                            <Star className="h-3 w-3 fill-current" />
                            {student.overallRating.toFixed(1)}
                            <span className="font-normal opacity-60">/{ratingScale}</span>
                          </span>
                        ) : (
                          <span className="text-[12px] text-gray-400">—</span>
                        )}
                      </td>
                      <td className={tdCls}>
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Submitted
                        </span>
                        <p className="mt-0.5 text-[10.5px] text-gray-500 dark:text-gray-400">
                          {student.submittedAt ? format(new Date(student.submittedAt), 'MMM d, yyyy') : 'N/A'}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onView(student);
                          }}
                          className="inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md transition-colors"
                        >
                          <Eye className="h-3 w-3" />
                          View details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Detail body — answers grouped by category
// ─────────────────────────────────────────────────────────────────────────────
interface DetailBodyProps {
  student: StudentResponse;
  groupedAnswers: { category: string | null; rows: StudentResponse['answers'] }[];
  ratingScale: number;
  questions: Feedback['questions'];
}

const DetailBody: React.FC<DetailBodyProps> = ({
  student,
  groupedAnswers,
  ratingScale,
  questions,
}) => {
  const renderAnswer = (a: StudentResponse['answers'][number]) => {
    if (a.questionType === 'rating') {
      const v = Number(a.answer) || 0;
      // Per-question max so a 1–5 question doesn't get colored against a 1–10 scale.
      const q = questions.find((qq) => qq.questionText === a.questionText);
      const perQMax = q?.ratingConfig?.maxRating ?? ratingScale;
      return (
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-gray-900 dark:text-white">
            <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
            {v} <span className="font-normal text-gray-400">/ {perQMax}</span>
          </span>
          <span
            className={`text-[10px] font-medium px-1.5 py-0.5 rounded uppercase tracking-wide ${ratingTone(
              v,
              perQMax
            )}`}
          >
            {ratingLabel(v, perQMax)}
          </span>
        </div>
      );
    }
    const html = a.answer?.toString() || '';
    const plain = stripHtml(html);
    if (!plain) {
      return <span className="text-[12px] text-gray-400">No answer provided</span>;
    }
    return (
      <div
        className="text-[13px] text-gray-700 dark:text-gray-300 leading-relaxed prose prose-sm max-w-none"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  };

  const renderReason = (reason?: string) => {
    if (!reason || !stripHtml(reason)) return null;
    return (
      <div className="mt-1.5 text-[12px] text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-800/40 border-l-2 border-indigo-300 dark:border-indigo-700 pl-2 py-1">
        <span className="font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide text-[10px] mr-1">
          Reason
        </span>
        <span dangerouslySetInnerHTML={{ __html: reason }} />
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-gray-900">
      {/* Quick stats strip */}
      <div className="flex-shrink-0 flex flex-wrap items-center gap-x-4 gap-y-1 px-3 sm:px-5 py-2.5 border-b border-gray-100 dark:border-gray-800 text-[11px] text-gray-500 dark:text-gray-400">
        <span className="inline-flex items-center gap-1">
          <Calendar className="h-3 w-3" />
          {student.submittedAt
            ? format(new Date(student.submittedAt), 'MMM d, yyyy h:mm a')
            : 'N/A'}
        </span>
        <span className="h-3 w-px bg-gray-200 dark:bg-gray-700" />
        <span className="inline-flex items-center gap-1">
          Overall{' '}
          {student.overallRating > 0 ? (
            <span className="inline-flex items-center gap-1 font-semibold text-gray-900 dark:text-gray-100">
              <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
              {student.overallRating.toFixed(1)} / {ratingScale}
            </span>
          ) : (
            <span className="font-semibold text-gray-400">N/A</span>
          )}
        </span>
        <span className="h-3 w-px bg-gray-200 dark:bg-gray-700" />
        <span>
          {student.isAnonymous ? (
            <span className="text-gray-500">Anonymous</span>
          ) : (
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">Identified</span>
          )}
        </span>
      </div>

      {/* Answers */}
      <div className={`flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 ${thinScroll}`}>
        {groupedAnswers.length === 0 ? (
          <div className="text-[12px] text-gray-400 text-center py-8">No answers recorded</div>
        ) : (
          groupedAnswers.map((group, gIdx) => (
            <div
              key={(group.category ?? '__ungrouped__') + gIdx}
              className={gIdx > 0 ? 'mt-5 pt-5 border-t border-gray-100 dark:border-gray-800' : ''}
            >
              {group.category && (
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-indigo-700 dark:text-indigo-300">
                    {group.category}
                  </span>
                  <span className="h-px flex-1 bg-gradient-to-r from-indigo-200 to-transparent dark:from-indigo-800" />
                  <span className="text-[10px] text-gray-400">
                    {group.rows.length} question{group.rows.length !== 1 ? 's' : ''}
                  </span>
                </div>
              )}
              <div className="divide-y divide-gray-100 dark:divide-gray-800">
                {group.rows.map((a, i) => (
                  <div key={a._id || i} className="py-3">
                    <div className="flex items-start gap-3">
                      <span className="text-[10px] font-mono text-gray-400 dark:text-gray-500 mt-0.5 w-6 shrink-0">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                          <p className="text-[13px] font-medium text-gray-900 dark:text-white">
                            {a.questionText}
                          </p>
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 uppercase tracking-wide">
                            {a.questionType === 'rating' ? (
                              <Star className="h-3 w-3" />
                            ) : (
                              <FileText className="h-3 w-3" />
                            )}
                            {a.questionType === 'rating' ? 'Rating' : 'Text'}
                          </span>
                        </div>
                        {renderAnswer(a)}
                        {renderReason(a.reason)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}

        {/* Overall reason */}
        {student.overallReason && stripHtml(student.overallReason) && (
          <div className="mt-5 pt-5 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-2 mb-2">
              <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
              <p className="text-[13px] font-medium text-gray-900 dark:text-white">
                Overall comments
              </p>
            </div>
            <div
              className="text-[13px] text-gray-700 dark:text-gray-300 leading-relaxed bg-indigo-50/40 dark:bg-indigo-900/20 border-l-2 border-indigo-300 dark:border-indigo-700 pl-3 py-2 prose prose-sm max-w-none"
              dangerouslySetInnerHTML={{ __html: student.overallReason }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
