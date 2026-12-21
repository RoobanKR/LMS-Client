"use client";

import { useEffect, useState } from "react";
import { MonitorX, Wifi, WifiOff, X } from "lucide-react";
import type { SecurityAlert, SecurityViolationType } from "../types/liveDashboard.types";
import { TAB_SWITCH_META, violationMeta } from "../utils/securityViolations";

// ── Security alerts ────────────────────────────────────────────────────────
// Top-right of the live dashboard: one card per learner and kind for what
// they just did against an enabled security setting (left the test tab,
// tried to copy or paste, left fullscreen, a face check failed…), newest on
// top (useLiveDashboard keeps the list). Each card closes itself after a
// short while; the learner's row keeps the counts.
//
// Network too (18 Dec 2026): a learner's test page Offline (no signal: the
// network is down, the system switched off or the test closed) stays up,
// counting, until they are back; Back online then takes its place and closes
// itself. A test opened on a second system and blocked shows as well.
const ALERT_MS = 12000;

const NETWORK_KINDS = new Set<SecurityAlert["kind"]>(["offline", "online", "otherSystem"]);

const clockOf = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const awayOf = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min${s % 60 ? ` ${s % 60} s` : ""}` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

function NetworkCard({ alert, onDismiss, onOpenLog }: {
  alert: SecurityAlert; onDismiss: (key: string) => void; onOpenLog?: (studentId: string) => void;
}) {
  const offline = alert.kind === "offline";
  const [now, setNow] = useState(() => Date.now());
  // Offline stays until they are back (or it is closed); the rest close themselves.
  useEffect(() => {
    if (offline) {
      const id = window.setInterval(() => setNow(Date.now()), 1000);
      return () => window.clearInterval(id);
    }
    const id = window.setTimeout(() => onDismiss(alert.key), ALERT_MS);
    return () => window.clearTimeout(id);
  }, [offline, alert.key, alert.at, onDismiss]);

  const since = alert.happenedAt ?? alert.at;
  const green = alert.kind === "online";
  const Icon = offline ? WifiOff : green ? Wifi : MonitorX;
  const title = offline ? "Offline" : green ? "Back online" : "Tried another system";
  const text = offline
    ? <>no signal from the test since {clockOf(since)}: the network is down, the system switched off or the test was closed. Timer paused, not handed in.</>
    : green
      ? <>is back{alert.seconds != null && alert.seconds > 0 ? ` after ${awayOf(alert.seconds)} offline` : ""}. The timer runs again.</>
      : <>tried to open the test on another system{alert.ip ? ` (${alert.ip})` : ""}. It was blocked.</>;
  return (
    <div
      role="alert"
      className={`pointer-events-auto flex w-[340px] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl border bg-white p-3 ${green
        ? "border-emerald-200 shadow-[0_10px_30px_-8px_rgba(5,150,105,0.35)]"
        : "border-red-200 shadow-[0_10px_30px_-8px_rgba(220,38,38,0.35)]"}`}
    >
      <span className={`relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${green ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"}`}>
        {!green && <span className="absolute inset-0 animate-ping rounded-lg bg-red-200 opacity-60 motion-reduce:hidden" aria-hidden="true" />}
        <Icon size={16} strokeWidth={2.4} className="relative" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={`text-[12.5px] font-bold ${green ? "text-emerald-700" : "text-red-700"}`}>{title}</span>
          <span className="text-[10.5px] font-medium tabular-nums text-gray-400">
            {offline ? awayOf((now - since) / 1000) : "just now"}
          </span>
        </div>
        <p className="mt-0.5 text-[12.5px] leading-[17px] text-gray-700">
          <span className="font-semibold text-gray-900">{alert.studentName}</span> {text}
        </p>
        {onOpenLog && (
          <button
            type="button"
            onClick={() => onOpenLog(alert.studentId)}
            className="mt-1 text-[11.5px] font-semibold text-violet-700 hover:underline underline-offset-2"
          >
            View log
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(alert.key)}
        className="-mr-1 -mt-1 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
        aria-label="Close alert"
      >
        <X size={14} />
      </button>
    </div>
  );
}

function AlertCard({ alert, onDismiss, onOpenLog }: {
  alert: SecurityAlert; onDismiss: (key: string) => void; onOpenLog?: (studentId: string) => void;
}) {
  useEffect(() => {
    const id = window.setTimeout(() => onDismiss(alert.key), ALERT_MS);
    return () => window.clearTimeout(id);
  }, [alert.key, alert.at, onDismiss]);

  const tab = alert.kind === "tabSwitch";
  // Another app came on top of the test (the Start menu, Notepad…): counted
  // as a tab switch, said as what it was.
  const overApp = tab && alert.how === "window";
  const leftFullscreen = tab && alert.how === "fullscreen";
  const stayedOut = tab && !!alert.afterOffline;
  const meta = leftFullscreen ? violationMeta("fullscreenExit")
    : tab ? TAB_SWITCH_META : violationMeta(alert.kind as SecurityViolationType);
  const Icon = meta.icon;
  const title = !alert.limitReached
    ? (stayedOut ? "Stayed out of the test" : overApp ? "Another app opened" : meta.title)
    : tab ? "Tab switch limit reached" : `${meta.title} · limit reached`;
  // Told as what it was, with the allowance it used.
  const said = stayedOut ? "did not come back to the test when the network was on again"
    : leftFullscreen ? "left fullscreen"
      : overApp ? "opened another app over the test (the Start menu, Notepad…)" : null;
  const times = `${alert.count} ${alert.count === 1 ? "time" : "times"}`;
  return (
    <div
      role="alert"
      className="pointer-events-auto flex w-[340px] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl border border-red-200 bg-white p-3 shadow-[0_10px_30px_-8px_rgba(220,38,38,0.35)]"
    >
      <span className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
        <span className="absolute inset-0 animate-ping rounded-lg bg-red-200 opacity-60 motion-reduce:hidden" aria-hidden="true" />
        <Icon size={16} strokeWidth={2.4} className="relative" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] font-bold text-red-700">{title}</span>
          <span className="text-[10.5px] font-medium text-gray-400">just now</span>
        </div>
        <p className="mt-0.5 text-[12.5px] leading-[17px] text-gray-700">
          <span className="font-semibold text-gray-900">{alert.studentName}</span>
          {said ? (
            <>
              {" "}{said}. Tab switch {alert.count}
              {alert.limit != null && alert.limit > 0 ? ` of ${alert.limit}` : ""}.
            </>
          ) : (
            <>
              {" "}{meta.did} {times}
              {alert.limit != null && alert.limit > 0 ? ` (${alert.limit} allowed)` : ""}.
            </>
          )}
        </p>
        {onOpenLog && (
          <button
            type="button"
            onClick={() => onOpenLog(alert.studentId)}
            className="mt-1 text-[11.5px] font-semibold text-violet-700 hover:underline underline-offset-2"
          >
            View log
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(alert.key)}
        className="-mr-1 -mt-1 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
        aria-label="Close alert"
      >
        <X size={14} />
      </button>
    </div>
  );
}

export default function SecurityAlerts({
  alerts, onDismiss, onOpenLog,
}: {
  alerts: SecurityAlert[];
  onDismiss: (key: string) => void;
  /** "View log" on a card: that learner's Activity log. */
  onOpenLog?: (studentId: string) => void;
}) {
  if (!alerts.length) return null;
  return (
    <div
      aria-live="assertive"
      className="pointer-events-none fixed right-4 top-20 z-[60] flex flex-col gap-2"
    >
      {alerts.map((a) => NETWORK_KINDS.has(a.kind)
        ? <NetworkCard key={a.key} alert={a} onDismiss={onDismiss} onOpenLog={onOpenLog} />
        : <AlertCard key={a.key} alert={a} onDismiss={onDismiss} onOpenLog={onOpenLog} />)}
    </div>
  );
}
