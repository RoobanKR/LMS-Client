"use client"

// The trainer's tools on the student PPT / PDF / Word viewer (teacher mode) and on
// the trainer's video:
//   • "Teacher Mode" in the bar — the only visible difference from what a
//     student sees; its tooltip says how to add questions.
//   • A right-click menu on a slide / page / the video: Create Poll (all its kinds:
//     poll/PollPicker.tsx; shown in class with a QR code, never to students), Create
//     MCQ (the students' quiz) and Create Exercise. Pointing at one tells what it is
//     for. Once there is one it says Edit / Manage, with how many. Each has its own
//     tick in Course Setup, Poll one for each of its kinds.
//   • Corner badges when the slide has any: Live poll opens the poll window, the
//     blinking MCQ and Exercise ones open the same editor as the menu.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import { HelpCircle, Code2, BarChart3, type LucideIcon } from "lucide-react"
import { POLL_ART_CSS, PollArt } from "./poll/PollArt"
import { ALL_POLLS, POLL_KINDS, type PollKind } from "./poll/pollKinds"

export const TEACHER_TOOLS_CSS = `${POLL_ART_CSS}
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
    position: fixed; z-index: 10000; width: 236px; padding: 6px; background: #fff; border-radius: 13px;
    border: 1px solid #E3E6EB; box-shadow: 0 14px 36px rgba(17,24,39,.2); animation: tst-fade .12s ease-out;
    font-family: inherit; color: #111827;
  }
  .tst-menu-head { padding: 5px 9px 7px; font-size: 12px; font-weight: 700; color: #4B5563; }
  .tst-menu-item {
    width: 100%; display: flex; align-items: center; gap: 11px; padding: 7px 9px 7px 7px; border: none; border-radius: 9px;
    background: transparent; color: #111827; font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; text-align: left; outline: none;
  }
  .tst-menu-item > i { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex-shrink: 0; border-radius: 9px; background: color-mix(in srgb, var(--c) 11%, #fff); color: var(--c); }
  .tst-menu-item:hover, .tst-menu-item:focus-visible { background: #F3F4F6; }
  .tst-menu-item > span { flex: 1; }
  .tst-menu-item > em { min-width: 21px; padding: 1px 6px; border-radius: 99px; background: var(--c); color: #fff; font-style: normal; font-size: 11px; font-weight: 700; text-align: center; }
  .tst-menu-empty { padding: 6px 9px 9px; font-size: 12.5px; color: #4B5563; }
  .tst-tip {
    position: absolute; width: 264px; padding: 7px 7px 14px; background: #fff; border-radius: 13px; border: 1px solid #E3E6EB;
    box-shadow: 0 14px 36px rgba(17,24,39,.2); pointer-events: none; animation: tst-tip .16s ease-out;
  }
  .tst-tip-art { height: 116px; padding: 8px 12px; border-radius: 9px; background: #F4F5F7; background: color-mix(in srgb, var(--c) 9%, #fff); color: var(--c); }
  .tst-tip b { display: block; margin: 11px 8px 3px; font-size: 14.5px; font-weight: 700; }
  .tst-tip p { margin: 0 8px; font-size: 12.5px; line-height: 1.5; color: #374151; }
  .tst-tip p + p { margin-top: 7px; padding-top: 7px; border-top: 1px solid #ECEEF2; font-weight: 600; color: #111827; }
  @keyframes tst-tip { from { opacity: 0; transform: translateY(5px) } }
  @media (hover: none) { .tst-tip { display: none } }
  @media (prefers-reduced-motion: reduce) { .tst-tip, .tst-menu { animation: none } }
`

export function TeacherModeBadge({ word, pollEnabled, mcqEnabled, exerciseEnabled }: { word: "slide" | "page"; pollEnabled: boolean; mcqEnabled: boolean; exerciseEnabled: boolean }) {
  const what = [pollEnabled && "Poll", mcqEnabled && "MCQ", exerciseEnabled && "Exercise"].filter(Boolean).join(", ")
  return (
    <span className="tst-teacher" title={what ? `Right-click a ${word} to create: ${what}` : "Trainer view"}>
      Teacher Mode
    </span>
  )
}

export interface SlideMenuState { x: number; y: number; position: number }

type Tool = "poll" | "mcq" | "exercise"
const TOOLS: Record<Tool, { name: string; icon: LucideIcon; colour: string; use: string; get: string }> = {
  poll: {
    name: "Poll", icon: BarChart3, colour: "#EA580C",
    use: "Ask the whole class. Students scan a QR code and answer on their phones, without signing in.",
    get: "Multiple choice, true / false, word cloud, ranking, Q&A and more",
  },
  mcq: {
    name: "MCQ", icon: HelpCircle, colour: "#7C3AED",
    use: "A question right here in the file. Each student answers it in the LMS.",
    get: "You see every name, the score and a report",
  },
  exercise: {
    name: "Exercise", icon: Code2, colour: "#2563EB",
    use: "A small coding task right here in the file. Students write the code and run it.",
    get: "You see who has tried it",
  },
}

/** Some of the kinds of poll, by name */
const someOf = (kinds: PollKind[]) => {
  const names = kinds.map(k => POLL_KINDS[k].label)
  return names.length > 5 ? `${names.slice(0, 4).join(", ")} and ${names.length - 4} more` : names.join(", ")
}

export function SlideMenu({ menu, head, pollCount, mcqCount, exerciseCount, hasExercise, pollKinds, mcqEnabled, exerciseEnabled, onPoll, onMcq, onExercise, onClose }: {
  menu: SlideMenuState
  /** "Slide 3", "At 3:20" */
  head: string
  pollCount: number
  mcqCount: number
  exerciseCount: number
  hasExercise: boolean
  /** The kinds that can be created here; none: no polls */
  pollKinds: PollKind[]
  mcqEnabled: boolean
  exerciseEnabled: boolean
  onPoll: (position: number) => void
  onMcq: (position: number) => void
  onExercise: (position: number) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: menu.x, y: menu.y, left: false, up: false })
  const [tip, setTip] = useState<Tool | null>(null) // the one pointed at
  // Keep the menu on screen near the right / bottom edge, and its explanation beside it
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { offsetWidth: width, offsetHeight: height } = el
    const x = Math.max(8, Math.min(menu.x, window.innerWidth - width - 8))
    setPos({ x, y: Math.max(8, Math.min(menu.y, window.innerHeight - height - 8)), left: x + width + 280 > window.innerWidth, up: menu.y > window.innerHeight / 2 })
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

  const item = (tool: Tool, text: string, count: number, open: (position: number) => void) => {
    const { icon: Icon, colour } = TOOLS[tool]
    return (
      <button type="button" role="menuitem" className="tst-menu-item" style={{ "--c": colour } as React.CSSProperties} aria-describedby={tip === tool ? "tst-tip" : undefined}
        onMouseEnter={() => setTip(tool)} onFocus={() => setTip(tool)} onClick={() => { onClose(); open(menu.position) }}>
        <i><Icon size={17} strokeWidth={2.3} /></i>
        <span>{text}</span>
        {count > 0 && <em>{count}</em>}
      </button>
    )
  }
  const about = tip && TOOLS[tip]
  // The page is shown a little smaller (globals.css): the mouse's pixels are not the page's
  const px = (n: number) => `calc(${n}px * var(--ui-scale-inv, 1))`
  return (
    <div ref={ref} className="tst-menu" style={{ left: px(pos.x), top: px(pos.y) }} onContextMenu={e => { e.preventDefault(); e.stopPropagation() }} onMouseLeave={() => setTip(null)} role="menu" aria-label={head}>
      <div className="tst-menu-head">{head}</div>
      {pollKinds.length > 0 && item("poll", pollCount > 0 ? "Edit Poll" : "Create Poll", pollCount, onPoll)}
      {mcqEnabled && item("mcq", mcqCount > 0 ? "Edit MCQ" : "Create MCQ", mcqCount, onMcq)}
      {exerciseEnabled && item("exercise", hasExercise ? "Manage Exercise" : "Create Exercise", hasExercise ? exerciseCount : 0, onExercise)}
      {!pollKinds.length && !mcqEnabled && !exerciseEnabled && (
        <div className="tst-menu-empty">Poll, MCQ and Exercise are off for this file type in Course Setup.</div>
      )}
      {tip && about && (
        <div key={tip} id="tst-tip" role="tooltip" className="tst-tip pa-play" style={{ "--c": about.colour, [pos.left ? "right" : "left"]: "calc(100% + 8px)", [pos.up ? "bottom" : "top"]: -1 } as React.CSSProperties}>
          <div className="tst-tip-art"><PollArt kind={tip} /></div>
          <b>{about.name}</b>
          <p>{about.use}</p>
          <p>{tip === "poll" && pollKinds.length < ALL_POLLS.length ? someOf(pollKinds) : about.get}</p>
        </div>
      )}
    </div>
  )
}

/** Badges in the stage's top-right corner: the slide has a poll / MCQs / an exercise. */
export function CornerBadges({ top, pollCount = 0, mcqCount, exerciseCount, onMcq, onExercise, onPoll, exerciseTitle = "Manage this slide's exercise", word = "Slide" }: {
  top: number
  word?: "Slide" | "Page" | "Video"
  pollCount?: number
  mcqCount: number
  exerciseCount: number | null
  /** Opens the Live MCQ window (file-report/LiveMcq.tsx) */
  onMcq: () => void
  onExercise: () => void
  /** Opens the live poll window (livePoll.tsx) */
  onPoll?: () => void
  exerciseTitle?: string
}) {
  if (!pollCount && !mcqCount && exerciseCount == null) return null
  return (
    <div className="tst-corner" style={{ top }}>
      {pollCount > 0 && onPoll && (
        <button type="button" className="tst-badge tst-badge-poll" onClick={onPoll} title="Show the poll with its QR code">
          <BarChart3 size={14} color="#EA580C" /> Live poll{pollCount > 1 ? ` · ${pollCount}` : ""}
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
