"use client"

// Live MCQ: what the MCQ badge of a slide / page / moment opens for the trainer.
// Laid out like the live poll (livePoll.tsx), but the students answer in their
// own LMS pop-up, so on the right are their names with what they reached: the report
// of this slide / page / moment, not of the whole file (SlideReport.tsx). Dragging its
// edge makes it wider or narrower.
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
//   • Preview & Print has the same report for paper, or the one of the whole file
//     (PrintReport.tsx).
import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Check, ChevronLeft, ChevronRight, GripVertical, Pencil, Quote, X } from "lucide-react"
import type { SlideExerciseTarget } from "../slide-exercise/slideExercises"
import { LPW_CSS, useLayerRoot } from "../livePoll"
import { isChoice, isText, MCQ_TYPES, rightAnswer } from "../quiz/mcqTypes"
import { buildView, pctOf, wordOf, type QuestionLine } from "./reportModel"
import type { PrintLayout } from "./reportPrint"
import PrintReport, { PrintMenu } from "./PrintReport"
import SlideReport from "./SlideReport"
import { useFileReport } from "./useFileReport"

// Widths in pixels: the narrowest list of students, the narrowest question
const LIST_LEAST = 300
const QUESTION_LEAST = 360
const GAP = 22
/** The part of the window the trainer gave the list last; for the next question's window too */
let lastPart: number | null = null
/** The ways to print the report of one slide */
const ONE_PLACE: PrintLayout[] = ["sheet", "students", "questions"]

const CSS = `
  .lmq-side { width: clamp(340px, 34%, 480px); flex-shrink: 0; transition: width .24s cubic-bezier(.2,.8,.2,1); display: flex; flex-direction: column; min-height: 0; background: #fff; border: 1px solid #E5E7EB; border-radius: 18px; overflow: hidden; }
  .lmq-hint { font-size: 14px; color: #4B5563; }
  .lmq-note { margin: -8px 0 16px; font-size: 15px; color: #4B5563; }
  .lmq-right { display: flex; align-items: flex-start; gap: 10px; margin: 0 0 20px; padding: 12px 16px; border-radius: 12px; background: #DCFCE7; color: #14532D; font-size: clamp(16px, 1.5vw, 20px); line-height: 1.45; }
  .lmq-right svg { flex-shrink: 0; margin-top: 4px; }
  .lmq-right span { min-width: 0; white-space: pre-line; overflow-wrap: anywhere; }
  .lmq-goal { font-weight: 700; color: #166534; }
  .lmq-essay { margin: 0 0 12px; padding: 14px 18px; border: 1px solid #E5E7EB; border-radius: 12px; }
  .lmq-essay p { margin: 0; font-size: clamp(15px, 1.35vw, 19px); line-height: 1.55; white-space: pre-line; overflow-wrap: anywhere; }
  .lmq-essay b { display: block; margin-top: 8px; font-size: 13.5px; font-weight: 600; color: #4B5563; }
  .lmq-drag { user-select: none; } .lmq-drag .lmq-side { transition: none; }
  .lmq-grip { flex-shrink: 0; width: ${GAP}px; margin: 0 -${GAP}px; z-index: 1; display: flex; align-items: center; justify-content: center; cursor: col-resize; touch-action: none; outline: none; }
  .lmq-grip span { display: flex; align-items: center; justify-content: center; width: 16px; height: 56px; border: 1px solid #D1D5DB; border-radius: 99px; background: #fff; color: #6B7280; transition: border-color .15s, background .15s, color .15s, height .15s; }
  .lmq-grip:hover span, .lmq-grip:focus-visible span, .lmq-drag .lmq-grip span { height: 72px; border-color: #EA580C; background: #EA580C; color: #fff; }
  .lmq-card { container-type: inline-size; }
  @container (max-width: 620px) {
    .lmq-card .lpw-q { padding: 20px 20px 6px; } .lmq-card .lpw-q-title { margin-bottom: 18px; font-size: clamp(18px, 4.4cqw, 26px); } .lmq-card .lpw-opt-text { font-size: 16px; }
    .lmq-card .lpw-foot { flex-wrap: wrap; justify-content: flex-end; padding: 12px 14px; } .lmq-card .lpw-foot .lmq-hint { flex-basis: 100%; }
    .lmq-card .lpw-foot .lpw-gap { display: none; }
  }
  @container (max-width: 370px) { .lmq-card .lpw-foot { gap: 8px; } .lmq-card .lpw-foot .lpw-btn:not(.lpw-x) { padding: 0 10px; } }
  @media (max-width: 760px) { .lmq-card, .lmq-side { flex: none; width: auto; } }
  .lmq :is(.lpw-live, .lpw-where) { white-space: nowrap; } .lmq .lpw-x { flex-shrink: 0; }
  @media (max-width: 900px) { .lmq .prm-more { display: none; } }
  @media (max-width: 560px) { .lmq-word, .lmq .prm-text { display: none; } .lmq .prm { position: static; } .lmq .prm-menu { top: 56px; left: 12px; right: 12px; width: auto; } }
  @media (max-width: 380px) { .lmq .lpw-top { gap: 8px; } .lmq .lpw-top .lpw-btn:not(.lpw-x) { padding: 0 10px; } }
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

  // This slide's own questions; the others of the file are not counted here
  const view = useMemo(() => (data ? buildView({ ...data, questions: data.questions.filter(q => q.kind === "mcq" && q.position === Math.round(place)) }, { word, batchId }) : null), [data, place, word, batchId])
  const lines = view?.questions || []
  const i = Math.min(at, Math.max(0, lines.length - 1))
  const line = lines[i]

  const box = useRef<HTMLDivElement>(null)
  const root = useLayerRoot()
  useEffect(() => { if (root) box.current?.focus() }, [root])

  // ── Printing: this slide's report, or the one of the whole file
  const [printer, setPrinter] = useState(false) // gets the saved print design
  const [whole, setWhole] = useState(false)
  const [printing, setPrinting] = useState<PrintLayout | null>(null)
  const all = useMemo(() => (data && whole ? buildView(data, { word, batchId }) : null), [data, whole, word, batchId])

  // ── The list of students is as wide as the trainer drags it
  const [part, setPart] = useState(lastPart)
  const [dragging, setDragging] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  useEffect(() => {
    if (!body.current) return
    const watch = new ResizeObserver(([e]) => setRoom(e.contentRect.width))
    watch.observe(body.current)
    return () => watch.disconnect()
  }, [root])
  const beside = room > 800 // on a narrower screen it stands below the question
  const fit = (to: number) => Math.min(Math.max(to, LIST_LEAST), room - GAP - QUESTION_LEAST)
  const width = beside && part !== null ? fit(part * room) : undefined
  /** null: as it was at first */
  const widen = (to: number | null) => setPart(lastPart = to === null ? null : fit(to) / room)
  // `scale`: the LMS shows its pages smaller (zoom), the pointer counts the screen's own pixels
  const hold = useRef<{ x: number; from: number; scale: number } | null>(null)
  const letGo = () => { hold.current = null; setDragging(false) }

  useEffect(() => {
    if (printing) return // the Print Preview has its own keys
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      onClose()
    }
    document.addEventListener("keydown", onKey, true)
    return () => document.removeEventListener("keydown", onKey, true)
  }, [printing, onClose])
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
          <PrintMenu view={all || view!} className="lpw-btn" only={whole ? undefined : ONE_PLACE} onNear={() => setPrinter(true)} onPrint={setPrinting}
            what={data!.questions.length > lines.length ? { names: [label, "Whole file"], at: Number(whole), onPick: n => setWhole(!!n) } : undefined} />
        )}
        <button type="button" className="lpw-btn" onClick={onEdit} aria-label="Edit" title="Change these questions"><Pencil size={16} /> <span className="lmq-word">Edit</span></button>
        <button type="button" className="lpw-btn lpw-x" onClick={onClose} aria-label="Close" title="Close"><X size={18} /></button>
      </div>

      <div ref={body} className={`lpw-body${dragging ? " lmq-drag" : ""}`}>
        {!line ? (
          <div className="lpw-card" style={{ alignItems: "center", justifyContent: "center", gap: 12 }}>
            <p className="lmq-hint" role="status">{error || (data ? "This MCQ was removed" : "Loading the answers…")}</p>
            {error && <button type="button" className="lpw-btn" onClick={load}>Try again</button>}
          </div>
        ) : (
          <>
            <div className="lpw-card lmq-card">
              <div className="lpw-q">
                <p className="lpw-q-label">{[lines.length > 1 && `Question ${i + 1} of ${lines.length}`, MCQ_TYPES[line.side!.type].label, line.q.topic && `Topic: ${line.q.topic}`, lines.length > 1 && `${line.done.length} answered`].filter(Boolean).join(" · ")}</p>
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
            </div>
            {beside && (
              <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Width of the list" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((part ?? 0.34) * 100)}
                className="lmq-grip" title="Drag to make the list wider or narrower. Double-click: as it was"
                onPointerDown={e => {
                  if (e.button) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  hold.current = { x: e.clientX, from: side.current!.offsetWidth, scale: e.currentTarget.getBoundingClientRect().height / e.currentTarget.offsetHeight }
                  setDragging(true)
                }}
                onPointerMove={e => { const h = hold.current; if (h && h.x !== e.clientX) widen(h.from + (h.x - e.clientX) / h.scale) }}
                onPointerUp={letGo} onPointerCancel={letGo} onDoubleClick={() => widen(null)}
                onKeyDown={e => {
                  const by = { ArrowLeft: 40, ArrowRight: -40 }[e.key]
                  if (by) { e.preventDefault(); widen(side.current!.offsetWidth + by) }
                }}>
                <span><GripVertical size={14} /></span>
              </div>
            )}
            <div ref={side} className="lmq-side" style={width ? { width } : undefined}><SlideReport view={view!} /></div>
          </>
        )}
      </div>
    </div>,
    root,
  )}
    {printer && data && view && <PrintReport layout={printing} data={data} view={all || view} word={word} batchId={batchId} place={whole ? undefined : label} onClose={() => setPrinting(null)} />}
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
