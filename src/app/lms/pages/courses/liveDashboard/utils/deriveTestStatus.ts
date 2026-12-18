import type { StudentProgress, TestStatus } from "../types/liveDashboard.types";

/**
 * Row status — the trainer sees exactly three buckets on the Live Dashboard:
 *
 *   • `started`      — the learner is attending right now (in the test, or
 *                      has the assignment editor open), or began and has not
 *                      finished yet.
 *   • `submitted`    — finished, and not working in it right now. Rendered
 *                      as the "Completed" chip.
 *   • `not-started`  — has not begun.
 *
 * Trainer feedback: earlier extra states ("terminated", "awaiting approval",
 * "disconnected") added noise without changing what the trainer could do
 * next. They're all collapsed here — an in-flight approval reads as
 * `started`, a terminated attempt as `submitted`.
 *
 * A terminated attempt is one a security limit ended (tab switches, face
 * checks): the test handed in what the learner had and they can't go back
 * in. It used to read as `started` by its answers, which left a learner
 * whose test ended at the tab-switch limit at "Started" (5/3) for good
 * (18 Dec 2026). It reads as Completed; the row's hover says why.
 *
 * Attending wins over stored completion. Saving one answer of a multi-question
 * or multi-file assignment is not finishing it, and a learner who re-opens a
 * finished assignment is working again. A submitted You Do attempt can't be
 * re-entered, and the server never reports one as attending.
 */
export function deriveTestStatus(s: StudentProgress): TestStatus {
  // Ended by a security limit → Completed. It can't be re-entered (an Unlock
  // starts a new attempt), so a stale "attending" flag doesn't count.
  if (s.attemptStatus === "terminated") return "submitted";

  // Attending right now → Started. So is an attempt under way whose page is
  // offline (network down, the system off, the test closed): it began, its
  // clock is paused, and it carries on when they are back. It used to read
  // as Not Started when no answer was saved yet, which also hid its Offline
  // mark (18 Dec 2026).
  if (s.inProgress) return "started";
  if (s.attemptStatus === "active") return "started";

  // Finished → Completed. `attemptStatus` is the server's word (the You Do
  // exam session, or a We Do assignment's Finish); `parentSubmitted` is the
  // stored answer's own final status from the course payload.
  if (s.attemptStatus === "submitted" || s.parentSubmitted) return "submitted";

  // Began but neither attending nor finished → still Started.
  if ((s.completed || 0) > 0 || s.submitted) return "started";

  return "not-started";
}

/**
 * Once an assessment's end time has passed, an attempt that was started and
 * never submitted is over: it reads as Completed (`attemptStatus: "submitted"`,
 * so both deriveTestStatus versions — this one and StudentRow's, used by the
 * exports — agree). A learner who never clicked Start stays Not Started.
 *
 * Display only — nothing is written. Move the end date later and these rows
 * read as Started again. Already submitted rows, and attempts a security
 * limit ended, are left exactly as they are.
 *
 * One exception keeps "Started": a learner writing right now — their test
 * clock is running (`clockRunning`, which the server reads off the test page's
 * heartbeat, so it goes false within minutes of the page closing). The server
 * lets an attempt under way be reopened for a while after the end, and an
 * unlocked learner take a retest. The stored `inProgress` / `isOnline` flags
 * are not trusted here: `isOnline` can stay true long after the learner left,
 * which kept a paused attempt at "Started" days after the test.
 */
export function closeUnfinishedAttempts(students: StudentProgress[]): StudentProgress[] {
  return students.map((s) => {
    if (s.attemptStatus === "submitted" || s.attemptStatus === "terminated") return s;
    if (s.clockRunning) return s;
    // Clicked Start = an exam session exists (attemptStatus), or answers exist.
    const began = Boolean(s.attemptStatus) || (s.completed || 0) > 0 || s.submitted || s.parentSubmitted;
    if (!began) return s;
    return { ...s, attemptStatus: "submitted", inProgress: false, isOnline: false, closedByWindow: true };
  });
}
