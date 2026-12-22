"use client"

// The student's slide exercise: a small window over the slide (page, moment of
// the video) with the question on the left, and a code box, Run and the output
// on the right. There is nothing to submit and nothing is marked: pressing Run
// is what counts — the question is then "Attended", which is all the server
// keeps (never the code).
//   Core Programming → PracticeCode: a program, or a function called with the examples
//   Frontend         → PracticeWeb:  HTML / CSS / JavaScript and its page
//   Database         → PracticeDb:   SQL / MongoDB and its result
// `trainerPreview`: the trainer's "Preview as student" — the same window, and
// nothing is counted.
import React, { useEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"
import { Check, Code2, X } from "lucide-react"
import { type SlideExercise, type PlaceWord, placeName, plainTitle, recordSlideRun } from "./slideExercises"
import PracticeQuestion from "./PracticeQuestion"

const loading = () => <div className="sx-work"><p className="sx-empty">Loading…</p></div>
const PracticeCode = dynamic(() => import("./PracticeCode"), { ssr: false, loading })
const PracticeWeb = dynamic(() => import("./PracticeWeb"), { ssr: false, loading })
const PracticeDb = dynamic(() => import("./PracticeDb"), { ssr: false, loading })

const CSS = `
  .sx-back {
    position: fixed; inset: 0; z-index: 9500; display: flex; align-items: center; justify-content: center;
    padding: clamp(16px, 6vh, 56px) clamp(16px, 6vw, 96px); background: rgba(23,24,27,0.55);
  }
  .sx-modal {
    position: relative; display: flex; flex-direction: column; width: min(980px, 100%); height: min(620px, 100%);
    overflow: hidden; border-radius: 14px; background: #fff; color: #17181b; font-size: 13px; line-height: 1.55;
    text-align: left; box-shadow: 0 24px 64px rgba(0,0,0,0.32); outline: none;
  }
  .sx-modal :is(button, select, summary, a):focus-visible { outline: 2px solid #2563EB; outline-offset: 2px; }
  .sx-modal :is(button, select):not(:disabled) { cursor: pointer; }

  .sx-head { display: flex; align-items: center; gap: 10px; flex-shrink: 0; padding: 10px 12px 10px 16px; border-bottom: 1px solid #eae9e5; }
  .sx-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 700; }
  .sx-preview { flex-shrink: 0; padding: 2px 10px; border-radius: 999px; background: #FFF7ED; color: #9A3412; font-size: 11px; font-weight: 600; white-space: nowrap; }
  .sx-pills { display: flex; gap: 6px; max-width: 50%; padding: 4px; overflow-x: auto; }
  .sx-pill {
    display: inline-flex; align-items: center; justify-content: center; gap: 4px; flex-shrink: 0; min-width: 30px; height: 28px; padding: 0 9px;
    border: 1px solid #e2e0db; border-radius: 8px; background: #fff; color: #45484f; font-size: 12px; font-weight: 700;
  }
  .sx-pill:hover { background: #f7f6f4; }
  .sx-pill-done { border-color: #BBF7D0; background: #F0FDF4; color: #166534; }
  .sx-pill[aria-current="true"] { border-color: #1D4ED8; box-shadow: inset 0 0 0 1px #1D4ED8; color: #1D4ED8; }
  .sx-close { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 32px; height: 32px; border-radius: 8px; background: #f5f5f4; color: #17181b; }
  .sx-close:hover { background: #eae9e5; }

  .sx-body { display: flex; flex: 1; min-height: 0; }
  .sx-q { width: 36%; min-width: 250px; flex-shrink: 0; padding: 16px 18px 20px; overflow: auto; overscroll-behavior: contain; border-right: 1px solid #eae9e5; overflow-wrap: anywhere; }
  .sx-q > * + * { margin-top: 12px; }
  .sx-q-title { font-size: 15px; font-weight: 700; line-height: 1.4; }
  .sx-done { display: inline-flex; align-items: center; gap: 4px; margin-left: 8px; padding: 1px 8px; border-radius: 999px; background: #F0FDF4; color: #166534; font-size: 11px; font-weight: 600; vertical-align: 2px; }
  .sx-missed { color: #B42318; font-weight: 600; }
  .sx-plain { white-space: pre-wrap; }
  .sx-rich :is(p, ul, ol, pre, table) + :is(p, ul, ol, pre, table) { margin-top: 8px; }
  .sx-q ul, .sx-rich ul { padding-left: 18px; list-style: disc; }
  .sx-rich ol { padding-left: 20px; list-style: decimal; }
  .sx-rich a, .sx-link { color: #1D4ED8; text-decoration: underline; }
  .sx-rich :is(th, td) { padding: 4px 8px; border: 1px solid #eae9e5; }
  .sx-q img { height: auto; border: 1px solid #eae9e5; border-radius: 8px; cursor: zoom-in; }
  .sx-pre, .sx-rich pre, .sx-example pre {
    padding: 8px 10px; overflow-x: auto; border-radius: 8px; background: #f5f5f4; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px; white-space: pre-wrap;
  }
  .sx-section h4 { margin-bottom: 4px; color: #45484f; font-size: 12px; font-weight: 700; }
  .sx-example > div + div { margin-top: 6px; }
  .sx-example span { color: #6b6f76; font-size: 11px; }
  .sx-hints summary { color: #1D4ED8; font-weight: 600; cursor: pointer; }
  .sx-hints p { margin-top: 6px; white-space: pre-wrap; }
  .sx-link { display: inline-flex; align-items: center; gap: 5px; font-weight: 600; }

  .sx-work { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; }
  .sx-bar { display: flex; align-items: center; gap: 12px; flex-shrink: 0; padding: 8px 12px; border-bottom: 1px solid #eae9e5; }
  .sx-bar-left { display: flex; align-items: center; flex: 1; min-width: 0; }
  .sx-bar-label { font-size: 12px; font-weight: 600; color: #45484f; }
  .sx-lang { height: 32px; padding: 0 8px; border: 1px solid #e2e0db; border-radius: 8px; background: #fff; font-size: 12px; font-weight: 600; }
  .sx-run {
    display: inline-flex; align-items: center; justify-content: center; gap: 7px; flex-shrink: 0; min-width: 92px; height: 34px; padding: 0 18px;
    border: 1px solid #1D4ED8; border-radius: 8px; background: #1D4ED8; color: #fff; font-size: 13px; font-weight: 700;
  }
  .sx-run:hover:not(:disabled) { background: #1E40AF; }
  .sx-run:disabled { opacity: 0.6; }
  .sx-stop { border-color: #B42318; background: #fff; color: #B42318; }
  .sx-stop:hover:not(:disabled) { background: #FEF3F2; }
  .sx-tabs, .sx-out-head { display: flex; align-items: center; gap: 4px; }
  .sx-tab { padding: 5px 10px; border-radius: 7px; color: #6b6f76; font-size: 12px; font-weight: 600; }
  .sx-tab:hover { color: #17181b; }
  .sx-tab[aria-selected="true"] { background: #EFF6FF; color: #1D4ED8; }
  .sx-edit { flex: 11 1 0; min-height: 0; }
  .sx-out { display: flex; flex: 9 1 0; flex-direction: column; min-height: 0; border-top: 1px solid #eae9e5; }
  .sx-out-head { flex-shrink: 0; min-height: 34px; padding: 2px 12px; border-bottom: 1px solid #eae9e5; color: #45484f; font-size: 12px; font-weight: 700; }
  .sx-out-head [role="status"] { margin-left: 4px; color: #6b6f76; font-weight: 500; }
  .sx-out-head .sx-tab:first-child { margin-left: -6px; }
  .sx-out-body { display: flex; flex: 1; flex-direction: column; min-height: 0; }
  .sx-scroll { display: block; overflow: auto; overscroll-behavior: contain; }
  .sx-empty { padding: 12px 14px; color: #6b6f76; }
  .sx-page { flex: 1; width: 100%; min-height: 0; border: 0; background: #fff; }
  .sx-console { flex-shrink: 0; max-height: 45%; overflow: auto; border-top: 1px solid #eae9e5; background: #F3F6FA; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
  .sx-log { padding: 3px 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .sx-log + .sx-log { border-top: 1px solid #E4EAF1; }
  .sx-log-error { color: #B42318; }
  .sx-log-warn { color: #8A5A00; }

  .sx-zoom { position: absolute; inset: 0; z-index: 5; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(23,24,27,0.85); cursor: zoom-out; }
  .sx-zoom img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 8px; background: #fff; }

  @media (max-width: 760px) {
    .sx-back { padding: 12px; }
    .sx-modal { height: 100%; }
    .sx-head { flex-wrap: wrap; }
    .sx-pills { order: 1; flex-basis: 100%; max-width: none; }
    .sx-body { flex-direction: column; }
    .sx-q { width: auto; min-width: 0; max-height: 36%; border-right: 0; border-bottom: 1px solid #eae9e5; }
  }
`

export default function SlideExercisePopup({ exercise, word, apiBaseUrl, trainerPreview = false, onClose, onAttempt }: {
  exercise: SlideExercise
  word: PlaceWord
  apiBaseUrl: string
  trainerPreview?: boolean
  onClose: () => void
  /** The student attended one more question (the viewer reloads its exercises). */
  onAttempt?: () => void
}) {
  const { questions } = exercise
  const [index, setIndex] = useState(0)
  const [attended, setAttended] = useState(() => new Set(Object.keys(exercise.myAttempts || {})))
  /** The question whose Run the server could not store. */
  const [missed, setMissed] = useState<string | null>(null)
  const [zoom, setZoom] = useState<string | null>(null)
  const modal = useRef<HTMLDivElement>(null)

  const place = placeName(word, exercise.position)
  const title = exercise.title || "Exercise"
  const heading = title.includes(place) ? title : `${title} · ${place}`
  const question = questions[index]
  const id = String(question?._id)
  const Pane = exercise.module === "Frontend" ? PracticeWeb : exercise.module === "Database" ? PracticeDb : PracticeCode

  // Run was pressed: that is what attending is.
  const onRun = async (language: string) => {
    if (!trainerPreview && !(await recordSlideRun(apiBaseUrl, exercise._id, id, language))) return setMissed(id)
    setAttended(a => new Set(a).add(id))
    if (!trainerPreview && !attended.has(id)) onAttempt?.()
  }

  // The keyboard works in this window, not on the slides behind it, and goes
  // back to where it was on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    modal.current?.focus()
    return () => before?.focus?.()
  }, [])
  // Esc closes the picture, then the window — not while typing, where Esc
  // belongs to the editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (zoom) setZoom(null)
      else if (!(e.target as HTMLElement)?.closest?.(".sx-edit, input, textarea, select")) onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [zoom, onClose])

  return (
    <div className="sx-back">
      <style>{CSS}</style>
      <div ref={modal} className="sx-modal" role="dialog" aria-modal="true" aria-label={heading} tabIndex={-1}>
        <div className="sx-head">
          <Code2 size={17} color="#1D4ED8" style={{ flexShrink: 0 }} />
          <h2 className="sx-title" title={heading}>{heading}</h2>
          {trainerPreview && <span className="sx-preview">Preview — nothing is saved</span>}
          {questions.length > 1 && (
            <nav className="sx-pills" aria-label="Questions">
              {questions.map((q, i) => {
                const done = attended.has(String(q._id))
                return (
                  <button key={String(q._id)} type="button" className={`sx-pill${done ? " sx-pill-done" : ""}`} aria-current={i === index}
                    title={plainTitle(q) || `Question ${i + 1}`} aria-label={`Question ${i + 1}${done ? ", attended" : ""}`} onClick={() => setIndex(i)}>
                    {i + 1}{done && <Check size={12} strokeWidth={3} />}
                  </button>
                )
              })}
            </nav>
          )}
          <button data-modal-close type="button" className="sx-close" onClick={onClose} aria-label="Close"><X size={17} /></button>
        </div>
        <div className="sx-body">
          <PracticeQuestion key={`q${id}`} question={question} number={index + 1} attended={attended.has(id)} missed={missed === id} onZoom={setZoom} />
          <Pane key={id} exercise={exercise} question={question} onRun={onRun} />
        </div>
        {zoom && <div className="sx-zoom" onClick={() => setZoom(null)}><img src={zoom} alt="The picture, enlarged" /></div>}
      </div>
    </div>
  )
}
