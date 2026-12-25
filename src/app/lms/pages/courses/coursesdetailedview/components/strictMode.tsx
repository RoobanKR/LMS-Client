"use client"

// Strict mode in the viewers (Course Setup › Resource Type › PPT / PDF / Word /
// Video › Strict mode). In class the students are on the trainer's own slide or
// page, forward and back, and can't play a video past the second the trainer
// has reached:
//   • A trainer's viewer tells the server where it is (useStrictClass) and has
//     the switch (StrictSwitch). Switched off, the students can open everything.
//   • A student's viewer hears where the class is (useStrictLimit), stays there
//     (useStayWithClass) and says so (StrictChip; useStrictNotice when they
//     try to go elsewhere).
// Closing slides or pages asks the trainer first (strictCloseAsk): the students
// can open the file up to that slide until the next class.
// Off in Course Setup, nothing runs and nothing shows. The rules — whose class
// a student is in, how far it is — are the server's (utils/strictMode.js).
import React, { useCallback, useEffect, useRef, useState } from "react"
import { Lock } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { syncSocketAuth } from "@/apiServices/socketClient"
import { API_ORIGIN } from "@/lib/apiBase"
import { getToken } from "@/lib/session"
import { clock } from "./slide-exercise/slideExercises"

export type StrictKind = "ppt" | "pdf" | "word" | "video"

/** Strict mode is on for this type in the course's settings. */
export const strictOn = (resourcesType: any, kind: StrictKind): boolean => {
  const type = resourcesType?.iDo?.[kind]
  return type?.enabled === true && type?.strictMode === true
}

interface StrictFile {
  /** Strict mode is on for this type in Course Setup, and this viewer takes part. */
  enabled: boolean
  courseId?: string
  fileId?: string
  kind: StrictKind
}

const send = ({ courseId = "", fileId = "", kind }: StrictFile, init?: RequestInit) =>
  fetch(`${API_ORIGIN}/strict-mode/${encodeURIComponent(fileId)}?courseId=${encodeURIComponent(courseId)}&kind=${kind}`, {
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() || ""}` },
  })

// ─── Trainer ─────────────────────────────────────────────────────────────────

const BEAT_MS = 20 * 1000 // nothing new: the file is still open
const RETRY_MS = 5 * 1000
const MOVE_MS = 150 // Next pressed quickly: only where it ends
const PLAY_MS = 4 * 1000 // a video that plays on

export interface StrictClass {
  on: boolean
  /** Where this viewer is. */
  place: number
  /** A video: how far the students may go; null until the server has answered. */
  limit: number | null
  /** The slide or page the students are on: another trainer's when that one leads. */
  classAt: number | null
  /** `limit` is the server's answer for this place, not for the one before it. */
  settled: boolean
  /** What the students could open already before this class (closed there earlier). */
  opened: number
  /** The server didn't answer last time. */
  lost: boolean
  turn: (on: boolean) => void
  /** The trainer said Yes to strictCloseAsk: call before closing the file. */
  closing: () => void
}

/**
 * A trainer's viewer. `place`: the slide, page or second on show; null while
 * there is none (still loading, or a viewer that can't tell). `quiz`: the Live MCQ
 * window of this slide is open (file-report/LiveMcq.tsx), so the class gets its
 * questions now. Null = no switch.
 */
export function useStrictClass(file: StrictFile, place: number | null, playing = false, quiz = false): StrictClass | null {
  const { courseId, fileId, kind } = file
  const open = file.enabled && !!courseId && !!fileId && place !== null
  const [state, setState] = useState<(Pick<StrictClass, "on" | "limit" | "classAt" | "opened" | "lost"> & { toldPlace?: number }) | null>(null)
  const here = useRef({ place: 0, playing: false, quiz: false })
  here.current = { place: place ?? 0, playing, quiz }
  const session = useRef<{ moved: () => void; turn: (on: boolean) => void } | null>(null)
  const closed = useRef(false)

  useEffect(() => {
    if (!open) return
    const target: StrictFile = { enabled: true, courseId, fileId, kind }
    const tab = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
    let ended = false
    let flight: Promise<void> | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let told: { place: number; playing: boolean; quiz: boolean } | null = null // what the server knows
    let was: { on: boolean; limit: number } | undefined // …and what it said
    let turned: boolean | undefined // the switch was used, not told yet
    closed.current = false

    const put = (body: object, keepalive = false) => send(target, { method: "PUT", keepalive, body: JSON.stringify({ tab, ...body }) })
    const heard = (d: { on: boolean; limit: number; place?: number; opened?: number }) => {
      was = { on: d.on, limit: d.limit }
      if (turned === undefined) setState(s => ({ on: d.on, limit: d.limit, classAt: d.place ?? null, opened: d.opened ?? s?.opened ?? 0, lost: false, toldPlace: told?.place }))
    }
    const stop = () => { ended = true; clearTimeout(timer); setState(null) }
    const hasMoved = () => told?.place !== here.current.place || told?.playing !== here.current.playing || told?.quiz !== here.current.quiz

    // One report at a time, so they can't overtake each other
    const report = () => {
      if (ended || flight) return
      clearTimeout(timer)
      const now = { ...here.current }, on = turned
      const beat = !hasMoved() && on === undefined
      turned = undefined
      let next = BEAT_MS
      flight = put({ position: now.place, playing: now.playing, quiz: now.quiz, beat, on, was })
        .then(async res => {
          // Not a trainer, or a server without strict mode: no switch here
          if ([400, 403, 404].includes(res.status)) return stop()
          if (!res.ok) throw new Error(String(res.status))
          const { data } = await res.json()
          if (!data.enabled) return stop() // off in Course Setup by now
          told = now
          if (!ended) heard(data)
        })
        .catch(() => {
          if (turned === undefined) turned = on
          told = null
          next = RETRY_MS
          if (!ended) setState(s => s && { ...s, lost: true })
        })
        .finally(() => {
          flight = null
          if (!ended) timer = setTimeout(report, next === BEAT_MS && (turned !== undefined || hasMoved()) ? 0 : next)
        })
    }
    const leave = () => { put({ leave: true, closed: closed.current, position: here.current.place }, true).catch(() => {}) }

    // Someone else used the switch, or leads the class too
    const socket = syncSocketAuth()
    const onPush = (d: { fileId: string; on: boolean; limit: number; place?: number; opened?: number }) => {
      if (String(d?.fileId) === String(fileId) && !flight && !ended) heard(d)
    }
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) { told = null; report() } }
    socket?.on("strict:trainer", onPush)
    window.addEventListener("pagehide", leave)
    window.addEventListener("pageshow", onShow)

    session.current = {
      moved: () => { if (hasMoved()) report() },
      turn: on => { turned = on; setState(s => s && { ...s, on }); report() },
    }
    setState({ on: true, limit: null, classAt: null, opened: 0, lost: false })
    report()
    return () => {
      const last = flight
      const wasEnded = ended
      ended = true
      clearTimeout(timer)
      session.current = null
      socket?.off("strict:trainer", onPush)
      window.removeEventListener("pagehide", leave)
      window.removeEventListener("pageshow", onShow)
      setState(null)
      if (last) last.then(leave)
      else if (!wasEnded) leave()
    }
  }, [open, courseId, fileId, kind])

  const lastMove = useRef({ place: 0, playing: false, at: 0 })
  useEffect(() => {
    if (!open || place === null) return
    const last = lastMove.current, since = Date.now() - last.at
    if (kind === "video" && playing && last.playing && since < PLAY_MS && Math.abs(place - last.place - since / 1000) < 3) return
    const t = setTimeout(() => {
      lastMove.current = { place, playing, at: Date.now() }
      session.current?.moved()
    }, MOVE_MS)
    return () => clearTimeout(t)
  }, [open, kind, place, playing])

  useEffect(() => { session.current?.moved() }, [quiz])

  return state && {
    on: state.on, limit: state.limit, classAt: state.classAt, opened: state.opened, lost: state.lost, place: place ?? 0,
    // A playing video tells its place every few seconds only
    settled: Math.abs((place ?? 0) - (state.toldPlace ?? Infinity)) <= (kind === "video" ? 15 : 0),
    turn: on => session.current?.turn(on),
    closing: () => { closed.current = true },
  }
}

/** "slide 10", "page 4", "12:40" */
const placeText = (kind: StrictKind, n: number) => (kind === "video" ? clock(n) : `${kind === "ppt" ? "slide" : "page"} ${n}`)

/** The class is with another trainer who has the file open. */
const ledElsewhere = ({ settled, classAt, place }: StrictClass) => settled && classAt !== null && classAt !== place

/**
 * What to ask the trainer before closing slides or pages with strict mode on:
 * up to where the students can open the file from then on. Null = nothing to ask.
 */
export function strictCloseAsk(strict: StrictClass | null, kind: "ppt" | "pdf" | "word", total: number): { title: string; text: React.ReactNode } | null {
  if (!strict?.on || !total || ledElsewhere(strict)) return null
  const word = kind === "ppt" ? "slide" : "page"
  const Word = kind === "ppt" ? "Slide" : "Page"
  const upTo = Math.min(total, Math.max(strict.place, strict.opened))
  const rest = upTo + 1 === total ? `${Word} ${total} stays` : `${Word}s ${upTo + 1} to ${total} stay`
  return {
    title: `Close at ${word} ${strict.place}?`,
    text: upTo >= total ? <>Strict mode is on. This file has been shown to the end, so students can open <b>all {total} {word}s</b>.</> : (
      <>
        Strict mode is on. After you close, students can open <b>{upTo === 1 ? `only ${word} 1` : `${word}s 1 to ${upTo}`}</b>
        {upTo > strict.place && <> (an earlier class reached {word} {upTo})</>}.{" "}
        {rest} locked until shown in class.
        <br /><br />To let students open the whole file, press No and turn Strict mode off first.
      </>
    ),
  }
}

/** The trainer's switch, beside "Teacher Mode". */
export function StrictSwitch({ strict, kind, className = "vb-btn" }: { strict: StrictClass | null; kind: StrictKind; className?: string }) {
  if (!strict) return null
  const { on, place, limit, classAt, settled, lost, turn } = strict
  const video = kind === "video"
  // A video the trainer went back in: what the class has seen stays open
  const further = video && limit !== null && limit > place ? placeText(kind, limit) : null
  const elsewhere = !video && classAt !== null && ledElsewhere(strict) ? placeText(kind, classAt) : null
  const title = lost ? "No connection — trying again"
    : !on ? "Off: students can open the whole file"
    : elsewhere ? `Students are on ${elsewhere}, with the trainer who opened this file first. Switch off and on to bring them to you`
    : !video ? `Students stay on your ${kind === "ppt" ? "slide" : "page"}`
    : limit === null ? "Students can't go ahead of you"
    : further ? `Students can go up to ${further}, the furthest you were. Switch off and on to start from here`
    : `Students can't go past ${placeText(kind, limit)}`
  return (
    <label className={className} title={title}>
      <Switch
        checked={on}
        onCheckedChange={turn}
        aria-label="Strict mode"
        className="data-[state=checked]:bg-orange-600 data-[state=unchecked]:bg-gray-300"
        // Space should turn the slide again, not this switch
        onClick={e => { if (e.detail) e.currentTarget.blur() }}
      />
      <span className="vb-label">Strict mode{on && !lost && settled && further && ` · up to ${further}`}{on && !lost && elsewhere && ` · class on ${elsewhere}`}</span>
    </label>
  )
}

// ─── Student ─────────────────────────────────────────────────────────────────

// Changes are pushed; this is for one that got lost, and to stay on the list
const ASK_MS = 40 * 1000
const ASK_OFFLINE_MS = 5 * 1000 // no live connection: ask instead

export interface StrictHold {
  /** A video: how far it may be played. */
  limit: number
  /** The slide or page the class is on (classPlace). */
  place?: number
  /** The trainer has this slide's Live MCQ window open: its questions come up now. */
  quiz?: number
  /** No class now: the last one was closed at slide or page `limit` (closedPlace). */
  closed?: boolean
  /** A video: the class is watching on from `limit`, since `heardAt` (performance.now()). */
  playing: boolean
  heardAt: number
}

/** A student's viewer: where the class is, or was closed; null = everything is open. */
export function useStrictLimit({ enabled, courseId, fileId, kind }: StrictFile): StrictHold | null {
  const [hold, setHold] = useState<StrictHold | null>(null)
  useEffect(() => {
    if (!enabled || !courseId || !fileId) return
    const target: StrictFile = { enabled, courseId, fileId, kind }
    const socket = syncSocketAuth()
    let ended = false
    let newest = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const take = (d: { held: boolean; limit?: number; place?: number; quiz?: number; closed?: boolean; playing?: boolean; at: number }) => {
      if (ended || d.at < newest) return // an older answer that came late
      newest = d.at
      setHold(d.held ? { limit: d.limit ?? 0, place: d.place, quiz: d.quiz, closed: !!d.closed, playing: !!d.playing, heardAt: performance.now() } : null)
    }
    const ask = async () => {
      clearTimeout(timer)
      try {
        const res = await send(target)
        if (res.ok) take((await res.json()).data)
      } catch { /* asked again below */ }
      if (!ended) {
        clearTimeout(timer)
        timer = setTimeout(ask, socket?.connected ? ASK_MS : ASK_OFFLINE_MS)
      }
    }
    const onPush = (d: { fileId: string; held: boolean; limit?: number; place?: number; quiz?: number; closed?: boolean; playing?: boolean; at: number }) => {
      if (String(d?.fileId) === String(fileId)) take(d)
    }
    ask()
    socket?.on("strict:student", onPush)
    socket?.on("connect", ask)
    socket?.on("disconnect", ask)
    return () => {
      ended = true
      clearTimeout(timer)
      socket?.off("strict:student", onPush)
      socket?.off("connect", ask)
      socket?.off("disconnect", ask)
      setHold(null)
    }
  }, [enabled, courseId, fileId, kind])
  return hold
}

/** The slide or page a held student is on: the trainer's (null = free). */
export const classPlace = (hold: StrictHold | null): number | null => (hold && !hold.closed ? hold.place ?? hold.limit : null)

/** The last slide or page a student can open between classes (null = no end but the file's). */
export const closedPlace = (hold: StrictHold | null, total: number): number | null =>
  hold?.closed && (!total || hold.limit < total) ? hold.limit : null

/**
 * Keeps a student's viewer on the trainer's slide or page (`at`; null = free, or
 * the file isn't open yet). Let go of, the student goes on from there, but not
 * past `end` (closedPlace).
 * Returns whether a slide was shown with the class: one the student only passed
 * on the way to the class (the file opened late) doesn't bring up its quiz.
 */
export function useStayWithClass(at: number | null, place: number, goTo: (n: number) => void, end: number | null = null) {
  const shown = useRef(new Set<number>())
  const go = useRef(goTo)
  go.current = goTo
  useEffect(() => {
    if (at === null) {
      if (end !== null && place > end) go.current(end)
    } else if (place === at) shown.current.add(at)
    else go.current(at)
  }, [at, place, end])
  return (n: number) => at === null || shown.current.has(n)
}

/** Why Prev and Next are off. */
export const strictPagerTitle = (kind: StrictKind) =>
  `Your trainer moves the ${kind === "ppt" ? "slides" : "pages"} during the class`

/** Why Next stops at the slide the trainer closed the file at. */
export const strictEndTitle = (kind: StrictKind, end: number) =>
  `Your trainer stopped at ${placeText(kind, end)}. The rest opens in the next class`

const NOTICE_CSS = `
  .sm-notice { position: absolute; left: 50%; bottom: 28px; z-index: 60; transform: translateX(-50%); display: flex; align-items: center; gap: 10px;
    max-width: calc(100% - 32px); padding: 12px 18px; border-radius: 10px; border: 1px solid #fdba74; background: #fff7ed; color: #7c2d12;
    font: 500 14px/1.45 'Poppins','Segoe UI',system-ui,sans-serif; box-shadow: 0 12px 32px rgba(23,24,27,.22); animation: sm-notice .18s ease-out; }
  .sm-notice > svg { flex-shrink: 0; }
  @keyframes sm-notice { from { opacity: 0; transform: translate(-50%, 8px); } }
  @media (prefers-reduced-motion: reduce) { .sm-notice { animation: none; } }
`
/**
 * The message a held student gets on trying another slide. Its own, and inside
 * the viewer, because the page's toasts don't show over a file in full view.
 */
export function useStrictNotice(text: string): [notice: React.ReactNode, show: () => void] {
  const [shown, setShown] = useState<{ text: string; n: number } | null>(null)
  const latest = useRef(text)
  latest.current = text
  const show = useCallback(() => setShown(s => ({ text: latest.current, n: (s?.n ?? 0) + 1 })), [])
  useEffect(() => {
    if (!shown) return
    const t = setTimeout(() => setShown(null), 4000)
    return () => clearTimeout(t)
  }, [shown])
  return [
    <div key="strict-notice" role="alert">
      {shown && <div className="sm-notice"><style>{NOTICE_CSS}</style><Lock size={16} aria-hidden="true" />{shown.text}</div>}
    </div>,
    show,
  ]
}

/** Download gives the whole file, so not while the student can't open all of it. */
export const strictDownload = (limit: number | null, end: number | null = null) =>
  limit !== null ? { disabled: true, title: "Download opens after the class" }
    : end !== null ? { disabled: true, title: "Download opens when the class has finished this file" }
    : {}

/** Beside the student's pager: "With your trainer"; a video, or a file closed at a slide, "Up to …". */
export function StrictChip({ limit, kind, closed = false }: { limit: number; kind: StrictKind; closed?: boolean }) {
  const upTo = kind === "video" || closed
  return (
    <span role="status" title={closed ? strictEndTitle(kind, limit) : upTo ? "The rest opens as your trainer goes on" : strictPagerTitle(kind)}
      className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full border border-orange-200 bg-orange-50 text-orange-800 text-[11px] font-semibold leading-none whitespace-nowrap cursor-help select-none">
      <Lock size={11} /> {upTo ? `Up to ${placeText(kind, limit)}` : "With your trainer"}
    </span>
  )
}
