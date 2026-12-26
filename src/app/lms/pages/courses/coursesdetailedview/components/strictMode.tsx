"use client"

// Strict mode in the viewers (Course Setup › Resource Type › PPT / PDF / Word /
// Video › Strict mode). In class the students are on the trainer's own slide or
// page, forward and back, and can't play a video past the second the trainer
// has reached:
//   • A trainer's viewer tells the server where it is (useStrictClass) and has
//     the switch (StrictSwitch). Switched off, the students can open everything.
//   • Slides have two ways to hold the class, in the ⋮ beside the switch
//     (StrictWay): "Strict to the slide" is the above; with "Up to my slide" the
//     students may look back at earlier slides, but not go ahead of the trainer.
//   • A student's viewer hears where the class is (useStrictLimit), stays there
//     (useStayWithClass) and says so (StrictChip; useStrictNotice when they
//     try to go elsewhere).
// Closing slides or pages asks the trainer first (strictCloseAsk): the students
// can open the file up to that slide until the next class.
// Off in Course Setup, nothing runs and nothing shows. The rules — whose class
// a student is in, how far it is — are the server's (utils/strictMode.js).
import React, { useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { ArrowRight, EllipsisVertical, Lock } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { syncSocketAuth } from "@/apiServices/socketClient"
import { API_ORIGIN } from "@/lib/apiBase"
import { getToken, getUserId } from "@/lib/session"
import { overAll, useBarMenu } from "./barMenu"
import { clock } from "./slide-exercise/slideExercises"

export type StrictKind = "ppt" | "pdf" | "word" | "video"

/** How a class is held: on the trainer's slide, or on it and the ones before it. */
export type StrictWay = "same" | "upto"

// The way this trainer picked last goes with them to the next deck. Slides only:
// the other files have no such menu.
const wayKey = () => `lms_strict_way_${getUserId() || ""}`
const lastWay = (kind: StrictKind): StrictWay | null => {
  if (kind !== "ppt") return null
  try { return localStorage.getItem(wayKey()) === "upto" ? "upto" : "same" } catch { return "same" }
}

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
  /** How the class is held; null: no choice for this file (or an older server). */
  way: StrictWay | null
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
  /** Also switches strict mode on. */
  pick: (way: StrictWay) => void
  /** The trainer said Yes to strictCloseAsk: call before closing the file. */
  closing: () => void
}

/** What the server says to a trainer's viewer. */
interface StrictTold { on: boolean; limit: number; place?: number; way?: StrictWay; opened?: number }

/**
 * A trainer's viewer. `place`: the slide, page or second on show; null while
 * there is none (still loading, or a viewer that can't tell). `quiz`: the Live MCQ
 * window of this slide is open (file-report/LiveMcq.tsx), so the class gets its
 * questions now. Null = no switch.
 */
export function useStrictClass(file: StrictFile, place: number | null, playing = false, quiz = false): StrictClass | null {
  const { courseId, fileId, kind } = file
  const open = file.enabled && !!courseId && !!fileId && place !== null
  const [state, setState] = useState<(Pick<StrictClass, "on" | "way" | "limit" | "classAt" | "opened" | "lost"> & { toldPlace?: number }) | null>(null)
  const here = useRef({ place: 0, playing: false, quiz: false })
  here.current = { place: place ?? 0, playing, quiz }
  const session = useRef<{ moved: () => void; turn: (on: boolean) => void; pick: (way: StrictWay) => void } | null>(null)
  const closed = useRef(false)

  useEffect(() => {
    if (!open) return
    const target: StrictFile = { enabled: true, courseId, fileId, kind }
    const tab = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
    let ended = false
    let flight: Promise<void> | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let told: { place: number; playing: boolean; quiz: boolean } | null = null // what the server knows
    const usual = lastWay(kind)
    let was: StrictTold | undefined = usual === "upto" ? { on: true, limit: 0, way: usual } : undefined // …and what it said
    let turned: boolean | undefined // the switch was used, not told yet
    let picked: StrictWay | undefined // …and a way picked
    closed.current = false

    const put = (body: object, keepalive = false) => send(target, { method: "PUT", keepalive, body: JSON.stringify({ tab, ...body }) })
    const heard = (d: StrictTold) => {
      was = { on: d.on, limit: d.limit, way: d.way }
      if (turned === undefined && picked === undefined) setState(s => ({ on: d.on, way: usual && (d.way ?? null), limit: d.limit, classAt: d.place ?? null, opened: d.opened ?? s?.opened ?? 0, lost: false, toldPlace: told?.place }))
    }
    const stop = () => { ended = true; clearTimeout(timer); setState(null) }
    const hasMoved = () => told?.place !== here.current.place || told?.playing !== here.current.playing || told?.quiz !== here.current.quiz

    // One report at a time, so they can't overtake each other
    const report = () => {
      if (ended || flight) return
      clearTimeout(timer)
      const now = { ...here.current }, on = turned, way = picked
      const beat = !hasMoved() && on === undefined && way === undefined
      turned = picked = undefined
      let next = BEAT_MS
      flight = put({ position: now.place, playing: now.playing, quiz: now.quiz, beat, on, way, was })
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
          if (picked === undefined) picked = way
          told = null
          next = RETRY_MS
          if (!ended) setState(s => s && { ...s, lost: true })
        })
        .finally(() => {
          flight = null
          if (!ended) timer = setTimeout(report, next === BEAT_MS && (turned !== undefined || picked !== undefined || hasMoved()) ? 0 : next)
        })
    }
    const leave = () => { put({ leave: true, closed: closed.current, position: here.current.place }, true).catch(() => {}) }

    // Someone else used the switch, or leads the class too
    const socket = syncSocketAuth()
    const onPush = (d: StrictTold & { fileId: string }) => {
      if (String(d?.fileId) === String(fileId) && !flight && !ended) heard(d)
    }
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) { told = null; report() } }
    socket?.on("strict:trainer", onPush)
    window.addEventListener("pagehide", leave)
    window.addEventListener("pageshow", onShow)

    session.current = {
      moved: () => { if (hasMoved()) report() },
      turn: on => { turned = on; setState(s => s && { ...s, on }); report() },
      pick: way => {
        try { localStorage.setItem(wayKey(), way) } catch { /* for this file only */ }
        picked = way
        if ((turned ?? was?.on) === false) turned = true
        setState(s => s && { ...s, way, on: true })
        report()
      },
    }
    setState({ on: true, way: usual, limit: null, classAt: null, opened: 0, lost: false })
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
    on: state.on, way: state.way, limit: state.limit, classAt: state.classAt, opened: state.opened, lost: state.lost, place: place ?? 0,
    // A playing video tells its place every few seconds only
    settled: Math.abs((place ?? 0) - (state.toldPlace ?? Infinity)) <= (kind === "video" ? 15 : 0),
    turn: on => session.current?.turn(on),
    pick: way => session.current?.pick(way),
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

/** The trainer's switch, beside "Teacher Mode", with its ⋮ where there is a way to pick. */
export function StrictSwitch({ strict, kind, className = "vb-btn", total }: { strict: StrictClass | null; kind: StrictKind; className?: string; total?: number }) {
  if (!strict) return null
  const { on, way, place, limit, classAt, settled, lost, turn } = strict
  const video = kind === "video"
  // A video the trainer went back in: what the class has seen stays open
  const further = video && limit !== null && limit > place ? placeText(kind, limit) : null
  const elsewhere = !video && classAt !== null && ledElsewhere(strict) ? placeText(kind, classAt) : null
  const title = lost ? "No connection — trying again"
    : !on ? "Off: students can open the whole file"
    : elsewhere ? `Students are on ${elsewhere}, with the trainer who opened this file first. Switch off and on to bring them to you`
    : way === "upto" ? "Students can go back to earlier slides, but not ahead of you"
    : !video ? `Students stay on your ${kind === "ppt" ? "slide" : "page"}`
    : limit === null ? "Students can't go ahead of you"
    : further ? `Students can go up to ${further}, the furthest you were. Switch off and on to start from here`
    : `Students can't go past ${placeText(kind, limit)}`
  const button = (
    <label className={className} title={title}>
      <Switch
        checked={on}
        onCheckedChange={turn}
        aria-label="Strict mode"
        className="data-[state=checked]:bg-orange-600 data-[state=unchecked]:bg-gray-300"
        // Space should turn the slide again, not this switch
        onClick={e => { if (e.detail) e.currentTarget.blur() }}
      />
      <span className="vb-label">Strict mode{on && !lost && settled && further && ` · up to ${further}`}{on && !lost && elsewhere && ` · class on ${elsewhere}`}{on && !elsewhere && way === "upto" && <span className="vb-label-wide"> · up to my slide</span>}</span>
    </label>
  )
  return way === null ? button : (
    <span className="sm-pair">
      <style>{WAY_CSS}</style>
      {button}
      <StrictWays strict={strict} way={way} total={total} />
    </span>
  )
}

const WAY_CSS = `
  .sm-pair { display: inline-flex; }
  .sm-pair > .vb-btn:first-of-type { border-radius: 7px 0 0 7px; }
  .sm-pair .vb-btn.sm-more { width: 26px; padding: 0; margin-left: -1px; border-radius: 0 7px 7px 0; }
  .sm-menu { position: fixed; z-index: 2600; width: min(320px, calc(100vw - 16px)); padding: 6px; border-radius: 12px; background: #fff; border: 1px solid #e2e0db;
    box-shadow: 0 16px 40px rgba(23,24,27,.2); font-family: 'Poppins','Segoe UI',system-ui,sans-serif; color: #17181b; }
  .sm-menu > p { margin: 0; padding: 6px 10px 8px; font-size: 12px; color: #5f636a; }
  .sm-way { display: flex; align-items: flex-start; gap: 11px; width: 100%; padding: 11px 10px; border: none; border-radius: 9px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .sm-way + .sm-way { margin-top: 2px; }
  .sm-way:hover { background: #f7f6f4; }
  .sm-way:focus-visible { outline: 2px solid #ea580c; outline-offset: -2px; }
  .sm-way[aria-checked=true] { background: #fff7ed; }
  .sm-dot { flex-shrink: 0; width: 18px; height: 18px; margin-top: 1px; border-radius: 99px; border: 2px solid #8a8e95; background: #fff; }
  .sm-way[aria-checked=true] .sm-dot { border: 6px solid #ea580c; }
  .sm-way b { display: block; font-size: 14px; font-weight: 600; line-height: 1.35; }
  .sm-way small { display: block; margin: 2px 0 8px; font-size: 12.5px; line-height: 1.45; color: #4b5058; }
  .sm-strip { display: flex; align-items: center; gap: 4px; }
  .sm-strip i { display: inline-flex; align-items: center; justify-content: center; min-width: 30px; height: 21px; padding: 0 4px; border-radius: 4px; border: 1px solid #d9d7d1; background: #f3f2ef;
    color: #6b6f76; font-size: 11px; font-weight: 600; font-style: normal; line-height: 1; font-variant-numeric: tabular-nums; }
  .sm-strip i.open { border-color: #fdba74; background: #ffedd5; color: #7c2d12; }
  .sm-strip i.now { border-color: #c2410c; background: #c2410c; color: #fff; }
`

/** The ⋮: the two ways to hold the class, each drawn with the slides the students can open now. */
function StrictWays({ strict, way, total }: { strict: StrictClass; way: StrictWay; total?: number }) {
  const { at, menu, spot, toggle, close } = useBarMenu(320)
  const byKey = useRef(false)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (spot && !wasOpen.current) (menu.current?.querySelector<HTMLElement>("[aria-checked=true]") || menu.current?.querySelector("button"))?.focus()
    // After a mouse click Space and the arrows turn the slides again
    if (!spot && wasOpen.current && byKey.current) at.current?.querySelector("button")?.focus()
    wasOpen.current = !!spot
  }, [spot, at, menu])
  const n = strict.classAt ?? strict.place
  const strip = [n - 2, n - 1, n, n + 1].filter(s => s > 0 && (!total || s <= total))
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === "Tab") return close()
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return
    e.preventDefault()
    const items = [...(menu.current?.querySelectorAll<HTMLElement>(".sm-way") || [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length
    items[next]?.focus()
  }
  return (
    <span ref={at} style={{ display: "inline-flex" }}>
      <button type="button" className={`vb-btn sm-more${spot ? " vb-on" : ""}`} aria-label="Strict mode options" title="Choose how students follow you" aria-haspopup="menu" aria-expanded={!!spot}
        onClick={e => { byKey.current = !e.detail; toggle() }}>
        <EllipsisVertical size={15} />
      </button>
      {spot && createPortal(
        <div ref={menu} className="sm-menu" role="menu" aria-label="Strict mode options" style={spot} onClick={e => e.stopPropagation()} onKeyDown={onKey}>
          <p>{strict.on ? `${n === strict.place ? "You are" : "The class is"} on slide ${n}. Students can open:` : "Strict mode is off. Pick one to switch it on:"}</p>
          {([["same", "Strict to the slide", "Students stay on the slide you are on."], ["upto", "Up to my slide", "Students can go back to earlier slides, but not ahead of you."]] as const).map(([id, name, text]) => (
            <button key={id} type="button" role="menuitemradio" aria-checked={strict.on && way === id} className="sm-way" onClick={() => { strict.pick(id); close() }}>
              <span className="sm-dot" aria-hidden="true" />
              <span>
                <b>{name}</b>
                <small>{text}</small>
                <span className="sm-strip" aria-hidden="true">
                  {strip.map(s => <i key={s} className={s === n ? "now" : id === "upto" && s < n ? "open" : undefined}>{s}</i>)}
                </span>
              </span>
            </button>
          ))}
        </div>,
        overAll(),
      )}
    </span>
  )
}

// ─── Student ─────────────────────────────────────────────────────────────────

// Changes are pushed; this is for one that got lost, and to stay on the list
const ASK_MS = 40 * 1000
const ASK_OFFLINE_MS = 5 * 1000 // no live connection: ask instead
const UNKNOWN_MS = 4 * 1000 // how long the first answer is waited for

export interface StrictHold {
  /** A video: how far it may be played. */
  limit: number
  /** The slide or page the class is on (classPlace). */
  place?: number
  /** "Up to my slide": earlier slides are open too (classUpTo). */
  upTo?: boolean
  /** The trainer has this slide's Live MCQ window open: its questions come up now. */
  quiz?: number
  /** No class now: the last one was closed at slide or page `limit` (closedPlace). */
  closed?: boolean
  /** A video: the class is watching on from `limit`, since `heardAt` (performance.now()). */
  playing: boolean
  heardAt: number
}

/** What the server says to a student's viewer. */
interface StrictState { held: boolean; limit?: number; place?: number; way?: StrictWay; quiz?: number; closed?: boolean; playing?: boolean; at: number }

/** A student's viewer: where the class is, or was closed; null = everything is open, undefined = not known yet. */
export function useStrictLimit({ enabled, courseId, fileId, kind }: StrictFile): StrictHold | null | undefined {
  const [hold, setHold] = useState<StrictHold | null | undefined>(undefined)
  const asks = enabled && !!courseId && !!fileId
  useEffect(() => {
    if (!asks) return
    const target: StrictFile = { enabled, courseId, fileId, kind }
    const socket = syncSocketAuth()
    let ended = false
    let newest = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const take = (d: StrictState) => {
      if (ended || d.at < newest) return // an older answer that came late
      newest = d.at
      setHold(d.held ? { limit: d.limit ?? 0, place: d.place, upTo: kind === "ppt" && d.way === "upto", quiz: d.quiz, closed: !!d.closed, playing: !!d.playing, heardAt: performance.now() } : null)
    }
    // No answer: the file opens as without a class until there is one
    const unknown = setTimeout(() => setHold(h => (h === undefined ? null : h)), UNKNOWN_MS)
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
    const onPush = (d: StrictState & { fileId: string }) => {
      if (String(d?.fileId) === String(fileId)) take(d)
    }
    ask()
    socket?.on("strict:student", onPush)
    socket?.on("connect", ask)
    socket?.on("disconnect", ask)
    return () => {
      ended = true
      clearTimeout(timer)
      clearTimeout(unknown)
      socket?.off("strict:student", onPush)
      socket?.off("connect", ask)
      socket?.off("disconnect", ask)
      setHold(undefined)
    }
  }, [asks, enabled, courseId, fileId, kind])
  return asks ? hold : null
}

/** The slide or page a held student is on: the trainer's (null = free, or free to look back). */
export const classPlace = (hold: StrictHold | null | undefined): number | null => (hold && !hold.closed && !hold.upTo ? hold.place ?? hold.limit : null)

/** "Up to my slide": the trainer's slide now, the last one a student can open (null = not held so). */
export const classUpTo = (hold: StrictHold | null | undefined): number | null => (hold && !hold.closed && hold.upTo ? hold.place ?? hold.limit : null)

/** The last slide or page a student can open between classes (null = no end but the file's). */
export const closedPlace = (hold: StrictHold | null | undefined, total: number): number | null =>
  hold?.closed && (!total || hold.limit < total) ? hold.limit : null

/**
 * Keeps a student's viewer on the trainer's slide or page (`at`; null = free, or
 * the file isn't open yet). Let go of, the student goes on from there, but not
 * past `end` (closedPlace).
 * `live`: `end` is the trainer's slide now ("Up to my slide", classUpTo). A student
 * who is on it goes on with the trainer; one who has gone back stays there.
 * Returns whether a slide was shown with the class: one the student only passed
 * on the way to the class (the file opened late) doesn't bring up its quiz.
 */
export function useStayWithClass(at: number | null, place: number, goTo: (n: number) => void, end: number | null = null, live = false) {
  const shown = useRef(new Set<number>())
  const follows = useRef(true)
  const before = useRef(place)
  const go = useRef(goTo)
  go.current = goTo
  useEffect(() => {
    const from = before.current
    before.current = place
    if (at !== null) {
      follows.current = true
      if (place === at) shown.current.add(at)
      else go.current(at)
    } else if (end !== null && place > end) {
      follows.current = true
      go.current(end)
    } else if (!live) {
      if (place !== from) follows.current = false
    } else {
      if (place === end) follows.current = true
      else if (place < from) follows.current = false
      if (follows.current && end !== null && place < end) go.current(end)
      else shown.current.add(place)
    }
  }, [at, place, end, live])
  return (n: number) => (at === null && !live) || shown.current.has(n)
}

/** Why Prev and Next are off. */
export const strictPagerTitle = (kind: StrictKind) =>
  `Your trainer moves the ${kind === "ppt" ? "slides" : "pages"} during the class`

/** Why Next stops at the trainer's slide ("Up to my slide"). */
export const strictUpToTitle = (kind: StrictKind, now: number) =>
  `Your trainer is on ${placeText(kind, now)}. You can go back, but not ahead`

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

/** Beside the student's pager: "With your trainer"; a video, a file closed at a slide or `live` ("Up to my slide"), "Up to …". */
export function StrictChip({ limit, kind, closed = false, live = false }: { limit: number; kind: StrictKind; closed?: boolean; live?: boolean }) {
  const upTo = kind === "video" || closed || live
  return (
    <span role="status" title={closed ? strictEndTitle(kind, limit) : live ? strictUpToTitle(kind, limit) : upTo ? "The rest opens as your trainer goes on" : strictPagerTitle(kind)}
      className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full border border-orange-200 bg-orange-50 text-orange-800 text-[11px] font-semibold leading-none whitespace-nowrap cursor-help select-none">
      <Lock size={11} /> {upTo ? `Up to ${placeText(kind, limit)}` : "With your trainer"}
    </span>
  )
}

/** In the chip's place while the student looks back ("Up to my slide"): to the trainer's slide. */
export function BackToClass({ now, kind, onClick }: { now: number; kind: StrictKind; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title={`Your trainer is on ${placeText(kind, now)}`}
      className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full border-0 bg-orange-700 text-white text-[11px] font-semibold leading-none whitespace-nowrap cursor-pointer hover:bg-orange-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-1">
      Go to {placeText(kind, now)} <ArrowRight size={12} />
    </button>
  )
}
