import type { Feedback } from '../../coursestructure/feedback/types/feedback';
import { isPreviewingAsStudent } from '@/lib/session';

export const FEEDBACK_SUBMITTED_KEY = 'smartcliff_feedback_submitted';

export function feedbackIdOf(value: unknown): string {
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object') {
        const id = value as { _id?: unknown; $oid?: unknown };
        return feedbackIdOf(id._id ?? id.$oid);
    }
    return '';
}

/** How many times this student has submitted the form, and how many the form
 *  allows. The server counts the same way (submitStudentResponse). */
export function feedbackAttempts(feedback: Feedback, studentId: string | null): { used: number; max: number } {
    const response = studentId && Array.isArray(feedback.studentResponses)
        ? feedback.studentResponses.find((r) => feedbackIdOf(r?.studentId) === studentId)
        : null;
    return {
        used: response ? Math.max(1, Number(response.attemptCount) || 1) : 0,
        max: Math.max(1, Number(feedback.maxAttempts) || 1),
    };
}

export function readFeedbackSubmission(event: StorageEvent): { feedbackId: string; courseId: string; studentId: string } | null {
    // Student View saves no response: the form stays open to try again.
    if (event.key !== FEEDBACK_SUBMITTED_KEY || !event.newValue || isPreviewingAsStudent()) return null;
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
