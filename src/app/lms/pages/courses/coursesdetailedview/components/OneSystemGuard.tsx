"use client";

// ─── One system per test ────────────────────────────────────────────────────
// A student can attend a test (We Do or You Do: assessment, practice,
// practical) on ONE system at a time. Logged in with the same account on a
// second system, the test does not open there: this guard shows a blocked
// screen in its place. Server side: utils/examDeviceLock.js.
//
// mode "claim" (a test page): claims the test for this system BEFORE the test
// mounts — so a refused system never starts the attempt or its clock — then
// re-claims every 15 s while open (off a worker's timer, which a background
// tab does not slow down, and at once when the tab is shown again). If
// another system took it over (this one went quiet for a minute), the test
// closes here and the blocked screen says so. Closing the page releases it.
// mode "check" (an instructions page): claims nothing; if the test is open on
// another system, the page (and its Start) is blocked.
//
// A test that is already over for the student (handed in on any system, or
// ended) never opens: both modes show "You have already submitted this test"
// with only a way back — the same rule as the assessment list's "Submitted"
// (server: attemptController.testDoneFor). The tab that had the test open
// carries on after a reload, so submitting one question and reloading
// mid-test is not mistaken for a finished test.
//
// The lock lapses a minute after the holding system last checked in, so a
// student whose system shut down continues on another one; the blocked screen
// counts down and retries by itself. Staff are never locked, and a failed
// request never blocks a student — only the server's explicit refusal does.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { MonitorSmartphone, RefreshCw, ArrowLeft, CheckCircle2, Lock } from "lucide-react";
import { API_BASE_URL } from "@/lib/http";
import { getToken } from "@/lib/session";
import { isStudentRole } from "@/lib/api/courses";
import { getDeviceId, getDeviceLabel } from "@/lib/deviceId";

// The same switch as YouDo/useAssessmentSecurity's ASSESSMENT_LOCK_DISABLED
// (read here so the guard does not load the security module on every page).
const ASSESSMENT_LOCK_DISABLED =
  process.env.NEXT_PUBLIC_DISABLE_ASSESSMENT_LOCK === "true" ||
  process.env.NEXT_PUBLIC_DISABLE_ASSESSMENT_LOCK === "1";

const BEAT_MS = 15_000;
const BLOCKED_RETRY_MS = 10_000;
const LOCKED_CODE = "open_on_another_system";
const DONE_CODES = new Set(["already_submitted", "test_ended"]);

/** Where the test lives, from its URL — lets the server read its rules. */
export type TestContext = {
  courseId?: string | null;
  category?: string | null;
  subcategory?: string | null;
  nodeId?: string | null;
  nodeType?: string | null;
};

type Done = { reason: "submitted" | "ended"; mock: boolean; message: string };

/** The test's own list on its course page (the node and tab it lives on). */
function courseListHref(context?: TestContext): string {
  const courseId = context?.courseId ? String(context.courseId) : "";
  if (!courseId) return "/lms/pages/courses";
  const qs = new URLSearchParams();
  if (context?.nodeId) qs.set("restoreNodeId", String(context.nodeId));
  qs.set("method", context?.category === "We_Do" ? "we-do" : "you-do");
  if (context?.subcategory) qs.set("activity", String(context.subcategory));
  qs.set("refresh", "true");
  return `/lms/pages/courses/coursesdetailedview/${courseId}?${qs.toString()}`;
}
type Blocked = { reason: "elsewhere" | "taken"; deviceLabel: string; retryAt: number };
type Phase =
  | { kind: "checking" }
  | { kind: "open" }
  | ({ kind: "blocked" } & Blocked)
  | ({ kind: "done" } & Done);

type Locked = { kind: "locked"; deviceLabel: string; retryAfterSeconds: number };
type Outcome = { kind: "ok" } | Locked | ({ kind: "done" } & Done);

const authHeaders = (): Record<string, string> => {
  const token = getToken();
  return { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
};

// This tab had the test open: sessionStorage survives a reload of the tab,
// not a new tab or another system.
const openKey = (id: string) => `lms_test_open_${id}`;
const hadOpen = (id: string): boolean => {
  try { return sessionStorage.getItem(openKey(id)) === "1"; } catch { return false; }
};
const markOpen = (id: string) => {
  try { sessionStorage.setItem(openKey(id), "1"); } catch { /* private mode */ }
};

const cleanContext = (c?: TestContext) =>
  Object.fromEntries(Object.entries(c || {}).filter(([, v]) => typeof v === "string" && v !== ""));

function doneOf(body: { code?: string; mock?: boolean; message?: string } | null): Outcome | null {
  if (!body?.code || !DONE_CODES.has(body.code)) return null;
  const reason = body.code === "test_ended" ? "ended" : "submitted";
  // A build with the assessment lock switched off (testing) reopens ended tests.
  if (reason === "ended" && ASSESSMENT_LOCK_DISABLED) return null;
  return {
    kind: "done",
    reason,
    mock: !!body.mock,
    message: String(body.message || (reason === "ended" ? "This test has ended for you." : "You have already submitted this test.")),
  };
}

// Anything but the server's explicit refusal lets the student in: a network
// blip or an older server must never lock them out. `first`: before the test
// opens — the server also says when it is already over.
async function claim(exerciseId: string, first: boolean, context?: TestContext): Promise<Outcome> {
  try {
    const res = await fetch(`${API_BASE_URL}/courses/attempt/device-claim`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        exerciseId, deviceId: getDeviceId(), deviceLabel: getDeviceLabel(),
        ...(first ? { first: true, continuing: hadOpen(exerciseId), ...cleanContext(context) } : {}),
      }),
    });
    if (res.status !== 409) return { kind: "ok" };
    const body = await res.json().catch(() => ({}));
    const done = doneOf(body);
    if (done) return done;
    if (body?.code !== LOCKED_CODE) return { kind: "ok" };
    return { kind: "locked", deviceLabel: String(body.deviceLabel || ""), retryAfterSeconds: Number(body.retryAfterSeconds) || 60 };
  } catch {
    return { kind: "ok" };
  }
}

async function check(exerciseId: string): Promise<Outcome> {
  try {
    const qs = new URLSearchParams({ exerciseIds: exerciseId, deviceId: getDeviceId(), withDone: "1" });
    const res = await fetch(`${API_BASE_URL}/courses/attempt/device-locks?${qs}`, { headers: authHeaders() });
    if (!res.ok) return { kind: "ok" };
    const body = await res.json().catch(() => ({}));
    const over = (Array.isArray(body?.done) ? body.done : [])
      .find((d: { exerciseId?: string }) => String(d?.exerciseId) === exerciseId);
    const done = doneOf(over || null);
    if (done) return done;
    const held = (Array.isArray(body?.openElsewhere) ? body.openElsewhere : [])
      .find((l: { exerciseId?: string }) => String(l?.exerciseId) === exerciseId);
    return held
      ? { kind: "locked", deviceLabel: String(held.deviceLabel || ""), retryAfterSeconds: Number(held.retryAfterSeconds) || 60 }
      : { kind: "ok" };
  } catch {
    return { kind: "ok" };
  }
}

function release(exerciseId: string) {
  try {
    // keepalive: still sent while the page unloads.
    void fetch(`${API_BASE_URL}/courses/attempt/device-release`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ exerciseId, deviceId: getDeviceId() }),
      keepalive: true,
    }).catch(() => {});
  } catch { /* best effort — the claim lapses in a minute anyway */ }
}

// Chrome slows a tab hidden for 5 minutes to one timer a minute — about when
// a claim lapses — so the check-in ticks from a worker, whose timers keep
// time; a plain interval where a worker cannot start.
function startTicker(ms: number, onTick: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(function(){postMessage(0)},${ms})`], { type: "text/javascript" }));
    const worker = new Worker(url);
    worker.onmessage = () => onTick();
    return () => { worker.terminate(); URL.revokeObjectURL(url); };
  } catch {
    const timer = window.setInterval(onTick, ms);
    return () => window.clearInterval(timer);
  }
}

export default function OneSystemGuard({
  exerciseId,
  mode = "claim",
  enabled = true,
  context,
  onBack,
  children,
}: {
  exerciseId?: string | null;
  mode?: "claim" | "check";
  enabled?: boolean;
  /** The test's course / category / subcategory / node, when the page knows them. */
  context?: TestContext;
  /** Where "Go back" leads; browser back (or the course) when not given. */
  onBack?: () => void;
  children: ReactNode;
}) {
  const id = String(exerciseId || "");
  const [phase, setPhase] = useState<Phase>({ kind: "checking" });
  const [now, setNow] = useState(() => Date.now());
  const phaseRef = useRef(phase);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  const contextRef = useRef(context);
  useEffect(() => { contextRef.current = context; }, [context]);

  // Before the test opens (first decision, and every retry from the blocked screen).
  const ask = useCallback(
    async (): Promise<Outcome> => (mode === "claim" ? claim(id, true, contextRef.current) : check(id)),
    [id, mode],
  );

  const block = useCallback((reason: Blocked["reason"], out: Locked) => {
    setPhase({ kind: "blocked", reason, deviceLabel: out.deviceLabel, retryAt: Date.now() + out.retryAfterSeconds * 1000 });
  }, []);

  const apply = useCallback((out: Outcome, reason: Blocked["reason"]) => {
    if (out.kind === "ok") setPhase({ kind: "open" });
    else if (out.kind === "done") setPhase({ kind: "done", reason: out.reason, mock: out.mock, message: out.message });
    else block(reason, out);
  }, [block]);

  // First decision, before the test mounts. Students only.
  useEffect(() => {
    if (!enabled || !id || !isStudentRole()) {
      setPhase({ kind: "open" });
      return;
    }
    let cancelled = false;
    setPhase({ kind: "checking" });
    void ask().then((out) => { if (!cancelled) apply(out, "elsewhere"); });
    return () => { cancelled = true; };
  }, [enabled, id, ask, apply]);

  // While the test is open here: keep the claim, and give it up on close.
  const holding = phase.kind === "open" && mode === "claim" && enabled && !!id && isStudentRole();
  useEffect(() => {
    if (!holding) return;
    markOpen(id);
    const beat = () => {
      void claim(id, false).then((out) => {
        if (out.kind === "locked" && phaseRef.current.kind === "open") block("taken", out);
      });
    };
    const stopTicker = startTicker(BEAT_MS, beat);
    const onVisible = () => { if (document.visibilityState === "visible") beat(); };
    const onPageHide = () => release(id);
    // Back from the browser's page cache: the close released it — claim again.
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) beat(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      stopTicker();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      release(id);
    };
  }, [holding, id, block]);

  // Blocked: count down, and try again by itself once the other system can
  // have gone quiet for a minute (then every 10 s).
  const blocked = phase.kind === "blocked";
  useEffect(() => {
    if (!blocked) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [blocked]);

  const retry = useCallback(async () => {
    const out = await ask();
    const current = phaseRef.current;
    if (current.kind !== "blocked") return;
    apply(out, current.reason);
  }, [ask, apply]);

  const retryAt = phase.kind === "blocked" ? phase.retryAt : 0;
  useEffect(() => {
    if (!blocked) return;
    const wait = Math.max(BLOCKED_RETRY_MS, retryAt - Date.now() + 500);
    const timer = window.setTimeout(() => { void retry(); }, wait);
    return () => window.clearTimeout(timer);
  }, [blocked, retryAt, retry]);

  if (phase.kind === "open") return <>{children}</>;
  if (phase.kind === "checking") {
    return (
      <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-white dark:bg-gray-950">
        <div className="h-8 w-8 rounded-full border-2 border-orange-500 border-t-transparent animate-spin" aria-label="Opening the test" />
      </div>
    );
  }

  if (phase.kind === "done") {
    return (
      <GuardScreen
        icon={phase.reason === "ended"
          ? <Lock className="h-7 w-7 text-orange-600" />
          : <CheckCircle2 className="h-7 w-7 text-green-600" />}
        tone={phase.reason === "ended" ? "orange" : "green"}
        title={phase.reason === "ended" ? "This test has ended" : phase.mock ? "Mock test already submitted" : "Already submitted"}
        body={phase.message}
        hint={phase.reason === "ended" ? "The answers you handed in are saved."
          : phase.mock ? "Your answers are saved."
          : "Your answers are saved. See your result on the assessment list."}
        onBack={onBack}
        backHref={courseListHref(context)}
      />
    );
  }

  const secondsLeft = Math.max(0, Math.ceil((phase.retryAt - now) / 1000));
  const where = phase.deviceLabel ? `another system (${phase.deviceLabel})` : "another system";
  return (
    <GuardScreen
      icon={<MonitorSmartphone className="h-7 w-7 text-orange-600" />}
      tone="orange"
      title={phase.reason === "taken" ? "This test was continued on another system" : "This test is open on another system"}
      body={
        phase.reason === "taken"
          ? `Your test is now open on ${where} with your account. A test can be open on only one system at a time, so it was closed here.`
          : `This test is already open on ${where} with your account. You can attend a test on only one system at a time.`
      }
      hint={
        secondsLeft > 0
          ? `Close it there to continue here. If that system shut down, you can continue here in about ${secondsLeft} s.`
          : "Close it there to continue here. Checking again…"
      }
      onRetry={() => { void retry(); }}
      onBack={onBack}
      backHref={courseListHref(context)}
    />
  );
}

function GuardScreen({ icon, tone, title, body, hint, onRetry, onBack, backHref }: {
  icon: ReactNode; tone: "orange" | "green"; title: string; body: string; hint: string;
  onRetry?: () => void; onBack?: () => void; backHref: string;
}) {
  const router = useRouter();
  // A You Do test opens in a tab of its own (assessment list → instructions →
  // test), in fullscreen. Going back a page landed on the instructions, still
  // in fullscreen, with the course tab left behind (18 Dec 2026). So: leave
  // fullscreen and close this tab, which shows the course tab again (it
  // reloads its list when shown). A tab the browser won't close (opened by
  // hand) goes to the test's list on its course page instead.
  const goBack = () => {
    if (onBack) return onBack();
    try { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); } catch { /* ignore */ }
    try { window.close(); } catch { /* not closable */ }
    window.setTimeout(() => { if (!window.closed) router.push(backHref); }, 150);
  };
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-gray-50 dark:bg-gray-950 p-6" role="alertdialog" aria-labelledby="one-system-title">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 text-center shadow-xl">
        <div className={`mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full ${tone === "green" ? "bg-green-50 dark:bg-green-500/10" : "bg-orange-50 dark:bg-orange-500/10"}`}>
          {icon}
        </div>
        <h2 id="one-system-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">{title}</h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{body}</p>
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">{hint}</p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={goBack}
            className={onRetry
              ? "inline-flex items-center gap-1.5 rounded-lg border border-gray-200 dark:border-gray-700 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
              : "inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"}
          >
            <ArrowLeft className="h-4 w-4" /> {onRetry ? "Go back" : "Back to course"}
          </button>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
            >
              <RefreshCw className="h-4 w-4" /> Try again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
