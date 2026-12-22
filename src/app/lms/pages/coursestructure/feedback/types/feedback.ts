// types/feedback.ts
export type QuestionType = 'text' | 'rating';

// Visual style of a rating answer — chosen by the admin per question,
// rendered identically by the student-facing modal so what's picked here is
// what students see. Stored value is still 1..maxRating regardless of style.
export type RatingStyle = 'number' | 'star' | 'emoji' | 'slider';

export interface RatingConfig {
  minRating: number;
  maxRating: number;
  ratingLabels?: string[];
  // Form-level rating type — number / star / emoji / slider. Rating questions default
  // to this style.
  ratingStyle?: RatingStyle;
  // 'single': every rating question uses ratingStyle. 'custom': each question
  // picks its style from allowedRatingStyles.
  ratingMode?: 'single' | 'custom';
  allowedRatingStyles?: RatingStyle[];
}

export interface FeedbackQuestion {
  questionText: string;
  questionType: QuestionType;
  isRequired: boolean;
  order?: number;
  ratingConfig?: RatingConfig;
  ratingStyle?: RatingStyle;
  placeholder?: string;
  maxLength?: number;
  category?: string;
}

/** One trainer a form is about — a batch can have several. */
export interface FeedbackTrainer {
  trainerId: string;
  trainerName: string;
  trainerEmail?: string;
}

export interface FeedbackPreviewResponse {
  _id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  answers: { questionText: string; questionType: QuestionType; answer: string | number; reason?: string }[];
  overallReason?: string;
  overallRating?: number;
  submittedAt: string;
}

export interface FeedbackPreviewGroup {
  feedbackId: string;
  responses: FeedbackPreviewResponse[];
}

export interface Feedback {
  _id: string;
  courseId: string;
  // The phase that batch belongs to, by name — "" for a course with no
  // phases. Batch names repeat across phases, so the pair identifies the
  // cohort where the name alone does not.
  phase?: string;
  // Batch of the course this form belongs to — picked (mandatory) when the
  // form is created; the list page groups forms under it.
  batchId?: string | null;
  batchName?: string;
  // The first trainer's id / email and every trainer's name joined — what
  // older readers use. `trainers` is the full list (empty on older forms).
  trainerId?: string | null;
  trainerName?: string;
  trainerEmail?: string;
  trainers?: FeedbackTrainer[];
  feedbackTitle: string;
  feedbackDescription: string;
  questions: FeedbackQuestion[];
  // Form-level rating scale set at creation; rating questions inherit it.
  ratingScale?: RatingConfig;
  studentResponses: any[];
  /** Only set on a report view built from staff preview responses. */
  reportSource?: 'preview';
  statistics: {
    totalStudents: number;
    averageRating: number;
    responseRate: number;
    questionStats: any[];
  };
  isActive: boolean;
  isPublished: boolean;
  // Saved from Step 1 but not finished: students don't get it until
  // "Create Feedback".
  isDraft?: boolean;
  startDate: string;
  endDate: string | null;
  // Extra submission window after endDate — students can still respond
  // until this date; gracePeriodDays is the day count between the two.
  gracePeriodEndDate?: string | null;
  gracePeriodDays?: number;
  isAnonymousAllowed: boolean;
  maxAttempts: number;
  // "Feedback pending" reminders sent from Student Responses, per student.
  studentReminders?: FeedbackReminder[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}

export interface FeedbackReminder {
  studentId: string;
  lastAt?: string | null;
  count: number;
}

export type ReminderChannels = { dashboard: boolean; email: boolean };

export interface ReminderOptions {
  title: string;
  message: string;
  channels: ReminderChannels;
}

/** Reminder delivery result, counting successful channels separately. */
export interface RemindResult {
  asked: number;
  sent: number;
  delivered: number;
  channels: ReminderChannels;
  delivery: {
    dashboard: number;
    email: number;
    dashboardFailed: number;
    emailFailed: number;
    missingEmail: number;
  };
  skipped: { answered: number; notInBatch: number; justReminded: number };
  /** The server's message, e.g. "Reminder sent to 3 students". */
  text: string;
}

export interface CreateFeedbackPayload {
  courseId: string;
  phase?: string;
  batchId?: string | null;
  batchName: string;
  trainerId?: string | null;
  trainerName?: string;
  trainerEmail?: string;
  trainers?: FeedbackTrainer[];
  feedbackTitle: string;
  feedbackDescription?: string;
  questions: FeedbackQuestion[];
  ratingScale?: RatingConfig;
  isPublished?: boolean;
  isDraft?: boolean;
  startDate?: string;
  endDate?: string;
  gracePeriodEndDate?: string;
  gracePeriodDays?: number;
  isAnonymousAllowed?: boolean;
  maxAttempts?: number;
}

export interface UpdateFeedbackPayload {
  phase?: string;
  batchId?: string | null;
  batchName?: string;
  trainerId?: string | null;
  trainerName?: string;
  trainerEmail?: string;
  trainers?: FeedbackTrainer[];
  feedbackTitle?: string;
  feedbackDescription?: string;
  questions?: FeedbackQuestion[];
  ratingScale?: RatingConfig;
  isPublished?: boolean;
  isActive?: boolean;
  isDraft?: boolean;
  startDate?: string;
  endDate?: string;
  gracePeriodEndDate?: string;
  gracePeriodDays?: number;
  isAnonymousAllowed?: boolean;
  maxAttempts?: number;
}

export interface ToggleStatusPayload {
  isActive?: boolean;
  isPublished?: boolean;
}

export interface FeedbackResponse {
  message: Array<{ key: string; value: string }>;
  data?: Feedback;
  getAllFeedback?: Feedback[];
  feedbackById?: Feedback;
  updated_feedback?: Feedback;
}

export interface FeedbackStatistics {
  _id: string;
  feedbackTitle: string;
  totalStudents: number;
  averageRating: number;
  responseRate: number;
  questionStats: Array<{
    questionId: string;
    questionText: string;
    totalResponses: number;
    responses: string[];
  }>;
  summary: any;
}