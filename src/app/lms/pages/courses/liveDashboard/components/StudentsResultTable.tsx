"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronLeft, ChevronRight, ChevronUp, ChevronDown,
  ExternalLink, MoreVertical, ClipboardList, RefreshCw, Video, MessageSquare,
  Zap, CircleCheck, ArrowLeftRight, X, Lock, AlertTriangle, History, Monitor, WifiOff, ShieldCheck,
} from "lucide-react";

import type { MisuseEnd, StudentProgress } from "../types/liveDashboard.types";
import { getExerciseGradeBands, scaleForPercent, type GradeBand } from "../utils/computeStudentMarks";
import { deriveTestStatus } from "../utils/deriveTestStatus";
import { misuseCount, misuseTitle, misuseWays } from "../utils/misuseReason";
import { attendanceOf, liveTimer, formatClock, formatClockTime } from "../utils/attendance";
// Shared resolver so a bare Supabase filename / backend-relative path /
// absolute URL all render correctly. Also drives the initials fallback.
import { resolveAvatarUrl, initialsOfName } from "@/lib/avatarUrl";
import { searchesTrial } from "@/lib/trialParticipants";
import { TrialBadge } from "@/components/TrialBadge";
import { violationCounts, violationMeta, violationTotal } from "../utils/securityViolations";
import { fetchActivityLog, type ActivityEntry, type ActivitySystem } from "../api/activityLogApi";
import { describeActivity, questionIndex, systemNames, type SystemName } from "../utils/activityLog";
import SystemTag from "./SystemTag";
import { RiskPill } from "./TrustReportModal";
import { RISK_ORDER, trustRisk } from "../utils/trustRisk";
import { findExercise } from "../utils/assessmentHeader";

// ── Overview tab — the learner list ─────────────────────────────────────────
//
// Five columns only:
//
//   Student · Test Status · Marks · Percentage · Scale
//
// Row click routes into the trainer's existing per-student grader. The
// per-question matrix, the assessment analytics strip, the printable-report
// modal and the popover have all moved out of this tab — either into the
// Questions tab or into the review page — so the Overview stays focussed on
// "who scored what".

export interface StudentsResultTableProps {
  students: StudentProgress[];
  assessmentId: string;
  assessmentName: string;
  courseData: any | null;
  courseId: string;
  isLoading: boolean;
  /** Primary Action button — navigates straight to the trainer's grading
   *  console for this learner. There is no intermediate list in between. */
  onOpenReview?: (studentId: string) => void;
  /** Kebab entry #1 — always available for a student who has an attempt.
   *  Opens the compact one-learner report overlay; onOpenReview is the
   *  deeper grading console. Kept as separate props so the two can diverge
   *  without a rewiring. */
  onOpenDetailedView?: (studentId: string) => void;
  /** Kebab entry #2 — shown only when the row's Test Status is Completed.
   *  Fires a "please retest" ping the student sees as a notification. The
   *  parent decides whether to POST it or open a confirm sheet first. */
  onRequestRetest?: (studentId: string) => void;
  /** Kebab entry #3 — shown only when the student's attempt has a stored
   *  video recording (`videoRecordingUrl` on StudentProgress). Opens the
   *  proctor's recording viewer for that attempt. */
  onOpenVideo?: (student: StudentProgress) => void;
  /** Kebab entry #4 — opens the parent's MessageStudentModal (SessionDetail
   *  owns the modal + the POST to /api/assessment/messages, which the
   *  student receives as a notification). */
  onSendMessage?: (student: StudentProgress) => void;
  /** Kebab entry #5 — re-score THIS learner's stored code against the
   *  question's current test cases. Only offered when the row's Test Status
   *  is Completed: there is nothing final to re-score until the learner has
   *  submitted. The parent owns the Yes/No confirm and the rerun panel. */
  onRerunStudent?: (student: StudentProgress) => void;
  /** Kebab entry #6 — Manage Users' Unlock Assessment: the parent opens its
   *  Unlock dialog. Offered on every row, a Not Started one too (a learner
   *  who missed the test gets their own window), so a Not Started row shows
   *  the kebab with this item alone. */
  onUnlock?: (student: StudentProgress) => void;
  /** Kebab entry #7 and the warning sign's card — this learner's entries in
   *  the Activity log. */
  onOpenActivityLog?: (student: StudentProgress) => void;
  /** The Trust column and kebab entry: this learner's trust report. Absent
   *  (an assignment, which nothing watches): no column. */
  onOpenTrust?: (student: StudentProgress) => void;
  search?: string;
  statusFilter?: string;
  /** "all" | "high" | "medium" | "low" — see utils/trustRisk.ts. */
  riskFilter?: string;
  /** "all" | "present" | "absent" — see utils/attendance.ts. */
  attendanceFilter?: string;
  toolbar?: React.ReactNode;
  /** False for a non-graded assignment/assessment: the Marks, Percentage and
   *  Scale columns are left out. Defaults to true. */
  graded?: boolean;
  /** A learner's batch name(s). When given, a Batch column follows Student. */
  batchOf?: (studentId: string) => string[] | undefined;
  /** Checkbox selection, owned by the parent. With onSelectedIdsChange a
   *  checkbox column leads the table (the header one = this page) and,
   *  once any shown learner is ticked, User Management's floating bar
   *  shows: "N selected · Select all N", renderBulkActions' buttons, ✕.
   *  Learners a search or filter hides are not counted or acted on. */
  selectedIds?: ReadonlySet<string>;
  onSelectedIdsChange?: (next: Set<string>) => void;
  renderBulkActions?: (selected: StudentProgress[]) => React.ReactNode;
}


// Status → chip style. "Disconnected" is intentionally absent — the strict
// code-editor exit dialog now converts a genuine close into a Completed
// attempt, so `deriveTestStatus` no longer emits `disconnected`. If a stale
// `active + !isOnline` row still slips through, the pill falls back to
// "Not Started" via the default in `TestStatusPill`.
const COMPLETION_STYLES: Record<string, { label: string; bg: string; text: string; dot: string }> = {
  submitted: { label: "Completed", bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  started: { label: "Started", bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500" },
  "awaiting-approval": { label: "Needs Approval", bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
  terminated: { label: "Terminated", bg: "bg-red-50", text: "text-red-700", dot: "bg-red-500" },
  "not-started": { label: "Not Started", bg: "bg-slate-100", text: "text-slate-600", dot: "bg-slate-400" },
};

// ── Security tries (Prevent Tab Switching and the other security settings) ──
// A learner who left the test tab, or tried what another enabled setting
// blocks (copy / paste, developer tools, leaving fullscreen, a face check…),
// keeps their row highlighted red, with the counts beside the name, until the
// trainer clears it with the ✕ there; their next try highlights it again. A
// try just now also flashes the row for a few seconds (useLiveDashboard hears
// it over the socket). The flash keyframes come in two copies, picked by the
// count's parity, so a second try during the flash starts it again; they
// name only the middle colour, so the row fades back to its highlight.
const TAB_FLASH_MS = 12000;
const TAB_FLASH_CSS = `
@keyframes ld-tab-flash-a { 50% { background-color: #FECACA; } }
@keyframes ld-tab-flash-b { 50% { background-color: #FECACA; } }
tr.ld-tab-alert > td { background-color: #FEF2F2; }
tr.ld-tab-alert:hover > td { background-color: #FEE2E2; }
tr.ld-tab-alert > td:first-child { box-shadow: inset 3px 0 0 #EF4444; }
tr.ld-tab-flash-a > td { animation: ld-tab-flash-a 1s ease-in-out 6; }
tr.ld-tab-flash-b > td { animation: ld-tab-flash-b 1s ease-in-out 6; }
@media (prefers-reduced-motion: reduce) {
  tr.ld-tab-flash-a > td, tr.ld-tab-flash-b > td { animation: none; }
}
`;

// Which tries this trainer has cleared: learner id → the time of the latest
// try they cleared, per assessment, in this browser. Kept by time, not count,
// so an unlocked learner's fresh attempt (count from 1 again) still shows.
type TabSeen = Record<string, string>;
const tabSeenKey = (assessmentId: string) => `ld-tab-seen:${assessmentId}`;

function readTabSeen(assessmentId: string): TabSeen {
  if (typeof window === "undefined" || !assessmentId) return {};
  try {
    const v = JSON.parse(window.localStorage.getItem(tabSeenKey(assessmentId)) || "{}");
    return v && typeof v === "object" ? (v as TabSeen) : {};
  } catch {
    return {};
  }
}

function useTabSwitchSeen(assessmentId: string) {
  const [state, setState] = useState<{ id: string; seen: TabSeen }>(() => ({ id: assessmentId, seen: readTabSeen(assessmentId) }));
  // Another assessment in the same table: read its own list.
  const seen = state.id === assessmentId ? state.seen : readTabSeen(assessmentId);
  const markSeen = useCallback((studentId: string, at: string) => {
    const next = { ...readTabSeen(assessmentId), [studentId]: at };
    try { window.localStorage.setItem(tabSeenKey(assessmentId), JSON.stringify(next)); } catch { /* private mode */ }
    setState({ id: assessmentId, seen: next });
  }, [assessmentId]);
  return { seen, markSeen };
}

/** When the learner last left the test tab or tried what another security
 *  setting blocks (ms), or 0. */
function securityTime(s: StudentProgress): number {
  const tab = s.tabSwitchCount && s.lastTabSwitchAt ? Date.parse(s.lastTabSwitchAt) || 0 : 0;
  const other = s.lastViolationAt && violationTotal(s) > 0 ? Date.parse(s.lastViolationAt) || 0 : 0;
  return Math.max(tab, other);
}

/** A try since the trainer last cleared the learner's row. */
function securityAlertActive(s: StudentProgress, seen: TabSeen): boolean {
  const at = securityTime(s);
  if (!at) return false;
  const seenAt = seen[s.id] ? Date.parse(seen[s.id]) : NaN;
  return !Number.isFinite(seenAt) || at > seenAt;
}

/** The row's flash class while the latest try is recent, else "". */
function securityFlashClass(s: StudentProgress, nowMs: number): string {
  const at = securityTime(s);
  if (!at || nowMs - at > TAB_FLASH_MS) return "";
  return ((s.tabSwitchCount || 0) + violationTotal(s)) % 2 ? "ld-tab-flash-a" : "ld-tab-flash-b";
}

// The learner broke a security setting: a warning sign beside their name
// (the row stays red until cleared). Hovering it shows the security side
// only — the counts by setting and their latest security entries (tab
// switches, fullscreen and the other settings' tries, offline / online; no
// starts or submits, 18 Dec 2026) — with the way into their full Activity
// log, and Clear while it is still red. A student who opened the test on
// more than one system: "Used 2 systems" with their IP addresses, and each
// entry's IP.
const SECURITY_CATEGORIES = ["security", "connection"];
function SecurityBadge({
  student, active, flashing, onClear, onOpenLog, assessmentId, questions,
}: {
  student: StudentProgress;
  /** Not cleared yet: red, with Clear in the card. Else a quiet amber sign. */
  active: boolean;
  flashing: boolean;
  onClear: () => void;
  onOpenLog?: () => void;
  assessmentId: string;
  questions: Map<string, { n: number; title: string }>;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [recent, setRecent] = useState<{
    at: number;
    rows: ActivityEntry[];
    /** The systems they used, first seen first; numbered only when two or more. */
    used: ActivitySystem[];
    names: Map<string, SystemName>;
  } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const hideTimer = useRef<number | null>(null);

  const tabs = student.tabSwitchCount || 0;
  const kinds = violationCounts(student);
  const other = kinds.reduce((n, k) => n + k.count, 0);
  const limit = student.tabSwitchLimit && student.tabSwitchLimit > 0 ? student.tabSwitchLimit : null;
  const reached = tabs > 0 && limit != null && tabs >= limit;

  const cancelHide = () => { if (hideTimer.current != null) { window.clearTimeout(hideTimer.current); hideTimer.current = null; } };
  const hide = () => { cancelHide(); hideTimer.current = window.setTimeout(() => setOpen(false), 160); };
  const show = () => {
    cancelHide();
    const r = btnRef.current?.getBoundingClientRect();
    if (r) {
      const width = 320;
      setPos({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left - 12, window.innerWidth - width - 8)) });
    }
    setOpen(true);
    // The latest few security entries, read again after 15 s.
    if (!recent || Date.now() - recent.at > 15000) {
      fetchActivityLog({ assessmentId, studentId: student.id, categories: SECURITY_CATEGORIES, limit: 6 })
        .then((page) => setRecent({
          at: Date.now(),
          rows: page.events,
          used: page.systems?.[student.id] || [],
          names: systemNames(page.systems).get(student.id) || new Map(),
        }))
        .catch(() => setRecent({ at: Date.now(), rows: [], used: [], names: new Map() }));
    }
  };
  useEffect(() => () => cancelHide(), []);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [open]);

  if (tabs <= 0 && other <= 0) return null;

  const lines: { key: string; icon: React.ComponentType<{ size?: number; className?: string }>; text: string }[] = [];
  if (tabs > 0) {
    lines.push({
      key: "tab", icon: ArrowLeftRight,
      text: `Left the test tab ${tabs} ${tabs === 1 ? "time" : "times"}${limit != null ? ` (${limit} allowed)` : ""}`,
    });
  }
  for (const k of kinds) {
    const meta = violationMeta(k.type);
    lines.push({ key: k.type, icon: meta.icon, text: `${meta.short}: ${k.count} ${k.count === 1 ? "time" : "times"}` });
  }
  const label = `Security: ${lines.map((l) => l.text).join("; ")}`;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={(e) => { e.stopPropagation(); if (open) setOpen(false); else show(); }}
        aria-label={label}
        aria-expanded={open}
        className={`inline-flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full transition-colors ${active
          ? reached ? "bg-red-600 text-white" : "bg-red-100 text-red-600 ring-1 ring-inset ring-red-300"
          : "text-amber-500 hover:bg-amber-50"} ${flashing ? "animate-pulse" : ""}`}
      >
        <AlertTriangle size={12} strokeWidth={2.5} aria-hidden="true" />
      </button>
      {open && pos && typeof document !== "undefined" && createPortal(
        <div
          role="tooltip"
          onMouseEnter={cancelHide}
          onMouseLeave={hide}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[930] w-[320px] overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-xl"
          style={{ top: pos.top, left: pos.left }}
        >
          <div className={`flex items-center gap-2 px-3.5 py-2.5 ${active ? "bg-red-50" : "bg-amber-50"}`}>
            <AlertTriangle size={14} className={active ? "text-red-600" : "text-amber-600"} aria-hidden="true" />
            <span className="min-w-0 truncate text-[12.5px] font-bold text-gray-900">{student.studentName || "Student"}</span>
            {reached && <span className="ml-auto shrink-0 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white">Limit reached</span>}
          </div>
          <ul className="space-y-1.5 px-3.5 py-2.5">
            {lines.map((l) => {
              const Icon = l.icon;
              return (
                <li key={l.key} className="flex items-center gap-2 text-[12px] text-gray-700">
                  <Icon size={13} className="shrink-0 text-red-500" />
                  <span>{l.text}</span>
                </li>
              );
            })}
            {recent && recent.used.length > 1 && (
              <li className="flex items-start gap-2 text-[12px] text-gray-700">
                <Monitor size={13} className="mt-0.5 shrink-0 text-sky-600" />
                <span>
                  Used {recent.used.length} systems
                  <span className="mt-1 flex flex-wrap gap-1">
                    {recent.used.map((s, i) => (
                      <SystemTag
                        key={s.id}
                        system={recent.names.get(s.id) || { n: i + 1, label: s.label, ip: s.ip || "", shared: false }}
                      />
                    ))}
                  </span>
                </span>
              </li>
            )}
          </ul>
          <div className="border-t border-gray-100 px-3.5 py-2.5">
            <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">Latest security activity</p>
            {!recent ? (
              <p className="text-[11.5px] text-gray-400">Loading…</p>
            ) : recent.rows.length === 0 ? (
              <p className="text-[11.5px] text-gray-400">No security entries logged yet.</p>
            ) : (
              <ul className="space-y-1">
                {recent.rows.map((e) => {
                  const v = describeActivity(e, questions);
                  const sys = e.systemId ? recent.names.get(e.systemId) : undefined;
                  return (
                    <li key={e.id} className="flex items-center gap-2 text-[11.5px]">
                      <time className="w-[52px] shrink-0 tabular-nums text-gray-400">
                        {new Date(e.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                      </time>
                      <span
                        className={`min-w-0 truncate ${v.tone === "red" ? "text-red-600" : v.tone === "green" ? "text-emerald-600" : "text-gray-700"}`}
                        title={v.detail ? `${v.label} — ${v.detail}` : v.label}
                      >
                        {v.label}{v.detail && e.type === "tab_returned" ? ` · ${v.detail.toLowerCase()}` : ""}
                      </span>
                      {sys && <SystemTag system={sys} ip={e.ip} className="ml-auto" />}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-gray-100 bg-gray-50/70 px-3.5 py-2">
            {active && (
              <button
                type="button"
                onClick={() => { onClear(); setOpen(false); }}
                title="Clear the highlight. It comes back if they break a security setting again."
                className="rounded-md px-2.5 py-1 text-[11.5px] font-semibold text-gray-600 hover:bg-gray-100"
              >
                Clear highlight
              </button>
            )}
            {onOpenLog && (
              <button
                type="button"
                onClick={() => { setOpen(false); onOpenLog(); }}
                className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-violet-700"
              >
                <History size={12} aria-hidden="true" />
                Activity log
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

// A test under way whose page the server has no signal from (network down,
// the system switched off): its clock is paused (Server
// utils/liveDashboardSocket.js) and the row says Offline at once.
const isOfflineNow = (s: StudentProgress) => s.attemptStatus === "active" && s.isOnline === false;

function OfflineMark({ since }: { since?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-1.5 py-px text-[10px] font-semibold text-rose-700 ring-1 ring-rose-200"
      title={`Offline${since && since !== "—" ? ` since ${since}` : ""}: no signal from the test (the network is down, the system switched off or the test was closed). The timer is paused, and the test carries on with the time left when they are back. Not handed in.`}
    >
      <WifiOff size={10} strokeWidth={2.4} aria-hidden="true" />
      Offline
    </span>
  );
}

function TestStatusPill({ status, closedByWindow, misuse, offline, offlineSince }: {
  status: string; closedByWindow?: boolean; misuse?: MisuseEnd | null; offline?: boolean; offlineSince?: string;
}) {
  const s = COMPLETION_STYLES[status] || COMPLETION_STYLES["not-started"];
  const pill = (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${s.bg} ${s.text}`}
      title={status === "terminated" && misuse
        ? `Test ended automatically: ${[misuseTitle(misuse), misuseWays(misuse), misuseCount(misuse)].filter(Boolean).join(" · ")}`
        : closedByWindow ? "Not submitted — closed when the assessment window ended" : undefined}
    >
      {status === "submitted"
        ? <CircleCheck size={12} strokeWidth={2.4} aria-hidden="true" />
        : <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} aria-hidden="true" />}
      {s.label}
    </span>
  );
  if (!(offline && status === "started")) return pill;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {pill}
      <OfflineMark since={offlineSince} />
    </span>
  );
}

// Colour the scale badge by band position — lowest band → red, top band →
// emerald, mid bands → amber → sky (four-band default). Works for any
// custom band count the exercise's Grade Settings may configure.
function scaleTone(bandIndex: number, bandCount: number): {
  badgeBg: string; badgeText: string; barColor: string; dot: string;
} {
  if (bandCount <= 1) return { badgeBg: "bg-slate-50", badgeText: "text-slate-700", barColor: "bg-slate-400", dot: "bg-slate-400" };
  // Normalise into [0, 1]. 0 = worst, 1 = best.
  const t = bandIndex / (bandCount - 1);
  if (t < 0.25) return { badgeBg: "bg-red-50", badgeText: "text-red-700", barColor: "bg-red-500", dot: "bg-red-500" };
  if (t < 0.6) return { badgeBg: "bg-amber-50", badgeText: "text-amber-800", barColor: "bg-amber-500", dot: "bg-amber-500" };
  if (t < 0.85) return { badgeBg: "bg-sky-50", badgeText: "text-sky-700", barColor: "bg-sky-500", dot: "bg-sky-500" };
  return { badgeBg: "bg-emerald-50", badgeText: "text-emerald-700", barColor: "bg-emerald-500", dot: "bg-emerald-500" };
}

function ScaleBadge({
  label, bandIndex, bandCount,
}: { label: string; bandIndex: number; bandCount: number }) {
  const tone = scaleTone(bandIndex, bandCount);
  // Progress bar removed — the coloured pill + label (Poor / Average / Good
  // / Excellent) already tells the trainer where this learner sits on the
  // band, and the exact percentage lives in its own column just to the left.
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium ${tone.badgeBg} ${tone.badgeText}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}

const PAGE_SIZE_OPTIONS = [10, 20, 25] as const;
type PageSize = typeof PAGE_SIZE_OPTIONS[number];

// Compact vertical sort indicator — a stacked ↑↓ pair, both muted when the
// column isn't the active sort. Ascending lights the top chevron, descending
// lights the bottom one; the muted half stays visible so the affordance
// reads even when the column IS sorted (the user knows they can click again
// to flip / clear the sort).
function SortIndicator({ state }: { state: "none" | "asc" | "desc" }) {
  const upActive = state === "asc";
  const downActive = state === "desc";
  return (
    <span className="inline-flex flex-col leading-none" aria-hidden="true">
      <ChevronUp
        size={10}
        strokeWidth={3}
        className={`-mb-[3px] ${upActive ? "text-indigo-600" : "text-gray-300"}`}
      />
      <ChevronDown
        size={10}
        strokeWidth={3}
        className={downActive ? "text-indigo-600" : "text-gray-300"}
      />
    </span>
  );
}

// Sortable column header — a plain button so the click target covers the
// whole label plus its chevron, and the row's onClick is skipped via
// stopPropagation. The chevron sits on the header's TRAILING edge for
// right-aligned columns and follows the label for left-aligned ones so it
// never crashes into the numeric value one row below.
function SortableHeader<K extends string>({
  label, columnKey, align, active, dir, onToggle,
}: {
  label: string;
  columnKey: K;
  align: "left" | "right";
  active: K | null;
  dir: "asc" | "desc";
  onToggle: (k: K) => void;
}) {
  const isActive = active === columnKey;
  const state: "none" | "asc" | "desc" = isActive ? dir : "none";
  return (
    <button
      type="button"
      onClick={() => onToggle(columnKey)}
      aria-sort={isActive ? (dir === "asc" ? "ascending" : "descending") : "none"}
      title={
        isActive
          ? dir === "asc"
            ? `Sorted by ${label}, ascending — click to sort descending`
            : `Sorted by ${label}, descending — click to clear sort`
          : `Sort by ${label}`
      }
      className={`inline-flex w-full cursor-pointer items-center gap-1.5 text-[11px] font-medium transition-colors ${
        align === "right" ? "justify-end" : "justify-start"
      } ${isActive ? "text-gray-800" : "text-gray-500 hover:text-gray-700"}`}
    >
      <span>{label}</span>
      <SortIndicator state={state} />
    </button>
  );
}


function StudentAvatar({
  student,
}: {
  student: StudentProgress;
}) {
  // Route the raw User.profile string through the shared resolver — that is
  // what turns a bare Supabase filename ("abc.png") or backend-relative path
  // ("uploads/2026/a.png") into an addressable URL. Previously this
  // component used `student.profile` verbatim, so anything that wasn't
  // already an absolute https URL rendered as a broken image and fell back
  // to initials — which is exactly the "profile stored but not showing" bug.
  const src = resolveAvatarUrl(student.profile);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [src]);

  if (src && !imageFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={student.studentName || "Student"}
        // Supabase serves these public objects cross-origin; `no-referrer`
        // keeps the request working under the app's COEP header — same
        // treatment the review console's StudentAvatar uses.
        referrerPolicy="no-referrer"
        decoding="async"
        onError={() => setImageFailed(true)}
        className="h-8 w-8 shrink-0 rounded-full border border-gray-200 bg-gray-100 object-cover"
      />
    );
  }

  // Two-letter initials fallback ("Ananya Iyer" → "AI") — matches the review
  // console pattern. Falls back to one letter for single-name accounts and
  // "?" when the record has no name at all.
  return (
    <div
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[10.5px] font-semibold text-indigo-700"
      title={student.studentName}
    >
      {initialsOfName(student.studentName)}
    </div>
  );
}

// Timer column cell — the learner's test clock (utils/attendance.ts):
//   running  29:55 (ticks), started time below
//   paused   the test is closed, so the clock stands still: 29:55 · Paused
//   ended    Submitted / Time up · time used, start – end below
//   none     —   (not started)
function TimerCell({ student, nowMs }: { student: StudentProgress; nowMs: number }) {
  const t = liveTimer(student, nowMs);
  if (t.mode === "none") return <span className="text-[12.5px] text-gray-400">—</span>;
  const started = formatClockTime(student.startedAt, nowMs);
  if (t.mode === "ended") {
    const ended = formatClockTime(student.endedAt, nowMs);
    const label = student.closedByWindow
      ? "Window closed"
      : student.attemptStatus === "terminated"
        ? (student.terminationReason === "timer" ? "Time up" : "Ended")
        : student.misuseEnd ? "Ended" : "Submitted";
    const title = student.closedByWindow
      ? "Not submitted — closed when the assessment window ended"
      : t.elapsed != null ? `Time used ${formatClock(t.elapsed)}` : undefined;
    return (
      <div className="leading-tight" title={title}>
        <div className={`whitespace-nowrap text-[11.5px] font-semibold tabular-nums ${student.closedByWindow ? "text-gray-600" : student.misuseEnd ? "text-red-700" : "text-emerald-700"}`}>
          {label}{t.elapsed != null ? ` · ${formatClock(t.elapsed)}` : ""}
        </div>
        <div className="whitespace-nowrap text-[10.5px] text-gray-500">{started}{ended ? ` – ${ended}` : ""}</div>
      </div>
    );
  }
  const timedLeft = t.timed && t.remaining != null;
  const offline = isOfflineNow(student);
  const value = timedLeft ? formatClock(t.remaining as number) : t.elapsed != null ? formatClock(t.elapsed) : "—";
  const color = t.mode === "paused"
    ? "text-gray-500"
    : !timedLeft ? "text-violet-700"
    : (t.remaining as number) <= 60 ? "text-rose-600"
    : (t.remaining as number) <= 300 ? "text-amber-600"
    : "text-violet-700";
  return (
    <div
      className="leading-tight"
      title={t.mode === "paused"
        ? offline
          ? "No signal from the test (network down, the system switched off or the test closed) — the learner's clock is paused until they are back"
          : "The test is closed — the learner's clock is paused until they open it again"
        : timedLeft ? "Time left on the learner's clock" : "Time used (no time limit)"}
    >
      <div className={`flex items-center gap-1.5 text-[14px] font-bold tabular-nums ${color}`}>
        {t.mode === "running" && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-current" aria-hidden="true" />}
        <span>{value}</span>
        {t.mode === "paused" && (
          // Red while offline; the status column says Offline beside it.
          <span className={`rounded px-1 py-px text-[9.5px] font-semibold uppercase tracking-wide ${offline ? "bg-rose-50 text-rose-600" : "bg-gray-100 text-gray-500"}`}>
            Paused
          </span>
        )}
        {!timedLeft && <span className="text-[9.5px] font-medium text-gray-500">used</span>}
      </div>
      <div className="whitespace-nowrap text-[10.5px] text-gray-500">Started {started}</div>
    </div>
  );
}

// Sortable column keys. `action` isn't sortable — a per-row navigate button
// has no natural order.
type SortKey = "student" | "status" | "trust" | "marks" | "percent" | "scale";
type SortDir = "asc" | "desc";

// Order buckets used for the Test Status sort. Matches the reading order the
// trainer sees in the metric strip (Started → Not Started → Completed) so the
// three views (strip, filter dropdown, sorted table) stay coherent.
const STATUS_ORDER: Record<string, number> = {
  "started": 0,
  "awaiting-approval": 1,
  "terminated": 2,
  "not-started": 3,
  "submitted": 4,
};

export default function StudentsResultTable({
  students,
  assessmentId,
  courseData,
  isLoading,
  onOpenReview,
  onOpenDetailedView,
  onRequestRetest,
  onOpenVideo,
  onSendMessage,
  onRerunStudent,
  onUnlock,
  onOpenActivityLog,
  onOpenTrust,
  search = "",
  statusFilter = "all",
  attendanceFilter = "all",
  riskFilter = "all",
  toolbar,
  graded = true,
  batchOf,
  selectedIds,
  onSelectedIdsChange,
  renderBulkActions,
}: StudentsResultTableProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(10);
  // Timer column — one clock for the table, ticking each second while any
  // learner's test clock runs.
  const anyClockRunning = useMemo(() => students.some((s) => s.clockRunning && !s.endedAt), [students]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  // Security highlights this trainer has cleared (SecurityBadge's ✕).
  const { seen: tabSeen, markSeen: markTabSeen } = useTabSwitchSeen(assessmentId);
  // Question numbers and titles for the warning sign's latest activity.
  const questionsById = useMemo(() => questionIndex(findExercise(courseData, assessmentId)), [courseData, assessmentId]);
  useEffect(() => {
    setNowMs(Date.now());
    if (!anyClockRunning) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [anyClockRunning]);
  // Which row's kebab menu is currently open. One at a time so background
  // clicks or a fresh kebab open collapse the previous popover. The menu is
  // drawn in a portal, `fixed` at its button: below xl the table is its own
  // scroll box, and a menu inside it was clipped at the table's bottom edge.
  // It opens upward when it would run off the bottom of the window, and
  // follows its button on scroll / resize.
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const placeMenu = useCallback(() => {
    const btn = menuBtnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const h = menuRef.current?.offsetHeight ?? 0;
    const below = r.bottom + 4;
    const above = r.top - 4 - h;
    const top = below + h <= window.innerHeight - 8 || above < 8 ? below : above;
    setMenuPos({ top, right: Math.max(8, window.innerWidth - r.right) });
  }, []);
  // Measured once the (hidden) menu is in the page, before it paints.
  useLayoutEffect(() => {
    if (!openMenuId) { setMenuPos(null); return; }
    placeMenu();
  }, [openMenuId, placeMenu]);

  useEffect(() => {
    if (!openMenuId) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || menuBtnRef.current?.contains(t)) return;
      setOpenMenuId(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenMenuId(null); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", placeMenu, true);
    window.addEventListener("resize", placeMenu);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", placeMenu, true);
      window.removeEventListener("resize", placeMenu);
    };
  }, [openMenuId, placeMenu]);
  // The selection bar is portalled to <body>: only after mount.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const barBoundsRef = useRef<HTMLDivElement | null>(null);
  const headCheckRef = useRef<HTMLInputElement | null>(null);
  // Three-state sort cycle: none → asc → desc → none. The default (`null`)
  // preserves whatever order the parent handed in (which is already sorted
  // by the roster/attempt fetch), so the initial view isn't re-shuffled the
  // moment the table mounts. Clicking a different column snaps sortKey to
  // it in `asc`; clicking the SAME column walks the cycle.
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const toggleSort = useCallback((k: SortKey) => {
    setSortKey((prev) => {
      if (prev !== k) {
        setSortDir("asc");
        return k;
      }
      // Same column — walk asc → desc → cleared.
      let cleared = false;
      setSortDir((d) => {
        if (d === "asc") return "desc";
        cleared = true;
        return "asc";
      });
      return cleared ? null : prev;
    });
  }, []);

  // Per-exercise grade bands — configured by the trainer under Grade
  // Settings; falls back to the LMS default (Poor / Average / Good /
  // Excellent) when the exercise has none.
  const bands: GradeBand[] = useMemo(
    () => getExerciseGradeBands(courseData, assessmentId),
    [courseData, assessmentId],
  );
  const bandIndexOf = useCallback((label: string): number => {
    for (let i = 0; i < bands.length; i++) if (bands[i].label === label) return i;
    return -1;
  }, [bands]);

  const riskOf = useCallback(
    (s: StudentProgress) => trustRisk(s, findExercise(courseData, assessmentId)?.securitySettings),
    [courseData, assessmentId],
  );

  // Filter by search + Test Status — same shape SessionDetail hands in.
  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    // "trial" lists the trial participants (lib/trialParticipants).
    const trialSearch = searchesTrial(q);
    return students.filter((s) => {
      if (q) {
        const name = (s.studentName || "").toLowerCase();
        const email = (s.email || "").toLowerCase();
        const regNo = (s.studentDisplayId || "").toLowerCase();
        const trialHit = trialSearch && !!s.isTrial;
        if (!trialHit && !name.includes(q) && !email.includes(q) && !regNo.includes(q)) return false;
      }
      if (statusFilter && statusFilter !== "all") {
        if (deriveTestStatus(s) !== statusFilter) return false;
      }
      if (attendanceFilter && attendanceFilter !== "all") {
        if (attendanceOf(s) !== attendanceFilter) return false;
      }
      if (riskFilter && riskFilter !== "all") {
        if (riskOf(s)?.level !== riskFilter) return false;
      }
      return true;
    });
  }, [students, search, statusFilter, attendanceFilter, riskFilter, riskOf]);

  useEffect(() => { setPage(1); }, [search, statusFilter, attendanceFilter, riskFilter, students.length, pageSize, sortKey, sortDir]);

  // Sort AFTER filter and BEFORE pagination so the currently-visible page
  // always shows the top N of what the trainer asked for, not the first N
  // of the raw list. Null/undefined bubble to the bottom in both directions
  // — a learner with no score sorted "ascending" would otherwise appear
  // above a learner who scored 0/50, which reads wrong.
  //
  // `sortKey === null` is the third-click / initial state: return the parent
  // order untouched so clicking a sorted column a third time visibly resets
  // the table instead of leaving it in the last direction.
  const sortedStudents = useMemo(() => {
    if (sortKey === null) return filteredStudents;
    const arr = filteredStudents.slice();
    const dir = sortDir === "asc" ? 1 : -1;
    const cmpNumWithNulls = (a: number | null | undefined, b: number | null | undefined) => {
      const aNull = a == null;
      const bNull = b == null;
      if (aNull && bNull) return 0;
      if (aNull) return 1;   // nulls sink regardless of direction
      if (bNull) return -1;
      return ((a as number) - (b as number)) * dir;
    };
    const percentOf = (s: StudentProgress): number | null => {
      if (s.scoredMarks == null || !s.totalMarks) return null;
      return s.scoredMarks / s.totalMarks;
    };
    arr.sort((a, b) => {
      switch (sortKey) {
        case "student":
          return (a.studentName || "").localeCompare(b.studentName || "") * dir;
        case "status": {
          const aRank = STATUS_ORDER[deriveTestStatus(a)] ?? 99;
          const bRank = STATUS_ORDER[deriveTestStatus(b)] ?? 99;
          return (aRank - bRank) * dir;
        }
        case "trust": {
          const of = (s: StudentProgress) => { const r = riskOf(s); return r ? RISK_ORDER[r.level] : null; };
          return cmpNumWithNulls(of(a), of(b));
        }
        case "marks":
          return cmpNumWithNulls(a.scoredMarks ?? null, b.scoredMarks ?? null);
        case "percent":
          return cmpNumWithNulls(percentOf(a), percentOf(b));
        case "scale": {
          // Scale sorts by band index (Poor = 0, Excellent = last). Falls
          // back to the percent sort for two learners in the same band so
          // the order within a band is still meaningful.
          const pa = percentOf(a);
          const pb = percentOf(b);
          if (pa == null && pb == null) return 0;
          if (pa == null) return 1;
          if (pb == null) return -1;
          const ba = bandIndexOf(scaleForPercent(Math.round(pa * 100), bands));
          const bb = bandIndexOf(scaleForPercent(Math.round(pb * 100), bands));
          if (ba !== bb) return (ba - bb) * dir;
          return (pa - pb) * dir;
        }
        default:
          return 0;
      }
    });
    return arr;
  }, [filteredStudents, sortKey, sortDir, bands, bandIndexOf, riskOf]);

  // Learners whose security highlight is not cleared go first, the latest
  // try on top; everyone else follows in the order above. Clearing a row
  // (✕) puts it back in its place.
  const orderedStudents = useMemo(() => {
    const flagged = sortedStudents.filter((s) => securityAlertActive(s, tabSeen));
    if (!flagged.length) return sortedStudents;
    flagged.sort((a, b) => securityTime(b) - securityTime(a));
    const ids = new Set(flagged.map((s) => s.id));
    return [...flagged, ...sortedStudents.filter((s) => !ids.has(s.id))];
  }, [sortedStudents, tabSeen]);

  // A new try: back to page 1, where that learner now sits on top.
  const latestTabSwitch = orderedStudents.length && securityAlertActive(orderedStudents[0], tabSeen) ? securityTime(orderedStudents[0]) : 0;
  const latestTabSwitchRef = useRef(latestTabSwitch);
  useEffect(() => {
    if (latestTabSwitch > latestTabSwitchRef.current) setPage(1);
    latestTabSwitchRef.current = latestTabSwitch;
  }, [latestTabSwitch]);

  const totalFiltered = orderedStudents.length;
  const pageCount = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(page, pageCount);
  const startIdx = (safePage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalFiltered);
  const pagedStudents = orderedStudents.slice(startIdx, endIdx);

  // ── Selection ──────────────────────────────────────────────────────────
  // What the bar counts and acts on: the ticked learners the table shows
  // (search + filters), in table order.
  const selectable = !!onSelectedIdsChange;
  const selectedList = useMemo(
    () => (selectable && selectedIds?.size ? orderedStudents.filter((st) => selectedIds.has(st.id)) : []),
    [selectable, selectedIds, orderedStudents],
  );
  const pageAllSelected = selectable && pagedStudents.length > 0 && pagedStudents.every((st) => selectedIds?.has(st.id));
  const pageSomeSelected = selectable && !pageAllSelected && pagedStudents.some((st) => selectedIds?.has(st.id));
  useEffect(() => {
    if (headCheckRef.current) headCheckRef.current.indeterminate = pageSomeSelected;
  }, [pageSomeSelected]);
  const toggleOne = (id: string) => {
    const next = new Set(selectedIds ?? []);
    if (next.has(id)) next.delete(id); else next.add(id);
    onSelectedIdsChange?.(next);
  };
  const togglePage = () => {
    const next = new Set(selectedIds ?? []);
    for (const st of pagedStudents) {
      if (pageAllSelected) next.delete(st.id); else next.add(st.id);
    }
    onSelectedIdsChange?.(next);
  };
  const selectAllShown = () => {
    onSelectedIdsChange?.(new Set([...(selectedIds ?? []), ...orderedStudents.map((st) => st.id)]));
  };
  const openMenuStudent = openMenuId ? pagedStudents.find((st) => st.id === openMenuId) : undefined;
  const menuStatus = openMenuStudent ? deriveTestStatus(openMenuStudent) : null;
  // Handed in: by the learner, at time-up, or by a security rule.
  const menuFinished = menuStatus === "submitted" || menuStatus === "terminated";

  const handleRowClick = useCallback((student: StudentProgress) => {
    if (onOpenReview) onOpenReview(student.id);
  }, [onOpenReview]);

  if (isLoading && students.length === 0) {
    return <div className="p-8 text-center text-[13px] text-gray-400">Loading learners…</div>;
  }

  if (!students.length) {
    return <div className="p-8 text-center text-[13px] text-gray-400">No learners are enrolled in this assessment yet.</div>;
  }

  // Table header top-offset — matches the sticky toolbar height in
  // SessionDetail (h-10 input + py-2 wrapper + 1px bottom border). Keeping
  // this in one place so the two sticky layers stack cleanly.
  const THEAD_TOP = 57;

  return (
    <div className="flex flex-col gap-2">
      {/* No fixed-height wrapper — the row list flows into the LMS <main>
          scroll, and the <thead> below is sticky at THEAD_TOP so it stays
          visible while learners scroll under it. `overflow-visible` is
          explicit so a nested scroll container doesn't hijack sticky.
          `border-separate` + `border-spacing-0` lets us apply rounded corners
          + per-cell borders reliably — the default `border-collapse: collapse`
          drops <tr> backgrounds and border-radii on WebKit, which showed as
          the "white corner behind the gray header" glitch and as rows whose
          first-column bottom border went missing after a hover repaint. */}
      <style>{TAB_FLASH_CSS}</style>
      <div className="border border-indigo-100 rounded-lg bg-white overflow-visible">
        {toolbar}
        <div className="overflow-x-auto xl:overflow-visible">
        <table className="min-w-full text-[12.5px] border-separate border-spacing-0">
          <thead>
            {/* Sticky only from xl. Below that the table sits in its own
                sideways-scroll box, which also becomes the header's sticky
                container — and `top: THEAD_TOP` there pushed the header 57px
                down over the first learner row. */}
            <tr
              className="z-20 shadow-[0_1px_0_rgba(0,0,0,0.04)] xl:sticky"
              style={{ top: THEAD_TOP }}
            >
              {/* Header labels use title case (first-letter capital only) —
                  tracking-wider dropped along with `uppercase` so lower-case
                  letters don't sit in a stretched grid. `bg-gray-50` is on
                  every <th> because <tr> backgrounds don't paint under
                  border-collapse rules; first/last <th> pick up the top
                  rounded corners so the gray header meets the outer border
                  cleanly instead of leaving a white notch. Sortable columns
                  wrap their label in a SortableHeader button — a chevron on
                  the right shows the current sort direction, muted for
                  inactive columns so the eye can pick out the active one. */}
              {/* Column budget: # 44 · Reg No 120 · Student flex · Test
                  Status 130 · Marks 108 · Percentage 104 · Scale 128 · Action
                  144 — reg number moved in front of the student cell so the
                  trainer can scan a class roster left-to-right the same way
                  their spreadsheet is ordered. Total fixed budget ~778px;
                  the Student column absorbs the rest of the row's width so
                  the name + email still get all the breathing room they need
                  on a wide viewport. Scale trimmed 170 → 128 and its left
                  padding restored to px-3 — the empty right-side gutter on a
                  short label like "Poor" is gone. */}
              {selectable && (
                <th className="rounded-tl-lg border-b border-gray-200 pl-3 pr-1 py-2 w-9 bg-gray-50">
                  <input
                    ref={headCheckRef}
                    type="checkbox"
                    checked={pageAllSelected}
                    onChange={togglePage}
                    disabled={!pagedStudents.length}
                    aria-label="Select every learner on this page"
                    title="Select every learner on this page"
                    className="h-3.5 w-3.5 cursor-pointer align-middle accent-violet-600 disabled:opacity-40"
                  />
                </th>
              )}
              <th className={`${selectable ? "" : "rounded-tl-lg "}border-b border-gray-200 px-3 py-2 text-center text-[11px] font-medium text-gray-500 w-11 bg-gray-50`}>
                #
              </th>
              <th className="border-b border-gray-200 px-3 py-2 text-left text-[11px] font-medium text-gray-500 w-[120px] bg-gray-50">
                Reg No
              </th>
              <th className="border-b border-gray-200 px-3 py-2 text-left text-[11px] font-medium text-gray-500 min-w-[220px] bg-gray-50">
                <SortableHeader label="Student" columnKey="student" align="left" active={sortKey} dir={sortDir} onToggle={toggleSort} />
              </th>
              {/* Timer — time left on the learner's own test clock + when they started. */}
              <th className="border-b border-gray-200 px-3 py-2 text-left text-[11px] font-medium text-gray-500 w-[136px] bg-gray-50">
                Timer
              </th>
              {batchOf && (
                <th className="border-b border-gray-200 px-3 py-2 text-left text-[11px] font-medium text-gray-500 w-[130px] bg-gray-50">
                  Batch
                </th>
              )}
              <th className="border-b border-gray-200 px-3 py-2 text-left text-[11px] font-medium text-gray-500 w-[130px] bg-gray-50">
                <SortableHeader label="Test Status" columnKey="status" align="left" active={sortKey} dir={sortDir} onToggle={toggleSort} />
              </th>
              {onOpenTrust && (
                <th className="border-b border-gray-200 px-3 py-2 text-left text-[11px] font-medium text-gray-500 w-[108px] bg-gray-50">
                  <SortableHeader label="Risk" columnKey="trust" align="left" active={sortKey} dir={sortDir} onToggle={toggleSort} />
                </th>
              )}
              {/* A non-graded exercise has no marks to show. */}
              {graded && (<>
              <th className="border-b border-gray-200 px-3 py-2 text-right text-[11px] font-medium text-gray-500 w-[108px] bg-gray-50">
                <SortableHeader label="Marks" columnKey="marks" align="right" active={sortKey} dir={sortDir} onToggle={toggleSort} />
              </th>
              <th className="hidden border-b border-gray-200 px-3 py-2 text-right text-[11px] font-medium text-gray-500 w-[104px] bg-gray-50 md:table-cell">
                <SortableHeader label="Percentage" columnKey="percent" align="right" active={sortKey} dir={sortDir} onToggle={toggleSort} />
              </th>
              <th className="hidden border-b border-gray-200 px-3 py-2 text-left text-[11px] font-medium text-gray-500 w-[128px] bg-gray-50 md:table-cell">
                <SortableHeader label="Scale" columnKey="scale" align="left" active={sortKey} dir={sortDir} onToggle={toggleSort} />
              </th>
              </>)}
              <th className="rounded-tr-lg border-b border-gray-200 px-3 py-2 text-center text-[11px] font-medium text-gray-500 w-[144px] bg-gray-50">
                Action
              </th>
            </tr>
          </thead>
            <tbody>
              {pagedStudents.map((s, i) => {
                // Page-relative ordinal — restarts at 1 on every page so the
                // number the trainer reads matches "row N on this page",
                // which is what they cite when talking through the console.
                const rowNumber = i + 1;
                const status = deriveTestStatus(s);
                const finished = status === "submitted" || status === "terminated";
                const marksPending = s.scoredMarks == null;
                const scored = s.scoredMarks == null ? null : Math.round((s.scoredMarks) * 10) / 10;
                const outOf = s.totalMarks ?? 0;
                const marksDisplay = scored == null
                  ? "—"
                  : `${scored}${outOf > 0 ? ` / ${outOf}` : ""}`;
                const percent = scored != null && outOf > 0
                  ? Math.round((scored / outOf) * 100)
                  : null;
                const scaleLabel = percent != null ? scaleForPercent(percent, bands) : "";
                const bandIndex = scaleLabel ? bandIndexOf(scaleLabel) : -1;
                const tabAlert = securityAlertActive(s, tabSeen);
                const flash = tabAlert ? securityFlashClass(s, nowMs) : "";
                const risk = onOpenTrust ? riskOf(s) : null;
                const ticked = selectable && !!selectedIds?.has(s.id);
                return (
                  <tr
                    key={s.id}
                    // Row separator moved from <tr> onto every <td> via the
                    // `[&>td]:border-b` arbitrary variant — under
                    // `border-separate` a <tr> border simply isn't painted,
                    // which is what left every first-column bottom edge
                    // missing after the layout change. Hover tint stays on
                    // the row so all cells wash together on hover.
                    className={`group cursor-pointer h-[46px] hover:bg-indigo-50/40 [&>td]:border-b [&>td]:border-gray-100 ${ticked ? "bg-violet-50" : ""} ${tabAlert ? "ld-tab-alert" : ""} ${flash}`}
                    onClick={() => handleRowClick(s)}
                    title="Open the review submission for this learner in a new tab"
                  >
                    {selectable && (
                      <td className="w-9 pl-3 pr-1 py-1.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={ticked}
                          onChange={() => toggleOne(s.id)}
                          aria-label={`Select ${s.studentName}`}
                          className="h-3.5 w-3.5 cursor-pointer align-middle accent-violet-600"
                        />
                      </td>
                    )}
                    <td className="w-11 px-3 py-1.5 text-center text-[11.5px] font-medium text-gray-500 tabular-nums">
                      {rowNumber}
                    </td>
                    {/* Reg No — pulled out of the student sub-line into its
                        own column so a class roster reads left-to-right in
                        the same order as the trainer's spreadsheet. Falls
                        back to em-dash when the user has no roll number
                        recorded, matching every other "no data" cell here. */}
                    <td className="w-[120px] px-3 py-1.5 text-[12px] font-medium text-gray-700 tabular-nums">
                      {s.studentDisplayId ? (
                        <span className="block max-w-[110px] truncate" title={s.studentDisplayId}>
                          {s.studentDisplayId}
                        </span>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <StudentAvatar student={s} />
                        <div className="min-w-0">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <div className="max-w-[220px] truncate text-[12.5px] font-semibold leading-[16px] text-gray-900">
                              {s.studentName}
                            </div>
                            {s.isTrial && <TrialBadge />}
                            <SecurityBadge
                              student={s}
                              active={tabAlert}
                              flashing={!!flash}
                              onClear={() => { const at = securityTime(s); if (at) markTabSeen(s.id, new Date(at).toISOString()); }}
                              onOpenLog={onOpenActivityLog ? () => onOpenActivityLog(s) : undefined}
                              assessmentId={assessmentId}
                              questions={questionsById}
                            />
                          </div>
                          {/* Reg No lives in its own column now, so the
                              secondary line drops to email-only. Kept as an
                              em-dash when the learner also has no email so
                              the row height stays uniform. */}
                          <div className="max-w-[220px] truncate text-[10.5px] leading-[14px] text-gray-500">
                            {s.email || "—"}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="w-[136px] px-3 py-1.5">
                      <TimerCell student={s} nowMs={nowMs} />
                    </td>
                    {batchOf && (
                      <td className="w-[130px] px-3 py-1.5">
                        {batchOf(s.id)?.length ? (
                          <div className="flex flex-wrap gap-1">
                            {batchOf(s.id)!.map((name) => (
                              <span key={name} title={name}
                                className="max-w-[120px] truncate rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                                {name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[12.5px] text-gray-400">—</span>
                        )}
                      </td>
                    )}
                    <td className="w-[130px] px-3 py-1.5">
                      <TestStatusPill
                        status={status} closedByWindow={s.closedByWindow} misuse={s.misuseEnd}
                        offline={isOfflineNow(s)} offlineSince={s.lastActivity}
                      />
                    </td>
                    {onOpenTrust && (
                      <td className="w-[108px] px-3 py-1.5">
                        {risk ? (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onOpenTrust(s); }}
                            title={risk.reasons.length ? `${risk.reasons.map((r) => r.text).join("\n")}\nClick for the trust report` : "Open the trust report"}
                            aria-label={`Trust report of ${s.studentName}`}
                            className="rounded-full transition-shadow hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                          >
                            <RiskPill level={risk.level} />
                          </button>
                        ) : (
                          <span className="text-[12.5px] text-gray-400">—</span>
                        )}
                      </td>
                    )}
                    {graded && (<>
                    <td className="w-[108px] px-3 py-1.5 text-right">
                      {marksPending && !finished ? (
                        <span className="text-[12.5px] text-gray-400">—</span>
                      ) : marksPending ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700">
                          Pending
                        </span>
                      ) : (
                        <span className="text-[12.5px] font-semibold text-gray-800 tabular-nums">
                          {marksDisplay}
                        </span>
                      )}
                    </td>
                    <td className="hidden w-[104px] px-3 py-1.5 text-right md:table-cell">
                      {percent == null ? (
                        <span className="text-[12.5px] text-gray-400">—</span>
                      ) : (
                        <span className="text-[12.5px] font-semibold text-gray-800 tabular-nums">{percent}%</span>
                      )}
                    </td>
                    <td className="hidden w-[128px] px-3 py-1.5 md:table-cell">
                      {percent == null || !scaleLabel ? (
                        <span className="text-[12.5px] text-gray-400">—</span>
                      ) : (
                        <ScaleBadge
                          label={scaleLabel}
                          bandIndex={bandIndex}
                          bandCount={bands.length}
                        />
                      )}
                    </td>
                    </>)}
                    <td className="w-[144px] px-3 py-1.5" onClick={(e) => e.stopPropagation()}>
                      {/* Action = Review button (primary, opens in new tab)
                          + kebab menu with per-row shortcuts. A Not Started
                          row has no attempt to open: it gets the kebab with
                          Unlock alone, or an em-dash without Unlock. Every
                          other status gets the pair. Kebabs line up right. */}
                      {status === "not-started" && !onUnlock ? (
                        <div className="text-center text-[11.5px] text-gray-400">—</div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          {onOpenReview && status !== "not-started" && (
                            <button
                              type="button"
                              onClick={() => onOpenReview(s.id)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11.5px] font-semibold text-indigo-700 hover:bg-indigo-100 hover:border-indigo-300 transition-colors"
                              title="Open this learner's grading console"
                            >
                              {finished ? "Review" : "View"}
                              <ExternalLink size={11} strokeWidth={2.5} />
                            </button>
                          )}
                          {/* Kebab — its menu is drawn below the table, in a
                              portal (see the menu after the table). */}
                          <button
                            type="button"
                            aria-label="More actions"
                            aria-haspopup="menu"
                            aria-expanded={openMenuId === s.id}
                            onClick={(e) => {
                              menuBtnRef.current = e.currentTarget;
                              setOpenMenuId((id) => id === s.id ? null : s.id);
                            }}
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-700 transition-colors ${openMenuId === s.id ? "bg-gray-50 text-gray-700" : ""}`}
                            title="More actions"
                          >
                            <MoreVertical size={13} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {pagedStudents.length === 0 && (
                <tr>
                  <td colSpan={(graded ? 9 : 6) + (onOpenTrust ? 1 : 0) + (batchOf ? 1 : 0) + (selectable ? 1 : 0)} className="px-4 py-8 text-center text-[12.5px] text-gray-400">
                    No learners match this search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-lg border-t border-indigo-100 bg-white px-3 py-2 text-[11px] text-gray-500">
        <div>
          {totalFiltered === 0
            ? "0 learners"
            : `${totalFiltered} ${totalFiltered === 1 ? "learner" : "learners"}`}
        </div>
        {totalFiltered > pageSize && <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              className="h-7 w-7 rounded-md border border-gray-200 text-gray-600 disabled:opacity-40 hover:bg-gray-50 flex items-center justify-center"
              aria-label="Previous page"
            >
              <ChevronLeft size={12} />
            </button>
            {Array.from({ length: pageCount }, (_, i) => i + 1)
              .filter((n) => Math.abs(n - safePage) <= 2 || n === 1 || n === pageCount)
              .reduce((acc: (number | "gap")[], n, idx, arr) => {
                if (idx > 0 && n - (arr[idx - 1] as number) > 1) acc.push("gap");
                acc.push(n);
                return acc;
              }, [])
              .map((n, i) => n === "gap" ? (
                <span key={`g${i}`} className="px-1 text-gray-400">…</span>
              ) : (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n as number)}
                  className={`h-7 min-w-[28px] px-1 rounded-md border text-[11.5px] tabular-nums ${
                    n === safePage
                      ? "bg-gray-900 text-white border-gray-900"
                      : "text-gray-600 border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  {n}
                </button>
              ))}
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              disabled={safePage >= pageCount}
              className="h-7 w-7 rounded-md border border-gray-200 text-gray-600 disabled:opacity-40 hover:bg-gray-50 flex items-center justify-center"
              aria-label="Next page"
            >
              <ChevronRight size={12} />
            </button>
          </div>
          <label className="flex items-center gap-1 text-[11px] text-gray-500 ml-1">
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value) as PageSize)}
              className="h-7 rounded-md border border-gray-200 bg-white px-1.5 text-[11.5px] text-gray-700 outline-none focus:border-indigo-400"
              aria-label="Rows per page"
            >
              {PAGE_SIZE_OPTIONS.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
            <span>/ page</span>
          </label>
        </div>}
      </div>
      </div>

      {/* The open row's ⋮ menu — fixed at its button, in a portal, so the
          table's own scroll box (below xl) cannot clip it. */}
      {openMenuStudent && menuStatus && typeof document !== "undefined" && createPortal(
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-[920] w-52 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
          style={menuPos ? { top: menuPos.top, right: menuPos.right } : { top: 0, right: 0, visibility: "hidden" }}
        >
          {onOpenDetailedView && menuStatus !== "not-started" && (
            <button
              type="button"
              role="menuitem"
              onClick={() => { onOpenDetailedView(openMenuStudent.id); setOpenMenuId(null); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
            >
              <ClipboardList size={13} className="text-gray-400" />
              Detailed View
            </button>
          )}
          {/* Retest — only for a finished attempt. Live attempts don't need it. */}
          {onRequestRetest && menuFinished && (
            <button
              type="button"
              role="menuitem"
              onClick={() => { onRequestRetest(openMenuStudent.id); setOpenMenuId(null); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
            >
              <RefreshCw size={13} className="text-gray-400" />
              Request for Retest
            </button>
          )}
          {/* Rerun — re-score this learner against the question's CURRENT test
              cases. Same Completed-only gate as Retest: a live attempt's code
              is still moving. The parent asks Yes/No before anything runs. */}
          {onRerunStudent && menuFinished && (
            <button
              type="button"
              role="menuitem"
              onClick={() => { onRerunStudent(openMenuStudent); setOpenMenuId(null); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
            >
              <Zap size={13} className="text-gray-400" />
              Rerun
            </button>
          )}
          {/* Video Assessment — only when the recording made it to storage
              AND the attempt is finished. */}
          {onOpenVideo && menuFinished && !!openMenuStudent.videoRecordingUrl && (
            <button
              type="button"
              role="menuitem"
              onClick={() => { onOpenVideo(openMenuStudent); setOpenMenuId(null); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
            >
              <Video size={13} className="text-gray-400" />
              Video Assessment
            </button>
          )}
          {onOpenTrust && !!riskOf(openMenuStudent) && (
            <button
              type="button"
              role="menuitem"
              onClick={() => { onOpenTrust(openMenuStudent); setOpenMenuId(null); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
            >
              <ShieldCheck size={13} className="text-gray-400" />
              Trust report
            </button>
          )}
          {/* Activity log — everything this learner did in the test. */}
          {onOpenActivityLog && (
            <button
              type="button"
              role="menuitem"
              onClick={() => { onOpenActivityLog(openMenuStudent); setOpenMenuId(null); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
            >
              <History size={13} className="text-gray-400" />
              Activity log
            </button>
          )}
          {onSendMessage && menuStatus !== "not-started" && (
            <button
              type="button"
              role="menuitem"
              onClick={() => { onSendMessage(openMenuStudent); setOpenMenuId(null); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
            >
              <MessageSquare size={13} className="text-gray-400" />
              Send Message
            </button>
          )}
          {/* Unlock — red, last, as on Manage Users: it resets the attempt. */}
          {onUnlock && (
            <>
              {menuStatus !== "not-started" && <div className="my-1 h-px bg-gray-100" />}
              <button
                type="button"
                role="menuitem"
                onClick={() => { onUnlock(openMenuStudent); setOpenMenuId(null); }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] font-medium text-red-700 hover:bg-red-50"
              >
                <Lock size={13} />
                Unlock Assessment
              </button>
            </>
          )}
        </div>,
        document.body,
      )}

      {/* Selection bar — User Management's: "N selected · Select all N",
          the row ⋮ actions for every selected learner (the parent's
          renderBulkActions), ✕ to clear. Draggable, so it can be pulled off
          the pagination. In a portal so `fixed` is the window's. */}
      {selectable && mounted && createPortal(
        <AnimatePresence>
          {selectedList.length > 0 && (
            <motion.div
              ref={barBoundsRef}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
              className="pointer-events-none fixed inset-0 z-[900] flex items-end justify-center p-3 sm:p-6"
            >
              <motion.div
                drag
                dragConstraints={barBoundsRef}
                dragMomentum={false}
                dragElastic={0.05}
                initial={{ scale: 0.96 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0.96 }}
                transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                className="pointer-events-auto flex max-w-full flex-wrap sm:flex-nowrap cursor-move touch-none select-none items-center justify-center gap-x-3 gap-y-1 rounded-2xl sm:rounded-full bg-ink-900 py-2 pl-4 pr-2 text-white shadow-xl active:cursor-grabbing"
              >
                <span className="text-xs font-semibold whitespace-nowrap tabular-nums">
                  {selectedList.length === totalFiltered && totalFiltered > 1
                    ? `All ${selectedList.length} selected`
                    : `${selectedList.length} selected`}
                </span>
                {totalFiltered > selectedList.length && (
                  <button
                    type="button"
                    onClick={selectAllShown}
                    className="text-xs font-semibold whitespace-nowrap tabular-nums text-white/80 underline-offset-2 hover:text-white hover:underline"
                  >
                    Select all {totalFiltered}
                  </button>
                )}
                <span className="hidden sm:block h-4 w-px bg-white/20" />
                <span className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-1.5">
                  {renderBulkActions?.(selectedList)}
                </span>
                <button
                  type="button"
                  aria-label="Clear selection"
                  onClick={() => onSelectedIdsChange?.(new Set())}
                  className="inline-flex size-7 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <X size={14} />
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}
