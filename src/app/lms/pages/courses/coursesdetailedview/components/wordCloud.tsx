"use client"

// A word cloud ("Create Word Cloud"): a live poll question answered with words
// (livePoll.tsx, Server: utils/wordCloud.js).
//   • WordCloud: the words on the trainer's window and on the phones, bigger the
//     more people sent them.
//   • CloudAnswer: what a phone shows after scanning the QR code, without signing
//     in: the question, a field for a word (as many as one likes, one after the
//     other), and the cloud once it has sent one.
//   • CloudWords: the trainer's list of all answers, with the names that were
//     given; a word can be taken off the screen there, and put back.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Check, Cloud, EyeOff, Lock, MessageCircle, SquarePen, Undo2, Users } from "lucide-react"
import { API_ORIGIN } from "@/lib/apiBase"
import { getToken } from "@/lib/session"
import { layCloud, LINE, SIDES, type CloudSpot, type CloudWord } from "./cloudLayout"
import type { PollPublic, PollRoom } from "./livePoll"

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

// ─── The cloud ───────────────────────────────────────────────────────────────

// Letters and the box behind them
const INKS = [
  ["#C2410C", "#FFEDD5"], ["#1D4ED8", "#DBEAFE"], ["#15803D", "#DCFCE7"], ["#7E22CE", "#F3E8FF"],
  ["#BE185D", "#FCE7F3"], ["#0F766E", "#CCFBF1"], ["#92400E", "#FEF3C7"], ["#374151", "#E5E7EB"],
]

const WEIGHT = 800
const MORE = 34 // px: the line of "+n more"
let pen: CanvasRenderingContext2D | null = null
const widthOf = (text: string, font: string) => {
  pen ??= document.createElement("canvas").getContext("2d")
  if (!pen) return Array.from(text).length * 0.65
  pen.font = `${WEIGHT} 100px ${font}`
  return pen.measureText(text).width / 100
}

const WC_CSS = `
  .wc { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
  .wc-word { position: absolute; left: 50%; top: 50%; white-space: nowrap; transition: transform .6s cubic-bezier(.4,0,.2,1), font-size .6s cubic-bezier(.4,0,.2,1); }
  .wc-in { display: block; margin: 0; padding: 0 ${SIDES / 2}em; border: 0; border-radius: .3em; font: inherit; font-weight: ${WEIGHT}; line-height: ${LINE}; animation: wc-in .45s cubic-bezier(.34,1.5,.64,1); }
  button.wc-in { cursor: pointer; }
  button.wc-in:hover { filter: brightness(.95); }
  @keyframes wc-in { from { opacity: 0; transform: scale(.3) } to { opacity: 1; transform: scale(1) } }
  .wc-more { position: absolute; right: 0; bottom: 0; padding: 3px 10px; border: 0; border-radius: 999px; background: #F3F4F6; color: #4B5563; font: inherit; font-size: 13px; font-weight: 600; }
  button.wc-more { cursor: pointer; }
  .wc-none { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; color: #6B7280; font-size: 15px; }
  .wc-none b { font-size: 20px; color: #374151; }
  .wc-typing { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; color: #6B7280; white-space: nowrap; }
  .wc-typing span { display: inline-flex; gap: 4px; }
  .wc-typing i { width: 7px; height: 7px; border-radius: 50%; background: #F97316; animation: wc-dot 1.2s infinite ease-in-out; }
  .wc-typing i:nth-child(2) { animation-delay: .15s } .wc-typing i:nth-child(3) { animation-delay: .3s }
  @keyframes wc-dot { 0%, 80%, 100% { opacity: .25 } 40% { opacity: 1 } }
  @media (prefers-reduced-motion: reduce) { .wc-word { transition: none } .wc-in { animation: none } }
`

export function WordCloud({ words, kinds = words.length, smallest, onWord, onMore }: {
  /** The ones most people sent first */
  words: CloudWord[]
  /** How many different words there are, when `words` are not all */
  kinds?: number
  /** No letters smaller than this, in px */
  smallest?: number
  /** The trainer's: who sent it, take it off the screen */
  onWord?: (key: string) => void
  onMore?: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ w: 0, h: 0, font: "" })
  const look = () => {
    const el = box.current
    if (el) setRoom({ w: el.clientWidth, h: el.clientHeight, font: getComputedStyle(el).fontFamily })
  }
  useLayoutEffect(() => {
    look()
    const watch = new ResizeObserver(look)
    if (box.current) watch.observe(box.current)
    return () => watch.disconnect()
  }, [])

  // Pushes come with every phone that types: laid out again only when a word changed
  const same = JSON.stringify(words)
  // A phone gets the bold letters only with its first word: measured again once they are there
  useEffect(() => {
    const bold = `${WEIGHT} 16px ${room.font.split(",")[0]}`
    const letters = (JSON.parse(same) as CloudWord[]).map(w => w.text).join("")
    if (room.font && document.fonts && !document.fonts.check(bold, letters)) document.fonts.load(bold, letters).then(look, () => {})
  }, [same, room.font])
  const before = useRef<{ room: typeof room; spots: CloudSpot[]; kinds: number; full: boolean } | null>(null)
  const { spots, up } = useMemo(() => {
    const was = before.current?.room === room ? before.current : null
    const lay = (h: number) => layCloud(JSON.parse(same) as CloudWord[], room.w, h, text => widthOf(text, room.font), smallest, was?.spots)
    // Words that find no room are counted on a line of their own below the others
    let full = !!was?.full && was.kinds <= kinds
    let spots = lay(full ? room.h - MORE : room.h)
    if (!full && spots.length && spots.length < kinds) {
      full = true
      spots = lay(room.h - MORE)
    }
    before.current = { room, spots, kinds, full: spots.length < kinds }
    return { spots, up: full ? MORE / 2 : 0 }
  }, [same, kinds, room, smallest])
  // In an order of their own that stays: an element that moves in the page starts its animation again
  const drawn = [...spots].sort((a, b) => (a.key < b.key ? -1 : 1))
  const left = spots.length ? kinds - spots.length : 0

  return (
    <div ref={box} className="wc" role="list" aria-label="Words">
      <style>{WC_CSS}</style>
      {drawn.map(s => {
        const [color, background] = INKS[(s.i || 0) % INKS.length]
        const people = plural(s.n, "person", "people")
        return (
          <span key={s.key} role="listitem" className="wc-word" style={{ fontSize: s.size, transform: `translate(-50%, -50%) translate(${s.x}px, ${s.y - up}px)` }}>
            {onWord
              ? <button type="button" className="wc-in" dir="auto" style={{ color, background }} title={`${people}. Click to see who, or to take it off the screen`} onClick={() => onWord(s.key)}>{s.text}</button>
              : <span className="wc-in" dir="auto" style={{ color, background }} title={people}>{s.text}</span>}
          </span>
        )
      })}
      {left > 0 && (onMore
        ? <button type="button" className="wc-more" onClick={onMore}>+{left} more</button>
        : <span className="wc-more">+{left} more</span>)}
      {!words.length && (
        <div className="wc-none">
          <Cloud size={54} color="#FDBA74" strokeWidth={1.5} />
          <b>Waiting for answers</b>
          The words show up here as they come in
        </div>
      )}
    </div>
  )
}

export const Typing = ({ n = 0 }: { n?: number }) => n > 0 ? (
  <span className="wc-typing"><span><i /><i /><i /></span>{plural(n, "person", "people")} typing</span>
) : null

// ─── A phone's answer ────────────────────────────────────────────────────────

const NAME_KEY = "lms_poll_name"
const MAX_TEXT = 30 // Server: utils/wordCloud.js
const MAX_NAME = 40

const WCF_CSS = `
  .wcf-head { display: flex; align-items: center; gap: 9px; margin-bottom: 16px; font-size: 15px; color: #4B5563; }
  .wcf-head > span:first-of-type { flex: 1; }
  .wcf-n { display: inline-flex; align-items: center; gap: 5px; font-weight: 600; }
  .wcf input { width: 100%; border: 2px solid #D1D5DB; border-radius: 12px; background: #fff; color: #111827; font: inherit; outline: none; }
  .wcf input:focus { border-color: #EA580C; }
  .wcf-word { height: 58px; padding: 0 16px; font-size: 17px !important; }
  .wcf input::placeholder { color: #6B7280; }
  .wcf-as { display: flex; align-items: center; gap: 6px; max-width: 100%; margin: 16px 0 18px; padding: 4px 0; border: 0; background: none; color: #6B7280; font: inherit; font-size: 15px; cursor: pointer; }
  .wcf-as b { color: #111827; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .wcf-as svg { flex-shrink: 0; color: #111827; }
  .wcf-naming { margin: 14px 0 18px; }
  .wcf-naming div { display: flex; gap: 8px; }
  .wcf-naming input { flex: 1; min-width: 0; height: 46px; padding: 0 14px; font-size: 16px; }
  .wcf-naming button { flex-shrink: 0; padding: 0 16px; border-radius: 12px; border: 1px solid #E5E7EB; background: #F9FAFB; color: #111827; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; }
  .wcf-naming p { margin: 7px 2px 0; font-size: 13px; color: #6B7280; }
  .wcf-send { width: 100%; height: 52px; border: 0; border-radius: 12px; background: #EA580C; color: #fff; font: inherit; font-size: 17px; font-weight: 700; cursor: pointer; }
  .wcf-send:hover { background: #C2410C; }
  .wcf-send:disabled { opacity: .65; cursor: default; }
  .wcf-mine { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-top: 16px; font-size: 14px; color: #4B5563; }
  .wcf-mine svg { flex-shrink: 0; }
  .wcf-mine b { max-width: 100%; padding: 3px 10px; border-radius: 999px; background: #F3F4F6; color: #111827; font-weight: 600; overflow-wrap: anywhere; }
  .wcf-cloud { display: flex; height: 250px; margin-top: 18px; padding-top: 18px; border-top: 1px solid #F3F4F6; }
`

export function CloudAnswer({ room, q }: { room: PollRoom; q: PollPublic }) {
  const [text, setText] = useState("")
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME_KEY) || "" } catch { return "" } })
  const [naming, setNaming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  const mine = Array.isArray(q.mine) ? q.mine : []
  const words = q.words || []

  const named = () => {
    setNaming(false)
    setName(name.trim())
    try { localStorage.setItem(NAME_KEY, name.trim()) } catch { /* only for the next question */ }
  }
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (!text.trim()) { field.current?.focus(); return }
    if (naming) named()
    setBusy(true)
    const why = await room.say(q.key, text, name)
    setBusy(false)
    setError(why)
    if (!why) setText("")
  }

  return (
    <div className="wcf">
      <style>{WCF_CSS}</style>
      <div className="wcf-head">
        <Cloud size={22} color="#EA580C" />
        <span>Word cloud</span>
        <span className="wcf-n" title="Answers"><MessageCircle size={18} /> {q.answers || 0}</span>
        <span className="wcf-n" title="People who answered"><Users size={18} /> {q.people || 0}</span>
      </div>
      {q.total > 1 && <p className="pv-label">Question {q.number} of {q.total}</p>}
      <p className="pv-title">{q.title}</p>
      {q.open ? (
        <form onSubmit={send}>
          <input ref={field} className="wcf-word" value={text} maxLength={MAX_TEXT} autoComplete="off" enterKeyHint="send" aria-label="Your word"
            placeholder={mine.length ? "Type another word…" : "Type your word…"}
            onChange={e => { setText(e.target.value); setError(null); if (e.target.value.trim()) room.typing() }} />
          {naming ? (
            <div className="wcf-naming">
              <div>
                <input value={name} maxLength={MAX_NAME} autoFocus autoComplete="name" enterKeyHint="done" placeholder="Your name" aria-label="Your name"
                  onChange={e => setName(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); named() } }} />
                <button type="button" onClick={named}>Done</button>
              </div>
              <p>Your trainer can see your name. Leave it empty to stay anonymous.</p>
            </div>
          ) : (
            <button type="button" className="wcf-as" onClick={() => setNaming(true)} title="Change your name">
              Answering as <b>{name || "Anonymous"}</b> <SquarePen size={18} />
            </button>
          )}
          <button type="submit" className="wcf-send" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
        </form>
      ) : <p className="pv-note" style={{ marginTop: 0 }}><Lock size={14} /> Answers closed</p>}
      {error && <p className="pv-error" role="alert">{error}</p>}
      {mine.length > 0 && (
        <div className="wcf-mine" aria-live="polite"><Check size={16} color="#16A34A" /> You sent {mine.map(t => <b key={t} dir="auto">{t}</b>)}</div>
      )}
      {(mine.length > 0 || !q.open) && words.length > 0 && <div className="wcf-cloud"><WordCloud words={words} kinds={q.kinds} smallest={11} /></div>}
    </div>
  )
}

// ─── The trainer's list of answers ───────────────────────────────────────────

interface Answer {
  key: string
  text: string
  n: number
  names: string[]
  unnamed: number
  hidden: boolean
}

const WCL_CSS = `
  .wcl-row { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 10px; }
  .wcl-row:hover { background: #F9FAFB; }
  .wcl-row.on { background: #FFF7ED; }
  .wcl-text { flex: 1; min-width: 0; font-size: 13px; line-height: 1.4; color: #6B7280; overflow-wrap: anywhere; }
  .wcl-text b { display: block; font-size: 16px; color: #111827; }
  .wcl-row.off b { color: #9CA3AF; text-decoration: line-through; }
  .wcl-none { padding: 18px 10px 22px; font-size: 14px; color: #6B7280; text-align: center; }
`
const LIST_MS = 400 // answers pouring in: asked for at most this often

export function CloudWords({ head, word, version, onHide }: {
  head: string
  /** The word clicked in the cloud */
  word: string | null
  /** Changes with every answer: the list is asked for again */
  version: string
  onHide: (word: string, off: boolean) => void
}) {
  const [list, setList] = useState<Answer[] | null>(null)
  const [failed, setFailed] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const clicked = useRef<HTMLDivElement>(null)
  const load = async () => {
    timer.current = undefined
    try {
      const res = await fetch(`${API_ORIGIN}/live-poll`, { cache: "no-store", headers: { Authorization: `Bearer ${getToken() || ""}` } })
      if (!res.ok) throw new Error(String(res.status))
      setList((await res.json())?.data?.words || [])
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  useEffect(() => { timer.current ??= setTimeout(load, list ? LIST_MS : 0) }, [version]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { clearTimeout(timer.current); timer.current = undefined }, [])
  const loaded = !!list
  useEffect(() => { clicked.current?.scrollIntoView({ block: "nearest" }) }, [word, loaded])

  const hide = (a: Answer) => {
    setList(l => l && l.map(x => (x.key === a.key ? { ...x, hidden: !a.hidden } : x)))
    onHide(a.key, !a.hidden)
  }
  return (
    <div className="lpw-list" role="dialog" aria-label="All answers">
      <style>{WCL_CSS}</style>
      <div className="lpw-list-head">{head}</div>
      {!list?.length && <div className="wcl-none">{list ? "No answers yet" : failed ? "The answers could not be loaded" : "Loading…"}</div>}
      {list?.map(a => {
        const on = a.key === word
        // Names only where some gave one: else everybody is anonymous
        const who = a.names.length ? [...a.names, ...(a.unnamed ? [`${a.unnamed} anonymous`] : [])].join(", ") : ""
        return (
          <div key={a.key} ref={on ? clicked : undefined} className={`wcl-row${on ? " on" : ""}${a.hidden ? " off" : ""}`}>
            <span className="wcl-text">
              <b dir="auto">{a.text}</b>
              {[a.hidden && "Off the screen", plural(a.n, "person", "people"), who].filter(Boolean).join(" · ")}
            </span>
            <button type="button" className="lpw-btn lpw-small" onClick={() => hide(a)}>
              {a.hidden ? <><Undo2 size={14} /> Put back</> : <><EyeOff size={14} /> Take off</>}
            </button>
          </div>
        )
      })}
    </div>
  )
}
