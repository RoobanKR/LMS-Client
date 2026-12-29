"use client"

// The report of one PPT / PDF / Word / video, student by student: attempted, correct
// and the score out of 100%. "Show more" opens a student to every question of the
// file, each with a green tick or a red cross.
//   • In the Live MCQ window (LiveMcq.tsx) it is the list of names on the right, made
//     wider with the Report button or by dragging its edge.
//   • The exercise window opens it from the right side (ReportDrawer.tsx).
// It shows as many columns as its own width has room for. One bar everywhere: green is
// right, red is wrong, grey is not attempted. The figures are counted in
// reportModel.ts; printing is PrintReport.tsx.
import React, { Fragment, memo, useEffect, useMemo, useState } from "react"
import { ArrowDown, ArrowUp, Check, ChevronDown, Code2, Minus, Printer, Search, Trophy, X } from "lucide-react"
import { TrialBadge } from "@/components/TrialBadge"
import type { PlaceWord } from "../slide-exercise/slideExercises"
import { briefly, inFull, pctOf, placeOf, type FileReportView, type Mark, type QuestionLine, type StudentLine } from "./reportModel"
import { PRINT_LAYOUTS, type PrintLayout } from "./reportPrint"

const CSS = `
  .srp { container-type: inline-size; flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: #fff; color: #111827; }
  .srp-head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 14px; padding: 16px 18px 14px; }
  .srp-ring { position: relative; flex-shrink: 0; width: 64px; height: 64px; }
  .srp-ring circle { fill: none; stroke-width: 3.6; transition: stroke-dasharray .5s ease, stroke-dashoffset .5s ease; }
  .srp-ring b { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 800; }
  .srp-sum { flex: 1 1 210px; min-width: 0; }
  .srp-sum b { display: block; font-size: 17px; font-weight: 700; line-height: 1.3; }
  .srp-sum p { margin: 2px 0 0; font-size: 13px; line-height: 1.45; color: #4B5563; }
  .srp-find { flex: 0 1 200px; min-width: 130px; display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 11px; border: 1px solid #E5E7EB; border-radius: 10px; color: #6B7280; }
  .srp-find:focus-within { border-color: #EA580C; box-shadow: 0 0 0 3px rgba(234,88,12,.14); }
  .srp-find input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; font: inherit; font-size: 14px; color: #111827; }
  .srp-print { position: relative; }
  .srp-btn { display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 0 13px; border-radius: 10px; border: 1px solid #E5E7EB; background: #fff; color: #111827; font-size: 14px; font-weight: 600; white-space: nowrap; cursor: pointer; }
  .srp-btn:hover:not(:disabled) { background: #F9FAFB; }
  .srp-btn:disabled { opacity: .5; cursor: not-allowed; }
  .srp-menu { position: absolute; top: 42px; right: 0; z-index: 5; width: min(300px, 80vw); padding: 6px; border: 1px solid #E5E7EB; border-radius: 14px; background: #fff; box-shadow: 0 16px 40px rgba(17,24,39,.16); }
  .srp-menu button { display: block; width: 100%; padding: 9px 11px; border: 0; border-radius: 9px; background: none; text-align: left; cursor: pointer; }
  .srp-menu button:hover { background: #FFF7ED; }
  .srp-menu b { display: block; font-size: 14px; font-weight: 600; color: #111827; }
  .srp-menu span { font-size: 12.5px; color: #4B5563; }
  .srp-veil { position: fixed; inset: 0; z-index: 4; }
  .srp-topics { display: flex; flex-wrap: wrap; gap: 6px; max-height: 74px; overflow-y: auto; margin: 0; padding: 0 18px 14px; list-style: none; }
  .srp-topic { display: inline-flex; align-items: center; gap: 8px; max-width: 100%; height: 30px; padding: 0 11px; border: 1px solid #E5E7EB; border-radius: 99px; font-size: 13px; white-space: nowrap; }
  .srp-topic span { overflow: hidden; text-overflow: ellipsis; max-width: 200px; color: #374151; }
  .srp-topic .srp-bar { width: 44px; }

  .srp-bar { display: flex; gap: 2px; height: 8px; border-radius: 99px; overflow: hidden; background: #E5E7EB; }
  .srp-bar i { transition: width .5s ease; }
  .srp-bar .ok { background: #16A34A; }
  .srp-bar .no { background: #DC2626; }

  .srp-list { flex: 1; min-height: 0; overflow: auto; border-top: 1px solid #E5E7EB; }
  .srp-t { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 14px; }
  .srp-t th { position: sticky; top: 0; z-index: 2; height: 40px; padding: 0 10px; border-bottom: 1px solid #E5E7EB; background: #F9FAFB; font-size: 13px; font-weight: 600; color: #4B5563; text-align: left; white-space: nowrap; }
  .srp-t th button { display: inline-flex; align-items: center; gap: 4px; padding: 4px 0; border: 0; background: none; font: inherit; color: inherit; cursor: pointer; }
  .srp-t th button:hover, .srp-t th[aria-sort] button { color: #111827; }
  .srp-t td { height: 56px; padding: 7px 10px; border-bottom: 1px solid #F3F4F6; white-space: nowrap; font-variant-numeric: tabular-nums; color: #6B7280; }
  .srp-t th:first-child, .srp-t td:first-child { padding-left: 18px; }
  .srp-t td b { font-size: 15px; font-weight: 700; color: #111827; }
  .srp-row { cursor: pointer; }
  .srp-row:hover td { background: #FFFBF7; }
  .srp-row.open td { background: #FFF7ED; border-bottom-color: transparent; }
  .srp-row.idle td b { font-weight: 600; color: #6B7280; }
  .srp-t .srp-who { width: 34%; white-space: normal; }
  .srp-who div { display: flex; align-items: center; gap: 7px; font-weight: 600; line-height: 1.3; color: #111827; overflow-wrap: anywhere; }
  .srp-who small { display: block; margin-top: 1px; font-size: 12.5px; color: #6B7280; }
  .srp-row.idle .srp-who div { font-weight: 500; color: #4B5563; }
  .srp-now div { display: flex; align-items: center; gap: 7px; }
  .srp-now span { max-width: 90px; overflow: hidden; text-overflow: ellipsis; font-weight: 700; color: #374151; }
  .srp-t .srp-score { width: 30%; }
  .srp-score div { display: flex; align-items: center; gap: 10px; }
  .srp-score b { width: 44px; }
  .srp-score .srp-bar { flex: 1; min-width: 60px; }
  .srp-score svg { flex-shrink: 0; color: #D97706; }
  .srp-t .srp-end { width: 1%; padding-right: 14px; text-align: right; }
  .srp-more { display: inline-flex; align-items: center; gap: 4px; height: 32px; padding: 0 10px; border: 0; border-radius: 9px; background: none; font-size: 13.5px; font-weight: 600; color: #C2410C; cursor: pointer; }
  .srp-more:hover { background: #FFEDD5; }
  .srp-more svg { transition: transform .2s ease; }
  .srp-more[aria-expanded=true] svg { transform: rotate(180deg); }
  .srp-t .srp-group td { height: 34px; padding-top: 8px; padding-bottom: 8px; background: #F9FAFB; font-size: 13px; font-weight: 600; color: #4B5563; }

  .srp-t .srp-all { height: auto; padding: 0 18px 18px; background: #FFF7ED; white-space: normal; color: #111827; }
  .srp-all > div { border: 1px solid #FED7AA; border-radius: 14px; background: #fff; overflow: hidden; animation: srp-in .2s ease; }
  @keyframes srp-in { from { opacity: 0; transform: translateY(-6px); } }
  .srp-tally { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 0; padding: 12px 16px; border-bottom: 1px solid #F3F4F6; font-size: 13.5px; font-weight: 600; }
  .srp-tally span { display: inline-flex; align-items: center; gap: 7px; }
  .srp-all ol { margin: 0; padding: 0; list-style: none; }
  .srp-q { display: grid; grid-template-columns: 26px minmax(0, 1.5fr) minmax(0, 1fr); align-items: start; gap: 12px; padding: 12px 16px; }
  .srp-q + .srp-q { border-top: 1px solid #F3F4F6; }
  .srp-q p { margin: 0; font-size: 14.5px; line-height: 1.45; overflow-wrap: anywhere; }
  .srp-q p.ask { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; font-weight: 500; white-space: pre-line; }
  .srp-q p.said { max-height: 132px; overflow-y: auto; font-weight: 600; white-space: pre-line; }
  .srp-q small { display: block; margin-top: 3px; font-size: 12.5px; line-height: 1.4; color: #6B7280; overflow-wrap: anywhere; }
  .srp-q .none { font-weight: 400; color: #6B7280; }
  .srp-empty { margin: 0; padding: 40px 18px; text-align: center; font-size: 14px; color: #4B5563; }
  .srp :is(button):focus-visible { outline: 2px solid #EA580C; outline-offset: 2px; }

  /* The columns that a narrower report leaves out; all of it is in "Show more" too */
  @container (max-width: 859px) { .srp-code { display: none; } }
  @container (max-width: 719px) { .srp-now, .srp-more span, .srp-print .wide { display: none; } .srp-more { width: 32px; padding: 0; justify-content: center; } .srp-find { flex: 1 1 150px; } }
  @container (max-width: 539px) {
    .srp-sum { flex-basis: calc(100% - 90px); } .srp-topics { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: thin; } .srp-topic { flex-shrink: 0; }
    .srp-score .srp-bar { display: none; } .srp-t .srp-score { width: 1%; } .srp-score b { width: auto; } .srp-t .srp-who { width: auto; }
    .srp-t th, .srp-t td { padding-left: 6px; padding-right: 6px; } .srp-t th:first-child, .srp-t td:first-child { padding-left: 14px; } .srp-t .srp-end { padding-right: 8px; }
    .srp-t .srp-all { padding: 0 10px 12px; } .srp-q { grid-template-columns: 26px minmax(0, 1fr); gap: 6px 10px; padding: 12px; } .srp-q > :nth-child(3) { grid-column: 2; }
  }
  @media (prefers-reduced-motion: reduce) { .srp *, .srp-all > div { transition: none !important; animation: none !important; } }
`

/** A green tick or a red cross in a circle; a blue tick for an answer nobody marks. */
export function RightWrong({ right, size = 20 }: { right: boolean | null; size?: number }) {
  const Icon = right === false ? X : Check
  const name = right === null ? "Answered" : right ? "Correct" : "Wrong"
  return (
    <span role="img" aria-label={name} title={name}
      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: size, height: size, borderRadius: 99, background: right === null ? "#2563EB" : right ? "#16A34A" : "#DC2626", color: "#fff" }}>
      <Icon size={size * 0.65} strokeWidth={3} />
    </span>
  )
}

/** A question the student has not attempted. */
const NotYet = ({ size = 20 }: { size?: number }) => (
  <span role="img" aria-label="Not attempted" title="Not attempted"
    style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: size, height: size, borderRadius: 99, border: "1.5px solid #D1D5DB", color: "#9CA3AF" }}>
    <Minus size={size * 0.6} strokeWidth={3} />
  </span>
)

/** What is right and what is wrong of `of`; the rest stays grey. */
const Bar = ({ right, wrong, of }: { right: number; wrong: number; of: number }) => (
  <span className="srp-bar" aria-hidden>
    {right > 0 && <i className="ok" style={{ width: `${(right / of) * 100}%` }} />}
    {wrong > 0 && <i className="no" style={{ width: `${(wrong / of) * 100}%` }} />}
  </span>
)

/** The same as a ring, with its percentage in the middle. */
function Ring({ right, wrong, of }: { right: number; wrong: number; of: number }) {
  const arc = (n: number, before: number, colour: string) => n > 0 && (
    <circle cx="18" cy="18" r="15.9155" stroke={colour} strokeDasharray={`${Math.max(0, (n / of) * 100 - (n < of ? 1.6 : 0))} 100`} strokeDashoffset={-(before / of) * 100} />
  )
  return (
    <span className="srp-ring" aria-hidden>
      <svg viewBox="0 0 36 36" width="64" height="64" style={{ transform: "rotate(-90deg)" }}>
        <circle cx="18" cy="18" r="15.9155" stroke="#E5E7EB" />
        {arc(right, 0, "#16A34A")}
        {arc(wrong, right, "#DC2626")}
      </svg>
      <b>{of ? `${pctOf(right, of)}%` : "–"}</b>
    </span>
  )
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`
const started = (l: StudentLine) => l.mcqDone + l.codeDone > 0
/** The student's marked answers that are wrong */
const wrongOf = (l: StudentLine) => l.marks.filter(m => m?.kind === "mcq" && m.answer.correct === false).length

type SortBy = "name" | "done" | "correct" | "score" | "code"
const VALUE: Record<Exclude<SortBy, "name">, (l: StudentLine) => number> = {
  done: l => l.mcqDone, correct: l => l.mcqCorrect, score: l => l.scorePct ?? 0, code: l => l.codeDone,
}

function StudentReport({ view, word, now, onPrint }: {
  view: FileReportView
  word: PlaceWord
  /** The question on show in the Live MCQ window: what each student answered to it */
  now?: { label: string; line: QuestionLine }
  onPrint: (layout: PrintLayout) => void
}) {
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<{ by: SortBy; up: boolean } | null>(null)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [menu, setMenu] = useState(false)
  useEffect(() => {
    if (!menu) return
    // Before the window's own Escape, which would close all of it
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setMenu(false) } }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [menu])

  const { mcqs, marked, codes } = view
  const needle = search.trim().toLowerCase()
  const rows = useMemo(() => {
    const byName = (a: StudentLine, b: StudentLine) => a.student.name.localeCompare(b.student.name)
    const by = !sort ? (a: StudentLine, b: StudentLine) => Number(started(b)) - Number(started(a))
      : sort.by === "name" ? (a: StudentLine, b: StudentLine) => (sort.up ? 1 : -1) * byName(a, b)
      : (a: StudentLine, b: StudentLine) => (sort.up ? 1 : -1) * (VALUE[sort.by as Exclude<SortBy, "name">](a) - VALUE[sort.by as Exclude<SortBy, "name">](b))
    return [...view.students, ...view.trials]
      .filter(({ student: s }) => !needle || [s.name, s.regNo, s.email].some(t => t.toLowerCase().includes(needle)))
      .sort((a, b) => by(a, b) || byName(a, b))
  }, [view, sort, needle])
  // Unless sorted: those who have begun, and under a line of their own the others
  const firstIdle = sort ? -1 : rows.findIndex(l => !started(l))
  const nowAt = now ? view.questions.indexOf(now.line) : -1
  const manyBatches = new Set(view.students.map(l => l.batch)).size > 1
  const topics = view.topics.filter(t => t.topic)
  const wide = 2 + (now ? 1 : 0) + (mcqs ? 1 : 0) + (marked ? 2 : 0) + (codes ? 1 : 0)

  const toggle = (id: string) => setOpen(o => { const next = new Set(o); if (!next.delete(id)) next.add(id); return next })
  /** First the way one looks for it: names from A, figures from the highest; then the other way; then as it was */
  const sortBy = (by: SortBy) => setSort(s => (s?.by !== by ? { by, up: by === "name" } : s.up === (by === "name") ? { by, up: !s.up } : null))
  const head = (by: SortBy, label: string, cls?: string) => (
    <th className={cls} scope="col" aria-sort={sort?.by === by ? (sort.up ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => sortBy(by)} title={`Sort by ${label.toLowerCase()}`}>{label}{sort?.by === by && (sort.up ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}</button>
    </th>
  )

  return (
    <section className="srp" aria-label="Report">
      <style>{CSS}</style>
      <div className="srp-head">
        {marked > 0 ? <Ring right={view.correct} wrong={view.answers - view.correct} of={view.answers} /> : <Ring right={view.attended} wrong={0} of={view.students.length} />}
        <div className="srp-sum" title={`Finished: every one of the ${plural(mcqs + codes, "question")} of this file`}>
          <b>{!marked ? `${view.attended} of ${plural(view.students.length, "student")} attempted` : view.answers ? `${view.correct} of ${plural(view.answers, "answer")} correct` : "No answers yet"}</b>
          <p>{marked > 0 && `${view.attended} of ${plural(view.students.length, "student")} attempted · `}{view.finished} finished</p>
        </div>
        <label className="srp-find"><Search size={16} style={{ flexShrink: 0 }} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Find a student" aria-label="Find a student" /></label>
        <div className="srp-print">
          <button type="button" className="srp-btn" onClick={() => setMenu(o => !o)} disabled={!view.students.length} aria-expanded={menu} title="Preview, print or download this report">
            <Printer size={16} /><span><span className="wide">Preview &amp; </span>Print</span><ChevronDown size={15} />
          </button>
          {menu && <>
            <div className="srp-veil" onClick={() => setMenu(false)} />
            <div role="menu" className="srp-menu">
              {PRINT_LAYOUTS.filter(p => !p.mcq || mcqs).map(p => (
                <button key={p.key} type="button" role="menuitem" onClick={() => { setMenu(false); onPrint(p.key) }}><b>{p.label}</b><span>{p.hint}</span></button>
              ))}
            </div>
          </>}
        </div>
      </div>
      {topics.length > 0 && view.answers > 0 && (
        <ul className="srp-topics" aria-label="Correct answers by topic">
          {topics.map(t => (
            <li key={t.topic} className="srp-topic" title={t.answers ? `${t.topic}: ${t.correct} of ${plural(t.answers, "answer")} correct` : `${t.topic}: no answers yet`}>
              <span>{t.topic}</span><Bar right={t.correct} wrong={t.answers - t.correct} of={t.answers} /><b>{t.correctPct == null ? "–" : `${t.correctPct}%`}</b>
            </li>
          ))}
        </ul>
      )}

      <div className="srp-list">
        <table className="srp-t">
          <thead>
            <tr>
              {head("name", "Student", "srp-who")}
              {now && <th scope="col" className="srp-now">{now.label}</th>}
              {mcqs > 0 && head("done", "Attempted")}
              {marked > 0 && head("correct", "Correct")}
              {marked > 0 && head("score", "Score", "srp-score")}
              {codes > 0 && head("code", "Coding", mcqs ? "srp-code" : undefined)}
              <th aria-label="Every question" />
            </tr>
          </thead>
          <tbody>
            {rows.map((l, i) => {
              const { id, name, regNo, isTrial } = l.student
              const isOpen = open.has(id), wrong = wrongOf(l)
              const at = [regNo, manyBatches && l.batch].filter(Boolean).join(" · ")
              const mark = l.marks[nowAt]
              return (
                <Fragment key={id}>
                  {i === firstIdle && <tr className="srp-group"><td colSpan={wide}>Not started yet · {rows.length - i}</td></tr>}
                  <tr className={`srp-row${isOpen ? " open" : ""}${started(l) ? "" : " idle"}`} onClick={() => toggle(id)}>
                    <td className="srp-who"><div>{name}{isTrial && <TrialBadge />}</div>{at && <small>{at}</small>}</td>
                    {now && <td className="srp-now">{mark?.kind === "mcq" ? <div><RightWrong right={mark.answer.correct} /><span title={mark.answer.text}>{briefly(now.line.side!, mark.answer)}</span></div> : "Not yet"}</td>}
                    {mcqs > 0 && <td><b>{l.mcqDone}</b> / {mcqs}</td>}
                    {marked > 0 && <td><b>{l.mcqCorrect}</b> / {marked}</td>}
                    {marked > 0 && (
                      <td className="srp-score" title={`${l.mcqCorrect} correct · ${wrong} wrong · ${marked - l.mcqCorrect - wrong} not attempted`}>
                        <div><b>{l.scorePct}%</b><Bar right={l.mcqCorrect} wrong={wrong} of={marked} />{l.scorePct === 100 && <Trophy size={17} aria-label="Everything correct" />}</div>
                      </td>
                    )}
                    {codes > 0 && <td className={mcqs ? "srp-code" : undefined}><b>{l.codeDone}</b> / {codes}</td>}
                    <td className="srp-end">
                      <button type="button" className="srp-more" aria-expanded={isOpen} aria-label={`${isOpen ? "Show less" : "Show more"}: ${name}`} onClick={e => { e.stopPropagation(); toggle(id) }}>
                        <span>{isOpen ? "Show less" : "Show more"}</span><ChevronDown size={17} />
                      </button>
                    </td>
                  </tr>
                  {isOpen && <tr><td colSpan={wide} className="srp-all"><EveryQuestion line={l} questions={view.questions} word={word} wrong={wrong} /></td></tr>}
                </Fragment>
              )
            })}
          </tbody>
        </table>
        {!rows.length && <p className="srp-empty">{needle ? "Nobody matches your search" : "No students in this batch"}</p>}
      </div>
    </section>
  )
}
export default memo(StudentReport)

/** What one student answered to every question of the file, right or wrong. */
function EveryQuestion({ line, questions, word, wrong }: { line: StudentLine; questions: QuestionLine[]; word: PlaceWord; wrong: number }) {
  const left = line.marks.filter(m => !m).length
  const read = line.mcqDone - line.mcqCorrect - wrong
  return (
    <div>
      <p className="srp-tally">
        {line.mcqCorrect > 0 && <span><RightWrong right size={18} />{line.mcqCorrect} correct</span>}
        {wrong > 0 && <span><RightWrong right={false} size={18} />{wrong} wrong</span>}
        {read > 0 && <span><RightWrong right={null} size={18} />{read} answered, not marked</span>}
        {line.codeDone > 0 && <span><RightWrong right={null} size={18} />{line.codeDone} coding attempted</span>}
        {left > 0 && <span><NotYet size={18} />{left} not attempted</span>}
      </p>
      <ol>
        {questions.map((l, i) => {
          const m = line.marks[i]
          return (
            <li key={l.q.id} className="srp-q">
              {!m ? <NotYet size={24} /> : <RightWrong right={m.kind === "mcq" ? m.answer.correct : null} size={24} />}
              <div>
                <p className="ask" title={l.text}>{l.text}</p>
                <small>{[placeOf(word, l.q.position), l.q.topic, !l.side && "Coding"].filter(Boolean).join(" · ")}</small>
              </div>
              <Said mark={m} line={l} />
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function Said({ mark, line: { side } }: { mark: Mark | null; line: QuestionLine }) {
  if (!mark) return <p className="none">Not attempted</p>
  if (mark.kind === "code") return <div><p style={{ fontWeight: 600 }}><Code2 size={15} style={{ display: "inline", verticalAlign: "-2px" }} /> Attempted</p><small>{[plural(mark.run.runs, "run"), mark.run.language].filter(Boolean).join(" · ")}</small></div>
  const { answer } = mark
  const partly = answer.correct === false && (side!.pairs || side!.items) && `${briefly(side!, answer)} right`
  const more = [partly, answer.tries > 1 && `${answer.tries} tries`].filter(Boolean).join(" · ")
  return <div><p className="said">{inFull(side!, answer)}</p>{more && <small>{more}</small>}</div>
}
