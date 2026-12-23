"use client"

// Whiteboard in the PPT and PDF viewers (Course Setup › Resource Type › PPT /
// PDF › Whiteboard), like the pen tools of a classroom board:
//   • The trainer's bar has a Whiteboard button. It opens a floating toolbar:
//     mouse, move, pen, highlighter, eraser, shapes, text, colours, thickness,
//     undo / redo, clear, blank boards. It can be dragged anywhere.
//   • What is drawn belongs to its slide / page and comes back with it.
//   • Students in the class see it live and can't draw (boardStore.ts). When
//     the trainer writes on another slide than theirs, a note takes them there.
//   • Closing the whiteboard (or the file) with something drawn asks: Save (it
//     stays in this browser until 8 that night, localBoards.ts) or Don't save.
// Off in Course Setup, nothing runs and nothing shows.
import React, { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  ArrowUpRight, ChevronLeft, ChevronRight, Circle, Eraser, GripVertical, Highlighter, MousePointer2, Move,
  PenLine, Plus, Presentation, Redo2, Slash, Square, Trash2, Type, Undo2, X, type LucideIcon,
} from "lucide-react"
import { BarButton, ConfirmBox } from "../ViewerBar"
import { BoardStore, blankKey, boundsOf, LINE_HEIGHT, MAX_BOARDS, MAX_POINTS, pageKey, strokePath, touches, type BoardItem, type BoardView, type ItemType } from "./boardStore"
import { clearsAt } from "./localBoards"

/** Whiteboard is on for this type in the course's settings. */
export const whiteboardOn = (resourcesType: any, kind: "ppt" | "pdf"): boolean => {
  const type = resourcesType?.iDo?.[kind]
  return type?.enabled === true && type?.whiteboard === true
}

type Tool = "mouse" | "move" | "eraser" | ItemType

const COLORS = ["#111827", "#dc2626", "#2563eb", "#16a34a", "#ea580c", "#9333ea", "#facc15", "#ffffff"]
const COLOR_NAMES = ["Black", "Red", "Blue", "Green", "Orange", "Purple", "Yellow", "White"]
// In thousandths of the slide's width
const WIDTHS = [2, 4, 8, 14]
const HL_WIDTHS = [14, 22, 32, 46]
const TEXT_SIZES = [18, 26, 38, 56]
const ERASER = 10

interface Pens { tool: Tool; color: string; hlColor: string; size: number }

export interface Whiteboard {
  store: BoardStore | null
  teacher: boolean
  word: "slide" | "page"
  /** The slide / page on show; null = this viewer can't tell (Office Online). */
  place: number | null
  view: BoardView
  toggle: () => void
  /** The trainer closes the whiteboard, or (`then`) the file: Save or not is being asked. */
  asking: { then?: () => void } | null
  setAsking: (asking: { then?: () => void } | null) => void
  /** The question is answered: the drawing is let go; the next opening starts from what was saved. */
  drop: () => void
  pens: Pens
  setPens: React.Dispatch<React.SetStateAction<Pens>>
  /** The page last drawn on: in a PDF two can be in view. */
  drawnOn: React.RefObject<string | null>
  /** Student: the blank board was put away. */
  away: boolean
  setAway: (away: boolean) => void
}

const HIDDEN: BoardView = { shown: false, board: 0, boards: 0, place: null }
const never = () => () => {}

export function useWhiteboard({ enabled, teacher, courseId, fileId, kind, place }: {
  enabled: boolean
  teacher: boolean
  courseId?: string
  fileId?: string
  kind: "ppt" | "pdf"
  place: number | null
}): Whiteboard | null {
  const on = enabled && !!courseId && !!fileId
  const [store, setStore] = useState<BoardStore | null>(null)
  const [wanted, setWanted] = useState(false) // the trainer pressed the button
  const [pens, setPens] = useState<Pens>({ tool: "pen", color: "#dc2626", hlColor: "#facc15", size: 1 })
  const [away, setAway] = useState(false)
  const [asking, setAsking] = useState<Whiteboard["asking"]>(null)
  const drawnOn = useRef<string | null>(null)
  const answered = useRef(false)
  const placeRef = useRef(place)
  placeRef.current = place

  const running = on && (!teacher || wanted)
  useEffect(() => {
    if (!running) return
    const s = new BoardStore({ courseId: courseId!, fileId: fileId!, kind }, teacher)
    if (teacher) s.setView(showing(s, placeRef.current))
    answered.current = false
    const night = teacher ? setInterval(() => s.nightly(), 60 * 1000) : undefined
    s.start()
    setStore(s)
    // The browser's own question when the tab is closed with something unsaved
    const onLeave = (e: BeforeUnloadEvent) => { if (s.needsSave()) e.preventDefault() }
    window.addEventListener("beforeunload", onLeave)
    return () => { clearInterval(night); window.removeEventListener("beforeunload", onLeave); s.stop(answered.current); setStore(null); setAsking(null) }
  }, [running, courseId, fileId, kind, teacher])

  // On to another slide: away from the blank board, back on the file
  useEffect(() => {
    if (teacher && place !== null) store?.setView({ place: pageKey(place), board: 0 })
  }, [teacher, store, place])

  const view = useSyncExternalStore(store?.subscribe ?? never, () => store?.view ?? HIDDEN, () => HIDDEN)
  useEffect(() => { if (!view.board) setAway(false) }, [view.board])

  // Undo / redo with the keys, as everywhere
  useEffect(() => {
    if (!teacher || !store || !view.shown) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (!(e.ctrlKey || e.metaKey) || e.altKey || t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return
      const key = e.key.toLowerCase()
      if (key !== "z" && key !== "y") return
      e.preventDefault()
      const pages = inView({ view, place: placeRef.current, kind })
      if (key === "y" || e.shiftKey) store.redo(pages)
      else store.undo(pages)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [teacher, store, view, kind])

  if (!on) return null
  return {
    store, teacher, place, view, pens, setPens, drawnOn, away, setAway, asking, setAsking,
    drop: () => { answered.current = true; setWanted(false) },
    word: kind === "ppt" ? "slide" : "page",
    toggle: () => {
      if (!store) setWanted(true)
      else if (!store.view.shown) store.setView(showing(store, place))
      else if (store.needsSave()) setAsking({})
      else store.setView({ shown: false })
    },
  }
}

/** Close the file: with something drawn and not saved, the trainer is asked first. */
export const closeWithBoard = (wb: Whiteboard | null, close: () => void) => {
  if (wb?.store?.needsSave()) wb.setAsking({ then: close })
  else close()
}

// Office Online doesn't say which slide it shows, so a drawing on it would stay
// over the next slide too: there the whiteboard is blank boards only.
const showing = (s: BoardStore, place: number | null): Partial<BoardView> =>
  place !== null ? { shown: true, place: pageKey(place) }
    : { shown: true, place: null, board: s.view.board || 1, boards: Math.max(1, s.view.boards) }

/** The pages Undo and Redo work on: what the trainer can see. */
const inView = ({ view, place, kind }: { view: BoardView; place: number | null; kind: "ppt" | "pdf" }) =>
  view.board ? [blankKey(view.board)]
    : place === null ? []
    : kind === "ppt" ? [pageKey(place)]
    : [pageKey(place - 1), pageKey(place), pageKey(place + 1)]

/** The trainer's button in the viewer's bar. */
export function WhiteboardButton({ wb }: { wb: Whiteboard | null }) {
  if (!wb?.teacher) return null
  const { shown } = wb.view
  return (
    <BarButton icon={<PenLine size={14} />} label="Whiteboard" on={shown} onClick={wb.toggle} extra
      title={shown ? "Close the whiteboard" : `Write on the ${wb.word}s — your class sees it live`} />
  )
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

const FONT = "'Poppins','Segoe UI',system-ui,sans-serif"

const Shape = memo(function Shape({ it }: { it: BoardItem }) {
  if (it.t === "text") {
    return (
      <text fontSize={it.w} fill={it.c} fontFamily={FONT} fontWeight={500} style={{ whiteSpace: "pre" }}>
        {(it.s || "").split("\n").map((line, i) => (
          <tspan key={i} x={it.p[0]} y={it.p[1] + (i * LINE_HEIGHT + 0.975) * it.w}>{line}</tspan>
        ))}
      </text>
    )
  }
  const line = { stroke: it.c, strokeWidth: it.w, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const }
  const [ax, ay, bx = ax, by = ay] = it.p
  switch (it.t) {
    case "pen": return <path d={strokePath(it.p)} {...line} />
    case "hl": return <path d={strokePath(it.p)} {...line} opacity={0.4} />
    case "line": return <path d={`M${ax} ${ay}L${bx} ${by}`} {...line} />
    case "arrow": {
      const a = Math.atan2(by - ay, bx - ax), len = 10 + it.w * 3
      const tip = (turn: number) => `${bx - len * Math.cos(a + turn)} ${by - len * Math.sin(a + turn)}`
      return <path d={`M${ax} ${ay}L${bx} ${by}M${tip(0.5)}L${bx} ${by}L${tip(-0.5)}`} {...line} />
    }
    case "rect": return <rect x={Math.min(ax, bx)} y={Math.min(ay, by)} width={Math.abs(bx - ax)} height={Math.abs(by - ay)} {...line} />
    case "oval": return <ellipse cx={(ax + bx) / 2} cy={(ay + by) / 2} rx={Math.abs(bx - ax) / 2} ry={Math.abs(by - ay) / 2} {...line} />
  }
})

interface Gesture {
  pointer: number
  tool: Tool
  page: string
  from: [number, number]
  last: [number, number]
  /** Pen: the strokes made (a very long one goes on as another). Else the item drawn or moved. */
  made: string[]
  item?: BoardItem
  erased: BoardItem[]
}

// A hand resting on the screen beside the stylus is not a finger drawing
const PALM_MS = 2000
let stylusAt = 0

const round = (n: number) => Math.round(n * 10) / 10
const ERASER_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26"><circle cx="13" cy="13" r="11" fill="white" fill-opacity=".7" stroke="#111827" stroke-width="1.5"/></svg>')}") 13 13, cell`

/**
 * The drawing on one slide, page or blank board. Goes over the slide's own box
 * (position: relative) and fills it.
 */
export function DrawLayer({ wb, page }: { wb: Whiteboard | null; page: string }) {
  if (!wb?.store || !wb.view.shown) return null
  return <Layer wb={wb} store={wb.store} page={page} />
}

function Layer({ wb, store, page }: { wb: Whiteboard; store: BoardStore; page: string }) {
  const items = useSyncExternalStore(store.subscribe, () => store.items(page), () => store.items(page))
  const box = useRef<HTMLDivElement>(null)
  const { tool, color, hlColor, size } = wb.pens
  const active = wb.teacher && tool !== "mouse"
  const gesture = useRef<Gesture | null>(null)

  const [picked, setPicked] = useState<string | null>(null)
  const [shift, setShift] = useState<{ id: string; dx: number; dy: number } | null>(null)
  const pickedItem = active && tool === "move" ? items.find(i => i.id === picked) : undefined

  // ── Text being typed
  type Typing = { x: number; y: number; s: string; c: string; w: number; page: string; was?: BoardItem }
  const [typing, setTyping] = useState<Typing | null>(null)
  const typingRef = useRef<Typing | null>(null)
  const type = useCallback((t: Typing | null) => { typingRef.current = t; setTyping(t) }, [])
  const finishText = useCallback(() => {
    const t = typingRef.current
    if (!t) return
    type(null)
    const s = t.s.replace(/\s+$/, "")
    if (s === (t.was?.s || "")) return
    const before = t.was ? [t.was] : []
    if (!s) {
      store.del(t.page, before.map(i => i.id))
      return store.remember(t.page, before, [])
    }
    const it = t.was ? { ...t.was, s } : store.newItem("text", t.c, t.w, [t.x, t.y], s)
    store.put(t.page, [it])
    store.remember(t.page, before, [it])
  }, [store, type])

  // ── One stroke, from pointer down to up
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = box.current!.getBoundingClientRect() // on-screen, like the pointer: any zoom cancels out
    return [round(((e.clientX - r.left) / r.width) * 1000), round(((e.clientY - r.top) / r.width) * 1000)]
  }
  const eraseTo = (g: Gesture, x: number, y: number) => {
    const [fx, fy] = g.last
    const steps = Math.max(1, Math.ceil(Math.hypot(x - fx, y - fy) / ERASER))
    const hit = store.items(g.page).filter(it => {
      for (let i = 1; i <= steps; i++) if (touches(it, fx + ((x - fx) * i) / steps, fy + ((y - fy) * i) / steps, ERASER)) return true
      return false
    })
    g.erased.push(...hit)
    store.del(g.page, hit.map(i => i.id))
  }
  const finish = useCallback(() => {
    const g = gesture.current
    gesture.current = null
    if (!g) return
    const now = store.items(g.page)
    if (g.tool === "eraser") store.remember(g.page, g.erased, [])
    else if (g.tool === "move") {
      setShift(null)
      const [dx, dy] = [round(g.last[0] - g.from[0]), round(g.last[1] - g.from[1])]
      if (!g.item || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) return
      const moved = { ...g.item, p: g.item.p.map((n, i) => round(n + (i % 2 ? dy : dx))) }
      store.put(g.page, [moved])
      store.remember(g.page, [g.item], [moved])
    } else {
      const made = now.filter(i => g.made.includes(i.id))
      // A click with a shape tool draws nothing
      const [ax, ay, bx, by] = made[0]?.p || []
      if (g.item && Math.hypot(bx - ax, by - ay) < 3) store.del(g.page, g.made)
      else store.remember(g.page, [], made)
    }
  }, [store])

  // Of two PDF pages in view, the class hears which one is written on
  const writeHere = () => {
    wb.drawnOn.current = page
    if (!wb.view.board) store.setView({ place: page })
  }

  const onDown = (e: React.PointerEvent) => {
    if (!active) return
    e.stopPropagation() // in full view the bar stays away while writing
    if (gesture.current) return
    const eraserEnd = e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32) !== 0)
    if (e.button !== 0 && !eraserEnd) return
    if (e.pointerType === "pen") stylusAt = Date.now()
    if (e.pointerType === "touch" && Date.now() - stylusAt < PALM_MS) return
    const does: Tool = eraserEnd ? "eraser" : tool
    if (does === "text") return // on click, below
    const [x, y] = at(e)
    const g: Gesture = { pointer: e.pointerId, tool: does, page, from: [x, y], last: [x, y], made: [], erased: [] }
    writeHere()
    if (does === "eraser") eraseTo(g, x, y)
    else if (does === "move") {
      g.item = [...items].reverse().find(it => touches(it, x, y, 8))
      setPicked(g.item?.id || null)
      if (!g.item) return
    } else {
      const free = does === "pen" || does === "hl"
      const it = store.newItem(does as ItemType, does === "hl" ? hlColor : color, (does === "hl" ? HL_WIDTHS : WIDTHS)[size], free ? [x, y] : [x, y, x, y])
      if (!free) g.item = it
      g.made.push(it.id)
      store.put(page, [it])
    }
    gesture.current = g
    try { box.current!.setPointerCapture(e.pointerId) } catch { /* the pointer is already up */ }
  }

  const onMove = (e: React.PointerEvent) => {
    if (!active) return
    e.stopPropagation()
    if (e.pointerType === "pen") stylusAt = Date.now()
    const g = gesture.current
    if (!g || g.pointer !== e.pointerId) return
    if (g.tool === "pen" || g.tool === "hl") {
      const all = e.nativeEvent.getCoalescedEvents?.() || []
      const p: number[] = []
      for (const ev of all.length ? all : [e]) {
        const [x, y] = at(ev)
        if (Math.hypot(x - g.last[0], y - g.last[1]) < 1.2) continue
        p.push(x, y)
        g.last = [x, y]
      }
      if (!p.length) return
      const id = g.made[g.made.length - 1]
      const it = store.items(g.page).find(i => i.id === id)
      if (!it) return // cleared meanwhile
      store.more(g.page, id, p)
      if (it.p.length + p.length > MAX_POINTS - 400) {
        const on = store.newItem(it.t, it.c, it.w, g.last)
        g.made.push(on.id)
        store.put(g.page, [on])
      }
      return
    }
    let [x, y] = at(e)
    if (g.tool === "eraser") eraseTo(g, x, y)
    else if (g.tool === "move") setShift({ id: g.item!.id, dx: x - g.from[0], dy: y - g.from[1] })
    else {
      const [ax, ay] = g.from
      if (e.shiftKey) {
        const dx = x - ax, dy = y - ay
        if (g.tool === "rect" || g.tool === "oval") {
          const s = Math.max(Math.abs(dx), Math.abs(dy))
          x = ax + s * (dx < 0 ? -1 : 1); y = ay + s * (dy < 0 ? -1 : 1)
        } else if (Math.abs(dx) > Math.abs(dy)) y = ay
        else x = ax
      }
      store.put(g.page, [{ ...g.item!, p: [ax, ay, x, y] }])
    }
    g.last = [x, y]
  }
  const onUp = (e: React.PointerEvent) => { if (gesture.current?.pointer === e.pointerId) finish() }

  const onClick = (e: React.MouseEvent) => {
    if (!active || tool !== "text" || typingRef.current) return
    const [x, y] = at(e)
    writeHere()
    const was = [...items].reverse().find(it => it.t === "text" && touches(it, x, y, 2))
    if (was) type({ x: was.p[0], y: was.p[1], s: was.s || "", c: was.c, w: was.w, page, was })
    else {
      const w = TEXT_SIZES[size]
      type({ x, y: round(y - w * 0.6), s: "", c: color, w, page })
    }
  }

  // Another slide, another tool, or the viewer closes: what was begun is kept
  useEffect(() => () => { finish(); finishText() }, [page, tool, finish, finishText])
  useEffect(() => { setPicked(null) }, [page, tool])

  useEffect(() => {
    if (!pickedItem) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if ((e.key !== "Delete" && e.key !== "Backspace") || t.isContentEditable || ["INPUT", "TEXTAREA"].includes(t.tagName)) return
      e.preventDefault()
      store.del(page, [pickedItem.id])
      store.remember(page, [pickedItem], [])
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [pickedItem, page, store])

  const frame = pickedItem && boundsOf(pickedItem)
  const move = shift && `translate(${shift.dx} ${shift.dy})`
  const lines = typing ? typing.s.split("\n") : []
  return (
    <div
      ref={box}
      data-wb-layer={page}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onClick={onClick}
      // A long press with a finger or stylus is not a right-click here
      onContextMenu={active ? e => { e.preventDefault(); e.stopPropagation() } : undefined}
      style={{
        position: "absolute", inset: 0, zIndex: 3, overflow: "hidden", containerType: "inline-size",
        pointerEvents: active ? "auto" : "none", touchAction: active ? "none" : undefined, userSelect: "none",
        cursor: tool === "eraser" ? ERASER_CURSOR : tool === "text" ? "text" : tool === "move" ? "move" : "crosshair",
      }}
    >
      <svg viewBox="0 0 1000 1000" aria-hidden style={{ display: "block", width: "100%", aspectRatio: "1", overflow: "visible", pointerEvents: "none" }}>
        {items.map(it => it.id !== typing?.was?.id && (
          <g key={it.id} transform={(shift?.id === it.id && move) || undefined}><Shape it={it} /></g>
        ))}
        {frame && (
          <rect x={frame[0] - 5} y={frame[1] - 5} width={frame[2] - frame[0] + 10} height={frame[3] - frame[1] + 10} rx={3}
            transform={move || undefined} fill="none" stroke="#0f766e" strokeWidth={1.5} strokeDasharray="6 4" />
        )}
      </svg>
      {typing && (
        <textarea
          data-wb-text
          autoFocus
          aria-label="Text on the whiteboard"
          value={typing.s}
          maxLength={1000}
          rows={lines.length}
          onChange={e => type({ ...typing, s: e.target.value })}
          onBlur={finishText}
          onKeyDown={e => {
            e.stopPropagation()
            if (e.key === "Escape") type(null)
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finishText() }
          }}
          onPointerDown={e => e.stopPropagation()}
          onClick={e => e.stopPropagation()}
          style={{
            position: "absolute", left: `${typing.x / 10}cqw`, top: `${typing.y / 10}cqw`,
            width: `${Math.max(4, ...lines.map(l => l.length * 0.72 + 1))}em`, maxWidth: `${100 - typing.x / 10}cqw`,
            fontSize: `${typing.w / 10}cqw`, lineHeight: LINE_HEIGHT, fontFamily: FONT, fontWeight: 500, color: typing.c,
            padding: 0, margin: 0, border: "none", outline: "1.5px dashed #0f766e", outlineOffset: 3, borderRadius: 2,
            background: "transparent", resize: "none", overflow: "hidden", whiteSpace: "pre",
          }}
        />
      )}
    </div>
  )
}

/** A blank board over the stage, 16:9 as large as fits: the same shape for the class. */
export function BlankBoard({ wb }: { wb: Whiteboard | null }) {
  if (!blankShown(wb)) return null
  return (
    <div className="wb-blank" style={{ position: "absolute", inset: 0, zIndex: 18, containerType: "size", display: "flex", alignItems: "center", justifyContent: "center", background: "#E2E5EA" }}>
      <style>{".wb-blank ~ .tst-corner { display: none; }"}</style>
      <div style={{ position: "relative", width: "min(100cqw - 12px, (100cqh - 12px) * 16 / 9)", aspectRatio: "16 / 9", background: "#fff", borderRadius: 8, boxShadow: "0 6px 24px rgba(0,0,0,.12)", overflow: "hidden" }}>
        <DrawLayer wb={wb} page={blankKey(wb!.view.board)} />
      </div>
    </div>
  )
}
/** A blank board lies over the file now. */
export const blankShown = (wb: Whiteboard | null): boolean => !!wb?.store && wb.view.shown && wb.view.board > 0 && !wb.away

// ─── Toolbar ─────────────────────────────────────────────────────────────────

const CSS = `
  .wb-space { position: absolute; inset: 10px; z-index: 40; pointer-events: none; }
  .wb-bar {
    position: absolute; pointer-events: auto; max-width: 100%; width: max-content;
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 2px; padding: 5px;
    border-radius: 14px; background: #fff; border: 1px solid #d9dcdf; box-shadow: 0 10px 30px rgba(15,23,42,.22);
    font-family: 'Poppins','Segoe UI',system-ui,sans-serif; user-select: none; touch-action: manipulation;
  }
  .wb-b {
    display: inline-flex; align-items: center; justify-content: center; gap: 4px; width: 34px; height: 36px; flex-shrink: 0;
    border: none; border-radius: 9px; background: transparent; color: #27303b; cursor: pointer; transition: background .1s, color .1s;
  }
  .wb-b:hover:not(:disabled) { background: #eef2f1; }
  .wb-b:disabled { opacity: .3; cursor: not-allowed; }
  .wb-b[aria-pressed=true] { background: #0f766e; color: #fff; }
  .wb-b:focus-visible, .wb-c:focus-visible { outline: 2px solid #0f766e; outline-offset: 1px; }
  .wb-grip { width: 20px; cursor: grab; color: #8b939c; touch-action: none; }
  .wb-grip:active { cursor: grabbing; }
  .wb-gap { width: 1px; height: 24px; margin: 0 4px; background: #e3e6e8; flex-shrink: 0; }
  .wb-c {
    position: relative; width: 22px; height: 22px; margin: 0 2px; padding: 0; flex-shrink: 0; border-radius: 999px;
    border: 1px solid rgba(15,23,42,.25); cursor: pointer; overflow: hidden;
  }
  .wb-c[aria-pressed=true] { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #0f766e; }
  .wb-c input { position: absolute; inset: -8px; width: 48px; height: 48px; opacity: 0; cursor: pointer; }
  .wb-group { display: inline-flex; align-items: center; flex-shrink: 0; }
  .wb-n { font-size: 12px; font-weight: 600; color: #27303b; font-variant-numeric: tabular-nums; min-width: 32px; text-align: center; }
  .wb-live { display: inline-flex; align-items: center; gap: 5px; padding: 0 8px; font-size: 11px; font-weight: 600; white-space: nowrap; cursor: help; }
  .wb-live > i { width: 7px; height: 7px; border-radius: 999px; background: currentColor; }
  .wb-b[data-size] { width: 26px; }
  /* A touch board: room for a finger */
  @media (pointer: coarse) {
    .wb-b { width: 42px; height: 42px; }
    .wb-b[data-size] { width: 34px; }
    .wb-grip { width: 30px; }
    .wb-c { width: 28px; height: 28px; margin: 0 3px; }
  }
  .wb-note {
    position: absolute; left: 50%; bottom: 6px; transform: translateX(-50%); pointer-events: auto; max-width: 100%;
    display: flex; align-items: center; gap: 10px; padding: 6px 6px 6px 14px; border-radius: 999px;
    background: #12312e; color: #fff; font: 500 13px 'Poppins','Segoe UI',system-ui,sans-serif; box-shadow: 0 8px 24px rgba(15,23,42,.28);
  }
  .wb-note button { height: 30px; padding: 0 14px; border: none; border-radius: 999px; background: #fff; color: #12312e; font: inherit; font-weight: 600; cursor: pointer; white-space: nowrap; }
`

const TOOLS: { tool: Tool; Icon: LucideIcon; label: string }[] = [
  { tool: "move", Icon: Move, label: "Move — drag something you drew; Delete removes it" },
  { tool: "pen", Icon: PenLine, label: "Pen" },
  { tool: "hl", Icon: Highlighter, label: "Highlighter" },
  { tool: "eraser", Icon: Eraser, label: "Eraser — rub over what should go" },
  { tool: "line", Icon: Slash, label: "Line" },
  { tool: "arrow", Icon: ArrowUpRight, label: "Arrow" },
  { tool: "rect", Icon: Square, label: "Rectangle" },
  { tool: "oval", Icon: Circle, label: "Circle" },
  { tool: "text", Icon: Type, label: "Text — click where it should go" },
]
const SIZE_NAMES = ["Thin", "Medium", "Thick", "Extra thick"]

/** The trainer's floating toolbar; for a student, the note about the trainer's board. In the viewer's outer box. */
export function WhiteboardTools({ wb, onGo }: { wb: Whiteboard | null; onGo: (place: number) => void }) {
  if (!wb?.store) return null
  return (
    <>
      {wb.view.shown && (
        <div className="wb-space">
          <style>{CSS}</style>
          {wb.teacher ? <Toolbar wb={wb} store={wb.store} /> : <Note wb={wb} store={wb.store} onGo={onGo} />}
        </div>
      )}
      {wb.asking && <SaveQuestion wb={wb} store={wb.store} />}
    </>
  )
}

/** Keep the drawing in this browser until 8 in the evening, or not: asked when the trainer closes the whiteboard or the file. */
function SaveQuestion({ wb, store }: { wb: Whiteboard; store: BoardStore }) {
  const [failed, setFailed] = useState(false)
  const then = wb.asking?.then
  const today = new Date(clearsAt(Date.now())).getDate() === new Date().getDate()
  const answer = (save: boolean) => {
    if (save && !store.save()) return setFailed(true)
    wb.setAsking(null)
    wb.drop()
    then?.()
  }
  return (
    <ConfirmBox
      title="Save this whiteboard?"
      onEscape={() => wb.setAsking(null)}
      text={failed ? <b role="alert">Could not save: this browser has no room for the drawing.</b>
        : <>
          <b>Save</b>: the drawing stays on this computer until 8 PM {today ? "today" : "tomorrow"}, then it is cleared.<br />
          <b>Don&apos;t save</b>: {store.saved ? "only what you saved before stays." : "the drawing is removed."}
        </>}
    >
      <button type="button" className="vb-cf-btn" onClick={() => wb.setAsking(null)}>Cancel</button>
      <button type="button" className="vb-cf-btn" onClick={() => answer(false)}>Don&apos;t save</button>
      <button type="button" className="vb-cf-btn vb-cf-save" onClick={() => answer(true)}>Save</button>
    </ConfirmBox>
  )
}

function Toolbar({ wb, store }: { wb: Whiteboard; store: BoardStore }) {
  const { view, pens, setPens, place, word } = wb
  const { tool, color, hlColor, size } = pens
  const pages = inView({ view, place, kind: word === "slide" ? "ppt" : "pdf" })
  const drawn = wb.drawnOn.current
  const target = pages.length === 3 ? (drawn && pages.includes(drawn) ? drawn : pages[1]) : pages[0]
  const use = <T,>(read: () => T) => useSyncExternalStore(store.subscribe, read, read)
  const canUndo = use(() => store.canUndo(pages))
  const canRedo = use(() => store.canRedo(pages))
  const empty = use(() => !target || !store.items(target).length)
  const link = use(() => store.link)

  // Where it floats, as a share of the free room: it stays inside at any size
  const [spot, setSpot] = useState({ x: 0.5, y: 1 })
  const bar = useRef<HTMLDivElement>(null)
  const grab = useRef<{ dx: number; dy: number } | null>(null)
  const drag = (e: React.PointerEvent) => {
    const el = bar.current, room = el?.parentElement?.getBoundingClientRect()
    if (!grab.current || !el || !room) return
    const r = el.getBoundingClientRect()
    const share = (v: number, free: number) => (free > 0 ? Math.max(0, Math.min(1, v / free)) : 0.5)
    setSpot({
      x: share(e.clientX - grab.current.dx - room.left, room.width - r.width),
      y: share(e.clientY - grab.current.dy - room.top, room.height - r.height),
    })
  }

  const isHl = tool === "hl"
  const inks = isHl || tool === "pen" || tool === "text" || ["line", "arrow", "rect", "oval"].includes(tool)
  const ink = isHl ? hlColor : color
  const setInk = (c: string) => setPens(p => (p.tool === "hl" ? { ...p, hlColor: c } : { ...p, color: c, tool: inks ? p.tool : "pen" }))
  const noPage = !view.board && place === null
  const B = (props: { label: string; Icon: LucideIcon; onClick: () => void; pressed?: boolean; disabled?: boolean }) => (
    <button type="button" className="wb-b" title={props.label} aria-label={props.label.split(" — ")[0]} aria-pressed={props.pressed}
      disabled={props.disabled} onClick={props.onClick}><props.Icon size={18} /></button>
  )
  const live = link === "live"
  return (
    <div
      ref={bar}
      className="wb-bar"
      role="toolbar"
      aria-label="Whiteboard"
      style={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%`, transform: `translate(${-spot.x * 100}%, ${-spot.y * 100}%)` }}
      // The keys stay with the slides (Space = next), and a text being typed is finished first
      onPointerDownCapture={() => { const t = document.activeElement as HTMLElement | null; if (t?.matches("[data-wb-text]")) t.blur() }}
      onMouseDown={e => { if (!(e.target as HTMLElement).matches("input")) e.preventDefault() }}
    >
      <span className="wb-b wb-grip" title="Drag the toolbar" aria-hidden
        onPointerDown={e => {
          const r = bar.current!.getBoundingClientRect()
          grab.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={drag}
        onPointerUp={() => { grab.current = null }}
        onPointerCancel={() => { grab.current = null }}
      ><GripVertical size={18} /></span>

      {B({ label: `Mouse — use the ${word}s as usual`, Icon: MousePointer2, pressed: tool === "mouse", onClick: () => setPens(p => ({ ...p, tool: "mouse" })) })}
      {TOOLS.map(t => <React.Fragment key={t.tool}>
        {B({ label: t.label, Icon: t.Icon, pressed: tool === t.tool, disabled: noPage, onClick: () => setPens(p => ({ ...p, tool: t.tool })) })}
      </React.Fragment>)}
      <span className="wb-gap" />

      <span className="wb-group">
        {COLORS.map((c, i) => (
          <button key={c} type="button" className="wb-c" style={{ background: c }} title={COLOR_NAMES[i]} aria-label={COLOR_NAMES[i]}
            aria-pressed={ink === c} onClick={() => setInk(c)} />
        ))}
        <label className="wb-c" title="Another colour" aria-label="Another colour"
          style={{ background: COLORS.includes(ink) ? "conic-gradient(#ef4444,#eab308,#22c55e,#06b6d4,#6366f1,#ec4899,#ef4444)" : ink }}>
          <input type="color" value={ink} onChange={e => setInk(e.target.value)} />
        </label>
      </span>
      <span className="wb-group">
        {SIZE_NAMES.map((name, i) => (
          <button key={name} type="button" className="wb-b" data-size title={name} aria-label={name} aria-pressed={size === i}
            onClick={() => setPens(p => ({ ...p, size: i }))}>
            <span style={{ width: 6 + i * 4, height: 6 + i * 4, borderRadius: 99, background: "currentColor" }} />
          </button>
        ))}
      </span>
      <span className="wb-gap" />

      {B({ label: "Undo — Ctrl+Z", Icon: Undo2, disabled: !canUndo, onClick: () => store.undo(pages) })}
      {B({ label: "Redo — Ctrl+Y", Icon: Redo2, disabled: !canRedo, onClick: () => store.redo(pages) })}
      {B({ label: view.board ? "Clear this board" : `Clear this ${word}`, Icon: Trash2, disabled: empty, onClick: () => target && store.clear(target) })}
      <span className="wb-gap" />

      <span className="wb-group">
        {B({
          label: view.board ? `Back to the ${word}` : "Blank board", Icon: Presentation, pressed: view.board > 0,
          onClick: () => store.setView(view.board ? { board: 0 } : { board: Math.max(1, view.boards), boards: Math.max(1, view.boards) }),
        })}
        {view.board > 0 && <>
          {B({ label: "Previous board", Icon: ChevronLeft, disabled: view.board <= 1, onClick: () => store.setView({ board: view.board - 1 }) })}
          <span className="wb-n">{view.board} / {view.boards}</span>
          {B({ label: "Next board", Icon: ChevronRight, disabled: view.board >= view.boards, onClick: () => store.setView({ board: view.board + 1 }) })}
          {B({ label: "New board", Icon: Plus, disabled: view.boards >= MAX_BOARDS, onClick: () => store.setView({ board: view.boards + 1, boards: view.boards + 1 }) })}
        </>}
      </span>
      <span className="wb-live" style={{ color: live ? "#15803d" : "#b45309" }}
        title={live ? "Students who have this file open see what you draw"
          : link === "refused" ? "Your class can't see this drawing. Check that Whiteboard is on in Course Setup"
          : "No connection to the class. They get the drawing when it is back"}>
        <i />{live ? "Live" : "Not live"}
      </span>
      {B({ label: "Close the whiteboard", Icon: X, onClick: wb.toggle })}
    </div>
  )
}

function Note({ wb, store, onGo }: { wb: Whiteboard; store: BoardStore; onGo: (place: number) => void }) {
  const { view, place, word, away, setAway } = wb
  const drawn = useSyncExternalStore(store.subscribe, () => !!view.place && store.items(view.place).length > 0, () => false)
  if (view.board) {
    return (
      <div className="wb-note" role="status">
        Your trainer&apos;s whiteboard
        <button type="button" onClick={() => setAway(!away)}>{away ? "Show" : "Hide"}</button>
      </div>
    )
  }
  const there = Number(view.place?.slice(1))
  if (!drawn || place === null || !there || there === place) return null
  return (
    <div className="wb-note" role="status">
      Your trainer is writing on {word} {there}
      <button type="button" onClick={() => onGo(there)}>Go there</button>
    </div>
  )
}
