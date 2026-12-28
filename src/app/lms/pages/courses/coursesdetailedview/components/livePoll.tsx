"use client"

// Live poll: the poll questions of a slide (page, video moment; "Create Poll",
// slidePolls.ts) voted on from phones in class, like Slido.
//   • The trainer's viewer opens LivePollWindow on going on from the slide, or
//     from its Live poll badge: the question with its votes on the left, the QR
//     code on the right. With several questions, Next question or the Questions
//     list changes the one on show.
//   • A question may be a word cloud ("Create Word Cloud", wordCloud.tsx): the
//     phones send words instead of votes, and the window shows them as a cloud.
//   • Anyone in the room scans the QR and votes on /poll/<code>, without signing
//     in (PollVote). Only how many people are there and how many picked each
//     option is kept, no names.
//   • The students' LMS pages show nothing of it. What pops up there are the
//     slide's MCQs. The server side is utils/livePoll.js; one code per trainer,
//     so a phone keeps its page open for every next question of the class.
import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import QRCode from "qrcode"
import { BarChart3, Check, ChevronRight, Cloud, ListChecks, Lock, MessageCircle, Users, X } from "lucide-react"
import { getSocket, syncSocketAuth } from "@/apiServices/socketClient"
import { API_ORIGIN } from "@/lib/apiBase"
import { getToken } from "@/lib/session"
import { mcqText } from "./mcqText"
import type { CloudWord } from "./cloudLayout"
import { CloudAnswer, CloudWords, Typing, WordCloud } from "./wordCloud"

// ─── What goes to the poll ───────────────────────────────────────────────────

export interface PollQuestion {
  /** Answered with words: no options */
  kind?: "cloud"
  key: string
  title: string
  options: { text: string; image?: string }[]
  correct: number[]
}

export interface PollPublic {
  kind?: "cloud"
  key: string
  label: string
  number: number
  total: number
  title: string
  options: { text: string; image?: string }[]
  open: boolean
  revealed: boolean
  correct: number[]
  votes: number[]
  voted: number
  /** This phone's own vote (null: none yet) or words, when asked for one phone. */
  mine?: number | string[] | null
  /** A word cloud's words, the ones most people sent first; how many answers there are, from how many people; how many are typing */
  words?: CloudWord[]
  /** How many different words: more than `words` has when there are very many */
  kinds?: number
  answers?: number
  people?: number
  typing?: number
}

export interface PollState {
  code: string
  here: number
  question: PollPublic | null
  gone?: boolean
}

// An option's text: saved as text, as HTML, or (old saves) as one character per key
const optionText = (o: any): string => {
  if (typeof o === "string") return mcqText(o)
  if (typeof o?.text === "string") return mcqText(o.text)
  return Object.entries(o || {})
    .filter(([k]) => !isNaN(Number(k)))
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, v]) => String(v))
    .join("")
}

/** The saved poll of one slide / page / moment, as the poll window takes it. */
export function pollQuestionsOf(mcqs: any[], fileId: string, place: number): PollQuestion[] {
  return mcqs
    .map((q, i) => {
      const inner = q?.mcqQuestion || q || {}
      const raw: any[] = inner.options || inner.mcqQuestionOptions || q?.options || []
      return {
        ...(q?.kind === "cloud" ? { kind: "cloud" as const } : {}),
        key: `${fileId}:${place}:${q?._id || q?.id || i}`,
        title: mcqText(inner.questionTitle || inner.mcqQuestionTitle || q?.questionTitle || inner.title || ""),
        options: raw.map(o => ({ text: optionText(o), ...(typeof o?.imageUrl === "string" && o.imageUrl ? { image: o.imageUrl } : {}) })),
        correct: raw.map((o, j) => (o?.isCorrect ? j : -1)).filter(j => j >= 0),
      }
    })
    .filter(q => (q.kind === "cloud" ? q.title : q.options.length >= 2))
}

const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`
const letter = (i: number) => String.fromCharCode(65 + i)
const percent = (votes: number[], i: number) => {
  const total = votes.reduce((a, b) => a + b, 0)
  return total ? Math.round((votes[i] / total) * 100) : 0
}

/**
 * Where the poll's layers go: the fullscreen viewer, else the page. (A pager bar
 * with a blur would otherwise hold a fixed layer inside itself.)
 */
export function useLayerRoot() {
  const [root, setRoot] = useState<Element | null>(null)
  useEffect(() => {
    const pick = () => setRoot(document.fullscreenElement || document.body)
    pick()
    document.addEventListener("fullscreenchange", pick)
    return () => document.removeEventListener("fullscreenchange", pick)
  }, [])
  return root
}

// ─── A phone on the poll ─────────────────────────────

/** This browser's id on polls: a random one, kept, never a name. */
export function pollDevice(): string {
  const KEY = "lms_poll_device"
  try {
    let id = localStorage.getItem(KEY)
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      const bytes = new Uint8Array(16)
      crypto.getRandomValues(bytes)
      id = Array.from(bytes, b => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[b % 62]).join("")
      localStorage.setItem(KEY, id)
    }
    return id
  } catch {
    return `t${Math.random().toString(36).slice(2, 14)}`
  }
}

const HERE_MS = 30 * 1000 // say "still here" this often
const ASK_MS = 8 * 1000 // no live connection: ask this often
const TYPING_MS = 2 * 1000 // say "typing" this often (Server: 4 s without it is over)

/**
 * The poll as this phone sees it, live. `state` null: still joining; `missing`:
 * no poll has this code (yet).
 */
export function usePollRoom(code: string | null, device: string | null) {
  const [state, setState] = useState<PollState | null>(null)
  const [missing, setMissing] = useState(false)
  // This phone's own votes and words, by question: a room-wide push carries no
  // "mine", and a question may be shown again later
  const own = useRef(new Map<string, PollPublic["mine"]>())
  const take = useRef<(d: PollState) => void>(() => {})
  take.current = d => {
    if (!d || d.code !== code) return
    if (d.gone) { setMissing(true); return }
    setMissing(false)
    const q = d.question
    if (q && q.mine !== undefined) own.current.set(q.key, q.mine)
    else if (q) q.mine = own.current.get(q.key) ?? null
    setState(d)
  }
  useEffect(() => {
    if (!code) return
    let ended = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const socket = getSocket()
    const ask = async () => {
      clearTimeout(timer)
      try {
        const res = await fetch(`${API_ORIGIN}/live-poll/${code}?device=${encodeURIComponent(device || "")}`, { cache: "no-store" })
        if (res.status === 404) { if (!ended) setMissing(true) }
        else if (res.ok) take.current((await res.json()).data)
      } catch { /* asked again below */ }
      if (!ended) timer = setTimeout(ask, socket.connected ? HERE_MS : ASK_MS)
    }
    const join = () => socket.emit("poll:join", { code, ...(device ? { device } : {}) })
    const onState = (d: PollState) => take.current(d)
    socket.on("poll:state", onState)
    socket.on("connect", join)
    if (socket.connected) join()
    ask()
    const here = setInterval(() => { if (socket.connected) join() }, HERE_MS)
    return () => {
      ended = true
      clearTimeout(timer)
      clearInterval(here)
      socket.off("poll:state", onState)
      socket.off("connect", join)
      socket.emit("poll:leave", code)
    }
  }, [code, device])

  // Answers with why it didn't go through, or null
  const post = async (what: "vote" | "word", said: object): Promise<string | null> => {
    if (!code || !device) return "Open the poll page again"
    try {
      const res = await fetch(`${API_ORIGIN}/live-poll/${code}/${what}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device, ...said }),
      })
      const body = await res.json().catch(() => null)
      if (body?.data) take.current(body.data)
      return res.ok ? null : body?.message?.[0]?.value || `Your ${what} didn't go through. Try again`
    } catch {
      return "No connection. Try again"
    }
  }
  const vote = (key: string, option: number) => {
    // Shown at once; the server's answer follows
    if (code && device) {
      own.current.set(key, option)
      setState(s => (s?.question?.key === key ? { ...s, question: { ...s.question, mine: option } } : s))
    }
    return post("vote", { key, option })
  }
  const say = (key: string, text: string, name: string) => post("word", { key, text, name })
  // The trainer's window shows how many are typing
  const typedAt = useRef(0)
  const typing = () => {
    const socket = getSocket()
    if (!code || !device || !socket.connected || Date.now() - typedAt.current < TYPING_MS) return
    typedAt.current = Date.now()
    socket.emit("poll:typing", { code, device })
  }
  return { state, missing, vote, say, typing }
}
export type PollRoom = ReturnType<typeof usePollRoom>

const PV_CSS = `
  .pv { font-family: inherit; color: #111827; }
  .pv-label { font-size: 12px; font-weight: 600; color: #6B7280; margin: 0 0 6px; }
  .pv-title { font-size: 18px; font-weight: 700; line-height: 1.45; margin: 0 0 16px; white-space: pre-line; overflow-wrap: anywhere; }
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
  .pv-opt.mine .pv-letter { background: #F97316; color: #fff; }
  .pv-opt.right .pv-letter { background: #22C55E; color: #fff; }
  .pv-text { position: relative; flex: 1; line-height: 1.45; overflow-wrap: anywhere; }
  .pv-text img { display: block; max-width: 100%; max-height: 140px; border-radius: 8px; margin-top: 6px; }
  .pv-pct { position: relative; font-weight: 700; font-size: 14px; color: #374151; }
  .pv-note { display: flex; align-items: center; gap: 7px; margin-top: 14px; font-size: 13px; color: #4B5563; }
  .pv-error { margin-top: 12px; font-size: 13px; color: #B91C1C; }
  .pv-wait { text-align: center; padding: 34px 10px; color: #4B5563; }
  .pv-wait b { display: block; font-size: 17px; color: #111827; margin: 14px 0 4px; }
  .pv-dots { display: inline-flex; gap: 6px; }
  .pv-dots i { width: 9px; height: 9px; border-radius: 50%; background: #F97316; animation: pv-dot 1.2s infinite ease-in-out; }
  .pv-dots i:nth-child(2) { animation-delay: .15s } .pv-dots i:nth-child(3) { animation-delay: .3s }
  @keyframes pv-dot { 0%, 80%, 100% { opacity: .25; transform: scale(.8) } 40% { opacity: 1; transform: scale(1) } }
`

/** The vote: the question on show, its options, and the votes once you voted (a word cloud: its field for a word). */
export function PollVote({ room, waitingText = "Keep this page open" }: { room: PollRoom; waitingText?: string }) {
  const { state, vote } = room
  const q = state?.question
  const [error, setError] = useState<string | null>(null)
  useEffect(() => setError(null), [q?.key])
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
  if (q.kind === "cloud") return <div className="pv"><style>{PV_CSS}</style><CloudAnswer key={q.key} room={room} q={q} /></div>
  const voted = q.mine !== null && q.mine !== undefined
  const showVotes = voted || !q.open
  return (
    <div className="pv">
      <style>{PV_CSS}</style>
      <p className="pv-label">{[q.label, q.total > 1 && `Question ${q.number} of ${q.total}`].filter(Boolean).join(" · ")}</p>
      <p className="pv-title">{q.title || "Pick one"}</p>
      <div className="pv-opts" role="radiogroup" aria-label="Options">
        {q.options.map((o, i) => {
          const right = q.revealed && q.correct.includes(i)
          const pct = percent(q.votes, i)
          return (
            <button key={i} type="button" role="radio" aria-checked={q.mine === i} disabled={!q.open}
              className={`pv-opt${q.mine === i ? " mine" : ""}${right ? " right" : ""}`}
              onClick={async () => setError(await vote(q.key, i))}>
              {showVotes && <span className="pv-fill" style={{ width: `${pct}%` }} />}
              <span className="pv-letter">{right ? <Check size={15} /> : letter(i)}</span>
              <span className="pv-text">{o.text}{o.image && <img src={o.image} alt="" />}</span>
              {showVotes && <span className="pv-pct">{pct}%</span>}
            </button>
          )
        })}
      </div>
      {error ? <p className="pv-error">{error}</p>
        : !q.open ? <p className="pv-note"><Lock size={14} /> Voting closed</p>
        : voted && <p className="pv-note"><Check size={15} color="#16A34A" /> Your vote is in. Tap another option to change it.</p>}
    </div>
  )
}

// ─── The trainer's poll window ───────────────────────────────────────────────

const CODE_KEY = "lms_live_poll_code"
const SAY_MS = 30 * 1000 // tell the server again: after a restart the poll comes back

const sendPoll = (body: object, keepalive = false) =>
  fetch(`${API_ORIGIN}/live-poll`, {
    method: "PUT",
    keepalive,
    cache: "no-store",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() || ""}` },
    body: JSON.stringify(body),
  })

/** Also the Live MCQ window (file-report/LiveMcq.tsx) */
export const LPW_CSS = `
  .lpw { position: fixed; inset: 0; z-index: 3000; display: flex; flex-direction: column; background: #F5F6F8; color: #111827; font-family: inherit; }
  .lpw-top { height: 60px; flex-shrink: 0; display: flex; align-items: center; gap: 12px; padding: 0 18px; background: #fff; border-bottom: 1px solid #E5E7EB; }
  .lpw-live { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700; }
  .lpw-live i { width: 9px; height: 9px; border-radius: 50%; background: #22C55E; box-shadow: 0 0 0 4px rgba(34,197,94,.18); }
  .lpw-where { font-size: 14px; color: #6B7280; }
  .lpw-gap { flex: 1; }
  .lpw-here { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px; border-radius: 10px; background: #F3F4F6; font-size: 15px; font-weight: 700; color: #374151; }
  .lpw-btn { display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 0 14px; border-radius: 10px; border: 1px solid #E5E7EB; background: #fff;
    color: #111827; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; white-space: nowrap; }
  .lpw-btn:hover { background: #F9FAFB; }
  .lpw-btn.on { border-color: #FDBA74; background: #FFF7ED; color: #C2410C; }
  .lpw-btn.main { border-color: #EA580C; background: #EA580C; color: #fff; }
  .lpw-btn.main:hover { background: #C2410C; }
  .lpw-count { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: #F3F4F6; color: #374151; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; }
  .lpw-x { width: 36px; padding: 0; justify-content: center; }
  .lpw-body { flex: 1; min-height: 0; display: flex; gap: 22px; padding: 22px; }
  .lpw-join { width: clamp(260px, 30vw, 440px); flex-shrink: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
    background: #fff; border: 1px solid #E5E7EB; border-radius: 18px; padding: 22px; text-align: center; }
  .lpw-join img { width: 100%; max-width: min(360px, 46vh); aspect-ratio: 1; image-rendering: pixelated; }
  .lpw-join-head { font-size: clamp(20px, 2vw, 30px); font-weight: 800; order: -1; }
  .lpw-join-at { font-size: clamp(14px, 1.3vw, 18px); color: #4B5563; line-height: 1.4; overflow-wrap: anywhere; }
  .lpw-join-at b { color: #111827; }
  .lpw-code { font-size: clamp(26px, 2.8vw, 40px); font-weight: 800; letter-spacing: 1px; color: #111827; }
  .lpw-card { flex: 1; min-width: 0; display: flex; flex-direction: column; background: #fff; border: 1px solid #E5E7EB; border-radius: 18px; overflow: hidden; }
  .lpw-q { padding: 26px 30px 6px; overflow-y: auto; flex: 1; }
  .lpw-q-label { font-size: 14px; font-weight: 600; color: #6B7280; margin: 0 0 8px; }
  .lpw-q-title { font-size: clamp(20px, 2.2vw, 32px); font-weight: 800; line-height: 1.35; margin: 0 0 22px; white-space: pre-line; overflow-wrap: anywhere; }
  .lpw-opt { margin-bottom: 16px; }
  .lpw-opt-row { display: flex; align-items: center; gap: 12px; font-size: clamp(16px, 1.6vw, 22px); }
  .lpw-opt-row img { max-height: 70px; max-width: 160px; border-radius: 6px; }
  .lpw-opt-letter { flex-shrink: 0; width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #F3F4F6; font-size: 15px; font-weight: 800; color: #4B5563; }
  .lpw-opt.right .lpw-opt-letter { background: #22C55E; color: #fff; }
  .lpw-opt-text { flex: 1; line-height: 1.4; overflow-wrap: anywhere; }
  .lpw-opt-pct { font-weight: 800; min-width: 64px; text-align: right; }
  .lpw-opt-n { font-size: 14px; color: #6B7280; min-width: 56px; text-align: right; }
  .lpw-bar { height: 12px; border-radius: 999px; background: #F3F4F6; margin: 8px 0 0 46px; overflow: hidden; }
  .lpw-bar span { display: block; height: 100%; border-radius: 999px; background: #F97316; transition: width .6s cubic-bezier(.4,0,.2,1); }
  .lpw-opt.right .lpw-bar span { background: #22C55E; }
  .lpw-foot { flex-shrink: 0; display: flex; align-items: center; gap: 10px; padding: 14px 22px; border-top: 1px solid #F3F4F6; background: #FAFAFA; }
  .lpw-foot-n { font-size: 15px; font-weight: 600; color: #374151; display: flex; align-items: center; gap: 7px; }
  .lpw-list { position: absolute; top: 56px; right: 18px; z-index: 2; width: min(440px, calc(100vw - 36px)); max-height: calc(100vh - 90px); overflow-y: auto;
    background: #fff; border: 1px solid #E5E7EB; border-radius: 14px; box-shadow: 0 18px 44px rgba(17,24,39,.16); padding: 8px; }
  .lpw-list-head { padding: 8px 10px 10px; font-size: 12px; font-weight: 700; color: #6B7280; text-transform: uppercase; letter-spacing: .4px; }
  .lpw-row { display: flex; align-items: flex-start; gap: 10px; padding: 10px; border-radius: 10px; }
  .lpw-row:hover { background: #F9FAFB; }
  .lpw-row-n { flex-shrink: 0; width: 26px; height: 26px; border-radius: 50%; background: #F3F4F6; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; color: #4B5563; }
  .lpw-row.live .lpw-row-n { background: #22C55E; color: #fff; }
  .lpw-row-text { flex: 1; min-width: 0; font-size: 14px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .lpw-row-side { flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
  .lpw-row-votes { font-size: 12px; color: #6B7280; }
  .lpw-now { height: 30px; display: inline-flex; align-items: center; font-size: 13px; font-weight: 700; color: #15803D; }
  .lpw-small { height: 30px; padding: 0 11px; font-size: 13px; border-radius: 8px; }
  .lpw-q.words { display: flex; flex-direction: column; padding-bottom: 22px; }
  .lpw-q.words .lpw-q-title { flex-shrink: 0; margin-bottom: 14px; }
  .lpw-q.words .wc { min-height: 220px; }
  @media (max-width: 760px) { .lpw-body { flex-direction: column; overflow-y: auto; } .lpw-join { width: auto; flex-direction: row; } .lpw-join img { max-width: 120px; } }
`

/** The trainer's poll window over the viewer. A question is on from the start. */
export function LivePollWindow({ fileId, label, questions, from = 0, onClose }: {
  fileId: string
  /** "Slide 12", "Page 4", "At 3:20" */
  label: string
  questions: PollQuestion[]
  /** The question it opens on (its place in the list) */
  from?: number
  onClose: () => void
}) {
  const [code, setCode] = useState<string | null>(() => {
    try { return localStorage.getItem(CODE_KEY) } catch { return null }
  })
  const [state, setState] = useState<PollState | null>(null)
  const [tallies, setTallies] = useState<Record<string, number>>({})
  const [live, setLive] = useState(from) // index of the question on show
  const [revealed, setRevealed] = useState(false)
  const [list, setList] = useState<"questions" | "words" | null>(null)
  const [word, setWord] = useState<string | null>(null) // of the word cloud, clicked
  const [lost, setLost] = useState(false)
  const [qr, setQr] = useState("")
  const want = useRef({ live, revealed })
  want.current = { live, revealed }
  const codeRef = useRef(code)
  codeRef.current = code
  // Keys go to the window, not to the slideshow frame behind it
  const box = useRef<HTMLDivElement>(null)
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current && box.current) { focused.current = true; box.current.focus() }
  })

  // What the window shows goes to the server: now, on every change, and every 30 s
  const say = useRef<(more?: object) => void>(() => {})
  say.current = async (more = {}) => {
    const { live: i, revealed: r } = want.current
    const q = questions[i]
    try {
      const res = await sendPoll({
        code: codeRef.current,
        question: q ? { kind: q.kind, key: q.key, fileId, label, number: i + 1, total: questions.length, title: q.title, options: q.options, correct: q.correct } : null,
        open: !r,
        reveal: r,
        ...more,
      })
      if (!res.ok) throw new Error(String(res.status))
      const { data } = await res.json()
      setLost(false)
      setState({ code: data.code, here: data.here, question: data.question })
      setTallies(data.tallies || {})
      // The server knows the code from here on. Asked before (a remembered code
      // after a restart, or a day later), it refused the live votes: ask again.
      const socket = syncSocketAuth()
      if (socket?.connected) socket.emit("poll:join", { code: data.code })
      if (data.code !== codeRef.current) {
        setCode(data.code)
        try { localStorage.setItem(CODE_KEY, data.code) } catch { /* only for after a restart */ }
      }
    } catch {
      setLost(true)
    }
  }
  const onShow = questions[live]?.key
  useEffect(() => { say.current() }, [onShow, revealed])
  useEffect(() => {
    const t = setInterval(() => say.current(), SAY_MS)
    return () => {
      clearInterval(t)
      // Closed: the phones wait for the next question
      if (codeRef.current) sendPoll({ code: codeRef.current, question: null }, true).catch(() => {})
    }
  }, [])

  // The votes, live
  useEffect(() => {
    if (!code) return
    const socket = syncSocketAuth()
    if (!socket) return
    const onState = (d: PollState) => { if (d?.code === code && !d.gone) setState(d) }
    const join = () => socket.emit("poll:join", { code })
    socket.on("poll:state", onState)
    socket.on("connect", join)
    if (socket.connected) join()
    return () => {
      socket.off("poll:state", onState)
      socket.off("connect", join)
      socket.emit("poll:leave", code)
    }
  }, [code])

  const joinUrl = code && typeof window !== "undefined" ? `${window.location.origin}/poll/${code}` : ""
  const joinAt = typeof window !== "undefined" ? `${window.location.host}/poll` : "/poll"
  useEffect(() => {
    if (!joinUrl) return
    let gone = false
    QRCode.toDataURL(joinUrl, { errorCorrectionLevel: "M", margin: 1, width: 640, color: { dark: "#111827", light: "#FFFFFF" } })
      .then(url => { if (!gone) setQr(url) })
      .catch(() => setQr(""))
    return () => { gone = true }
  }, [joinUrl])

  // Esc closes the list, then the window
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      if (list) setList(null)
      else onClose()
    }
    document.addEventListener("keydown", onKey, true)
    return () => document.removeEventListener("keydown", onKey, true)
  }, [list, onClose])

  const here = state?.here ?? 0
  const show = (i: number) => {
    if (i !== live) setRevealed(false)
    setLive(i)
    setList(null)
  }
  const openWords = (key: string | null) => { setWord(key); setList("words") }
  const q = questions[live]
  const shown = state?.question && q && state.question.key === q.key ? state.question : null
  const votes = shown?.votes || (q ? q.options.map(() => 0) : [])
  const voted = shown?.voted ?? 0
  const cloud = q?.kind === "cloud"
  const answers = shown?.answers ?? 0
  const people = shown?.people ?? 0
  const qrImg = qr ? <img src={qr} alt={`QR code for ${joinUrl}`} /> : <div style={{ width: "100%", aspectRatio: "1", background: "#F3F4F6", borderRadius: 12 }} />
  const root = useLayerRoot()
  if (!root) return null

  return createPortal(
    <div ref={box} tabIndex={-1} className="lpw" role="dialog" aria-label="Live poll" onKeyDown={e => e.stopPropagation()} style={{ outline: "none" }}>
      <style>{LPW_CSS}</style>
      <div className="lpw-top">
        <span className="lpw-live"><i /> {cloud ? "Word cloud" : "Live poll"}</span>
        <span className="lpw-where">{label}</span>
        {lost && <span className="lpw-where" style={{ color: "#B91C1C" }}>· No connection, trying again</span>}
        <span className="lpw-gap" />
        <span className="lpw-here" title="People on the vote page"><Users size={17} /> {here}</span>
        {cloud && (
          <button type="button" className={`lpw-btn${list === "words" ? " on" : ""}`} onClick={() => (list === "words" ? setList(null) : openWords(null))} aria-expanded={list === "words"}>
            <MessageCircle size={17} /> Answers <span className="lpw-count">{answers}</span>
          </button>
        )}
        {questions.length > 1 && (
          <button type="button" className={`lpw-btn${list === "questions" ? " on" : ""}`} onClick={() => setList(l => (l === "questions" ? null : "questions"))} aria-expanded={list === "questions"}>
            <ListChecks size={17} /> Questions <span className="lpw-count">{questions.length}</span>
          </button>
        )}
        <button type="button" className="lpw-btn lpw-x" onClick={onClose} aria-label="Close the poll" title="Close the poll"><X size={18} /></button>
      </div>

      {list === "words" && cloud && (
        <CloudWords head={`${label} · Answers`} word={word} version={JSON.stringify([q.key, answers, shown?.words])}
          onHide={(w, off) => say.current({ hide: { word: w, off } })} />
      )}
      {list === "questions" && (
        <div className="lpw-list" role="menu">
          <div className="lpw-list-head">{label} · Questions</div>
          {questions.map((item, i) => {
            const words = item.kind === "cloud"
            const n = live === i ? (words ? answers : voted) : tallies[item.key] || 0
            return (
              <div key={item.key} className={`lpw-row${live === i ? " live" : ""}`}>
                <span className="lpw-row-n">{i + 1}</span>
                <span className="lpw-row-text">
                  {words && <Cloud size={15} color="#EA580C" style={{ display: "inline", marginRight: 6, verticalAlign: "-2px" }} aria-label="Word cloud" />}
                  {item.title || "Untitled question"}
                </span>
                <span className="lpw-row-side">
                  {live === i
                    ? <span className="lpw-now">On now</span>
                    : <button type="button" className="lpw-btn lpw-small" onClick={() => show(i)}>Show</button>}
                  {n > 0 && <span className="lpw-row-votes">{n} {words ? "answer" : "vote"}{n === 1 ? "" : "s"}</span>}
                </span>
              </div>
            )
          })}
        </div>
      )}

      <div className="lpw-body">
        {q && (
          <>
            <div className="lpw-card">
              <div className={`lpw-q${cloud ? " words" : ""}`}>
                {questions.length > 1 && <p className="lpw-q-label">Question {live + 1} of {questions.length}</p>}
                <p className="lpw-q-title">{q.title || "Untitled question"}</p>
                {cloud && <WordCloud key={q.key} words={shown?.words || []} kinds={shown?.kinds} onWord={openWords} onMore={() => openWords(null)} />}
                {q.options.map((o, i) => {
                  const pct = percent(votes, i)
                  const right = revealed && q.correct.includes(i)
                  return (
                    <div key={i} className={`lpw-opt${right ? " right" : ""}`}>
                      <div className="lpw-opt-row">
                        <span className="lpw-opt-letter">{right ? <Check size={17} /> : letter(i)}</span>
                        <span className="lpw-opt-text">{o.text}</span>
                        {o.image && <img src={o.image} alt="" />}
                        <span className="lpw-opt-pct">{pct}%</span>
                        <span className="lpw-opt-n">{votes[i] || 0}</span>
                      </div>
                      <div className="lpw-bar"><span style={{ width: `${pct}%` }} /></div>
                    </div>
                  )
                })}
              </div>
              <div className="lpw-foot">
                <span className="lpw-foot-n">
                  {revealed && <Lock size={15} />}
                  {cloud
                    ? <>{answers} {answers === 1 ? "answer" : "answers"} from {people} {people === 1 ? "person" : "people"}{revealed && " · Answers closed"}</>
                    : <>{voted} {voted === 1 ? "vote" : "votes"}{revealed && " · Voting closed"}</>}
                </span>
                {cloud && !revealed && <Typing n={shown?.typing} />}
                <span className="lpw-gap" />
                <button type="button" className={`lpw-btn${revealed ? " on" : ""}`} onClick={() => setRevealed(r => !r)}>
                  {q.correct.length ? (revealed ? "Hide answer" : "Show answer") : `${revealed ? "Open" : "Close"} ${cloud ? "answers" : "voting"}`}
                </button>
                {live < questions.length - 1
                  ? <button type="button" className="lpw-btn main" onClick={() => show(live + 1)}>Next question <ChevronRight size={16} /></button>
                  : <button type="button" className="lpw-btn main" onClick={onClose}>Done</button>}
              </div>
            </div>
            <div className="lpw-join">
              {qrImg}
              <div className="lpw-join-head">{cloud ? "Scan to answer" : "Scan to vote"}</div>
              <div className="lpw-join-at">or open <b>{joinAt}</b> and enter</div>
              <div className="lpw-code">{code ? spaced(code) : "··· ···"}</div>
            </div>
          </>
        )}
      </div>
    </div>,
    root,
  )
}
