"use client"

// What a phone shows on a live poll after scanning the QR code, without signing in
// (app/poll/[code]/page.tsx): the question on show and a form to answer it, once.
// After that "You have answered" is in its place, also when the code is scanned again,
// and below it what the class answered. Questions of the class are there from the
// start, to like.
// Whoever types may give a name. Only the trainer's list has it (AnswerCards.tsx).
import React, { useEffect, useRef, useState } from "react"
import { Check, ChevronDown, Lock, SquarePen, ThumbsUp, Users } from "lucide-react"
import { isAsk, POLL_KINDS, thingOf, type AskKind, type PollKind } from "./pollKinds"
import PollResults, { markOn, PollWhy, RESULT_CSS, useGlide } from "./PollResults"
import { hasAnswered, type PollPublic, type PollRoom } from "./pollRoom"

const PV_CSS = `
  .pv { font-family: inherit; color: #111827; }
  .pv-label { font-size: 12px; font-weight: 600; color: #6B7280; margin: 0 0 6px; }
  .pv-title { font-size: 18px; font-weight: 700; line-height: 1.45; margin: 0 0 16px; white-space: pre-line; overflow-wrap: anywhere; }
  .pv-title:has(+ .pv-hint) { margin-bottom: 5px; }
  .pv-hint { margin: 0 0 15px; font-size: 14px; color: #4B5563; }
  .pv-pic { display: block; max-width: 100%; max-height: 220px; margin: 0 auto 16px; border: 1px solid #E5E7EB; border-radius: 10px; }
  .pv-opts { display: flex; flex-direction: column; gap: 10px; }
  .pv-opt { width: 100%; text-align: left; display: flex; align-items: center; gap: 12px;
    padding: 13px 14px; border-radius: 12px; border: 1.5px solid #E5E7EB; background: #fff; color: inherit; font: inherit;
    font-size: 15px; cursor: pointer; transition: border-color .15s, background .15s; }
  .pv-opt:hover { border-color: #FDBA74; background: #FFFAF5; }
  .pv-opt.mine { border-color: #F97316; background: #FFF7ED; }
  .pv-letter { flex-shrink: 0; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center;
    justify-content: center; background: #F3F4F6; color: #4B5563; font-size: 13px; font-weight: 700; }
  .pv-letter.tick { border-radius: 9px; border: 2px solid #9CA3AF; background: #fff; color: transparent; }
  .pv-opt.mine .pv-letter { border-color: #EA580C; background: #EA580C; color: #fff; }
  .pv-text { flex: 1; min-width: 0; line-height: 1.45; overflow-wrap: anywhere; }
  .pv-text img { display: block; max-width: 100%; max-height: 140px; border-radius: 8px; margin-top: 6px; }
  .pv-note { display: flex; align-items: center; gap: 7px; margin: 14px 0 0; font-size: 14px; color: #4B5563; }
  .pv-note.in { margin: 0 0 16px; padding: 11px 13px; border-radius: 11px; background: #F0FDF4; color: #14532D; font-weight: 600; }
  .pv-note svg { flex-shrink: 0; }
  .pv-error { margin: 12px 0 0; font-size: 14px; color: #B91C1C; }
  .pv-wait { text-align: center; padding: 34px 10px; color: #4B5563; }
  .pv-wait b { display: block; font-size: 17px; color: #111827; margin: 14px 0 4px; }
  .pv-dots { display: inline-flex; gap: 6px; }
  .pv-dots i { width: 9px; height: 9px; border-radius: 50%; background: #F97316; animation: pv-dot 1.2s infinite ease-in-out; }
  .pv-dots i:nth-child(2) { animation-delay: .15s } .pv-dots i:nth-child(3) { animation-delay: .3s }
  @keyframes pv-dot { 0%, 80%, 100% { opacity: .25; transform: scale(.8) } 40% { opacity: 1; transform: scale(1) } }

  .pv-head { display: flex; align-items: center; gap: 9px; margin-bottom: 16px; font-size: 15px; color: #4B5563; }
  .pv-head > span:first-of-type { flex: 1; }
  .pv-n { display: inline-flex; align-items: center; gap: 5px; font-weight: 600; }
  .pv-field { display: block; width: 100%; min-height: 58px; padding: 14px 16px; border: 2px solid #9CA3AF; border-radius: 12px; background: #fff; color: #111827; font: inherit; font-size: 17px; line-height: 1.45; outline: none; }
  .pv-field:focus { border-color: #EA580C; }
  .pv-field::placeholder { color: #6B7280; }
  textarea.pv-field { resize: vertical; field-sizing: content; min-height: 84px; max-height: 60vh; }
  .pv-pick { position: relative; }
  .pv-pick select { appearance: none; padding-right: 46px; text-overflow: ellipsis; }
  .pv-pick svg { position: absolute; right: 15px; top: 18px; pointer-events: none; color: #EA580C; }
  .pv-as { display: flex; align-items: center; gap: 6px; max-width: 100%; margin: 14px 0 0; padding: 4px 0; border: 0; background: none; color: #4B5563; font: inherit; font-size: 15px; cursor: pointer; }
  .pv-as b { color: #111827; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pv-as svg { flex-shrink: 0; color: #111827; }
  .pv-naming { margin: 12px 0 0; }
  .pv-naming div { display: flex; gap: 8px; }
  .pv-naming .pv-field { flex: 1; min-width: 0; min-height: 46px; padding: 8px 14px; font-size: 16px; }
  .pv-naming button { flex-shrink: 0; padding: 0 16px; border-radius: 12px; border: 1px solid #D1D5DB; background: #F9FAFB; color: #111827; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; }
  .pv-naming p { margin: 7px 2px 0; font-size: 13px; color: #4B5563; }
  .pv-send { width: 100%; min-height: 52px; margin-top: 18px; border: 0; border-radius: 12px; background: #C2410C; color: #fff; font: inherit; font-size: 17px; font-weight: 700; cursor: pointer; }
  .pv-send:hover { background: #9A3412; }
  .pv-send:disabled { opacity: .65; cursor: default; }
  .pv-own { margin: 0; padding: 14px 16px; border-left: 4px solid #F97316; border-radius: 6px 12px 12px 6px; background: #F9FAFB; font-size: 16px; font-weight: 500; line-height: 1.5; overflow-wrap: anywhere; }
  .pv-cloud { display: flex; height: 250px; margin-top: 18px; padding-top: 18px; border-top: 1px solid #F3F4F6; }
  .pv-posts { margin: 20px 0 0; padding: 0; list-style: none; border-top: 1px solid #E5E7EB; }
  .pv-posts li { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid #F0F1F3; font-size: 15.5px; line-height: 1.45; }
  .pv-posts li > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .pv-posts small { display: block; font-size: 12px; font-weight: 700; color: #C2410C; }
  .pv-like { flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 66px; min-height: 44px; border: 1.5px solid #D1D5DB; border-radius: 12px; background: #fff; color: #374151; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; transition: transform .12s; }
  .pv-like[aria-pressed="true"] { border-color: #C2410C; background: #FFF1E7; color: #9A3412; }
  .pv-like:active:enabled { transform: scale(.93); }
  .pv-like:disabled { border-color: transparent; background: #F3F4F6; cursor: default; }

  .pv .lpw-opt { margin-bottom: 14px; }
  .pv .lpw-opt-row { gap: 10px; }
  .pv .lpw-opt-letter { width: 28px; height: 28px; font-size: 13px; }
  .pv .lpw-opt-pct { min-width: 44px; }
  .pv .pr:not(.bare) .lpw-bar { margin-left: 38px; }
  .pv .lpw-bar { height: 9px; }
`

const HINT: Partial<Record<PollKind, string>> = {
  multiple_select: "Tick all that fit",
  dropdown: "Pick one from the list",
}

export function PollVote({ room, waitingText = "Keep this page open" }: { room: PollRoom; waitingText?: string }) {
  const q = room.state?.question
  if (!q) {
    return (
      <div className="pv pv-wait">
        <style>{PV_CSS}</style>
        <span className="pv-dots"><i /><i /><i /></span>
        <b>Waiting for the question</b>
        {waitingText}
      </div>
    )
  }
  const kind = q.kind || "multiple_choice"
  const { icon: Icon, label } = POLL_KINDS[kind]
  const answered = hasAnswered(q)
  return (
    <div className="pv" key={q.key + kind}>
      <style>{RESULT_CSS + PV_CSS}</style>
      {isAsk(kind) && (
        <div className="pv-head">
          <Icon size={22} color="#EA580C" />
          <span>{label}</span>
          <span className="pv-n" title="People who have answered"><Users size={18} /> {q.voted}</span>
        </div>
      )}
      <p className="pv-label">{[!isAsk(kind) && q.label, q.total > 1 && `Question ${q.number} of ${q.total}`].filter(Boolean).join(" · ")}</p>
      <p className="pv-title">{q.title || "Pick one"}</p>
      {HINT[kind] && q.open && !answered && <p className="pv-hint">{HINT[kind]}</p>}
      {q.image && <img className="pv-pic" src={q.image} alt="" />}
      {answered && <Answered q={q} kind={kind} />}
      {!q.open ? <Closed kind={kind} /> : !answered && <AnswerForm room={room} q={q} kind={kind} />}
      {kind === "qna" ? <Posts room={room} q={q} /> : (answered || !q.open) && <Results q={q} kind={kind} />}
      <PollWhy q={q} count />
    </div>
  )
}

interface Part { room: PollRoom; q: PollPublic; kind: PollKind }

function Answered({ q, kind }: Omit<Part, "room">) {
  const line = useRef<HTMLParagraphElement>(null)
  // The button that sent it may have been far down
  useEffect(() => { line.current?.scrollIntoView({ block: "nearest" }) }, [])
  return (
    <>
      <p ref={line} className="pv-note in" role="status"><Check size={17} strokeWidth={3} color="#15803D" /> {kind === "qna" ? "You have asked" : "You have answered"}</p>
      {typeof q.mine === "string" && <p className="pv-own" dir="auto">{q.mine}</p>}
    </>
  )
}
const Closed = ({ kind }: { kind: PollKind }) => {
  const thing = thingOf(kind)
  return <p className="pv-note" style={{ marginBottom: 14 }}><Lock size={14} /> {thing[0].toUpperCase() + thing.slice(1)} closed</p>
}
const Wrong = ({ children }: { children: string | null }) => (children ? <p className="pv-error" role="alert">{children}</p> : null)

/** What the class answered */
function Results({ q, kind }: Omit<Part, "room">) {
  if (kind === "cloud") return q.words?.length ? <div className="pv-cloud"><PollResults q={q} phone /></div> : null
  return <PollResults q={q} phone />
}

// ─── The form ────────────────────────────────────────────────────────────────

/** What is typed. The most letters as in Server: utils/pollTexts.js */
const FIELD: Record<AskKind, { maxLength: number; placeholder: string; "aria-label": string }> = {
  cloud: { maxLength: 30, placeholder: "Type your word…", "aria-label": "Your word" },
  qna: { maxLength: 300, placeholder: "Type your question…", "aria-label": "Your question" },
}
/** Send was tapped too early */
const FIRST: Record<PollKind, string> = {
  multiple_choice: "Pick one first",
  multiple_select: "Tick at least one",
  true_false: "Pick one first",
  dropdown: "Pick one from the list",
  cloud: "Type your word first",
  qna: "Type your question first",
}

function AnswerForm({ room, q, kind }: Part) {
  const [picks, setPicks] = useState<number[]>([])
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { name, setName } = useOwnName()
  const form = useRef<HTMLFormElement>(null)
  const pick = (to: number[]) => { setPicks(to); setError(null) }
  const type = (to: string) => { setText(to); setError(null); if (to.trim()) room.typing() }

  const several = kind === "multiple_select"
  const send = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (busy) return
    if (isAsk(kind) ? !text.trim() : !picks.length) {
      setError(FIRST[kind])
      form.current?.querySelector<HTMLElement>(".pv-field")?.focus()
      return
    }
    setBusy(true)
    const why = isAsk(kind) ? await room.say(q.key, text, name) : await room.vote(q.key, several ? picks : picks[0])
    setBusy(false)
    setError(why)
  }

  return (
    <form ref={form} onSubmit={send}>
      {kind === "dropdown" ? (
        <div className="pv-pick">
          <select className="pv-field" aria-label="Your answer" value={picks[0] ?? ""} onChange={e => pick(e.target.value === "" ? [] : [Number(e.target.value)])}>
            <option value="">Pick one…</option>
            {q.options.map((o, i) => <option key={i} value={i}>{o.text}</option>)}
          </select>
          <ChevronDown size={22} strokeWidth={2.6} aria-hidden="true" />
        </div>
      ) : !isAsk(kind) ? (
        <div className="pv-opts" role={several ? "group" : "radiogroup"} aria-label="Options">
          {q.options.map((o, i) => {
            const on = picks.includes(i)
            return (
              <button key={i} type="button" role={several ? "checkbox" : "radio"} aria-checked={on} className={`pv-opt${on ? " mine" : ""}`}
                onClick={() => pick(!several ? [i] : on ? picks.filter(p => p !== i) : [...picks, i].sort((a, b) => a - b))}>
                <span className={`pv-letter${several ? " tick" : ""}`}>{several ? <Check size={18} strokeWidth={3.2} /> : markOn(kind, o.text, i)}</span>
                <span className="pv-text">{o.text}{o.image && <img src={o.image} alt="" />}</span>
              </button>
            )
          })}
        </div>
      ) : kind === "qna" ? (
        <textarea className="pv-field" rows={2} enterKeyHint="send" {...FIELD[kind]} value={text} onChange={e => type(e.target.value.replace(/\n/g, " "))}
          onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
      ) : (
        <input className="pv-field" type="text" autoComplete="off" enterKeyHint="send" {...FIELD[kind]} value={text} onChange={e => type(e.target.value)} />
      )}
      {isAsk(kind) && <AnswerAs name={name} onName={setName} />}
      <Wrong>{error}</Wrong>
      <button type="submit" className="pv-send" disabled={busy}>{busy ? "Sending…" : kind === "qna" ? "Send question" : "Send"}</button>
    </form>
  )
}

// ─── Typed: with a name, for those who like ──────────────────────────────────

const NAME_KEY = "lms_poll_name"
const MAX_NAME = 40

/** Kept in this browser, for the next question */
function useOwnName() {
  const [name, set] = useState(() => { try { return localStorage.getItem(NAME_KEY) || "" } catch { return "" } })
  const setName = (n: string) => {
    set(n)
    try { localStorage.setItem(NAME_KEY, n.trim()) } catch { /* only for the next question */ }
  }
  return { name, setName }
}

function AnswerAs({ name, onName }: { name: string; onName: (name: string) => void }) {
  const [naming, setNaming] = useState(false)
  if (!naming) {
    return (
      <button type="button" className="pv-as" onClick={() => setNaming(true)} title="Change your name">
        Answering as <b>{name.trim() || "Anonymous"}</b> <SquarePen size={18} />
      </button>
    )
  }
  return (
    <div className="pv-naming">
      <div>
        <input className="pv-field" value={name} maxLength={MAX_NAME} autoFocus autoComplete="name" enterKeyHint="done" placeholder="Your name" aria-label="Your name"
          onChange={e => onName(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); setNaming(false) } }} />
        <button type="button" onClick={() => setNaming(false)}>Done</button>
      </div>
      <p>Your trainer can see your name. Leave it empty to stay anonymous.</p>
    </div>
  )
}

/** The questions of the class, to like */
function Posts({ room, q }: Omit<Part, "kind">) {
  const [notLiked, setNotLiked] = useState<string | null>(null)
  useEffect(() => { if (!q.open) setNotLiked(null) }, [q.open])
  const list = useGlide<HTMLUListElement>()
  const mine = (q.mine && typeof q.mine === "object" && !Array.isArray(q.mine) ? q.mine : { sent: [], liked: [] }) as { sent: number[]; liked: number[] }
  const posts = q.posts || []
  if (!posts.length) return q.open && !hasAnswered(q) ? <p className="pv-note">No questions yet. Ask the first one!</p> : null
  return (
    <>
      <Wrong>{notLiked}</Wrong>
      <ul ref={list} className="pv-posts" aria-label="Questions of the class">
        {posts.map(p => {
          const own = mine.sent.includes(p.id), on = mine.liked.includes(p.id)
          return (
            <li key={p.id} data-k={p.id}>
              <span dir="auto">{own && <small>Yours</small>}{p.text}</span>
              <button type="button" className="pv-like" aria-pressed={on} disabled={own || !q.open} aria-label={`Like. ${p.n} so far`} title={own ? "The class can like it" : "Like it"}
                onClick={async () => setNotLiked(await room.like(q, p.id, !on))}>
                <ThumbsUp size={17} strokeWidth={2.3} fill={on ? "currentColor" : "none"} fillOpacity={0.25} /> {p.n}
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}
