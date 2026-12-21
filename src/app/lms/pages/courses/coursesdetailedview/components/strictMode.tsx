"use client"

// Strict mode in the viewers (Course Setup › Resource Type › PPT / PDF / Word /
// Video › Strict mode). In class the students can't go past the slide, page or
// second of a video the trainer has reached:
//   • A trainer's viewer tells the server where it is (useStrictClass) and has
//     the switch (StrictSwitch). Switched off, the students can open everything.
//   • A student's viewer hears how far it may go (useStrictLimit), stays within
//     that (useStayWithin) and says so (StrictChip).
// Off in Course Setup, nothing runs and nothing shows. The rules — whose class
// a student is in, how far it is — are the server's (utils/strictMode.js).
import React, { useEffect, useRef, useState } from "react"
import { Lock } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { syncSocketAuth } from "@/apiServices/socketClient"
import { API_ORIGIN } from "@/lib/apiBase"
import { getToken } from "@/lib/session"
import { clock } from "./slide-exercise/slideExercises"
import { StudentPollCard } from "./livePoll"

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
  /** How far the students may go; null until the server has answered. */
  limit: number | null
  /** `limit` is the server's answer for this place, not for the one before it. */
  settled: boolean
  /** The server didn't answer last time. */
  lost: boolean
  turn: (on: boolean) => void
}

/**
 * A trainer's viewer. `place`: the slide, page or second on show; null while
 * there is none (still loading, or a viewer that can't tell). Null = no switch.
 */
export function useStrictClass(file: StrictFile, place: number | null, playing = false): StrictClass | null {
  const { courseId, fileId, kind } = file
  const open = file.enabled && !!courseId && !!fileId && place !== null
  const [state, setState] = useState<(Pick<StrictClass, "on" | "limit" | "lost"> & { toldPlace?: number }) | null>(null)
  const here = useRef({ place: 0, playing: false })
  here.current = { place: place ?? 0, playing }
  const session = useRef<{ moved: () => void; turn: (on: boolean) => void } | null>(null)

  useEffect(() => {
    if (!open) return
    const target: StrictFile = { enabled: true, courseId, fileId, kind }
    const tab = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
    let ended = false
    let flight: Promise<void> | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let told: { place: number; playing: boolean } | null = null // what the server knows
    let was: { on: boolean; limit: number } | undefined // …and what it said
    let turned: boolean | undefined // the switch was used, not told yet

    const put = (body: object, keepalive = false) => send(target, { method: "PUT", keepalive, body: JSON.stringify({ tab, ...body }) })
    const heard = (d: { on: boolean; limit: number }) => {
      was = { on: d.on, limit: d.limit }
      if (turned === undefined) setState({ on: d.on, limit: d.limit, lost: false, toldPlace: told?.place })
    }
    const stop = () => { ended = true; clearTimeout(timer); setState(null) }
    const hasMoved = () => told?.place !== here.current.place || told?.playing !== here.current.playing

    // One report at a time, so they can't overtake each other
    const report = () => {
      if (ended || flight) return
      clearTimeout(timer)
      const now = { ...here.current }, on = turned
      const beat = !hasMoved() && on === undefined
      turned = undefined
      let next = BEAT_MS
      flight = put({ position: now.place, playing: now.playing, beat, on, was })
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
    const leave = () => { put({ leave: true }, true).catch(() => {}) }

    // Someone else used the switch, or leads the class too
    const socket = syncSocketAuth()
    const onPush = (d: { fileId: string; on: boolean; limit: number }) => {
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
    setState({ on: true, limit: null, lost: false })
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

  return state && {
    on: state.on, limit: state.limit, lost: state.lost, place: place ?? 0,
    // A playing video tells its place every few seconds only
    settled: Math.abs((place ?? 0) - (state.toldPlace ?? Infinity)) <= (kind === "video" ? 15 : 0),
    turn: on => session.current?.turn(on),
  }
}

/** "slide 10", "page 4", "12:40" */
const placeText = (kind: StrictKind, n: number) => (kind === "video" ? clock(n) : `${kind === "ppt" ? "slide" : "page"} ${n}`)

/** The trainer's switch, beside "Teacher Mode". */
export function StrictSwitch({ strict, kind, className = "vb-btn" }: { strict: StrictClass | null; kind: StrictKind; className?: string }) {
  if (!strict) return null
  const { on, place, limit, settled, lost, turn } = strict
  // The trainer went back: what the class has seen stays open
  const further = limit !== null && limit > place ? placeText(kind, limit) : null
  const title = lost ? "No connection — trying again"
    : !on ? "Off: students can open the whole file"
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
      <span className="vb-label">Strict mode{on && !lost && settled && further && ` · up to ${further}`}</span>
    </label>
  )
}

// ─── Student ─────────────────────────────────────────────────────────────────

// Changes are pushed; this is for one that got lost, and to stay on the list
const ASK_MS = 40 * 1000
const ASK_OFFLINE_MS = 5 * 1000 // no live connection: ask instead

export interface StrictHold {
  limit: number
  /** A video: the class is watching on from `limit`, since `heardAt` (performance.now()). */
  playing: boolean
  heardAt: number
  /** The code of the live poll the trainer shows from this file (livePoll.tsx). */
  poll: string | null
}

/** A student's viewer: how far it may go now; null = everything is open. */
export function useStrictLimit({ enabled, courseId, fileId, kind }: StrictFile): StrictHold | null {
  const [hold, setHold] = useState<StrictHold | null>(null)
  useEffect(() => {
    if (!enabled || !courseId || !fileId) return
    const target: StrictFile = { enabled, courseId, fileId, kind }
    const socket = syncSocketAuth()
    let ended = false
    let newest = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const take = (d: { held: boolean; limit?: number; playing?: boolean; poll?: string; at: number }) => {
      if (ended || d.at < newest) return // an older answer that came late
      newest = d.at
      setHold(d.held ? { limit: d.limit ?? 0, playing: !!d.playing, heardAt: performance.now(), poll: d.poll || null } : null)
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
    const onPush = (d: { fileId: string; held: boolean; limit?: number; playing?: boolean; poll?: string; at: number }) => {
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

/**
 * Keeps a student's viewer within the limit: one further on comes back to it,
 * and when the class lets go of the file returns to where it was, unless the
 * student has moved since.
 */
export function useStayWithin(limit: number | null, place: number, goTo: (n: number) => void) {
  const was = useRef<{ place: number; to: number } | null>(null)
  const go = useRef(goTo)
  go.current = goTo
  useEffect(() => {
    if (limit !== null && place > limit) {
      was.current = { place: was.current?.place ?? place, to: limit }
      go.current(limit)
    } else if (was.current && place !== was.current.to) {
      was.current = null
    } else if (limit === null && was.current) {
      const back = was.current.place
      was.current = null
      go.current(back)
    }
  }, [limit, place])
}

/** Why Next stops here. */
export const strictNextTitle = (kind: StrictKind, limit: number) =>
  `${kind === "ppt" ? "Slide" : "Page"} ${limit + 1} opens when your trainer gets there`

/** Download gives the whole file, so not while the class is in it. */
export const strictDownload = (limit: number | null) =>
  limit === null ? {} : { disabled: true, title: "Download opens after the class" }

/**
 * "Up to slide 10", beside the student's pager; and while the trainer shows a
 * live poll from this file, its vote card in place of the slide's quiz.
 */
export function StrictChip({ limit, kind, poll = null }: { limit: number; kind: StrictKind; poll?: string | null }) {
  return (
    <>
      <span role="status" title="The rest opens as your trainer goes on"
        className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full border border-orange-200 bg-orange-50 text-orange-800 text-[11px] font-semibold leading-none whitespace-nowrap cursor-help select-none">
        <Lock size={11} /> Up to {placeText(kind, limit)}
      </span>
      {poll && <StudentPollCard code={poll} />}
    </>
  )
}
