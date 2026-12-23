import {
  ArrowLeft, ArrowLeftRight, Camera, ClipboardX, Code2, Minimize2, Printer,
  RotateCw, ShieldAlert, UserX, Users, type LucideIcon,
} from "lucide-react";
import type { SecurityViolationType, StudentProgress } from "../types/liveDashboard.types";

// ── Security tries on the live dashboard ───────────────────────────────────
// What each kind is called on the alert card (SecurityAlerts) and in the
// row's badge (StudentsResultTable). A tab switch is one kind; the rest are
// the other security settings, counted on the attempt by the server.

export interface SecurityKindMeta {
  /** The alert card's title. */
  title: string;
  /** What the learner did, after their name. */
  did: string;
  /** In the row badge's tooltip. */
  short: string;
  icon: LucideIcon;
}

export const TAB_SWITCH_META: SecurityKindMeta = {
  title: "Tab switched", did: "left the test tab", short: "Tab switches", icon: ArrowLeftRight,
};

const VIOLATION_META: Record<SecurityViolationType, SecurityKindMeta> = {
  copyPaste:      { title: "Copy / paste tried",        did: "tried to copy or paste",              short: "Copy / paste",     icon: ClipboardX },
  devTools:       { title: "Developer tools tried",     did: "tried to open developer tools",       short: "Developer tools",  icon: Code2 },
  print:          { title: "Printing tried",            did: "tried to print the test",             short: "Print",            icon: Printer },
  refresh:        { title: "Refresh tried",             did: "tried to refresh the test page",      short: "Refresh",          icon: RotateCw },
  screenshot:     { title: "Screenshot tried",          did: "pressed Print Screen",                short: "Screenshot",       icon: Camera },
  backNavigation: { title: "Back tried",                did: "tried to go Back in the browser",     short: "Back",             icon: ArrowLeft },
  fullscreenExit: { title: "Left fullscreen",           did: "left fullscreen",                     short: "Left fullscreen",  icon: Minimize2 },
  multipleFaces:  { title: "Multiple people on camera", did: "had more than one person on camera",  short: "Multiple people",  icon: Users },
  noFace:         { title: "Face not seen",             did: "was not seen on camera",              short: "Face not seen",    icon: UserX },
};

// A kind this dashboard doesn't know (a newer test page).
const OTHER_META: SecurityKindMeta = {
  title: "Security rule broken", did: "broke a security rule", short: "Other", icon: ShieldAlert,
};

export function violationMeta(type: string | null | undefined): SecurityKindMeta {
  return (type && (VIOLATION_META as Record<string, SecurityKindMeta | undefined>)[type]) || OTHER_META;
}

/** The learner's tries of the other security settings, by kind, most first. */
export function violationCounts(s: StudentProgress): { type: string; count: number }[] {
  return Object.entries(s.securityViolations || {})
    .map(([type, n]) => ({ type, count: Math.max(0, Math.floor(Number(n) || 0)) }))
    .filter((k) => k.count > 0)
    .sort((a, b) => b.count - a.count);
}

/** All of them together (tab switches not included). */
export function violationTotal(s: StudentProgress): number {
  return violationCounts(s).reduce((n, k) => n + k.count, 0);
}
