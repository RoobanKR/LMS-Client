import type { SecurityViolationType, StudentProgress } from "../types/liveDashboard.types";
import { misuseTitle } from "./misuseReason";
import { violationMeta } from "./securityViolations";

// ─── Trust report: how much a trainer should look into an attempt ───────────
// Everything the security settings noticed in one attempt, weighed together
// into Low / Medium / High. It only points the trainer at who to look at: it
// never changes a mark or a status, and the reasons are always shown with it.
// Worked out here from the row, so it follows the live counts.

export type RiskLevel = "low" | "medium" | "high" | "unwatched";

export interface RiskReason {
  key: string;
  text: string;
  /** Points it adds. */
  points: number;
}

export interface TrustRisk {
  level: RiskLevel;
  reasons: RiskReason[];
  /** What the test did not watch, so "Low" is not read as "checked". */
  notWatched: string[];
}

// Points per time, and the most one kind can add. Refresh and Back are often
// just habit; a second person on camera hardly ever is.
const WEIGHT: Record<SecurityViolationType, [each: number, most: number]> = {
  multipleFaces: [20, 60],
  devTools: [15, 30],
  screenshot: [10, 20],
  noFace: [6, 30],
  fullscreenExit: [6, 24],
  copyPaste: [5, 20],
  print: [5, 10],
  refresh: [2, 6],
  backNavigation: [2, 6],
};
const MEDIUM_FROM = 20;
const HIGH_FROM = 50;

const times = (n: number) => `${n} ${n === 1 ? "time" : "times"}`;
const spell = (s: number) => (s < 60 ? `${s} seconds` : `${Math.round(s / 60)} min`);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the exercise document, as stored
type Loose = Record<string, any>;

const WATCHES: { label: string; on: (s: Loose) => boolean }[] = [
  { label: "Tab switching", on: (s) => !!(s.preventTabSwitch ?? (s.tabSwitchAllowed === false)) },
  { label: "Copy and paste", on: (s) => !!(s.preventCopyPaste ?? s.disableClipboard) },
  { label: "Leaving fullscreen", on: (s) => !!(s.requireFullscreen ?? s.fullScreenMode) },
  { label: "Developer tools", on: (s) => !!s.preventDevTools },
  { label: "More than one person on camera", on: (s) => !!(s.enableFaceVerification && s.multipleFaceDetection) },
  { label: "Face not seen", on: (s) => !!(s.enableFaceVerification && s.faceMonitoringDetection) },
];

/** Null: the student has no attempt to report on. */
export function trustRisk(student: StudentProgress, securitySettings: Loose | null | undefined): TrustRisk | null {
  // Only a proctored attempt has a status; an assignment has none.
  if (!student.attemptStatus || student.awaitingRetake) return null;
  const reasons: RiskReason[] = [];
  const add = (key: string, text: string, points: number) => { if (points > 0) reasons.push({ key, text, points }); };

  if (student.misuseEnd) add("ended", `The test was ended by a security rule: ${misuseTitle(student.misuseEnd)}`, 60);
  const tabs = student.tabSwitchCount || 0;
  if (tabs > 0) {
    const limit = student.tabSwitchLimit || 0;
    add("tabs", `Left the test tab ${times(tabs)}${limit > 0 ? ` (${limit} allowed)` : ""}`, Math.min(40, tabs * 8));
  }
  const away = student.trust?.awaySeconds || 0;
  if (away >= 60) add("away", `Out of the test for ${spell(away)} in all`, away >= 300 ? 25 : 10);
  for (const [type, n] of Object.entries(student.securityViolations || {})) {
    const count = Math.max(0, Math.floor(Number(n) || 0));
    const [each, most] = WEIGHT[type as SecurityViolationType] || [5, 10];
    if (count) add(type, `${violationMeta(type).title}: ${times(count)}`, Math.min(most, count * each));
  }
  const t = student.trust;
  if (t?.faceCheckOff) add("faceOff", `The face check did not run: ${t.faceCheckOff.charAt(0).toLowerCase()}${t.faceCheckOff.slice(1)}`, MEDIUM_FROM);
  if ((t?.systems || 0) > 1) add("systems", `Used ${t!.systems} systems for one test`, 10);
  if (t?.blockedSystems) add("blocked", `Tried to open the test on another system: ${times(t.blockedSystems)}`, 10);
  reasons.sort((a, b) => b.points - a.points);

  const sec = securitySettings || {};
  const notWatched = WATCHES.filter((w) => !w.on(sec)).map((w) => w.label);
  const total = reasons.reduce((n, r) => n + r.points, 0);
  const level: RiskLevel =
    total >= HIGH_FROM ? "high"
    : total >= MEDIUM_FROM ? "medium"
    : !reasons.length && notWatched.length === WATCHES.length ? "unwatched"
    : "low";
  return { level, reasons, notWatched };
}

export const RISK_META: Record<RiskLevel, { label: string; pill: string; dot: string; says: string }> = {
  low:       { label: "Low",       pill: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500", says: "Nothing that needs a closer look." },
  medium:    { label: "Medium",    pill: "bg-amber-50 text-amber-800 ring-amber-200",       dot: "bg-amber-500",   says: "Worth a look before you give the marks." },
  high:      { label: "High",      pill: "bg-red-50 text-red-700 ring-red-200",             dot: "bg-red-500",     says: "Look at this attempt before you give the marks." },
  unwatched: { label: "Not watched", pill: "bg-slate-100 text-slate-600 ring-slate-200",    dot: "bg-slate-400",   says: "No security setting was on in this test, so there is nothing to go by." },
};
/** For sorting: the ones to look at first on top. */
export const RISK_ORDER: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2, unwatched: 3 };
