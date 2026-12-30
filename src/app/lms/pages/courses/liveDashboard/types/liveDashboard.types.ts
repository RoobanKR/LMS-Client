// ─── Live Dashboard shared types ────────────────────────────────────────────

export interface StudentProgress {
  id: string;
  studentName: string;
  email: string;
  /** A trial participant (lib/trialParticipants): listed with a Trial tag,
   *  left out of the counts, question analysis and Export report. */
  isTrial?: boolean;
  /** Raw User.profile image value — resolved through resolveAvatarUrl. */
  profile?: string | null;
  totalQuestions: number;
  completed: number;
  yetToComplete: number;
  notAttempted: number;
  inProgress: boolean;
  completionPercent: number;
  lastActivity: string;
  submitted: boolean;
  /** Assignment answer documents may record a final parent status even when
   *  the live attempt lifecycle still reports `active`. */
  parentSubmitted?: boolean;
  /** Recovery & Resume — live socket-presence flag. `false` means the student's
   *  tab is currently disconnected (may still be in an active attempt). Distinct
   *  from `inProgress` which the socket already flips after the 30s grace. */
  isOnline?: boolean;
  /** Server-side attempt lifecycle. `active` while the attempt is in progress;
   *  `submitted` after explicit submit; `terminated` after server-side timer
   *  expiry or an admin/proctor action. Present only after the student has
   *  actually started the assessment. */
  attemptStatus?: 'active' | 'submitted' | 'terminated';
  /** Set by the page (closeUnfinishedAttempts), never the server: the attempt
   *  was started but not submitted, and the assessment's window has closed,
   *  so it is shown as Completed. */
  closedByWindow?: boolean;
  /** A security rule ended the attempt, and which one: the row reads
   *  Terminated. Null for a submit, a time-up and an attempt under way. */
  misuseEnd?: MisuseEnd | null;
  /** Unlocked by a trainer, the new attempt not started yet: the row reads
   *  Not Started, though the previous attempt's answers are still stored. */
  awaitingRetake?: boolean;
  /** Why a `terminated`/`submitted` attempt ended. Null while active. */
  terminationReason?: 'submit' | 'timer' | 'security' | null;
  /** Security › Prevent Tab Switching: how often the test tab was left, the
   *  test's "Allow up to" and when it last happened (ISO). */
  tabSwitchCount?: number;
  tabSwitchLimit?: number | null;
  lastTabSwitchAt?: string | null;
  /** The other security settings: how often the learner tried what an
   *  enabled one blocks, or failed a face check, by kind, and the latest. */
  securityViolations?: Partial<Record<SecurityViolationType, number>>;
  lastViolationAt?: string | null;
  lastViolationType?: SecurityViolationType | null;
  /** From this attempt's Activity log, for the trust report (utils/trustRisk). */
  trust?: { awaySeconds: number; systems: number; blockedSystems: number; faceCheckOff: string } | null;
  /** Resume permission-gate state (see attemptController.js). Drives the
   *  Approve / Reject action in the dashboard row's kebab. */
  resumeState?: 'active' | 'awaiting_approval' | 'approved_for_resume' | 'rejected';
  resumeRequestedAt?: string | null;
  resumeApprovedAt?: string | null;
  /** Display id for the Dashboard Student ID column — the trainer-entered
   *  rollNumber, else the generated userId. Falls back to `id` when absent. */
  studentDisplayId?: string;
  /** Total seconds the student spent on the test (start → submit). Populated by
   *  backend on submission; null before then. UI shows the duration only when
   *  status === 'completed'. */
  durationSeconds?: number | null;
  /** Maximum possible marks for the assessment (sum of every question's max).
   *  Computed frontend-side by `computeStudentMarks` (in `utils/computeStudentMarks.ts`)
   *  from the same `/getAll/courses-data/{courseId}` payload reviewSubmission
   *  uses. Optional because the field is undefined for the live-dashboard's
   *  initial render before the course payload lands. */
  totalMarks?: number;
  /** Marks the student has actually earned. Auto-graded MCQs contribute
   *  `isCorrect ? maxScore : 0`; programming / manually-graded questions
   *  contribute the persisted `submission.score` (capped at maxScore).
   *  Undefined while the course payload is still loading OR when the student
   *  has not yet attempted any question — UI renders "—" in those cases. */
  scoredMarks?: number;
  /** Performance-scale label for this student's percentage, derived from the
   *  exercise's Grade Settings bands (e.g. 50% → "Average"). Undefined when
   *  there's no percentage to map (no marks yet) or no bands configured.
   *  Computed in the dashboard marks pipeline so every consumer (report table,
   *  export) reads the same value. */
  scaleLabel?: string;
  /** Proctoring recording of the attempt, when one was captured. */
  videoRecordingUrl?: string | null;

  // ── Attendance + Timer column (utils/attendance.ts) ──────────────────────
  /** When the student ticked "I've read the instructions" on the You Do
   *  instructions page — sent only when the tick counts for this test (the
   *  test day). A ticked or started student is Present. */
  acknowledgedAt?: string | null;
  /** The attempt's first start (ExamSession.startedAt). */
  startedAt?: string | null;
  /** The test's time limit, null when untimed. */
  timeLimitSeconds?: number | null;
  /** Seconds left on the student's own clock when the server read it. */
  remainingSeconds?: number | null;
  /** Seconds used when the server read it. */
  elapsedSeconds?: number | null;
  /** True while the test page is open and its clock is running; false while
   *  the test is closed (the clock stands still) or after it ended. */
  clockRunning?: boolean;
  /** When the attempt ended (submit / time up), null while active. */
  endedAt?: string | null;
  /** Client time (ms) the timer fields above were received — the countdown
   *  runs from here. */
  timerAt?: number;
}

/** The security rule that ended a test (Server utils/misuseEnd.js). */
export interface MisuseEnd {
  code: 'tabSwitch' | 'noFace' | 'multipleFaces' | 'other';
  /** The reason as the test page worded it. */
  reason?: string;
  count?: number | null;
  limit?: number | null;
  at?: string | null;
  /** Tab switches: how often each way, off the Activity log. */
  how?: { tab: number; window: number; fullscreen: number };
}

/**
 * Row-status used by the Dashboard table.
 *
 * Recovery & Resume expansion — the base states (`not-started` / `started` /
 * `submitted`) still mean the same thing. Two new states surface the
 * attempt-lifecycle nuances the recovery system exposes:
 *   - `disconnected` → started an attempt, live socket is currently down
 *                      (browser closed / crashed / lost Wi-Fi) but attempt is
 *                      still `active` on the server. Distinct from `started`
 *                      because there's no live presence to show.
 *   - `terminated`   → a security rule ended the attempt (`misuseEnd`). A
 *                      time-up reads as `submitted`.
 */
export type TestStatus = 'not-started' | 'started' | 'disconnected' | 'awaiting-approval' | 'submitted' | 'terminated';

export interface LiveDashboardResponse {
  assessmentName: string;
  courseName?: string;
  startDate: string;
  endDate: string;
  /** The server's clock when the list was read. */
  serverNow?: string;
  totalStudents: number;
  students: StudentProgress[];
  /** True when the server narrowed the list to the viewing trainer's batches. */
  batchScoped?: boolean;
  /** Those batches' names (empty when not narrowed). */
  batches?: string[];
  /** Trial participants left out of `students` (their live events are ignored). */
  excludedIds?: string[];
  /** With `withTrial=1`: the trial participants, listed in `students` too. */
  trialIds?: string[];
}

// ─── Student details (per-student question view) ─────────────────────────────

export type QuestionStatus = "submitted" | "pending" | "in_progress";

export interface StudentQuestion {
  id: string;
  questionNo: string;
  questionTitle: string;
  questionType: string;
  marks: number;
  status: QuestionStatus;
  submittedAt: string | null;
  timeTakenSeconds: number;
}

export interface StudentDetailsInfo {
  studentName: string;
  email: string;
  assessmentName: string;
  totalQuestions: number;
  completed: number;
  yetToComplete: number;
  completionPercent: number;
}

export interface StudentDetailsResponse extends StudentDetailsInfo {
  questions: StudentQuestion[];
}

// ─── Socket event payloads (server → teacher dashboard) ──────────────────────

/** "dashboard:student_update" — partial stats for one student row. */
export interface DashboardStudentUpdate {
  studentId: string;
  completed?: number;
  yetToComplete?: number;
  notAttempted?: number;
  completionPercent?: number;
  inProgress?: boolean;
  lastActivity?: string;
  submitted?: boolean;
  durationSeconds?: number;
  /** Auto-graded MCQ marks + persisted manual grading. Emitted whenever a
   *  student submits an answer or a grader saves a score. */
  scoredMarks?: number;
  /** Rarely changes (only if the question pool is reshaped mid-session) but
   *  carried on the same event for completeness. */
  totalMarks?: number;
  /** Recovery & Resume — socket presence + attempt lifecycle. Emitted by the
   *  sweep job (`liveDashboardSocket.js:startExpirySweep`) and the offline
   *  grace timer (`scheduleOfflineFlip`). */
  isOnline?: boolean;
  attemptStatus?: 'active' | 'submitted' | 'terminated';
  misuseEnd?: MisuseEnd | null;
  terminationReason?: 'submit' | 'timer' | 'security' | null;
  resumeState?: 'active' | 'awaiting_approval' | 'approved_for_resume' | 'rejected';
  resumeRequestedAt?: string | null;
  resumeApprovedAt?: string | null;
  /** Attendance tick ("I've read the instructions") — Present. */
  acknowledgedAt?: string | null;
  /** Timer reading, sent when the attempt starts, resumes or ends. */
  startedAt?: string | null;
  timeLimitSeconds?: number | null;
  remainingSeconds?: number | null;
  elapsedSeconds?: number | null;
  clockRunning?: boolean;
  endedAt?: string | null;
}

/** "dashboard:student_tab_switch" — a learner left the test tab just now. */
export interface DashboardStudentTabSwitch {
  studentId: string;
  tabSwitchCount: number;
  tabSwitchLimit: number | null;
  lastTabSwitchAt: string;
  /** "window": another app came on top of the test (the page lost focus);
   *  "tab": the page was hidden (both sent since 18 Dec 2026); "fullscreen":
   *  they left fullscreen, which uses the same allowance (19 Dec 2026). */
  away?: "tab" | "window" | "fullscreen";
  /** Went out while offline and did not come back once the network was. */
  afterOffline?: boolean;
}

/** The security settings other than tab switching, as the test page
 *  reports them (useAssessmentSecurity's AssessmentViolationType) and the
 *  server counts them on the attempt. */
export type SecurityViolationType =
  | "copyPaste" | "devTools" | "print" | "refresh" | "screenshot"
  | "backNavigation" | "fullscreenExit" | "multipleFaces" | "noFace";

/** "dashboard:student_security_violation" — a learner just tried what an
 *  enabled security setting blocks, or failed a face check. */
export interface DashboardStudentSecurityViolation {
  studentId: string;
  type: SecurityViolationType;
  /** This attempt's tries of this kind, this one included. */
  count: number;
  /** Face checks: the warnings allowed. Else null. */
  limit: number | null;
  /** Face checks: past the limit, so the test ends. */
  ended?: boolean;
  securityViolations: Partial<Record<SecurityViolationType, number>>;
  lastViolationAt: string;
}

/** One alert card on the dashboard (useLiveDashboard): a tab switch or
 *  another security setting, one card per learner and kind. */
export interface SecurityAlert {
  /** `${studentId}:${kind}`; `${studentId}:net` for Offline / Back online,
   *  so the one replaces the other. */
  key: string;
  studentId: string;
  studentName: string;
  /** offline / online: the test page's connection (from the Activity log);
   *  otherSystem: the test was opened on a second system and blocked. */
  kind: "tabSwitch" | SecurityViolationType | "offline" | "online" | "otherSystem";
  count: number;
  limit: number | null;
  /** The limit is used up. */
  limitReached: boolean;
  /** When the dashboard heard of it (ms). */
  at: number;
  /** offline / online / otherSystem: when it happened, by the server (ms). */
  happenedAt?: number;
  /** online: how long the page was offline. */
  seconds?: number | null;
  /** The system's IP address, when known. */
  ip?: string;
  /** tabSwitch: "window" when another app came on top of the test,
   *  "fullscreen" when they left fullscreen. */
  how?: "tab" | "window" | "fullscreen";
  /** tabSwitch: stayed out of the test once the network was back. */
  afterOffline?: boolean;
}

/** "dashboard:student_joined" — a full new student row. */
export type DashboardStudentJoined = StudentProgress;

/** "student:question_update" — one question row for the details view. */
export interface StudentQuestionUpdate {
  studentId: string;
  questionId: string;
  status: QuestionStatus;
  submittedAt: string | null;
  timeTakenSeconds: number;
}
