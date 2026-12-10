// Manage Users' status column: Not Started / In Progress / Completed.
//
// The server sends each student's facts (LMS-Server utils/attemptState.js);
// this applies the clock, so a row flips the moment its window closes, and
// folds in the live-dashboard socket events, so it changes without a refresh.
//
//   Not Started — never clicked Start (after an Unlock: not since).
//   In Progress — started, not submitted, window still open.
//   Completed   — submitted; or started and the window has closed. The window
//                 is the student's own unlock start/end when the trainer set
//                 one, else the assessment's end (cut-off with late submission).
// A student still inside the test past the close stays In Progress until they
// leave, exactly like the Live Dashboard.

import type { AttemptFacts, EnrolledStudent } from "@/app/lms/pages/courses/coursesdetailedview/api/retest";

export type RowStatus = "not_started" | "in_progress" | "completed";

const ms = (d?: string | null): number | null => {
  const t = d ? new Date(d).getTime() : NaN;
  return Number.isFinite(t) ? t : null;
};

/** Same rule as the server's attemptState. */
export function attemptState(f: AttemptFacts, now: number): RowStatus {
  if (f.finished) return "completed";
  if (!f.started) return "not_started";
  const closesAt = ms(f.closesAt);
  if (closesAt != null && now > closesAt && !f.live) return "completed";
  return "in_progress";
}

/** A row's status at `now`. A server without `attempt` falls back to the answer-based status. */
export function rowStatus(s: EnrolledStudent, now: number): RowStatus {
  if (s.attempt) return attemptState(s.attempt, now);
  const raw = (s.exerciseProgress?.status || "").toLowerCase();
  if (raw === "evaluated" || raw === "completed" || raw === "submitted") return "completed";
  if (raw === "in_progress") return "in_progress";
  return "not_started";
}

/** Completed because the window closed, not because they submitted. */
export const closedByTime = (s: EnrolledStudent, now: number): boolean =>
  !!s.attempt && !s.attempt.finished && rowStatus(s, now) === "completed";

/** The next moment any row changes on its own: a started attempt's close time. */
export function nextFlip(students: EnrolledStudent[], now: number): number | null {
  let next: number | null = null;
  for (const s of students) {
    const a = s.attempt;
    if (!a || a.finished || !a.started) continue;
    const t = ms(a.closesAt);
    if (t != null && t > now && (next == null || t < next)) next = t;
  }
  return next;
}

/** A `dashboard:student_update` / `dashboard:student_joined` payload, as far as status needs it. */
export interface LiveEvent {
  inProgress?: boolean;
  isOnline?: boolean;
  submitted?: boolean;
  attemptStatus?: string;
}

/** Fold one socket event into a row's facts. `joined` = the student just clicked Start (or came back in). */
export function applyLiveEvent(a: AttemptFacts, p: LiveEvent, joined: boolean): AttemptFacts {
  const next: AttemptFacts = { ...a };
  if (p.submitted === true || p.attemptStatus === "submitted" || p.attemptStatus === "terminated") {
    next.started = true;
    next.finished = true;
    next.live = false;
    return next;
  }
  if (joined) {
    next.started = true;
    next.live = true;
  }
  if (p.attemptStatus === "active") next.started = true;
  if (typeof p.inProgress === "boolean") {
    if (p.inProgress) next.started = true;
    next.live = p.inProgress && p.isOnline !== false;
  } else if (p.isOnline === false) {
    next.live = false;
  }
  return next;
}
