"use client"

// A phone on a live poll, and what the server says of the question on show
// (Server: utils/livePoll.js).
import { useEffect, useRef, useState } from "react"
import { getSocket } from "@/apiServices/socketClient"
import { API_ORIGIN } from "@/lib/apiBase"
import type { CloudWord } from "../cloudLayout"
import type { PollKind } from "./pollKinds"

/** The question on show, as every screen gets it */
export interface PollPublic {
  /** Left out: multiple choice */
  kind?: PollKind
  key: string
  label: string
  number: number
  total: number
  title: string
  image?: string
  /** What there is to pick; ranking and matching: mixed */
  options: { text: string; image?: string }[]
  /** Matching: what an option is put beside */
  lefts?: string[]
  open: boolean
  revealed: boolean
  /** How many phones answered it */
  voted: number
  /** How many picked each option */
  votes: number[]
  /** Ranking: each option's place on average, 0 = no answer yet */
  places?: number[]
  /** Matching: per left item, how many put each option there */
  matched?: number[][]

  // Typed answers: how many, from how many people, how many different ones; how many
  // are typing. `rev` goes up with each change
  answers?: number
  people?: number
  kinds?: number
  typing?: number
  rev?: number
  /** Word cloud: the words most people sent */
  words?: CloudWord[]
  /** Numbers: how many fell in each step; null: and all below, and all above */
  columns?: { from: number | null; to: number | null; n: number }[]
  lowest?: number
  highest?: number
  average?: number
  /** Ideas and questions, the most liked first */
  posts?: { id: number; text: string; n: number }[]

  // Once the trainer shows the answer
  /** Options; ranking and matching: the one at each place, for each left item */
  correct: number[]
  answer?: number | null
  tolerance?: number
  expected?: string
  /** How many had it */
  right?: number
  why?: string

  /** This phone's own answer: its option(s), text or words; of ideas and questions
   *  the ones it sent and likes. null: none yet */
  mine?: number | number[] | string | string[] | { sent: number[]; liked: number[] } | null
}

export interface PollState {
  code: string
  here: number
  question: PollPublic | null
  gone?: boolean
}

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
  // This phone's own answers, by question: a room-wide push carries no "mine", and
  // a question may be shown again later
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
  const post = async (what: "vote" | "word" | "like", said: object): Promise<string | null> => {
    if (!code || !device) return "Open the poll page again"
    try {
      const res = await fetch(`${API_ORIGIN}/live-poll/${code}/${what}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device, ...said }),
      })
      const body = await res.json().catch(() => null)
      if (body?.data) take.current(body.data)
      return res.ok ? null : body?.message?.[0]?.value || "That didn't go through. Try again"
    } catch {
      return "No connection. Try again"
    }
  }
  // Shown at once; the server's answer follows. Without one, it is as before
  const atOnce = async (key: string, mine: PollPublic["mine"], change: (q: PollPublic) => PollPublic, go: () => Promise<string | null>) => {
    if (!code || !device) return go()
    const before = own.current.get(key) ?? null
    const set = (m: PollPublic["mine"], by = (q: PollPublic) => q) => {
      own.current.set(key, m)
      setState(s => (s?.question?.key === key ? { ...s, question: { ...by(s.question), mine: m } } : s))
    }
    set(mine, change)
    const why = await go()
    if (why && own.current.get(key) === mine) set(before)
    return why
  }
  /** Options picked with one tap, or a list of them */
  const vote = (key: string, answer: number | number[]) => {
    const go = () => post("vote", { key, option: answer })
    return typeof answer === "number" ? atOnce(key, answer, q => q, go) : go()
  }
  const say = (key: string, text: string, name: string) => post("word", { key, text, name })
  const like = (key: string, id: number, on: boolean) => {
    const mine = own.current.get(key) as { sent: number[]; liked: number[] } | null | undefined
    const liked = (mine?.liked || []).filter(l => l !== id)
    return atOnce(key, { sent: mine?.sent || [], liked: on ? [...liked, id] : liked },
      q => ({ ...q, posts: q.posts?.map(p => (p.id === id ? { ...p, n: p.n + (on ? 1 : -1) } : p)) }),
      () => post("like", { key, id, on }))
  }
  // The trainer's window shows how many are typing
  const typedAt = useRef(0)
  const typing = () => {
    const socket = getSocket()
    if (!code || !device || !socket.connected || Date.now() - typedAt.current < TYPING_MS) return
    typedAt.current = Date.now()
    socket.emit("poll:typing", { code, device })
  }
  return { state, missing, device, vote, say, like, typing }
}
export type PollRoom = ReturnType<typeof usePollRoom>
