"use client"

// Private help (Course Setup › Resource Type › Private help, for each type on its
// own). A student's viewer has a Raise hand button: one tap puts their name and
// place (slide 5, page 2, 03:20) on the trainers' list, Lower hand takes it off.
// The trainers have that list, by file and place, first raised first. A student
// only ever gets their own hand from the server (raisedHandController.js).
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react"
import { createPortal } from "react-dom"
import { ChevronDown, Hand, X } from "lucide-react"
import { syncSocketAuth } from "@/apiServices/socketClient"
import { API_ORIGIN } from "@/lib/apiBase"
import { getToken } from "@/lib/session"
import { overAll, spotOf, useBarMenu } from "./barMenu"
import { clock } from "./slide-exercise/slideExercises"

export type HelpKind = "ppt" | "pdf" | "word" | "video" | "image" | "zip" | "url"
const KINDS: HelpKind[] = ["ppt", "pdf", "word", "video", "image", "zip", "url"]

/** The type itself while its Private help is on in Course Setup, otherwise null. */
export const helpKindOf = (resourcesType: any, kind: HelpKind): HelpKind | null => {
  const type = resourcesType?.iDo?.[kind]
  return type?.enabled === true && type?.privateHelp === true ? kind : null
}
export const helpAnywhere = (resourcesType: any) => KINDS.some(k => helpKindOf(resourcesType, k))

interface Place { word: "slide" | "page" | "time" | ""; place: number }
interface MyHand extends Place { at: string }
interface RaisedHand extends MyHand { id: string; fileId: string; title: string; name: string }

/** "Slide 5", "Page 2", "03:20"; "" for a resource without places */
const placeText = ({ word, place }: Place) =>
  !word ? "" : word === "time" ? clock(place).padStart(5, "0") : `${word === "slide" ? "Slide" : "Page"} ${place}`
/** " at slide 5" */
const atPlace = (p: Place) => (p.word ? ` at ${placeText(p).toLowerCase()}` : "")

class HandError extends Error { constructor(text: string, readonly status = 0) { super(text) } }
async function call<T>(method: string, courseId: string, { fileId, kind, body }: { fileId?: string; kind?: string; body?: object } = {}): Promise<T> {
  const res = await fetch(`${API_ORIGIN}/raised-hands/${encodeURIComponent(courseId)}${fileId ? `/${encodeURIComponent(fileId)}` : ""}${kind ? `?kind=${kind}` : ""}`, {
    method, cache: "no-store",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() || ""}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).catch(() => { throw new HandError("No connection. Try again") })
  const json = await res.json().catch(() => null)
  if (!res.ok || !json?.data) throw new HandError(json?.message?.[0]?.value || "Something went wrong. Try again", res.status)
  return json.data
}

const CSS = `
  .ph-spot { display: inline-flex; flex-shrink: 0; }
  .ph-up.ph-up { background: #fff7ed; border-color: #fdba74; color: #9a3412; box-shadow: 0 0 0 1px #fdba74; }
  .ph-up.ph-up:hover { background: #ffedd5; }
  .ph-num { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px;
    background: #c2410c; color: #fff; font-size: 11px; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; }
  .ph-plain { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 11px; border-radius: 8px; border: 1px solid #e2e0db; background: #fff; color: #17181b;
    font: 500 13px/1 'Poppins','Segoe UI',system-ui,sans-serif; white-space: nowrap; cursor: pointer; }
  .ph-plain:hover { background: #f7f6f4; }
  .ph-say, .ph-menu, .ph-card { position: fixed; z-index: 5000; font-family: 'Poppins','Segoe UI',system-ui,sans-serif; color: #17181b; }
  .ph-say { max-width: min(280px, calc(100vw - 16px)); padding: 10px 14px; border-radius: 10px; background: #17181b; color: #fff; font-size: 13px; font-weight: 500; line-height: 1.45; text-wrap: balance;
    box-shadow: 0 12px 32px rgba(23,24,27,.28); }
  .ph-menu { width: min(340px, calc(100vw - 16px)); max-height: min(460px, 70vh); overflow-y: auto; padding: 6px; border-radius: 12px; background: #fff; border: 1px solid #e2e0db;
    box-shadow: 0 16px 40px rgba(23,24,27,.2); text-align: left; }
  .ph-head { padding: 7px 10px 9px; }
  .ph-head b { display: block; font-size: 14px; font-weight: 600; }
  .ph-head small { font-size: 12px; color: #5f636a; }
  .ph-none { margin: 0; padding: 18px 10px 20px; border-top: 1px solid #f1f0ec; font-size: 13px; color: #5f636a; text-align: center; }
  .ph-file { padding: 4px 0; border-top: 1px solid #f1f0ec; }
  .ph-file h4 { display: flex; align-items: center; gap: 8px; margin: 0; padding: 6px 10px 2px; font-size: 12px; font-weight: 600; color: #5f636a; }
  .ph-file h4 span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ph-file h4 em { flex-shrink: 0; padding: 2px 7px; border-radius: 999px; background: #e6f3f0; color: #0f5f58; font-size: 11px; font-style: normal; }
  .ph-row { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 10px; border: none; border-radius: 9px; background: none; color: inherit; font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
  .ph-row:hover { background: #f7f6f4; }
  .ph-row:focus-visible, .ph-x:focus-visible, .ph-plain:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(29,93,82,.25); }
  .ph-row span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .ph-row b { font-weight: 600; }
  .ph-row svg { flex-shrink: 0; color: #6b6f76; transition: transform .15s; }
  .ph-row[aria-expanded=true] svg { transform: rotate(180deg); }
  .ph-file ol { margin: 0 0 6px; padding: 0; list-style: none; counter-reset: hand; }
  .ph-file li { display: flex; align-items: baseline; gap: 8px; padding: 5px 10px 5px 12px; font-size: 13px; counter-increment: hand; }
  .ph-file li::before { content: counter(hand) "."; width: 20px; flex-shrink: 0; color: #6b6f76; font-variant-numeric: tabular-nums; }
  .ph-file li span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .ph-file li time { flex-shrink: 0; font-size: 12px; color: #5f636a; font-variant-numeric: tabular-nums; }
  .ph-card { right: 20px; bottom: 20px; z-index: 900; display: flex; align-items: center; gap: 12px; max-width: calc(100vw - 32px); padding: 12px 12px 12px 16px; border-radius: 12px;
    background: #fff; border: 1px solid #e2e0db; box-shadow: 0 16px 40px rgba(23,24,27,.2); }
  .ph-card > div { min-width: 0; max-width: 240px; }
  .ph-card b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 600; }
  .ph-card small { font-size: 12px; color: #5f636a; }
  .ph-x { display: inline-flex; padding: 5px; border: none; border-radius: 7px; background: none; color: #6b6f76; cursor: pointer; }
  .ph-x:hover { background: #f1f0ec; }
  @media (prefers-reduced-motion: reduce) { .ph-row svg { transition: none; } }
`

// ── The student's hand ──────────────────────────────────────────────────────
interface HelpFile extends Partial<Place> {
  /** helpKindOf(…) of the file's type; null = no button */
  kind?: HelpKind | null
  courseId?: string
  fileId?: string
  /** The topic the file is in, and its tab */
  nodeId?: string
  tabType?: string
}

/** The student's own hand in the open file. `word` and `place`: where they are now. */
export function useRaiseHand(file: HelpFile) {
  const { kind, courseId, fileId } = file
  const [mine, setMine] = useState<{ on: boolean; hand: MyHand | null }>({ on: true, hand: null })
  const [note, setNote] = useState<{ text: string } | null>(null)
  const busy = useRef(false)
  const turn = useRef(0)
  const known = !!(kind && courseId && fileId)

  useEffect(() => {
    setMine({ on: true, hand: null })
    setNote(null)
    busy.current = false
    if (!known) return
    const read = () => {
      if (document.hidden || busy.current) return
      const now = ++turn.current
      call<typeof mine>("GET", courseId, { fileId, kind }).then(d => { if (now === turn.current) setMine(d) }).catch(() => {})
    }
    read()
    document.addEventListener("visibilitychange", read) // lowered in another tab
    return () => { turn.current++; document.removeEventListener("visibilitychange", read) }
  }, [known, kind, courseId, fileId])

  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 4000)
    return () => clearTimeout(t)
  }, [note])

  const toggle = async () => {
    if (!known || busy.current) return
    busy.current = true
    const now = ++turn.current
    let text = ""
    try {
      const d = mine.hand
        ? await call<typeof mine>("DELETE", courseId, { fileId, kind })
        : await call<typeof mine>("PUT", courseId, { fileId, body: { kind, nodeId: file.nodeId, tabType: file.tabType, word: file.word, place: file.place } })
      if (now !== turn.current) return // another file is open now
      setMine(d)
      text = d.hand ? `Hand raised${atPlace(d.hand)}. Only your trainer can see it` : d.on ? "Hand lowered" : ""
    } catch (e) {
      text = (e as Error).message
    }
    if (now !== turn.current) return
    busy.current = false
    setNote(text ? { text } : null)
  }
  return { on: known && mine.on, hand: mine.hand, note, toggle }
}

/** `className`: the look of the viewer's other buttons; none = a ViewerBar button. */
export function RaiseHandButton({ help, className }: { help: ReturnType<typeof useRaiseHand>; className?: string }) {
  const at = useRef<HTMLSpanElement>(null)
  const [spot, setSpot] = useState<CSSProperties | null>(null)
  const { on, hand, note } = help
  // Beside the link card, not over it: the card's own words stay readable
  useEffect(() => { setSpot(note && at.current ? spotOf(at.current.closest<HTMLElement>(".ph-card") || at.current, 280) : null) }, [note])
  if (!on) return null
  const label = hand ? "Lower hand" : "Raise hand"
  return (
    <span ref={at} className="ph-spot">
      <style>{CSS}</style>
      <button type="button" className={`${className || "vb-btn"}${hand ? " ph-up" : ""}`} aria-label={label}
        title={hand ? `You raised your hand${atPlace(hand)}. Press to lower it` : "Ask your trainer for help. Only the trainer sees it"}
        onClick={e => { e.stopPropagation(); help.toggle() }}>
        <Hand size={14} aria-hidden="true" /> <span className={className ? "max-sm:hidden" : "vb-label"}>{label}</span>
      </button>
      <span role="status" className="sr-only">{note?.text}</span>
      {note && spot && createPortal(<div className="ph-say" style={spot} aria-hidden="true">{note.text}</div>, overAll())}
    </span>
  )
}

function RaiseHand({ className, ...file }: HelpFile & { className?: string }) {
  return <RaiseHandButton help={useRaiseHand(file)} className={className} />
}

/** A link opens in a tab of its own, so its Raise hand is on our page, in a small card. */
export function LinkHelp({ title, onClose, ...file }: HelpFile & { title: string; onClose: () => void }) {
  const help = useRaiseHand(file)
  if (!help.on) return null
  return (
    <aside className="ph-card" aria-label={`Help with ${title}`}>
      <div><b title={title}>{title}</b><small>Opened in another tab</small></div>
      <RaiseHandButton help={help} className="ph-plain" />
      <button type="button" className="ph-x" aria-label="Close" title="Close" onClick={onClose}><X size={15} /></button>
    </aside>
  )
}

// ── The trainers' list ──────────────────────────────────────────────────────
interface Hands { kinds: HelpKind[] | null; hands: RaisedHand[] }
const NONE: Hands = { kinds: null, hands: [] }
// One list a course, shared by the page's button and the open viewer's
const lists = new Map<string, { now: Hands; watchers: Set<() => void>; stop: () => void }>()

function openList(courseId: string) {
  const list = { now: NONE, watchers: new Set<() => void>(), stop: () => {} }
  let turn = 0
  let soon: ReturnType<typeof setTimeout> | undefined
  const show = (now: Hands) => { list.now = now; list.watchers.forEach(w => w()) }
  const read = async () => {
    if (document.hidden) return
    const mine = ++turn
    try {
      const now = await call<Hands>("GET", courseId)
      if (mine === turn) show(now)
    } catch (e) {
      if (mine === turn && (e as HandError).status === 403) { show({ kinds: [], hands: [] }); clearInterval(every) }
    }
  }
  // A class raises its hands at the same moment: read once for them
  const onHands = (d: { courseId: string }) => { if (d?.courseId === courseId) soon ??= setTimeout(() => { soon = undefined; read() }, 250) }
  // The server tells those who read the list in the last 90 seconds
  const every = setInterval(read, 30_000)
  const socket = syncSocketAuth()
  socket?.on("hands:changed", onHands)
  socket?.on("connect", read)
  document.addEventListener("visibilitychange", read)
  list.stop = () => {
    turn++
    clearTimeout(soon)
    clearInterval(every)
    socket?.off("hands:changed", onHands)
    socket?.off("connect", read)
    document.removeEventListener("visibilitychange", read)
  }
  read()
  return list
}

function useHands(courseId: string): Hands {
  const watch = useCallback((changed: () => void) => {
    const list = lists.get(courseId) || openList(courseId)
    lists.set(courseId, list)
    list.watchers.add(changed)
    return () => {
      list.watchers.delete(changed)
      if (!list.watchers.size) { list.stop(); lists.delete(courseId) }
    }
  }, [courseId])
  return useSyncExternalStore(watch, () => lists.get(courseId)?.now || NONE, () => NONE)
}

// Hands within 10 seconds of a video are one place
const SAME_MOMENT = 10
/** A file's hands by place, those without one last; in a place, first raised first. */
function placesOf(hands: RaisedHand[]) {
  const places: RaisedHand[][] = []
  for (const h of [...hands].sort((a, b) => Number(!a.word) - Number(!b.word) || a.place - b.place)) {
    const last = places[places.length - 1]
    const first = last?.[0]
    if (first && first.word === h.word && h.place - first.place < (h.word === "time" ? SAME_MOMENT : 1)) last.push(h)
    else places.push([h])
  }
  return places.map(list => {
    const from = placeText(list[0]), to = placeText(list[list.length - 1])
    return { label: from === to ? from : `${from} – ${to}`, spread: from !== to, hands: list.sort((a, b) => hands.indexOf(a) - hands.indexOf(b)) }
  })
}

const raisedAt = (at: string) => {
  const d = new Date(at)
  const day = d.toDateString() === new Date().toDateString() ? "" : `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, `
  return day + d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
}

/** "Raised hands (3)": the list, by file and place. The names show only once a place is opened. */
export function RaisedHands({ courseId, kind, fileId, className, onOpen }: {
  courseId: string
  /** The open file's type: no button once its Private help is off. None: the button of the page itself. */
  kind?: HelpKind
  /** The open file: its hands come first */
  fileId?: string
  className?: string
  /** The list was opened or closed (a video keeps its controls up meanwhile) */
  onOpen?: (open: boolean) => void
}) {
  const { kinds, hands } = useHands(courseId)
  const { at, menu, spot, toggle } = useBarMenu(340)
  // The places opened, by the hands in them: one more hand there doesn't close it
  const [opened, setOpened] = useState<Set<string>>(new Set())
  const told = useRef(onOpen)
  told.current = onOpen
  const off = !!kinds && (kind ? !kinds.includes(kind) : !kinds.length)
  const isOpen = !!spot && !off
  useEffect(() => { told.current?.(isOpen) }, [isOpen])
  if (off) return null

  const files = [...new Set(hands.map(h => h.fileId))]
    .sort((a, b) => Number(b === fileId) - Number(a === fileId))
    .map(id => { const own = hands.filter(h => h.fileId === id); return { id, title: own[0].title, places: placesOf(own) } })
  const label = "Raised hands"
  return (
    <span ref={at} className="ph-spot">
      <style>{CSS}</style>
      <button type="button" className={`${className || "vb-btn"}${isOpen && !className ? " vb-on" : ""}`} aria-haspopup="dialog" aria-expanded={isOpen}
        aria-label={hands.length ? `${label} (${hands.length})` : label} title="Students who asked for help. Only trainers see this list" onClick={toggle}>
        <Hand size={14} aria-hidden="true" /> <span className={className ? "max-sm:hidden" : "vb-label vb-label-roomy"}>{label}</span>
        {hands.length > 0 && <span className="ph-num">{hands.length}</span>}
      </button>
      {spot && createPortal(
        <div ref={menu} className="ph-menu" style={spot} role="dialog" aria-label={label} onClick={e => e.stopPropagation()}>
          <div className="ph-head"><b>{label}</b><small>Only trainers see this list</small></div>
          {!files.length && <p className="ph-none">No hands raised now</p>}
          {files.map(f => (
            <section key={f.id} className="ph-file">
              {f.places.some(p => p.label) && <h4><span title={f.title}>{f.title}</span>{f.id === fileId && <em>Open now</em>}</h4>}
              {f.places.map(p => {
                const shown = p.hands.some(h => opened.has(h.id))
                const flip = (e: React.MouseEvent) => {
                  const box = e.currentTarget.parentElement
                  setOpened(s => {
                    const next = new Set(s)
                    p.hands.forEach(h => (shown ? next.delete(h.id) : next.add(h.id)))
                    return next
                  })
                  // The names of a place at the end of the list would open below its edge
                  requestAnimationFrame(() => box?.scrollIntoView({ block: "nearest" }))
                }
                return (
                  <div key={p.label}>
                    <button type="button" className="ph-row" aria-expanded={shown} onClick={flip}>
                      <span><b>{p.label || f.title}</b> · {p.hands.length} hand{p.hands.length === 1 ? "" : "s"} raised</span>
                      <ChevronDown size={15} aria-hidden="true" />
                    </button>
                    {shown && (
                      <ol>
                        {p.hands.map(h => (
                          <li key={h.id}><span>{h.name}</span><time dateTime={h.at}>{p.spread && `${placeText(h)} · `}{raisedAt(h.at)}</time></li>
                        ))}
                      </ol>
                    )}
                  </div>
                )
              })}
            </section>
          ))}
        </div>,
        overAll(),
      )}
    </span>
  )
}

/** In a viewer's bar: Raise hand for a student, the raised hands for a trainer. Nothing while Private help is off for the type. */
export function PrivateHelp({ teacher, kind, courseId, ...file }: HelpFile & { teacher?: boolean; className?: string }) {
  if (!kind || !courseId) return null
  return teacher
    ? <RaisedHands courseId={courseId} kind={kind} fileId={file.fileId} className={file.className} />
    : <RaiseHand kind={kind} courseId={courseId} {...file} />
}
