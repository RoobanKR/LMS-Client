"use client";

// ─── One system per test ────────────────────────────────────────────────────
// A student can attend a test (We Do or You Do: assessment, practice,
// practical) on ONE system at a time. Logged in with the same account on a
// second system, the test does not open there: this guard shows a blocked
// screen in its place. Server side: utils/examDeviceLock.js.
//
// mode "claim" (a test page): claims the test for this system BEFORE the test
// mounts — so a refused system never starts the attempt or its clock — then
// re-claims every 15 s while open. If another system took it over (this one
// went quiet for a minute), the test closes here and the blocked screen says
// so. Closing the page releases it at once.
// mode "check" (an instructions page): claims nothing; if the test is open on
// another system, the page (and its Start) is blocked.
//
// The lock lapses a minute after the holding system last checked in, so a
// student whose system shut down continues on another one; the blocked screen
// counts down and retries by itself. Staff are never locked, and a failed
// request never blocks a student — only the server's explicit refusal does.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { MonitorSmartphone, RefreshCw, ArrowLeft } from "lucide-react";
import { API_BASE_URL } from "@/lib/http";
import { getToken } from "@/lib/session";
import { isStudentRole } from "@/lib/api/courses";
import { getDeviceId, getDeviceLabel } from "@/lib/deviceId";

const BEAT_MS = 15_000;
const BLOCKED_RETRY_MS = 10_000;
const LOCKED_CODE = "open_on_another_system";

type Blocked = { reason: "elsewhere" | "taken"; deviceLabel: string; retryAt: number };
type Phase = { kind: "checking" } | { kind: "open" } | ({ kind: "blocked" } & Blocked);

type Outcome = { ok: true } | { ok: false; deviceLabel: string; retryAfterSeconds: number };

const authHeaders = (): Record<string, string> => {
  const token = getToken();
  return { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
};

// Anything but the server's explicit "open on another system" lets the
// student in: a network blip or an older server must never lock them out.
async function claim(exerciseId: string): Promise<Outcome> {
  try {
    const res = await fetch(`${API_BASE_URL}/courses/attempt/device-claim`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ exerciseId, deviceId: getDeviceId(), deviceLabel: getDeviceLabel() }),
    });
    if (res.status !== 409) return { ok: true };
    const body = await res.json().catch(() => ({}));
    if (body?.code !== LOCKED_CODE) return { ok: true };
    return { ok: false, deviceLabel: String(body.deviceLabel || ""), retryAfterSeconds: Number(body.retryAfterSeconds) || 60 };
  } catch {
    return { ok: true };
  }
}

async function check(exerciseId: string): Promise<Outcome> {
  try {
    const qs = new URLSearchParams({ exerciseIds: exerciseId, deviceId: getDeviceId() });
    const res = await fetch(`${API_BASE_URL}/courses/attempt/device-locks?${qs}`, { headers: authHeaders() });
    if (!res.ok) return { ok: true };
    const body = await res.json().catch(() => ({}));
    const held = (Array.isArray(body?.openElsewhere) ? body.openElsewhere : [])
      .find((l: { exerciseId?: string }) => String(l?.exerciseId) === exerciseId);
    return held
      ? { ok: false, deviceLabel: String(held.deviceLabel || ""), retryAfterSeconds: Number(held.retryAfterSeconds) || 60 }
      : { ok: true };
  } catch {
    return { ok: true };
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

export default function OneSystemGuard({
  exerciseId,
  mode = "claim",
  enabled = true,
  onBack,
  children,
}: {
  exerciseId?: string | null;
  mode?: "claim" | "check";
  enabled?: boolean;
  /** Where "Go back" leads; browser back when not given. */
  onBack?: () => void;
  children: ReactNode;
}) {
  const id = String(exerciseId || "");
  const [phase, setPhase] = useState<Phase>({ kind: "checking" });
  const [now, setNow] = useState(() => Date.now());
  const phaseRef = useRef(phase);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  const ask = useCallback(
    async (): Promise<Outcome> => (mode === "claim" ? claim(id) : check(id)),
    [id, mode],
  );

  const block = useCallback((reason: Blocked["reason"], out: Extract<Outcome, { ok: false }>) => {
    setPhase({ kind: "blocked", reason, deviceLabel: out.deviceLabel, retryAt: Date.now() + out.retryAfterSeconds * 1000 });
  }, []);

  // First decision, before the test mounts. Students only.
  useEffect(() => {
    if (!enabled || !id || !isStudentRole()) {
      setPhase({ kind: "open" });
      return;
    }
    let cancelled = false;
    setPhase({ kind: "checking" });
    void ask().then((out) => {
      if (cancelled) return;
      if (out.ok) setPhase({ kind: "open" });
      else block("elsewhere", out);
    });
    return () => { cancelled = true; };
  }, [enabled, id, ask, block]);

  // While the test is open here: keep the claim, and give it up on close.
  const holding = phase.kind === "open" && mode === "claim" && enabled && !!id && isStudentRole();
  useEffect(() => {
    if (!holding) return;
    const timer = window.setInterval(() => {
      void claim(id).then((out) => {
        if (!out.ok && phaseRef.current.kind === "open") block("taken", out);
      });
    }, BEAT_MS);
    const onPageHide = () => release(id);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", onPageHide);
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
    if (out.ok) setPhase({ kind: "open" });
    else if (phaseRef.current.kind === "blocked") {
      const reason = phaseRef.current.reason;
      block(reason, out);
    }
  }, [ask, block]);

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

  const secondsLeft = Math.max(0, Math.ceil((phase.retryAt - now) / 1000));
  const where = phase.deviceLabel ? `another system (${phase.deviceLabel})` : "another system";
  return (
    <BlockedScreen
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
    />
  );
}

function BlockedScreen({ title, body, hint, onRetry, onBack }: {
  title: string; body: string; hint: string; onRetry: () => void; onBack?: () => void;
}) {
  const router = useRouter();
  const goBack = () => {
    if (onBack) return onBack();
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/lms/pages/courses");
  };
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-gray-50 dark:bg-gray-950 p-6" role="alertdialog" aria-labelledby="one-system-title">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-8 text-center shadow-xl">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-orange-50 dark:bg-orange-500/10">
          <MonitorSmartphone className="h-7 w-7 text-orange-600" />
        </div>
        <h2 id="one-system-title" className="text-lg font-semibold text-gray-900 dark:text-gray-100">{title}</h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{body}</p>
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">{hint}</p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={goBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 dark:border-gray-700 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            <ArrowLeft className="h-4 w-4" /> Go back
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
          >
            <RefreshCw className="h-4 w-4" /> Try again
          </button>
        </div>
      </div>
    </div>
  );
}
