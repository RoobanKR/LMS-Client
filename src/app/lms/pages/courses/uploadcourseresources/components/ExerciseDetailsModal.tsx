"use client";

// Read-only "View details" for one exercise in a We Do / You Do list.
//
// The list rows show a slice of an exercise (ID, name, type, created, status);
// everything else used to be reachable only through Edit. This modal lays the
// rest out from the row's own record, already in memory — it fetches nothing
// and writes nothing, so opening it can never change the exercise.
//
// Labels follow the Edit screen (Exercise Details, Schedule, Grade, the
// Preview card's breakdown); marks, pass mark, attempts and evaluation come
// from the module-assessment card helpers so every screen shows the same
// numbers. A field the exercise doesn't hold is left out rather than shown as
// "Not set".

import * as React from "react";
import DOMPurify from "dompurify";
import { Award, CalendarDays, FileQuestion, Info, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { Modal } from "@/app/lms/shared/ui/Modal";
import { StatusPill, type StatusPillTone } from "@/app/lms/shared/ui/StatusPill";
import { Button } from "@/components/ui/button";
import { skillList } from "@/lib/skillLabels";
import {
  LEVELS, type Level,
  attemptsAllowedOf, cardFacts, durationLabel, isSectionBased,
  levelCountsOf, levelTotalMarks, sectionList,
} from "@/app/lms/pages/courses/components/moduleAssessments/cardFormat";

/** An exercise as the list API returns it, or any part of one. The server
 *  model is schemaless (strict: false) and older records differ in shape, so
 *  it is read defensively, field by field, as the cardFormat helpers do. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ExerciseRecord = any;

export interface ExerciseDetailsStatus {
  label: string;
  tone: StatusPillTone;
}

export interface ExerciseDetailsModalProps {
  /** The row's exercise record; null keeps the modal closed. */
  exercise: ExerciseRecord | null;
  onClose: () => void;
  /** What the list calls it — "assignment", "practice", "assessment". */
  noun?: string;
  /** The row's own Status badge, so the modal and the row never disagree. */
  status?: ExerciseDetailsStatus | null;
  /** Only You Do assessments are Mock / Final; elsewhere testType is just the schema default. */
  showTestType?: boolean;
}

// ─── Formatting ──────────────────────────────────────────────────────────────
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const fmt = (v: number) => Number(v.toFixed(2)).toLocaleString();
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const plainText = (html: unknown): string =>
  typeof html === "string" ? html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").trim() : "";

const toDate = (v: unknown): Date | null => {
  if (!v) return null;
  const d = new Date(v as string | number | Date);
  return isNaN(d.getTime()) ? null : d;
};
// Same format as the Edit screen's Preview card ("9 Dec 2026, 1:00 pm").
const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
});
const DATE_ONLY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const dateTime = (v: unknown) => { const d = toDate(v); return d ? DATE_TIME.format(d) : null; };
const dateOnly = (v: unknown) => { const d = toDate(v); return d ? DATE_ONLY.format(d) : null; };

const TYPE_LABEL: Record<string, string> = {
  MCQ: "MCQ",
  Programming: "Programming",
  Combined: "Combined (MCQ + Programming)",
  Other: "Other",
  SectionBased: "Section based",
};
const LEVEL_LABEL: Record<Level, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
const SOURCE_LABEL: Record<string, string> = {
  scratch: "Manual", ai: "AI automation", thirdParty: "Other platform", custom: "Combined sources",
};

// ─── Reading the record ──────────────────────────────────────────────────────
const typeOf = (ex: ExerciseRecord): string => String(ex?.exerciseType || ex?.exerciseInformation?.exerciseType || "");

/** The question configs that belong to this type. An MCQ exercise also
 *  carries a default programming config, which must not count. */
function configsOf(ex: ExerciseRecord): { mcq: ExerciseRecord; main: ExerciseRecord } {
  const qc = ex?.questionConfiguration || {};
  const mcq = qc.mcqQuestionConfiguration, prog = qc.programmingQuestionConfiguration, other = qc.othersQuestionConfiguration;
  switch (typeOf(ex)) {
    case "MCQ": return { mcq, main: null };
    case "Programming": return { mcq: null, main: prog };
    case "Other": return { mcq: null, main: other };
    case "Combined": return { mcq, main: prog };
    default: return { mcq, main: prog || other };
  }
}

/** Easy / Medium / Hard counts, only when the trainer picked a level strategy
 *  (a General config keeps stale zeros in its level buckets). */
function levelPlan(cfg: ExerciseRecord): Record<Level, number> | null {
  const t = cfg?.questionConfigType;
  return t === "levelBased" || t === "selectionLevel" || t === "selection" ? levelCountsOf(cfg) : null;
}

const isMcqQuestion = (q: ExerciseRecord) => String(q?.questionType || "").toLowerCase() === "mcq";
const questionMarks = (q: ExerciseRecord) => (isMcqQuestion(q) ? num(q?.mcqQuestionScore ?? q?.score) : num(q?.score ?? q?.mcqQuestionScore));
const questionLevel = (q: ExerciseRecord) => String(q?.difficulty || q?.level || "").toLowerCase();

function approvalOf(ex: ExerciseRecord): { label: string; tone: StatusPillTone } | null {
  const wf = ex?.approvalWorkflow;
  if (!wf || !Array.isArray(wf.steps) || wf.steps.length === 0) {
    return ex?.availabilityPeriod?.requiresAdminApproval ? { label: "Required", tone: "neutral" } : null;
  }
  const status = wf.overallStatus || "in_progress";
  if (status === "approved") return { label: "Approved", tone: "success" };
  if (status === "rejected") {
    const by = wf.steps.find((s: ExerciseRecord) => s.status === "rejected")?.roleName;
    return { label: by ? `Rejected by ${by}` : "Rejected", tone: "danger" };
  }
  const role = wf.steps[(wf.currentStep || 1) - 1]?.roleName;
  const verb = num(wf.resubmissionCount) > 0 ? "Re-requested" : "Waiting";
  return { label: role ? `${verb} · ${role}` : `${verb} for approval`, tone: "warn" };
}

// ─── Layout pieces ───────────────────────────────────────────────────────────
type Row = { label: string; value: React.ReactNode; wide?: boolean };
const keep = (rows: (Row | null | false | undefined)[]): Row[] =>
  rows.filter((r): r is Row => !!r && r.value !== null && r.value !== undefined && r.value !== "");

function Section({ icon, title, rows }: { icon: React.ReactNode; title: string; rows: Row[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="overflow-hidden rounded-lg border border-hairline bg-surface">
      <h3 className="flex items-center gap-2 border-b border-hairline bg-surface-sunken px-4 py-2.5 text-[13px] font-semibold text-heading">
        <span className="text-subtle [&>svg]:size-4" aria-hidden>{icon}</span>
        {title}
      </h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-3 sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.label} className={r.wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
            <dt className="text-xs text-subtle">{r.label}</dt>
            <dd className="mt-0.5 break-words text-[13px] text-body">{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function RichText({ html }: { html: string }) {
  return (
    <div
      className="max-w-none text-[13px] leading-relaxed text-body [&_a]:text-brand-strong [&_a]:underline [&_li]:ml-4 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:list-disc"
      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }}
    />
  );
}

// ─── The modal ───────────────────────────────────────────────────────────────
export function ExerciseDetailsModal({ exercise, onClose, noun = "exercise", status, showTestType = false }: ExerciseDetailsModalProps) {
  // Hold the last record through the close animation, so the body doesn't
  // blank out while the dialog fades.
  const [last, setLast] = React.useState<{ exercise: ExerciseRecord; status?: ExerciseDetailsStatus | null } | null>(null);
  React.useEffect(() => { if (exercise) setLast({ exercise, status }); }, [exercise, status]);
  const ex = exercise ?? last?.exercise ?? null;
  const shownStatus = exercise ? status : last?.status;

  const content = React.useMemo(() => (ex ? buildDetails(ex, { showTestType }) : null), [ex, showTestType]);
  const Noun = cap(noun);

  return (
    <Modal
      open={!!exercise}
      onClose={onClose}
      size="lg"
      title={
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate" title={content?.name}>{content?.name || `Untitled ${noun}`}</span>
          {shownStatus && <StatusPill tone={shownStatus.tone} dot className="shrink-0">{shownStatus.label}</StatusPill>}
        </span>
      }
      description={[Noun, content?.id].filter(Boolean).join(" · ") + " · Read only"}
      footer={<Button data-modal-dismiss variant="outline" onClick={onClose}>Close</Button>}
    >
      {content && (
        <div className="flex flex-col gap-3">
          <Section icon={<Info />} title="General" rows={content.general} />
          <Section icon={<CalendarDays />} title="Schedule" rows={content.schedule} />
          <Section icon={<FileQuestion />} title="Questions" rows={content.questions} />
          <Section icon={<Award />} title="Grading" rows={content.grading} />
          <Section icon={<SlidersHorizontal />} title="Attempts & evaluation" rows={content.rules} />
          <Section icon={<ShieldCheck />} title="Visibility & status" rows={content.visibility} />
        </div>
      )}
    </Modal>
  );
}

export default ExerciseDetailsModal;

// ─── Building the rows ───────────────────────────────────────────────────────
function buildDetails(record: ExerciseRecord, { showTestType }: { showTestType: boolean }) {
  // Some list responses still wrap the document in Mongoose's `_doc`.
  const ex = record?.exerciseInformation ? record : (record?._doc ?? record);
  const info = ex.exerciseInformation || {};
  const facts = cardFacts(ex);
  const graded = ex.isGraded !== false;
  const type = typeOf(ex);
  const sectioned = isSectionBased(ex);
  const { mcq, main } = configsOf(ex);
  const ap = ex.availabilityPeriod || {};
  const gs = ex.gradeSettings || {};

  // ── General
  const description = plainText(info.description) ? String(info.description) : "";
  const instructions = plainText(info.instructions) ? String(info.instructions) : "";
  const general = keep([
    { label: "Name", value: info.exerciseName || null },
    { label: "ID", value: info.exerciseId ? <span className="font-mono text-[12px]">{info.exerciseId}</span> : null },
    { label: "Type", value: sectioned ? "Section based" : (TYPE_LABEL[type] || type || null) },
    { label: "Level", value: info.exerciseLevel ? cap(String(info.exerciseLevel)) : null },
    showTestType && { label: "Test type", value: facts.testType },
    { label: "Module", value: ex.programmingSettings?.selectedModule || info.selectedModule || null },
    description ? { label: "Description", value: <RichText html={description} />, wide: true } : null,
    instructions ? { label: "Instructions", value: <RichText html={instructions} />, wide: true } : null,
  ]);

  // ── Schedule
  const start = toDate(ap.startDate), end = toDate(ap.endDate);
  const now = Date.now();
  const windowState = !start ? null
    : start.getTime() > now ? <StatusPill tone="info">Not open yet</StatusPill>
      : end && end.getTime() < now ? <StatusPill tone="neutral">Closed</StatusPill>
        : <StatusPill tone="success">Open now</StatusPill>;
  const schedule = keep([
    { label: "Starts", value: dateTime(ap.startDate) },
    { label: "Ends", value: dateTime(ap.endDate) },
    { label: "Window", value: windowState },
    ap.cutOffEnabled && { label: "Cut-off", value: dateTime(ap.cutOffDate) },
    (ap.gracePeriodEnabled || ap.gracePeriodAllowed) && { label: "Grace period until", value: dateTime(ap.gracePeriodDate) },
    ap.remindGradeByEnabled && { label: "Grade by", value: dateTime(ap.remindGradeBy) },
  ]);

  // ── Questions
  const added: ExerciseRecord[] = Array.isArray(ex.questions) ? ex.questions : [];
  const sections = sectioned ? sectionList(ex) : [];
  const plan = levelPlan(main);
  const mcqPlanned = num(mcq?.totalMcqQuestions);
  const mainPlanned = plan ? plan.easy + plan.medium + plan.hard : num(main?.generalQuestionCount);
  const sectionPlanned = sections.reduce((sum, s) => sum + sectionQuestionCount(s.section as ExerciseRecord), 0);
  const planned = sectioned ? sectionPlanned : mcqPlanned + mainPlanned;
  const countText = (have: number, of: number) => (of > 0 ? `${fmt(have)} of ${plural(of, "question")}` : plural(have, "question"));
  const marksText = (m: number | null) => (graded && m && m > 0 ? ` · ${plural(m, "mark")}` : "");

  const questionRows: (Row | null | false)[] = [
    (added.length > 0 || planned > 0) && { label: "Questions added", value: countText(added.length, planned) },
  ];
  // Combined: the MCQ share (it has no levels of its own), then the
  // programming share when it is a plain count rather than a level split.
  if (!sectioned && type === "Combined") {
    const mcqAdded = added.filter(isMcqQuestion);
    if (mcq && (mcqPlanned > 0 || mcqAdded.length > 0)) {
      const configured = num(mcq.mcqTotalMarks) || mcqPlanned * num(mcq.marksPerQuestion);
      const m = configured || mcqAdded.reduce((s, q) => s + questionMarks(q), 0);
      questionRows.push({ label: "MCQ", value: countText(mcqAdded.length, mcqPlanned) + marksText(m) });
    }
    const progAdded = added.length - mcqAdded.length;
    if (!plan && (mainPlanned > 0 || progAdded > 0)) {
      questionRows.push({ label: "Programming", value: countText(progAdded, mainPlanned) });
    }
  }
  // Marks by difficulty: the planned split and its marks where the config has
  // one (as the Edit preview shows it), else what the added questions hold.
  const levelPool = type === "Combined" ? added.filter((q) => !isMcqQuestion(q)) : added;
  for (const level of LEVELS) {
    const want = plan ? plan[level] : 0;
    const have = levelPool.filter((q) => questionLevel(q) === level);
    if (want <= 0 && have.length === 0) continue;
    const configured = plan && want > 0 ? levelTotalMarks(main, level, want) : null;
    const m = configured ?? have.reduce((s, q) => s + questionMarks(q), 0);
    questionRows.push({ label: LEVEL_LABEL[level], value: countText(have.length, want) + marksText(m) });
  }
  sections.forEach((s, i) => {
    const sec: ExerciseRecord = s.section || {};
    const bits = [
      sec.exerciseType ? (TYPE_LABEL[sec.exerciseType] || sec.exerciseType) : null,
      sec.difficulty ? LEVEL_LABEL[sec.difficulty as Level] || cap(String(sec.difficulty)) : null,
      sectionQuestionCount(sec) > 0 ? plural(sectionQuestionCount(sec), "question") : null,
      graded && s.marks > 0 ? plural(s.marks, "mark") : null,
    ].filter(Boolean);
    questionRows.push({ label: s.name || `Section ${i + 1}`, value: bits.join(" · ") || "—" });
  });
  if (ex.questionSource) {
    const src = ex.questionSource === "custom" && Array.isArray(ex.customSources) && ex.customSources.length
      ? ex.customSources.map((k: string) => SOURCE_LABEL[k] || k).join(", ")
      : SOURCE_LABEL[ex.questionSource] || ex.questionSource;
    questionRows.push({ label: "Questions from", value: src });
  }
  const questions = keep(questionRows);

  // ── Grading
  const bands = (Array.isArray(gs.gradeBands) ? gs.gradeBands : [])
    .filter((b: ExerciseRecord) => b && String(b.label ?? "").trim())
    .sort((a: ExerciseRecord, b: ExerciseRecord) => num(b.fromPercent) - num(a.fromPercent));
  const levelPass = gs.difficultyPassEnabled
    ? LEVELS.filter((l) => gs[`${l}PassMark`] != null && gs[`${l}PassMark`] !== "")
      .map((l) => `${LEVEL_LABEL[l]} ${fmt(num(gs[`${l}PassMark`]))}`)
    : [];
  const grading = keep([
    { label: "Graded", value: graded ? "Yes" : "No" },
    graded && { label: "Total marks", value: facts.totalMarks != null ? fmt(facts.totalMarks) : null },
    graded && {
      label: "Pass mark",
      value: facts.passMark != null ? `${fmt(facts.passMark)}${facts.totalMarks ? ` of ${fmt(facts.totalMarks)}` : ""}` : null,
    },
    graded && levelPass.length > 0 && { label: "Pass mark by difficulty", value: levelPass.join(" · ") },
    graded && bands.length > 0 && {
      label: "Grade bands",
      wide: true,
      value: (
        <span className="mt-1 flex flex-wrap gap-1.5">
          {bands.map((b: ExerciseRecord, i: number) => (
            <span key={b.id || `${b.label}-${i}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface-sunken px-2 py-0.5 text-xs">
              <span className="font-semibold text-heading">{String(b.label).trim()}</span>
              <span className="tabular-nums text-subtle">{fmt(num(b.fromPercent))}–{fmt(num(b.toPercent))}%</span>
            </span>
          ))}
        </span>
      ),
    },
  ]);

  // ── Attempts, evaluation, language, duration
  const langs = [ex.programmingSettings?.selectedLanguages, info.selectedLanguages]
    .find((l) => Array.isArray(l) && l.filter(Boolean).length > 0) as string[] | undefined;
  const flowCfg = main || mcq;
  const attempts = attemptsAllowedOf(ex);
  const rules = keep([
    { label: "Attempts allowed", value: plural(attempts, "attempt") },
    { label: "Evaluation", value: facts.evaluation || null },
    { label: langs && langs.length > 1 ? "Languages" : "Language", value: langs ? skillList(langs) || null : null },
    { label: "Duration", value: info.isTimeBased === false ? "Untimed" : durationLabel(ex) },
    flowCfg?.questionFlow && { label: "Question flow", value: flowCfg.questionFlow === "controlled" ? "Sequential" : "Free navigation" },
  ]);

  // ── Visibility & status
  const approval = approvalOf(ex);
  const wfStatus = ex.approvalWorkflow?.steps?.length ? (ex.approvalWorkflow.overallStatus || "in_progress") : null;
  const hidden = ex.hiddenFromStudents === true || ex.hiddenFromStudents === "true";
  const visibility = keep([
    {
      label: "Visibility",
      value: hidden ? "Hidden from students"
        : wfStatus === "in_progress" ? "Hidden until approved"
          : wfStatus === "rejected" ? "Hidden (approval rejected)"
            : "Visible to students",
    },
    approval && { label: "Approval", value: <StatusPill tone={approval.tone}>{approval.label}</StatusPill> },
    { label: "Created", value: dateOnly(ex.createdAt) },
    { label: "Last updated", value: ex.updatedAt && ex.updatedAt !== ex.createdAt ? dateOnly(ex.updatedAt) : null },
  ]);

  return {
    name: String(info.exerciseName || ""),
    id: String(info.exerciseId || ""),
    general, schedule, questions, grading, rules, visibility,
  };
}

/** A section's planned question count: its MCQ share plus its programming share. */
function sectionQuestionCount(sec: ExerciseRecord): number {
  if (!sec) return 0;
  const mc = sec.mcqConfig, pc = sec.programmingConfig;
  const pcPlan = levelPlan(pc);
  const prog = pcPlan ? pcPlan.easy + pcPlan.medium + pcPlan.hard : num(pc?.generalQuestionCount);
  return num(mc?.generalQuestionCount) + prog;
}
