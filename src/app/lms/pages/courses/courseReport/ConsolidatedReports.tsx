"use client";

// Course Report ▸ Report Type — the Assessment and Module reports on screen.
// The same tables the Excel download lays out (consolidatedReportExcel.ts):
// two header rows (the group, then its columns), one line per student per
// batch, ordered phase → batch → name.

import React from "react";
import { Info } from "lucide-react";
import type { StudentLine } from "./courseReportPrint";
import { round1 } from "./reportData";
import {
  assessmentDates, type AssessmentCell, type AssessmentReport, type ScoreMode,
} from "./assessmentReport";
import { spanText, type Figure, type ModuleReport } from "./moduleReport";
import { gradeScaleFrom } from "./gradeScale";

const TH = "px-2.5 py-2 text-2xs font-semibold uppercase tracking-wide text-subtle whitespace-nowrap border-b border-hairline";
const TH_GROUP = "px-2.5 py-1.5 text-2xs font-bold uppercase tracking-wider text-heading border-b border-l border-hairline bg-[#fbf3ea]";
const TD = "px-2.5 py-2 text-xs text-body align-middle whitespace-nowrap border-b border-hairline";
const TD_NUM = `${TD} text-center tabular-nums`;
/** The first two columns (S.No, Name) stay put while the scores scroll. */
const STICKY_NO = "sticky left-0 z-[1] w-10 min-w-10 bg-surface";
const STICKY_NAME = "sticky left-10 z-[1] min-w-[180px] bg-surface shadow-[1px_0_0_0_var(--color-hairline,#eee)]";

function Shell({ toolbar, children }: { toolbar: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2.5">{toolbar}</div>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </div>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[#e7ddd1] bg-surface px-6 py-16 text-center">
      <p className="text-sm font-semibold text-heading">{title}</p>
      <p className="mt-1 max-w-md text-xs text-subtle">{body}</p>
    </div>
  );
}

/** A Performance Level as a small tinted pill. */
export function LevelPill({ level }: { level: string }) {
  if (!level) return <span className="text-faint">—</span>;
  const l = level.toLowerCase();
  const tone = l.includes("excellent")
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : l.includes("good")
      ? "bg-green-50 text-green-700 border-green-200"
      : l.includes("average") || l.includes("fair")
        ? "bg-amber-50 text-amber-700 border-amber-200"
        : l.includes("poor") || l.includes("absent")
          ? "bg-red-50 text-red-700 border-red-200"
          : "bg-canvas text-subtle border-hairline";
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-2xs font-semibold ${tone}`}>{level}</span>;
}

/** The student's own columns. */
function StudentCells({ line, index, showPhase, batchName, onOpenStudent, trainer }: {
  line: StudentLine;
  index: number;
  showPhase: boolean;
  batchName: (line: StudentLine) => string;
  onOpenStudent?: (id: string) => void;
  trainer?: string;
}) {
  return (
    <>
      <td className={`${TD} ${STICKY_NO} text-center text-subtle tabular-nums`}>{index + 1}</td>
      <td className={`${TD} ${STICKY_NAME}`}>
        {onOpenStudent ? (
          <button type="button" onClick={() => onOpenStudent(line.student.id)} className="font-medium text-heading hover:text-brand-strong hover:underline" title="Open this student's results">
            {line.student.name}
          </button>
        ) : <span className="font-medium text-heading">{line.student.name}</span>}
      </td>
      <td className={`${TD} tabular-nums`}>{line.student.regNo || "—"}</td>
      <td className={`${TD} text-subtle`}>{line.student.email || "—"}</td>
      {showPhase && <td className={TD}>{line.phase || "—"}</td>}
      <td className={TD}>{batchName(line) || "—"}</td>
      {trainer !== undefined && <td className={TD}>{trainer || "—"}</td>}
    </>
  );
}

const studentHeads = (showPhase: boolean, trainer: boolean) => [
  "Register No.", "Email", ...(showPhase ? ["Phase"] : []), "Batch", ...(trainer ? ["Trainer"] : []),
];

// ═══ Assessment ═════════════════════════════════════════════════════════════

function ScoreCell({ cell, mode, first }: { cell: AssessmentCell; mode: ScoreMode; first?: boolean }) {
  const edge = first ? "border-l border-hairline" : "";
  if (cell.kind === "na") return <td className={`${TD_NUM} ${edge} bg-canvas/60 text-faint`} title="Not set for this student's batch">·</td>;
  if (cell.kind === "absent") return <td className={`${TD_NUM} ${edge} font-bold text-red-600`} title="Absent — never started, and it has closed">A</td>;
  if (cell.kind === "open") return <td className={`${TD_NUM} ${edge} text-faint`} title="Not attempted yet — still open">—</td>;
  const value = round1((mode === "marks" ? cell.marks : cell.percent) ?? 0);
  return (
    <td
      className={`${TD_NUM} ${edge} ${cell.completed ? "text-heading" : "italic text-amber-700"}`}
      title={`${round1(cell.marks ?? 0)} / ${round1(cell.total)} marks · ${round1(cell.percent ?? 0)}%${cell.completed ? "" : " · in progress, not submitted yet"}`}
    >
      {value}
    </td>
  );
}

export function AssessmentReportView({
  report, showPhase, batchName, scoreMode, onScoreMode, onOpenExercise, onOpenStudent, coverage,
}: {
  report: AssessmentReport;
  showPhase: boolean;
  batchName: (line: StudentLine) => string;
  scoreMode: ScoreMode;
  onScoreMode: (mode: ScoreMode) => void;
  onOpenExercise: (id: string) => void;
  onOpenStudent: (id: string) => void;
  /** Which exercises it covers, in words. */
  coverage: string;
}) {
  if (!report.exercises.length) {
    return (
      <Empty
        title="No assessments for these filters"
        body="The Assessment report lists graded work — by default the course's You Do assessments. Pick an Activity or Exercises that are graded, then Generate Report."
      />
    );
  }
  const multi = report.groups.length > 1;
  const heads = studentHeads(showPhase, false);
  const scale = gradeScaleFrom(report, report.rows.map((r) => r.line));
  const basicSpan = 2 + heads.length;
  const unique = new Set(report.rows.map((r) => r.line.student.id)).size;

  return (
    <Shell
      toolbar={(
        <>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-heading">
              {report.exercises.length} assessment{report.exercises.length === 1 ? "" : "s"} · {unique} student{unique === 1 ? "" : "s"}
            </p>
            <p className="flex items-center gap-1 text-2xs text-subtle">
              <Info size={11} className="shrink-0" />
              {coverage} A = absent (closed, never started), counted as 0 in the average · — = still open · italic = in progress.
            </p>
          </div>
          <div className="inline-flex overflow-hidden rounded-control border border-hairline-strong bg-surface" role="tablist" aria-label="Score as">
            {([["percent", "Out of 100"], ["marks", "Marks scored"]] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={scoreMode === key}
                onClick={() => onScoreMode(key)}
                className={`h-8 px-3 text-2xs font-semibold transition-colors ${scoreMode === key ? "bg-brand-strong text-white" : "text-body hover:bg-row-hover"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    >
      <table className="w-full min-w-max border-separate border-spacing-0 text-left">
        <thead className="sticky top-0 z-[2] bg-canvas">
          <tr>
            <th colSpan={2} className={`${TH_GROUP} sticky left-0 z-[1] border-l-0 text-left`}>Basic Details</th>
            {basicSpan > 2 && <th colSpan={basicSpan - 2} className={`${TH_GROUP} border-l-0`} />}
            {report.groups.map((g) => (
              <th key={g.key} colSpan={g.exercises.length + 2} className={`${TH_GROUP} text-center`}>Scores — {g.label}</th>
            ))}
            {multi && <th colSpan={2} className={`${TH_GROUP} text-center`}>Overall</th>}
          </tr>
          <tr>
            <th className={`${TH} ${STICKY_NO} bg-canvas text-center`}>S.No</th>
            <th className={`${TH} ${STICKY_NAME} bg-canvas`}>Name</th>
            {heads.map((h) => <th key={h} className={TH}>{h}</th>)}
            {report.groups.map((g) => (
              <React.Fragment key={g.key}>
                {g.exercises.map((ex, i) => (
                  <th key={ex.id} className={`${TH} min-w-[120px] max-w-[200px] whitespace-normal text-center normal-case tracking-normal ${i === 0 ? "border-l border-hairline" : ""}`}>
                    <button
                      type="button"
                      onClick={() => onOpenExercise(ex.id)}
                      title={`${ex.name} — open its results`}
                      className="line-clamp-2 text-2xs font-semibold text-heading hover:text-brand-strong hover:underline"
                    >
                      {ex.name}
                    </button>
                    <span className="block text-[10px] font-normal text-subtle">{assessmentDates(ex) || "No dates"}</span>
                    <span className="block text-[10px] font-normal text-faint">
                      {scoreMode === "marks" ? `out of ${round1(ex.totalMarks)}` : "out of 100"}
                    </span>
                  </th>
                ))}
                <th className={`${TH} text-center`}>Average</th>
                <th className={`${TH} text-center`}>Level</th>
              </React.Fragment>
            ))}
            {multi && (
              <>
                <th className={`${TH} border-l border-hairline text-center`}>Average</th>
                <th className={`${TH} text-center`}>Level</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {report.rows.length === 0 && (
            <tr><td colSpan={999} className="px-3 py-10 text-center text-xs text-subtle">No students match.</td></tr>
          )}
          {report.rows.map((row, i) => (
            <tr key={`${row.line.student.id}|${row.line.batchId}`} className="hover:bg-row-hover/60 [&>td.sticky]:hover:bg-row-hover">
              <StudentCells line={row.line} index={i} showPhase={showPhase} batchName={batchName} onOpenStudent={onOpenStudent} />
              {report.groups.map((g) => {
                const st = row.groups.get(g.key)!;
                return (
                  <React.Fragment key={g.key}>
                    {g.exercises.map((ex, ei) => (
                      <ScoreCell key={ex.id} cell={row.cells.get(ex.id)!} mode={scoreMode} first={ei === 0} />
                    ))}
                    <td className={`${TD_NUM} font-semibold text-heading`}>{st.average == null ? <span className="text-faint">—</span> : round1(st.average)}</td>
                    <td className={`${TD} text-center`}><LevelPill level={st.level} /></td>
                  </React.Fragment>
                );
              })}
              {multi && (
                <>
                  <td className={`${TD_NUM} border-l border-hairline font-semibold text-heading`}>
                    {row.overall.average == null ? <span className="text-faint">—</span> : round1(row.overall.average)}
                  </td>
                  <td className={`${TD} text-center`}><LevelPill level={row.overall.level} /></td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Grade scale: how many students reached each band (each assessment's
          own, with its range), were absent — and the total. */}
      {scale && (
        <div className="border-t border-hairline px-3 py-3">
          <p className="mb-2 text-xs font-semibold text-heading">{scale.title} — students per grade</p>
          <div className="overflow-x-auto">
            <table className="min-w-max border-separate border-spacing-0 text-left">
              <thead>
                <tr>
                  <th className={`${TH} bg-canvas`}>Grade Scale</th>
                  {scale.exercises.map((ex) => (
                    <th key={ex.id} className={`${TH} max-w-[160px] truncate bg-canvas text-center normal-case tracking-normal`} title={ex.name}>{ex.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {scale.rows.map((row) => (
                  <tr key={row.label}>
                    <td className={`${TD} ${row.kind === "total" ? "font-bold text-heading" : ""}`}>
                      {row.kind === "total" ? row.label : (
                        <span className="inline-flex items-center gap-1.5">
                          <LevelPill level={row.level} />
                          {row.label !== row.level && <span className="text-2xs text-subtle">{row.label.slice(row.level.length).trim()}</span>}
                        </span>
                      )}
                    </td>
                    {row.values.map((v, i) => (
                      <td key={scale.exercises[i].id} className={`${TD_NUM} ${row.kind === "total" ? "font-bold text-heading" : ""}`}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Shell>
  );
}

// ═══ Module ═════════════════════════════════════════════════════════════════

function CountCell({ f, strong, first }: { f: Figure; strong?: boolean; first?: boolean }) {
  const edge = first ? "border-l border-hairline" : "";
  if (f.total === 0) return <td className={`${TD_NUM} ${edge} text-faint`} title="Nothing set">—</td>;
  const tone = f.done >= f.total ? "text-emerald-700" : f.done === 0 ? "text-red-600" : "text-heading";
  return (
    <td className={`${TD_NUM} ${edge} ${tone} ${strong ? "font-bold" : "font-medium"}`} title={`${f.done} of ${f.total} done`}>
      {f.done}
    </td>
  );
}

export function ModuleReportView({
  report, showPhase, batchName, trainerOf, onOpenStudent, slideExercisesRead,
}: {
  report: ModuleReport;
  showPhase: boolean;
  batchName: (line: StudentLine) => string;
  trainerOf: (line: StudentLine) => string;
  onOpenStudent: (id: string) => void;
  slideExercisesRead: boolean;
}) {
  if (!report.modules.length) {
    return (
      <Empty
        title="Nothing to count for these filters"
        body="No module has I Do questions, We Do, You Do exercises or assessments set for the students listed. Try another Phase, Batch or Module."
      />
    );
  }
  const heads = studentHeads(showPhase, true);
  const basicSpan = 2 + heads.length;
  const unique = new Set(report.lines.map((l) => l.line.student.id)).size;

  return (
    <Shell
      toolbar={(
        <div className="min-w-0">
          <p className="text-xs font-semibold text-heading">
            {report.modules.length} module{report.modules.length === 1 ? "" : "s"} · {unique} student{unique === 1 ? "" : "s"}
          </p>
          <p className="flex items-start gap-1 text-2xs text-subtle">
            <Info size={11} className="mt-px shrink-0" />
            <span>
              Header = how many the module holds; cell = how many the student did. I Do counts each slide quiz question and
              slide program answered; We Do / You Do count exercises completed
              {report.sections.some((x) => x.key === "assessment") ? "; Assessment counts the module's assessments completed (You Do leaves them out)." : "."}
              {!slideExercisesRead && " Slide programs could not be read, so I Do counts slide quizzes only."}
            </span>
          </p>
        </div>
      )}
    >
      <table className="w-full min-w-max border-separate border-spacing-0 text-left">
        <thead className="sticky top-0 z-[2] bg-canvas">
          <tr>
            <th colSpan={2} className={`${TH_GROUP} sticky left-0 z-[1] border-l-0 text-left`}>Student Details</th>
            {basicSpan > 2 && <th colSpan={basicSpan - 2} className={`${TH_GROUP} border-l-0`} />}
            {report.modules.map((m) => (
              <th key={m.id} colSpan={report.sections.length} className={`${TH_GROUP} max-w-[260px] whitespace-normal text-center normal-case tracking-normal`} title={m.title}>
                <span className="line-clamp-2">{m.title}</span>
                {showPhase && m.phase && <span className="block text-[10px] font-medium text-subtle">{m.phase}</span>}
              </th>
            ))}
            <th colSpan={report.sections.length + 1} className={`${TH_GROUP} text-center`}>Consolidated</th>
          </tr>
          <tr>
            <th className={`${TH} ${STICKY_NO} bg-canvas text-center`}>S.No</th>
            <th className={`${TH} ${STICKY_NAME} bg-canvas`}>Name</th>
            {heads.map((h) => <th key={h} className={TH}>{h}</th>)}
            {report.modules.map((m) => {
              const head = report.heads.get(m.id)!;
              return report.sections.map((s, si) => (
                <th key={`${m.id}-${s.key}`} className={`${TH} text-center normal-case ${si === 0 ? "border-l border-hairline" : ""}`}>
                  {s.label} ({spanText(head[s.key])})
                </th>
              ));
            })}
            {report.sections.map((s, si) => (
              <th key={`t-${s.key}`} className={`${TH} text-center normal-case ${si === 0 ? "border-l border-hairline" : ""}`}>
                {s.label} ({spanText(report.totalHeads[s.key])})
              </th>
            ))}
            <th className={`${TH} text-center normal-case`}>Total ({spanText(report.totalHeads.all)})</th>
          </tr>
        </thead>
        <tbody>
          {report.lines.length === 0 && (
            <tr><td colSpan={999} className="px-3 py-10 text-center text-xs text-subtle">No students match.</td></tr>
          )}
          {report.lines.map((l, i) => (
            <tr key={`${l.line.student.id}|${l.line.batchId}`} className="hover:bg-row-hover/60 [&>td.sticky]:hover:bg-row-hover">
              <StudentCells
                line={l.line}
                index={i}
                showPhase={showPhase}
                batchName={batchName}
                trainer={trainerOf(l.line)}
                onOpenStudent={onOpenStudent}
              />
              {report.modules.map((m) => {
                const f = l.by.get(m.id)!;
                return report.sections.map((s, si) => <CountCell key={`${m.id}-${s.key}`} f={f[s.key]} first={si === 0} />);
              })}
              {report.sections.map((s, si) => <CountCell key={`t-${s.key}`} f={l.totals[s.key]} strong first={si === 0} />)}
              <td className={`${TD_NUM} font-bold text-heading`} title={`${l.done} of ${l.set} done`}>{l.done}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Shell>
  );
}
