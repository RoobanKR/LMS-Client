import {
  ArrowLeftRight, BookOpenCheck, CheckCircle2, CirclePlay, ClipboardCheck, Code2, DoorOpen, FileText,
  LogIn, MonitorX, Maximize2, PlayCircle, RotateCcw, Send, ShieldAlert, Wifi, WifiOff, XCircle,
  type LucideIcon,
} from "lucide-react";
import type { ActivityEntry, ActivitySystems } from "../api/activityLogApi";
import type { StudentProgress } from "../types/liveDashboard.types";
import { TAB_SWITCH_META, violationMeta } from "./securityViolations";

// ─── The Activity log's words, icons and filters ────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the exercise document, as stored
type Loose = Record<string, any>;

export type ActivityTone = "red" | "amber" | "green" | "blue" | "gray";

export interface ActivityView {
  label: string;
  detail: string;
  tone: ActivityTone;
  icon: LucideIcon;
}

/** A question's number and title in the test, by id. */
export function questionIndex(exercise: Loose | null | undefined): Map<string, { n: number; title: string }> {
  const out = new Map<string, { n: number; title: string }>();
  const list: Loose[] = Array.isArray(exercise?.questions) ? exercise!.questions : [];
  list.forEach((q, i) => {
    const id = q?._id != null ? String(q._id) : "";
    if (id) out.set(id, { n: i + 1, title: String(q?.title || q?.questionTitle || q?.question || "").trim() });
  });
  return out;
}

const secs = (n: number | null) => {
  if (n == null) return "";
  if (n < 60) return `${n} s`;
  const m = Math.floor(n / 60);
  return `${m} min${n % 60 ? ` ${n % 60} s` : ""}`;
};

/** What one entry says. */
export function describeActivity(e: ActivityEntry, questions: Map<string, { n: number; title: string }>): ActivityView {
  const q = e.questionId ? questions.get(e.questionId) : undefined;
  const qName = q ? `question ${q.n}${q.title ? ` — ${q.title}` : ""}` : "a question";
  const of = e.count != null ? (e.limit != null ? ` (${e.count}/${e.limit})` : ` (${e.count})`) : "";
  switch (e.type) {
    case "start_clicked":
      return { label: e.detail === "Retest" ? "Clicked Retest" : "Clicked Start Assessment", detail: "", tone: "blue", icon: CirclePlay };
    case "instructions_ack":
      return { label: "Ticked “I've read the instructions”", detail: "", tone: "blue", icon: BookOpenCheck };
    case "start_confirmed":
      return { label: "Clicked Start on the instructions", detail: e.detail, tone: e.detail ? "amber" : "blue", icon: PlayCircle };
    case "attempt_started":
      return { label: "Test started", detail: "", tone: "green", icon: LogIn };
    case "attempt_resumed":
      return {
        label: "Test reopened",
        detail: e.seconds != null && e.seconds >= 60
          ? `Away ${secs(e.seconds)} (closed, offline or the system was off). Not handed in: carried on with the time left`
          : "Carried on with the time left",
        tone: "blue", icon: RotateCcw,
      };
    case "blocked_other_system":
      return { label: "Blocked: the test is open on another system", detail: e.detail, tone: "red", icon: MonitorX };
    case "question_opened":
      return { label: `Opened ${qName}`, detail: "", tone: "gray", icon: FileText };
    case "question_submitted": {
      const auto = /auto-submitted/i.test(e.detail);
      const title = q ? `question ${q.n}` : "a question";
      return { label: `${auto ? "Auto-submitted" : "Submitted"} ${title}`, detail: e.detail, tone: auto ? "amber" : "green", icon: Send };
    }
    case "run_code":
      return { label: e.detail || "Ran the code", detail: q ? `Question ${q.n}` : "", tone: "gray", icon: Code2 };
    case "test_finished":
      return e.detail
        ? { label: "Test submitted automatically", detail: e.detail, tone: "amber", icon: ClipboardCheck }
        : { label: "Finished the test", detail: "", tone: "green", icon: CheckCircle2 };
    case "handed_in":
      return { label: "Handed in by the server", detail: e.detail, tone: "amber", icon: ClipboardCheck };
    case "page_closed":
      return { label: "Closed or left the test page", detail: "", tone: "amber", icon: DoorOpen };
    case "tab_switch": {
      // The server says "Another app came on top of the test…" when the page
      // lost focus to another app rather than being hidden (18 Dec 2026).
      const atLimit = e.limit != null && e.count != null && e.count >= e.limit;
      // "The network was back, but…": out to fix it, and stayed out after.
      const stayedOut = /network was back/i.test(e.detail || "");
      const overApp = !stayedOut && /another app/i.test(e.detail || "");
      return {
        label: stayedOut ? `Did not come back when the network was on${of}`
          : overApp ? `Opened another app over the test${of}` : `Left the test tab${of}`,
        detail: [overApp || stayedOut ? e.detail : "", atLimit ? "Limit reached" : ""].filter(Boolean).join(" · "),
        tone: "red", icon: TAB_SWITCH_META.icon,
      };
    }
    case "tab_returned":
      return { label: "Came back to the test tab", detail: e.seconds != null ? `Away ${secs(e.seconds)}` : "", tone: "gray", icon: ArrowLeftRight };
    case "violation": {
      const meta = violationMeta(e.kind);
      return { label: `${meta.title}${of}`, detail: e.detail, tone: "red", icon: meta.icon };
    }
    case "fullscreen_entered":
      return { label: "Back in fullscreen", detail: "", tone: "gray", icon: Maximize2 };
    case "face_check_off":
      return { label: "Face check is not running", detail: e.detail, tone: "amber", icon: ShieldAlert };
    case "offline":
      return { label: "Network went off", detail: "Seen by the test page on this system. The timer is paused", tone: "red", icon: WifiOff };
    case "online":
      return { label: "Network back", detail: e.seconds != null ? `Offline for ${secs(e.seconds)}. The timer runs again` : "The network came back", tone: "green", icon: Wifi };
    case "left_offline":
      // Out of the test while it was offline, to fix the network, and back
      // again: the entry with `seconds` is the return (as was the only entry
      // made before 19 Dec 2026).
      if (e.seconds != null) {
        return {
          label: "Came back to the test",
          detail: `Away ${secs(e.seconds)}. The network was off when they left, so not counted as a tab switch`,
          tone: "gray", icon: ArrowLeftRight,
        };
      }
      return {
        label: /wi-?fi button/i.test(e.detail || "") ? "Clicked Wi-Fi settings" : "Left the test while offline",
        detail: "Left the test while the network was off. Not counted as a tab switch",
        tone: "amber", icon: WifiOff,
      };
    case "connection_lost":
      return { label: "Offline", detail: e.detail || "No signal from the test page", tone: "red", icon: WifiOff };
    case "connection_back":
      return {
        label: "Back online",
        detail: [e.seconds != null ? `Offline for ${secs(e.seconds)}` : "", e.detail].filter(Boolean).join(". "),
        tone: "green", icon: Wifi,
      };
    default:
      return { label: e.type.replace(/_/g, " "), detail: e.detail, tone: "gray", icon: e.category === "security" ? ShieldAlert : XCircle };
  }
}

/**
 * `list` (newest first) with a live entry put in at its own time: what a test
 * page noted while it was offline arrives after newer entries. `hasMore`:
 * older entries are not loaded yet, so one older than the last shown waits
 * for them.
 */
export function insertByTime(list: ActivityEntry[], e: ActivityEntry, hasMore = false): ActivityEntry[] {
  if (list.some((p) => p.id === e.id)) return list;
  const at = new Date(e.at).getTime();
  const i = list.findIndex((p) => new Date(p.at).getTime() <= at);
  if (i === -1) return hasMore ? list : [...list, e];
  return [...list.slice(0, i), e, ...list.slice(i)];
}

// ── Filters ─────────────────────────────────────────────────────────────────

export interface ActivityFilter {
  key: string;
  label: string;
  categories?: string[];
  kinds?: string[];
  types?: string[];
}

// Each security setting, the log entries it makes, and when it is on.
const SECURITY_FILTERS: { kind: string; label: string; on: (s: Loose) => boolean }[] = [
  { kind: "tabSwitch",      label: "Tab switch",      on: (s) => !!(s.preventTabSwitch ?? (s.tabSwitchAllowed === false)) },
  { kind: "fullscreenExit", label: "Fullscreen",      on: (s) => !!(s.requireFullscreen ?? s.fullScreenMode) },
  { kind: "copyPaste",      label: "Copy / paste",    on: (s) => !!(s.preventCopyPaste ?? s.disableClipboard) },
  { kind: "devTools",       label: "Developer tools", on: (s) => !!s.preventDevTools },
  { kind: "print",          label: "Print",           on: (s) => !!s.preventPrinting },
  { kind: "refresh",        label: "Refresh",         on: (s) => !!s.preventRefresh },
  { kind: "screenshot",     label: "Screenshot",      on: (s) => !!s.preventScreenshot },
  { kind: "backNavigation", label: "Back",            on: (s) => !!s.preventBackNavigation },
  { kind: "multipleFaces",  label: "Multiple people", on: (s) => !!s.multipleFaceDetection },
  { kind: "noFace",         label: "Face not seen",   on: (s) => !!(s.faceMonitoringDetection || s.enableFaceVerification) },
];

/**
 * The log's filter chips: the test's steps, offline / online, and one chip
 * per security setting this exercise has on (and any other kind a student
 * already has entries of, so nothing on the page is unreachable).
 */
export function activityFilters(exercise: Loose | null | undefined, students: StudentProgress[] = []): ActivityFilter[] {
  const sec: Loose = exercise?.securitySettings || {};
  const seen = new Set<string>();
  for (const s of students) {
    if ((s.tabSwitchCount || 0) > 0) seen.add("tabSwitch");
    for (const [k, n] of Object.entries(s.securityViolations || {})) if (Number(n) > 0) seen.add(k);
  }
  const out: ActivityFilter[] = [
    { key: "flow", label: "Test steps", categories: ["flow"] },
    { key: "offline", label: "Offline", types: ["offline", "connection_lost", "left_offline"] },
    { key: "online", label: "Online", types: ["online", "connection_back"] },
  ];
  for (const f of SECURITY_FILTERS) {
    if (f.on(sec) || seen.has(f.kind)) out.push({ key: `sec:${f.kind}`, label: f.label, kinds: [f.kind] });
  }
  return out;
}

/** Whether entry `e` is one the chips `active` (none: all) let through. */
export function passesFilters(e: ActivityEntry, active: ActivityFilter[]): boolean {
  if (!active.length) return true;
  return active.some((f) =>
    (f.categories?.includes(e.category) ?? false)
    || (!!e.kind && (f.kinds?.includes(e.kind) ?? false))
    || (f.types?.includes(e.type) ?? false));
}

// ── Systems: a student who opened the test on more than one ────────────────

/** One of a student's systems: its place (first seen first), browser and IP. */
export interface SystemName {
  n: number;
  label: string;
  /** The latest IP address it came from. */
  ip: string;
  /** Another of the student's systems has the same IP (one network): "#n" tells them apart. */
  shared: boolean;
}

/**
 * studentId → (systemId → its place, label and IP), in the order the systems
 * were first seen; only for a student who used two or more (one system needs
 * no tag).
 */
export function systemNames(systems: ActivitySystems | undefined): Map<string, Map<string, SystemName>> {
  const out = new Map<string, Map<string, SystemName>>();
  for (const [studentId, list] of Object.entries(systems || {})) {
    if (!Array.isArray(list) || list.length < 2) continue;
    const ips = list.map((s) => s.ip || "");
    out.set(studentId, new Map(list.map((s, i) => [s.id, {
      n: i + 1,
      label: s.label || "",
      ip: s.ip || "",
      shared: !!s.ip && ips.filter((ip) => ip === s.ip).length > 1,
    }])));
  }
  return out;
}

/** "49.37.10.5", or "49.37.10.5 #2" when another of the student's systems shares it. */
export function systemText(system: SystemName, ip?: string | null): string {
  const shown = ip || system.ip;
  if (!shown) return `System ${system.n}`;
  return system.shared ? `${shown} #${system.n}` : shown;
}

/** The systems, with a live entry's system added last when it is new (else the same object). */
export function withLiveSystem(systems: ActivitySystems, e: ActivityEntry): ActivitySystems {
  if (!e.systemId) return systems;
  const list = systems[e.studentId] || [];
  if (list.some((s) => s.id === e.systemId)) return systems;
  return { ...systems, [e.studentId]: [...list, { id: e.systemId, label: e.systemLabel || "", ip: e.ip || "", firstAt: e.at }] };
}

const SYSTEM_TAG_CLASSES = [
  "bg-sky-50 text-sky-700 ring-sky-200",
  "bg-amber-50 text-amber-800 ring-amber-200",
  "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200",
  "bg-teal-50 text-teal-700 ring-teal-200",
];
/** Each of a student's systems its own colour (first blue, second amber, third pink…). */
export const systemTagClass = (n: number) => SYSTEM_TAG_CLASSES[(Math.max(n, 1) - 1) % SYSTEM_TAG_CLASSES.length];

export const TONE_CLASSES: Record<ActivityTone, string> = {
  red: "bg-red-50 text-red-600 ring-red-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  green: "bg-emerald-50 text-emerald-600 ring-emerald-200",
  blue: "bg-indigo-50 text-indigo-600 ring-indigo-200",
  gray: "bg-gray-50 text-gray-500 ring-gray-200",
};
