"use client";

// ─── Coming back to a You Do test already under way ───────────────────────
// A test the student started and left (network gone, browser closed) can be
// opened again at the question it was on, with the time it had left. While
// the test's window is open that is just Start; once it has closed, it may
// still be reopened for one test-length more (its duration), so a student
// cut off near the end can use the minutes they had. The server decides the
// same way (Server utils/youDoWindowGate.js enforceYouDoResumeTime) and
// refuses later reopens with "This assessment has expired".
//
// useOpenAttempts reads which tests the signed-in student has under way
// (GET /courses/attempt/open), so the list says "Resume Assessment" on any
// computer, not only the one the test was started on.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { API_BASE_URL } from "@/lib/http";
import { getToken } from "@/lib/session";

export interface OpenAttempt {
  /** Time left by the server's clock (runs only while the test is open); null = untimed. */
  remainingSeconds: number | null;
  elapsedSeconds: number;
  totalDurationSeconds: number | null;
  currentQuestionId: string | null;
  startedAt: string | null;
  /** A test page is open on it right now (it beat in the last 2.5 min). */
  openNow: boolean;
}

type Period = {
  endDate?: string | Date | null;
  gracePeriodAllowed?: boolean;
  gracePeriodDate?: string | Date | null;
  cutOffEnabled?: boolean;
  cutOffDate?: string | Date | null;
} | null | undefined;

const msOf = (d: string | Date | null | undefined): number | null => {
  if (!d) return null;
  const t = new Date(d).getTime();
  return Number.isFinite(t) ? t : null;
};

/** When the class can no longer start the test: the latest of its end, grace
 *  and cut-off (the ones switched on). null = it never closes. */
export function classCloseMs(ap: Period): number | null {
  const end = msOf(ap?.endDate);
  if (end == null) return null;
  let close = end;
  const grace = ap?.gracePeriodAllowed ? msOf(ap.gracePeriodDate) : null;
  const cut = ap?.cutOffEnabled ? msOf(ap.cutOffDate) : null;
  if (grace != null && grace > close) close = grace;
  if (cut != null && cut > close) close = cut;
  return close;
}

/** The close for this student: the class's, or their own unlock end when later. */
export function studentCloseMs(ap: Period, ownEnd?: string | Date | null): number | null {
  const close = classCloseMs(ap);
  if (close == null) return null;
  const own = msOf(ownEnd ?? null);
  return own != null && own > close ? own : close;
}

/** Until when an attempt under way can be reopened once the window closed at
 *  `closeMs`: one test-length later. Untimed: no extra time. null = no limit. */
export function resumeDeadlineMs(closeMs: number | null, totalDurationSeconds: number | null | undefined): number | null {
  if (closeMs == null) return null;
  const total = Number(totalDurationSeconds);
  return Number.isFinite(total) && total > 0 ? closeMs + total * 1000 : closeMs;
}

/** "23 min left", "1 h 5 min left", "Less than a minute left"; "" when untimed. */
export function timeLeftLabel(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "";
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return s === 0 ? "No time left" : "Less than a minute left";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h${m ? ` ${m} min` : ""} left` : `${m} min left`;
}

/** "5:45 PM" today, else "15 Dec, 5:45 PM" (12-hour, like the rest of the app). */
export function whenLabel(ms: number, nowMs: number = Date.now()): string {
  const d = new Date(ms);
  const time = d.toLocaleString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  if (new Date(nowMs).toDateString() === d.toDateString()) return time;
  return `${d.toLocaleString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}

const CHUNK = 80;          // ids per request (keeps the URL short)
const POLL_MS = 60 * 1000; // light re-check; also on focus and when the tab shows again

/**
 * The signed-in student's tests under way among `exerciseIds`.
 * `loaded` = the server answered (else the caller may fall back to what this
 * browser remembers). A server without the endpoint (404) is asked no more.
 */
export function useOpenAttempts(exerciseIds: string[], enabled = true): { loaded: boolean; attempts: Map<string, OpenAttempt> } {
  const key = useMemo(() => Array.from(new Set(exerciseIds.filter(Boolean))).sort().join(","), [exerciseIds]);
  const [state, setState] = useState<{ loaded: boolean; attempts: Map<string, OpenAttempt> }>({ loaded: false, attempts: new Map() });
  const unsupportedRef = useRef(false);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    if (!enabled || !key || unsupportedRef.current || busyRef.current) return;
    const token = getToken() || (typeof window !== "undefined" ? window.localStorage.getItem("token") : "") || "";
    if (!token) return;
    busyRef.current = true;
    try {
      const ids = key.split(",");
      const next = new Map<string, OpenAttempt>();
      for (let i = 0; i < ids.length; i += CHUNK) {
        const part = ids.slice(i, i + CHUNK).join(",");
        const res = await fetch(`${API_BASE_URL}/courses/attempt/open?exerciseIds=${encodeURIComponent(part)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (res.status === 404) { unsupportedRef.current = true; return; }
        if (!res.ok) return; // keep what we had; the next check tries again
        const body = await res.json().catch(() => null);
        for (const [id, a] of Object.entries((body?.attempts || {}) as Record<string, OpenAttempt>)) next.set(id, a);
      }
      setState({ loaded: true, attempts: next });
    } catch {
      /* offline — keep what we had */
    } finally {
      busyRef.current = false;
    }
  }, [enabled, key]);

  useEffect(() => {
    void load();
    if (!enabled || !key) return;
    const onFocus = () => { void load(); };
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const id = window.setInterval(() => { void load(); }, POLL_MS);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(id);
    };
  }, [load, enabled, key]);

  return state;
}
