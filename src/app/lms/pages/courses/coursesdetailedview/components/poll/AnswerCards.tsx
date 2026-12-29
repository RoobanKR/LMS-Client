"use client"

// What the class typed, on the trainer's poll window (../livePoll.tsx), without names:
//   • AnswerCards: short answers, essays, ideas and questions, each on a card.
//   • ReadAnswer: one of them over the whole card, to read it out or answer it.
//   • AnswerList: everything that was sent, for the trainer: with the names that were
//     given, and to take something off the screen or put it back. Word clouds and
//     numbers have it too.
import React, { useEffect, useRef, useState } from "react"
import { Check, ChevronLeft, ChevronRight, EyeOff, ThumbsUp, Undo2, X } from "lucide-react"
import { API_ORIGIN } from "@/lib/apiBase"
import { getToken } from "@/lib/session"
import { isShared, plural, type PollKind } from "./pollKinds"
import { Nobody, useGlide } from "./PollResults"

export interface Answer {
  key: string
  text: string
  /** How many people sent it */
  n: number
  names: string[]
  unnamed: number
  hidden: boolean
  /** Ideas and questions */
  likes?: number
  /** Where the trainer has set a right answer */
  right?: boolean
}

const LIST_MS = 400 // answers pouring in: asked for at most this often
const AGAIN_MS = 3000 // it didn't work

/** All answers to the question on show, asked for again when `rev` changes. `question`: its key, null = none is typed. */
export function useAnswers(question: string | null, rev: number | undefined) {
  const [got, setGot] = useState<{ question: string; list: Answer[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const now = useRef(question)
  now.current = question
  const load = async () => {
    timer.current = undefined
    const asked = now.current
    if (!asked) return
    try {
      const res = await fetch(`${API_ORIGIN}/live-poll`, { cache: "no-store", headers: { Authorization: `Bearer ${getToken() || ""}` } })
      if (!res.ok) throw new Error(String(res.status))
      const list = (await res.json())?.data?.words || []
      if (asked !== now.current) return
      setGot({ question: asked, list })
      setFailed(false)
    } catch {
      if (asked !== now.current) return
      setFailed(true)
      timer.current ??= setTimeout(load, AGAIN_MS)
    }
  }
  const list = got && got.question === question ? got.list : null
  useEffect(() => { if (question && rev !== undefined) timer.current ??= setTimeout(load, list ? LIST_MS : 0) }, [question, rev]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { clearTimeout(timer.current); timer.current = undefined }, [])
  /** At once; the server is told apart from here */
  const hide = (key: string, off: boolean) => setGot(g => g && { ...g, list: g.list.map(a => (a.key === key ? { ...a, hidden: off } : a)) })
  return { list, failed, hide }
}

export const CARDS_CSS = `
  .ac { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(250px, 100%), 1fr)); gap: 14px; }
  .ac.long { grid-template-columns: repeat(auto-fill, minmax(min(330px, 100%), 1fr)); }
  .ac.rows { grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .ac-card { display: flex; flex-direction: column; gap: 9px; min-width: 0; padding: 15px 17px; border: 1.5px solid #E5E7EB; border-radius: 14px; background: #fff; color: #111827; font: inherit; font-size: clamp(16px, 1.45vw, 21px); font-weight: 600; line-height: 1.4; text-align: left; cursor: pointer; transition: border-color .15s, box-shadow .15s; }
  .ac-card:hover, .ac-card:focus-visible { border-color: #F97316; box-shadow: 0 6px 18px rgba(17,24,39,.12); outline: none; }
  .ac.long .ac-card { font-size: clamp(15px, 1.2vw, 17px); font-weight: 500; line-height: 1.5; }
  .ac-text { flex: 1; min-width: 0; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 6; white-space: pre-line; overflow-wrap: anywhere; }
  .ac-foot { display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 700; color: #4B5563; }
  .ac-foot span { display: inline-flex; align-items: center; gap: 5px; }
  .ac-foot .ac-ok { color: #15803D; }
  .ac-card.right { border-color: #22C55E; background: #F0FDF4; }
  .ac-card.note { min-height: 128px; border-color: transparent; border-radius: 5px 14px 14px 14px; background: var(--paper); box-shadow: 0 3px 9px rgba(17,24,39,.1); }
  .ac-card.note:hover, .ac-card.note:focus-visible { border-color: #92400E; }
  .ac.rows .ac-card { flex-direction: row-reverse; align-items: center; gap: 16px; }
  .ac.rows .ac-foot { flex-shrink: 0; justify-content: center; min-width: 66px; padding: 8px 10px; border-radius: 10px; background: #F3F4F6; font-size: 16px; color: #374151; }
  .ac.rows .ac-card.top .ac-foot { background: #DCFCE7; color: #166534; }

  .ac-read { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; background: #fff; animation: ac-fade .18s ease-out; }
  .ac-read > p { flex: 1; min-height: 0; overflow-y: auto; display: flex; margin: 0; padding: 30px clamp(20px, 5%, 70px); font-size: clamp(24px, 3vw, 46px); font-weight: 700; line-height: 1.35; white-space: pre-line; overflow-wrap: anywhere; }
  .ac-read > p.long { font-size: clamp(18px, 1.75vw, 27px); font-weight: 500; line-height: 1.6; }
  .ac-read > p span { margin: auto; }
  .ac-read-head, .ac-read-foot { flex-shrink: 0; display: flex; align-items: center; gap: 10px; padding: 12px 18px; }
  .ac-read-head { justify-content: flex-end; }
  .ac-read-foot { border-top: 1px solid #F3F4F6; background: #FAFAFA; }
  .ac-read-n { font-size: 15px; font-weight: 600; color: #374151; }
  @keyframes ac-fade { from { opacity: 0 } }

  .ac-typing { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; color: #4B5563; white-space: nowrap; }
  .ac-typing span { display: inline-flex; gap: 4px; }
  .ac-typing i { width: 7px; height: 7px; border-radius: 50%; background: #F97316; animation: ac-dot 1.2s infinite ease-in-out; }
  .ac-typing i:nth-child(2) { animation-delay: .15s } .ac-typing i:nth-child(3) { animation-delay: .3s }
  @keyframes ac-dot { 0%, 80%, 100% { opacity: .25 } 40% { opacity: 1 } }

  .wcl-row { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 10px; }
  .wcl-row:hover { background: #F9FAFB; }
  .wcl-row.on { background: #FFF7ED; }
  .wcl-text { flex: 1; min-width: 0; font-size: 13px; line-height: 1.4; color: #4B5563; overflow-wrap: anywhere; }
  .wcl-text b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; font-size: 16px; color: #111827; white-space: pre-line; }
  .wcl-row.off b { color: #6B7280; text-decoration: line-through; }
  .wcl-none { padding: 18px 10px 22px; font-size: 14px; color: #4B5563; text-align: center; }
  @media (prefers-reduced-motion: reduce) { .ac-read { animation: none } }
`

export const Typing = ({ n = 0 }: { n?: number }) => n > 0 ? (
  <span className="ac-typing"><span><i /><i /><i /></span>{plural(n, "person", "people")} typing</span>
) : null

const PAPERS = ["#FEF3C7", "#DBEAFE", "#DCFCE7", "#FCE7F3", "#EDE9FE", "#FFEDD5"]
const paper = (key: string) => PAPERS[[...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PAPERS.length]

/** On the screen, in the order of the cards: ideas and questions the most liked first, else the ones most sent. */
export const onScreen = (list: Answer[] | null, kind: PollKind) => {
  const on = (list || []).filter(a => !a.hidden)
  return isShared(kind) ? on : on.sort((a, b) => b.n - a.n)
}

export function AnswerCards({ answers, kind, revealed, onRead }: { answers: Answer[]; kind: PollKind; revealed: boolean; onRead: (key: string) => void }) {
  const box = useGlide(true)
  if (!answers.length) return <Nobody kind={kind} />
  const most = answers[0].likes
  return (
    <div ref={box} className={`ac${kind === "qna" ? " rows" : kind === "essay" ? " long" : ""}`}>
      {answers.map(a => {
        const right = revealed && a.right
        const look = kind === "ideas" ? " note" : right ? " right" : kind === "qna" && a.likes && a.likes === most ? " top" : ""
        return (
          <button key={a.key} data-k={a.key} type="button" className={`ac-card${look}`} style={{ "--paper": paper(a.key) } as React.CSSProperties} title="Click to read it big" onClick={() => onRead(a.key)}>
            <span className="ac-text" dir="auto">{a.text}</span>
            {(kind === "qna" || a.likes || a.n > 1 || right) ? (
              <span className="ac-foot">
                {(kind === "qna" || !!a.likes) && <span aria-label={plural(a.likes || 0, "like", "likes")}><ThumbsUp size={16} strokeWidth={2.4} /> {a.likes || 0}</span>}
                {!isShared(kind) && a.n > 1 && <span>{a.n} people</span>}
                {right && <span className="ac-ok"><Check size={16} strokeWidth={3} /> Right</span>}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

export function ReadAnswer({ answers, at, kind, onAt, onHide }: {
  answers: Answer[]
  /** The key of the one that is read */
  at: string
  kind: PollKind
  onAt: (key: string | null) => void
  onHide: (key: string) => void
}) {
  const i = answers.findIndex(a => a.key === at)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])
  if (i < 0) return null
  const a = answers[i]
  const go = (by: number) => { const next = answers[i + by]; if (next) onAt(next.key) }
  return (
    <div ref={box} className="ac-read" role="dialog" aria-label="One answer" tabIndex={-1} style={{ outline: "none" }}
      onKeyDown={e => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1) }}>
      <div className="ac-read-head"><button type="button" className="lpw-btn" onClick={() => onAt(null)}><X size={17} /> Back to all</button></div>
      <p key={a.key} className={a.text.length > 160 ? "long" : ""} dir="auto"><span>{a.text}</span></p>
      <div className="ac-read-foot">
        <span className="ac-read-n">{i + 1} of {answers.length}{a.likes ? ` · ${plural(a.likes, "like", "likes")}` : ""}{!isShared(kind) && a.n > 1 ? ` · ${a.n} people` : ""}</span>
        <span className="lpw-gap" />
        <button type="button" className="lpw-btn" onClick={() => { onAt((answers[i + 1] || answers[i - 1])?.key || null); onHide(a.key) }}>
          {kind === "qna" ? <><Check size={16} /> Answered</> : <><EyeOff size={16} /> Take off</>}
        </button>
        <button type="button" className="lpw-btn lpw-x" disabled={!i} style={{ opacity: i ? 1 : 0.4 }} onClick={() => go(-1)} aria-label="Previous one" title="Previous one"><ChevronLeft size={18} /></button>
        <button type="button" className="lpw-btn lpw-x" disabled={i === answers.length - 1} style={{ opacity: i === answers.length - 1 ? 0.4 : 1 }} onClick={() => go(1)} aria-label="Next one" title="Next one"><ChevronRight size={18} /></button>
      </div>
    </div>
  )
}

export function AnswerList({ head, list, failed, at, onHide }: {
  head: string
  /** null: not loaded */
  list: Answer[] | null
  failed: boolean
  /** The word clicked in the cloud */
  at: string | null
  onHide: (key: string, off: boolean) => void
}) {
  const clicked = useRef<HTMLDivElement>(null)
  const loaded = !!list
  useEffect(() => { clicked.current?.scrollIntoView({ block: "nearest" }) }, [at, loaded])
  return (
    <div className="lpw-list" role="dialog" aria-label="All answers">
      <div className="lpw-list-head">{head}</div>
      {!list?.length && <div className="wcl-none">{list ? "Nothing yet" : failed ? "The answers could not be loaded" : "Loading…"}</div>}
      {list?.map(a => {
        const on = a.key === at
        // Names only where some gave one: else everybody is anonymous
        const who = a.names.length ? [...a.names, ...(a.unnamed ? [`${a.unnamed} anonymous`] : [])].join(", ") : ""
        return (
          <div key={a.key} ref={on ? clicked : undefined} className={`wcl-row${on ? " on" : ""}${a.hidden ? " off" : ""}`}>
            <span className="wcl-text">
              <b dir="auto">{a.text}</b>
              {[a.hidden && "Off the screen", a.likes !== undefined ? plural(a.likes, "like", "likes") : plural(a.n, "person", "people"), who].filter(Boolean).join(" · ")}
            </span>
            <button type="button" className="lpw-btn lpw-small" onClick={() => onHide(a.key, !a.hidden)}>
              {a.hidden ? <><Undo2 size={14} /> Put back</> : <><EyeOff size={14} /> Take off</>}
            </button>
          </div>
        )
      })}
    </div>
  )
}
