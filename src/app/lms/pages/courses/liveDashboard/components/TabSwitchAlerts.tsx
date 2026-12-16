"use client";

import { useEffect } from "react";
import { ArrowLeftRight, X } from "lucide-react";
import type { TabSwitchAlert } from "../types/liveDashboard.types";

// ── Tab-switch alerts (Security › Prevent Tab Switching) ────────────────────
// Top-right of the live dashboard: one card per learner who just left the
// test tab, newest on top (useLiveDashboard keeps the list). Each card closes
// itself after a short while; the learner's row keeps the count.
const ALERT_MS = 12000;

function AlertCard({ alert, onDismiss }: { alert: TabSwitchAlert; onDismiss: (studentId: string) => void }) {
  useEffect(() => {
    const id = window.setTimeout(() => onDismiss(alert.studentId), ALERT_MS);
    return () => window.clearTimeout(id);
  }, [alert.studentId, alert.at, onDismiss]);

  const reached = alert.limit != null && alert.limit > 0 && alert.count >= alert.limit;
  const times = `${alert.count} ${alert.count === 1 ? "time" : "times"}`;
  return (
    <div
      role="alert"
      className="pointer-events-auto flex w-[340px] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl border border-red-200 bg-white p-3 shadow-[0_10px_30px_-8px_rgba(220,38,38,0.35)]"
    >
      <span className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
        <span className="absolute inset-0 animate-ping rounded-lg bg-red-200 opacity-60 motion-reduce:hidden" aria-hidden="true" />
        <ArrowLeftRight size={16} strokeWidth={2.4} className="relative" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] font-bold text-red-700">
            {reached ? "Tab switch limit reached" : "Tab switched"}
          </span>
          <span className="text-[10.5px] font-medium text-gray-400">just now</span>
        </div>
        <p className="mt-0.5 text-[12.5px] leading-[17px] text-gray-700">
          <span className="font-semibold text-gray-900">{alert.studentName}</span> left the test tab
          {" "}{times}
          {alert.limit != null && alert.limit > 0 ? ` (${alert.limit} allowed)` : ""}.
        </p>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(alert.studentId)}
        className="-mr-1 -mt-1 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
        aria-label="Close alert"
      >
        <X size={14} />
      </button>
    </div>
  );
}

export default function TabSwitchAlerts({
  alerts, onDismiss,
}: {
  alerts: TabSwitchAlert[];
  onDismiss: (studentId: string) => void;
}) {
  if (!alerts.length) return null;
  return (
    <div
      aria-live="assertive"
      className="pointer-events-none fixed right-4 top-20 z-[60] flex flex-col gap-2"
    >
      {alerts.map((a) => (
        <AlertCard key={a.studentId} alert={a} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
