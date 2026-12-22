import { getToken } from "@/lib/session";
// components/FeedbackStudentModal.tsx

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Send, CheckCircle, MessageSquare,
  ChevronLeft, ChevronRight,
  Star,
} from 'lucide-react';
import { Poppins } from 'next/font/google';
import { Feedback, RatingStyle } from '@/app/lms/pages/coursestructure/feedback/types/feedback';
import toast from 'react-hot-toast';
import { useSubmitPreviewResponse, useSubmitStudentResponse } from '../../../coursestructure/feedback/hooks/useFeedback';
import TipTapEditor from '../../../../component/tiptopEditor';
import styles from './FeedbackStudentModal.module.css';
import {
  clearFeedbackDraft, feedbackDraftKey, hasDraftProgress, readFeedbackDraft, saveFeedbackDraft,
  type AnswerData, type FeedbackDraft,
} from './feedbackDraft';
import {
  Dialog, DialogClose, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';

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
  studentId: string;
  alreadySubmitted?: boolean;
  preview?: boolean;
  // 'modal' (default) floats over the current page with a backdrop;
  // 'page' renders as a full page; 'embedded' fits an existing dialog.
  variant?: 'modal' | 'page' | 'embedded';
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
}

// Emoji ladder — worst → best. We pick a slice that fits the question's value
// range so a 1–3 scale uses the first three and 1–5 uses all five.
const EMOJI_LADDER = ['😞', '🙁', '😐', '🙂', '😀', '🤩'];

// Colour of a rating by where it falls on the scale: lowest red → highest green.
// `main` carries white text and is readable on white.
const RATING_COLORS = [
  { main: '#dc2626', soft: '#fee2e2', ring: '#fecaca' },
  { main: '#c2410c', soft: '#ffedd5', ring: '#fed7aa' },
  { main: '#a16207', soft: '#fef3c7', ring: '#fde68a' },
  { main: '#4d7c0f', soft: '#ecfccb', ring: '#d9f99d' },
  { main: '#15803d', soft: '#dcfce7', ring: '#bbf7d0' },
];

const ratingColorVars = (value: number, min: number, max: number) => {
  const ratio = max > min ? (value - min) / (max - min) : 1;
  const { main, soft, ring } = RATING_COLORS[Math.round(ratio * (RATING_COLORS.length - 1))];
  return { '--rate': main, '--rate-soft': soft, '--rate-ring': ring } as React.CSSProperties;
};

interface RatingSliderProps {
  min: number;
  max: number;
  /** Undefined until the student picks a rating. */
  value: number | undefined;
  labelFor: (value: number) => string;
  onSelect: (value: number) => void;
}

// The thumb rests at the lowest rating, hollow, until the student acts, so an
// untouched slider is never mistaken for an answer.
const RatingSlider: React.FC<RatingSliderProps> = ({ min, max, value, labelFor, onSelect }) => {
  const answered = value !== undefined;
  const current = value ?? min;
  const percent = (v: number) => (max > min ? ((v - min) / (max - min)) * 100 : 0);
  const values = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  const label = labelFor(current);
  // Choosing the value the thumb already rests on fires no change event.
  const confirmResting = (v: number) => {
    if (!answered) onSelect(v);
  };

  return (
    <div
      className={styles.sliderBlock}
      data-many={values.length > 5}
      style={{ '--count': values.length, ...(answered && ratingColorVars(current, min, max)) } as React.CSSProperties}
    >
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={current}
        onChange={(e) => onSelect(Number(e.target.value))}
        onClick={(e) => confirmResting(Number(e.currentTarget.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            confirmResting(current);
          }
        }}
        aria-label="Rating"
        aria-valuetext={answered ? `${current} of ${max}${label ? `: ${label}` : ''}` : 'No rating selected'}
        data-answered={answered}
        className={styles.slider}
        style={{ '--slider-ratio': answered ? percent(current) / 100 : 0 } as React.CSSProperties}
      />
      {/* Tapping a number works too; keyboard and screen readers use the slider. */}
      <div aria-hidden="true" className={styles.sliderScale}>
        {values.map((v) => (
          <button
            key={v}
            type="button"
            tabIndex={-1}
            onClick={() => onSelect(v)}
            className={`${styles.sliderTick} ${value === v ? styles.sliderTickActive : ''}`}
          >
            <span className={styles.sliderNumber}>{v}</span>
            <span className={`${styles.optionLabel} ${styles.sliderLabel}`}>{labelFor(v)}</span>
          </button>
        ))}
      </div>
      {/* Six or more labels can't fit under the ticks of a narrow screen. */}
      {values.length > 5 && (
        <ul aria-hidden="true" className={styles.sliderLegend}>
          {values.filter((v) => labelFor(v)).map((v) => (
            <li key={v} className={value === v ? styles.sliderTickActive : ''}>
              <b>{v}</b> {labelFor(v)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const RatingInput: React.FC<RatingInputProps> = ({ question, selectedAnswer, onAnswer }) => {
  const min = question.ratingConfig?.minRating ?? 1;
  const max = question.ratingConfig?.maxRating ?? 5;
  const labels = question.ratingConfig?.ratingLabels ?? [];
  const style: RatingStyle = question.ratingStyle || 'number';
  const count = max - min + 1;
  const values = Array.from({ length: count }, (_, i) => min + i);

  const [click, setClick] = useState(0);
  const labelFor = (val: number): string => labels[val - min]?.trim() || '';
  const hasSelection = typeof selectedAnswer === 'number' && values.includes(selectedAnswer);
  const selectedLabel = hasSelection ? labelFor(selectedAnswer) : '';

  const pickEmoji = (i: number) => {
    if (count <= 1) return EMOJI_LADDER[EMOJI_LADDER.length - 1];
    return EMOJI_LADDER[Math.round((i / (count - 1)) * (EMOJI_LADDER.length - 1))];
  };

  const selectRating = (value: number) => {
    onAnswer(question.questionText, value);
    setClick((previous) => previous + 1);
  };

  return (
    <div className="mt-2 sm:mt-3">
      {style === 'slider' ? (
        <RatingSlider
          min={min}
          max={max}
          value={hasSelection ? selectedAnswer : undefined}
          labelFor={labelFor}
          onSelect={selectRating}
        />
      ) : (
      <div
        role="group"
        aria-label="Rating options"
        className={styles.options}
        style={{ '--count': count, '--row': Math.min(count, 5) } as React.CSSProperties}
      >
        {values.map((val, i) => {
          const active = selectedAnswer === val;
          const filledStar = style === 'star' && hasSelection && selectedAnswer >= val;
          const label = labelFor(val);
          return (
            <button
              key={val}
              type="button"
              onClick={() => selectRating(val)}
              aria-label={`Rate ${val} of ${max}${label ? `: ${label}` : ''}`}
              aria-pressed={active}
              className={`group ${styles.option}`}
              // Filled stars all take the chosen rating's colour.
              style={ratingColorVars(filledStar ? selectedAnswer : val, min, max)}
            >
              <span
                data-state={filledStar || (active && style === 'emoji') ? 'soft' : active ? 'solid' : 'idle'}
                data-active={active}
                className={`${styles.key} relative flex aspect-square w-[clamp(3rem,min(14vw,11vh),5.25rem)] max-w-[92%] items-center justify-center rounded-xl border font-semibold
                  group-focus-visible:outline-2 group-focus-visible:outline-offset-4 group-focus-visible:outline-violet-600
                  ${filledStar
                    ? 'border-[color:var(--rate)] bg-[color:var(--rate-soft)] text-[color:var(--rate)]'
                    : active && style !== 'star'
                      ? `border-[color:var(--rate)] ${style === 'emoji' ? 'bg-[color:var(--rate-soft)]' : 'bg-[color:var(--rate)] text-white'}`
                      : 'border-slate-300 bg-white text-slate-800 group-hover:border-[color:var(--rate)] group-hover:bg-[color:var(--rate-soft)]'
                  }`}
              >
                <span key={`icon-${active ? click : 0}`} className={active && click > 0 ? styles.spin : undefined}>
                  {style === 'star' ? (
                    <Star
                      aria-hidden="true"
                      className={`h-7 w-7 sm:h-10 sm:w-10 ${filledStar ? 'fill-[color:var(--rate)] text-[color:var(--rate)]' : 'text-slate-400 group-hover:text-[color:var(--rate)]'}`}
                    />
                  ) : style === 'emoji' ? (
                    <span aria-hidden="true" className="text-[28px] leading-none sm:text-[40px]">{pickEmoji(i)}</span>
                  ) : (
                    <span className="text-[24px] tabular-nums sm:text-[34px]">{val}</span>
                  )}
                </span>
                {active && click > 0 && (
                  <span key={`ripple-${click}`} aria-hidden="true" className={styles.ratingRipple} />
                )}
              </span>
              {label && (
                <span className={`${styles.optionLabel} ${active ? styles.optionLabelActive : ''}`}>{label}</span>
              )}
            </button>
          );
        })}
      </div>
      )}

      <div aria-live="polite" className="mt-3 min-h-7 sm:mt-4">
        {style === 'slider' && !hasSelection && (
          <p className="text-sm text-slate-600">Drag the slider or tap a number to rate.</p>
        )}
        {hasSelection && (
          <div
            key={selectedAnswer}
            className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${styles.selectionFeedback}`}
            style={ratingColorVars(selectedAnswer, min, max)}
          >
            {selectedLabel && (
              <p className="text-base font-semibold text-[color:var(--rate)] sm:text-[18px]">{selectedLabel}</p>
            )}
            <p className="flex items-center gap-1.5 text-sm text-slate-600">
              <CheckCircle aria-hidden="true" className="h-4 w-4 text-[color:var(--rate)]" />
              Rating selected
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

interface TextInputProps {
  question: any;
  value: string;
  onAnswer: (qText: string, value: any) => void;
}

const TextInput: React.FC<TextInputProps> = ({ question, value, onAnswer }) => {
  const max = question.maxLength || 500;
  const textLen = htmlTextLength(value || '');
  return (
    <div className="mt-4 feedback-tiptap">
      <TipTapEditor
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
        showToolbar={true}
        editable={true}
      />
      <p
        className={`text-xs text-right mt-2 ${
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
  answerData: AnswerData | undefined;
  onAnswer: (qText: string, value: any) => void;
}

const QuestionCard: React.FC<QuestionCardProps> = ({
  question,
  answerData,
  onAnswer,
}) => {
  const answer = answerData?.answer;
  const isRating = question.questionType === 'rating';

  return (
    <section>
      <h3 className="border-b border-slate-200 pb-3 text-[clamp(1.15rem,2.5vw,1.5rem)] font-semibold leading-snug text-slate-900">
        {question.questionText.trimEnd()}
        {question.isRequired && <span className="ml-1 whitespace-nowrap text-sm font-medium text-red-600"> (required)</span>}
      </h3>
      {isRating ? (
        <RatingInput question={question} selectedAnswer={answer} onAnswer={onAnswer} />
      ) : (
        <TextInput question={question} value={answer || ''} onAnswer={onAnswer} />
      )}
    </section>
  );
};

interface OverallSectionProps {
  feedback: Feedback;
  value: string;
  onChange: (val: string) => void;
}

const OverallSection: React.FC<OverallSectionProps> = ({ feedback, value, onChange }) => (
  <div className="py-2">
    <div className="flex items-center gap-2 mb-1">
      <MessageSquare className="h-4 w-4 text-slate-500" />
      <p className="text-base font-semibold text-slate-900">
        {(feedback as any).overallReasonLabel || 'Additional comments'}
        <span className="ml-1.5 text-xs font-normal text-slate-500">(optional)</span>
      </p>
    </div>
    <p className="mb-3 text-sm leading-relaxed text-slate-600">
      Share any extra thoughts, suggestions, or feedback about this course.
    </p>
    <div className="feedback-tiptap">
      <TipTapEditor
        value={value}
        onChange={(html: string) => {
          // Only whitespace / empty tags counts as empty.
          onChange(htmlTextLength(html) > 0 ? html : '');
        }}
        placeholder={(feedback as any).overallReasonPlaceholder || 'Your thoughts here…'}
        minHeight="100px"
        maxHeight="200px"
        showToolbar={true}
        editable={true}
      />
    </div>
    <p className="mt-2 text-right text-xs text-slate-500">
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
  studentId,
  alreadySubmitted = false,
  preview = false,
  variant = 'modal',
}) => {
  const isPage = variant === 'page';
  const isEmbedded = variant === 'embedded';
  const wrapperCls = isPage
    ? 'h-dvh overflow-hidden bg-[#f4f2f0] flex items-center justify-center px-3 py-3 sm:p-4'
    : isEmbedded
      ? 'h-full w-full min-h-0 overflow-hidden flex items-center justify-center'
      : 'fixed inset-0 overflow-hidden bg-black/45 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-6';
  const cardCls = `w-full max-w-[960px] min-h-0 rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 flex flex-col overflow-hidden
    ${isPage || isEmbedded ? 'h-full max-h-[740px]' : 'max-h-full'}`;
  const feedbackId = feedback?._id;
  const draftKey = preview ? null : feedbackDraftKey(studentId, feedbackId);
  const [draft, setDraft] = useState(() => readFeedbackDraft(draftKey, feedback));
  const draftRef = useRef(draft);
  const { step, answers, overallReason } = draft;
  const [draftSaved, setDraftSaved] = useState(true);
  const draftSavedRef = useRef(true);
  const [isSubmitted, setSubmitted] = useState(false);
  const [isSubmitting, setSubmitting] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const allowTabClose = useRef(false);

  const submitMutation = useSubmitStudentResponse();
  const previewMutation = useSubmitPreviewResponse();
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [step]);

  useEffect(() => {
    if (isOpen && feedbackId) {
      const restored = readFeedbackDraft(draftKey, feedback);
      draftRef.current = restored;
      setDraft(restored);
      draftSavedRef.current = true;
      setDraftSaved(true);
      setSubmitted(false);
      setShowSubmitConfirm(false);
      setShowCloseConfirm(false);
      allowTabClose.current = false;
    }
    // Load once for this student and form, even if the server refreshes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, feedbackId, draftKey]);

  useEffect(() => {
    if (!preview && (isSubmitted || alreadySubmitted)) clearFeedbackDraft(draftKey);
  }, [draftKey, preview, isSubmitted, alreadySubmitted]);

  useEffect(() => {
    if (preview || !isOpen || !feedbackId || isSubmitted || alreadySubmitted) return;

    // Browsers control the tab-close prompt and its button labels.
    const confirmLeave = (event: BeforeUnloadEvent) => {
      if (allowTabClose.current) return;
      if (!draftSavedRef.current) saveFeedbackDraft(draftKey, draftRef.current);
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', confirmLeave);
    return () => window.removeEventListener('beforeunload', confirmLeave);
  }, [preview, isOpen, feedbackId, draftKey, isSubmitted, alreadySubmitted]);

  useEffect(() => {
    if (!isSubmitted) return;
    const timer = window.setTimeout(onClose, 1800);
    return () => window.clearTimeout(timer);
  }, [isSubmitted, onClose]);

  const persistDraft = useCallback((next: FeedbackDraft) => {
    const saved = preview || saveFeedbackDraft(draftKey, next);
    draftSavedRef.current = saved;
    setDraftSaved(saved);
    return saved;
  }, [draftKey, preview]);

  const updateDraft = useCallback((update: (previous: FeedbackDraft) => FeedbackDraft) => {
    if (allowTabClose.current || isSubmitted || alreadySubmitted) return;
    const next = update(draftRef.current);
    draftRef.current = next;
    setDraft(next);
    persistDraft(next);
  }, [persistDraft, isSubmitted, alreadySubmitted]);

  useEffect(() => {
    if (!isOpen || !draftKey || isSubmitted || alreadySubmitted || isSubmitting) return;
    // Follow a newer draft if this feedback was also opened in another tab.
    const onDraftChange = (event: StorageEvent) => {
      if (event.key !== draftKey || !event.newValue || !draftSavedRef.current || allowTabClose.current) return;
      const restored = readFeedbackDraft(draftKey, feedback);
      draftRef.current = restored;
      setDraft(restored);
    };
    window.addEventListener('storage', onDraftChange);
    return () => window.removeEventListener('storage', onDraftChange);
  }, [isOpen, draftKey, feedback, isSubmitted, alreadySubmitted, isSubmitting]);

  const setAnswer = useCallback((qText: string, value: string | number) => {
    updateDraft((previous) => ({
      ...previous,
      answers: {
        ...previous.answers,
        [qText]: { answer: value, reason: previous.answers[qText]?.reason || '' },
      },
    }));
  }, [updateDraft]);

  const setOverall = useCallback((value: string) => {
    updateDraft((previous) => ({ ...previous, overallReason: value }));
  }, [updateDraft]);

  const handleSaveAndClose = () => {
    if (isSubmitting) return;
    const saved = draftSavedRef.current || persistDraft(draftRef.current);
    if (!saved) {
      toast.error('Could not save your progress. Please keep the form open and submit your feedback.');
      return;
    }
    allowTabClose.current = true;
    setShowCloseConfirm(false);
    onClose();
  };

  if (!feedback || !isOpen) return null;

  const questions = feedback.questions || [];
  const totalRequired = questions.filter((q) => q.isRequired).length;
  const answeredReq = questions.filter(
    (q) =>
      q.isRequired &&
      answers[q.questionText]?.answer !== undefined &&
      answers[q.questionText]?.answer !== ''
  ).length;
  const hasAnyAnswer = questions.some((q) => {
    const answer = answers[q.questionText]?.answer;
    return answer !== undefined && answer !== '';
  });
  // Staff only look through a preview: nothing is mandatory, and it can be
  // submitted with whatever they chose to answer.
  const canSubmit = preview ? hasAnyAnswer : answeredReq === totalRequired;
  const allowOverall = (feedback as any).allowOverallReason !== false;
  // Optional comments get their own step so they cannot push a rating off screen.
  const lastStepIndex = Math.max(0, questions.length - (allowOverall ? 0 : 1));
  const isCommentsStep = allowOverall && step >= questions.length;
  const isLastStep = step >= lastStepIndex;
  const changeStep = (direction: number) => {
    updateDraft((previous) => ({
      ...previous,
      step: Math.max(0, Math.min(lastStepIndex, previous.step + direction)),
    }));
  };

  const handleSubmit = async () => {
    if (isSubmitting || isSubmitted || alreadySubmitted) return;

    const missing = questions.filter(
      (q) =>
        q.isRequired &&
        (!answers[q.questionText] ||
          answers[q.questionText].answer === '' ||
          answers[q.questionText].answer === undefined)
    );
    if (!preview && missing.length) {
      toast.error('Answer all required questions before submitting.');
      return;
    }

    const token = getToken() || localStorage.getItem('token');
    if (!token) {
      toast.error('Please login again to submit feedback');
      return;
    }

    setSubmitting(true);
    try {
      const mutation = preview ? previewMutation : submitMutation;
      await mutation.mutateAsync({
        feedbackId: feedback._id,
        courseId,
        data: {
          answers: Object.entries(answers).filter(([, d]) => d.answer !== '').map(([questionText, d]) => ({
            questionText,
            answer: d.answer,
            reason: d.reason || '',
          })),
          overallReason: overallReason || '',
        },
      });
      allowTabClose.current = true;
      if (!preview) clearFeedbackDraft(draftKey);
      setSubmitted(true);
    } catch (err: any) {
      if (err?.response?.status === 401 || err?.message === 'Session expired. Please login again.') {
        setTimeout(() => {
          allowTabClose.current = true;
          window.location.href = '/login';
        }, 2000);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ── Success screen ──────────────────────────────────────────────────────────
  if (isSubmitted || alreadySubmitted) {
    return (
      <div
        className={`${poppins.className} ${
          isPage
            ? 'h-dvh overflow-hidden bg-[#f4f2f0] flex items-center justify-center p-4'
            : isEmbedded
              ? 'h-full w-full flex items-center justify-center p-4'
              : 'fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4'
        }`}
      >
        <div
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white px-8 py-10 text-center shadow-xl shadow-slate-900/10"
        >
          <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle className="w-6 h-6 text-emerald-600" />
          </div>
          <h3 className="mb-2 text-xl font-semibold text-slate-900">{preview ? 'Preview submitted' : 'Feedback submitted'}</h3>
          <p className="text-sm leading-relaxed text-slate-600">
            {preview
              ? 'Your preview response was saved and will appear under Preview responses in the report.'
              : 'Your responses have been recorded. Thank you for your feedback.'}
          </p>
          {isSubmitted ? (
            <p className="mt-5 text-xs text-slate-500">{preview ? 'Closing preview…' : 'Returning to feedback…'}</p>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="mt-5 rounded-lg bg-[#172143] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#25335a]"
            >
              Back to feedback
            </button>
          )}
        </div>
      </div>
    );
  }

  // ── Main modal ──────────────────────────────────────────────────────────────
  const currentQuestion = isCommentsStep ? null : questions[step] ?? null;
  const currentAnswer = currentQuestion ? answers[currentQuestion.questionText]?.answer : undefined;
  const hasCurrentAnswer = currentAnswer !== undefined && currentAnswer !== '';
  const canContinue = preview || !currentQuestion?.isRequired || hasCurrentAnswer;
  const nextLabel = step === questions.length - 1 && allowOverall
    ? 'Continue'
    : !preview && !currentQuestion?.isRequired && !hasCurrentAnswer
      ? 'Skip'
      : 'Next feedback';
  const category = currentQuestion?.category?.trim();
  const navigationButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 sm:px-6 text-sm sm:text-[15px] font-semibold transition-[background-color,box-shadow,transform] duration-200 motion-safe:active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-600 disabled:cursor-not-allowed disabled:opacity-50';
  const primaryButton = 'bg-[#172143] text-white shadow-sm hover:bg-[#25335a] hover:shadow-md disabled:hover:bg-[#172143] disabled:hover:shadow-sm';

  return (
    <div className={`${poppins.className} ${wrapperCls}`}>
      <div className={cardCls}>
        {/* Header */}
        <header className="flex max-h-[45%] shrink-0 flex-col px-5 pt-[clamp(0.75rem,2.4vh,1.5rem)] sm:px-10">
          <div className="flex min-h-0 items-start justify-between gap-4 border-b border-slate-200 pb-[clamp(0.5rem,1.8vh,1.25rem)]">
            <div className={`min-h-0 min-w-0 flex-1 self-stretch overflow-y-auto overscroll-contain ${thinScroll}`}>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-violet-700 sm:text-[15px]">Course feedback</p>
                {preview && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                    Preview
                  </span>
                )}
              </div>
              <h2 className="break-words text-[24px] font-semibold leading-tight tracking-tight text-slate-950 sm:text-[32px]">
                {feedback.feedbackTitle}
              </h2>
              {feedback.feedbackDescription ? (
                <div
                  className="mt-2 break-words text-sm leading-relaxed text-slate-600 sm:text-[16px]"
                  dangerouslySetInnerHTML={{ __html: feedback.feedbackDescription }}
                />
              ) : (
                <p className="mt-2 text-sm text-slate-600 sm:text-base">
                  Your feedback helps us improve the course.
                </p>
              )}
            </div>
            <Dialog open={showCloseConfirm} onOpenChange={setShowCloseConfirm}>
              <DialogTrigger asChild>
                <button
                  type="button"
                  disabled={isSubmitting}
                  className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600 disabled:opacity-50"
                >
                  Close
                </button>
              </DialogTrigger>
              <DialogContent
                showCloseButton={false}
                className={`${poppins.className} max-w-[400px] rounded-2xl bg-white p-6`}
              >
                <DialogHeader className="text-left">
                  <DialogTitle className="text-lg font-semibold text-slate-900">
                    Close feedback?
                  </DialogTitle>
                  <DialogDescription className="text-sm leading-relaxed text-slate-600">
                    {preview
                      ? 'Close this preview? Your trial answers will be cleared.'
                      : draftSaved
                        ? 'Your progress will be saved on this device. You can continue when you open this feedback again.'
                        : 'Your browser could not save the draft. We will try to save it again before closing.'}
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter className="flex-row justify-end gap-2 pt-2">
                  <DialogClose asChild>
                    <button type="button" className={`${navigationButton} min-w-20 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
                      No
                    </button>
                  </DialogClose>
                  <button type="button" onClick={handleSaveAndClose} className={`${navigationButton} ${primaryButton} min-w-20`}>
                    Yes
                  </button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          {questions.length > 0 && (
            <div className="shrink-0 border-b border-slate-200 py-[clamp(0.5rem,1.8vh,1.25rem)]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold tabular-nums text-slate-700 sm:text-[16px]">
                  {isCommentsStep ? (preview ? 'End of questions' : 'All questions complete') : `Question ${step + 1} of ${questions.length}`}
                </p>
                {hasDraftProgress(draft) && (
                  <span aria-live="polite" className={`flex shrink-0 items-center gap-1 text-xs ${draftSaved ? 'text-slate-500' : 'text-amber-700'}`}>
                    {draftSaved && !preview && <CheckCircle aria-hidden="true" className="h-3.5 w-3.5 text-emerald-600" />}
                    {preview ? 'Preview only' : draftSaved ? 'Progress saved' : 'Draft not saved'}
                  </span>
                )}
              </div>
              <div
                className="h-2.5 overflow-hidden rounded-full bg-slate-100"
                role="progressbar"
                aria-label="Feedback question progress"
                aria-valuemin={0}
                aria-valuemax={questions.length}
                aria-valuenow={Math.min(step + 1, questions.length)}
              >
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-300 ease-out motion-reduce:transition-none"
                  style={{ width: `${(Math.min(step + 1, questions.length) / questions.length) * 100}%` }}
                />
              </div>
            </div>
          )}
        </header>

        {/* Current question */}
        <div ref={bodyRef} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-[clamp(0.75rem,2vh,1.5rem)] sm:px-10 ${thinScroll}`}>
          {currentQuestion && (
            <div key={step} className={styles.questionEnter}>
              {category && (
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {category}
                </p>
              )}
              <QuestionCard
                question={currentQuestion}
                answerData={answers[currentQuestion.questionText]}
                onAnswer={setAnswer}
              />
            </div>
          )}

          {isCommentsStep && (
            <div key="comments" className={styles.questionEnter}>
              <OverallSection feedback={feedback} value={overallReason} onChange={setOverall} />
            </div>
          )}
        </div>

        {/* Navigation */}
        <footer className="shrink-0 bg-white px-5 pb-[clamp(0.75rem,2vh,1.5rem)] sm:px-10">
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-[clamp(0.75rem,2vh,1.5rem)]">
            <button
              type="button"
              onClick={() => changeStep(-1)}
              disabled={step === 0 || isSubmitting}
              className={`${navigationButton} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}
            >
              <ChevronLeft className="h-4 w-4" /> Previous<span className="-ml-1 hidden sm:inline">{' '}feedback</span>
            </button>
            {!isLastStep ? (
              <button
                type="button"
                onClick={() => changeStep(1)}
                disabled={!canContinue}
                className={`group ml-auto ${navigationButton} ${primaryButton}`}
              >
                {nextLabel}
                <ChevronRight className="h-5 w-5 transition-transform motion-safe:group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </button>
            ) : preview && !hasAnyAnswer ? (
              <button type="button" onClick={onClose} className={`ml-auto ${navigationButton} ${primaryButton}`}>
                Close preview
              </button>
            ) : (
              <Dialog open={showSubmitConfirm} onOpenChange={setShowSubmitConfirm}>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    disabled={isSubmitting || !canSubmit}
                    className={`ml-auto ${navigationButton} ${primaryButton}`}
                  >
                    {isSubmitting ? (
                      <>
                        <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                        </svg>
                        Sending…
                      </>
                    ) : (
                      <><Send className="h-4 w-4" /> Submit feedback</>
                    )}
                  </button>
                </DialogTrigger>
                <DialogContent
                  showCloseButton={false}
                  className={`${poppins.className} max-w-[400px] rounded-2xl bg-white p-6`}
                >
                  <DialogHeader className="text-left">
                    <DialogTitle className="text-lg font-semibold text-slate-900">
                      Submit feedback?
                    </DialogTitle>
                    <DialogDescription className="text-sm leading-relaxed text-slate-600">
                      {preview
                        ? 'Save this preview response for checking the feedback report?'
                        : 'Once submitted, your answers cannot be changed. Are you sure you want to submit?'}
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter className="flex-row justify-end gap-2 pt-2">
                    <DialogClose asChild>
                      <button type="button" className={`${navigationButton} min-w-20 border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>
                        No
                      </button>
                    </DialogClose>
                    <button
                      type="button"
                      disabled={isSubmitting || !canSubmit}
                      className={`${navigationButton} ${primaryButton} min-w-20`}
                      onClick={() => {
                        setShowSubmitConfirm(false);
                        void handleSubmit();
                      }}
                    >
                      Yes
                    </button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};
