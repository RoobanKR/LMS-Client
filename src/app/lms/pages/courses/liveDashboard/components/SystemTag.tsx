"use client";

import React from "react";
import { Monitor } from "lucide-react";
import { systemTagClass, systemText, type SystemName } from "../utils/activityLog";

// Which of the student's systems an Activity log entry came from: its IP
// address ("#2" added when two of their systems share one network's IP),
// one colour per system. Shown only for a student who opened the test on
// more than one system.
export default function SystemTag({
  system, ip, className = "",
}: { system: SystemName; ip?: string | null; className?: string }) {
  const shown = ip || system.ip;
  const title = [
    shown ? `IP ${shown}` : "No IP address",
    system.label,
    system.shared ? "Same IP as another of their systems (one network)" : "",
  ].filter(Boolean).join(" · ");
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-px font-mono text-[10.5px] font-semibold ring-1 ring-inset ${systemTagClass(system.n)} ${className}`}
    >
      <Monitor size={11} strokeWidth={2.2} aria-hidden="true" />
      {systemText(system, ip)}
    </span>
  );
}
