"use client"

// Live MCQ: what the MCQ badge of a slide / page / moment opens for the trainer.
// Laid out like the live poll (livePoll.tsx), but the students answer in their
// own LMS pop-up, so on the right are their names, each with a tick or a cross.
//   • A slide's questions are on the students' screens while they are on the slide
//     (quiz/useFileQuiz.ts); opening this window in a strict-mode class brings back
//     one that was put aside. Those of a page or a video's moment come after it, or
//     in a strict-mode class as soon as this window opens (useClassQuiz).
//     (useStrictClass `quiz` tells the students that it is open.)
//   • Each answer is saved as it is given; the server says "a new answer"
//     (utils/fileAnswers.js) and the window reads the figures again.
//   • Trial participants are listed too, marked, and not counted (as on the Live
//     Dashboard).
//   • The left side goes by the question's type (Answers): the options with how many
//     chose each; what was written; of a matching or ordering question, how many had
//     each row right. What is right stays hidden until "Show answer".
//   • The Report (FileReport.tsx) and Edit MCQ open from here.
import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { Check, ChevronLeft, ChevronRight, ClipboardList, Pencil, Quote, Users, X } from "lucide-react"
import { syncSocketAuth } from "@/apiServices/socketClient"
import { TrialBadge } from "@/components/TrialBadge"
import type { SlideExerciseTarget } from "../slide-exercise/slideExercises"
import { LPW_CSS, useLayerRoot } from "../livePoll"
import { isChoice, isText, MCQ_TYPES, rightAnswer } from "../quiz/mcqTypes"
import { briefly, buildView, pctOf, wordOf, type QuestionLine } from "./reportModel"
import { useFileReport } from "./useFileReport"

const AGAIN_MS = 1500 // answers come in bunches: read them together
const BEAT_MS = 15 * 1000 // for one that got lost

const CSS = `
  .lmq-side { width: clamp(260px, 28vw, 400px); flex-shrink: 0; display: flex; flex-direction: column; min-height: 0; background: #fff; border: 1px solid #E5E7EB; border-radius: 18px; overflow: hidden; }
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
  @media (max-width: 760px) { .lmq-side { width: auto; min-height: 260px; } }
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

export default function LiveMcq({ target, place, label, inClass, onPlace = false, onEdit, onReport, onClose }: {
  target: SlideExerciseTarget
  place: number
  /** "Slide 12", "Page 4", "At 3:20" */
  label: string
  /** Strict mode is on: the class has the questions on screen now */
  inClass: boolean
  /** The students get the questions on the slide itself, not after it */
  onPlace?: boolean
  onEdit: () => void
  onReport: () => void
  onClose: () => void
}) {
  const word = wordOf(target.fileType)
  const { data, error, load } = useFileReport(target, true)
  const [at, setAt] = useState(0)
  const [batchId, setBatchId] = useState("")
  const [revealed, setRevealed] = useState(false)

  // New answers, live
  useEffect(() => {
    const socket = syncSocketAuth()
    let timer: ReturnType<typeof setTimeout> | undefined
    const again = () => { timer ??= setTimeout(() => { timer = undefined; load() }, AGAIN_MS) }
    const onAnswer = (d: { fileId: string }) => { if (String(d?.fileId) === String(target.fileId)) again() }
    const join = () => socket?.emit("file:answers", String(target.fileId))
    socket?.on("file:answered", onAnswer)
    socket?.on("connect", join)
    if (socket?.connected) join()
    const beat = setInterval(load, BEAT_MS)
    return () => {
      clearTimeout(timer)
      clearInterval(beat)
      socket?.off("file:answered", onAnswer)
      socket?.off("connect", join)
      socket?.emit("file:answers:leave", String(target.fileId))
    }
  }, [target.fileId, load])

  const view = useMemo(() => (data ? buildView(data, { word, batchId, kind: "mcq" }) : null), [data, word, batchId])
  const lines = useMemo(() => (view?.questions || []).filter(l => l.q.position === Math.round(place)), [view, place])
  const i = Math.min(at, Math.max(0, lines.length - 1))
  const line = lines[i]
  const total = view?.students.length || 0
  // Answered first, the newest on top; then who is still to answer
  const { answered, waiting } = useMemo(() => {
    if (!data || !line) return { answered: [], waiting: [] }
    const trial = data.students.filter(s => s.isTrial && (!batchId || s.batchIds.includes(batchId)))
      .map(student => ({ student, answer: data.answers.find(a => a.studentId === student.id && a.questionId === line.q.id) }))
    return {
      answered: [...line.done.flatMap(m => (m.kind === "mcq" ? [m] : [])), ...trial.flatMap(({ student, answer }) => (answer ? [{ student, answer }] : []))]
        .sort((a, b) => (b.answer.at || "").localeCompare(a.answer.at || "")),
      waiting: [...line.missing, ...trial.filter(t => !t.answer).map(t => t.student)].sort((a, b) => a.name.localeCompare(b.name)),
    }
  }, [data, line, batchId])

  const box = useRef<HTMLDivElement>(null)
  const root = useLayerRoot()
  useEffect(() => { if (root) box.current?.focus() }, [root])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      onClose()
    }
    document.addEventListener("keydown", onKey, true)
    return () => document.removeEventListener("keydown", onKey, true)
  }, [onClose])
  const show = (n: number) => { setAt(n); setRevealed(false) }
  if (!root) return null

  return createPortal(
    // Portalled, but React still passes its events up to the viewer: stop them
    <div ref={box} tabIndex={-1} className="lpw" role="dialog" aria-label="Live MCQ" style={{ outline: "none" }}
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
        <button type="button" className="lpw-btn" onClick={onReport} title="Every student's answers in this file"><ClipboardList size={17} /> Report</button>
        <button type="button" className="lpw-btn" onClick={onEdit} title="Change these questions"><Pencil size={16} /> Edit</button>
        <button type="button" className="lpw-btn lpw-x" onClick={onClose} aria-label="Close" title="Close"><X size={18} /></button>
      </div>

      <div className="lpw-body">
        {!line ? (
          <div className="lpw-card" style={{ alignItems: "center", justifyContent: "center", gap: 12 }}>
            <p className="lmq-hint" role="status">{error || (data ? "This MCQ was removed" : "Loading the answers…")}</p>
            {error && <button type="button" className="lpw-btn" onClick={load}>Try again</button>}
          </div>
        ) : (
          <>
            <div className="lpw-card">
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
            </div>
            <div className="lmq-side">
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
            </div>
          </>
        )}
      </div>
    </div>,
    root,
  )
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
