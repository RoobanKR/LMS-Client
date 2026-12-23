import type { Feedback, FeedbackQuestion } from '../../../coursestructure/feedback/types/feedback';
import { feedbackIdOf } from '../../../feedback/components/submissionStatus';

export interface AnswerData {
  answer: string | number;
  reason: string;
}

export interface FeedbackDraft {
  step: number;
  answers: Record<string, AnswerData>;
  overallReason: string;
}

const emptyDraft = (): FeedbackDraft => ({ step: 0, answers: {}, overallReason: '' });

export function feedbackDraftKey(studentId: string, feedbackId?: string): string | null {
  return studentId && feedbackId ? `smartcliff_feedback_draft:v1:${studentId}:${feedbackId}` : null;
}

export function hasDraftProgress(draft: FeedbackDraft): boolean {
  return draft.step > 0 || Object.keys(draft.answers).length > 0 || !!draft.overallReason;
}

function validAnswer(question: FeedbackQuestion, value: unknown): value is string | number {
  if (question.questionType === 'rating') {
    return typeof value === 'number' && Number.isInteger(value) &&
      value >= (question.ratingConfig?.minRating ?? 1) &&
      value <= (question.ratingConfig?.maxRating ?? 5);
  }
  return typeof value === 'string';
}

/** What the student answered last time, so a further attempt starts from it. */
function previousAnswers(feedback: Feedback, studentId: string): FeedbackDraft {
  const response = (feedback.studentResponses || []).find((r) => feedbackIdOf(r?.studentId) === studentId);
  if (!response) return emptyDraft();
  const answers: Record<string, AnswerData> = {};
  for (const question of feedback.questions || []) {
    const saved = response.answers?.find((a: { questionText?: string }) => a?.questionText === question.questionText);
    if (!saved) continue;
    const value = question.questionType === 'rating' ? Number(saved.answer) : saved.answer;
    if (validAnswer(question, value)) {
      answers[question.questionText] = { answer: value, reason: typeof saved.reason === 'string' ? saved.reason : '' };
    }
  }
  return { step: 0, answers, overallReason: typeof response.overallReason === 'string' ? response.overallReason : '' };
}

export function readFeedbackDraft(key: string | null, feedback: Feedback | null, studentId = ''): FeedbackDraft {
  if (!key || !feedback || typeof window === 'undefined') return emptyDraft();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return studentId ? previousAnswers(feedback, studentId) : emptyDraft();
    const stored = JSON.parse(raw);
    const questions = feedback.questions || [];
    const answers = Object.fromEntries(questions.flatMap((question) => {
      const saved = stored?.answers?.[question.questionText];
      if (!validAnswer(question, saved?.answer)) return [];
      return [[question.questionText, {
        answer: saved.answer,
        reason: typeof saved.reason === 'string' ? saved.reason : '',
      }]];
    })) as Record<string, AnswerData>;

    const allowOverall = (feedback as Feedback & { allowOverallReason?: boolean }).allowOverallReason !== false;
    const lastStep = Math.max(0, questions.length - (allowOverall ? 0 : 1));
    let step = Number.isInteger(stored?.step) ? Math.max(0, Math.min(stored.step, lastStep)) : 0;
    // A trainer may have edited the form since the draft was saved.
    const missing = questions.slice(0, step).findIndex((question) =>
      question.isRequired && (answers[question.questionText]?.answer === undefined || answers[question.questionText]?.answer === ''),
    );
    if (missing >= 0) step = missing;

    return {
      step,
      answers,
      overallReason: allowOverall && typeof stored?.overallReason === 'string' ? stored.overallReason : '',
    };
  } catch {
    return emptyDraft();
  }
}

export function saveFeedbackDraft(key: string | null, draft: FeedbackDraft): boolean {
  if (!key) return !hasDraftProgress(draft);
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearFeedbackDraft(key: string | null): void {
  if (!key) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Submission has already been recorded by the server.
  }
}
