"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "react-toastify";
import {
  ArrowLeft, BookOpen, CalendarDays, CheckCircle2, ChevronRight, CircleDashed, ClipboardList, Clock, Download, Eye, FileText, Info, Loader2, RotateCcw,
  Search, SearchX, TrendingUp, UsersRound, X,
} from "lucide-react";
import { MappingMultiFilter, MappingSingleFilter } from "@/app/lms/pages/servicemapping/components/MappingReportFilters";
import {
  NextStepGlow, REPORT_FIELD, REPORT_PRIMARY_BTN, ReportEmptyState, useNextStepNudge,
} from "@/app/lms/shared/report/reportKit";
import { phaseOrdinal } from "@/lib/phaseGroups";
import { PrintPreviewModal, type FieldRow } from "@/app/lms/pages/businessreports/components/PrintPreviewModal";
import { workbookGrids } from "@/app/lms/pages/businessreports/excelGrid";
import type { Workbook } from "exceljs";
import type { ServiceMapping } from "@/app/lms/pages/servicemapping/api/serviceMappingService";
import type { ReportAppendix, ReportClientBlock } from "@/app/lms/pages/servicemapping/components/serviceReport";
import {
  activityColumns, appliesTo, batchLabel, collectExercises, collectStudents, formatMarks, formatPercent,
  questionsFor, resultFor, round1, runDateOf, startDateTime, STATUS_LABEL, totalsFor,
  type QuestionRow, type ReportExercise, type ReportStudent, type RunDate, type StudentResult,
} from "./reportData";
import type { ReportFormat } from "@/app/lms/pages/reportsettings/api/reportSettingsService";
import { fetchReportPayload, liveBatches } from "./reportApi";
import {
  exerciseBlocks, exerciseListBlocks, exerciseQuestionColumns, exerciseQuestionFields, exerciseSummaryFields, LAYOUT_FIELDS,
  studentBlocks, studentPhone, studentTotalsBlocks, studentTotalsFields,
  exerciseSheetLines, onePerStudent, type PrintLayout, type PrintSources, type StudentLine,
} from "./courseReportPrint";
import { usePrintSetup } from "./usePrintSetup";
import {
  buildExerciseWorkbook, buildTotalsWorkbook, buildTrackerWorkbook, saveBook, type CourseExcelBase, type ExcelField,
} from "./courseReportExcel";
import { buildGradeScale, gradeScaleAppendix, type GradeScale } from "./gradeScale";
import { answerAppendix, answerSections } from "./answerDetails";
import {
  Checkbox, Dash, PrintMenu, QuestionTable, SelectField, Stat, StatusChip, TD, TD_NUM, TH, TypeChip,
} from "./ReportUi";
import { assessmentExercises, buildAssessmentReport, type ScoreMode } from "./assessmentReport";
import { buildModuleReport, courseModules, loadModuleModel } from "./moduleReport";
import { AssessmentReportView, ModuleReportView } from "./ConsolidatedReports";
import { exportAssessmentWorkbook, exportModuleWorkbook } from "./consolidatedReportExcel";
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink";

// ─── Course Report ──────────────────────────────────────────────────────────
//
// Opened from Course Actions ▸ Report. Two readings of the same results:
//
//   By Exercise  E1 every assignment + assessment in the course
//                E2 ▸ View: the students of one exercise (tick to print)
//                E3 ▸ View on a student: their questions in that exercise
//   By Student   S1 every student with totals across the filtered exercises
//                S2 ▸ View: one student's every exercise, each expandable to
//                   its questions
//
// Read-only on purpose — grading, retests and live monitoring stay on the Live
// Dashboard. Every figure comes from reportData.ts, which reuses the Live
// Dashboard's own marks functions.

type Tab = "exercise" | "student";

/** Report Type: "" = the By Exercise / By Student lists; "assessment" =
 *  the consolidated assessment sheet; "module" = the module-wise I Do / We Do
 *  / You Do tracker (see assessmentReport.ts, moduleReport.ts). */
type ReportType = "" | "assessment" | "module";
const REPORT_TYPE_OPTIONS: { value: ReportType; label: string }[] = [
  { value: "assessment", label: "Assessment Report" },
  { value: "module", label: "Module Report" },
];

// The report's picks. Like Business Reports, they are a draft until
// Generate Report applies them; empty means "all".
interface Draft {
  reportType: ReportType;
  phases: string[];
  batches: string[];
  /** Activity keys (`ReportExercise.activityKey`) — the course's own names. */
  activities: string[];
  exerciseIds: string[];
  /** Module ids — the Module report's own pick. */
  modules: string[];
}
const EMPTY_DRAFT: Draft = { reportType: "", phases: [], batches: [], activities: [], exerciseIds: [], modules: [] };
type ChipKey = Exclude<keyof Draft, "reportType">;

const EMPTY_RESULT: StudentResult = {
  status: "not-started", scored: 0, total: 0, percent: null, scale: "", attempted: 0, totalQuestions: 0,
};

interface PrintJob {
  layout: PrintLayout;
  blocks: ReportClientBlock[];
  /** The laid-out workbook for Excel (courseReportExcel.ts), with the
   *  columns ticked in the preview: the Excel download saves it, the Excel
   *  View draws it. Without it the modal writes its flat table. */
  excel?: (filename: string, fields: ExcelField[]) => Promise<Workbook>;
  /** Short on purpose — the default letterhead sets the title beside the
   *  scope line, so a long one runs into it. What the sheet is about goes
   *  in `subject`, which prints on the full-width line below. */
  title: string;
  /** "Exercise: … · Student: …" — empty for a whole-roster print. */
  subject: string;
  /** One exercise's sheet: the Activity / Subcategory filters do not apply. */
  byExercise: boolean;
  fileBase: string;
  /** When the exercises it covers started — what the letterhead and the
   *  file name carry instead of the download date. Null = none is dated. */
  when: RunDate | null;
  /** Extra words for the sheet's "Filtered by" line (e.g. who was ticked). */
  scopeNote: string;
  /** Students per grade band of each graded exercise it covers — printed
   *  under the table (PDF / print; the Excel builds its own). Absent for a
   *  single student's sheet. */
  gradeScale?: GradeScale | null;
  /** "With question & answer details": each student's questions and answers,
   *  printed after the table and the Grade Scale. */
  answers?: ReportAppendix[];
  /** The sheet's columns when they depend on the exercise — "With question
   *  details" has one per question. Absent = the layout's own LAYOUT_FIELDS. */
  fields?: { fields: FieldRow[]; defaults: Set<string> };
  /** Set when printing from the student drawer. The print modal sits on a
   *  lower layer than the drawer, so the drawer steps aside while it is open
   *  and comes back when it closes. */
  reopenDrawer?: { exerciseId: string; studentId: string };
}

/** The student list's lines: one per student per batch, ordered phase →
 *  batch → name. A student in two batches is listed under each; one with no
 *  batch comes last. The screen and the printout both read this. */
function studentLines(
  rows: ReportStudent[],
  batchOptions: { value: string; label: string }[],
  batchMeta: Map<string, { phase: string; name: string }>,
): StudentLine[] {
  const metaOf = (id: string) => batchMeta.get(id);
  const order = [...batchOptions].sort((a, b) => {
    const pa = metaOf(a.value)?.phase || "";
    const pb = metaOf(b.value)?.phase || "";
    return phaseOrdinal(pa) - phaseOrdinal(pb) || pa.localeCompare(pb)
      || (metaOf(a.value)?.name || a.label).localeCompare(metaOf(b.value)?.name || b.label, undefined, { numeric: true });
  });
  const byName = (x: ReportStudent, y: ReportStudent) => x.name.localeCompare(y.name);
  const out: StudentLine[] = [];
  for (const b of order) {
    const meta = metaOf(b.value);
    for (const st of rows.filter((r) => r.batchIds.includes(b.value)).sort(byName)) {
      out.push({ student: st, phase: meta?.phase || "", batchId: b.value, batch: meta?.name || b.label });
    }
  }
  const known = new Set(batchOptions.map((b) => b.value));
  for (const st of rows.filter((r) => !r.batchIds.some((id) => known.has(id))).sort(byName)) {
    out.push({ student: st, phase: "", batchId: "", batch: "" });
  }
  return out;
}

/** A user's role words, whatever shape the role was saved in. */
const roleWords = (user: Record<string, any>): string =>
  typeof user?.role === "string"
    ? user.role
    : [user?.role?.originalRole, user?.role?.renameRole, user?.role?.roleValue, user?.role?.roleName].filter(Boolean).join(" ");

const matches = (q: string, ...fields: (string | undefined)[]) =>
  !q || fields.some((f) => (f || "").toLowerCase().includes(q));

const fileSafe = (s: string) => s.replace(/[^\w]+/g, "-").replace(/^-+|-+$/g, "");

/** The saved letterhead says "Generated {generated}"; for a dated report
 *  {generated} carries the exercises' start instead ("Start date: 09-Dec-2026,
 *  10:00 AM"), so the word goes. Only this report's copy is changed. */
const withoutGeneratedWord = (format: ReportFormat): ReportFormat => ({
  ...format,
  elements: format.elements.map((el) => (/\{generated\}/i.test(el.text || "")
    ? { ...el, text: el.text.replace(/Generated(?:\s+on)?\s*:?\s*(?=\{generated\})/gi, "") }
    : el)),
});

/** "Start date: 09-Dec-2026, 10:00 AM" / "Start dates: 01-Dec-2026 – 09-Dec-2026". */
const runDateLine = (when: RunDate) => `${when.range ? "Start dates" : "Start date"}: ${when.text}`;

// The Daily Report is otherwise reached only from the Reports page, which not
// every user who can open a course's Report has. Linked from here with the
// course already chosen, and a returnTo so its Back comes straight back.
const DAILY_REPORT_PATH = "/lms/pages/reports/daily";

export default function CourseReport() {
  const router = useRouter();
  const params = useSearchParams();
  const courseId = params.get("courseId") || "";
  const returnTo = params.get("returnTo") || "";

  // ── Where the reader is — mirrored into the URL so a refresh (or coming
  //    back from another page) reopens the same view. ──
  const [tab, setTab] = useState<Tab>(params.get("view") === "student" ? "student" : "exercise");
  const [exerciseId, setExerciseId] = useState(params.get("exerciseId") || "");
  const [studentId, setStudentId] = useState(params.get("studentId") || "");
  const [drawer, setDrawer] = useState<{ exerciseId: string; studentId: string } | null>(null);

  // Nothing is listed until Generate Report. Opening a link straight to one
  // exercise or student (a refresh on that screen) reports on everything.
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [applied, setApplied] = useState<{ draft: Draft; generated: string } | null>(() =>
    params.get("exerciseId") || params.get("studentId") ? { draft: EMPTY_DRAFT, generated: new Date().toLocaleString() } : null);
  const nudge = useNextStepNudge(draft);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("view", tab);
    if (tab === "exercise" && exerciseId) url.searchParams.set("exerciseId", exerciseId);
    else url.searchParams.delete("exerciseId");
    if (tab === "student" && studentId) url.searchParams.set("studentId", studentId);
    else url.searchParams.delete("studentId");
    window.history.replaceState(window.history.state, "", url.toString());
  }, [tab, exerciseId, studentId]);

  // A new screen starts with nothing ticked, nothing searched, nothing open.
  const screenKey = `${tab}|${tab === "exercise" ? exerciseId : studentId}`;
  const lastScreen = useRef(screenKey);
  useEffect(() => {
    if (lastScreen.current === screenKey) return;
    lastScreen.current = screenKey;
    setSelected(new Set());
    setExpanded(new Set());
    setSearch("");
  }, [screenKey]);

  // ── Data: the Live Dashboard's payload (roster + answers), plus each
  //    batch's own exercises when the course keeps different material per
  //    batch — see reportApi.ts. ──
  const { data: payload, isLoading, isError } = useQuery({
    queryKey: ["courseReport", "payload", courseId],
    queryFn: () => fetchReportPayload(courseId),
    enabled: Boolean(courseId),
    staleTime: 60_000,
  });
  const courseData = payload?.course ?? null;
  const courseName: string = courseData?.courseName || "Course";

  const exercises = useMemo(() => (payload ? collectExercises(payload.views) : []), [payload]);
  const students = useMemo(() => collectStudents(courseData), [courseData]);

  // Every student in every exercise set for their batch, computed once per
  // payload. Filters and views only read from it; a pair that is not in it
  // is an exercise the student's batch does not have.
  const results = useMemo(() => {
    const byExercise = new Map<string, Map<string, StudentResult>>();
    for (const ex of exercises) {
      const row = new Map<string, StudentResult>();
      for (const s of students) if (appliesTo(ex, s)) row.set(s.id, resultFor(courseId, ex, s));
      byExercise.set(ex.id, row);
    }
    return byExercise;
  }, [exercises, students, courseId]);

  const resultOf = useCallback(
    (exId: string, stId: string) => results.get(exId)?.get(stId) ?? EMPTY_RESULT,
    [results],
  );


  // Questions are only needed when a row is opened or printed, so they are
  // built on demand and kept for the life of the payload.
  const questionCache = useRef(new Map<string, QuestionRow[]>());
  useEffect(() => { questionCache.current = new Map(); }, [courseData]);
  const questionsOf = useCallback((ex: ReportExercise, s: ReportStudent) => {
    const key = `${ex.id}|${s.id}`;
    const hit = questionCache.current.get(key);
    if (hit) return hit;
    const rows = questionsFor(courseId, ex, s, resultOf(ex.id, s.id));
    questionCache.current.set(key, rows);
    return rows;
  }, [courseId, resultOf]);

  // ── Filters ──
  // Every option list is read off the course's own exercises, and each one
  // narrows by the others: a course with no assessments offers no
  // "Assessment", and picking a batch offers only what that batch was set.
  const batchOptions = useMemo(() => {
    const withStudents = new Set(students.flatMap((s) => s.batchIds));
    return liveBatches(courseData)
      .filter((b) => withStudents.has(String(b._id)))
      .map((b) => ({ value: String(b._id), label: batchLabel(b) || "Batch" }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  }, [courseData, students]);
  const batchNameById = useMemo(() => new Map(batchOptions.map((o) => [o.value, o.label])), [batchOptions]);

  // ── Phases — "the students of Phase III": a batch belongs to its phase,
  //    an exercise to its module's. A module saved before phases existed
  //    ("") counts as the first phase, as the course sidebars show it. ──
  const batchPhaseById = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of liveBatches(courseData)) m.set(String(b._id), String(b.phase || "").trim());
    return m;
  }, [courseData]);
  const phaseNames = useMemo(() => {
    const names = new Set<string>([
      ...((courseData?.phaseNames || []) as unknown[]).map((p) => String(p || "").trim()),
      ...batchPhaseById.values(),
      ...exercises.map((ex) => ex.phase),
    ].filter(Boolean));
    return [...names].sort((a, b) => phaseOrdinal(a) - phaseOrdinal(b) || a.localeCompare(b));
  }, [courseData, batchPhaseById, exercises]);
  const phaseOptions = useMemo(() => phaseNames.map((p) => ({ value: p, label: p })), [phaseNames]);
  const phaseOfBatch = useCallback((id: string) => batchPhaseById.get(id) || phaseNames[0] || "", [batchPhaseById, phaseNames]);
  const phaseOfExercise = useCallback((ex: ReportExercise) => ex.phase || phaseNames[0] || "", [phaseNames]);
  /** Each batch's phase and its own name, for the student list's columns. */
  const batchMeta = useMemo(() => {
    const m = new Map<string, { phase: string; name: string; trainers: string[] }>();
    for (const b of liveBatches(courseData)) {
      const id = String(b._id);
      const trainers = ((b.users || []) as Record<string, any>[])
        .map((p) => p?.user)
        .filter((u) => u && typeof u === "object" && /trainer/i.test(roleWords(u)))
        .map((u) => [u.firstName, u.lastName].filter(Boolean).join(" ").trim())
        .filter(Boolean);
      m.set(id, { phase: phaseOfBatch(id), name: String(b.batchName || "").trim() || batchLabel(b) || "Batch", trainers });
    }
    return m;
  }, [courseData, phaseOfBatch]);

  /** The batches a set of picks covers; [] = every batch. */
  const batchesFor = useCallback(
    (d: Draft) => (d.batches.length
      ? d.batches
      : d.phases.length ? batchOptions.filter((b) => d.phases.includes(phaseOfBatch(b.value))).map((b) => b.value) : []),
    [batchOptions, phaseOfBatch],
  );
  /** Phase + batch scope of an exercise. */
  const inScope = useCallback((ex: ReportExercise, d: Draft) => {
    const batches = batchesFor(d);
    return (!d.phases.length || d.phases.includes(phaseOfExercise(ex)))
      && (!batches.length || !ex.batchIds || batches.some((b) => ex.batchIds!.has(b)));
  }, [batchesFor, phaseOfExercise]);

  // Options for the filter menus, each narrowed by the other picks.
  const draftBatchOptions = useMemo(
    () => (draft.phases.length ? batchOptions.filter((b) => draft.phases.includes(phaseOfBatch(b.value))) : batchOptions),
    [draft.phases, batchOptions, phaseOfBatch],
  );
  // Activities by the course's own names (Practical, Practice, Coding Test…).
  const activityOptions = useMemo(
    () => activityColumns(exercises.filter((ex) => inScope(ex, draft)))
      .map((a) => ({ value: a.key, label: a.label })),
    [exercises, inScope, draft],
  );
  const activityName = useCallback(
    (key: string) => exercises.find((e) => e.activityKey === key)?.activity || key,
    [exercises],
  );
  const exerciseOptions = useMemo(
    () => exercises
      .filter((ex) => inScope(ex, draft) && (!draft.activities.length || draft.activities.includes(ex.activityKey)))
      .map((ex) => ({ value: ex.id, label: ex.name })),
    [exercises, inScope, draft],
  );

  // ── What was generated ──
  const filteredExercises = useMemo(() => {
    if (!applied) return [];
    const d = applied.draft;
    return exercises.filter((ex) => inScope(ex, d)
      && (!d.activities.length || d.activities.includes(ex.activityKey))
      && (!d.exerciseIds.length || d.exerciseIds.includes(ex.id)));
  }, [applied, exercises, inScope]);
  // One Completed column per activity on the student list and its prints.
  const activityCols = useMemo(() => activityColumns(filteredExercises), [filteredExercises]);
  const appliedBatches = useMemo(() => (applied ? batchesFor(applied.draft) : []), [applied, batchesFor]);
  const roster = useMemo(
    () => (!applied ? [] : appliedBatches.length ? students.filter((s) => s.batchIds.some((id) => appliedBatches.includes(id))) : students),
    [applied, appliedBatches, students],
  );

  const setPick = (key: ChipKey, value: string[]) => setDraft((d) => ({ ...d, [key]: value }));
  const draftTouched = Object.values(draft).some((v) => v.length > 0);
  const generate = (from: Draft = draft) => {
    setApplied({ draft: from, generated: new Date().toLocaleString() });
    setSelected(new Set());
    nudge.markGenerated(from);
  };
  const resetReport = () => {
    setDraft(EMPTY_DRAFT);
    setApplied(null);
    setSearch("");
    setSelected(new Set());
    nudge.clear();
  };


  /** The roster students an exercise is set for. */
  const rosterFor = useCallback(
    (ex: ReportExercise) => roster.filter((s) => appliesTo(ex, s)),
    [roster],
  );

  const totalsOf = useCallback(
    (s: ReportStudent) => totalsFor(filteredExercises, (exId) => results.get(exId)?.get(s.id)),
    [filteredExercises, results],
  );

  const placeOf = useCallback((st: ReportStudent) => {
    const metas = st.batchIds.map((id) => batchMeta.get(id)).filter((m): m is NonNullable<typeof m> => Boolean(m));
    return {
      phase: [...new Set(metas.map((m) => m.phase).filter(Boolean))].join(", "),
      batch: [...new Set(metas.map((m) => m.name).filter(Boolean))].join(", ") || st.batch,
    };
  }, [batchMeta]);
  const printSources: PrintSources = useMemo(
    () => ({ placeOf, resultOf, questionsOf, totalsOf, appliesTo }),
    [placeOf, resultOf, questionsOf, totalsOf],
  );
  const printFields = useMemo(() => {
    if (!printJob) return undefined;
    const { fields } = printJob.fields ?? LAYOUT_FIELDS[printJob.layout];
    // No Phase column for a course that does not run in phases.
    return fields.filter((f) => phaseNames.length > 0 || f.key !== "phase");
  }, [printJob, phaseNames]);

  const q = search.trim().toLowerCase();
  const currentExercise = tab === "exercise" && exerciseId ? exercises.find((e) => e.id === exerciseId) || null : null;
  const currentStudent = tab === "student" && studentId ? students.find((s) => s.id === studentId) || null : null;

  // ── Print ──
  const { letterhead, initialFormat } = usePrintSetup();
  const printAppendix = useMemo(
    () => [...gradeScaleAppendix(printJob?.gradeScale ?? null), ...(printJob?.answers ?? [])],
    [printJob],
  );
  const printDated = Boolean(printJob?.when);
  const printFormat = useMemo(
    () => (printDated ? withoutGeneratedWord(initialFormat) : initialFormat),
    [printDated, initialFormat],
  );
  // The full-width line under the title, in plain words: what the sheet is
  // about, then each filter by name —
  //   "Phase: Phase III  |  Batch: Batch I  |  Activity: Assignment (We Do)"
  // A filter left at "all" is not mentioned.
  const filterWords = (job: PrintJob) => {
    const d = applied?.draft;
    // Up to three picks by name, then a count.
    const named = (values: string[], label: (v: string) => string, noun: string) =>
      values.length > 3 ? `${values.length} ${noun}` : values.map(label).join(", ");
    const batchText = (id: string) => {
      const meta = batchMeta.get(id);
      if (!meta) return batchNameById.get(id) || "Batch";
      // The phase is already on the line when it was filtered on.
      return meta.phase && !d?.phases.length ? `${meta.name} (${meta.phase})` : meta.name;
    };
    const parts: string[] = [];
    if (d?.phases.length) parts.push(`Phase: ${d.phases.join(", ")}`);
    if (d?.batches.length) parts.push(`Batch: ${named(d.batches, batchText, "batches")}`);
    // One exercise's sheet: only who it covers (phase / batch) applies.
    if (d && !job.byExercise) {
      if (d.activities.length) parts.push(`Activity: ${named(d.activities, activityName, "activities")}`);
      if (d.exerciseIds.length) {
        parts.push(`Exercises: ${named(d.exerciseIds, (id) => exercises.find((e) => e.id === id)?.name || "Exercise", "exercises")}`);
      }
    }
    if (job.scopeNote) parts.push(`Printed for: ${job.scopeNote}`);
    return [job.subject, ...parts].filter(Boolean).join("   |   ");
  };
  const printMeta = useMemo(() => ({
    title: printJob?.title || "Course Report",
    // The course alone — the letterhead adds "· Generated …" after it, and
    // the phase / batch picks are on the filter line.
    scope: courseName,
    generated: printJob?.when ? runDateLine(printJob.when) : new Date().toLocaleString(),
    // The Excel's own date line: the start, without a "Generated:" in front.
    dateLine: printJob?.when ? runDateLine(printJob.when) : undefined,
    filters: printJob ? filterWords(printJob) : "",
    ...letterhead,
  }), [printJob, courseName, letterhead, applied]); // eslint-disable-line react-hooks/exhaustive-deps
  const printSnapshot = useMemo(
    () => ({ draft: {}, rows: [] as ServiceMapping[], generated: printMeta.generated }),
    [printMeta.generated],
  );

  const pickedOr = <T extends { id: string }>(rows: T[]) => {
    const picked = rows.filter((r) => selected.has(r.id));
    return picked.length ? picked : rows;
  };
  const scopeNote = (count: number, total: number, noun: string) =>
    count && count < total ? `${count} selected ${noun}${count === 1 ? "" : "s"}` : "";

  // Average over COMPLETED attempts only: a half-done attempt's percentage
  // is not a result yet and would drag the figure down.
  const tallies = (ex: ReportExercise) => {
    let attempted = 0, completed = 0, pctSum = 0, pctN = 0;
    const set = rosterFor(ex);
    for (const s of set) {
      const r = resultOf(ex.id, s.id);
      if (r.status !== "not-started") attempted += 1;
      if (r.status === "completed") {
        completed += 1;
        if (r.percent != null) { pctSum += r.percent; pctN += 1; }
      }
    }
    return { students: set.length, attempted, completed, avg: pctN ? pctSum / pctN : null };
  };
  // ── Excel — the laid-out workbook ──
  // Title band: the client and, for a degree programme, its degree ("STC -
  // B.Sc"); otherwise the course.
  const excelTitle = (() => {
    const client = String(courseData?.clientName || "").trim();
    const degree = courseData?.studentType === "degree-program" ? String(courseData?.degree || "").trim() : "";
    return [client, degree].filter(Boolean).join(" - ") || courseName;
  })();
  const excelBase = (filename: string, fields: ExcelField[]): CourseExcelBase => ({
    title: excelTitle,
    courseName,
    showPhase: phaseNames.length > 0,
    batchInfo: (id) => batchMeta.get(id),
    phoneOf: studentPhone,
    filename,
    fields,
  });
  /** The preview's ticked columns, each with the header it has there. */
  const excelFields = (keys: string[]): ExcelField[] => {
    const columnOf = new Map((printFields || []).map((f) => [f.key, f.column]));
    return keys.map((key) => ({ key, label: columnOf.get(key) || key }));
  };
  const linesOf = (list: ReportStudent[]) => studentLines(list, batchOptions, batchMeta);
  /** The lines of the picked batches only, when batches were picked. */
  const pickedLines = (list: ReportStudent[]) => {
    const lines = linesOf(list);
    return appliedBatches.length ? lines.filter((l) => appliedBatches.includes(l.batchId)) : lines;
  };
  /** An exercise sheet's lines: each student once, as the screen and the
   *  printout list them (see exerciseSheetLines). */
  const exerciseLines = (ex: ReportExercise, list: ReportStudent[]) =>
    exerciseSheetLines(linesOf(list), ex, phaseOfExercise(ex), appliedBatches);
  /** Each student's questions and answers in one exercise, in the order of
   *  `list` (the table above them), each under the batch the exercise's
   *  sheet lists them in. */
  const answerTables = (ex: ReportExercise, list: ReportStudent[]) => {
    const lineOf = new Map(exerciseLines(ex, list).map((l) => [l.student.id, l]));
    const entries = list.map((s) => {
      const l = lineOf.get(s.id);
      const place = placeOf(s);
      return { student: s, phase: l?.phase || place.phase, batch: l?.batch || place.batch };
    });
    return answerAppendix(answerSections(ex, entries, resultOf, questionsOf, { showPhase: phaseNames.length > 0 }), ex.graded);
  };

  const visibleExercises = filteredExercises.filter((ex) => matches(q, ex.name, ex.location, ex.activity));
  const visibleStudents = roster.filter((s) => matches(q, s.name, s.regNo, s.email));

  // ── Report Type: the Assessment and Module reports ──
  const appliedType: ReportType = applied?.draft.reportType || "";
  const [scoreMode, setScoreMode] = useState<ScoreMode>("percent");
  const [exporting, setExporting] = useState(false);
  /** One line per student per batch (phase → batch → name), only the
   *  picked batches' lines when batches were picked. */
  const reportLines = useMemo(() => {
    if (!appliedType) return [];
    const lines = studentLines(visibleStudents, batchOptions, batchMeta);
    return appliedBatches.length ? lines.filter((l) => appliedBatches.includes(l.batchId)) : lines;
  }, [appliedType, visibleStudents, batchOptions, batchMeta, appliedBatches]);
  const lineBatch = useCallback((l: StudentLine) => l.batch, []);
  const lineTrainer = useCallback((l: StudentLine) => (batchMeta.get(l.batchId)?.trainers || []).join(" & "), [batchMeta]);

  const assessmentPicked = Boolean(applied && (applied.draft.activities.length || applied.draft.exerciseIds.length));
  const assessmentReport = useMemo(
    () => (appliedType === "assessment"
      ? buildAssessmentReport(assessmentExercises(filteredExercises, assessmentPicked), reportLines, resultOf)
      : null),
    [appliedType, filteredExercises, assessmentPicked, reportLines, resultOf],
  );

  // The Module report reads the I Do material too (slide quizzes and slide
  // programs), so it loads on its own — once the type is picked.
  const moduleQuery = useQuery({
    queryKey: ["courseReport", "modules", courseId],
    queryFn: () => loadModuleModel(courseId),
    enabled: Boolean(courseId) && (draft.reportType === "module" || appliedType === "module"),
    staleTime: 60_000,
  });
  const moduleReport = useMemo(
    () => (appliedType === "module" && moduleQuery.data
      ? buildModuleReport(moduleQuery.data, reportLines, applied?.draft.modules || [])
      : null),
    [appliedType, moduleQuery.data, reportLines, applied],
  );
  // The Modules filter: the course's modules, narrowed by the Phase pick (a
  // module without a phase sits under the first phase).
  const moduleOptions = useMemo(
    () => courseModules(courseData)
      .filter((m) => !draft.phases.length || draft.phases.includes(m.phase || phaseNames[0] || ""))
      .map((m) => ({ value: m.id, label: m.phase && phaseNames.length > 1 ? `${m.title} (${m.phase})` : m.title })),
    [courseData, draft.phases, phaseNames],
  );

  /** "Phase : Phase I   |   Batch : Batch A" — what the sheet was run for. */
  const scopeLineOf = (d: Draft) => {
    const parts: string[] = [];
    if (d.phases.length) parts.push(`Phase : ${d.phases.join(", ")}`);
    if (d.batches.length) parts.push(`Batch : ${d.batches.map((id) => batchMeta.get(id)?.name || batchNameById.get(id) || "Batch").join(", ")}`);
    if (d.reportType === "assessment" && d.activities.length) parts.push(`Activity : ${d.activities.map(activityName).join(", ")}`);
    if (d.reportType === "module" && d.modules.length) {
      const names = d.modules.map((id) => moduleOptions.find((o) => o.value === id)?.label || "Module");
      parts.push(`Module : ${names.length > 3 ? `${names.length} modules` : names.join(", ")}`);
    }
    return parts.join("   |   ");
  };
  const specialReady = appliedType === "assessment" ? Boolean(assessmentReport?.exercises.length && assessmentReport.rows.length)
    : appliedType === "module" ? Boolean(moduleReport?.modules.length && moduleReport.lines.length)
      : false;
  const downloadExcel = async () => {
    if (!applied || !specialReady) return;
    setExporting(true);
    try {
      const kind = appliedType === "assessment" ? "Assessment-Report" : "Module-Report";
      const base = {
        title: excelTitle,
        courseName,
        showPhase: phaseNames.length > 0,
        batchInfo: (id: string) => batchMeta.get(id),
        scopeLine: scopeLineOf(applied.draft),
        // Named for when the work it covers was scheduled (today only when
        // nothing in it is dated).
        filename: `${fileSafe(`${courseName}-${kind}`)}-${
          (appliedType === "assessment"
            ? (assessmentReport ? runDateOf(assessmentReport.exercises)?.file : "")
            : moduleReport?.when?.file)
          || new Date().toISOString().slice(0, 10)}`,
      };
      if (appliedType === "assessment" && assessmentReport) {
        await exportAssessmentWorkbook({ ...base, report: assessmentReport, scoreMode, questionsOf });
      } else if (appliedType === "module" && moduleReport) {
        await exportModuleWorkbook({ ...base, report: moduleReport });
      }
    } catch (err) {
      console.error("Course Report Excel export failed", err);
      toast.error("Couldn't build the Excel file. Please try again.");
    } finally {
      setExporting(false);
    }
  };
  /** Preview & Print of the generated list (the action row's button). */
  const printList = (layout: PrintLayout) => {
    if (tab === "exercise") {
      setPrintJob({
        layout,
        blocks: exerciseListBlocks(visibleExercises, tallies, (ex) =>
          ex.startDate || ex.endDate ? `${startDateTime(ex.startDate) || "—"} – ${startDateTime(ex.endDate) || "—"}` : "—"),
        title: "Exercise Report",
        subject: "",
        byExercise: false,
        fileBase: `${courseName}-Exercise-Report`,
        when: runDateOf(visibleExercises),
        gradeScale: buildGradeScale(visibleExercises, pickedLines(roster), resultOf),
        scopeNote: "",
      });
      return;
    }
    const chosen = pickedOr(visibleStudents);
    setPrintJob({
      layout,
      blocks: layout === "student-totals"
        ? studentTotalsBlocks(studentLines(chosen, batchOptions, batchMeta), printSources, phaseNames.length > 0)
        : studentBlocks(layout as "student-exercises" | "student-questions", chosen, filteredExercises, printSources),
      // Totals: one "completed / set" column per activity.
      fields: layout === "student-totals" ? studentTotalsFields(activityCols) : undefined,
      excel: layout === "student-totals"
        ? (filename, fields) => buildTotalsWorkbook({
          ...excelBase(filename, fields), lines: linesOf(chosen), totalsOf, exerciseCount: filteredExercises.length, activities: activityCols,
          exercises: filteredExercises,
          gradeScale: buildGradeScale(filteredExercises, pickedLines(chosen), resultOf),
        })
        : layout === "student-exercises"
          // The team's tracker: each student once, a column group per exercise.
          ? (filename, fields) => buildTrackerWorkbook({
            ...excelBase(filename, fields),
            exercises: filteredExercises,
            lines: onePerStudent(linesOf(chosen), appliedBatches),
            resultOf,
            totalsOf,
            appliesTo,
          })
          : (filename, fields) => buildExerciseWorkbook({
          ...excelBase(filename, fields),
          exercises: filteredExercises,
          linesFor: (ex) => exerciseLines(ex, chosen.filter((st) => appliesTo(ex, st))),
          resultOf,
          questionsOf,
          totalsOf,
        }),
      title: "Student Report",
      subject: "",
      byExercise: false,
      fileBase: `${courseName}-Student-Report`,
      when: runDateOf(filteredExercises),
      gradeScale: buildGradeScale(filteredExercises, pickedLines(chosen), resultOf),
      scopeNote: scopeNote(chosen.length, visibleStudents.length, "student"),
    });
  };

  // ── Navigation ──
  const goBack = () => {
    if (tab === "exercise" && exerciseId) { setExerciseId(""); return; }
    if (tab === "student" && studentId) { setStudentId(""); return; }
    if (returnTo) router.push(returnTo);
    else router.back();
  };
  const switchTab = (next: Tab) => {
    // The By Exercise / By Student lists are the standard report: picking one
    // leaves the Assessment / Module report, keeping the other picks.
    if (appliedType || draft.reportType) {
      setDraft((d) => ({ ...d, reportType: "" }));
      setApplied((a) => (a ? { ...a, draft: { ...a.draft, reportType: "" } } : a));
    }
    if (next === tab) return;
    setTab(next);
    setDrawer(null);
  };
  const openDailyReport = () => {
    // This page mirrors its view into the URL, so returning to it reopens the
    // same view — with its own returnTo intact, so Back still reaches Course
    // Actions from there.
    const here = `${window.location.pathname}${window.location.search}`;
    const q = new URLSearchParams({ courseId, returnTo: here });
    router.push(`${DAILY_REPORT_PATH}?${q.toString()}`);
  };

  // ── Render ──
  if (!courseId) {
    return (
      <Centered icon={<BookOpen size={20} />} title="No course selected" body="Open the Report from a course's Course Actions." />
    );
  }

  // While an Assessment / Module report is on screen neither list is.
  const activeTab: Tab | null = appliedType && !currentExercise && !currentStudent ? null : tab;

  const batchesOf = (ex: ReportExercise) =>
    ex.batchIds && batchOptions.length > 1
      ? [...ex.batchIds].map((id) => batchNameById.get(id)).filter(Boolean).join(", ")
      : "";

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-3 py-3 sm:px-4">
      {/* ── Header — back + title + course on the left, the two kinds of
           list on the right. Kept to one band so the list gets the room. ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={goBack}
            title={currentExercise ? "Back to exercises" : currentStudent ? "Back to students" : "Back"}
            aria-label={currentExercise ? "Back to exercises" : currentStudent ? "Back to students" : "Back"}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-control border border-hairline-strong bg-surface text-subtle transition-colors hover:bg-row-hover hover:text-heading"
          >
            <ArrowLeft size={15} />
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-semibold leading-tight tracking-[-0.01em] text-heading">Course Report</h1>
            <p className="truncate text-xs text-subtle" title={courseName}>
              {courseName}
              {!isLoading && ` · ${exercises.length} exercise${exercises.length === 1 ? "" : "s"} · ${students.length} student${students.length === 1 ? "" : "s"}`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex overflow-hidden rounded-control border border-hairline-strong bg-surface" role="tablist">
            {([
              { key: "exercise" as const, label: "By Exercise", icon: <ClipboardList size={13} /> },
              { key: "student" as const, label: "By Student", icon: <UsersRound size={13} /> },
            ]).map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={activeTab === t.key}
                onClick={() => switchTab(t.key)}
                className={`inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-medium transition-colors ${
                  activeTab === t.key ? "bg-brand-strong text-white" : "text-body hover:bg-row-hover"
                }`}
              >
                {t.icon} {t.label}
              </button>
            ))}
          </div>
          {/* A separate page, not a third view of this one — so a plain
              button beside the tabs, not a tab. */}
          <button
            type="button"
            onClick={openDailyReport}
            className="inline-flex h-9 items-center gap-1.5 rounded-control border border-hairline-strong bg-surface px-3.5 text-xs font-medium text-body transition-colors hover:border-brand hover:text-brand-strong"
          >
            <CalendarDays size={13} /> Daily Report
          </button>
        </div>
      </div>

      {/* ── Filters ──
           The lists (exercise list, student list): Search, then the report
           filters, then Reset · Preview & Print · Generate Report — nothing
           is listed until Generate. On one exercise or one student only
           Search applies. */}
      {currentExercise ? null : currentStudent ? (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-hairline bg-surface px-3 py-2.5 shadow-xs">
          <label className="flex min-w-[220px] flex-1 flex-col gap-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-subtle">Search</span>
            <span className="relative">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={currentStudent ? "Search exercises…" : "Search students…"}
                className="h-9 w-full rounded-control border border-hairline-strong bg-surface pl-8 pr-8 text-xs text-body focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
              />
              {search && (
                <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-heading">
                  <X size={14} />
                </button>
              )}
            </span>
          </label>
        </div>
      ) : (
        <div className="shrink-0 rounded-xl border border-hairline bg-surface px-3 pb-2.5 pt-3.5 shadow-xs">
          {/* One row of fields, each named on its border. */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-3.5">
            <BorderLabel label="Report Type" className={`${REPORT_FIELD} flex-[1_1_170px] sm:max-w-[220px]`}>
              <MappingSingleFilter
                label="Report Type"
                options={REPORT_TYPE_OPTIONS}
                value={draft.reportType}
                onChange={(v) => setDraft((d) => ({ ...d, reportType: (v as ReportType) || "" }))}
                placeholder="Exercise / Student"
                anyLabel="Exercise / Student (lists)"
              />
            </BorderLabel>
            <BorderLabel label="Search" className="min-w-[220px] flex-[2_1_240px]">
              <span className="relative block">
                <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tab === "exercise" && !draft.reportType && !appliedType ? "Search exercises in the report…" : "Search students in the report…"}
                  className="h-9 w-full rounded-[10px] border border-[#e7ddd1] bg-surface pl-8 pr-8 text-xs text-body shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
                {search && (
                  <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-heading">
                    <X size={14} />
                  </button>
                )}
              </span>
            </BorderLabel>
            {phaseOptions.length > 0 && (
              <BorderLabel label="Phase" className={`${REPORT_FIELD} flex-[1_1_140px] sm:max-w-[200px]`}>
                <MappingMultiFilter label="Phases" options={phaseOptions} value={draft.phases} onChange={(v) => setPick("phases", v)} placeholder="All phases" />
              </BorderLabel>
            )}
            {batchOptions.length > 0 && (
              <BorderLabel label="Batch" className={`${REPORT_FIELD} flex-[1_1_150px] sm:max-w-[220px]`}>
                <MappingMultiFilter
                  label="Batches"
                  options={draftBatchOptions}
                  value={draft.batches.filter((b) => draftBatchOptions.some((o) => o.value === b))}
                  onChange={(v) => setPick("batches", v)}
                  placeholder="All batches"
                  emptyLabel="No batches in the selected phases"
                />
              </BorderLabel>
            )}
            {draft.reportType === "module" ? (
              <BorderLabel label="Modules" className={`${REPORT_FIELD} flex-[1_1_180px] sm:max-w-[260px]`}>
                <MappingMultiFilter
                  label="Modules"
                  options={moduleOptions}
                  value={draft.modules.filter((id) => moduleOptions.some((o) => o.value === id))}
                  onChange={(v) => setPick("modules", v)}
                  placeholder="All modules"
                  emptyLabel="No modules in the selected phases"
                />
              </BorderLabel>
            ) : (
              <>
                <BorderLabel label="Activity" className={`${REPORT_FIELD} flex-[1_1_150px] sm:max-w-[220px]`}>
                  <MappingMultiFilter
                    label="Activities"
                    options={activityOptions}
                    value={draft.activities.filter((a) => activityOptions.some((o) => o.value === a))}
                    onChange={(v) => setPick("activities", v)}
                    placeholder={draft.reportType === "assessment" ? "Assessments (You Do)" : "All activities"}
                  />
                </BorderLabel>
                <BorderLabel label="Exercises" className={`${REPORT_FIELD} flex-[1_1_160px] sm:max-w-[240px]`}>
                  <MappingMultiFilter
                    label="Exercises"
                    options={exerciseOptions}
                    value={draft.exerciseIds.filter((id) => exerciseOptions.some((o) => o.value === id))}
                    onChange={(v) => setPick("exerciseIds", v)}
                    placeholder="All exercises"
                    emptyLabel="No exercises for these filters"
                  />
                </BorderLabel>
              </>
            )}
          </div>

          {/* What the report shows (once generated) and its actions — one line. */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5 border-t border-[#ece3d8] pt-2.5">
            <div className="min-w-0 flex-1">
              {draft.reportType === "assessment" && appliedType !== "assessment" ? (
                <p className="text-xs text-subtle">
                  <span className="font-semibold text-heading">Assessment Report</span> — every student&apos;s marks in each assessment
                  (the graded You Do work, unless you pick Activities or Exercises), with the average and performance level.
                  Then <span className="font-semibold text-heading">Generate Report</span>.
                </p>
              ) : draft.reportType === "module" && appliedType !== "module" ? (
                <p className="text-xs text-subtle">
                  <span className="font-semibold text-heading">Module Report</span> — for each module, how many I Do, We Do, You Do and
                  assessments each student completed (assessments in their own column). Then <span className="font-semibold text-heading">Generate Report</span>.
                </p>
              ) : !applied && (
                <p className="text-xs text-subtle">
                  Pick what you need, then <span className="font-semibold text-heading">Generate Report</span>
                  {tab === "student" ? " — e.g. Phase III to list that phase's students." : "."}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetReport}
                disabled={!draftTouched && !applied}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#e2dbd3] bg-surface px-3.5 text-xs font-medium text-body transition-colors hover:bg-row-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw size={14} className="text-subtle" /> Reset
              </button>
              {draft.reportType || appliedType ? (
                <NextStepGlow active={nudge.isFresh && !nudge.seen}>
                  <button
                    type="button"
                    onClick={() => { nudge.markSeen(); void downloadExcel(); }}
                    disabled={!specialReady || exporting}
                    title={!appliedType ? "Generate the report first" : undefined}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-brand-300 bg-surface px-3.5 text-xs font-semibold text-brand-strong transition-colors hover:border-brand-400 hover:bg-brand-wash disabled:cursor-not-allowed disabled:border-[#e2dbd3] disabled:text-faint"
                  >
                    {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Download Excel
                  </button>
                </NextStepGlow>
              ) : (
              <NextStepGlow active={nudge.isFresh && !nudge.seen}>
                <PrintMenu
                  outline
                  layouts={tab === "exercise" ? ["exercise-list"] : ["student-totals", "student-exercises", "student-questions"]}
                  scopeLabel={tab === "exercise"
                    ? `${visibleExercises.length} exercise${visibleExercises.length === 1 ? "" : "s"}`
                    : selected.size ? `${pickedOr(visibleStudents).length} selected` : `all ${visibleStudents.length}`}
                  disabled={!applied || (tab === "exercise" ? !visibleExercises.length : !visibleStudents.length)}
                  onPick={(layout) => { nudge.markSeen(); printList(layout); }}
                />
              </NextStepGlow>
              )}
              <button type="button" className={REPORT_PRIMARY_BTN} onClick={() => generate()} disabled={isLoading || !courseData}>
                <FileText className="size-4" strokeWidth={2.25} /> Generate Report
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Body ── */}
      {isLoading ? (
        <div className="flex flex-1 items-center justify-center gap-2 py-16 text-xs text-subtle">
          <Loader2 size={16} className="animate-spin" /> Loading course results…
        </div>
      ) : isError || !courseData ? (
        <Centered icon={<SearchX size={20} />} title="Couldn't load this course" body="Check the connection and reload the page." />
      ) : !applied && !currentExercise && !currentStudent ? (
        <ReportEmptyState />
      ) : appliedType === "assessment" && assessmentReport && !currentExercise && !currentStudent ? (
        <AssessmentReportView
          report={assessmentReport}
          showPhase={phaseNames.length > 0}
          batchName={lineBatch}
          scoreMode={scoreMode}
          onScoreMode={setScoreMode}
          onOpenExercise={(id) => { setTab("exercise"); setExerciseId(id); }}
          onOpenStudent={(id) => { setTab("student"); setStudentId(id); }}
          coverage={assessmentPicked ? "Graded exercises in your Activity / Exercise picks." : "The course's graded You Do assessments."}
        />
      ) : appliedType === "module" && !currentExercise && !currentStudent ? (
        moduleQuery.isError ? (
          <Centered icon={<SearchX size={20} />} title="Couldn't load the modules" body="Check the connection and Generate Report again." />
        ) : !moduleReport ? (
          <div className="flex flex-1 items-center justify-center gap-2 py-16 text-xs text-subtle">
            <Loader2 size={16} className="animate-spin" /> Counting I Do, We Do, You Do and assessments by module…
          </div>
        ) : (
          <ModuleReportView
            report={moduleReport}
            showPhase={phaseNames.length > 0}
            batchName={lineBatch}
            trainerOf={lineTrainer}
            onOpenStudent={(id) => { setTab("student"); setStudentId(id); }}
            slideExercisesRead={moduleQuery.data?.slideExercisesRead !== false}
          />
        )
      ) : tab === "exercise" && !currentExercise ? (
        <ExerciseList
          rows={visibleExercises}
          tallies={tallies}
          batchesOf={batchesOf}
          onView={(id) => setExerciseId(id)}
        />
      ) : tab === "exercise" && currentExercise ? (
        <ExerciseResults
          exercise={currentExercise}
          roster={rosterFor(currentExercise)}
          resultOf={resultOf}
          selected={selected}
          setSelected={setSelected}
          onView={(sid) => setDrawer({ exerciseId: currentExercise.id, studentId: sid })}
          onPrint={(layout, visible) => {
            const chosen = pickedOr(visible);
            const withAnswers = layout === "exercise-answers";
            setPrintJob({
              layout,
              blocks: exerciseBlocks(layout === "exercise-questions" ? layout : "exercise-summary", currentExercise, chosen, printSources),
              // A non-graded exercise prints without its marks columns.
              fields: layout === "exercise-questions"
                ? exerciseQuestionFields(exerciseQuestionColumns(currentExercise, chosen, printSources), currentExercise.graded)
                : exerciseSummaryFields(currentExercise.graded),
              excel: (filename, fields) => buildExerciseWorkbook({
                ...excelBase(filename, fields),
                exercises: [currentExercise],
                linesFor: (ex) => exerciseLines(ex, chosen),
                resultOf,
                questionsOf,
                totalsOf,
                answers: withAnswers,
              }),
              title: `${currentExercise.activity} Report`,
              subject: `Exercise: ${currentExercise.name}${withAnswers ? "   |   Questions & Answers" : ""}`,
              answers: withAnswers ? answerTables(currentExercise, chosen) : undefined,
              byExercise: true,
              fileBase: `${courseName}-${currentExercise.name}`,
              when: runDateOf([currentExercise]),
              gradeScale: buildGradeScale([currentExercise], exerciseLines(currentExercise, chosen), resultOf),
              scopeNote: scopeNote(chosen.length, visible.length, "student"),
            });
          }}
        />
      ) : tab === "student" && !currentStudent ? (
        <StudentList
          rows={visibleStudents}
          batchOptions={batchOptions}
          batchMeta={batchMeta}
          showPhase={phaseNames.length > 0}
          totalsOf={totalsOf}
          activityCols={activityCols}
          exerciseCount={filteredExercises.length}
          selected={selected}
          setSelected={setSelected}
          onView={(id) => setStudentId(id)}
        />
      ) : currentStudent ? (
        <StudentResults
          student={currentStudent}
          rows={filteredExercises.filter((ex) => appliesTo(ex, currentStudent) && matches(q, ex.name, ex.location, ex.activity))}
          totals={totalsOf(currentStudent)}
          resultOf={resultOf}
          questionsOf={questionsOf}
          expanded={expanded}
          setExpanded={setExpanded}
          onPrint={(layout) => setPrintJob({
            layout,
            blocks: studentBlocks(layout as "student-exercises" | "student-questions", [currentStudent], filteredExercises, printSources),
            excel: layout === "student-exercises"
              ? (filename, fields) => buildTrackerWorkbook({
                ...excelBase(filename, fields),
                exercises: filteredExercises.filter((ex) => appliesTo(ex, currentStudent)),
                lines: onePerStudent(linesOf([currentStudent]), appliedBatches),
                resultOf,
                totalsOf,
                appliesTo,
              })
              : (filename, fields) => buildExerciseWorkbook({
                ...excelBase(filename, fields),
                exercises: filteredExercises.filter((ex) => appliesTo(ex, currentStudent)),
                linesFor: (ex) => exerciseLines(ex, [currentStudent]),
                resultOf,
                questionsOf,
                totalsOf,
              }),
            title: "Student Report",
            subject: `Student: ${currentStudent.name}${currentStudent.regNo ? ` (${currentStudent.regNo})` : ""}`,
            byExercise: false,
            fileBase: `${courseName}-${currentStudent.name}`,
            when: runDateOf(filteredExercises.filter((ex) => appliesTo(ex, currentStudent))),
            scopeNote: "",
          })}
        />
      ) : (
        <Centered icon={<SearchX size={20} />} title="Not found" body="This item is no longer part of the course." />
      )}

      {/* ── E3: one student's questions in one exercise ── */}
      <StudentDrawer
        open={Boolean(drawer)}
        exercise={drawer ? exercises.find((e) => e.id === drawer.exerciseId) || null : null}
        student={drawer ? students.find((s) => s.id === drawer.studentId) || null : null}
        resultOf={resultOf}
        questionsOf={questionsOf}
        onClose={() => setDrawer(null)}
        onPrint={(exercise, student, layout) => {
          setDrawer(null);
          const withAnswers = layout === "exercise-answers";
          setPrintJob({
            layout,
            blocks: exerciseBlocks(withAnswers ? "exercise-summary" : "exercise-questions", exercise, [student], printSources),
            fields: withAnswers
              ? exerciseSummaryFields(exercise.graded)
              : exerciseQuestionFields(exerciseQuestionColumns(exercise, [student], printSources), exercise.graded),
            excel: (filename, fields) => buildExerciseWorkbook({
              ...excelBase(filename, fields),
              exercises: [exercise],
              linesFor: (ex) => exerciseLines(ex, [student]),
              resultOf,
              questionsOf,
              totalsOf,
              answers: withAnswers,
            }),
            title: `${exercise.activity} Report`,
            subject: `Exercise: ${exercise.name}   |   Student: ${student.name}${withAnswers ? "   |   Questions & Answers" : ""}`,
            answers: withAnswers ? answerTables(exercise, [student]) : undefined,
            byExercise: true,
            fileBase: `${courseName}-${exercise.name}-${student.name}`,
            when: runDateOf([exercise]),
            scopeNote: "",
            reopenDrawer: { exerciseId: exercise.id, studentId: student.id },
          });
        }}
      />

      <PrintPreviewModal
        open={Boolean(printJob)}
        onClose={() => {
          if (printJob?.reopenDrawer) setDrawer(printJob.reopenDrawer);
          setPrintJob(null);
        }}
        snapshot={printSnapshot}
        blocks={printJob?.blocks || []}
        letterhead={letterhead}
        initialFormat={printFormat}
        meta={printMeta}
        fields={printFields}
        defaultEnabled={printJob ? (printJob.fields ?? LAYOUT_FIELDS[printJob.layout]).defaults : undefined}
        // Named for when the exercises ran (the download date only for
        // work with no start date).
        filenameBase={printJob ? `${fileSafe(printJob.fileBase)}-${printJob.when?.file || new Date().toISOString().slice(0, 10)}` : undefined}
        keepBlocksTogether
        noFillerRows
        // The totals sheet merges Phase / Batch but numbers every student.
        serialPerRow={printJob?.layout === "student-totals"}
        // The Grade Scale under the table.
        appendix={printAppendix}
        // Student sheets download as the laid-out workbook, with the
        // columns ticked here — the same as the PDF.
        exportExcel={printJob?.excel
          ? async (_table, _meta, filename, keys) => saveBook(await printJob.excel!(filename, excelFields(keys)), filename)
          : undefined}
        // The same workbook, drawn in the preview's Excel View.
        excelView={printJob?.excel
          ? async (keys) => workbookGrids(await printJob.excel!(printJob.fileBase, excelFields(keys)))
          : undefined}
      />
    </div>
  );
}

// ─── Pieces ─────────────────────────────────────────────────────────────────

/** A filter field with its name on the top border — keeps the filter bar
 *  to one row instead of a label line over every field. */
function BorderLabel({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`relative ${className || ""}`}>
      {children}
      <span className="pointer-events-none absolute -top-[7px] left-2.5 z-[1] bg-surface px-1 text-[10.5px] font-medium leading-[14px] text-subtle">
        {label}
      </span>
    </div>
  );
}

function Centered({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
      <span className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-wash text-brand-strong">{icon}</span>
      <p className="text-sm font-semibold text-heading">{title}</p>
      <p className="mt-1 text-xs text-subtle">{body}</p>
    </div>
  );
}

/** One headline number on the exercise card: icon, label, value, a hint. */
function StatTile({ icon: Icon, color, bg, label, value, hint }: {
  icon: React.ComponentType<{ size?: number }>;
  color: string;
  bg: string;
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-hairline bg-surface px-3 py-2.5">
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg" style={{ background: bg, color }}>
        <Icon size={17} />
      </span>
      <div className="min-w-0">
        <div className="text-2xs font-medium text-subtle">{label}</div>
        <div className="text-lg font-bold leading-tight tabular-nums text-heading">{value}</div>
        {hint && <div className="truncate text-2xs text-faint" title={hint}>{hint}</div>}
      </div>
    </div>
  );
}

function Card({ children, toolbar, scrollRef }: {
  children: React.ReactNode;
  toolbar?: React.ReactNode;
  /** The box the rows scroll in. */
  scrollRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-xs">
      {toolbar && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2.5">{toolbar}</div>}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto">{children}</div>
    </div>
  );
}

function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-3 py-10 text-center text-xs text-subtle">{text}</td>
    </tr>
  );
}

function ViewButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      aria-label={label}
      className="inline-flex h-7 items-center gap-1 rounded-chip border border-hairline-strong bg-surface px-2.5 text-2xs font-semibold text-body transition-colors hover:border-brand-500/40 hover:text-brand-strong"
    >
      <Eye size={12} /> View
    </button>
  );
}

/** Header-checkbox state for the rows on screen. */
function useSelection(rows: { id: string }[], selected: Set<string>, setSelected: (s: Set<string>) => void) {
  const onScreen = rows.filter((r) => selected.has(r.id)).length;
  const all = rows.length > 0 && onScreen === rows.length;
  const toggleAll = (checked: boolean) => {
    const next = new Set(selected);
    rows.forEach((r) => (checked ? next.add(r.id) : next.delete(r.id)));
    setSelected(next);
  };
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(id); else next.delete(id);
    setSelected(next);
  };
  const picked = rows.filter((r) => selected.has(r.id)).length;
  return { all, some: onScreen > 0, toggleAll, toggle, picked };
}

const THEAD = "sticky top-0 z-[1] bg-canvas";

// E1 ────────────────────────────────────────────────────────────────────────
function ExerciseList({
  rows, tallies, batchesOf, onView,
}: {
  rows: ReportExercise[];
  tallies: (ex: ReportExercise) => { students: number; attempted: number; completed: number; avg: number | null };
  /** "batch1" when the exercise is set for some batches only, else "". */
  batchesOf: (ex: ReportExercise) => string;
  onView: (id: string) => void;
}) {
  const cols = 10;
  return (
    <Card toolbar={(
      <>
        <span className="text-xs text-subtle">{rows.length} exercise{rows.length === 1 ? "" : "s"}</span>
        <span className="text-2xs text-faint">Avg % is over completed attempts</span>
      </>
    )}>
      <table className="w-full min-w-[900px] border-collapse lg:min-w-0">
        <thead className={THEAD}>
          <tr>
            <th className={`${TH} w-10 text-right`}>#</th>
            <th className={TH}>Name</th>
            <th className={TH}>Activity</th>
            <th className={TH}>Module › Topic</th>
            <th className={`${TH} text-right`}>Questions</th>
            <th className={`${TH} text-right`}>Total Marks</th>
            {/* Students who started it, of those it is set for. */}
            <th className={`${TH} text-right`}>Students</th>
            <th className={`${TH} text-right`}>Completed</th>
            <th className={`${TH} text-right`}>Avg %</th>
            <th className={`${TH} text-right`}>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow colSpan={cols} text="No exercises match these filters." />}
          {rows.map((ex, i) => {
            const t = tallies(ex);
            const batches = batchesOf(ex);
            return (
              <tr key={ex.id} onClick={() => onView(ex.id)} className="cursor-pointer border-t border-hairline transition-colors hover:bg-row-hover">
                <td className={`${TD_NUM} text-faint`}>{i + 1}</td>
                <td className={`${TD} max-w-[260px]`}>
                  <span className="block truncate font-semibold text-heading" title={ex.name}>{ex.name}</span>
                  {(ex.startDate || ex.endDate) && (
                    <span className="block text-2xs text-faint">{startDateTime(ex.startDate) || "—"} – {startDateTime(ex.endDate) || "—"}</span>
                  )}
                  {batches && <span className="block truncate text-2xs text-faint" title={batches}>Batch: {batches}</span>}
                </td>
                <td className={TD}><TypeChip exercise={ex} /></td>
                <td className={`${TD} max-w-[240px]`}><span className="block truncate" title={ex.location}>{ex.location || <Dash />}</span></td>
                <td className={TD_NUM}>{ex.questionCount}</td>
                <td className={TD_NUM}>{ex.graded ? round1(ex.totalMarks) : <span className="text-2xs text-faint">Non-graded</span>}</td>
                <td className={TD_NUM}>{t.attempted} / {t.students}</td>
                <td className={TD_NUM}>{t.completed} / {t.students}</td>
                <td className={TD_NUM}>{t.avg == null ? <Dash /> : formatPercent(t.avg)}</td>
                <td className={`${TD} text-right`}><ViewButton onClick={() => onView(ex.id)} label={`View ${ex.name}`} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

// E2 ────────────────────────────────────────────────────────────────────────
function ExerciseResults({
  exercise, roster, resultOf, selected, setSelected, onView, onPrint,
}: {
  exercise: ReportExercise;
  /** The students this exercise is set for (batch filter applied). */
  roster: ReportStudent[];
  resultOf: (exId: string, stId: string) => StudentResult;
  selected: Set<string>;
  setSelected: (s: Set<string>) => void;
  onView: (studentId: string) => void;
  onPrint: (layout: PrintLayout, visible: ReportStudent[]) => void;
}) {
  const results = useMemo(
    () => new Map(roster.map((s) => [s.id, resultOf(exercise.id, s.id)])),
    [exercise.id, roster, resultOf],
  );

  // The list's own filters: a small search and floating-label selects.
  const [query, setQuery] = useState("");
  const [statusF, setStatusF] = useState<string[]>([]);
  const [batchF, setBatchF] = useState<string[]>([]);
  const [levelF, setLevelF] = useState<string[]>([]);
  const batchesOfStudent = (s: ReportStudent) => (s.batches.length ? s.batches : [s.batch]).filter(Boolean);
  const statusOptions = (["completed", "in-progress", "not-started"] as const).map((v) => ({ value: v, label: STATUS_LABEL[v] }));
  const batchOptions = useMemo(
    () => [...new Set(roster.flatMap(batchesOfStudent))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((v) => ({ value: v, label: v })),
    [roster],
  );
  const levelOptions = useMemo(
    () => [...new Set(roster.map((s) => results.get(s.id)?.scale || "").filter(Boolean))].map((v) => ({ value: v, label: v })),
    [roster, results],
  );
  const ql = query.trim().toLowerCase();
  const filtered = Boolean(ql || statusF.length || batchF.length || levelF.length);
  const rows = useMemo(() => roster.filter((s) => {
    const r = results.get(s.id);
    if (!r || !matches(ql, s.name, s.regNo, s.email)) return false;
    if (statusF.length && !statusF.includes(r.status)) return false;
    if (batchF.length && !batchesOfStudent(s).some((b) => batchF.includes(b))) return false;
    if (levelF.length && !levelF.includes(r.scale)) return false;
    return true;
  }), [roster, results, ql, statusF, batchF, levelF]);
  const clearFilters = () => { setQuery(""); setStatusF([]); setBatchF([]); setLevelF([]); };

  const sel = useSelection(rows, selected, setSelected);
  const counts = useMemo(() => {
    let completed = 0, inProgress = 0, pctSum = 0, pctN = 0;
    for (const s of roster) {
      const r = results.get(s.id)!;
      if (r.status === "completed") {
        completed += 1;
        // Completed attempts only — see `tallies`.
        if (r.percent != null) { pctSum += r.percent; pctN += 1; }
      } else if (r.status === "in-progress") inProgress += 1;
    }
    return { completed, inProgress, notStarted: roster.length - completed - inProgress, avg: pctN ? pctSum / pctN : null };
  }, [roster, results]);
  const share = (n: number) => (roster.length ? (n / roster.length) * 100 : 0);
  const shareText = (n: number) => `${Math.round(share(n))}% of students`;

  // The table is what this page is for. The page scrolls first: the summary
  // goes up until the table reaches the top and fills the view, then the
  // rows scroll inside the table under its heading row. Scrolling up runs
  // the other way: the rows back to the top, then the summary.
  //   A long table's card is as tall as the scrolling area, so the page
  // stops where the table fills it. A wheel turned over the table would
  // scroll the rows first, so while the page can still go down the wheel
  // moves the page (and any rest of the turn the rows).
  const pageRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = pageRef.current;
    const list = listRef.current;
    if (!page || !list) return;
    const onWheel = (e: WheelEvent) => {
      // Ctrl + wheel zooms, Shift + wheel scrolls sideways: leave those be.
      if (e.ctrlKey || e.shiftKey || e.deltaY <= 0) return;
      const left = page.scrollHeight - page.clientHeight - page.scrollTop;
      if (left < 1) return;
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? page.clientHeight : 1);
      e.preventDefault();
      page.scrollTop += Math.min(dy, left);
      if (dy > left) list.scrollTop += dy - left;
    };
    list.addEventListener("wheel", onWheel, { passive: false });
    return () => list.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <div ref={pageRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
      <div className="shrink-0 rounded-xl border border-hairline bg-surface px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="truncate text-sm font-semibold text-heading" title={exercise.name}>{exercise.name}</h2>
          <TypeChip exercise={exercise} />
          {(exercise.startDate || exercise.endDate) && (
            <span className="inline-flex items-center gap-1 text-2xs text-subtle">
              <CalendarDays size={12} className="text-faint" />
              {startDateTime(exercise.startDate) || "—"}
              {exercise.endDate && <> – {startDateTime(exercise.endDate)}</>}
            </span>
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
          <StatTile icon={UsersRound} color="#475467" bg="#F2F4F7" label="Students" value={roster.length} hint="set this exercise" />
          <StatTile icon={CheckCircle2} color="#067647" bg="#ECFDF3" label="Completed" value={counts.completed} hint={shareText(counts.completed)} />
          <StatTile icon={Clock} color="#175CD3" bg="#EFF8FF" label="In progress" value={counts.inProgress} hint={shareText(counts.inProgress)} />
          <StatTile icon={CircleDashed} color="#667085" bg="#F9FAFB" label="Not started" value={counts.notStarted} hint={shareText(counts.notStarted)} />
          {exercise.graded && (
            <StatTile
              icon={TrendingUp} color="#C4320A" bg="#FFF4ED" label="Average score" value={formatPercent(counts.avg)}
              hint={counts.completed ? `of ${counts.completed} completed attempt${counts.completed === 1 ? "" : "s"}` : "no completed attempt yet"}
            />
          )}
        </div>
      </div>
      {/* Its rows' height, at least the room under the summary and at most
          the whole scrolling area — see above. A short list fills the room
          and the page does not scroll. */}
      <div className="flex max-h-full shrink-0 grow flex-col">
        <Card
          scrollRef={listRef}
          toolbar={(
            <>
              {/* Search + floating-label filters over the list. They wrap
                  inside their own area (flex-1, basis 0), so picking a filter
                  (the Clear button, a longer count) never pushes the count and
                  Preview & Print off the first line: those stay top-right. */}
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-3 pt-1">
                <span className="relative">
                  <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search name, reg no…"
                    aria-label="Search students"
                    className="h-9 w-52 rounded-[10px] border border-[#e7ddd1] bg-surface pl-7 pr-7 text-xs text-body shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                  />
                  {query && (
                    <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-heading">
                      <X size={13} />
                    </button>
                  )}
                </span>
                <BorderLabel label="Status" className={`${REPORT_FIELD} w-[150px]`}>
                  <MappingMultiFilter label="Status" options={statusOptions} value={statusF} onChange={setStatusF} placeholder="All statuses" />
                </BorderLabel>
                {batchOptions.length > 1 && (
                  <BorderLabel label="Batch" className={`${REPORT_FIELD} w-[150px]`}>
                    <MappingMultiFilter label="Batches" options={batchOptions} value={batchF} onChange={setBatchF} placeholder="All batches" />
                  </BorderLabel>
                )}
                {levelOptions.length > 0 && (
                  <BorderLabel label="Performance level" className={`${REPORT_FIELD} w-[170px]`}>
                    <MappingMultiFilter label="Performance levels" options={levelOptions} value={levelF} onChange={setLevelF} placeholder="All levels" />
                  </BorderLabel>
                )}
                {filtered && (
                  <button type="button" onClick={clearFilters} className="inline-flex h-9 items-center gap-1 rounded-[10px] px-2 text-xs font-medium text-subtle hover:bg-row-hover hover:text-heading">
                    <RotateCcw size={12} /> Clear
                  </button>
                )}
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-2 self-start pt-1">
                <span className="whitespace-nowrap text-xs text-subtle">
                  {sel.picked
                    ? `${sel.picked} of ${rows.length} selected`
                    : `${rows.length}${filtered ? ` of ${roster.length}` : ""} student${(filtered ? roster.length : rows.length) === 1 ? "" : "s"}`}
                </span>
                <PrintMenu
                layouts={["exercise-summary", "exercise-questions", "exercise-answers"]}
                scopeLabel={sel.picked ? `${sel.picked} selected` : `all ${rows.length}`}
                disabled={rows.length === 0}
                onPick={(layout) => onPrint(layout, rows)}
              />
              </div>
            </>
          )}
        >
          <table className="w-full min-w-[900px] border-collapse lg:min-w-0">
            <thead className={THEAD}>
              <tr>
                <th className={`${TH} w-10`}><Checkbox checked={sel.all} indeterminate={sel.some} onChange={sel.toggleAll} label="Select all students" disabled={!rows.length} /></th>
                <th className={`${TH} w-10 text-right`}>#</th>
                <th className={TH}>Reg No</th>
                <th className={TH}>Student</th>
                <th className={TH}>Batch</th>
                <th className={TH}>Status</th>
                <th className={`${TH} text-right`}>Attempted</th>
                {/* A non-graded exercise has no marks to show. */}
                {exercise.graded && (<>
                  <th className={`${TH} text-right`}>Marks</th>
                  <th className={`${TH} text-right`}>Marks (100)</th>
                  <th className={TH}>Performance Level</th>
                </>)}
                <th className={`${TH} text-right`}>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <EmptyRow colSpan={exercise.graded ? 11 : 8} text={filtered ? "No students match these filters." : "No students."} />}
              {rows.map((s, i) => {
                const r = results.get(s.id)!;
                const started = r.status !== "not-started";
                return (
                  <tr key={s.id} onClick={() => onView(s.id)} className={`cursor-pointer border-t border-hairline transition-colors hover:bg-row-hover ${selected.has(s.id) ? "bg-brand-wash/40" : ""}`}>
                    <td className={TD}><Checkbox checked={selected.has(s.id)} onChange={(c) => sel.toggle(s.id, c)} label={`Select ${s.name}`} /></td>
                    <td className={`${TD_NUM} text-faint`}>{i + 1}</td>
                    <td className={`${TD} whitespace-nowrap`}>{s.regNo || <Dash />}</td>
                    <td className={`${TD} max-w-[240px]`}>
                      <span className="block truncate font-semibold text-heading" title={s.name}>{s.name}</span>
                      {s.email && <span className="block truncate text-2xs text-faint" title={s.email}>{s.email}</span>}
                    </td>
                    <td className={`${TD} max-w-[160px]`}><span className="block truncate" title={s.batch}>{s.batch || <Dash />}</span></td>
                    <td className={TD}><StatusChip status={r.status} /></td>
                    <td className={TD_NUM}>{r.attempted} / {r.totalQuestions}</td>
                    {exercise.graded && (<>
                      <td className={`${TD_NUM} font-semibold text-heading`}>{formatMarks(r.scored, r.total, started)}</td>
                      <td className={TD_NUM}>{formatPercent(r.percent)}</td>
                      <td className={TD}>{r.scale || <Dash />}</td>
                    </>)}
                    <td className={`${TD} text-right`}><ViewButton onClick={() => onView(s.id)} label={`View ${s.name}`} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}

// S1 ────────────────────────────────────────────────────────────────────────
function StudentList({
  rows, batchOptions, batchMeta, showPhase, totalsOf, activityCols, exerciseCount, selected, setSelected, onView,
}: {
  rows: ReportStudent[];
  batchOptions: { value: string; label: string }[];
  batchMeta: Map<string, { phase: string; name: string }>;
  /** The course runs in phases — show the Phase column. */
  showPhase: boolean;
  totalsOf: (s: ReportStudent) => ReturnType<typeof totalsFor>;
  /** One "completed / set" column per activity, by the course's own names. */
  activityCols: { key: string; label: string }[];
  exerciseCount: number;
  selected: Set<string>;
  setSelected: (s: Set<string>) => void;
  onView: (id: string) => void;
}) {
  const sel = useSelection(rows, selected, setSelected);

  const lines = useMemo(
    () => studentLines(rows, batchOptions, batchMeta).map((l) => ({ ...l, key: `${l.batchId || "none"}|${l.student.id}` })),
    [rows, batchOptions, batchMeta],
  );

  // The same phase (or batch) on consecutive lines is written once, in one
  // cell merged down over them — the way Business Reports merges a client.
  const spans = useMemo(() => {
    const phase = new Array<number>(lines.length).fill(0);
    const batch = new Array<number>(lines.length).fill(0);
    for (let i = 0; i < lines.length;) {
      let j = i;
      while (j < lines.length && lines[j].phase === lines[i].phase) j++;
      phase[i] = j - i;
      i = j;
    }
    for (let i = 0; i < lines.length;) {
      let j = i;
      while (j < lines.length && lines[j].batchId === lines[i].batchId && lines[j].phase === lines[i].phase) j++;
      batch[i] = j - i;
      i = j;
    }
    return { phase, batch };
  }, [lines]);

  const batchCount = new Set(lines.map((l) => l.batchId)).size;
  const COLS = (showPhase ? 10 : 9) + activityCols.length;
  // A merged group cell: read as a label, not a row to open.
  const GROUP_TD = "border-x border-hairline bg-[#fbf8f4] px-3 py-2.5 align-top text-xs font-semibold text-heading dark:bg-white/[0.03]";

  return (
    <Card
      toolbar={(
        <span className="text-xs text-subtle">
          {sel.picked ? `${sel.picked} of ${rows.length} selected` : `${rows.length} student${rows.length === 1 ? "" : "s"}`}
          {batchCount > 1 && ` in ${batchCount} batches`}
          {` · totals over ${exerciseCount} exercise${exerciseCount === 1 ? "" : "s"}`}
          <span
            title="Marks count exercises that are due or started; ones still open and not started are left out."
            className="ml-1 inline-flex cursor-help align-[-2px] text-faint"
          >
            <Info size={13} />
          </span>
        </span>
      )}
    >
      <table className="w-full min-w-[980px] border-collapse lg:min-w-0">
        <thead className={THEAD}>
          <tr>
            <th className={`${TH} w-10`}><Checkbox checked={sel.all} indeterminate={sel.some} onChange={sel.toggleAll} label="Select all students" disabled={!rows.length} /></th>
            <th className={`${TH} w-10 text-right`}>#</th>
            <th className={TH}>Reg No</th>
            <th className={TH}>Student</th>
            {showPhase && <th className={TH}>Phase</th>}
            <th className={TH}>Batch</th>
            {/* Completed / set, per activity — the course's own names. */}
            {activityCols.map((a) => (
              <th key={a.key} className={`${TH} text-right`} title={`${a.label}: completed / set`}>{a.label}</th>
            ))}
            <th className={`${TH} text-right`}>Marks</th>
            <th className={`${TH} text-right`}>Overall %</th>
            <th className={TH}>Performance Level</th>
            <th className={`${TH} text-right`}>Action</th>
          </tr>
        </thead>
        <tbody>
          {lines.length === 0 && <EmptyRow colSpan={COLS} text="No students match." />}
          {lines.map((l, i) => {
            const s = l.student;
            const t = totalsOf(s);
            // A new batch starts on this line: a firmer rule above it.
            const groupStart = i > 0 && spans.batch[i] > 0;
            return (
              <tr
                key={l.key}
                onClick={() => onView(s.id)}
                className={`cursor-pointer transition-colors hover:bg-row-hover ${groupStart ? "border-t-2 border-[#e9dfd3]" : "border-t border-hairline"} ${selected.has(s.id) ? "bg-brand-wash/40" : ""}`}
              >
                <td className={TD} onClick={(e) => e.stopPropagation()}><Checkbox checked={selected.has(s.id)} onChange={(c) => sel.toggle(s.id, c)} label={`Select ${s.name}`} /></td>
                <td className={`${TD_NUM} text-faint`}>{i + 1}</td>
                <td className={`${TD} whitespace-nowrap`}>{s.regNo || <Dash />}</td>
                <td className={`${TD} max-w-[260px]`}>
                  <span className="block truncate font-semibold text-heading" title={s.name}>{s.name}</span>
                  {s.email && <span className="block truncate text-2xs text-faint" title={s.email}>{s.email}</span>}
                </td>
                {showPhase && spans.phase[i] > 0 && (
                  <td rowSpan={spans.phase[i]} className={`${GROUP_TD} cursor-default whitespace-nowrap`} onClick={(e) => e.stopPropagation()}>
                    {l.phase || <Dash />}
                  </td>
                )}
                {spans.batch[i] > 0 && (
                  <td rowSpan={spans.batch[i]} className={`${GROUP_TD} max-w-[180px] cursor-default`} onClick={(e) => e.stopPropagation()}>
                    <span className="block truncate" title={l.batch}>{l.batch || "No batch"}</span>
                    <span className="mt-0.5 block text-2xs font-normal text-subtle">
                      {spans.batch[i]} student{spans.batch[i] === 1 ? "" : "s"}
                    </span>
                  </td>
                )}
                {activityCols.map((a) => {
                  const c = t.activities[a.key];
                  return <td key={a.key} className={TD_NUM}>{c ? `${c.done} / ${c.total}` : <Dash />}</td>;
                })}
                <td className={`${TD_NUM} font-semibold text-heading`}>{round1(t.scored)} / {round1(t.total)}</td>
                <td className={TD_NUM}>{formatPercent(t.percent)}</td>
                <td className={TD}>{t.scale || <Dash />}</td>
                <td className={`${TD} text-right`}><ViewButton onClick={() => onView(s.id)} label={`View ${s.name}`} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

// S2 ────────────────────────────────────────────────────────────────────────
function StudentResults({
  student, rows, totals, resultOf, questionsOf, expanded, setExpanded, onPrint,
}: {
  student: ReportStudent;
  rows: ReportExercise[];
  totals: ReturnType<typeof totalsFor>;
  resultOf: (exId: string, stId: string) => StudentResult;
  questionsOf: (ex: ReportExercise, s: ReportStudent) => QuestionRow[];
  expanded: Set<string>;
  setExpanded: (s: Set<string>) => void;
  onPrint: (layout: PrintLayout) => void;
}) {
  const toggle = (id: string) => {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id); else next.add(id);
    setExpanded(next);
  };
  const allOpen = rows.length > 0 && rows.every((r) => expanded.has(r.id));
  const activities = activityColumns(rows);
  return (
    <>
      <div className="rounded-xl border border-hairline bg-surface px-4 py-3 shadow-xs">
        <h2 className="truncate text-sm font-semibold text-heading">{student.name}</h2>
        <p className="mt-0.5 text-2xs text-faint">
          {[student.regNo && `Reg No ${student.regNo}`, student.email, student.batch].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {/* Completed / set, per activity — the course's own names. */}
          {activities.map((a) => {
            const c = totals.activities[a.key];
            return <Stat key={a.key} label={a.label} value={c ? `${c.done} / ${c.total}` : "—"} />;
          })}
          <Stat label="Marks" value={`${round1(totals.scored)} / ${round1(totals.total)}`} />
          <Stat label="Overall" value={formatPercent(totals.percent)} tone="text-brand-strong" />
          <Stat label="Performance Level" value={totals.scale || "—"} />
        </div>
        {totals.open > 0 && (
          <p className="mt-2 text-2xs text-faint">
            {totals.open} open exercise{totals.open === 1 ? "" : "s"} not started yet {totals.open === 1 ? "is" : "are"} left out of Marks and Overall.
          </p>
        )}
      </div>
      <Card
        toolbar={(
          <>
            <button
              type="button"
              onClick={() => setExpanded(allOpen ? new Set() : new Set(rows.map((r) => r.id)))}
              disabled={!rows.length}
              className="text-xs font-medium text-brand-strong hover:underline disabled:opacity-50"
            >
              {allOpen ? "Collapse all" : "Expand all questions"}
            </button>
            <PrintMenu
              layouts={["student-exercises", "student-questions"]}
              scopeLabel={student.name}
              disabled={rows.length === 0}
              onPick={onPrint}
            />
          </>
        )}
      >
        <table className="w-full min-w-[900px] border-collapse lg:min-w-0">
          <thead className={THEAD}>
            <tr>
              <th className={`${TH} w-8`} aria-label="Expand" />
              <th className={`${TH} w-10 text-right`}>#</th>
              <th className={TH}>Exercise</th>
              <th className={TH}>Activity</th>
              <th className={TH}>Module › Topic</th>
              <th className={TH}>Status</th>
              <th className={`${TH} text-right`}>Attempted</th>
              <th className={`${TH} text-right`}>Marks</th>
              <th className={`${TH} text-right`}>Marks (100)</th>
              <th className={TH}>Performance Level</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <EmptyRow colSpan={10} text="No exercises match these filters." />}
            {rows.map((ex, i) => {
              const r = resultOf(ex.id, student.id);
              const open = expanded.has(ex.id);
              return (
                <React.Fragment key={ex.id}>
                  <tr onClick={() => toggle(ex.id)} className="cursor-pointer border-t border-hairline transition-colors hover:bg-row-hover" aria-expanded={open}>
                    <td className={TD}>
                      <ChevronRight size={15} strokeWidth={2.5} className={`text-brand-500 transition-transform duration-150 ${open ? "rotate-90" : ""}`} />
                    </td>
                    <td className={`${TD_NUM} text-faint`}>{i + 1}</td>
                    <td className={`${TD} max-w-[240px]`}><span className="block truncate font-semibold text-heading" title={ex.name}>{ex.name}</span></td>
                    <td className={TD}><TypeChip exercise={ex} /></td>
                    <td className={`${TD} max-w-[220px]`}><span className="block truncate" title={ex.location}>{ex.location || <Dash />}</span></td>
                    <td className={TD}><StatusChip status={r.status} /></td>
                    <td className={TD_NUM}>{r.attempted} / {r.totalQuestions}</td>
                    {/* Non-graded: no marks — it still counts as done or not. */}
                    <td className={`${TD_NUM} font-semibold text-heading`}>
                      {ex.graded ? formatMarks(r.scored, r.total, r.status !== "not-started") : <span className="text-2xs font-normal text-faint">Non-graded</span>}
                    </td>
                    <td className={TD_NUM}>{ex.graded ? formatPercent(r.percent) : <Dash />}</td>
                    <td className={TD}>{r.scale || <Dash />}</td>
                  </tr>
                  {open && (
                    <tr className="bg-canvas/60">
                      <td colSpan={10} className="px-3 pb-3 pt-1 sm:pl-12">
                        <QuestionTable rows={questionsOf(ex, student)} graded={ex.graded} />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </Card>
    </>
  );
}

// E3 ────────────────────────────────────────────────────────────────────────
function StudentDrawer({
  open, exercise, student, resultOf, questionsOf, onClose, onPrint,
}: {
  open: boolean;
  exercise: ReportExercise | null;
  student: ReportStudent | null;
  resultOf: (exId: string, stId: string) => StudentResult;
  questionsOf: (ex: ReportExercise, s: ReportStudent) => QuestionRow[];
  onClose: () => void;
  onPrint: (exercise: ReportExercise, student: ReportStudent, layout: "exercise-questions" | "exercise-answers") => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const show = open && exercise && student;
  const r = show ? resultOf(exercise.id, student.id) : EMPTY_RESULT;
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="fixed inset-0 z-popover flex justify-end bg-black/30"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onMouseDown={blinkOutside}
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={`${student.name} — ${exercise.name}`}
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            onMouseDown={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-[760px] flex-col bg-surface shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-hairline px-4 py-4 sm:px-5">
              <div className="min-w-0">
                <p className="break-words text-2xs font-semibold uppercase tracking-wider text-subtle">{exercise.activity} · {exercise.name}</p>
                <h3 className="mt-0.5 truncate text-base font-semibold text-heading">{student.name}</h3>
                <p className="break-words text-2xs text-faint">{[student.regNo && `Reg No ${student.regNo}`, student.email, student.batch].filter(Boolean).join(" · ")}</p>
              </div>
              <button data-modal-close type="button" onClick={onClose} aria-label="Close" className="shrink-0 rounded-md p-1.5 text-subtle hover:bg-row-hover hover:text-heading sm:p-1">
                <X size={18} />
              </button>
            </div>
            <div className="flex flex-wrap gap-2 px-4 py-3 sm:px-5">
              <Stat label="Status" value={<StatusChip status={r.status} />} />
              <Stat label="Attempted" value={`${r.attempted} / ${r.totalQuestions}`} />
              {exercise.graded && (<>
                <Stat label="Marks" value={formatMarks(r.scored, r.total, r.status !== "not-started")} />
                <Stat label="Percentage" value={formatPercent(r.percent)} tone="text-brand-strong" />
                <Stat label="Performance Level" value={r.scale || "—"} />
              </>)}
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-4 pb-4 sm:px-5">
              <QuestionTable rows={questionsOf(exercise, student)} graded={exercise.graded} />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline bg-canvas px-4 py-3 sm:px-5">
              <button data-modal-dismiss type="button" onClick={onClose} className="inline-flex h-9 items-center rounded-control border border-hairline-strong bg-surface px-3.5 text-xs font-medium text-body hover:bg-row-hover">
                Close
              </button>
              <PrintMenu
                layouts={["exercise-questions", "exercise-answers"]}
                scopeLabel={student.name}
                onPick={(layout) => onPrint(exercise, student, layout === "exercise-answers" ? layout : "exercise-questions")}
              />
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
