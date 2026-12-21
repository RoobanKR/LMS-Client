import { getToken } from "@/lib/session";
// components/FeedbackStudentModal.tsx

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  X, Send, CheckCircle, MessageSquare,
  ChevronLeft, ChevronRight,
  Star, Pencil, RotateCcw, LayoutList, ListOrdered,
} from 'lucide-react';
import { readStoredUserData } from '@/app/lms/shared/ui/navItems';
import { Poppins } from 'next/font/google';
import { Feedback } from '@/app/lms/pages/coursestructure/feedback/types/feedback';
import toast from 'react-hot-toast';
import { useSubmitStudentResponse } from '../../../coursestructure/feedback/hooks/useFeedback';
import TipTapEditor from '../../../../component/tiptopEditor';
import { Modal } from '@/app/lms/shared/ui/Modal';
import { blinkOutside } from '@/app/lms/shared/ui/useModalBlink';

// Strip HTML tags to count visible characters for the rich-text answer.
const htmlTextLength = (html: string): number => {
  if (!html) return 0;
  if (typeof window === 'undefined') return html.replace(/<[^>]*>/g, '').length;
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return (tmp.textContent || tmp.innerText || '').length;
};

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

interface FeedbackStudentModalProps {
  feedback: Feedback | null;
  isOpen: boolean;
  onClose: () => void;
  courseId: string;
  // 'modal' (default) floats over the current page with a backdrop;
  // 'page' renders as a normal full page for the dedicated feedback route.
  variant?: 'modal' | 'page';
}

interface AnswerData {
  answer: any;
  reason: string;
}

/** The fields of a stored response this form reads back. */
interface MyResponse {
  studentId?: string;
  attemptCount?: number;
  submittedAt?: string;
  overallReason?: string;
  answers?: { questionText?: string; answer?: unknown; reason?: string }[];
}

const thinScroll =
  '[scrollbar-width:thin] [scrollbar-color:#cbd5e1_transparent] ' +
  '[&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent ' +
  '[&::-webkit-scrollbar-thumb]:bg-gray-300 [&::-webkit-scrollbar-thumb]:rounded-full ' +
  'hover:[&::-webkit-scrollbar-thumb]:bg-gray-400';

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components defined OUTSIDE the parent so they are stable across renders.
// ─────────────────────────────────────────────────────────────────────────────

interface RatingInputProps {
  question: any;
  selectedAnswer: any;
  onAnswer: (qText: string, value: any) => void;
  /** All attempts used: the student's answer is shown, not changeable. */
  readOnly?: boolean;
}

// A read-only scale keeps its look but takes no clicks or hover.
const RO_BUTTON = 'disabled:pointer-events-none';

// What the student has entered, in a form two renders can compare: the
// answered questions and the comment (an emptied editor counts as none).
const answerSnapshot = (answers: Record<string, AnswerData>, overall: string) =>
  JSON.stringify([
    Object.keys(answers)
      .sort()
      .filter((k) => answers[k]?.answer !== undefined && answers[k]?.answer !== '')
      .map((k) => [k, answers[k].answer, answers[k].reason || '']),
    (overall || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() ? overall : '',
  ]);

// The answer a student picks, and Submit, are orange (the app's brand); the
// form's headings, question numbers and view switch are dark slate, so a
// choice never looks like a heading.

// Emoji ladder — worst → best. We pick a slice that fits the question's value
// range so a 1–3 scale uses the first three and 1–5 uses all five.
const EMOJI_LADDER = ['😞', '🙁', '😐', '🙂', '😀', '🤩'];

const RatingInput: React.FC<RatingInputProps> = ({ question, selectedAnswer, onAnswer, readOnly = false }) => {
  const min = question.ratingConfig?.minRating ?? 1;
  const max = question.ratingConfig?.maxRating ?? 5;
  const labels = question.ratingConfig?.ratingLabels ?? [];
  const style: 'number' | 'star' | 'emoji' = question.ratingStyle || 'number';
  const count = max - min + 1;
  const values = Array.from({ length: count }, (_, i) => min + i);

  // The label stored for a value on the form's rating scale — shown only
  // after the student picks, so the scale itself stays clean.
  const labelFor = (val: any): string =>
    typeof val === 'number' ? labels[val - min] || '' : '';
  const selectedLabel = labelFor(selectedAnswer);

  // ── Star style ─────────────────────────────────────────────────────────
  if (style === 'star') {
    return (
      <div className="mt-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {values.map((val) => {
            const active = typeof selectedAnswer === 'number' && selectedAnswer >= val;
            return (
              <button
                key={val}
                disabled={readOnly}
                onClick={() => onAnswer(question.questionText, val)}
                aria-label={`Rate ${val} of ${max}`}
                className={`p-0.5 transition-transform hover:scale-110 ${RO_BUTTON}`}
              >
                <Star
                  className={`w-7 h-7 ${
                    active
                      ? 'text-amber-400 fill-amber-400'
                      : 'text-gray-200 hover:text-amber-300'
                  }`}
                />
              </button>
            );
          })}
          {typeof selectedAnswer === 'number' && (
            <span className="ml-2 text-2xs text-gray-500">
              {selectedAnswer} / {max}
              {selectedLabel && (
                <span className="ml-1.5 font-semibold text-brand-700">{selectedLabel}</span>
              )}
            </span>
          )}
        </div>
      </div>
    );
  }

  // ── Emoji style ────────────────────────────────────────────────────────
  if (style === 'emoji') {
    // Distribute the available emojis across the scale so the first emoji
    // maps to `min` and the last to `max` regardless of how many steps.
    const pickEmoji = (i: number) => {
      if (count <= 1) return EMOJI_LADDER[EMOJI_LADDER.length - 1];
      const t = i / (count - 1);
      const idx = Math.round(t * (EMOJI_LADDER.length - 1));
      return EMOJI_LADDER[idx];
    };
    return (
      <div className="mt-2.5">
        <div className="flex flex-wrap gap-2">
          {values.map((val, i) => {
            const active = selectedAnswer === val;
            return (
              <button
                key={val}
                disabled={readOnly}
                onClick={() => onAnswer(question.questionText, val)}
                aria-label={`Rate ${val} of ${max}`}
                className={`${RO_BUTTON} w-11 h-11 rounded-full border text-[22px] leading-none flex items-center justify-center transition-all
                  ${
                    active
                      ? 'bg-brand-50 border-brand-500 ring-2 ring-brand-200 scale-110'
                      : 'bg-white border-gray-200 hover:border-brand-300 grayscale opacity-60 hover:grayscale-0 hover:opacity-100'
                  }`}
              >
                {pickEmoji(i)}
              </button>
            );
          })}
        </div>
        {selectedLabel && (
          <p className="text-2xs font-semibold text-brand-700 mt-1.5">{selectedLabel}</p>
        )}
      </div>
    );
  }

  // ── Number style (default) ─────────────────────────────────────────────
  return (
    <div className="mt-2.5">
      <div className="flex flex-wrap gap-1.5">
        {values.map((val) => {
          const active = selectedAnswer === val;
          return (
            <button
              key={val}
              disabled={readOnly}
              onClick={() => onAnswer(question.questionText, val)}
              className={`${RO_BUTTON} w-9 h-9 rounded-md text-sm font-medium border transition-colors
                ${
                  active
                    ? 'bg-brand-700 text-white border-brand-700'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-brand-500 hover:text-brand-700'
                }`}
            >
              {val}
            </button>
          );
        })}
      </div>

      {selectedLabel && (
        <p className="text-2xs font-semibold text-brand-700 mt-1.5">{selectedLabel}</p>
      )}
    </div>
  );
};

interface TextInputProps {
  question: any;
  value: string;
  onAnswer: (qText: string, value: any) => void;
  readOnly?: boolean;
}

const TextInput: React.FC<TextInputProps> = ({ question, value, onAnswer, readOnly = false }) => {
  const max = question.maxLength || 500;
  const textLen = htmlTextLength(value || '');
  return (
    <div className="mt-2.5 feedback-tiptap">
      <TipTapEditor
        // The editor reads `editable` once, when it mounts — remount it when
        // the answer locks.
        key={readOnly ? 'ro' : 'rw'}
        value={value || ''}
        onChange={(html: string) => {
          // Treat an editor with only whitespace / empty tags as truly empty
          // so the "required answered" check keeps working unchanged.
          const text = htmlTextLength(html).valueOf();
          onAnswer(question.questionText, text > 0 ? html : '');
        }}
        placeholder={question.placeholder || 'Type your answer here…'}
        minHeight="140px"
        maxHeight="260px"
        showToolbar={!readOnly}
        editable={!readOnly}
      />
      <p
        className={`text-2xs text-right mt-1 ${
          textLen > max * 0.9 ? 'text-amber-600' : 'text-gray-400'
        }`}
      >
        {textLen} / {max}
      </p>
    </div>
  );
};

interface QuestionCardProps {
  question: any;
  index: number;
  answerData: AnswerData | undefined;
  onAnswer: (qText: string, value: any) => void;
  readOnly?: boolean;
  /** Shown alone, in the middle of the screen (step-by-step). */
  focus?: boolean;
}

const QuestionCard: React.FC<QuestionCardProps> = ({
  question,
  index,
  answerData,
  onAnswer,
  readOnly = false,
  focus = false,
}) => {
  const answer = answerData?.answer;
  const isDone = answer !== undefined && answer !== '';
  const isRating = question.questionType === 'rating';

  return (
    <div className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        {/* Number badge — stays a number after answering; only the color
            flips to show it's done. */}
        <div
          className={`flex-shrink-0 ${focus ? 'w-7 h-7 text-xs' : 'w-6 h-6 text-2xs'} rounded-full flex items-center justify-center font-semibold transition-colors
            ${isDone ? 'bg-slate-800 text-white' : 'bg-gray-100 text-gray-500'}`}
        >
          {index + 1}
        </div>

        <div className="flex-1 min-w-0">
          {/* Question header */}
          <div className="flex items-start justify-between gap-3">
            <p className={`${focus ? 'text-base sm:text-lg' : 'text-sm'} font-medium text-gray-900 leading-snug`}>
              {question.questionText}
              {question.isRequired && <span className="text-red-500 ml-0.5">*</span>}
            </p>
            {!isRating && (
              <span className="flex-shrink-0 inline-flex items-center gap-1 text-2xs font-medium px-1.5 py-0.5 rounded uppercase tracking-wide bg-sky-50 text-sky-700">
                <Pencil className="w-3 h-3" />
                Text
              </span>
            )}
          </div>

          {/* Answer input */}
          {isRating ? (
            <RatingInput question={question} selectedAnswer={answer} onAnswer={onAnswer} readOnly={readOnly} />
          ) : (
            <TextInput question={question} value={answer || ''} onAnswer={onAnswer} readOnly={readOnly} />
          )}
        </div>
      </div>
    </div>
  );
};

interface OverallSectionProps {
  feedback: Feedback;
  value: string;
  onChange: (val: string) => void;
  readOnly?: boolean;
}

const OverallSection: React.FC<OverallSectionProps> = ({ feedback, value, onChange, readOnly = false }) => (
  <div className="py-4">
    <div className="flex items-center gap-2 mb-1">
      <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
      <p className="text-sm font-medium text-gray-900">
        {(feedback as any).overallReasonLabel || 'Additional comments'}
        <span className="text-2xs font-normal text-gray-400 ml-1.5">(optional)</span>
      </p>
    </div>
    <p className="text-2xs text-gray-500 mb-2 ml-5">
      Share any extra thoughts, suggestions, or feedback about this course.
    </p>
    <div className="feedback-tiptap">
      <TipTapEditor
        key={readOnly ? 'ro' : 'rw'}
        value={value}
        onChange={(html: string) => {
          // Only whitespace / empty tags counts as empty.
          onChange(htmlTextLength(html) > 0 ? html : '');
        }}
        placeholder={(feedback as any).overallReasonPlaceholder || 'Your thoughts here…'}
        minHeight="100px"
        maxHeight="200px"
        showToolbar={!readOnly}
        editable={!readOnly}
      />
    </div>
    <p className="text-2xs text-gray-400 text-right mt-1">
      {htmlTextLength(value)} characters
    </p>
  </div>
);

// ─────────────────────────────────────────────────────────────────────────────
// Main modal component
// ─────────────────────────────────────────────────────────────────────────────

export const FeedbackStudentModal: React.FC<FeedbackStudentModalProps> = ({
  feedback,
  isOpen,
  onClose,
  courseId,
  variant = 'modal',
}) => {
  const isPage = variant === 'page';
  // Modal floats over the page; page variant is a plain white full page —
  // no card, no backdrop. Full height with `h-dvh`, not `h-[100dvh]`: the app
  // is zoomed to 95% (globals.css), and only the kit's viewport utilities undo
  // that, so a raw 100dvh stopped short and left a strip under the footer.
  const wrapperCls = isPage
    ? 'min-h-dvh bg-white flex items-stretch justify-center'
    : 'fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-5';
  const cardCls = isPage
    ? 'bg-white w-full max-w-7xl h-dvh flex flex-col overflow-hidden'
    : 'bg-white rounded-xl w-full max-w-7xl h-[92dvh] max-h-[92dvh] flex flex-col shadow-2xl border border-gray-200 overflow-hidden';
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerData>>({});
  const [overallReason, setOverall] = useState('');
  const [mode, setMode] = useState<'overview' | 'step'>('overview');
  const [isSubmitted, setSubmitted] = useState(false);
  const [isSubmitting, setSubmitting] = useState(false);
  // Submit asks first; the answers go only from the confirmation's Submit.
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Close (X) asks first too.
  const [closeAskOpen, setCloseAskOpen] = useState(false);
  // The answers the form opened with, to tell whether anything has changed.
  const [baseline, setBaseline] = useState(() => answerSnapshot({}, ''));
  // Set when the student chose to leave, so the browser's own "Leave site?"
  // prompt doesn't ask a second time.
  const leavingRef = useRef(false);

  const submitMutation = useSubmitStudentResponse();

  // This student's own response, if any. A form allows `maxAttempts`
  // submissions (the trainer's Max Attempts, 1 unless set); the server keeps
  // one response per student and counts them in `attemptCount`.
  const myId = useMemo(() => String(readStoredUserData()?._id || ''), []);
  const myResponse = useMemo<MyResponse | null>(() => {
    const rs: MyResponse[] = Array.isArray(feedback?.studentResponses) ? feedback.studentResponses : [];
    return myId ? rs.find((r) => String(r?.studentId || '') === myId) || null : null;
  }, [feedback, myId]);
  const maxAttempts = Math.max(1, Number(feedback?.maxAttempts) || 1);
  const attemptsUsed = myResponse ? Math.max(1, Number(myResponse.attemptCount) || 1) : 0;
  // Every attempt used: the answers are shown, read-only, and Submit is off.
  const locked = attemptsUsed >= maxAttempts;
  const responseStamp = myResponse ? `${myResponse.submittedAt || ''}#${attemptsUsed}` : '';

  // Opening the form — or a new response arriving — starts from the
  // student's last submitted answers, or empty when there are none. Keyed on
  // the form and that response, not the feedback object, so a background
  // refetch does not wipe answers the student is still typing.
  useEffect(() => {
    if (!isOpen) return;
    setStep(0);
    setSubmitted(false);
    setConfirmOpen(false);
    setCloseAskOpen(false);
    setMode('overview');
    leavingRef.current = false;
  }, [isOpen, feedback?._id]);

  useEffect(() => {
    if (!isOpen || !feedback) return;
    const qs = feedback.questions || [];
    const prev: Record<string, AnswerData> = {};
    (Array.isArray(myResponse?.answers) ? myResponse.answers : []).forEach((a) => {
      const q = qs.find((x) => x.questionText === a?.questionText);
      if (!q) return;
      let v: unknown = a.answer;
      // Ratings are compared as numbers by the scale buttons.
      if (q.questionType === 'rating' && typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) {
        v = Number(v);
      }
      prev[q.questionText] = { answer: v, reason: a.reason || '' };
    });
    setAnswers(prev);
    setOverall(myResponse?.overallReason || '');
    setBaseline(answerSnapshot(prev, myResponse?.overallReason || ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, feedback?._id, responseStamp]);

  const setAnswer = useCallback(
    (qText: string, value: any) =>
      setAnswers((p) => ({ ...p, [qText]: { ...p[qText], answer: value } })),
    []
  );

  // Answers changed and not sent yet.
  const dirty = useMemo(
    () => answerSnapshot(answers, overallReason) !== baseline,
    [answers, overallReason, baseline]
  );

  // Closing the browser tab, reloading or typing another address with
  // unsent answers: the browser asks "Leave site?" first.
  useEffect(() => {
    if (!isOpen || !dirty || isSubmitted) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (leavingRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isOpen, dirty, isSubmitted]);

  if (!feedback || !isOpen) return null;

  const questions = feedback.questions || [];
  const totalRequired = questions.filter((q) => q.isRequired).length;
  const answeredReq = questions.filter(
    (q) =>
      q.isRequired &&
      answers[q.questionText]?.answer !== undefined &&
      answers[q.questionText]?.answer !== ''
  ).length;
  const progressPct = totalRequired > 0 ? Math.round((answeredReq / totalRequired) * 100) : 0;
  const allDone = progressPct === 100;
  const allowOverall = (feedback as any).allowOverallReason !== false;
  const isLastStep = step === questions.length - 1;

  const submittedOn = (() => {
    const t = myResponse?.submittedAt ? new Date(myResponse.submittedAt) : null;
    return t && !Number.isNaN(t.getTime())
      ? t.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
      : '';
  })();

  const answeredAll = questions.filter(
    (q) => answers[q.questionText]?.answer !== undefined && answers[q.questionText]?.answer !== ''
  ).length;
  // Submits still possible after this one.
  const attemptsLeftAfter = maxAttempts - attemptsUsed - 1;

  // X: ask first; the confirmation's Close leaves (on the page, closes the tab).
  const requestClose = () => {
    if (isSubmitting) return;
    setCloseAskOpen(true);
  };
  const leave = () => {
    leavingRef.current = true;
    setCloseAskOpen(false);
    onClose();
  };

  // Submit: the same checks as before, then the confirmation.
  const handleSubmit = () => {
    if (isSubmitting || locked) return;

    const missing = questions.filter(
      (q) =>
        q.isRequired &&
        (!answers[q.questionText] ||
          answers[q.questionText].answer === '' ||
          answers[q.questionText].answer === undefined)
    );
    if (missing.length) {
      toast.error('Answer all required questions before submitting.');
      return;
    }

    const token = getToken() || localStorage.getItem('token');
    if (!token) {
      toast.error('Please login again to submit feedback');
      return;
    }
    setConfirmOpen(true);
  };

  // The confirmation's Submit: send, then the thank-you screen, then close.
  const confirmSubmit = async () => {
    if (isSubmitting || locked) return;
    setSubmitting(true);
    try {
      await submitMutation.mutateAsync({
        feedbackId: (feedback as any)._id,
        data: {
          answers: Object.entries(answers).map(([questionText, d]) => ({
            questionText,
            answer: d.answer,
            reason: d.reason || '',
          })),
          overallReason: overallReason || '',
        },
      });
      // The submit hook shows the success / error toast — one each.
      setConfirmOpen(false);
      setSubmitted(true);
      setTimeout(() => {
        setSubmitted(false);
        leavingRef.current = true;
        onClose();
      }, 3000);
    } catch (err: any) {
      if (err?.response?.status === 401) {
        setTimeout(() => {
          leavingRef.current = true;
          window.location.href = '/login';
        }, 2000);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ── Success screen ──────────────────────────────────────────────────────────
  if (isSubmitted) {
    return (
      <div
        className={`${poppins.className} ${
          isPage
            ? 'min-h-screen bg-white flex items-center justify-center p-4'
            : 'fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4'
        }`}
      >
        <div
          className={`bg-white px-8 py-10 text-center max-w-sm w-full ${
            isPage ? '' : 'rounded-xl shadow-2xl border border-gray-200'
          }`}
        >
          <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle className="w-6 h-6 text-emerald-600" />
          </div>
          <h3 className="text-md font-semibold text-gray-900 mb-1.5">Feedback submitted</h3>
          <p className="text-xs text-gray-500">
            Your responses have been recorded. Thank you for your feedback.
          </p>
          <div className="mt-5 h-1 bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full bg-emerald-500 rounded-full w-full animate-pulse" />
          </div>
          <p className="text-2xs text-gray-400 mt-2 uppercase tracking-wide">
            Closing automatically…
          </p>
        </div>
      </div>
    );
  }

  // ── Main modal ──────────────────────────────────────────────────────────────
  const visibleQuestions = mode === 'step' ? [questions[step]] : questions;

  // Group visible questions by category, preserving each question's original
  // index in the full questions list so numbering / step semantics stay intact.
  const groupedVisible: { category: string | null; items: { q: any; idx: number }[] }[] = (() => {
    const groups: { category: string | null; items: { q: any; idx: number }[] }[] = [];
    const map = new Map<string, number>();
    visibleQuestions.forEach((q, i) => {
      const realIdx = mode === 'step' ? step : i;
      const cat = (q as any).category?.trim?.() || null;
      const key = cat || '__ungrouped__';
      let gIdx = map.get(key);
      if (gIdx === undefined) {
        gIdx = groups.length;
        map.set(key, gIdx);
        groups.push({ category: cat, items: [] });
      }
      groups[gIdx].items.push({ q, idx: realIdx });
    });
    return groups;
  })();

  return (
    <div className={`${poppins.className} ${wrapperCls}`} onClick={isPage ? undefined : blinkOutside}>
      <div className={cardCls}>
        {/* ── Header — one slim row, so the questions get the screen ── */}
        <div className="flex-shrink-0 px-4 sm:px-5 py-2 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <span className="flex-shrink-0 inline-flex items-center text-2xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded uppercase tracking-wide">
              Feedback
            </span>
            <div className="flex-1 min-w-0">
              <h2
                className="text-sm font-semibold text-gray-900 leading-tight tracking-tight truncate"
                title={feedback.feedbackTitle}
              >
                {(feedback as any).feedbackTitle}
                <span className="ml-2 text-2xs font-normal text-gray-400">
                  {questions.length} question{questions.length !== 1 ? 's' : ''}
                </span>
              </h2>
              {(feedback as any).feedbackDescription && (
                <div
                  className="text-2xs text-gray-500 mt-0.5 line-clamp-1 [&_p]:inline"
                  // Description is rich text (TipTap HTML)
                  dangerouslySetInnerHTML={{ __html: (feedback as any).feedbackDescription }}
                />
              )}
            </div>
            {/* Progress — required questions answered */}
            <div className="hidden sm:flex flex-shrink-0 items-center gap-2 w-60">
              <span className="text-2xs text-gray-500 uppercase tracking-wide tabular-nums whitespace-nowrap">
                {answeredReq}/{totalRequired} required
              </span>
              <div className="h-1 flex-1 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${allDone ? 'bg-emerald-500' : 'bg-slate-800'}`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className={`w-8 text-right text-2xs font-semibold tabular-nums ${allDone ? 'text-emerald-600' : 'text-slate-700'}`}>{progressPct}%</span>
            </div>
            {/* On the page variant this closes the tab (see the page's onClose). */}
            <button
              onClick={requestClose}
              aria-label="Close"
              title={isPage ? 'Close this tab' : 'Close'}
              className="p-1.5 rounded-md text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-colors flex-shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Progress on a narrow screen: under the title */}
          <div className="sm:hidden mt-1.5 flex items-center gap-2">
            <span className="text-2xs text-gray-500 tabular-nums">{answeredReq}/{totalRequired} required</span>
            <div className="h-1 flex-1 bg-gray-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${allDone ? 'bg-emerald-500' : 'bg-slate-800'}`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className={`text-2xs font-semibold tabular-nums ${allDone ? 'text-emerald-600' : 'text-slate-700'}`}>{progressPct}%</span>
          </div>

          {/* Already submitted: when, and whether another attempt is left. */}
          {myResponse && (
            <div
              role="status"
              className={`mt-2 flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-2xs leading-relaxed ${
                locked
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}
            >
              {locked ? (
                <CheckCircle className="w-3.5 h-3.5 mt-px flex-shrink-0" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5 mt-px flex-shrink-0" />
              )}
              <span>
                You submitted this feedback{submittedOn ? ` on ${submittedOn}` : ''}.{' '}
                {locked ? (
                  <>
                    {maxAttempts > 1
                      ? `All ${maxAttempts} attempts used — your answers are shown below.`
                      : 'Your answers are shown below.'}
                  </>
                ) : (
                  <>
                    You can change your answers and submit again —{' '}
                    <span className="font-semibold">attempt {attemptsUsed + 1} of {maxAttempts}</span>.
                  </>
                )}
              </span>
            </div>
          )}
        </div>

        {/* ── Body ── */}
        <div className={`flex-1 overflow-y-auto px-3 sm:px-6 bg-white ${thinScroll}`}>
          <div
            className={
              mode === 'step'
                ? 'mx-auto w-full max-w-2xl min-h-full flex flex-col justify-center py-6'
                : 'mx-auto w-full max-w-3xl py-3'
            }
          >
            {mode === 'step' && (
              <div className="mb-3 flex items-center justify-between gap-3">
                <span className="text-2xs font-semibold uppercase tracking-wide text-gray-500">
                  Question {step + 1} of {questions.length}
                </span>
                <div className="flex items-center gap-1">
                  {questions.map((q, i) => {
                    const done =
                      answers[q.questionText]?.answer !== undefined &&
                      answers[q.questionText]?.answer !== '';
                    const active = i === step;
                    return (
                      <button
                        key={i}
                        onClick={() => setStep(i)}
                        className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer
                          ${active ? 'w-6 bg-slate-800' : done ? 'w-3 bg-slate-400' : 'w-3 bg-gray-200'}`}
                        aria-label={`Question ${i + 1}`}
                      />
                    );
                  })}
                </div>
              </div>
            )}
            <div className={mode === 'step' ? 'rounded-xl border border-gray-200 bg-white px-5 py-5 sm:px-7 shadow-sm' : ''}>
              {groupedVisible.map((group, gIdx) => (
                <div
                  key={(group.category ?? '__ungrouped__') + '-' + gIdx}
                  className={gIdx > 0 ? 'mt-4 pt-4 border-t border-gray-100' : ''}
                >
                  {group.category && (
                    <div className="flex items-center gap-2 px-1 pt-2 pb-1">
                      <span className="text-2xs font-semibold uppercase tracking-[0.12em] text-slate-600">
                        {group.category}
                      </span>
                      <span className="h-px flex-1 bg-gradient-to-r from-slate-200 to-transparent" />
                      <span className="text-2xs text-gray-400">
                        {group.items.length} question{group.items.length !== 1 ? 's' : ''}
                      </span>
                    </div>
                  )}
                  <div className="divide-y divide-gray-100">
                    {group.items.map(({ q, idx }) => (
                      <QuestionCard
                        key={q._id?.$oid || q.questionText}
                        question={q}
                        index={idx}
                        answerData={answers[q.questionText]}
                        onAnswer={setAnswer}
                        readOnly={locked}
                        focus={mode === 'step'}
                      />
                    ))}
                  </div>
                </div>
              ))}

              {allowOverall && (mode === 'overview' || (mode === 'step' && isLastStep)) && (
                <div className="mt-4 pt-4 border-t border-gray-100">
                  <OverallSection feedback={feedback} value={overallReason} onChange={setOverall} readOnly={locked} />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Footer — buttons centered, status pinned left ── */}
        <div className="relative flex-shrink-0 px-3 sm:px-5 py-1.5 border-t border-gray-100 bg-gray-50 flex flex-wrap items-center justify-center gap-3">
          {/* Status */}
          <div className="absolute left-5 hidden sm:flex items-center gap-1.5 min-w-0 max-w-[38%]">
            <span
              className={`w-1.5 h-1.5 rounded-full flex-shrink-0 transition-colors ${
                allDone ? 'bg-emerald-500' : 'bg-gray-300'
              }`}
            />
            <span className="text-2xs text-gray-600 truncate">
              {locked
                ? maxAttempts > 1 ? `Submitted · ${attemptsUsed} of ${maxAttempts} attempts used` : 'Submitted'
                : allDone
                  ? 'Ready to submit'
                  : `${totalRequired - answeredReq} required remaining`}
            </span>
          </div>

          {/* Controls — centered */}
          <div className="flex items-center justify-center gap-1.5 flex-shrink-0">
            {/* View: all questions, or one at a time */}
            <div
              role="group"
              aria-label="View"
              className="inline-flex items-center h-7 p-0.5 rounded-md border border-gray-200 bg-white"
            >
              {(['overview', 'step'] as const).map((m) => {
                const on = mode === m;
                const Icon = m === 'overview' ? LayoutList : ListOrdered;
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      if (on) return;
                      setMode(m);
                      setStep(0);
                    }}
                    className={`inline-flex items-center gap-1 h-full px-2.5 rounded text-2xs transition-colors ${
                      on
                        ? 'bg-slate-800 text-white font-semibold'
                        : 'font-medium text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    {m === 'overview' ? 'Overview' : 'Step-by-step'}
                  </button>
                );
              })}
            </div>

            {mode === 'step' && (
              <>
                <button
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  disabled={step === 0}
                  className="inline-flex items-center gap-1 h-7 px-2.5 text-2xs font-medium rounded-md border border-gray-200 text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-3 h-3" /> Back
                </button>
                {!isLastStep && (
                  <button
                    onClick={() => setStep((s) => Math.min(questions.length - 1, s + 1))}
                    className="inline-flex items-center gap-1 h-7 px-2.5 text-2xs font-medium rounded-md border border-gray-200 text-gray-700 bg-white hover:bg-gray-50 transition-colors"
                  >
                    Next <ChevronRight className="w-3 h-3" />
                  </button>
                )}
              </>
            )}

            <button
              onClick={handleSubmit}
              disabled={isSubmitting || !allDone || locked}
              title={locked ? 'You have already submitted this feedback' : undefined}
              className={`inline-flex items-center gap-1.5 h-7 px-3.5 rounded-md text-2xs font-semibold transition-colors
                ${locked
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-not-allowed'
                  : allDone
                    ? 'bg-brand-700 text-white hover:bg-brand-800'
                    : 'bg-gray-200 text-gray-400 cursor-not-allowed'
                }`}
            >
              {isSubmitting ? (
                <>
                  <svg className="animate-spin h-3 w-3" fill="none" viewBox="0 0 24 24">
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v8H4z"
                    />
                  </svg>
                  Sending…
                </>
              ) : locked ? (
                <>
                  <CheckCircle className="w-3 h-3" />
                  Submitted
                </>
              ) : (
                <>
                  <Send className="w-3 h-3" />
                  {myResponse ? 'Submit again' : 'Submit'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Submit → this confirmation → Submit sends. Closes only from its own
          buttons, X or Esc, and not while the answers are being sent. */}
      <Modal
        open={confirmOpen}
        onClose={() => { if (!isSubmitting) setConfirmOpen(false); }}
        title="Submit your feedback?"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              disabled={isSubmitting}
              className="h-8 px-3.5 rounded-md border border-gray-200 bg-white text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Keep editing
            </button>
            <button
              type="button"
              onClick={confirmSubmit}
              disabled={isSubmitting}
              autoFocus
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-brand-700 text-xs font-semibold text-white hover:bg-brand-800 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {isSubmitting ? 'Sending…' : 'Submit'}
            </button>
          </div>
        }
      >
        <p className="text-sm text-gray-700">
          You answered <span className="font-semibold">{answeredAll} of {questions.length}</span> questions.
        </p>
        <p className="mt-1.5 text-xs text-gray-500">
          {attemptsLeftAfter > 0
            ? `You can still change your answers and submit again ${attemptsLeftAfter} more time${attemptsLeftAfter === 1 ? '' : 's'}.`
            : 'After you submit, your answers cannot be changed.'}
        </p>
      </Modal>

      {/* X → this confirmation → Close leaves. Like the one above, an outside
          click doesn't close it. */}
      <Modal
        open={closeAskOpen}
        onClose={() => setCloseAskOpen(false)}
        title={dirty ? 'Close without submitting?' : 'Close feedback?'}
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCloseAskOpen(false)}
              autoFocus
              className="h-8 px-3.5 rounded-md border border-gray-200 bg-white text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              {locked ? 'Cancel' : 'Keep editing'}
            </button>
            <button
              type="button"
              onClick={leave}
              className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md text-xs font-semibold text-white ${
                dirty ? 'bg-rose-600 hover:bg-rose-700' : 'bg-slate-800 hover:bg-slate-900'
              }`}
            >
              <X className="w-3.5 h-3.5" />
              Close
            </button>
          </div>
        }
      >
        <p className="text-sm text-gray-700">
          {locked
            ? 'Your feedback is already submitted.'
            : dirty
              ? myResponse
                ? 'Your changes are not submitted. If you close now, your last submitted answers stay as they were.'
                : 'Your answers are not submitted yet. If you close now, they will be lost.'
              : myResponse
                ? 'Nothing has changed since you last submitted.'
                : "You haven't submitted this feedback yet."}
        </p>
      </Modal>
    </div>
  );
};
