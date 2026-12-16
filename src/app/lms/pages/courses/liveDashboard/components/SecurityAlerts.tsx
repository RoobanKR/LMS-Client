"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import type { SecurityAlert } from "../types/liveDashboard.types";
import { TAB_SWITCH_META, violationMeta } from "../utils/securityViolations";

// ── Security alerts ────────────────────────────────────────────────────────
// Top-right of the live dashboard: one card per learner and kind for what
// they just did against an enabled security setting (left the test tab,
// tried to copy or paste, left fullscreen, a face check failed…), newest on
// top (useLiveDashboard keeps the list). Each card closes itself after a
// short while; the learner's row keeps the counts.
const ALERT_MS = 12000;

function AlertCard({ alert, onDismiss }: { alert: SecurityAlert; onDismiss: (key: string) => void }) {
  useEffect(() => {
    const id = window.setTimeout(() => onDismiss(alert.key), ALERT_MS);
    return () => window.clearTimeout(id);
  }, [alert.key, alert.at, onDismiss]);

  const tab = alert.kind === "tabSwitch";
  const meta = tab ? TAB_SWITCH_META : violationMeta(alert.kind);
  const Icon = meta.icon;
  const title = !alert.limitReached
    ? meta.title
    : tab ? "Tab switch limit reached" : `${meta.title} · limit reached`;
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
          <span className="font-semibold text-gray-900">{alert.studentName}</span> {meta.did}
          {" "}{times}
          {alert.limit != null && alert.limit > 0 ? ` (${alert.limit} allowed)` : ""}.
        </p>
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
  alerts, onDismiss,
}: {
  alerts: SecurityAlert[];
  onDismiss: (key: string) => void;
}) {
  if (!alerts.length) return null;
  return (
    <div
      aria-live="assertive"
      className="pointer-events-none fixed right-4 top-20 z-[60] flex flex-col gap-2"
    >
      {alerts.map((a) => (
        <AlertCard key={a.key} alert={a} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
