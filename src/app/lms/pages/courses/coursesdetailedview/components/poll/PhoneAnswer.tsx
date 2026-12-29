"use client"

// What a phone shows on a live poll after scanning the QR code, without signing in
// (app/poll/[code]/page.tsx): the question on show and how to answer it.
//   • Multiple choice and True / False: a tap is the vote, another tap changes it.
//   • The others are put together first and sent; then what the class answered, and
//     "Change my answer" while the trainer has it open.
//   • Word cloud: as many words as one likes, one after the other.
//   • Ideas and Q&A: as many as one likes, and those of the others to like.
// Whoever types may give a name. Only the trainer's list has it (AnswerCards.tsx).
import React, { useEffect, useRef, useState } from "react"
import { Check, ChevronDown, Lock, MessageCircle, SquarePen, ThumbsUp, Users } from "lucide-react"
import { isChoice, isText } from "../quiz/mcqTypes"
import { ANSWER_CSS, AnswerBox, isReady, type Draft } from "../quiz/QuizAnswer"
import type { QuizQuestion } from "../quiz/quizModel"
import { WordCloud } from "../wordCloud"
import { isRows, isShared, isTyped, POLL_KINDS, thingOf, type PollKind } from "./pollKinds"
import PollResults, { markOn, PollWhy, RESULT_CSS, share, useGlide } from "./PollResults"
import type { PollPublic, PollRoom } from "./pollRoom"

const PV_CSS = `
  .pv { font-family: inherit; color: #111827; }
  .pv-label { font-size: 12px; font-weight: 600; color: #6B7280; margin: 0 0 6px; }
  .pv-title { font-size: 18px; font-weight: 700; line-height: 1.45; margin: 0 0 16px; white-space: pre-line; overflow-wrap: anywhere; }
  .pv-title:has(+ .pv-hint) { margin-bottom: 5px; }
  .pv-hint { margin: 0 0 15px; font-size: 14px; color: #4B5563; }
  .pv-pic { display: block; max-width: 100%; max-height: 220px; margin: 0 auto 16px; border: 1px solid #E5E7EB; border-radius: 10px; }
  .pv-opts { display: flex; flex-direction: column; gap: 10px; }
  .pv-opt { position: relative; overflow: hidden; width: 100%; text-align: left; display: flex; align-items: center; gap: 12px;
    padding: 13px 14px; border-radius: 12px; border: 1.5px solid #E5E7EB; background: #fff; color: inherit; font: inherit;
    font-size: 15px; cursor: pointer; transition: border-color .15s, background .15s; }
  .pv-opt:disabled { cursor: default; }
  .pv-opt:not(:disabled):hover { border-color: #FDBA74; background: #FFFAF5; }
  .pv-opt.mine { border-color: #F97316; background: #FFF7ED; }
  .pv-opt.right { border-color: #22C55E; background: #F0FDF4; }
  .pv-fill { position: absolute; inset: 0 auto 0 0; background: rgba(249,115,22,.12); transition: width .5s ease; pointer-events: none; }
  .pv-opt.right .pv-fill { background: rgba(34,197,94,.16); }
  .pv-letter { position: relative; flex-shrink: 0; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center;
    justify-content: center; background: #F3F4F6; color: #4B5563; font-size: 13px; font-weight: 700; }
  .pv-letter.tick { border-radius: 9px; border: 2px solid #9CA3AF; background: #fff; color: transparent; }
  .pv-opt.mine .pv-letter { border-color: #EA580C; background: #EA580C; color: #fff; }
  .pv-opt.right .pv-letter { background: #22C55E; color: #fff; }
  .pv-text { position: relative; flex: 1; min-width: 0; line-height: 1.45; overflow-wrap: anywhere; }
  .pv-text img { display: block; max-width: 100%; max-height: 140px; border-radius: 8px; margin-top: 6px; }
  .pv-pct { position: relative; font-weight: 700; font-size: 14px; color: #374151; }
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
  textarea.pv-field.long { min-height: 158px; }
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
  .pv-again { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 48px; margin-top: 14px; border: 1.5px solid #D1D5DB; border-radius: 12px; background: #fff; color: #111827; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; }
  .pv-again:hover { background: #F9FAFB; }
  .pv-own { margin: 0; padding: 14px 16px; border-left: 4px solid #F97316; border-radius: 6px 12px 12px 6px; background: #F9FAFB; font-size: 16px; font-weight: 500; line-height: 1.5; white-space: pre-line; overflow-wrap: anywhere; }
  .pv-mine { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-top: 16px; font-size: 14px; color: #4B5563; }
  .pv-mine svg { flex-shrink: 0; }
  .pv-mine b { max-width: 100%; padding: 3px 10px; border-radius: 999px; background: #F3F4F6; color: #111827; font-weight: 600; overflow-wrap: anywhere; }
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
  .pv .pr-pair { gap: 7px; grid-template-columns: minmax(0, 1fr) 12px minmax(0, 1.45fr); }
  .pv .pr-pair > span, .pv .pr-pair > div { padding: 9px 11px; }
  .pv .pr-numbers { min-height: 230px; }
  /* The rows of the MCQ card, in the poll's colours */
  .pv .fq-item { background: #F3F4F6; }
  .pv .fq-rows li > i { background: #D1D5DB; }
  .pv .fq-num { background: #C2410C; }
  .pv .fq-slot { border-color: #9CA3AF; color: #4B5563; }
  .pv .fq-slot.now { border-color: #EA580C; background: #FFF7ED; color: #9A3412; box-shadow: 0 0 0 4px rgba(234,88,12,.13); }
  .pv .fq-slot.full { border-color: #FDBA74; color: #111827; }
  .pv .fq-tray { bottom: 0; margin: 14px -18px 0; padding: 12px 18px; border-top-color: #E5E7EB; background: #FAFAFA; }
  .pv .fq-chip { border-color: #FDBA74; box-shadow: 0 3px 0 #FDBA74; color: #111827; }
  .pv .fq-chip:hover:enabled { background: #FFF7ED; box-shadow: 0 4px 0 #FDBA74; }
  .pv .fq-chip:active:enabled { box-shadow: 0 1px 0 #FDBA74; }
  .pv .fq-chip:disabled { border-color: #D1D5DB; box-shadow: none; color: transparent; }
`

const HINT: Partial<Record<PollKind, string>> = {
  multiple_select: "Tick all that fit",
  dropdown: "Pick one from the list",
  short_answer: "Answer in a few words",
  essay: "Answer in your own words",
  ordering: "Tap them one after the other in your order",
  matching: "Tap the partner of each one",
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
  const several = kind === "cloud" || isShared(kind) // as many answers as one likes
  const Answer = kind === "cloud" ? CloudAnswer : several ? Posts : kind === "multiple_choice" || kind === "true_false" ? OneTap : Compose
  const answered = q.mine !== null && q.mine !== undefined
  return (
    <div className="pv" key={q.key + kind}>
      <style>{ANSWER_CSS + RESULT_CSS + PV_CSS}</style>
      {several && (
        <div className="pv-head">
          <Icon size={22} color="#EA580C" />
          <span>{label}</span>
          <span className="pv-n" title="Sent so far"><MessageCircle size={18} /> {q.answers || 0}</span>
          <span className="pv-n" title="People who sent something"><Users size={18} /> {q.people || 0}</span>
        </div>
      )}
      <p className="pv-label">{[!several && q.label, q.total > 1 && `Question ${q.number} of ${q.total}`].filter(Boolean).join(" · ")}</p>
      <p className="pv-title">{q.title || "Pick one"}</p>
      {HINT[kind] && q.open && !answered && <p className="pv-hint">{HINT[kind]}</p>}
      {q.image && <img className="pv-pic" src={q.image} alt="" />}
      <Answer room={room} q={q} kind={kind} />
      <PollWhy q={q} count />
    </div>
  )
}

interface Part { room: PollRoom; q: PollPublic; kind: PollKind }
const Closed = ({ kind }: { kind: PollKind }) => {
  const thing = thingOf(kind)
  return <p className="pv-note" style={{ marginBottom: 14 }}><Lock size={14} /> {thing[0].toUpperCase() + thing.slice(1)} closed</p>
}
const Wrong = ({ children }: { children: string | null }) => (children ? <p className="pv-error" role="alert">{children}</p> : null)

// ─── One tap ─────────────────────────────────────────────────────────────────

function OneTap({ room, q, kind }: Part) {
  const [error, setError] = useState<string | null>(null)
  const voted = typeof q.mine === "number"
  const showVotes = voted || !q.open
  return (
    <>
      <div className="pv-opts" role="radiogroup" aria-label="Options">
        {q.options.map((o, i) => {
          const right = q.revealed && q.correct.includes(i)
          const pct = share(q.votes[i], q.voted)
          return (
            <button key={i} type="button" role="radio" aria-checked={q.mine === i} disabled={!q.open}
              className={`pv-opt${q.mine === i ? " mine" : ""}${right ? " right" : ""}`}
              onClick={async () => setError(await room.vote(q.key, i))}>
              {showVotes && <span className="pv-fill" style={{ width: `${pct}%` }} />}
              <span className="pv-letter">{right ? <Check size={15} /> : markOn(kind, o.text, i)}</span>
              <span className="pv-text">{o.text}{o.image && <img src={o.image} alt="" />}</span>
              {!q.open && q.mine === i && <span className="pr-you" style={{ position: "relative" }}>You</span>}
              {showVotes && <span className="pv-pct">{pct}%</span>}
            </button>
          )
        })}
      </div>
      {error ? <Wrong>{error}</Wrong>
        : !q.open ? <Closed kind={kind} />
        : voted && <p className="pv-note"><Check size={15} color="#16A34A" /> Your vote is in. Tap another option to change it.</p>}
    </>
  )
}

// ─── Put together, then sent ─────────────────────────────────────────────────

const MOST: Partial<Record<PollKind, number>> = { cloud: 30, short_answer: 200, essay: 1500, ideas: 200, qna: 300 } // Server: utils/pollTexts.js

/** Its own answer, to change it */
const draftOf = ({ mine, options }: PollPublic, kind: PollKind): Draft => ({
  picks: kind === "dropdown" && typeof mine === "number" ? [mine] : kind === "multiple_select" && Array.isArray(mine) ? (mine as number[]) : [],
  text: typeof mine === "string" ? mine : "",
  slots: !isRows(kind) ? [] : Array.isArray(mine) ? (mine as number[]) : options.map(() => -1),
})

function Compose({ room, q, kind }: Part) {
  const answered = q.mine !== null && q.mine !== undefined
  const [changing, setChanging] = useState(false)
  const [draft, setDraft] = useState(() => draftOf(q, kind))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { name, setName } = useOwnName()
  const form = useRef<HTMLFormElement>(null)
  const change = (by: Partial<Draft>) => { setDraft(d => ({ ...d, ...by })); setError(null) }
  // As the MCQ card has it, for its rows. Each phone has them in an order of its own.
  const asked: QuizQuestion = {
    id: `${q.key}${room.device}`, place: 0, title: q.title, topic: "", image: "", why: "", type: isTyped(kind) || isChoice(kind) || isRows(kind) ? (kind as QuizQuestion["type"]) : "short_answer",
    options: q.options.map(o => ({ text: o.text, correct: false })),
    ...(kind === "matching" ? { pairs: (q.lefts || []).map((left, i) => ({ left, right: q.options[i].text })) } : kind === "ordering" ? { items: q.options.map(o => o.text) } : {}),
  }

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (busy) return
    if (!isReady(asked, draft)) {
      setError(kind === "matching" ? "Match all of them first" : kind === "ordering" ? "Put all of them in order first" : kind === "numeric" ? "Type a number" : isText(kind) ? "Type your answer first" : kind === "dropdown" ? "Pick one from the list" : "Tick at least one")
      form.current?.querySelector<HTMLElement>(".pv-field")?.focus()
      return
    }
    setBusy(true)
    const why = isTyped(kind) ? await room.say(q.key, draft.text, name) : await room.vote(q.key, isRows(kind) ? draft.slots : kind === "dropdown" ? draft.picks[0] : draft.picks)
    setBusy(false)
    setError(why)
    if (!why) setChanging(false)
  }

  if (q.open && (!answered || changing)) {
    const typing = (text: string) => { change({ text }); if (text.trim()) room.typing() }
    return (
      <form ref={form} onSubmit={send}>
        {kind === "multiple_select" ? (
          <div className="pv-opts" role="group" aria-label="Options">
            {q.options.map((o, i) => {
              const on = draft.picks.includes(i)
              return (
                <button key={i} type="button" role="checkbox" aria-checked={on} className={`pv-opt${on ? " mine" : ""}`}
                  onClick={() => change({ picks: on ? draft.picks.filter(p => p !== i) : [...draft.picks, i].sort((a, b) => a - b) })}>
                  <span className="pv-letter tick"><Check size={18} strokeWidth={3.2} /></span>
                  <span className="pv-text">{o.text}{o.image && <img src={o.image} alt="" />}</span>
                </button>
              )
            })}
          </div>
        ) : kind === "dropdown" ? (
          <div className="pv-pick">
            <select className="pv-field" aria-label="Your answer" value={draft.picks[0] ?? ""} onChange={e => change({ picks: e.target.value === "" ? [] : [Number(e.target.value)] })}>
              <option value="">Pick one…</option>
              {q.options.map((o, i) => <option key={i} value={i}>{o.text}</option>)}
            </select>
            <ChevronDown size={22} strokeWidth={2.6} aria-hidden="true" />
          </div>
        ) : isRows(kind) ? <AnswerBox q={asked} draft={draft} onDraft={change} onTap={() => {}} onEnter={send} />
        : kind === "essay" ? <textarea className="pv-field long" rows={5} aria-label="Your answer" placeholder="Write your answer…" maxLength={MOST.essay} value={draft.text} onChange={e => typing(e.target.value)} />
        : <input className="pv-field" aria-label="Your answer" autoComplete="off" enterKeyHint="send" value={draft.text} onChange={e => typing(e.target.value)}
            {...(kind === "numeric" ? { type: "number", step: "any", placeholder: "Type a number…" } : { type: "text", placeholder: "Type your answer…", maxLength: MOST.short_answer })} />}
        {isTyped(kind) && <AnswerAs name={name} onName={setName} />}
        <Wrong>{error}</Wrong>
        <button type="submit" className="pv-send" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
        {changing && <button type="button" className="pv-again" onClick={() => { setChanging(false); setError(null) }}>Keep my answer</button>}
      </form>
    )
  }
  return (
    <>
      {answered && <p className="pv-note in"><Check size={17} strokeWidth={3} color="#15803D" /> Your answer is in{!q.open && `. ${thingOf(kind) === "voting" ? "Voting is" : "Answers are"} closed`}</p>}
      {!answered && <Closed kind={kind} />}
      {typeof q.mine === "string" && <p className="pv-own" dir="auto" style={kind === "numeric" ? { marginBottom: 14, fontWeight: 700 } : undefined}>{q.mine}</p>}
      {isText(kind) ? <p className="pv-note">The answers of the class are on the big screen</p> : <PollResults q={q} phone />}
      {q.open && <button type="button" className="pv-again" onClick={() => { setDraft(draftOf(q, kind)); setChanging(true); setError(null) }}><SquarePen size={17} /> Change my answer</button>}
    </>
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

/** One after the other: the field empties itself and is ready for the next one. */
function useSender(room: PollRoom, q: PollPublic) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(0) // how many: a new name field after each
  const { name, setName } = useOwnName()
  const field = useRef<HTMLElement | null>(null)
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!text.trim()) { field.current?.focus(); return }
    setBusy(true)
    const why = await room.say(q.key, text, name)
    setBusy(false)
    setError(why)
    if (!why) { setText(""); setSent(n => n + 1) }
  }
  return {
    text, busy, error, send, field,
    type: (t: string) => { setText(t); setError(null); if (t.trim()) room.typing() },
    as: <AnswerAs key={sent} name={name} onName={setName} />,
  }
}

function CloudAnswer({ room, q, kind }: Part) {
  const { text, busy, error, send, field, type, as } = useSender(room, q)
  const mine = Array.isArray(q.mine) ? (q.mine as string[]) : []
  const words = q.words || []
  return (
    <>
      {q.open ? (
        <form onSubmit={send}>
          <input ref={el => { field.current = el }} className="pv-field" value={text} maxLength={MOST.cloud} autoComplete="off" enterKeyHint="send" aria-label="Your word"
            placeholder={mine.length ? "Type another word…" : "Type your word…"} onChange={e => type(e.target.value)} />
          {as}
          <button type="submit" className="pv-send" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
        </form>
      ) : <Closed kind={kind} />}
      <Wrong>{error}</Wrong>
      {mine.length > 0 && (
        <div className="pv-mine" aria-live="polite"><Check size={16} color="#16A34A" /> You sent {mine.map(t => <b key={t} dir="auto">{t}</b>)}</div>
      )}
      {(mine.length > 0 || !q.open) && words.length > 0 && <div className="pv-cloud"><WordCloud words={words} kinds={q.kinds} smallest={11} /></div>}
    </>
  )
}

/** Ideas and Q&A: the field, and below it what the class has sent, to like. */
function Posts({ room, q, kind }: Part) {
  const { text, busy, error, send, field, type, as } = useSender(room, q)
  const [notLiked, setNotLiked] = useState<string | null>(null)
  useEffect(() => { if (!q.open) setNotLiked(null) }, [q.open])
  const list = useGlide<HTMLUListElement>()
  const mine = (q.mine && typeof q.mine === "object" && !Array.isArray(q.mine) ? q.mine : { sent: [], liked: [] }) as { sent: number[]; liked: number[] }
  const posts = q.posts || []
  const ask = kind === "qna"
  return (
    <>
      {q.open ? (
        <form onSubmit={send}>
          <textarea ref={el => { field.current = el }} className="pv-field" rows={2} value={text} maxLength={MOST[kind]} enterKeyHint="send" aria-label={ask ? "Your question" : "Your idea"}
            placeholder={ask ? "Type your question…" : "Type your idea…"} onChange={e => type(e.target.value.replace(/\n/g, " "))}
            onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }} />
          {as}
          <button type="submit" className="pv-send" disabled={busy}>{busy ? "Sending…" : ask ? "Send question" : "Send idea"}</button>
        </form>
      ) : <Closed kind={kind} />}
      <Wrong>{error || notLiked}</Wrong>
      {posts.length === 0 ? <p className="pv-note">{ask ? "No questions yet. Ask the first one!" : "No ideas yet. Send the first one!"}</p> : (
        <ul ref={list} className="pv-posts" aria-label={ask ? "Questions of the class" : "Ideas of the class"}>
          {posts.map(p => {
            const own = mine.sent.includes(p.id), on = mine.liked.includes(p.id)
            return (
              <li key={p.id} data-k={p.id}>
                <span dir="auto">{own && <small>Yours</small>}{p.text}</span>
                <button type="button" className="pv-like" aria-pressed={on} disabled={own || !q.open} aria-label={`Like. ${p.n} so far`} title={own ? "The class can like it" : "Like it"}
                  onClick={async () => setNotLiked(await room.like(q.key, p.id, !on))}>
                  <ThumbsUp size={17} strokeWidth={2.3} fill={on ? "currentColor" : "none"} fillOpacity={0.25} /> {p.n}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
