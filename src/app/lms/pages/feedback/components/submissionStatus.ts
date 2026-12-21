import type { Feedback } from '../../coursestructure/feedback/types/feedback';

export const FEEDBACK_SUBMITTED_KEY = 'smartcliff_feedback_submitted';

export function feedbackIdOf(value: unknown): string {
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object') {
        const id = value as { _id?: unknown; $oid?: unknown };
        return feedbackIdOf(id._id ?? id.$oid);
    }
    return '';
}

export function hasStudentSubmitted(feedback: Feedback, studentId: string | null): boolean {
    return !!studentId && Array.isArray(feedback.studentResponses) && feedback.studentResponses.some(
        (response) => feedbackIdOf(response?.studentId) === studentId,
    );
}

export function readFeedbackSubmission(event: StorageEvent): { feedbackId: string; courseId: string; studentId: string } | null {
    if (event.key !== FEEDBACK_SUBMITTED_KEY || !event.newValue) return null;
    try {
        const notice = JSON.parse(event.newValue);
        if (typeof notice?.feedbackId === 'string' && typeof notice?.courseId === 'string' && typeof notice?.studentId === 'string') {
            return notice;
        }
    } catch {
        // Ignore invalid storage data.
    }
    return null;
}

export function notifyFeedbackSubmitted(feedbackId: string, courseId: string, studentId: string) {
    if (!studentId) return;
    try {
        localStorage.setItem(FEEDBACK_SUBMITTED_KEY, JSON.stringify({
            feedbackId, courseId, studentId, timestamp: Date.now(),
        }));
    } catch {
        // The list also refetches when its tab is focused.
    }
}
