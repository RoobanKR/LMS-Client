"use client"

/**
 * A module's Assessments — the page shown when "Assessment" is picked in the
 * course sidebar (trainer workspace and student course view alike).
 *
 * Presentational only: the header, one card per assessment (name, topics
 * covered, status, ⋮ menu / scheduled date, time, questions, duration and the
 * role's action), and the loading / error / empty states. The trainer's cards
 * come from the You Do assessment list (youdo/Assessment.tsx), the student's
 * from the student assessment list (coursesdetailedview assessments.tsx), so
 * every action runs through the flows those lists already have.
 */

import React, { useEffect, useRef, useState } from "react"
import {
  Award, ClipboardList, CalendarDays, Clock, CircleHelp, Hourglass, Settings,
  MoreVertical, Plus, CheckCircle2, PlayCircle, Pencil, CalendarX, Lock,
  RotateCcw, Eye, AlertCircle, RefreshCw, BadgeCheck, LayoutDashboard,
} from "lucide-react"

// ─── Types ────────────────────────────────────────────────────────────────────
export type AsmtStatus = "draft" | "upcoming" | "in_progress" | "completed" | "cancelled"

/**
 * What the student can do with an assessment right now. `again` is a second
 * button next to View Result for a test that can be taken once more (its label:
 * "Re Submit", "Retake", "Retest", "Start Retest").
 */
export type StudentAction =
  | { kind: "locked"; hint?: string }          // not open yet
  | { kind: "start"; label?: string }          // label: e.g. "Start Retest"
  | { kind: "resume"; hint?: string }         // a test under way: time left, until when
  | { kind: "submitted"; hint?: string; again?: string }
  | { kind: "result"; hint?: string; again?: string }
  | { kind: "missed"; hint?: string }          // window closed, never attended

/** Which of the card's student buttons was pressed. */
export type StudentButtonKey = "main" | "again"

/** The details table under the card's main row (built by cardFormat.cardFacts). */
export interface AssessmentFacts {
  testType: string | null      // "Final" / "Mock"
  graded: boolean
  totalMarks: number | null    // graded tests only
  passMark: number | null      // graded tests with a pass mark set
  attempts: string             // "1" — per the Attempt limit setting (1 when off)
  evaluation: string           // "Manual" / "Automation" / "AI Based"
  languages: string | null     // "Java"
}

export interface ModuleAssessmentCardData {
  id: string
  name: string
  topics: { id: string; title: string }[]
  dateLabel?: string | null      // "09 December 2026"
  timeLabel?: string | null      // "1:00 PM – 3:00 PM"
  questions: number
  durationLabel?: string | null  // "2 hrs"
  status: AsmtStatus
  student?: StudentAction
  facts?: AssessmentFacts | null
  /** Small pills after the name (a topic list's approval / set-up state). */
  badges?: React.ReactNode
  /** The pills after the name already say it (a finished test whose set-up
   *  reads Complete): no status pill beside ⋮, so it shows once. */
  hideStatus?: boolean
  /** Scheduled start (ms). Trainer: from then on the Live dashboard takes Manage Questions' place. */
  startsAt?: number | null
}

/**
 * Trainer cards: has the test reached its scheduled start? From then on, and after it ends, the card's
 * button is the Live dashboard instead of Manage Questions (user 2026-12-16: not before the start).
 */
export function assessmentStarted(item: Pick<ModuleAssessmentCardData, "startsAt">, now: number = Date.now()): boolean {
  return item.startsAt != null && now >= item.startsAt
}

/** Re-renders the list when the next scheduled start passes, so a card swaps its button without a reload. */
function useStartTick(items: ModuleAssessmentCardData[], on: boolean) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!on) return
    const now = Date.now()
    const next = items.reduce((m, i) => (i.startsAt != null && i.startsAt > now && i.startsAt < m ? i.startsAt : m), Infinity)
    if (next === Infinity) return
    const t = setTimeout(() => setTick(k => k + 1), Math.min(next - now + 500, 2 ** 31 - 1))
    return () => clearTimeout(t)
  }, [items, on, tick])
}

export interface CardMenuItem {
  key: string
  label: string
  icon: React.ReactNode
  danger?: boolean
  disabled?: boolean
  hint?: string
  onSelect: () => void
}

interface Props {
  role: "trainer" | "student"
  items: ModuleAssessmentCardData[]
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  /** Trainer: "+ Add Assessment" (header and empty state). */
  onAdd?: () => void
  canAdd?: boolean
  addDisabledHint?: string
  /** Trainer: the card's Manage Questions (before the scheduled start). */
  onManageQuestions?: (item: ModuleAssessmentCardData) => void
  /** Trainer: the card's Live dashboard, in Manage Questions' place from the scheduled start on. */
  onLiveDashboard?: (item: ModuleAssessmentCardData) => void
  /** The card's ⋮ menu (hidden when it has no items). */
  menuFor?: (item: ModuleAssessmentCardData) => CardMenuItem[]
  /** Student: Start / Resume / View Result ("main") or the second button ("again"). */
  onStudentAction?: (item: ModuleAssessmentCardData, which: StudentButtonKey) => void
  /** Id of the card whose action is busy (e.g. opening the test). */
  busyId?: string | null
  /** A topic's You Do › Assessment list: its own toolbar stands in for the header. */
  hideHeader?: boolean
  /** Id of a card to flash once (a notification's deep link). */
  highlightId?: string | null
}

// ─── Tokens (the workspace's own) ─────────────────────────────────────────────
const C = {
  orange: "#E8640C",
  orangeDark: "#C95308",
  orangeSoft: "rgba(232,100,12,0.08)",
  orangeLine: "rgba(232,100,12,0.45)",
  text: "#0F172A",
  sub: "#334155",
  muted: "#64748B",
  hint: "#94A3B8",
  border: "#E7EAF0",
  divider: "#EEF0F4",
  tag: "#EEF2F8",
  tagText: "#1E293B",
}

const STATUS: Record<AsmtStatus, { label: string; bg: string; fg: string; icon: React.ReactNode }> = {
  draft:       { label: "Draft",       bg: "#F1F5F9", fg: "#475569", icon: <Pencil size={13} /> },
  upcoming:    { label: "Upcoming",    bg: "#EFF6FF", fg: "#1D4ED8", icon: <CalendarDays size={13} /> },
  in_progress: { label: "In Progress", bg: "#FFF7ED", fg: "#C2410C", icon: <PlayCircle size={13} /> },
  completed:   { label: "Completed",   bg: "#ECFDF5", fg: "#15803D", icon: <CheckCircle2 size={13} /> },
  cancelled:   { label: "Cancelled",   bg: "#FEF2F2", fg: "#B91C1C", icon: <CalendarX size={13} /> },
}

const CSS = `
  .ma-wrap { font-family: inherit; color: ${C.text}; }
  .ma-head { display: flex; align-items: center; gap: 14px; padding: 4px 2px 18px; border-bottom: 1px solid ${C.divider}; margin-bottom: 18px; }
  .ma-head-icon { width: 48px; height: 48px; border-radius: 14px; background: ${C.orangeSoft}; color: ${C.orange}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .ma-head h1 { font-size: 22px; font-weight: 700; margin: 0; line-height: 1.2; letter-spacing: -0.01em; }
  .ma-head p { font-size: 13.5px; color: ${C.muted}; margin: 3px 0 0; }
  .ma-add { display: inline-flex; align-items: center; gap: 7px; height: 40px; padding: 0 18px; border: none; border-radius: 10px; background: ${C.orange}; color: #fff; font-size: 13.5px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: background .15s; }
  .ma-add:hover:not(:disabled) { background: ${C.orangeDark}; }
  .ma-add:disabled { opacity: .55; cursor: not-allowed; }
  .ma-list { display: flex; flex-direction: column; gap: 14px; }
  .ma-card { background: #fff; border: 1px solid ${C.border}; border-radius: 14px; }
  .ma-top { display: flex; align-items: flex-start; gap: 14px; padding: 16px 18px 14px; }
  .ma-icon { width: 44px; height: 44px; border-radius: 12px; background: ${C.orangeSoft}; color: ${C.orange}; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .ma-name { font-size: 15.5px; font-weight: 700; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ma-name-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; min-width: 0; }
  .ma-name-row .ma-name { min-width: 0; max-width: 100%; }
  .ma-card.ma-hl { animation: ma-flash 2.2s ease-out 1; }
  @keyframes ma-flash { 0% { box-shadow: 0 0 0 3px rgba(99,102,241,0.35); background: rgba(99,102,241,0.08); } 100% { box-shadow: 0 0 0 0 rgba(99,102,241,0); background: #fff; } }
  .ma-topics { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; margin-top: 7px; }
  .ma-topics-label { font-size: 12.5px; color: ${C.muted}; margin-right: 2px; }
  .ma-tag { font-size: 12px; font-weight: 500; color: ${C.tagText}; background: ${C.tag}; padding: 4px 10px; border-radius: 999px; max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ma-badge { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; padding: 5px 11px; border-radius: 8px; white-space: nowrap; }
  .ma-dots { width: 32px; height: 32px; border-radius: 8px; border: none; background: transparent; color: ${C.muted}; display: flex; align-items: center; justify-content: center; cursor: pointer; }
  .ma-dots:hover { background: #F1F5F9; color: ${C.text}; }
  .ma-bottom { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)) auto; align-items: center; border-top: 1px solid ${C.divider}; padding: 12px 18px; gap: 0; }
  .ma-cell { display: flex; align-items: flex-start; gap: 10px; padding: 2px 16px; border-left: 1px solid ${C.divider}; min-width: 0; }
  .ma-cell:first-child { border-left: none; padding-left: 0; }
  .ma-cell svg { color: ${C.muted}; flex-shrink: 0; margin-top: 2px; }
  .ma-cell-label { font-size: 11.5px; color: ${C.muted}; }
  .ma-cell-value { font-size: 13.5px; font-weight: 600; color: ${C.text}; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ma-date { display: inline-block; color: #15803D; background: #ECFDF5; padding: 1px 7px; border-radius: 6px; }
  .ma-none { color: ${C.hint}; font-weight: 500; }
  .ma-act { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 38px; padding: 0 16px; border-radius: 10px; font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap; margin-left: 16px; transition: background .15s, color .15s, border-color .15s; }
  .ma-act-outline { background: #fff; color: ${C.orange}; border: 1.5px solid ${C.orangeLine}; }
  .ma-act-outline:hover:not(:disabled) { background: ${C.orangeSoft}; border-color: ${C.orange}; }
  .ma-act-solid { background: ${C.orange}; color: #fff; border: 1.5px solid ${C.orange}; }
  .ma-act-solid:hover:not(:disabled) { background: ${C.orangeDark}; border-color: ${C.orangeDark}; }
  .ma-act-muted { background: #F8FAFC; color: ${C.hint}; border: 1.5px solid ${C.border}; cursor: not-allowed; }
  .ma-act-done { background: #ECFDF5; color: #15803D; border: 1.5px solid #BBF7D0; cursor: default; }
  .ma-act:disabled { cursor: not-allowed; }
  .ma-act-hint { font-size: 11px; color: ${C.hint}; margin: 4px 0 0 16px; text-align: center; }
  .ma-act-row { display: flex; gap: 8px; margin-left: 16px; }
  .ma-act-row .ma-act { margin-left: 0; }
  .ma-facts { padding: 0 18px 16px; overflow-x: auto; }
  .ma-ftable { width: 100%; border-collapse: separate; border-spacing: 0; border: 1px solid ${C.border}; border-radius: 10px; }
  .ma-ftable th { width: 14.28%; background: #F8FAFC; color: ${C.muted}; font-size: 11.5px; font-weight: 600; text-align: left; padding: 8px 14px; border-bottom: 1px solid ${C.border}; white-space: nowrap; }
  .ma-ftable th:first-child { border-top-left-radius: 9px; }
  .ma-ftable th:last-child { border-top-right-radius: 9px; }
  .ma-ftable td { color: ${C.text}; font-size: 13px; font-weight: 600; padding: 10px 14px; white-space: nowrap; }
  .ma-ftable th + th, .ma-ftable td + td { border-left: 1px solid ${C.divider}; }
  .ma-grade { display: inline-block; font-size: 12px; font-weight: 600; padding: 2px 9px; border-radius: 999px; }
  .ma-grade.on { background: #ECFDF5; color: #15803D; }
  .ma-grade.off { background: #F1F5F9; color: #475569; }
  .ma-menu { position: absolute; right: 0; top: 36px; z-index: 30; min-width: 196px; background: #fff; border: 1px solid ${C.border}; border-radius: 12px; box-shadow: 0 12px 32px rgba(15,23,42,0.12); padding: 6px; }
  .ma-menu button { width: 100%; display: flex; align-items: center; gap: 9px; padding: 9px 10px; border: none; background: none; border-radius: 8px; font-size: 13px; font-weight: 500; color: ${C.sub}; cursor: pointer; text-align: left; }
  .ma-menu button:hover:not(:disabled) { background: #F8FAFC; }
  .ma-menu button.danger { color: #DC2626; }
  .ma-menu button.danger:hover:not(:disabled) { background: #FEF2F2; }
  .ma-menu button:disabled { color: ${C.hint}; cursor: not-allowed; }
  .ma-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 64px 24px; border: 1px dashed ${C.border}; border-radius: 16px; background: #fff; }
  .ma-empty h3 { font-size: 16px; font-weight: 700; margin: 14px 0 6px; }
  .ma-empty p { font-size: 13px; color: ${C.muted}; margin: 0 0 18px; max-width: 380px; line-height: 1.55; }
  .ma-skel { background: linear-gradient(90deg, #F1F5F9 25%, #E9EEF4 50%, #F1F5F9 75%); background-size: 200% 100%; animation: ma-shimmer 1.2s infinite; border-radius: 8px; }
  @keyframes ma-shimmer { from { background-position: 200% 0 } to { background-position: -200% 0 } }
  @container ma (max-width: 860px) {
    .ma-bottom { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 12px; }
    .ma-cell:nth-child(3) { border-left: none; padding-left: 0; }
    .ma-action-cell { grid-column: 1 / -1; }
    .ma-act { margin-left: 0; width: 100%; }
    .ma-act-hint { margin-left: 0; }
    .ma-act-row { margin-left: 0; }
    .ma-act-row .ma-act { flex: 1; width: auto; }
    .ma-ftable th, .ma-ftable td { padding-left: 10px; padding-right: 10px; }
  }
  @container ma (max-width: 520px) {
    .ma-head { flex-wrap: wrap; }
    .ma-head .ma-add { width: 100%; justify-content: center; }
    .ma-top { flex-wrap: wrap; }
  }
`

// ─── Small parts ──────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: AsmtStatus }) {
  const s = STATUS[status] || STATUS.draft
  return <span className="ma-badge" style={{ background: s.bg, color: s.fg }}>{s.icon}{s.label}</span>
}

function CardMenu({ items }: { items: CardMenuItem[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", off)
    document.addEventListener("keydown", esc)
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc) }
  }, [open])
  if (!items.length) return null
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button className="ma-dots" aria-label="Assessment actions" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <MoreVertical size={17} />
      </button>
      {open && (
        <div className="ma-menu" role="menu">
          {items.map(it => (
            <button key={it.key} role="menuitem" className={it.danger ? "danger" : undefined} disabled={it.disabled}
              title={it.disabled ? it.hint : undefined}
              onClick={() => { setOpen(false); it.onSelect() }}>
              {it.icon}{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** `full`: the value's whole text, shown on hover when a narrow card cuts it short. */
function Detail({ icon, label, full, children }: { icon: React.ReactNode; label: string; full?: string | null; children: React.ReactNode }) {
  return (
    <div className="ma-cell">
      {icon}
      <div style={{ minWidth: 0 }}>
        <div className="ma-cell-label">{label}</div>
        <div className="ma-cell-value" title={full || undefined}>{children}</div>
      </div>
    </div>
  )
}

/** One table under the card's main row: grading, marks and the test's rules. */
function FactsTable({ f, hideEmpty = false }: { f: AssessmentFacts; hideEmpty?: boolean }) {
  const none = <span className="ma-none">—</span>
  const pct = f.passMark != null && f.totalMarks ? Math.round((f.passMark / f.totalMarks) * 100) : null
  const pass = f.graded && f.passMark != null ? `${f.passMark}${pct != null ? ` (${pct}%)` : ""}` : null
  const cols: { key: string; label: string; value: React.ReactNode; full?: string | null; empty?: boolean }[] = [
    { key: "type", label: "Test Type", value: f.testType || none, full: f.testType, empty: !f.testType },
    {
      key: "grading", label: "Grading",
      value: <span className={`ma-grade ${f.graded ? "on" : "off"}`}>{f.graded ? "Graded" : "Non-graded"}</span>,
    },
    { key: "marks", label: "Total Marks", value: f.graded && f.totalMarks ? f.totalMarks : none, empty: !(f.graded && f.totalMarks) },
    { key: "pass", label: "Pass Mark", value: pass || none, full: pass, empty: !pass },
    { key: "attempts", label: "Attempts", value: f.attempts, full: f.attempts },
    { key: "eval", label: "Evaluation", value: f.evaluation, full: f.evaluation },
    { key: "lang", label: "Language", value: f.languages || none, full: f.languages, empty: !f.languages },
  ]
  // Students see only what applies: no "—" cells (no pass mark set, not graded).
  const shown = hideEmpty ? cols.filter(c => !c.empty) : cols
  return (
    <div className="ma-facts">
      <table className="ma-ftable">
        <thead><tr>{shown.map(c => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
        <tbody><tr>{shown.map(c => <td key={c.key} title={c.full || undefined}>{c.value}</td>)}</tr></tbody>
      </table>
    </div>
  )
}

function StudentButton({ item, onAction, busy }: { item: ModuleAssessmentCardData; onAction?: (i: ModuleAssessmentCardData, which: StudentButtonKey) => void; busy?: boolean }) {
  const a: StudentAction = item.student || { kind: "locked" }
  const go = () => onAction?.(item, "main")
  const again = (label?: string) => label
    ? <button className="ma-act ma-act-solid" disabled={busy} onClick={() => onAction?.(item, "again")}><RotateCcw size={15} />{busy ? "Opening…" : label}</button>
    : null
  switch (a.kind) {
    case "start":
      return <button className="ma-act ma-act-solid" disabled={busy} onClick={go}><PlayCircle size={15} />{busy ? "Opening…" : a.label || "Start Assessment"}</button>
    case "resume":
      return <><button className="ma-act ma-act-solid" disabled={busy} onClick={go}><RotateCcw size={15} />{busy ? "Opening…" : "Resume Assessment"}</button>{a.hint && <div className="ma-act-hint">{a.hint}</div>}</>
    case "result":
      // Submitted, with its result to open. A test with attempts left (Re
      // Submit / Retake / Retest) gets that button on a row of its own.
      return (
        <>
          <div className="ma-act-row">
            <span className="ma-act ma-act-done" role="status"><BadgeCheck size={15} />Submitted</span>
            <button className="ma-act ma-act-outline" disabled={busy} onClick={go}><Eye size={15} />View Result</button>
          </div>
          {a.again && <div className="ma-act-row" style={{ marginTop: 8 }}>{again(a.again)}</div>}
          {a.hint && <div className="ma-act-hint">{a.hint}</div>}
        </>
      )
    case "submitted":
      return (
        <>
          <div className="ma-act-row">
            <button className="ma-act ma-act-done" disabled><BadgeCheck size={15} />Submitted</button>
            {again(a.again)}
          </div>
          {a.hint && <div className="ma-act-hint">{a.hint}</div>}
        </>
      )
    case "missed":
      return <><button className="ma-act ma-act-muted" disabled><CalendarX size={15} />Missed</button>{a.hint && <div className="ma-act-hint">{a.hint}</div>}</>
    default:
      return <><button className="ma-act ma-act-muted" disabled><Lock size={14} />Start Assessment</button>{a.hint && <div className="ma-act-hint">{a.hint}</div>}</>
  }
}

function SkeletonCard() {
  return (
    <div className="ma-card" aria-hidden="true">
      <div className="ma-top">
        <div className="ma-skel" style={{ width: 44, height: 44, borderRadius: 12 }} />
        <div style={{ flex: 1 }}>
          <div className="ma-skel" style={{ width: "32%", height: 16 }} />
          <div className="ma-skel" style={{ width: "58%", height: 22, marginTop: 10 }} />
        </div>
      </div>
      <div className="ma-bottom">
        {[0, 1, 2, 3].map(i => <div key={i} className="ma-cell"><div className="ma-skel" style={{ width: "70%", height: 30 }} /></div>)}
        <div className="ma-skel" style={{ width: 150, height: 38, marginLeft: 16 }} />
      </div>
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function ModuleAssessmentsView({
  role, items, loading, error, onRetry, onAdd, canAdd = true, addDisabledHint,
  onManageQuestions, onLiveDashboard, menuFor, onStudentAction, busyId, hideHeader, highlightId,
}: Props) {
  const trainer = role === "trainer"
  useStartTick(items, trainer && !!onLiveDashboard)
  return (
    <div className="ma-wrap" style={{ containerType: "inline-size", containerName: "ma" } as React.CSSProperties}>
      <style>{CSS}</style>

      {!hideHeader && <header className="ma-head">
        <div className="ma-head-icon"><ClipboardList size={24} strokeWidth={1.8} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>Assessments</h1>
          <p>{trainer ? "Create and manage assessments for this module." : "View and attend your scheduled assessments."}</p>
        </div>
        {trainer && onAdd && (
          <button className="ma-add" onClick={onAdd} disabled={!canAdd} title={!canAdd ? addDisabledHint : undefined}>
            <Plus size={17} strokeWidth={2.4} />Add Assessment
          </button>
        )}
      </header>}

      {loading ? (
        <div className="ma-list"><SkeletonCard /><SkeletonCard /></div>
      ) : error ? (
        <div className="ma-empty" role="alert">
          <AlertCircle size={30} color="#EF4444" />
          <h3>Assessments couldn&apos;t be loaded</h3>
          <p>{error}</p>
          {onRetry && <button className="ma-act ma-act-outline" style={{ marginLeft: 0 }} onClick={onRetry}><RefreshCw size={14} />Try again</button>}
        </div>
      ) : items.length === 0 ? (
        <div className="ma-empty">
          <div className="ma-head-icon" style={{ width: 56, height: 56, borderRadius: 16 }}><Award size={26} strokeWidth={1.8} /></div>
          {trainer ? (
            <>
              <h3>No assessments yet</h3>
              <p>Create an assessment to evaluate students on the topics covered in this module.</p>
              {onAdd && (
                <button className="ma-add" onClick={onAdd} disabled={!canAdd} title={!canAdd ? addDisabledHint : undefined}>
                  <Plus size={17} strokeWidth={2.4} />Add Assessment
                </button>
              )}
            </>
          ) : (
            <>
              <h3>No assessments scheduled</h3>
              <p style={{ marginBottom: 0 }}>Assessments scheduled for this module will appear here.</p>
            </>
          )}
        </div>
      ) : (
        <div className="ma-list">
          {items.map(item => (
            <article key={item.id} className={`ma-card${highlightId && highlightId === item.id ? " ma-hl" : ""}`}>
              <div className="ma-top">
                <div className="ma-icon"><Award size={22} strokeWidth={1.8} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {item.badges
                    ? <div className="ma-name-row"><h3 className="ma-name" title={item.name}>{item.name}</h3>{item.badges}</div>
                    : <h3 className="ma-name" title={item.name}>{item.name}</h3>}
                  <div className="ma-topics">
                    <span className="ma-topics-label">Topics Covered:</span>
                    {item.topics.length
                      ? item.topics.map(t => <span key={t.id} className="ma-tag" title={t.title}>{t.title}</span>)
                      : <span className="ma-none" style={{ fontSize: 12.5 }}>—</span>}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {!item.hideStatus && <StatusBadge status={item.status} />}
                  {menuFor && <CardMenu items={menuFor(item)} />}
                </div>
              </div>
              <div className="ma-bottom">
                <Detail icon={<CalendarDays size={17} />} label="Scheduled Date">
                  {item.dateLabel ? <span className="ma-date">{item.dateLabel}</span> : <span className="ma-none">Not scheduled</span>}
                </Detail>
                <Detail icon={<Clock size={17} />} label="Time" full={item.timeLabel}>
                  {item.timeLabel || <span className="ma-none">—</span>}
                </Detail>
                <Detail icon={<CircleHelp size={17} />} label="Questions">{item.questions}</Detail>
                <Detail icon={<Hourglass size={17} />} label="Duration" full={item.durationLabel}>
                  {item.durationLabel || <span className="ma-none">—</span>}
                </Detail>
                <div className="ma-action-cell" style={{ display: "flex", flexDirection: "column", alignItems: "stretch" }}>
                  {trainer ? (
                    onLiveDashboard && assessmentStarted(item) ? (
                      <button className="ma-act ma-act-outline" onClick={() => onLiveDashboard(item)}>
                        <LayoutDashboard size={15} />Live dashboard
                      </button>
                    ) : onManageQuestions && (
                      <button className="ma-act ma-act-outline" onClick={() => onManageQuestions(item)}>
                        <Settings size={15} />Manage Questions
                      </button>
                    )
                  ) : (
                    <StudentButton item={item} onAction={onStudentAction} busy={busyId === item.id} />
                  )}
                </div>
              </div>
              {item.facts && <FactsTable f={item.facts} hideEmpty={!trainer} />}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
