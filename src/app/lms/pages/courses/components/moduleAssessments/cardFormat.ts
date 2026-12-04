// Card text shared by the trainer and student module Assessments pages, read
// from the assessment's own record (You Do exercise) — never stored twice.
import type { AssessmentGroup } from "@/apiServices/moduleAssessments";

const toDate = (v: any): Date | null => {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

const time = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });

/** "09 December 2026" — the day the assessment opens. */
export function scheduleDateLabel(ex: any): string | null {
  const start = toDate(ex?.availabilityPeriod?.startDate);
  return start ? start.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }) : null;
}

/** "1:00 PM – 3:00 PM", or with the closing day when it ends on another day. */
export function scheduleTimeLabel(ex: any): string | null {
  const start = toDate(ex?.availabilityPeriod?.startDate);
  const end = toDate(ex?.availabilityPeriod?.endDate);
  if (!start) return null;
  if (!end) return time(start);
  const sameDay = start.toDateString() === end.toDateString();
  return `${time(start)} – ${sameDay ? "" : end.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) + ", "}${time(end)}`;
}

/** Minutes → "45 mins" / "2 hrs" / "1 hr 30 mins". */
export function minutesLabel(minutes: number): string | null {
  const m = Math.round(Number(minutes) || 0);
  if (m <= 0) return null;
  const h = Math.floor(m / 60), r = m % 60;
  const hrs = h ? `${h} ${h === 1 ? "hr" : "hrs"}` : "";
  const mins = r ? `${r} ${r === 1 ? "min" : "mins"}` : "";
  return [hrs, mins].filter(Boolean).join(" ");
}

/** The test's own length (Exercise Details › Duration); untimed tests show none. */
export function durationLabel(ex: any): string | null {
  const info = ex?.exerciseInformation || {};
  if (info.isTimeBased === false) return null;
  return minutesLabel(info.totalDuration);
}

/** The topics the assessment covers; one saved without any shows its slot's. */
export function cardTopics(ex: any, group?: AssessmentGroup | null): { id: string; title: string }[] {
  const saved = (Array.isArray(ex?.selectedTopics) ? ex.selectedTopics : [])
    .map((t: any) => (typeof t === "string" ? { id: t, title: "" } : { id: String(t?.id ?? ""), title: String(t?.title ?? "") }))
    .filter((t: { id: string; title: string }) => t.id);
  if (!saved.length) return group?.topics ?? [];
  const titleOf = new Map((group?.topics ?? []).map((t) => [t.id, t.title]));
  return saved.map((t: { id: string; title: string }) => ({ id: t.id, title: t.title || titleOf.get(t.id) || "Topic" }));
}
