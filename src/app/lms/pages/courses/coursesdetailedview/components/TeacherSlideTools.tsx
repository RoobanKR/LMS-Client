"use client"

// The trainer's tools on the student PPT / PDF viewer (teacher mode):
//   • "Teacher Mode" in the bar — the only visible difference from what a
//     student sees; its tooltip says how to add questions.
//   • A right-click menu on a slide / page: Create Poll and (PPT, PDF) Create
//     Word Cloud (shown in class with a QR code, never to students), Create MCQ
//     (the students' quiz) and Create Exercise. Once there is one it says Edit /
//     Manage, with how many. Poll, Word Cloud and MCQ come with Course Setup's
//     MCQ, Exercise with its own switch.
//   • Corner badges when the slide has any: Live poll and Word cloud open the poll
//     window, the blinking MCQ and Exercise ones open the same editor as the menu.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import { HelpCircle, Plus, Pencil, Code2, BarChart3, Cloud } from "lucide-react"

export const TEACHER_TOOLS_CSS = `
  @keyframes tst-blink {
    0%, 100% { box-shadow: 0 0 0 0 rgba(249,115,22,0.55); transform: scale(1); }
    50% { box-shadow: 0 0 0 7px rgba(249,115,22,0); transform: scale(1.06); }
  }
  @keyframes tst-blink-blue {
    0%, 100% { box-shadow: 0 0 0 0 rgba(37,99,235,0.55); transform: scale(1); }
    50% { box-shadow: 0 0 0 7px rgba(37,99,235,0); transform: scale(1.06); }
  }
  @keyframes tst-fade { from { opacity: 0; transform: scale(0.96) } to { opacity: 1; transform: scale(1) } }
  .tst-teacher {
    display: inline-flex; align-items: center; height: 24px; padding: 0 10px; border-radius: 999px;
    background: #FFF7ED; border: 1px solid #FED7AA; color: #C2410C; font-size: 11px; font-weight: 700;
    white-space: nowrap; cursor: help; user-select: none;
  }
  .tst-corner { position: absolute; right: 16px; z-index: 30; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; pointer-events: none; }
  .tst-badge {
    pointer-events: auto; display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px;
    border-radius: 999px; border: none; cursor: pointer; color: #fff; font: inherit; font-size: 12px; font-weight: 700;
    white-space: nowrap;
  }
  .tst-badge-mcq { background: linear-gradient(135deg,#F97316,#EA580C); animation: tst-blink 1.4s ease-in-out infinite; }
  .tst-badge-ex { background: linear-gradient(135deg,#2563EB,#1D4ED8); animation: tst-blink-blue 1.4s ease-in-out infinite; }
  .tst-badge-poll { background: #fff; color: #111827; border: 1.5px solid #E5E7EB; box-shadow: 0 4px 12px rgba(17,24,39,.12); }
  .tst-badge:hover { animation-play-state: paused; filter: brightness(1.05); }
  .tst-menu {
    position: fixed; z-index: 10000; min-width: 230px; padding: 4px; background: #fff; border-radius: 10px;
    border: 1px solid #eae9e5; box-shadow: 0 12px 32px rgba(0,0,0,0.18); animation: tst-fade .12s ease-out;
    font-family: inherit;
  }
  .tst-menu-head { padding: 8px 10px 6px; font-size: 11px; font-weight: 700; color: #8a8e95; text-transform: uppercase; letter-spacing: .4px; }
  .tst-menu-item {
    width: 100%; display: flex; align-items: center; gap: 10px; padding: 9px 10px; border: none; border-radius: 7px;
    background: transparent; color: #17181b; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; text-align: left;
  }
  .tst-menu-item:hover { background: #f7f6f4; }
  .tst-menu-item > span { flex: 1; }
  .tst-menu-item > em { font-style: normal; font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px; }
  .tst-menu-empty { padding: 8px 10px 10px; font-size: 12px; color: #8a8e95; }
`

export function TeacherModeBadge({ word, mcqEnabled, exerciseEnabled, clouds = false }: { word: "slide" | "page"; mcqEnabled: boolean; exerciseEnabled: boolean; clouds?: boolean }) {
  const what = [mcqEnabled && "Poll", mcqEnabled && clouds && "Word Cloud", mcqEnabled && "MCQ", exerciseEnabled && "Exercise"].filter(Boolean).join(", ")
  return (
    <span className="tst-teacher" title={what ? `Right-click a ${word} to create: ${what}` : "Trainer view"}>
      Teacher Mode
    </span>
  )
}

export interface SlideMenuState { x: number; y: number; position: number }

export function SlideMenu({ menu, word, pollCount, cloudCount = 0, mcqCount, exerciseCount, hasExercise, mcqEnabled, exerciseEnabled, onPoll, onCloud, onMcq, onExercise, onClose }: {
  menu: SlideMenuState
  word: "Slide" | "Page"
  pollCount: number
  cloudCount?: number
  mcqCount: number
  exerciseCount: number
  hasExercise: boolean
  mcqEnabled: boolean
  exerciseEnabled: boolean
  onPoll: (position: number) => void
  /** PPT and PDF: "Create Word Cloud" */
  onCloud?: (position: number) => void
  onMcq: (position: number) => void
  onExercise: (position: number) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: menu.x, top: menu.y })
  // Keep the menu on screen near the right / bottom edge
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    setPos({
      left: Math.max(8, Math.min(menu.x, window.innerWidth - width - 8)),
      top: Math.max(8, Math.min(menu.y, window.innerHeight - height - 8)),
    })
  }, [menu.x, menu.y])
  useEffect(() => {
    const out = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose() }
    const away = () => onClose()
    document.addEventListener("mousedown", out)
    document.addEventListener("keydown", esc)
    window.addEventListener("blur", away)
    window.addEventListener("resize", away)
    return () => {
      document.removeEventListener("mousedown", out)
      document.removeEventListener("keydown", esc)
      window.removeEventListener("blur", away)
      window.removeEventListener("resize", away)
    }
  }, [onClose])

  return (
    <div ref={ref} className="tst-menu" style={pos} onContextMenu={e => e.preventDefault()} role="menu">
      <div className="tst-menu-head">{word} {menu.position}</div>
      {mcqEnabled && (
        <button type="button" role="menuitem" className="tst-menu-item" onClick={() => { onClose(); onPoll(menu.position) }}>
          <BarChart3 size={15} color="#EA580C" />
          <span>{pollCount > 0 ? "Edit Poll" : "Create Poll"}</span>
          {pollCount > 0 && <em style={{ background: "#FFF7ED", color: "#C2410C" }}>{pollCount}</em>}
        </button>
      )}
      {mcqEnabled && onCloud && (
        <button type="button" role="menuitem" className="tst-menu-item" onClick={() => { onClose(); onCloud(menu.position) }}>
          <Cloud size={15} color="#EA580C" />
          <span>{cloudCount > 0 ? "Edit Word Cloud" : "Create Word Cloud"}</span>
          {cloudCount > 0 && <em style={{ background: "#FFF7ED", color: "#C2410C" }}>{cloudCount}</em>}
        </button>
      )}
      {mcqEnabled && (
        <button type="button" role="menuitem" className="tst-menu-item" onClick={() => { onClose(); onMcq(menu.position) }}>
          {mcqCount > 0 ? <Pencil size={15} color="#EA580C" /> : <Plus size={15} color="#EA580C" />}
          <span>{mcqCount > 0 ? "Edit MCQ" : "Create MCQ"}</span>
          {mcqCount > 0 && <em style={{ background: "#FFF7ED", color: "#C2410C" }}>{mcqCount}</em>}
        </button>
      )}
      {exerciseEnabled && (
        <button type="button" role="menuitem" className="tst-menu-item" onClick={() => { onClose(); onExercise(menu.position) }}>
          {hasExercise ? <Code2 size={15} color="#1D4ED8" /> : <Plus size={15} color="#1D4ED8" />}
          <span>{hasExercise ? "Manage Exercise" : "Create Exercise"}</span>
          {hasExercise && <em style={{ background: "#EFF6FF", color: "#1D4ED8" }}>{exerciseCount}</em>}
        </button>
      )}
      {!mcqEnabled && !exerciseEnabled && (
        <div className="tst-menu-empty">MCQ and Exercise are off for this file type in Course Setup.</div>
      )}
    </div>
  )
}

/** Badges in the stage's top-right corner: the slide has a poll / a word cloud / MCQs / an exercise. */
export function CornerBadges({ top, pollCount = 0, cloudCount = 0, mcqCount, exerciseCount, onMcq, onExercise, onPoll, onCloud, exerciseTitle = "Manage this slide's exercise", word = "Slide" }: {
  top: number
  word?: "Slide" | "Page" | "Video"
  pollCount?: number
  cloudCount?: number
  mcqCount: number
  exerciseCount: number | null
  /** Opens the Live MCQ window (file-report/LiveMcq.tsx) */
  onMcq: () => void
  onExercise: () => void
  /** Opens the live poll window (livePoll.tsx) */
  onPoll?: () => void
  /** The same window, on the slide's word cloud */
  onCloud?: () => void
  exerciseTitle?: string
}) {
  if (!pollCount && !cloudCount && !mcqCount && exerciseCount == null) return null
  return (
    <div className="tst-corner" style={{ top }}>
      {pollCount > 0 && onPoll && (
        <button type="button" className="tst-badge tst-badge-poll" onClick={onPoll} title="Show the poll with its QR code">
          <BarChart3 size={14} color="#EA580C" /> Live poll{pollCount > 1 ? ` · ${pollCount}` : ""}
        </button>
      )}
      {cloudCount > 0 && onCloud && (
        <button type="button" className="tst-badge tst-badge-poll" onClick={onCloud} title="Show the word cloud with its QR code">
          <Cloud size={14} color="#EA580C" /> Word cloud{cloudCount > 1 ? ` · ${cloudCount}` : ""}
        </button>
      )}
      {mcqCount > 0 && (
        <button type="button" className="tst-badge tst-badge-mcq" onClick={onMcq} title="See your students' answers live, and the report">
          <HelpCircle size={14} /> Live MCQ{mcqCount > 1 ? ` · ${mcqCount}` : ""}
        </button>
      )}
      {exerciseCount != null && (
        <button type="button" className="tst-badge tst-badge-ex" onClick={onExercise} title={exerciseTitle}>
          <Code2 size={14} /> Exercise · {exerciseCount}
        </button>
      )}
    </div>
  )
}
