// Card text shared by the trainer and student module Assessments pages, read
// from the assessment's own record (You Do exercise) — never stored twice.
import type { AssessmentGroup } from "@/apiServices/moduleAssessments";
import type { AssessmentFacts } from "@/app/lms/pages/courses/components/moduleAssessments/ModuleAssessmentsView";
import { skillList } from "@/lib/skillLabels";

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

/** The scheduled start (ms), null when not scheduled. Trainer cards show the Live dashboard from then on. */
export function scheduleStartMs(ex: any): number | null {
  const start = toDate(ex?.availabilityPeriod?.startDate);
  return start ? start.getTime() : null;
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

// ─── Details table: grading, marks and the test's rules ───────────────────────
// Marks and pass mark follow the student's instructions page
// (youdo/instructions/page.tsx: getTotalMarks, getPassMark), so the card and
// that page show the same numbers. Attempts follow the Attempt limit setting.
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
export const LEVELS = ["easy", "medium", "hard"] as const;
export type Level = (typeof LEVELS)[number];

export function levelCountsOf(cfg: any): Record<Level, number> | null {
  if (!cfg) return null;
  const t = cfg.questionConfigType;
  const raw = t === "levelBased" ? cfg.levelBasedCounts
    : t === "selectionLevel" || t === "selection" ? cfg.selectionLevelCounts
      : null;
  const bucket = raw || cfg.levelBasedCounts || cfg.selectionLevelCounts;
  if (!bucket) return null;
  const counts = { easy: num(bucket.easy), medium: num(bucket.medium), hard: num(bucket.hard) };
  return counts.easy + counts.medium + counts.hard > 0 ? counts : null;
}

export function levelTotalMarks(cfg: any, level: Level, count: number): number | null {
  const s = cfg?.scoreSettings?.levelScoringConfiguration?.[level] || cfg?.levelScoring?.[level];
  if (!s) return null;
  if (s.type === "level_specific" && num(s.marksPerQuestion) > 0) return count * num(s.marksPerQuestion);
  if (num(s.totalMarks) > 0) return num(s.totalMarks);
  if (num(s.marksPerQuestion) > 0) return count * num(s.marksPerQuestion);
  return null;
}

export const isSectionBased = (ex: any): boolean => ex?.exerciseType === "SectionBased" || ex?.isSectionBased === true;

const entriesOf = (v: any): any[] =>
  Array.isArray(v) ? v
    : v && typeof v === "object" ? Object.entries(v).map(([key, s]: [string, any]) => ({ ...(s as object), _recordKey: key }))
      : [];

/** A section's marks. MCQ sections often store only the per-question score. */
function sectionMarks(s: any): number {
  if (num(s?.totalMarks) > 0) return num(s.totalMarks);
  const slice = num(s?.mcqSectionMarks) + num(s?.programmingSectionMarks);
  if (slice > 0) return slice;
  let m = 0;
  const mc = s?.mcqConfig;
  if (mc) {
    const ss = mc.scoreSettings || {};
    if (ss.scoreType === "questionSpecific" && num(ss.totalMarks) > 0) m += num(ss.totalMarks);
    else m += num(mc.generalQuestionCount) * num(ss.equalDistribution);
  }
  const pc = s?.programmingConfig;
  if (pc) {
    const ss = pc.scoreSettings || {};
    const cnt = num(pc.generalQuestionCount);
    if (num(ss.equalDistribution) > 0) m += cnt * num(ss.equalDistribution);
    else if (num(ss.totalMarks) > 0) m += num(ss.totalMarks);
    else {
      const counts = levelCountsOf(pc);
      if (counts) LEVELS.forEach((l) => { m += levelTotalMarks(pc, l, counts[l]) || 0; });
    }
  }
  return m;
}

/** Each section with its marks; a total kept on `sections` fills a config that has none. */
export function sectionList(ex: any): { name: string; marks: number; section: unknown }[] {
  const configs = ex?.sectionConfigs ? entriesOf(ex.sectionConfigs) : entriesOf(ex?.sections);
  const extra = ex?.sectionConfigs ? entriesOf(ex?.sections) : [];
  const byKey = new Map<string, number>();
  for (const d of extra) {
    const tm = num(d.totalMarks);
    if (tm > 0) [d.name, d.sectionName, d._recordKey, d.id, d.sectionId].filter(Boolean).forEach((k: any) => byKey.set(String(k), tm));
  }
  return configs.map((s: any, i: number) => {
    const name = s.name || s.sectionName || s._recordKey || s.id || s.sectionId || `Section ${i + 1}`;
    let m = sectionMarks(s);
    if (!(m > 0)) {
      const key = s._recordKey || s.id || s.sectionId || name;
      m = byKey.get(String(name)) ?? byKey.get(String(key)) ?? m;
    }
    return { name: String(name), marks: m, section: s };
  });
}

function bucketMarks(qc: any): number {
  const mcq = qc?.mcqQuestionConfiguration;
  let m = 0;
  if (mcq) m += num(mcq.mcqTotalMarks) || num(mcq.totalMarks) || num(mcq.totalMcqQuestions) * num(mcq.marksPerQuestion);
  for (const key of ["programmingQuestionConfiguration", "othersQuestionConfiguration"]) {
    const cfg = qc?.[key];
    if (!cfg) continue;
    const ss = cfg.scoreSettings || {};
    if (num(ss.totalMarks) > 0) { m += num(ss.totalMarks); continue; }
    const counts = levelCountsOf(cfg);
    if (counts) LEVELS.forEach((l) => { m += levelTotalMarks(cfg, l, counts[l]) || 0; });
    else m += num(cfg.generalQuestionCount) * num(ss.evenMarks);
  }
  return m;
}

function totalMarksOf(ex: any): number | null {
  if (!ex || ex.isGraded === false) return null;
  if (isSectionBased(ex)) {
    const sum = sectionList(ex).reduce((total, s) => total + s.marks, 0);
    if (sum > 0) return sum;
  }
  const info = ex.exerciseInformation || {};
  if (num(info.totalMarks) > 0) return num(info.totalMarks);
  const computed = bucketMarks(ex.questionConfiguration);
  if (computed > 0) return computed;
  const legacy = num(info.totalPoints);
  return legacy > 0 ? legacy : null;
}

function passMarkOf(ex: any): number | null {
  if (!ex || ex.isGraded === false) return null;
  const g = ex.gradeSettings || {};
  if (g.enablePassMark === false) return null;
  const direct = g.combinedGradeToPass ?? g.mcqGradeToPass ?? g.programmingGradeToPass;
  if (direct != null && direct !== "" && num(direct) > 0) return num(direct);
  const spm = g.sectionPassMarks;
  if (spm && typeof spm === "object") {
    const sum = Object.values(spm).reduce((a: number, v: any) => a + num(v), 0);
    if (sum > 0) return sum;
  }
  const parts = Array.isArray(g.sections) ? g.sections : [];
  const partSum = parts.reduce((a: number, p: any) => a + num(p?.passMark), 0);
  return partSum > 0 ? partSum : null;
}

/** Attempts per the Attempt limit setting: its count when the limit is on,
 *  1 when it is off (the default; a record without the switch counts as off,
 *  as on the server). The student's list and instructions page use the same
 *  rule (a Mock test's Retest too); the server's is utils/attemptLimit.js. */
export function attemptsAllowedOf(ex: any): number {
  if (!ex) return 1;
  const qc = ex.questionConfiguration || {};
  // The config of the test's own type first: an MCQ test also carries a
  // default programming config, whose switch must not stand in for its own.
  const type = String(ex.exerciseType || ex.exerciseInformation?.exerciseType || "");
  const prog = qc.programmingQuestionConfiguration, mcq = qc.mcqQuestionConfiguration, other = qc.othersQuestionConfiguration;
  const order = type === "MCQ" ? [mcq, prog, other] : type === "Other" ? [other, prog, mcq] : [prog, mcq, other];
  const cfg = isSectionBased(ex)
    ? entriesOf(ex.sectionConfigs)[0] || qc
    : order.find((c: any) => c && (c.attemptLimitEnabled != null || num(c.submissionAttempts) > 0)) || {};
  if (cfg.attemptLimitEnabled !== true) return 1;
  return Math.max(1, num(cfg.submissionAttempts) || num(qc.submissionAttempts) || 1);
}

/** How submissions are scored, in the trainer's Evaluation Method words
 *  (EvaluationMethodConfig: Manual / Automation / AI Based). MCQ answer keys
 *  score by themselves, so they count as Automation. */
function evaluationOf(ex: any): string {
  if (ex?.exerciseType === "MCQ") return "Automation";
  const method = ex?.evaluationMethod?.method;
  if (method === "manual") return "Manual";
  if (method === "ai") return "AI Based";
  return "Automation";
}

/** The card's details table, read from the assessment's own settings. */
export function cardFacts(ex: any): AssessmentFacts {
  const info = ex?.exerciseInformation || {};
  const graded = ex?.isGraded !== false;
  const testType = String(info.testType || "").trim();
  const languages = Array.isArray(info.selectedLanguages) ? info.selectedLanguages.filter(Boolean) : [];
  return {
    testType: testType ? testType.charAt(0).toUpperCase() + testType.slice(1) : null,
    graded,
    totalMarks: graded ? totalMarksOf(ex) : null,
    passMark: graded ? passMarkOf(ex) : null,
    attempts: String(attemptsAllowedOf(ex)),
    evaluation: evaluationOf(ex),
    languages: skillList(languages) || null,
  };
}
