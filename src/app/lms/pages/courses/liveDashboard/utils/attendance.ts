import type { StudentProgress } from "../types/liveDashboard.types";
import { deriveTestStatus } from "./deriveTestStatus";

// ── Attendance ──────────────────────────────────────────────────────────────
// Present = ticked "I've read the instructions" on the test day (the server
// sends `acknowledgedAt` only for a tick that counts), or began the test.
// Everyone else is Absent.
export type Attendance = "present" | "absent";

export function attendanceOf(s: StudentProgress): Attendance {
  if (s.acknowledgedAt) return "present";
  if (s.startedAt) return "present";
  // Sat the test before it was unlocked for them.
  if (s.awaitingRetake) return "present";
  return deriveTestStatus(s) === "not-started" ? "absent" : "present";
}

// ── Timer column ────────────────────────────────────────────────────────────
// The student's own test clock, as the server last read it, carried forward
// to `nowMs` while it runs. It stands still while the test is closed (the
// student's clock does too) and after the attempt ended.
export type TimerMode = "none" | "running" | "paused" | "ended";

export interface LiveTimer {
  mode: TimerMode;
  /** Seconds left (null for an untimed test). */
  remaining: number | null;
  /** Seconds used. */
  elapsed: number | null;
  timed: boolean;
}

export function liveTimer(s: StudentProgress, nowMs: number): LiveTimer {
  if (!s.startedAt) return { mode: "none", remaining: null, elapsed: null, timed: false };
  const ended = !!s.endedAt || s.attemptStatus === "submitted" || s.attemptStatus === "terminated";
  const running = !ended && !!s.clockRunning;
  const passed = running && s.timerAt ? Math.max(0, Math.floor((nowMs - s.timerAt) / 1000)) : 0;
  const timed = typeof s.timeLimitSeconds === "number" && s.timeLimitSeconds > 0;
  const remaining = typeof s.remainingSeconds === "number" ? Math.max(0, s.remainingSeconds - passed) : null;
  const elapsed = typeof s.elapsedSeconds === "number" ? s.elapsedSeconds + passed : null;
  return { mode: ended ? "ended" : running ? "running" : "paused", remaining, elapsed, timed };
}

/** 29:55 · 1:05:09 */
export function formatClock(totalSeconds: number): string {
  const t = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${String(m).padStart(2, "0")}:${ss}`;
}

/** 1:32 PM — with the date when it is not today. */
export function formatClockTime(iso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
  const sameDay = new Date(nowMs).toDateString() === d.toDateString();
  return sameDay ? time : `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${time}`;
}
