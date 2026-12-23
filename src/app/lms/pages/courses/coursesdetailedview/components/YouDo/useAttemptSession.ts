"use client";

// ─── Assessment attempt session (Recovery & Resume) ───────────────────────
// The single hook every You-Do attempt page should mount to get the recovery
// contract for free. Responsibilities:
//
//   • Idempotent /attempt/start on mount — returns the SAME attempt on
//     refresh / reopen (never a duplicate).
//   • Reads /attempt/state so `savedAnswers` and `currentQuestionId` are
//     available on first render — the page can hydrate its buffers instead
//     of restarting from question 1.
//   • Owns a server-authoritative countdown. The clock runs while the test
//     is open: the page beats every 15 s (PATCH /attempt/heartbeat), and a
//     test closed and opened again goes on with the time that was left when
//     it closed, at the question the student was on (`resumeQuestionId`).
//     Refreshing never adds time. Rows from before this model keep their
//     wall-clock deadline (`serverExpiresAt`).
//   • Wraps `saveAnswer(questionId, payload)` — enqueues the write to
//     IndexedDB, tries the network. Offline? The queue keeps it and
//     flushes on the next `online` event (or every 15 s).
//   • Wraps `setCurrentQuestion(qId)` — emits the socket event and (debounced)
//     PATCHes /attempt/current-question so the resume state is accurate.
//   • Wraps `submit()` — flushes queue, then POSTs /attempt/submit. Terminal.
//   • Tracks `netStatus` + `queueCount` so `ConnectionStatusBanner` can
//     render without extra listeners.
//   • Login ran out mid-test (401): the writes stay queued (never dropped),
//     netStatus turns "unauthorized" and the banner asks the student to log
//     in again in place (SessionExpiredDialog); the queue is sent after. The
//     token is renewed before the test starts (lib/tokenKeeper.ts), and a 401
//     elsewhere doesn't send the open test to /login meanwhile.
//
// The hook DOES NOT touch grading, scoring, or per-answer evaluation. Every
// answer write ultimately lands on the existing /courses/answers/submit
// endpoint via the queue — the grader is untouched.

import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { API_BASE_URL } from "@/lib/http";
import { getSocket } from "@/apiServices/socketClient";
import { getToken, SESSION_KEYS } from "@/lib/session";
import { isConnectionLost, setConnectionLost } from "./connectionPause";
import { AUTH_LOST_EVENT, TOKEN_REFRESHED_EVENT, ensureFreshToken, holdAuthRedirect, tokenUserId } from "@/lib/tokenKeeper";
import { enqueue, count as queueCount, flush as queueFlush, dropAll, newClientEventId, type PendingAnswer } from "./attemptStorage";
import NotStartedScreen from "./NotStartedScreen";
import { getDeviceId } from "@/lib/deviceId";
import ExpiredScreen from "./ExpiredScreen";

// ── Types ─────────────────────────────────────────────────────────────────
export type AttemptStatus = "active" | "submitted" | "terminated";
export type TerminationReason = "submit" | "timer" | "security" | null;
export type ResumeState = "active" | "awaiting_approval" | "approved_for_resume" | "rejected";

export interface AttemptShape {
  id: string;
  exerciseId: string;
  studentId: string;
  startedAt: string;              // ISO
  serverExpiresAt: string | null; // ISO or null (untimed) — legacy wall-clock
  totalDurationSeconds: number | null;
  remainingSeconds: number | null; // time left by the server's clock (runs while open)
  /** Seconds the attempt has run while open — a page with its own timer
   *  starts it at (its duration − this). */
  elapsedSeconds?: number | null;
  lastSubmittedAt: string | null;
  status: AttemptStatus;
  terminationReason: TerminationReason;
  currentQuestionId: string | null;
  submittedAt: string | null;
  resumeState: ResumeState;
  resumeRequestedAt: string | null;
  resumeApprovedAt: string | null;
  /** Tab switches the attempt has used so far, by the server's count
   *  (ExamSession.tabSwitchCount — kept across reloads). */
  tabSwitchCount?: number;
  /** Set when the server ended the attempt while the page was open
   *  (attempt:ended): what to tell the student, e.g. "Tab switch limit reached". */
  endReason?: string;
}

/** Why the server ended an attempt, as the page tells the student. */
export function serverEndMessage(a: Pick<AttemptShape, "terminationReason" | "endReason"> | null | undefined): string {
  if (a?.endReason) return a.endReason;
  return a?.terminationReason === "timer" ? "Time Limit Exceeded" : "This test was ended for a security reason";
}

export interface SavedAnswer {
  questionId: string;
  code?: string;
  language?: string;
  status?: string;
  score?: number;
  attempts?: number;
  submittedAt?: string | null;
  othersFiles?: any[];
  notionPages?: any[];
  selectedProgrammingLanguage?: string;
}

export interface QuestionStatus {
  questionId: string;
  status: string;
  lastActivityAt: string | null;
}

/** "unauthorized": the server refused the login (token ran out) — nothing is
 *  sent until the student logs in again; the writes stay queued. */
export type NetStatus = "online" | "offline" | "syncing" | "unauthorized";

/** Why a submit / flush did not go through. */
export type DeliveryFailure = "auth" | "pending" | "error";

export interface QuestionStatusRich extends QuestionStatus {
  submittedAt?: string | null;
  timeTakenSeconds?: number;
}

export interface UseAttemptSessionResult {
  loading: boolean;
  error: string | null;
  attempt: AttemptShape | null;
  canResume: boolean;              // true if the returned attempt already had prior activity
  /** Permission-gate: true when the server says the student needs trainer
   *  approval before re-entering. Set by /start when the attempt exists but
   *  resumeState is not 'active' / 'approved_for_resume'. */
  requiresApproval: boolean;
  savedAnswers: SavedAnswer[];
  questionStatuses: QuestionStatusRich[];
  /** Reopened an attempt already under way: the question the student was on
   *  when it closed (null on a first start). Pages open this one. */
  resumeQuestionId: string | null;
  /** Seconds the attempt had already run when this page opened (0 on a first
   *  start). Pages that run their own timer start it at duration − this. */
  elapsedAtOpenSeconds: number;
  /** Tab switches the attempt had already used when this page opened (0 on a
   *  first start). Pages pass it to useAssessmentSecurity's
   *  `initialTabSwitches`, so a reload doesn't give a fresh allowance. */
  tabSwitchesAtOpen: number;
  timeLeftSeconds: number | null;  // null when the exercise has no timer
  hasTimer: boolean;
  netStatus: NetStatus;
  queueCount: number;              // for the banner
  saveAnswer: (params: SaveAnswerParams) => Promise<void>;
  setCurrentQuestion: (questionId: string) => void;
  /** `requireSynced`: refuse to close the attempt while answers are still
   *  queued (they would be refused once it is closed). */
  submit: (opts?: { autoSubmitReason?: string; submitType?: "USER" | "AUTO"; requireSynced?: boolean }) => Promise<{ ok: boolean; alreadyFinal?: boolean; reason?: DeliveryFailure; status?: number }>;
  /** Send every queued answer now. ok = nothing left on this device. */
  flushPending: () => Promise<{ ok: boolean; reason?: DeliveryFailure }>;
  refresh: () => Promise<void>;
  /** Student action: send /attempt/request-resume. Idempotent. After success,
   *  attempt.resumeState becomes 'awaiting_approval'. */
  requestResume: () => Promise<{ ok: boolean }>;
  /** Set while the server refuses to start the test because its start time
   *  hasn't come yet by the server's clock. The hook itself shows a
   *  full-screen notice with a countdown (NotStartedScreen) meanwhile. */
  notStarted: { startsAt: string } | null;
}

export interface SaveAnswerParams {
  questionId: string;
  body: Record<string, any>;    // full body the /submit endpoint expects
  endpoint?: string;            // defaults to /courses/answers/submit
}

// ── Options ───────────────────────────────────────────────────────────────
export interface UseAttemptSessionOptions {
  exerciseId: string;
  courseId: string;
  nodeId: string;
  nodeType: string;
  subcategory: string;
  category?: "You_Do" | "We_Do" | "I_Do";
  totalQuestions?: number;
  /** Optional fallback duration in minutes if the server can't resolve it
   *  from the exercise doc. Not authoritative — the server caps this. */
  durationMinutesHint?: number;
  /** Skip auto-start when the URL is missing required params — the caller
   *  might still be waiting for context. */
  enabled?: boolean;
}

// ── Endpoint helpers ──────────────────────────────────────────────────────
const START = "/courses/attempt/start";
const STATE = "/courses/attempt/state";
const CURRENT = "/courses/attempt/current-question";
const SUBMIT_ATTEMPT = "/courses/attempt/submit";
const SUBMIT_ANSWER = "/courses/answers/submit";
const REQUEST_RESUME = "/courses/attempt/request-resume";
const HEARTBEAT = "/courses/attempt/heartbeat";
const BEAT_MS = 15000;
/** While the connection is lost: how often to try the server again. */
const LOST_PROBE_MS = 3000;

async function jsonFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken() || (typeof window !== "undefined" ? window.localStorage.getItem("token") : "") || "";
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (body as any)?.message || `HTTP ${res.status}`;
    const e: any = new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
    e.status = res.status;
    e.body = body;
    throw e;
  }
  return body as T;
}

// ── Main hook ─────────────────────────────────────────────────────────────
export function useAttemptSession(opts: UseAttemptSessionOptions): UseAttemptSessionResult {
  const {
    exerciseId, courseId, nodeId, nodeType, subcategory,
    category = "You_Do", totalQuestions, durationMinutesHint, enabled = true,
  } = opts;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<AttemptShape | null>(null);
  const [canResume, setCanResume] = useState(false);
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [savedAnswers, setSavedAnswers] = useState<SavedAnswer[]>([]);
  const [questionStatuses, setQuestionStatuses] = useState<QuestionStatusRich[]>([]);
  const [resumeQuestionId, setResumeQuestionId] = useState<string | null>(null);
  const [elapsedAtOpenSeconds, setElapsedAtOpenSeconds] = useState(0);
  const [tabSwitchesAtOpen, setTabSwitchesAtOpen] = useState(0);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState(0); // serverNow - clientNow
  const [timeLeftSeconds, setTimeLeftSeconds] = useState<number | null>(null);
  const [netStatus, setNetStatus] = useState<NetStatus>(
    typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "online"
  );
  const [queueSize, setQueueSize] = useState(0);
  // The server refused the login (401). Sticky until the student logs in again.
  const [authLost, setAuthLostState] = useState(false);
  const authLostRef = useRef(false);
  const setAuthLost = useCallback((lost: boolean) => {
    authLostRef.current = lost;
    setAuthLostState(lost);
  }, []);
  // The server's "not started yet" refusal: when the test opens + clock offset.
  const [notStarted, setNotStarted] = useState<{ startsAt: string; clockOffsetMs: number } | null>(null);
  // The server's "expired" refusal (window closed, no unlock for this user).
  const [expired, setExpired] = useState<{ closedAt: string | null } | null>(null);

  // Refs to avoid re-triggering effects on every state churn.
  const attemptRef = useRef<AttemptShape | null>(null);
  attemptRef.current = attempt;

  const hasTimer = attempt?.remainingSeconds != null || !!attempt?.serverExpiresAt;

  // ── /start + /state on mount ────────────────────────────────────────────
  const load = useCallback(async () => {
    if (!enabled) return;
    if (!exerciseId || !courseId) return;
    setLoading(true);
    setError(null);
    try {
      // A token from a login long ago could run out during the test: renew it
      // first (no request when it is recent; never throws).
      await ensureFreshToken();
      const startBody = {
        exerciseId, courseId, nodeId, nodeType, subcategory, category,
        totalQuestions, durationMinutesHint,
        // This system: the server refuses a start while the test is open on
        // another system the student is logged in on (OneSystemGuard).
        deviceId: getDeviceId(),
      };
      const startResp = await jsonFetch<{
        attempt: AttemptShape; canResume: boolean; requiresApproval?: boolean; serverNow: string;
      }>(START, { method: "POST", body: JSON.stringify(startBody) });

      setNotStarted(null);
      setAttempt(startResp.attempt);
      setCanResume(startResp.canResume);
      // Where and how far the attempt had got, read once as it opens — the
      // page's own question changes and the clock move on from here.
      const reopened = !!startResp.canResume && startResp.attempt?.status === "active";
      setResumeQuestionId(reopened ? startResp.attempt?.currentQuestionId || null : null);
      setElapsedAtOpenSeconds(reopened ? Math.max(0, Math.floor(Number(startResp.attempt?.elapsedSeconds) || 0)) : 0);
      // The server counts every tab switch of the attempt, across reloads.
      setTabSwitchesAtOpen(startResp.attempt?.status === "active" ? Math.max(0, Math.floor(Number(startResp.attempt?.tabSwitchCount) || 0)) : 0);
      setRequiresApproval(!!startResp.requiresApproval);
      setServerClockOffsetMs(new Date(startResp.serverNow).getTime() - Date.now());

      // Skip /state when the gate blocks entry — no need to load the answer
      // buffer for a screen the student can't act on yet.
      if (!startResp.requiresApproval) {
        const stateResp = await jsonFetch<{
          attempt: AttemptShape | null;
          savedAnswers: SavedAnswer[];
          questionStatuses: QuestionStatusRich[];
          canResume: boolean;
          requiresApproval?: boolean;
          serverNow: string;
        }>(`${STATE}?exerciseId=${encodeURIComponent(exerciseId)}&courseId=${encodeURIComponent(courseId)}&category=${encodeURIComponent(category)}&subcategory=${encodeURIComponent(subcategory)}`);
        if (stateResp.attempt) setAttempt(stateResp.attempt);
        setSavedAnswers(stateResp.savedAnswers || []);
        setQuestionStatuses(stateResp.questionStatuses || []);
        setCanResume(stateResp.canResume);
        setRequiresApproval(!!stateResp.requiresApproval);
      }
    } catch (err: any) {
      if (err?.body?.code === "not_started" && err.body.startsAt) {
        // Too early by the server's clock (Server/utils/youDoStartGate.js).
        const serverNow = Date.parse(err.body.serverNow);
        setNotStarted({
          startsAt: String(err.body.startsAt),
          clockOffsetMs: Number.isNaN(serverNow) ? 0 : serverNow - Date.now(),
        });
        // Nothing was started, so the list shouldn't offer "Resume".
        try { window.localStorage.removeItem("ex_in_progress_" + exerciseId); } catch { /* ignore */ }
      } else if (err?.body?.code === "expired") {
        // Closed, and not unlocked for this user (Server utils/youDoWindowGate.js).
        setExpired({ closedAt: err.body.closedAt ? String(err.body.closedAt) : null });
        try { window.localStorage.removeItem("ex_in_progress_" + exerciseId); } catch { /* ignore */ }
      } else {
        if (err?.status === 401) setAuthLost(true);
        console.error("[useAttemptSession] start/state failed:", err);
      }
      setError(err?.message || "Failed to start assessment");
    } finally {
      setLoading(false);
    }
  }, [enabled, exerciseId, courseId, nodeId, nodeType, subcategory, category, totalQuestions, durationMinutesHint, setAuthLost]);

  useEffect(() => { void load(); }, [load]);

  // ── "Not started yet" notice ────────────────────────────────────────────
  // Rendered into its own root on <body>, over whatever the page shows, so
  // every test page gets it without wiring. Start asks the server again.
  const noticeRootRef = useRef<Root | null>(null);
  const noticeOpen = notStarted != null || expired != null;
  useEffect(() => {
    if (!noticeOpen) return;
    const host = document.createElement("div");
    host.setAttribute("data-attempt-not-started", "");
    document.body.appendChild(host);
    const root = createRoot(host);
    noticeRootRef.current = root;
    return () => {
      noticeRootRef.current = null;
      // After this commit: React warns when a root unmounts mid-render.
      window.setTimeout(() => { root.unmount(); host.remove(); }, 0);
    };
  }, [noticeOpen]);
  useEffect(() => {
    if (!expired || !noticeRootRef.current) return;
    noticeRootRef.current.render(createElement(ExpiredScreen, { closedAt: expired.closedAt }));
  }, [expired, noticeOpen]);
  useEffect(() => {
    if (!notStarted || !noticeRootRef.current) return;
    noticeRootRef.current.render(createElement(NotStartedScreen, {
      startsAt: notStarted.startsAt,
      clockOffsetMs: notStarted.clockOffsetMs,
      onStart: load,
      starting: loading,
    }));
  }, [notStarted, loading, load]);

  // ── Countdown — time used while open, with wall-clock fallback ──────────
  // Preferred: `attempt.remainingSeconds` (the server's: duration − time the
  // test has been open). The client counts DOWN from that value locally, and
  // every heartbeat sets it to the server's figure again.
  //
  // Legacy fallback: `attempt.serverExpiresAt` for rows created before the
  // elapsed-time model shipped.
  useEffect(() => {
    if (attempt?.remainingSeconds != null) {
      setTimeLeftSeconds(attempt.remainingSeconds);
      // Tick down every second while the student is between submits; stand
      // still while the connection is lost (the server's clock stops too).
      const id = window.setInterval(() => {
        if (isConnectionLost()) return;
        setTimeLeftSeconds((prev) => (prev == null ? prev : Math.max(0, prev - 1)));
      }, 1000);
      return () => window.clearInterval(id);
    }
    if (!attempt?.serverExpiresAt) { setTimeLeftSeconds(null); return; }
    const expiresMs = new Date(attempt.serverExpiresAt).getTime();
    const compute = () => {
      const nowMs = Date.now() + serverClockOffsetMs;
      const left = Math.max(0, Math.floor((expiresMs - nowMs) / 1000));
      setTimeLeftSeconds(left);
      return left;
    };
    if (compute() === 0) return;
    const id = window.setInterval(() => { compute(); }, 1000);
    return () => window.clearInterval(id);
  }, [attempt?.remainingSeconds, attempt?.serverExpiresAt, serverClockOffsetMs]);

  // ── Heartbeat — the server's clock runs while this page is open ─────────
  // Every 15 s while the attempt is active, and once more as the page goes
  // away (keepalive), so a closed test stops using time where it closed. The
  // reply's remaining time keeps the countdown on the server's figure.
  //
  // It also tells the page when the connection is lost (connectionPause.ts):
  // the browser going offline, or a beat that gets no answer at all. Then
  // every timer on the page stands still and the page is covered, and the
  // beat tries again every 3 s; the first one that gets through lifts it and
  // sets the countdown to the server's figure. 18 Dec 2026.
  const beatable = !!attempt?.id && attempt?.status === "active" && !requiresApproval && !notStarted;
  useEffect(() => {
    if (!enabled || !beatable || !exerciseId) return;
    let stopped = false;
    let lastTry = Date.now();
    let inFlight = false;
    const beat = async () => {
      if (inFlight) return;
      lastTry = Date.now();
      if (typeof navigator !== "undefined" && navigator.onLine === false) { setConnectionLost(true); return; }
      inFlight = true;
      try {
        const resp = await jsonFetch<{ remainingSeconds?: number | null; attemptStatus?: AttemptStatus; terminationReason?: TerminationReason }>(HEARTBEAT, {
          method: "PATCH",
          body: JSON.stringify({ exerciseId, deviceId: getDeviceId() }),
        });
        if (stopped) return;
        setConnectionLost(false);
        // Ended on the server (time up, a security limit, a trainer, another
        // tab): the pages watch attempt.status and close the test.
        if (resp?.attemptStatus && resp.attemptStatus !== "active") {
          const ended = resp.attemptStatus;
          const why = resp.terminationReason;
          setAttempt((prev) => (prev ? { ...prev, status: ended, terminationReason: why ?? prev.terminationReason } : prev));
          return;
        }
        if (typeof resp?.remainingSeconds === "number") {
          setTimeLeftSeconds(Math.max(0, Math.floor(resp.remainingSeconds)));
        }
      } catch (err: any) {
        if (stopped) return;
        // The login ran out: ask for it again now, not at the next answer.
        if (err?.status === 401) setAuthLost(true);
        // No answer at all (network down, server unreachable): the timers
        // stand still until a beat gets through. A server error is an answer.
        else if (err?.status == null) setConnectionLost(true);
        /* otherwise the next beat tries again */
      } finally {
        inFlight = false;
      }
    };
    const id = window.setInterval(() => {
      if (Date.now() - lastTry >= (isConnectionLost() ? LOST_PROBE_MS : BEAT_MS) - 250) void beat();
    }, 1000);
    const onOffline = () => setConnectionLost(true);
    const onOnline = () => { void beat(); };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    if (typeof navigator !== "undefined" && navigator.onLine === false) setConnectionLost(true);
    // The live socket dropping is often the first sign: try the server now.
    const socket = getSocket();
    const onSocketDrop = () => { if (!stopped) window.setTimeout(() => { if (!stopped) void beat(); }, 1500); };
    const onSocketBack = () => { if (!stopped && isConnectionLost()) void beat(); };
    socket.on("disconnect", onSocketDrop);
    socket.on("connect", onSocketBack);
    const onHide = () => {
      try {
        const token = getToken() || window.localStorage.getItem("token") || "";
        void fetch(`${API_BASE_URL}${HEARTBEAT}`, {
          method: "PATCH",
          keepalive: true,
          headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          // leaving: the page is closing, not coming back from offline.
          body: JSON.stringify({ exerciseId, deviceId: getDeviceId(), leaving: true }),
        }).catch(() => { /* best effort */ });
      } catch { /* best effort */ }
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      stopped = true;
      window.clearInterval(id);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      socket.off("disconnect", onSocketDrop);
      socket.off("connect", onSocketBack);
      setConnectionLost(false);
    };
  }, [enabled, beatable, exerciseId, setAuthLost]);

  // ── Online/offline listener + queue count polling ───────────────────────
  const refreshQueueCount = useCallback(async () => {
    if (!attemptRef.current) return;
    setQueueSize(await queueCount(attemptRef.current.id));
  }, []);

  useEffect(() => {
    const onOnline = () => { setNetStatus("online"); void tryFlush(); };
    const onOffline = () => setNetStatus("offline");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    // Poll the queue count every 5 s so the banner ticks down as flushes
    // complete, even when no online/offline event fires.
    const pollId = window.setInterval(refreshQueueCount, 5000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(pollId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Queue flush ─────────────────────────────────────────────────────────
  const sendPending = useCallback(async (row: PendingAnswer): Promise<boolean> => {
    if (authLostRef.current) return false; // kept until the student logs in again
    try {
      await jsonFetch(row.endpoint || SUBMIT_ANSWER, {
        method: "POST",
        headers: { "X-Client-Event-Id": row.clientEventId },
        body: JSON.stringify(row.payload),
      });
      return true;
    } catch (err: any) {
      // 401 → the login ran out, the answer itself is fine: KEEP the row and
      // ask the student to log in again; it is sent after. (Dropping it here
      // lost five students' answers on 11 Dec 2026.)
      if (err?.status === 401) {
        setAuthLost(true);
        return false;
      }
      // Other 4xx → server rejected. Don't retry forever; drop the row so a
      // permanently-bad payload doesn't block the queue. 5xx / network →
      // keep for the next flush.
      if (err && typeof err.status === "number" && err.status >= 400 && err.status < 500) {
        console.warn("[useAttemptSession] dropping pending row on 4xx:", err.status, err.body);
        return true; // treat as "delivered" so the queue advances
      }
      return false;
    }
  }, [setAuthLost]);

  const tryFlush = useCallback(async () => {
    const a = attemptRef.current;
    if (!a) return;
    // Nothing goes out until the student logs in again.
    if (authLostRef.current) { await refreshQueueCount(); return; }
    setNetStatus((prev) => (prev === "offline" ? prev : "syncing"));
    const result = await queueFlush(a.id, sendPending);
    await refreshQueueCount();
    setNetStatus(
      typeof navigator !== "undefined" && navigator.onLine === false
        ? "offline"
        : (result.failed > 0 ? "offline" : "online")
    );
  }, [sendPending, refreshQueueCount]);

  // Retry pending writes every 15 s while online — catches transient 5xx.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (typeof navigator !== "undefined" && navigator.onLine) void tryFlush();
    }, 15000);
    return () => window.clearInterval(id);
  }, [tryFlush]);

  // Flush once after start completes (in case the browser had queued work
  // from a previous session).
  useEffect(() => {
    if (attempt?.id) void tryFlush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt?.id]);

  // ── Public: save one answer ─────────────────────────────────────────────
  const saveAnswer = useCallback(async ({ questionId, body, endpoint = SUBMIT_ANSWER }: SaveAnswerParams) => {
    const a = attemptRef.current;
    if (!a) return;
    const clientEventId = newClientEventId();
    const row: PendingAnswer = {
      clientEventId,
      attemptId: a.id,
      exerciseId: a.exerciseId,
      questionId,
      endpoint,
      payload: body,
      createdAt: Date.now(),
    };
    // Enqueue first — durable. Then try the direct write so the UI feels
    // fast when online. On success, the direct write's rows still count as
    // "sent" via the queue's own flush (idempotent per clientEventId).
    await enqueue(row);
    await refreshQueueCount();
    // Login ran out: kept in the queue, sent after the student logs in again.
    if (authLostRef.current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setNetStatus("offline");
      return;
    }
    setNetStatus("syncing");
    try {
      const ok = await sendPending(row);
      if (ok) {
        // Delete just this one row from the queue since it's confirmed sent.
        // A separate flush pass would also delete it, but doing it inline
        // keeps queueCount accurate without waiting for the next poll.
        await queueFlush(a.id, async (r) => r.clientEventId === clientEventId ? true : false);
        await refreshQueueCount();
        setNetStatus("online");
      } else {
        setNetStatus("offline");
      }
    } catch {
      setNetStatus("offline");
    }
  }, [refreshQueueCount, sendPending]);

  // ── Public: track current question (debounced PATCH) ────────────────────
  const currentPatchTimer = useRef<number | null>(null);
  const setCurrentQuestion = useCallback((questionId: string) => {
    const a = attemptRef.current;
    if (!a || !questionId) return;
    // Optimistic local update so a subsequent refresh keeps the position.
    setAttempt((prev) => (prev ? { ...prev, currentQuestionId: questionId } : prev));
    if (currentPatchTimer.current) window.clearTimeout(currentPatchTimer.current);
    currentPatchTimer.current = window.setTimeout(() => {
      void jsonFetch(CURRENT, {
        method: "PATCH",
        body: JSON.stringify({ exerciseId: a.exerciseId, questionId }),
      }).catch((err) => {
        // Non-fatal — the socket's `student:question_changed` (fired by
        // useExamLiveEmitter) already updated ExamSession too.
        console.warn("[useAttemptSession] setCurrentQuestion PATCH failed:", err);
      });
    }, 400);
  }, []);

  // ── Public: submit ──────────────────────────────────────────────────────
  const submit = useCallback(async (submitOpts?: { autoSubmitReason?: string; submitType?: "USER" | "AUTO"; requireSynced?: boolean }): Promise<{ ok: boolean; alreadyFinal?: boolean; reason?: DeliveryFailure; status?: number }> => {
    const a = attemptRef.current;
    if (!a) return { ok: false, reason: "error" };
    // Flush queued answers FIRST so no local edit is dropped on the way out.
    // We tolerate failure — the /attempt/submit call still proceeds so the
    // student isn't left in limbo, but we bubble a warning to the caller —
    // except when the login ran out (that call would be refused too) or the
    // caller asked for every answer to be on the server first.
    await tryFlush();
    if (authLostRef.current) return { ok: false, reason: "auth" };
    if (submitOpts?.requireSynced && (await queueCount(a.id)) > 0) return { ok: false, reason: "pending" };
    try {
      const resp = await jsonFetch<{ attempt: AttemptShape; alreadyFinal?: boolean }>(SUBMIT_ATTEMPT, {
        method: "POST",
        body: JSON.stringify({
          exerciseId: a.exerciseId,
          terminationReason: submitOpts?.submitType === "AUTO" ? "timer" : "submit",
          deviceId: getDeviceId(),
          // What ended it on its own, for the Live Dashboard's Activity log.
          ...(submitOpts?.submitType === "AUTO" && submitOpts.autoSubmitReason
            ? { autoReason: submitOpts.autoSubmitReason }
            : {}),
        }),
      });
      setAttempt(resp.attempt);
      if (!resp.alreadyFinal) {
        // Successful terminal submit — drop the offline queue so it doesn't
        // linger in IndexedDB across future attempts on the same device.
        await dropAll(a.id);
        await refreshQueueCount();
      }
      return { ok: true, alreadyFinal: resp.alreadyFinal };
    } catch (err: any) {
      if (err?.status === 401) {
        setAuthLost(true);
        return { ok: false, reason: "auth" };
      }
      console.error("[useAttemptSession] submit failed:", err);
      // `status`: the server's answer, if one came (none = offline).
      return { ok: false, reason: "error", status: typeof err?.status === "number" ? err.status : undefined };
    }
  }, [tryFlush, refreshQueueCount, setAuthLost]);

  // ── Public: send the queue now (before a final hand-in) ────────────────
  const flushPending = useCallback(async (): Promise<{ ok: boolean; reason?: DeliveryFailure }> => {
    const a = attemptRef.current;
    if (!a) return { ok: true };
    await tryFlush();
    if (authLostRef.current) return { ok: false, reason: "auth" };
    if ((await queueCount(a.id)) > 0) return { ok: false, reason: "pending" };
    return { ok: true };
  }, [tryFlush]);

  // ── Login ran out / came back ───────────────────────────────────────────
  // While the test is open, a 401 elsewhere must not navigate to /login.
  const attemptActive = attempt?.status === "active";
  useEffect(() => {
    if (!enabled || !attemptActive) return;
    return holdAuthRedirect();
  }, [enabled, attemptActive]);

  useEffect(() => {
    // A new token (logged in again here, in another tab, or renewed): send
    // what was kept — but only under the account taking this test.
    const onToken = () => {
      if (!authLostRef.current) return;
      const owner = attemptRef.current?.studentId;
      const tokenOwner = tokenUserId(getToken());
      if (owner && tokenOwner && String(owner) !== tokenOwner) return;
      setAuthLost(false);
      if (attemptRef.current) void tryFlush();
      else void load();
    };
    const onStorage = (e: StorageEvent) => { if (e.key === SESSION_KEYS.token && e.newValue) onToken(); };
    const onAuthLost = () => { if (attemptRef.current) setAuthLost(true); };
    window.addEventListener(TOKEN_REFRESHED_EVENT, onToken);
    window.addEventListener("storage", onStorage);
    window.addEventListener(AUTH_LOST_EVENT, onAuthLost);
    return () => {
      window.removeEventListener(TOKEN_REFRESHED_EVENT, onToken);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(AUTH_LOST_EVENT, onAuthLost);
    };
  }, [tryFlush, load, setAuthLost]);

  // ── Public: request resume permission (permission-gate flow) ────────────
  const requestResume = useCallback(async (): Promise<{ ok: boolean }> => {
    if (!exerciseId) return { ok: false };
    try {
      const resp = await jsonFetch<{ attempt: AttemptShape; alreadyApproved?: boolean }>(REQUEST_RESUME, {
        method: "POST",
        body: JSON.stringify({ exerciseId }),
      });
      if (resp?.attempt) {
        setAttempt(resp.attempt);
        setRequiresApproval(
          resp.attempt.resumeState !== "active" && resp.attempt.resumeState !== "approved_for_resume"
        );
        // If server tells us it was already approved (rare race), reload
        // state so we hit the exam directly.
        if (resp.alreadyApproved) await load();
      }
      return { ok: true };
    } catch (err) {
      console.error("[useAttemptSession] requestResume failed:", err);
      return { ok: false };
    }
  }, [exerciseId, load]);

  // ── Socket listener — server pushes resume-state changes ────────────────
  // When the trainer approves/rejects, the server broadcasts to the student's
  // private room. The listener updates local state, and on approval the
  // ResumeGate component transitions into "click to enter" mode.
  useEffect(() => {
    if (!enabled || !exerciseId) return;
    let cleanup: (() => void) | null = null;
    (async () => {
      try {
        const mod = await import("@/apiServices/socketClient");
        const sock = mod.getSocket();
        if (!sock) return;
        const handler = (payload: { resumeState?: ResumeState; resumeApprovedAt?: string | null }) => {
          if (!payload) return;
          setAttempt((prev) => (prev ? {
            ...prev,
            resumeState: (payload.resumeState || prev.resumeState) as ResumeState,
            resumeApprovedAt: payload.resumeApprovedAt ?? prev.resumeApprovedAt,
          } : prev));
          // Reopening resumes without approval (2026-12-06): no broadcast
          // gates the student any more — when Start is offered, Start works.
          if (payload.resumeState) setRequiresApproval(false);
        };
        // The server ended the attempt (a security limit the page's own count
        // missed): at once, not at the next heartbeat. The pages watch
        // attempt.status and close the test.
        const onEnded = (payload: { attemptStatus?: AttemptStatus; terminationReason?: TerminationReason; reason?: string | null }) => {
          const ended = payload?.attemptStatus && payload.attemptStatus !== "active" ? payload.attemptStatus : "terminated";
          setAttempt((prev) => (prev && prev.status === "active"
            ? { ...prev, status: ended, terminationReason: payload?.terminationReason ?? "security", endReason: payload?.reason || undefined }
            : prev));
        };
        sock.emit("student:join_attempt_room", { exerciseId });
        sock.on("attempt:resume_state", handler);
        sock.on("attempt:ended", onEnded);
        cleanup = () => {
          try { sock.off("attempt:resume_state", handler); sock.off("attempt:ended", onEnded); } catch { /* */ }
        };
      } catch (e) {
        // Socket unavailable — the /state poll on the ResumeGate is the fallback.
      }
    })();
    return () => { if (cleanup) cleanup(); };
  }, [enabled, exerciseId]);

  const value: UseAttemptSessionResult = useMemo(() => ({
    loading, error, attempt, canResume, requiresApproval, savedAnswers, questionStatuses,
    resumeQuestionId, elapsedAtOpenSeconds, tabSwitchesAtOpen,
    timeLeftSeconds, hasTimer, netStatus: authLost ? "unauthorized" : netStatus, queueCount: queueSize,
    saveAnswer, setCurrentQuestion, submit, flushPending, refresh: load, requestResume,
    notStarted: notStarted ? { startsAt: notStarted.startsAt } : null,
  }), [
    loading, error, attempt, canResume, requiresApproval, savedAnswers, questionStatuses,
    resumeQuestionId, elapsedAtOpenSeconds, tabSwitchesAtOpen,
    timeLeftSeconds, hasTimer, netStatus, authLost, queueSize,
    saveAnswer, setCurrentQuestion, submit, flushPending, load, requestResume, notStarted,
  ]);

  return value;
}
