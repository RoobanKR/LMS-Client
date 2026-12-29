"use client"

// Live MCQ: what the MCQ badge of a slide / page / moment opens for the trainer.
// Laid out like the live poll (livePoll.tsx), but the students answer in their
// own LMS pop-up, so on the right are their names, each with a tick or a cross.
//   • A slide's questions are on the students' screens while they are on the slide
//     (quiz/useFileQuiz.ts); opening this window in a strict-mode class brings back
//     one that was put aside. Those of a page or a video's moment come after it, or
//     in a strict-mode class as soon as this window opens (useClassQuiz).
//     (useStrictClass `quiz` tells the students that it is open.)
//   • Each answer is saved as it is given, and shows here at once (useFileReport.ts).
//   • Trial participants are listed too, marked, and not counted (as on the Live
//     Dashboard).
//   • The left side goes by the question's type (Answers): the options with how many
//     chose each; what was written; of a matching or ordering question, how many had
//     each row right. What is right stays hidden until "Show answer".
//   • Report makes the list of names wider: the same students with all the questions
//     of the file, attempted, correct and their score (StudentReport.tsx). So does
//     dragging the edge of the list; where there is no room for both, the report
//     takes the place of the question until "Hide report".
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Check, ChevronLeft, ChevronRight, ClipboardList, GripVertical, Pencil, Quote, Users, X } from "lucide-react"
import { TrialBadge } from "@/components/TrialBadge"
import type { SlideExerciseTarget } from "../slide-exercise/slideExercises"
import { LPW_CSS, useLayerRoot } from "../livePoll"
import { isChoice, isText, MCQ_TYPES, rightAnswer } from "../quiz/mcqTypes"
import { briefly, buildView, pctOf, wordOf, type QuestionLine } from "./reportModel"
import type { PrintLayout } from "./reportPrint"
import PrintReport from "./PrintReport"
import StudentReport, { RightWrong } from "./StudentReport"
import { useFileReport } from "./useFileReport"

// Widths in pixels: the list of names, the narrowest report, the narrowest question
const LIST = { least: 260, part: 0.29, most: 400 }
const REPORT_LEAST = 480
const QUESTION_LEAST = 360
const GAP = 22
const between = (n: number, least: number, most: number) => Math.min(Math.max(n, least), Math.max(least, most))
/** How much of the window the report took last; for the next question's window too */
let lastPart = 0.6

const CSS = `
  .lmq-side { width: clamp(260px, 29%, 400px); flex-shrink: 0; transition: width .24s cubic-bezier(.2,.8,.2,1); display: flex; flex-direction: column; min-height: 0; background: #fff; border: 1px solid #E5E7EB; border-radius: 18px; overflow: hidden; }
  .lmq-head { padding: 16px 18px 12px; border-bottom: 1px solid #F3F4F6; }
  .lmq-head b { font-size: 16px; }
  .lmq-head p { margin: 3px 0 0; font-size: 13px; color: #4B5563; }
  .lmq-list { flex: 1; min-height: 0; overflow-y: auto; margin: 0; padding: 6px 10px 10px; list-style: none; }
  .lmq-list li { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 9px; font-size: 14px; }
  .lmq-list li + li { border-top: 1px solid #F3F4F6; }
  .lmq-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lmq-list li.wait .lmq-name { color: #6B7280; }
  .lmq-pick { max-width: 50%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 700; color: #4B5563; }
  .lmq-wait { font-size: 12px; color: #6B7280; }
  .lmq-hint { font-size: 14px; color: #4B5563; }
  .lmq-note { margin: -8px 0 16px; font-size: 15px; color: #4B5563; }
  .lmq-right { display: flex; align-items: flex-start; gap: 10px; margin: 0 0 20px; padding: 12px 16px; border-radius: 12px; background: #DCFCE7; color: #14532D; font-size: clamp(16px, 1.5vw, 20px); line-height: 1.45; }
  .lmq-right svg { flex-shrink: 0; margin-top: 4px; }
  .lmq-right span { min-width: 0; white-space: pre-line; overflow-wrap: anywhere; }
  .lmq-goal { font-weight: 700; color: #166534; }
  .lmq-essay { margin: 0 0 12px; padding: 14px 18px; border: 1px solid #E5E7EB; border-radius: 12px; }
  .lmq-essay p { margin: 0; font-size: clamp(15px, 1.35vw, 19px); line-height: 1.55; white-space: pre-line; overflow-wrap: anywhere; }
  .lmq-essay b { display: block; margin-top: 8px; font-size: 13.5px; font-weight: 600; color: #4B5563; }
  .lmq-side.alone { flex: 1; width: auto; }
  .lmq-drag { user-select: none; } .lmq-drag .lmq-side { transition: none; }
  .lmq-grip { flex-shrink: 0; width: ${GAP}px; margin: 0 -${GAP}px; z-index: 1; display: flex; align-items: center; justify-content: center; cursor: col-resize; touch-action: none; outline: none; }
  .lmq-grip span { display: flex; align-items: center; justify-content: center; width: 16px; height: 56px; border: 1px solid #D1D5DB; border-radius: 99px; background: #fff; color: #6B7280; transition: border-color .15s, background .15s, color .15s, height .15s; }
  .lmq-grip:hover span, .lmq-grip:focus-visible span, .lmq-drag .lmq-grip span { height: 72px; border-color: #EA580C; background: #EA580C; color: #fff; }
  .lmq-card { container-type: inline-size; }
  @container (max-width: 620px) {
    .lmq-card .lpw-q { padding: 20px 20px 6px; } .lmq-card .lpw-q-title { margin-bottom: 18px; font-size: clamp(18px, 4.4cqw, 26px); } .lmq-card .lpw-opt-text { font-size: 16px; }
    .lmq-card .lpw-foot { flex-wrap: wrap; padding: 12px 14px; } .lmq-card .lpw-foot .lmq-hint { flex-basis: 100%; }
    .lmq-card .lpw-foot .lpw-gap { display: none; } .lmq-card .lpw-foot .lmq-hint + .lpw-gap + * { margin-left: auto; }
  }
  @media (max-width: 760px) { .lmq-side { width: auto; min-height: 260px; } }
  .lmq :is(.lpw-live, .lpw-where) { white-space: nowrap; }
  @media (max-width: 560px) { .lmq-word { display: none; } }
  @media (prefers-reduced-motion: reduce) { .lmq-side { transition: none; } }
`

/** What the class answered, and with `revealed` what is right. */
function Answers({ line, revealed }: { line: QuestionLine; revealed: boolean }) {
  const side = line.side!
  const byRow = !!(side.pairs || side.items)
  const written = !byRow && !isChoice(side.type)
  // An ordering question's rows stand in the right order: mixed until it is shown
  const rows = side.items && !revealed ? [...line.rows].sort((a, b) => a.text.localeCompare(b.text)) : line.rows
  const note = byRow ? "How many had each one right"
    : side.type === "multiple_select" ? "Students can choose more than one"
    : written && !rows.length ? "Your students' answers show here as they come in" : ""
  return (
    <>
      {revealed && written && (
        <div className="lmq-right"><Check size={20} strokeWidth={3} /><span><b>{isText(side.type) ? "Expected answer" : "Right answer"}:</b> {rightAnswer(side)}</span></div>
      )}
      {note && <p className="lmq-note">{note}</p>}
      {rows.map((r, n) => {
        if (side.type === "essay") return <div key={r.who[0].id} className="lmq-essay"><p>{r.text}</p><b>{r.who[0].name}</b></div>
        const pct = pctOf(r.who.length, line.done.length) || 0
        const right = revealed && !!r.right
        return (
          <div key={written ? r.text : n} className={`lpw-opt${right ? " right" : ""}`}>
            <div className="lpw-opt-row">
              <span className="lpw-opt-letter">{right && !byRow ? <Check size={17} /> : written ? <Quote size={14} /> : side.items && !revealed ? "?" : r.mark}</span>
              <span className="lpw-opt-text">{r.text}{revealed && r.goal && <span className="lmq-goal"> → {r.goal}</span>}</span>
              {r.image && <img src={r.image} alt="" />}
              <span className="lpw-opt-pct">{pct}%</span>
              <span className="lpw-opt-n">{r.who.length}</span>
            </div>
            <div className="lpw-bar"><span style={{ width: `${pct}%` }} /></div>
          </div>
        )
      })}
    </>
  )
}

export default function LiveMcq({ target, place, label, inClass, onPlace = false, onEdit, onClose }: {
  target: SlideExerciseTarget
  place: number
  /** "Slide 12", "Page 4", "At 3:20" */
  label: string
  /** Strict mode is on: the class has the questions on screen now */
  inClass: boolean
  /** The students get the questions on the slide itself, not after it */
  onPlace?: boolean
  onEdit: () => void
  onClose: () => void
}) {
  const word = wordOf(target.fileType)
  const { data, error, load } = useFileReport(target)
  const [at, setAt] = useState(0)
  const [batchId, setBatchId] = useState("")
  const [revealed, setRevealed] = useState(false)

  const view = useMemo(() => (data ? buildView(data, { word, batchId }) : null), [data, word, batchId])
  const lines = useMemo(() => (view?.questions || []).filter(l => l.side && l.q.position === Math.round(place)), [view, place])
  const i = Math.min(at, Math.max(0, lines.length - 1))
  const line = lines[i]
  const total = view?.students.length || 0
  // Answered first, the newest on top; then who is still to answer
  const { answered, waiting } = useMemo(() => {
    if (!view || !line) return { answered: [], waiting: [] }
    const n = view.questions.indexOf(line)
    const all = [...view.students, ...view.trials]
    return {
      answered: all.flatMap(({ marks }) => { const m = marks[n]; return m?.kind === "mcq" ? [m] : [] })
        .sort((a, b) => (b.answer.at || "").localeCompare(a.answer.at || "")),
      waiting: all.filter(l => !l.marks[n]).map(l => l.student).sort((a, b) => a.name.localeCompare(b.name)),
    }
  }, [view, line])
  const now = useMemo(() => line && { label: lines.length > 1 ? `Question ${i + 1}` : "This question", line }, [line, lines.length, i])

  const box = useRef<HTMLDivElement>(null)
  const root = useLayerRoot()
  useEffect(() => { if (root) box.current?.focus() }, [root])

  // ── The report: the list of names made wider
  const [report, setReport] = useState(false)
  const [part, setPart] = useState(lastPart)
  const [printing, setPrinting] = useState<PrintLayout | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  useEffect(() => {
    if (!body.current) return
    const watch = new ResizeObserver(([e]) => setRoom(e.contentRect.width))
    watch.observe(body.current)
    return () => watch.disconnect()
  }, [root])
  const most = room - GAP - QUESTION_LEAST
  const beside = most >= REPORT_LEAST // room for the question and the report
  const [drag, setDrag] = useState<number | null>(null) // the width under the pointer
  const wide = drag === null ? report : drag >= REPORT_LEAST
  const alone = report && !beside && room > 0
  const width = drag ?? (report ? between(part * room, REPORT_LEAST, most) : between(LIST.part * room, LIST.least, LIST.most))
  /** Leaves it at this width; too narrow for a report, it is the list again */
  const settle = (to: number) => {
    setReport(to >= REPORT_LEAST)
    if (to >= REPORT_LEAST) setPart(lastPart = Math.min(to, most) / room)
  }
  // `scale`: the LMS shows its pages smaller (zoom), the pointer counts the screen's own pixels
  const hold = useRef<{ x: number; from: number; to: number | null; scale: number } | null>(null)
  const letGo = (click: boolean) => {
    const h = hold.current
    hold.current = null
    setDrag(null)
    if (h && h.to !== null) settle(h.to)
    else if (h && click) setReport(r => !r)
  }

  const close = useCallback(() => (report ? setReport(false) : onClose()), [report, onClose])
  useEffect(() => {
    if (printing) return // the Print Preview has its own keys
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      close()
    }
    document.addEventListener("keydown", onKey, true)
    return () => document.removeEventListener("keydown", onKey, true)
  }, [printing, close])
  const show = (n: number) => { setAt(n); setRevealed(false) }
  if (!root) return null

  return <>{createPortal(
    // Portalled, but React still passes its events up to the viewer: stop them
    <div ref={box} tabIndex={-1} className="lpw lmq" role="dialog" aria-label="Live MCQ" style={{ outline: "none" }}
      onKeyDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()} onContextMenu={e => e.stopPropagation()}>
      <style>{LPW_CSS + CSS}</style>
      <div className="lpw-top">
        <span className="lpw-live"><i /> Live MCQ</span>
        <span className="lpw-where">{label}</span>
        {error && data && <span className="lpw-where" style={{ color: "#B91C1C" }}>· No connection, trying again</span>}
        <span className="lpw-gap" />
        {data && data.batches.length > 1 && (
          <select aria-label="Batch" className="lpw-btn" style={{ maxWidth: 220 }} value={batchId} onChange={e => setBatchId(e.target.value)}>
            <option value="">All batches</option>
            {data.batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        {line && (
          <button type="button" className={`lpw-btn${wide ? " on" : ""}`} onClick={() => setReport(r => !r)} aria-expanded={wide} aria-label={wide ? "Hide report" : "Report"} title={wide ? "Back to the list of names" : "Every student's answers in this file"}>
            <ClipboardList size={17} /> <span className="lmq-word">{wide ? "Hide report" : "Report"}</span>
          </button>
        )}
        <button type="button" className="lpw-btn" onClick={onEdit} aria-label="Edit" title="Change these questions"><Pencil size={16} /> <span className="lmq-word">Edit</span></button>
        <button type="button" className="lpw-btn lpw-x" onClick={onClose} aria-label="Close" title="Close"><X size={18} /></button>
      </div>

      <div ref={body} className={`lpw-body${drag === null ? "" : " lmq-drag"}`}>
        {!line ? (
          <div className="lpw-card" style={{ alignItems: "center", justifyContent: "center", gap: 12 }}>
            <p className="lmq-hint" role="status">{error || (data ? "This MCQ was removed" : "Loading the answers…")}</p>
            {error && <button type="button" className="lpw-btn" onClick={load}>Try again</button>}
          </div>
        ) : (
          <>
            {!alone && <div className="lpw-card lmq-card">
              <div className="lpw-q">
                <p className="lpw-q-label">{[lines.length > 1 && `Question ${i + 1} of ${lines.length}`, MCQ_TYPES[line.side!.type].label, line.q.topic && `Topic: ${line.q.topic}`].filter(Boolean).join(" · ")}</p>
                <p className="lpw-q-title">{line.text}</p>
                <Answers line={line} revealed={revealed} />
              </div>
              <div className="lpw-foot">
                <span className="lmq-hint">{inClass ? "Your students have this on their screens now" : onPlace ? `Students on this ${word.toLowerCase()} have this on their screens` : `Students get this ${word === "Video" ? "at this moment of the video" : `when they go on from the ${word.toLowerCase()}`}`}</span>
                <span className="lpw-gap" />
                {line.marked && <button type="button" className={`lpw-btn${revealed ? " on" : ""}`} onClick={() => setRevealed(r => !r)}>{revealed ? "Hide answer" : "Show answer"}</button>}
                {lines.length > 1 && <>
                  <button type="button" className="lpw-btn lpw-x" disabled={!i} style={{ opacity: i ? 1 : 0.4 }} onClick={() => show(i - 1)} aria-label="Previous question" title="Previous question"><ChevronLeft size={18} /></button>
                  <button type="button" className="lpw-btn main" disabled={i === lines.length - 1} style={{ opacity: i === lines.length - 1 ? 0.4 : 1 }} onClick={() => show(i + 1)}>Next question <ChevronRight size={16} /></button>
                </>}
              </div>
            </div>}
            {beside && (
              <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Width of the report" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((width / room) * 100)}
                className="lmq-grip" title={wide ? "Drag to change the width, click to hide the report" : "Drag or click to open the report"}
                onPointerDown={e => {
                  if (e.button) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  hold.current = { x: e.clientX, from: width, to: null, scale: e.currentTarget.getBoundingClientRect().height / e.currentTarget.offsetHeight }
                }}
                onPointerMove={e => {
                  const h = hold.current
                  if (!h || (h.to === null && Math.abs(h.x - e.clientX) < 4)) return
                  setDrag(h.to = between(h.from + (h.x - e.clientX) / h.scale, LIST.least, most))
                }}
                onPointerUp={() => letGo(true)} onPointerCancel={() => letGo(false)}
                onKeyDown={e => {
                  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setReport(r => !r) }
                  else if (e.key === "ArrowLeft") { e.preventDefault(); if (report) settle(width + 40); else setReport(true) }
                  else if (e.key === "ArrowRight" && report) { e.preventDefault(); settle(width - 40) }
                }}>
                <span><GripVertical size={14} /></span>
              </div>
            )}
            <div className={`lmq-side${alone ? " alone" : ""}`} style={beside ? { width } : undefined}>
              {wide ? <StudentReport view={view!} word={word} now={now} onPrint={setPrinting} /> : <>
              <div className="lmq-head" aria-live="polite">
                <b><Users size={16} style={{ display: "inline", verticalAlign: "-2px" }} /> {line.done.length} / {total} answered</b>
                <p>{line.marked ? `${line.correct} correct · ${line.done.length - line.correct} wrong` : "For you to read: no expected answer is set"}</p>
              </div>
              <ul className="lmq-list">
                {answered.map(m => (
                  <li key={m.student.id}>
                    <span className="lmq-name" title={m.student.regNo || undefined}>{m.student.name}</span>
                    {m.student.isTrial && <TrialBadge />}
                    <span className="lmq-pick" title={m.answer.text}>{briefly(line.side!, m.answer)}</span>
                    <RightWrong right={m.answer.correct} />
                  </li>
                ))}
                {waiting.map(s => (
                  <li key={s.id} className="wait">
                    <span className="lmq-name" title={s.regNo || undefined}>{s.name}</span>
                    {s.isTrial && <TrialBadge />}
                    <span className="lmq-wait">Not yet</span>
                  </li>
                ))}
                {!answered.length && !waiting.length && <li className="wait">No students in this batch</li>}
              </ul>
              </>}
            </div>
          </>
        )}
      </div>
    </div>,
    root,
  )}
    {report && data && view && <PrintReport layout={printing} data={data} view={view} word={word} batchId={batchId} onClose={() => setPrinting(null)} />}
  </>
}

/**
 * Student: the trainer opened the Live MCQ window of slide / page `place`
 * (StrictHold.quiz). Its questions are asked now, once, as they are on the
 * server: one may have been written during this class. A slide the student has
 * done already stays done.
 */
export function useClassQuiz({ place, busy, done, load, ask }: {
  place: number | null | undefined
  /** Another quiz or exercise is open: after it */
  busy: boolean
  done: React.RefObject<Set<number>>
  /** The slide's questions; the viewer's own when the server can't be reached */
  load: (place: number) => Promise<any[]>
  ask: (place: number, questions: any[]) => void
}) {
  const now = useRef({ load, ask })
  now.current = { load, ask }
  useEffect(() => {
    if (!place || busy) return
    let gone = false
    // A moment, for what this student has done before to arrive
    const t = setTimeout(async () => {
      if (done.current.has(place)) return
      const questions = await now.current.load(place)
      if (gone || !questions.length || done.current.has(place)) return
      done.current.add(place)
      now.current.ask(place, questions)
    }, 900)
    return () => { gone = true; clearTimeout(t) }
  }, [place, busy, done])
}

/**
 * Student: each answer goes to the server as it is given, so the trainer's
 * window counts it and a quiz left half-way is not lost. One that could not be
 * saved goes again with the end of the quiz, which marks the place as attended.
 */
export function useQuizAnswers<A>(send: (body: { attendedPageNumber: number; answers?: A[]; partial?: true }) => Promise<boolean>) {
  const waiting = useRef<Promise<A | null>[]>([])
  return {
    onAnswer: (place: number, answer: A) => {
      waiting.current.push(send({ attendedPageNumber: place, answers: [answer], partial: true }).then(ok => (ok ? null : answer)))
    },
    onDone: async (place: number) => {
      const all = await Promise.all(waiting.current.splice(0))
      const again = all.filter((a): a is Awaited<A> & A => a !== null)
      await send({ attendedPageNumber: place, ...(again.length ? { answers: again } : {}) })
    },
  }
}
