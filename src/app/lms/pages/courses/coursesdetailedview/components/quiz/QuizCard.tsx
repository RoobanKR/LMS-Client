"use client"

// The quiz as a student sees it: a card beside the slide (under it on a phone),
// so the slide stays readable; over a PDF, a Word file or a video a pop-up
// (../MCQDisplayOverlay.tsx). One tap on an option is the answer: it lights up,
// a right one with confetti, a wrong one with the right answer and the trainer's
// explanation, and it is saved at once (useFileQuiz.ts).
import React, { useEffect, useLayoutEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowRight, Check, Lightbulb, X } from "lucide-react"
import { getSessionItem, isPreviewingAsStudent, SESSION_KEYS } from "@/lib/session"
import { letterOf, type QuizAnswer, type QuizQuestion } from "./quizModel"

// One colour per option. No green or red: those say right and wrong.
const COLOURS = [
  { main: "#1468ff", soft: "#eaf1ff", edge: "#b9d0ff" },
  { main: "#d9480f", soft: "#fff1e8", edge: "#ffcfb3" },
  { main: "#7c3aed", soft: "#f3ecff", edge: "#d8c4fd" },
  { main: "#c2255c", soft: "#ffeef4", edge: "#fbc2d5" },
  { main: "#0b7285", soft: "#e6f7fb", edge: "#a9dfea" },
  { main: "#8a5a00", soft: "#fff6dd", edge: "#f0d796" },
]
const PAPER = ["#1468ff", "#ffc907", "#ff6f61", "#43c6a5", "#7c3aed"]
const TOO_SOON_MS = 450 // a click meant for the slide, as the card comes up

export const QUIZ_CSS = `
  .fq { position: relative; display: flex; flex-direction: column; min-height: 0; border-radius: 24px; background: #f4f8ff; color: #0b203c;
    font-family: 'Poppins','Segoe UI',system-ui,sans-serif; box-shadow: 0 18px 44px rgba(11,32,60,.22), 0 0 0 1px rgba(11,32,60,.06); animation: fq-card .5s cubic-bezier(.2,1.25,.4,1) backwards; }
  .fq *, .fq *::before, .fq *::after { box-sizing: border-box; }
  .fq :focus-visible { outline: 3px solid #ffc907; outline-offset: 2px; }
  .fq-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  .fq-head { position: relative; flex-shrink: 0; display: flex; align-items: center; gap: 12px; padding: 14px 14px 14px 16px; border-radius: 24px 24px 0 0; background: #1468ff; color: #fff; overflow: hidden; }
  .fq-head::before, .fq-head::after { content: ''; position: absolute; border-radius: 999px; pointer-events: none; }
  .fq-head::before { width: 150px; height: 150px; right: -46px; top: -78px; background: rgba(255,255,255,.12); }
  .fq-head::after { width: 74px; height: 74px; right: 74px; bottom: -46px; border: 10px solid #ffc907; }
  .fq-buddy { position: relative; z-index: 1; flex-shrink: 0; width: 62px; height: 62px; }
  .fq-titles { position: relative; z-index: 1; flex: 1; min-width: 0; }
  .fq-titles b { display: block; font-size: 23px; font-weight: 800; line-height: 1.15; letter-spacing: -.02em; }
  .fq-titles span { display: block; margin-top: 2px; font-size: 13px; font-weight: 500; }
  .fq-later { position: relative; z-index: 1; align-self: flex-start; display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-width: 34px; height: 34px; padding: 0 12px; border: none; border-radius: 999px; background: rgba(6,34,92,.34); color: #fff;
    font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; transition: background .15s; }
  .fq-later:hover { background: rgba(6,34,92,.55); }
  .fq-later.icon { padding: 0; }
  .fq-steps { flex-shrink: 0; display: flex; flex-wrap: wrap; gap: 7px; margin: 0; padding: 12px 16px 0; list-style: none; }
  .fq-steps button, .fq-steps span { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border-radius: 99px; border: 2px solid #c9d8f5; background: #fff; color: #4b5b76; font: inherit; font-size: 12.5px; font-weight: 700; }
  .fq-steps button { cursor: pointer; }
  .fq-steps .now { border-color: #1468ff; color: #1468ff; box-shadow: 0 0 0 3px rgba(20,104,255,.18); }
  .fq-steps .right { border-color: #15803d; background: #15803d; color: #fff; }
  .fq-steps .wrong { border-color: #f59e0b; background: #fff4d6; color: #7a4a00; }

  .fq-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 16px 16px 14px; }
  .fq-q { margin: 0; font-size: 19px; font-weight: 700; line-height: 1.38; white-space: pre-line; overflow-wrap: anywhere; outline: none; }
  .fq-q.long { font-size: 16.5px; }
  .fq-pic { display: block; max-width: 100%; max-height: 220px; margin: 12px 0 0; border-radius: 12px; }
  .fq-options { display: flex; flex-direction: column; gap: 12px; margin-top: 16px; }
  .fq-opt { position: relative; display: flex; align-items: center; gap: 13px; width: 100%; min-height: 62px; padding: 11px 14px 11px 12px; border: 2px solid var(--edge); border-radius: 18px; background: #fff; color: #0b203c;
    font: inherit; font-size: 16px; font-weight: 600; line-height: 1.35; text-align: left; cursor: pointer; box-shadow: 0 5px 0 var(--edge); transition: transform .12s ease, box-shadow .12s ease, background .15s, border-color .15s, opacity .25s;
    animation: fq-in .45s cubic-bezier(.2,1.3,.4,1) backwards; animation-delay: calc(.12s + var(--n) * .07s); }
  .fq-opt:hover:enabled { transform: translateY(-3px); border-color: var(--main); background: var(--soft); box-shadow: 0 8px 0 var(--main); }
  .fq-opt:active:enabled { transform: translateY(4px); border-color: var(--main); background: var(--soft); box-shadow: 0 1px 0 var(--main); }
  .fq-letter { flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 13px; background: var(--main); color: #fff; font-size: 18px; font-weight: 800; transition: transform .2s cubic-bezier(.2,1.6,.4,1); }
  .fq-opt:hover:enabled .fq-letter { transform: rotate(-8deg) scale(1.1); }
  .fq-opt:enabled .fq-letter { animation: fq-hello .7s ease-in-out calc(3s + var(--n) * .16s) 2; }
  .fq-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .fq-text img { display: block; max-width: 100%; max-height: 130px; margin-top: 8px; border-radius: 10px; }
  .fq-tag { flex-shrink: 0; padding: 4px 9px; border-radius: 99px; font-size: 11.5px; font-weight: 700; line-height: 1.2; }
  .fq-opt:disabled { cursor: default; animation: none; box-shadow: none; border-color: #dfe6f2; background: #fbfcff; color: #55637a; }
  .fq-opt:disabled .fq-letter { background: #dde5f3; color: #55637a; }
  .fq-opt.right:disabled { border-color: #15803d; background: #e9f9ef; color: #0b4a26; }
  .fq-opt.right:disabled .fq-letter { background: #15803d; color: #fff; }
  .fq-opt.right .fq-tag { background: #15803d; color: #fff; }
  .fq-opt.wrong:disabled { border-color: #e5484d; background: #fff2f1; color: #7d1a1e; }
  .fq-opt.wrong:disabled .fq-letter { background: #d43a40; color: #fff; }
  .fq-opt.wrong .fq-tag { background: #ffd9d8; color: #7d1a1e; }
  .fq-opt.fresh.right { animation: fq-yes .55s cubic-bezier(.2,1.5,.4,1); }
  .fq-opt.fresh.wrong { animation: fq-no .4s ease-in-out; }

  .fq-foot { position: relative; flex-shrink: 0; padding: 12px 16px 16px; border-radius: 0 0 24px 24px; }
  .fq-foot.right, .fq-foot.wrong { padding-top: 14px; animation: fq-up .32s cubic-bezier(.2,1.1,.4,1) backwards; }
  .fq-foot.right { background: #dcf7e6; }
  .fq-foot.wrong { background: #ffefc9; }
  .fq-hint { margin: 0; text-align: center; font-size: 13px; font-weight: 500; color: #45536b; }
  .fq-say { margin: 0; font-size: 19px; font-weight: 800; line-height: 1.25; letter-spacing: -.01em; }
  .fq-foot.right .fq-say { color: #0b5a2c; }
  .fq-foot.wrong .fq-say { color: #6b4100; }
  .fq-answer { margin: 4px 0 0; font-size: 14.5px; font-weight: 500; line-height: 1.45; color: #3f2a00; overflow-wrap: anywhere; }
  .fq-why { display: flex; gap: 9px; max-height: 128px; overflow-y: auto; margin-top: 10px; padding: 10px 12px; border-radius: 14px; background: rgba(255,255,255,.72); font-size: 14px; line-height: 1.5; color: #22314a; }
  .fq-why svg { flex-shrink: 0; margin-top: 2px; color: #b45309; }
  .fq-why p { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
  .fq-saved { display: flex; align-items: center; gap: 5px; min-height: 20px; margin: 8px 0 0; font-size: 12.5px; font-weight: 500; color: #33455f; }
  .fq-saved.trying { color: #8a2c0d; font-weight: 600; }
  .fq-go { display: flex; gap: 10px; margin-top: 10px; }
  .fq-btn { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 50px; padding: 0 16px; border: none; border-radius: 16px; background: #1468ff; color: #fff; font: inherit; font-size: 16px; font-weight: 700; white-space: nowrap; cursor: pointer;
    box-shadow: 0 4px 0 #0d47b0; transition: transform .1s, box-shadow .1s, background .15s; }
  .fq-btn:hover { background: #2b78ff; }
  .fq-btn:active { transform: translateY(3px); box-shadow: 0 1px 0 #0d47b0; }
  .fq-btn.plain { background: #fff; color: #0b203c; box-shadow: 0 4px 0 #c9d8f5; }
  .fq-btn.plain:hover { background: #f4f8ff; }
  .fq-btn.icon { flex: 0 0 50px; padding: 0; }

  .fq-end { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; align-items: center; justify-content: safe center; padding: 22px 20px 8px; text-align: center; }
  .fq-stars { display: flex; align-items: flex-end; gap: 6px; }
  .fq-stars svg { width: 58px; height: 58px; animation: fq-star .6s cubic-bezier(.2,1.6,.4,1) backwards; animation-delay: calc(.15s + var(--n) * .18s); }
  .fq-stars svg:nth-child(2) { width: 78px; height: 78px; margin-bottom: 8px; }
  .fq-end h3 { margin: 16px 0 0; font-size: 25px; font-weight: 800; line-height: 1.2; letter-spacing: -.02em; }
  .fq-end p { margin: 6px 0 0; font-size: 15px; font-weight: 500; line-height: 1.5; color: #3b4a63; }
  .fq-score { margin-top: 16px; padding: 8px 18px; border-radius: 99px; background: #fff; box-shadow: 0 0 0 2px #c9d8f5; font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; }

  .fq-paper { position: absolute; z-index: 5; width: 0; height: 0; pointer-events: none; }
  .fq-paper i { position: absolute; width: var(--w); height: var(--h); margin: -4px; border-radius: 2px; background: var(--c); opacity: 0; animation: fq-fly 1.35s cubic-bezier(.12,.75,.35,1) both; }

  /* Beside the slide; on an upright phone or tablet under it. The panels (notes, AI) give way meanwhile. */
  .fq-dock { container-type: size; flex: 0 0 clamp(330px, 31%, 440px); min-width: 0; min-height: 0; display: flex; margin-left: 12px; }
  .fq-dock > .fq { flex: 1; min-width: 0; }
  .fq-row:has(> .fq-dock) > .fq-aside { display: none !important; }
  .fq-row.full > .fq-dock { margin: 12px 12px 12px 0; }
  @media (max-width: 1023px) and (orientation: portrait), (max-width: 640px) {
    .fq-row:has(> .fq-dock) { flex-direction: column; --slide-max: 38vh; --slide-min: 0px; }
    .fq-row > .fq-dock, .fq-row.full > .fq-dock { flex: 0 0 60%; margin: 8px 0 0; }
    .fq-row.full > .fq-dock { margin: 8px; }
    /* No room for the trainer's whiteboard too: it is there again after the quiz */
    .fq-row:has(> .fq-dock) .wb-below, .fq-row:has(> .fq-dock) .wb-grip { display: none; }
  }
  /* The pop-up */
  .fq-over { container-type: size; position: absolute; inset: 0; z-index: 100; display: flex; align-items: center; justify-content: center; padding: 14px; background: rgba(11,32,60,.45); animation: fq-fade .2s ease-out backwards; }
  .fq-over.screen { position: fixed; }
  .fq-over > .fq { width: min(480px, 100%); max-height: 100%; }
  @container (max-height: 560px) {
    .fq { overflow-y: auto; }
    .fq-body { flex: none; overflow: visible; }
    .fq-foot { margin-top: auto; }
    .fq-why { max-height: none; }
    .fq-head { padding: 10px 12px; }
    .fq-buddy { width: 48px; height: 48px; }
    .fq-titles b { font-size: 20px; }
  }

  .fq-pill { position: relative; display: inline-flex; align-items: center; gap: 10px; max-width: 100%; margin-bottom: 4px; min-height: 54px; padding: 5px 18px 5px 7px; border: none; border-radius: 999px; background: #1468ff; color: #fff; font: inherit; font-family: 'Poppins','Segoe UI',system-ui,sans-serif; text-align: left; cursor: pointer;
    box-shadow: 0 4px 0 #0d47b0, 0 12px 28px rgba(11,32,60,.3); transition: transform .12s, box-shadow .12s; animation: fq-card .45s cubic-bezier(.2,1.4,.4,1) backwards, fq-ring 1.7s ease-out .6s 5; }
  .fq-pill:hover { transform: translateY(-2px); box-shadow: 0 6px 0 #0d47b0, 0 16px 32px rgba(11,32,60,.32); }
  .fq-pill:active { transform: translateY(3px); box-shadow: 0 1px 0 #0d47b0, 0 8px 18px rgba(11,32,60,.3); }
  .fq-pill:focus-visible { outline: 3px solid #ffc907; outline-offset: 2px; }
  .fq-pill svg.fq-star { flex-shrink: 0; width: 44px; height: 44px; }
  .fq-pill b { display: block; font-size: 15px; font-weight: 700; line-height: 1.25; }
  .fq-pill small { display: block; font-size: 12.5px; font-weight: 500; line-height: 1.3; }
  .fq-pill.done { min-height: 38px; padding: 4px 14px 4px 6px; gap: 8px; background: #fff; color: #0b4a26; box-shadow: 0 0 0 2px #bfe8cd, 0 6px 16px rgba(11,32,60,.16); animation: fq-card .45s cubic-bezier(.2,1.4,.4,1) backwards; }
  .fq-pill.done > span:first-child { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 99px; background: #15803d; color: #fff; }
  .fq-pill.done b { font-size: 13.5px; }

  .fq-star.happy { animation: fq-jump .7s cubic-bezier(.3,1.4,.5,1) 2; }
  .fq-star.kind { animation: fq-tilt .8s ease-in-out 1; }
  .fq-star .eyes { transform-box: fill-box; transform-origin: center; animation: fq-blink 4.2s linear 1.2s 5; }

  @keyframes fq-card { from { opacity: 0; transform: translateY(26px) scale(.94); } }
  @keyframes fq-fade { from { opacity: 0; } }
  @keyframes fq-in { from { opacity: 0; transform: translateY(16px) scale(.95); } }
  @keyframes fq-hello { 0%, 100% { transform: none; } 30% { transform: rotate(-12deg) scale(1.14); } 65% { transform: rotate(9deg) scale(1.08); } }
  @keyframes fq-yes { 35% { transform: scale(1.05); } 70% { transform: scale(.985); } }
  @keyframes fq-no { 20% { transform: translateX(-7px); } 45% { transform: translateX(6px); } 70% { transform: translateX(-4px); } }
  @keyframes fq-up { from { transform: translateY(18px); opacity: 0; } }
  @keyframes fq-star { from { opacity: 0; transform: scale(0) rotate(-70deg); } }
  @keyframes fq-jump { 40% { transform: translateY(-7px) rotate(-9deg) scale(1.08); } 70% { transform: translateY(0) rotate(7deg); } }
  @keyframes fq-tilt { 35% { transform: rotate(-11deg); } 70% { transform: rotate(6deg); } }
  @keyframes fq-blink { 0%, 94%, 100% { transform: none; } 97% { transform: scaleY(.1); } }
  @keyframes fq-ring { from { outline: 3px solid rgba(20,104,255,.65); outline-offset: 0; } to { outline: 3px solid rgba(20,104,255,0); outline-offset: 15px; } }
  @keyframes fq-fly { 0% { opacity: 0; transform: scale(.3); } 8% { opacity: 1; } 60% { opacity: 1; transform: translate(var(--dx), var(--dy)) rotate(var(--spin)); } 100% { opacity: 0; transform: translate(var(--dx), calc(var(--dy) + 90px)) rotate(calc(var(--spin) * 1.6)); } }
  @media (prefers-reduced-motion: reduce) {
    .fq, .fq *, .fq-pill, .fq-pill * { animation: none !important; transition: none !important; }
    .fq-paper { display: none; }
  }
`

/** The quiz's little star. Its face follows how it goes. */
export function QuizStar({ mood = "", className = "" }: { mood?: "" | "happy" | "kind"; className?: string }) {
  return (
    <svg className={`fq-star ${mood} ${className}`} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 9.5l6.7 14 15.3 2.1-11.1 10.8 2.7 15.3L32 44.4l-13.6 7.3 2.7-15.3L10 25.6l15.3-2.1z" fill="#ffc907" stroke="#ffc907" strokeWidth="8" strokeLinejoin="round" />
      {mood === "happy"
        ? <path d="M22.5 31q3-4.4 6 0M35.5 31q3-4.4 6 0" fill="none" stroke="#0b203c" strokeWidth="2.6" strokeLinecap="round" />
        : <g className="eyes" fill="#0b203c"><ellipse cx="25.8" cy="29.6" rx="2.6" ry="3.3" /><ellipse cx="38.2" cy="29.6" rx="2.6" ry="3.3" /></g>}
      {mood === "happy"
        ? <path d="M26 36.4h12a6 6 0 0 1-12 0z" fill="#0b203c" />
        : <path d="M27.4 36.4q4.6 4 9.2 0" fill="none" stroke="#0b203c" strokeWidth="2.6" strokeLinecap="round" />}
      <circle cx="20.6" cy="35.4" r="2.3" fill="#ff8a5c" opacity=".75" /><circle cx="43.4" cy="35.4" r="2.3" fill="#ff8a5c" opacity=".75" />
    </svg>
  )
}

/** Paper thrown from a point of the card. Fixed numbers, so each render draws the same. */
function Paper({ x, y, big }: { x: number; y: number; big?: boolean }) {
  return (
    <span className="fq-paper" style={{ left: x, top: y }} aria-hidden="true">
      {Array.from({ length: big ? 40 : 24 }, (_, i) => {
        const angle = (i * 137.5 * Math.PI) / 180
        const reach = (big ? 110 : 70) + ((i * 47) % (big ? 170 : 110))
        return <i key={i} style={{ "--dx": `${Math.cos(angle) * reach}px`, "--dy": `${Math.sin(angle) * reach * 0.8 - 40}px`, "--spin": `${(i % 2 ? 1 : -1) * (160 + ((i * 53) % 260))}deg`,
          "--c": PAPER[i % PAPER.length], "--w": `${6 + (i % 4) * 2}px`, "--h": `${i % 3 ? 8 : 13}px`, animationDelay: `${(i % 5) * 0.025}s` } as React.CSSProperties} />
      })}
    </span>
  )
}

/** What the student is called: "BHARATHI V" → "Bharathi". "" when it isn't known. */
function firstName(): string {
  try {
    const user = JSON.parse(getSessionItem(SESSION_KEYS.userData) || getSessionItem(SESSION_KEYS.user) || "null")
    const words = String(user?.firstName || "").trim().split(/[\s.]+/)
    const name = words.find(w => w.length > 2) || ""
    return name === name.toUpperCase() ? name.charAt(0) + name.slice(1).toLowerCase() : name
  } catch { return "" }
}

const YES = ["That's right", "Brilliant", "Spot on", "You got it"]
const NO = ["Good try", "Nice effort", "Thanks for trying"]

export interface QuizCardProps {
  /** "Slide 6", "Page 4", "At 3:20" */
  label: string
  questions: QuizQuestion[]
  answers: ReadonlyMap<string, QuizAnswer>
  /** Whether the server has the answers; left out: not said */
  saving?: "" | "saving" | "trying" | "refused"
  /** The student opened it: the keyboard goes to it */
  focus?: boolean
  /** Where the button at the end goes back to */
  back: string
  onAnswer: (q: QuizQuestion, pick: number) => void
  /** Puts an unfinished quiz aside */
  onLater: () => void
  /** "Skip" where it doesn't come back */
  laterText?: string
  /** Closes a finished one */
  onClose: () => void
  /** Offers another try at the end */
  onAgain?: () => void
}

export default function QuizCard({ label, questions, answers, saving, focus, back, onAnswer, onLater, laterText = "Later", onClose, onAgain }: QuizCardProps) {
  const [name] = useState(firstName)
  // A trainer trying it out in Student View: the server keeps nothing of it
  const [preview] = useState(isPreviewingAsStudent)
  const firstLeft = questions.findIndex(q => !answers.has(q.id))
  const [at, setAt] = useState(Math.max(0, firstLeft))
  const [result, setResult] = useState(false)
  // Answered just now, and where on the card: the confetti comes from there
  const [fresh, setFresh] = useState<{ id: string; x: number; y: number } | null>(null)
  const box = useRef<HTMLElement>(null)
  const title = useRef<HTMLParagraphElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const cameAt = useRef(Date.now())
  useEffect(() => { cameAt.current = Date.now() }, [at])
  useEffect(() => { if (focus) title.current?.focus() }, [focus])

  // The trainer added a question after the last one was answered, or took one out
  useEffect(() => { if (result && firstLeft >= 0) { setResult(false); setAt(firstLeft) } }, [result, firstLeft])
  const i = Math.min(at, questions.length - 1)
  const q = questions[i]
  const given = q && answers.get(q.id)
  const total = questions.length
  const right = questions.filter(x => answers.get(x.id)?.right).length
  const isFresh = !!given && fresh?.id === q.id
  // The tapped option stays in view above what is said about it; on a small
  // screen, where the card scrolls as one, that comes into view
  useLayoutEffect(() => {
    if (!isFresh) return
    const into = (scroll: HTMLElement | null, el: Element | null | undefined) => {
      if (!scroll || !el || scroll.scrollHeight <= scroll.clientHeight + 1) return
      const s = scroll.getBoundingClientRect(), r = el.getBoundingClientRect()
      if (r.bottom > s.bottom) scroll.scrollTop += r.bottom - s.bottom + 20
      else if (r.top < s.top) scroll.scrollTop -= s.top - r.top + 20
    }
    into(scroller.current, scroller.current?.querySelector(".fq-opt.fresh"))
    into(box.current, box.current?.querySelector(".fq-foot"))
  }, [isFresh])
  if (!q) return null

  const go = (n: number) => { setAt(n); setResult(false); setFresh(null); box.current?.scrollTo?.({ top: 0 }) }
  const tap = (pick: number, e: React.MouseEvent<HTMLButtonElement>) => {
    if (given || Date.now() - cameAt.current < TOO_SOON_MS) return
    const tile = e.currentTarget.getBoundingClientRect(), card = box.current!.getBoundingClientRect()
    const zoom = (box.current as { currentCSSZoom?: number }).currentCSSZoom || 1 // the page is zoomed to 95% (globals.css)
    setFresh({ id: q.id, x: (tile.left - card.left + tile.width / 2) / zoom, y: (tile.top - card.top + tile.height / 2) / zoom + box.current!.scrollTop })
    // The option goes dead now: the keyboard goes on to the next button, after a click back to the slides
    if (e.detail) e.currentTarget.blur()
    else setTimeout(() => next.current?.focus(), 0)
    onAnswer(q, pick)
  }
  const finished = firstLeft < 0
  const answerAt = q.options.findIndex(o => o.right)
  const called = name ? `, ${name}!` : "!"
  const words = given?.right ? YES : NO
  const said = words[(q.place + i) % words.length] + called
  // After an answer: the next open question, then the score; looking back: the next one
  const [goOn, goOnText] = isFresh
    ? !finished ? [() => go(firstLeft), "Next question"] as const : total > 1 ? [() => { setFresh(null); setResult(true) }, "See my result"] as const : [onClose, back] as const
    : !finished ? [() => go(firstLeft), "Next question"] as const : i < total - 1 ? [() => go(i + 1), "Next"] as const : [onClose, back] as const

  const saved = (preview || saving !== undefined) && (
    <p className={`fq-saved${saving === "trying" || saving === "refused" ? " trying" : ""}`} role="status">
      {preview ? "Student View: your answer is not saved"
        : saving === "trying" ? "Not saved yet. Trying again…"
        : saving === "refused" ? "Not saved. Please tell your trainer"
        : saving === "saving" ? "Saving…"
        : <><Check size={14} strokeWidth={3} aria-hidden="true" /> Saved. Your trainer can see your answer</>}
    </p>
  )
  const share = right / total
  const stars = share === 1 ? 3 : share >= 0.6 ? 2 : 1

  return (
    <section ref={box} className="fq" aria-label={`Quiz, ${label}`}>
      <div className="fq-head">
        <span className="fq-buddy"><QuizStar key={result ? "end" : `${q.id}${isFresh}`} mood={result ? (stars > 1 ? "happy" : "") : isFresh ? (given!.right ? "happy" : "kind") : ""} /></span>
        <div className="fq-titles">
          <b>{result ? "Quiz done!" : finished && !isFresh ? "Your answers" : "Quiz time!"}</b>
          <span>{label}{total > 1 && !result && ` · Question ${i + 1} of ${total}`}</span>
        </div>
        {finished
          ? <button type="button" className="fq-later icon" onClick={onClose} aria-label="Close the quiz" title="Close"><X size={17} strokeWidth={2.6} /></button>
          : <button type="button" className="fq-later" onClick={onLater} title={laterText === "Later" ? "Answer later: a button on the slide opens it again" : undefined}>{laterText}</button>}
      </div>

      {result ? (
        <>
          <div className="fq-end">
            <div className="fq-stars" role="img" aria-label={`${stars} of 3 stars`}>
              {[0, 1, 2].map(n => (
                <svg key={n} viewBox="0 0 64 64" style={{ "--n": n } as React.CSSProperties} aria-hidden="true">
                  <path d="M32 9.5l6.7 14 15.3 2.1-11.1 10.8 2.7 15.3L32 44.4l-13.6 7.3 2.7-15.3L10 25.6l15.3-2.1z" fill={n < stars ? "#ffc907" : "#dbe5f8"} stroke={n < stars ? "#ffc907" : "#dbe5f8"} strokeWidth="8" strokeLinejoin="round" />
                </svg>
              ))}
            </div>
            <h3>{(stars === 3 ? "Perfect" : stars === 2 ? "Great work" : "Well done for finishing") + called}</h3>
            <p>{stars === 3 ? "You know this by heart." : "Have another look at the ones you missed."}</p>
            <span className="fq-score">{right} of {total} right</span>
          </div>
          <div className="fq-foot">
            {saved}
            <div className="fq-go">
              <button type="button" className="fq-btn plain" onClick={onAgain || (() => go(0))}>{onAgain ? "Try again" : "See answers"}</button>
              <button ref={next} type="button" className="fq-btn" onClick={onClose}>{back}</button>
            </div>
          </div>
          {stars === 3 && <Paper big x={(box.current?.offsetWidth || 400) / 2} y={230} />}
        </>
      ) : (
        <>
          {total > 1 && (
            <ol className="fq-steps" aria-label="Questions">
              {questions.map((x, n) => {
                const a = answers.get(x.id)
                const look = `${n === i ? "now " : ""}${a ? (a.right ? "right" : "wrong") : ""}`
                const mark = a?.right ? <Check size={15} strokeWidth={3.2} /> : n + 1
                return (
                  <li key={x.id}>
                    {a || n === firstLeft
                      ? <button type="button" className={look} onClick={() => go(n)} aria-current={n === i ? "step" : undefined} aria-label={`Question ${n + 1}${a ? (a.right ? ", right" : ", not right") : ""}`}>{mark}</button>
                      : <span className={look} aria-label={`Question ${n + 1}`}>{mark}</span>}
                  </li>
                )
              })}
            </ol>
          )}
          <div className="fq-body" ref={scroller} key={q.id}>
            <p ref={title} tabIndex={-1} className={`fq-q${q.title.length > 170 ? " long" : ""}`}>{q.title}</p>
            {q.image && <img className="fq-pic" src={q.image} alt="" />}
            <div className="fq-options">
              {q.options.map((o, n) => {
                if (!o.text.trim() && !o.image) return null // a box of the trainer's form left empty
                const c = COLOURS[n % COLOURS.length]
                const mine = given?.pick === n
                const look = !given ? "" : o.right ? " right" : mine ? " wrong" : ""
                return (
                  <button key={n} type="button" className={`fq-opt${look}${isFresh && mine ? " fresh" : ""}`} disabled={!!given} onClick={e => tap(n, e)}
                    style={{ "--main": c.main, "--soft": c.soft, "--edge": c.edge, "--n": n } as React.CSSProperties}>
                    <span className="fq-letter" aria-hidden="true">{look === " right" ? <Check size={22} strokeWidth={3.2} /> : look === " wrong" ? <X size={22} strokeWidth={3.2} /> : letterOf(n)}</span>
                    <span className="fq-text">{o.text}{o.image && <img src={o.image} alt="" />}</span>
                    {look && <span className="fq-tag">{mine ? "Your answer" : "Right answer"}</span>}
                  </button>
                )
              })}
            </div>
          </div>
          {!given ? (
            <div className="fq-foot"><p className="fq-hint">{preview ? "Tap an answer. In Student View it is not saved." : "Tap your answer. It is saved right away."}</p></div>
          ) : (
            <div className={`fq-foot ${given.right ? "right" : "wrong"}`}>
              <div aria-live="polite">
                <p className="fq-say">{said}</p>
                {!given.right && answerAt >= 0 && <p className="fq-answer">The right answer is <b>{letterOf(answerAt)}. {q.options[answerAt].text}</b></p>}
              </div>
              {q.why && <div className="fq-why"><Lightbulb size={17} aria-hidden="true" /><p>{q.why}</p></div>}
              {saved}
              <div className="fq-go">
                {finished && !isFresh && i > 0 && <button type="button" className="fq-btn plain icon" onClick={() => go(i - 1)} aria-label="Previous question" title="Previous question"><ArrowLeft size={20} /></button>}
                <button ref={next} type="button" className="fq-btn" onClick={goOn}>{goOnText}{goOn !== onClose && <ArrowRight size={19} aria-hidden="true" />}</button>
              </div>
            </div>
          )}
          {isFresh && given!.right && <Paper key={`paper-${fresh!.id}`} x={fresh!.x} y={fresh!.y} />}
        </>
      )}
    </section>
  )
}

/** On the slide while a quiz waits: opens its card again. */
export function QuizPill({ title, note, onClick }: { title: string; note: string; onClick: () => void }) {
  return (
    <button type="button" className="fq-pill" onClick={onClick}>
      <QuizStar />
      <span><b>{title}</b><small>{note}</small></span>
    </button>
  )
}

/** On a slide whose questions are all answered: another look at them. */
export function QuizDone({ right, total, onClick }: { right: number; total: number; onClick: () => void }) {
  return (
    <button type="button" className="fq-pill done" onClick={onClick} title="See your answers again">
      <span><Check size={17} strokeWidth={3.2} aria-hidden="true" /></span>
      <b>Quiz done · {right}/{total} right</b>
    </button>
  )
}
