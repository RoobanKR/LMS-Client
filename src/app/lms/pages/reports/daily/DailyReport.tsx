"use client";

/**
 * Daily Report — what a course gave its students on a day (or in a date range)
 * and how much each student did:
 *   I Do Exercises (slide exercises) · I Do MCQs (slide quizzes) · We Do · You Do,
 * each with the questions a student completed out of those of the items they
 * attended ("15 / 20") and that as a %, then the totals.
 *
 * Course → Phase → Batch → Date or Date range → Generate Report. Nothing shows ("No
 * record") until the report is generated. Preview & Print goes through the
 * shared Print Preview (Student-wise / Item-wise sheets). Data: dailyData.ts.
 */

import React, { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, ClipboardList, Loader2, Printer, RefreshCw, Search, X } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PrintPreviewModal } from "@/app/lms/pages/businessreports/components/PrintPreviewModal";
import type { ServiceMapping } from "@/app/lms/pages/servicemapping/api/serviceMappingService";
import {
  fetchCourseStructuresSummary,
  fetchEnrolledCourseStructuresSummary,
} from "@/app/lms/pages/coursestructure/api/createCourseStucture";
import { usePrintSetup } from "@/app/lms/pages/courses/courseReport/usePrintSetup";
import { round1 } from "@/app/lms/pages/courses/courseReport/reportData";
import {
  batchNamesIn, buildReport, fetchBatchOptions, formatDay, loadDailyModel, percentOf, phasesOf, rangeOf, rangeText,
  SECTION_BY_KEY, SECTIONS, ymdOf,
  type BatchScope, type DailyModel, type DailySection, type DayRange, type StudentTally, type Tally,
} from "./dailyData";
import {
  DAILY_LAYOUTS, ITEM_DEFAULTS, ITEM_FIELDS, itemBlocks, STUDENT_DEFAULTS, STUDENT_FIELDS, studentBlocks,
  type DailyLayout,
} from "./dailyPrint";

interface CourseRow { _id: string; courseName?: string; courseCode?: string }

// Header cells carry no alignment of their own: each use adds one, so a
// right-aligned or centred header is never fighting a text-left.
const TH0 = "px-3 py-2 text-2xs font-semibold uppercase tracking-wide text-subtle whitespace-nowrap";
const TH = `${TH0} text-left`;
const TD = "px-3 py-2.5 text-xs text-body align-middle";
const NUM = `${TD} text-right tabular-nums`;
const FIELD = "h-9 w-full rounded-control border border-hairline-strong bg-surface px-2.5 text-xs text-body focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-faint";

const pctText = (part: number, whole: number) => {
  const p = percentOf(part, whole);
  return p == null ? "—" : `${round1(p)}%`;
};
const fileSafe = (s: string) => s.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "report";

const SECTION_TONE: Record<DailySection, string> = {
  idoEx: "bg-ink-50 text-body ring-ink-300/40",
  idoMcq: "bg-ink-50 text-body ring-ink-300/40",
  weDo: "bg-info-50 text-info-700 ring-info-500/20",
  youDo: "bg-brand-wash text-brand-strong ring-brand-500/20",
};

export default function DailyReport({ staff, backHref, backLabel = "Back to Reports", initialCourseId = "" }: {
  staff: boolean;
  backHref: string;
  backLabel?: string;
  /** Opened from a course's Course Report: start on that course. Still a
   *  free choice — the dropdown can move to any other course. */
  initialCourseId?: string;
}) {
  const router = useRouter();

  // ── Courses (the same list the Reports page shows) ──
  const coursesQ = useQuery({
    queryKey: ["courseStructures", "summary", staff ? "enrolled" : "all"],
    queryFn: staff ? fetchEnrolledCourseStructuresSummary : fetchCourseStructuresSummary,
    staleTime: 30_000,
  });
  const courses: CourseRow[] = useMemo(() => {
    const raw = coursesQ.data as { data?: unknown } | unknown;
    const list = Array.isArray((raw as { data?: unknown })?.data)
      ? (raw as { data: unknown[] }).data
      : Array.isArray(raw) ? (raw as unknown[]) : [];
    return (list as CourseRow[])
      .filter((c) => c && c._id)
      .slice()
      .sort((a, b) => (a.courseName || "").localeCompare(b.courseName || "", undefined, { sensitivity: "base", numeric: true }));
  }, [coursesQ.data]);

  // ── Filters (draft until Generate) ──
  const today = ymdOf(new Date());
  const [courseId, setCourseId] = useState(initialCourseId);
  // Phase and Batch pick on their own: Phase II + All batches = that phase's
  // batches; All phases + Batch I = every phase's Batch I.
  const [phase, setPhase] = useState("");
  const [batch, setBatch] = useState("");
  const [mode, setMode] = useState<"day" | "range">("day");
  const [day, setDay] = useState(today);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const draftRange: DayRange | null = mode === "day" ? rangeOf(day, day) : rangeOf(from, to);

  const batchesQ = useQuery({
    queryKey: ["dailyReport", "batches", courseId],
    queryFn: () => fetchBatchOptions(courseId),
    enabled: Boolean(courseId),
    staleTime: 60_000,
  });

  const quick = (key: "today" | "yesterday" | "week") => {
    const d = new Date();
    if (key === "today") { setMode("day"); setDay(ymdOf(d)); return; }
    if (key === "yesterday") { d.setDate(d.getDate() - 1); setMode("day"); setDay(ymdOf(d)); return; }
    const start = new Date();
    start.setDate(start.getDate() - 6);
    setMode("range"); setFrom(ymdOf(start)); setTo(ymdOf(d));
  };

  // ── Generate ──
  const [model, setModel] = useState<DailyModel | null>(null);
  const [applied, setApplied] = useState<{ courseId: string; scope: BatchScope; range: DayRange } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runRef = useRef(0);

  const generate = async (reload = false) => {
    if (!courseId) { setError("Pick a course first."); return; }
    if (!draftRange) { setError("Pick a date."); return; }
    setError(null);
    const run = ++runRef.current;
    let m = model;
    // One read per course; Generate again with other dates reuses it for a
    // few minutes, Reload data reads it afresh.
    if (reload || !m || m.courseId !== courseId || Date.now() - m.loadedAt > 5 * 60_000) {
      setLoading(true);
      try {
        m = await loadDailyModel(courseId);
      } catch {
        if (run === runRef.current) {
          setLoading(false);
          setError("Couldn't load this course's data. Check the connection and try again.");
        }
        return;
      }
      if (run !== runRef.current) return;
      setModel(m);
      setLoading(false);
    }
    setApplied({ courseId, scope: { phase, batch }, range: draftRange });
  };

  const report = useMemo(
    () => (model && applied && model.courseId === applied.courseId ? buildReport(model, applied.range, applied.scope) : null),
    [model, applied],
  );
  const dirty = Boolean(applied) && (
    applied!.courseId !== courseId || applied!.scope.phase !== phase || applied!.scope.batch !== batch || !draftRange
    || applied!.range.from !== draftRange.from || applied!.range.to !== draftRange.to
  );

  const batchList = (model && model.courseId === courseId ? model.batches : batchesQ.data) || [];
  const phaseList = phasesOf(batchList);
  const batchNames = batchNamesIn(batchList, phase);
  const pickPhase = (p: string) => {
    setPhase(p);
    // A batch name the new phase does not have goes back to All batches.
    if (batch && !batchNamesIn(batchList, p).some((n) => n.toLowerCase() === batch.toLowerCase())) setBatch("");
  };
  /** "Phase II · Batch I", "Phase II · All batches", "All batches" (no phases). */
  const scopeText = (sc: BatchScope) =>
    [phaseList.length ? sc.phase || "All phases" : "", sc.batch || "All batches"].filter(Boolean).join(" · ");

  // ── View ──
  const [tab, setTab] = useState<"students" | "items">("students");
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const studentRows = (report?.students || []).filter((l) =>
    !q || [l.student.name, l.student.regNo, l.student.email, l.student.batch].some((f) => (f || "").toLowerCase().includes(q)));
  const itemRows = (report?.items || []).filter((l) =>
    !q || [l.item.name, l.item.detail, l.item.location, SECTION_BY_KEY[l.item.section].label].some((f) => (f || "").toLowerCase().includes(q)));

  // ── Print ──
  const { letterhead, initialFormat } = usePrintSetup();
  const [printLayout, setPrintLayout] = useState<DailyLayout | null>(null);
  const filterLine = applied
    ? [
      `Date: ${rangeText(applied.range)}`,
      phaseList.length ? `Phase: ${applied.scope.phase || "All phases"}` : "",
      `Batch: ${applied.scope.batch || "All batches"}`,
    ].filter(Boolean).join("   |   ")
    : "";
  const printMeta = useMemo(() => ({
    title: printLayout === "items" ? "Daily Report — Item-wise" : "Daily Report — Student-wise",
    scope: model?.courseName || "",
    generated: new Date().toLocaleString(),
    filters: filterLine,
    ...letterhead,
  }), [printLayout, model, filterLine, letterhead]);
  const printSnapshot = useMemo(
    () => ({ draft: {}, rows: [] as ServiceMapping[], generated: printMeta.generated }),
    [printMeta.generated],
  );
  const printBlocks = useMemo(
    () => (!report || !printLayout ? [] : printLayout === "items" ? itemBlocks(report) : studentBlocks(report)),
    [report, printLayout],
  );
  const fileBase = applied && model
    ? `${fileSafe(model.courseName)}-daily-report-${ymdOf(new Date(applied.range.from))}${
      applied.range.to - applied.range.from > 86_400_000 + 3_600_000 ? `-to-${ymdOf(new Date(applied.range.to - 1))}` : ""}`
    : "daily-report";

  const total = report?.total;
  const studentCount = report?.students.length || 0;
  // Every question of everything set for them in these days, not only what they attended.
  const fullySolved = (report?.students || []).filter((l) => l.total.offered > 0 && l.total.solved >= l.total.offered).length;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-y-auto p-4 sm:p-6">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => router.push(backHref)}
            className="mb-2 inline-flex h-8 items-center gap-1.5 rounded-control border border-hairline-strong bg-surface px-2.5 text-xs font-semibold text-body transition-colors hover:border-brand hover:text-brand-strong"
          >
            <ArrowLeft size={14} /> {backLabel}
          </button>
          <h1 className="text-base font-semibold tracking-[-0.01em] text-heading sm:text-lg">Daily Report</h1>
          <p className="mt-0.5 text-xs text-subtle">
            What a course gave on a day or in a date range — I Do slide exercises and slide quizzes, We Do and You Do —
            and how many questions each student submitted and solved.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 rounded-xl border border-hairline bg-surface p-3 sm:p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[minmax(200px,1.3fr)_minmax(120px,0.7fr)_minmax(120px,0.7fr)_auto_minmax(260px,1.3fr)]">
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-subtle">Course</span>
            <select
              value={courseId}
              onChange={(e) => { setCourseId(e.target.value); setPhase(""); setBatch(""); setError(null); }}
              className={FIELD}
              disabled={coursesQ.isLoading}
            >
              <option value="">{coursesQ.isLoading ? "Loading courses…" : "Select a course"}</option>
              {courses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.courseName || "Untitled course"}{c.courseCode ? ` (${c.courseCode})` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-subtle">Phase</span>
            <select value={phase} onChange={(e) => pickPhase(e.target.value)} className={FIELD} disabled={!courseId || !phaseList.length}>
              <option value="">
                {courseId && batchesQ.isLoading && !batchList.length ? "Loading phases…" : courseId && !phaseList.length ? "No phases" : "All phases"}
              </option>
              {phaseList.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>

          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-subtle">Batch</span>
            <select value={batch} onChange={(e) => setBatch(e.target.value)} className={FIELD} disabled={!courseId}>
              <option value="">{courseId && batchesQ.isLoading && !batchList.length ? "Loading batches…" : "All batches"}</option>
              {batchNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>

          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-subtle">Date</span>
            <div role="radiogroup" aria-label="Date or date range" className="inline-flex h-9 rounded-control border border-hairline-strong bg-canvas p-0.5">
              {([["day", "Single day"], ["range", "Date range"]] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={mode === key}
                  onClick={() => setMode(key)}
                  className={`rounded-[7px] px-3 text-xs font-semibold transition-colors ${
                    mode === key ? "bg-surface text-heading shadow-xs" : "text-subtle hover:text-heading"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-2xs font-semibold uppercase tracking-wider text-subtle">{mode === "day" ? "Day" : "From – To"}</span>
            {mode === "day" ? (
              <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={FIELD} aria-label="Day" />
            ) : (
              <div className="flex items-center gap-2">
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={FIELD} aria-label="From" />
                <span className="text-xs text-faint">–</span>
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={FIELD} aria-label="To" />
              </div>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-2xs font-medium text-subtle">Quick:</span>
            {([["today", "Today"], ["yesterday", "Yesterday"], ["week", "Last 7 days"]] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => quick(key)}
                className="h-7 rounded-full border border-hairline-strong bg-surface px-2.5 text-2xs font-semibold text-body transition-colors hover:border-brand hover:text-brand-strong"
              >
                {label}
              </button>
            ))}
            {dirty && !loading && (
              <span className="ml-2 text-2xs font-medium text-warn-700">Filters changed — Generate Report to update.</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {model && model.courseId === courseId && !loading && (
              <button
                type="button"
                onClick={() => generate(true)}
                title="Read this course's answers again"
                className="inline-flex h-9 items-center gap-1.5 rounded-control px-2.5 text-xs font-semibold text-subtle transition-colors hover:text-brand-strong"
              >
                <RefreshCw size={13} /> Reload data
              </button>
            )}
            <PrintButton disabled={!report || dirty || loading} onPick={setPrintLayout} />
            <button
              type="button"
              onClick={() => generate(false)}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-control bg-brand-strong px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <ClipboardList size={14} />}
              Generate Report
            </button>
          </div>
        </div>
        {error && <p className="mt-2 text-xs font-medium text-danger-700">{error}</p>}
      </div>

      {/* Body */}
      {loading ? (
        <Panel>
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
            <Loader2 size={22} className="animate-spin text-brand-strong" />
            <p className="text-sm font-semibold text-heading">Reading the course&apos;s answers…</p>
            <p className="text-xs text-subtle">A big course can take a few seconds.</p>
          </div>
        </Panel>
      ) : !report || !applied ? (
        <Empty
          title="No record"
          hint="Pick a course and a day (or a date range), then Generate Report."
          onGenerate={() => generate(false)}
        />
      ) : report.items.length === 0 ? (
        <Empty
          title={`No record for ${rangeText(applied.range)}`}
          hint="Nothing was scheduled, and no student answered anything, on these days. Try another date or batch."
          onGenerate={() => generate(false)}
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          {/* What the figures cover */}
          <p className="text-xs text-subtle">
            <span className="font-semibold text-heading">{model?.courseName}</span>
            {" · "}{rangeText(applied.range)}
            {" · "}{scopeText(applied.scope)}
          </p>

          {/* Headline figures */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <Tile label="Conducted" value={String(report.total.items)} note="exercises & slide quizzes" />
            <Tile label="Questions" value={String(report.total.questions)} note="in those items" />
            <Tile label="Students" value={String(studentCount)} note={scopeText(applied.scope)} />
            <Tile
              label="Solved per student"
              value={studentCount && total ? `${round1(total.slots.solved / studentCount)} / ${round1(total.slots.questions / studentCount)}` : "—"}
              note={total ? `${pctText(total.slots.solved, total.slots.questions)} of the questions, on average` : ""}
            />
            <Tile label="Solved everything" value={`${fullySolved} / ${studentCount}`} note="students" />
          </div>

          {/* By section */}
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-2.5">
              <h2 className="text-sm font-semibold text-heading">By section</h2>
              <Legend />
            </div>
            <div className="divide-y divide-hairline">
              {SECTIONS.map((s) => {
                const f = report.sections[s.key];
                return (
                  <div key={s.key} className="grid grid-cols-1 items-center gap-2 px-4 py-3 md:grid-cols-[170px_160px_minmax(160px,1fr)_220px]">
                    <div className="text-xs font-semibold text-heading">{s.label}</div>
                    <div className="text-2xs text-subtle tabular-nums">
                      {f.items} {f.items === 1 ? "item" : "items"} · {f.questions} {f.questions === 1 ? "question" : "questions"}
                    </div>
                    {f.items ? <SplitBar t={f.slots} solvedWord={s.solved} submittedWord={s.submitted} /> : <span className="text-2xs text-faint">Nothing in these days</span>}
                    <div className="text-2xs text-subtle tabular-nums md:text-right">
                      {f.items ? (
                        <>
                          <span className="font-semibold text-heading">{s.solved} {f.slots.solved}</span> of {f.slots.questions}
                          {" "}({pctText(f.slots.solved, f.slots.questions)}){s.submitted !== s.solved && ` · ${s.submitted} ${f.slots.submitted}`}
                        </>
                      ) : "—"}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="border-t border-hairline px-4 py-2 text-2xs text-faint">
              Bars count every student&apos;s questions together. {model && !model.slideExercisesRead && (
                <span className="font-medium text-warn-700">I Do Exercises could not be read (the server needs its latest update). </span>
              )}
            </p>
          </Panel>

          {/* Tables */}
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2">
              <div role="tablist" className="inline-flex rounded-control bg-canvas p-0.5">
                {([["students", `Students (${report.students.length})`], ["items", `Items (${report.items.length})`]] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={`h-8 rounded-[7px] px-3 text-xs font-semibold transition-colors ${
                      tab === key ? "bg-surface text-heading shadow-xs" : "text-subtle hover:text-heading"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tab === "students" ? "Search student, reg no or batch…" : "Search item, slide or topic…"}
                  aria-label="Search"
                  className="h-8 w-full rounded-control border border-hairline-strong bg-surface pl-8 pr-7 text-xs text-body placeholder:text-faint focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
                {search && (
                  <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-1.5 top-1/2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-chip text-faint hover:bg-ink-100 hover:text-heading">
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            {tab === "students" ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] border-collapse">
                  <thead className="bg-canvas">
                    <tr>
                      <th rowSpan={2} className={`${TH0} w-10 text-right align-bottom`}>#</th>
                      <th rowSpan={2} className={`${TH} align-bottom`}>Student</th>
                      <th rowSpan={2} className={`${TH} align-bottom`}>Batch</th>
                      {SECTIONS.map((s) => (
                        <th key={s.key} colSpan={2} className={`${TH0} border-l border-hairline text-center text-heading`}>{s.label}</th>
                      ))}
                      <th colSpan={2} className={`${TH0} border-l border-hairline text-center text-heading`}>Total</th>
                    </tr>
                    {/* No question count up here: each student's own is in their cell —
                        the questions of the items they attended (two exercises of 10 = 20). */}
                    <tr className="border-t border-hairline">
                      {[...SECTIONS.map((s) => s.key), "total" as const].map((k) => (
                        <React.Fragment key={k}>
                          <th
                            className={`${TH0} border-l border-hairline text-right`}
                            title="Questions submitted / questions of the exercises and quizzes the student attended"
                          >
                            Completed
                          </th>
                          <th className={`${TH0} text-right`}>% Completed</th>
                        </React.Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {studentRows.map((l, i) => (
                      <tr key={l.student.id} className="border-t border-hairline hover:bg-canvas/60">
                        <td className={`${NUM} text-faint`}>{i + 1}</td>
                        <td className={`${TD} max-w-[220px]`}>
                          <span className="block truncate font-medium text-heading" title={l.student.name}>{l.student.name}</span>
                          <span className="block truncate text-2xs text-subtle">{l.student.regNo || l.student.email || "—"}</span>
                        </td>
                        <td className={`${TD} max-w-[160px]`}><span className="block truncate" title={l.student.batch}>{l.student.batch || "—"}</span></td>
                        {SECTIONS.map((s) => <DoneCells key={s.key} t={l.by[s.key]} label={s.label} />)}
                        <DoneCells t={l.total} label="All sections" strong />
                      </tr>
                    ))}
                    {!studentRows.length && (
                      <tr><td colSpan={3 + (SECTIONS.length + 1) * 2} className="px-3 py-8 text-center text-xs text-subtle">
                        {report.students.length ? "No student matches the search." : "This batch has no students."}
                      </td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1000px] border-collapse">
                  <thead className="bg-canvas">
                    <tr>
                      <th className={`${TH0} w-10 text-right`}>#</th>
                      <th className={TH}>Date</th>
                      <th className={TH}>Section</th>
                      <th className={TH}>Item</th>
                      <th className={TH}>Module › Topic</th>
                      <th className={`${TH0} text-right`}>Questions</th>
                      <th className={`${TH0} text-right`}>Students</th>
                      <th className={`${TH0} text-right`}>Attempted by</th>
                      <th className={`${TH0} text-right`}>Solved all</th>
                      <th className={`${TH0} text-right`}>Solved %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemRows.map((l, i) => {
                      const upcoming = l.how === "scheduled" && l.when > Date.now();
                      return (
                        <tr key={l.item.key} className="border-t border-hairline hover:bg-canvas/60">
                          <td className={`${NUM} text-faint`}>{i + 1}</td>
                          <td className={`${TD} whitespace-nowrap`}>
                            <span className="block font-medium text-heading">{formatDay(l.when)}</span>
                            <span className="block text-2xs text-subtle">
                              {l.how === "scheduled" ? "Scheduled" : "First answer"} {new Date(l.when).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                              {upcoming && <span className="ml-1.5 rounded-chip bg-info-50 px-1.5 py-0.5 text-2xs font-semibold text-info-700">Upcoming</span>}
                            </span>
                          </td>
                          <td className={TD}>
                            <span className={`inline-flex h-[22px] items-center whitespace-nowrap rounded-chip px-2 text-2xs font-semibold ring-1 ring-inset ${SECTION_TONE[l.item.section]}`}>
                              {SECTION_BY_KEY[l.item.section].label}
                            </span>
                          </td>
                          <td className={`${TD} max-w-[300px]`}>
                            <span className="block truncate font-medium text-heading" title={l.item.name}>{l.item.name}</span>
                            <span className="block truncate text-2xs text-subtle">{l.item.detail || "—"}</span>
                          </td>
                          <td className={`${TD} max-w-[260px]`}><span className="line-clamp-2" title={l.item.location}>{l.item.location || "—"}</span></td>
                          <td className={NUM}>{l.item.questions}</td>
                          <td className={NUM}>{l.students}</td>
                          <td className={NUM}>{l.attempted}</td>
                          <td className={NUM}>{l.solvedAll}</td>
                          <td className={`${NUM} font-semibold text-heading`}>{pctText(l.slots.solved, l.slots.questions)}</td>
                        </tr>
                      );
                    })}
                    {!itemRows.length && (
                      <tr><td colSpan={10} className="px-3 py-8 text-center text-xs text-subtle">No item matches the search.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            <p className="border-t border-hairline px-4 py-2.5 text-2xs leading-relaxed text-faint">
              {tab === "students"
                ? "Completed = questions the student submitted (slide quiz: answered; slide exercise: run), up to now, out of the questions of the exercises and quizzes they attended — submitted at least one question in, Submit Exercise not needed (two exercises of 10 attended = 20); % = completed out of those. — = attended none. "
                : "Submitted = questions the student answered; Solved = every test case passed (slide quiz: the latest answer is correct), up to now. A slide exercise question counts as both once the student has run it. "}
              We Do / You Do exercises with a schedule fall on their start day; exercises without one, slide exercises and slide quizzes fall on the days students worked on them.
            </p>
          </Panel>
        </div>
      )}

      <PrintPreviewModal
        open={Boolean(printLayout && report)}
        onClose={() => setPrintLayout(null)}
        snapshot={printSnapshot}
        blocks={printBlocks}
        letterhead={letterhead}
        initialFormat={initialFormat}
        meta={printMeta}
        fields={printLayout === "items" ? ITEM_FIELDS : STUDENT_FIELDS}
        defaultEnabled={printLayout === "items" ? ITEM_DEFAULTS : STUDENT_DEFAULTS}
        filenameBase={`${fileBase}-${printLayout === "items" ? "items" : "students"}`}
        keepBlocksTogether={printLayout === "items"}
        noFillerRows
        serialPerRow
      />
    </div>
  );
}

// ─── Pieces ─────────────────────────────────────────────────────────────────

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="min-w-0 overflow-hidden rounded-xl border border-hairline bg-surface">{children}</div>;
}

function Empty({ title, hint, onGenerate }: { title: string; hint: string; onGenerate: () => void }) {
  return (
    <Panel>
      <div className="flex flex-col items-center justify-center gap-2 px-4 py-16 text-center">
        <span className="inline-flex size-11 items-center justify-center rounded-full bg-canvas text-faint">
          <ClipboardList size={20} />
        </span>
        <p className="text-sm font-semibold text-heading">{title}</p>
        <p className="max-w-md text-xs text-subtle">{hint}</p>
        <button
          type="button"
          onClick={onGenerate}
          className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-control bg-brand-strong px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-800"
        >
          <ClipboardList size={14} /> Generate Report
        </button>
      </div>
    </Panel>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-hairline bg-surface px-4 py-3">
      <div className="text-2xs font-medium text-subtle">{label}</div>
      <div className="mt-1 text-xl font-semibold text-heading">{value}</div>
      {note && <div className="mt-0.5 truncate text-2xs text-faint" title={note}>{note}</div>}
    </div>
  );
}

/** Two cells: questions completed (submitted / answered) out of the questions
 *  of the items the student attended ("15 / 20"), and that as a %, tinted by
 *  how much. "—" = attended none; hovering tells how many items they took up. */
function DoneCells({ t, label, strong }: { t: StudentTally; label: string; strong?: boolean }) {
  const p = percentOf(t.submitted, t.questions);
  const tone = p == null || t.submitted === 0
    ? "text-faint"
    : t.submitted >= t.questions ? "text-success-700" : "text-warn-700";
  const items = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;
  const note = !t.items
    ? `${label}: nothing in these days`
    : !t.attended
      ? `${label}: did not attend ${t.items === 1 ? "the 1 item" : `any of the ${t.items} items`} in these days`
      : `${label}: attended ${t.attended} of ${items(t.items)} in these days — ${t.submitted} of their ${t.questions} questions completed`;
  return (
    <>
      <td title={note} className={`${NUM} border-l border-hairline ${t.submitted ? "text-heading" : "text-faint"} ${strong ? "font-semibold" : ""}`}>
        {t.questions === 0 ? "—" : `${t.submitted} / ${t.questions}`}
      </td>
      <td title={note} className={`${NUM} font-semibold ${tone}`}>{p == null ? "—" : `${round1(p)}%`}</td>
    </>
  );
}
const BAR_PARTS = [
  { key: "solved", label: "Solved / correct / attended", swatch: "bg-success-500" },
  { key: "submitted", label: "Submitted, not solved", swatch: "bg-warn-500" },
  { key: "open", label: "Not done", swatch: "bg-ink-200" },
] as const;

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {BAR_PARTS.map((p) => (
        <span key={p.key} className="inline-flex items-center gap-1.5 text-2xs text-subtle">
          <span className={`inline-block size-2.5 rounded-full ${p.swatch}`} aria-hidden />
          {p.label}
        </span>
      ))}
    </div>
  );
}

/** One whole (every student's questions in the section) split three ways —
 *  a thin segmented bar; the figures beside it carry the numbers. */
function SplitBar({ t, solvedWord, submittedWord }: { t: Tally; solvedWord: string; submittedWord: string }) {
  const whole = Math.max(t.questions, 1);
  const parts = [
    { ...BAR_PARTS[0], value: t.solved, label: solvedWord },
    { ...BAR_PARTS[1], value: Math.max(0, t.submitted - t.solved), label: `${submittedWord}, not ${solvedWord.toLowerCase()}` },
    { ...BAR_PARTS[2], value: Math.max(0, t.questions - t.submitted), label: "Not done" },
  ].filter((p) => p.value > 0);
  const name = parts.map((p) => `${p.label} ${p.value} (${round1((p.value / whole) * 100)}%)`).join(", ");
  return (
    <div role="img" aria-label={name} title={name} className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full">
      {parts.map((p) => (
        <span key={p.key} className={`h-full first:rounded-l-full last:rounded-r-full ${p.swatch}`} style={{ width: `${(p.value / whole) * 100}%` }} />
      ))}
    </div>
  );
}

function PrintButton({ disabled, onPick }: { disabled: boolean; onPick: (layout: DailyLayout) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <button
          type="button"
          disabled={disabled}
          title={disabled ? "Generate the report first" : undefined}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-brand-300 bg-surface px-3.5 text-xs font-semibold text-brand-strong transition-colors hover:border-brand-400 hover:bg-brand-wash disabled:cursor-not-allowed disabled:border-[#e2dbd3] disabled:text-faint"
        >
          <Printer size={14} /> Preview &amp; Print <ChevronDown size={13} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="text-xs">Print the daily report</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {DAILY_LAYOUTS.map((l) => (
          <DropdownMenuItem key={l.key} onClick={() => onPick(l.key)} className="cursor-pointer flex-col items-start gap-0.5">
            <span className="text-xs font-semibold text-heading">{l.label}</span>
            <span className="text-2xs text-subtle">{l.hint}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
