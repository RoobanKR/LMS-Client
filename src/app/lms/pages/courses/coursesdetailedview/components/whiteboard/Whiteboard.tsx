"use client"

// Whiteboard in the PPT and PDF viewers (Course Setup › Resource Type › PPT /
// PDF › Whiteboard), like the pen tools of a classroom board:
//   • The trainer's bar has a Whiteboard button. The slide stays whole and as it
//     is; a white board to write on comes under it (BoardArea.tsx), and a column
//     with the tools on the right (WhiteboardPanel): pen, highlighter, eraser,
//     text, colours, thickness, undo / redo, clear, more boards, Save / Save as,
//     and when needed moving, shapes, more colours and the saved notes. The lines
//     between the parts can be dragged.
//   • Every slide / page has whiteboards of its own; they come back with it. With
//     "Write on the slide too" the pens also write on the slide itself.
//   • Save as keeps the drawing as a teacher note (teacherNotes.tsx): the
//     students can open it on its slides from then on, in class or after.
//   • Students in the class can open the board live and can't draw
//     (boardStore.ts). When the trainer writes on another slide than theirs, a
//     button takes them there (BoardArea.tsx).
//   • Closing the whiteboard (or the file) with something new drawn asks: Save
//     for students (a teacher note), Keep for today (in this browser until 8 that
//     night, localBoards.ts) or Don't save.
// Off in Course Setup, nothing runs and nothing shows.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import {
  ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Circle, Eraser, FilePlus2, FolderOpen, Highlighter, Loader2, MousePointer2, Move,
  PenLine, Plus, Redo2, Save, SaveAll, Slash, Square, Trash2, Type, Undo2, X, type LucideIcon,
} from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { BarButton, ConfirmBox } from "../ViewerBar"
import {
  BoardStore, blankKey, boundsOf, keysFor, LINE_HEIGHT, MAX_BOARDS, MAX_POINTS, pageKey, placeOf, sheetKey, strokePath, touches,
  type BoardItem, type BoardView, type ItemType,
} from "./boardStore"
import { Grip, useKeptSize } from "./Grip"
import { clearsAt } from "./localBoards"
import { nextNoteName, placesOf, placesText, useTeacherNotes, type TeacherNote, type TeacherNotes } from "./teacherNotes"

/** Whiteboard is on for this type in the course's settings. */
export const whiteboardOn = (resourcesType: any, kind: "ppt" | "pdf"): boolean => {
  const type = resourcesType?.iDo?.[kind]
  return type?.enabled === true && type?.whiteboard === true
}

type Tool = "mouse" | "move" | "eraser" | ItemType

// The first five are always there, the others with "More tools"
const COLORS = ["#111827", "#dc2626", "#2563eb", "#16a34a", "#facc15", "#ea580c", "#9333ea", "#ffffff"]
const COLOR_NAMES = ["Black", "Red", "Blue", "Green", "Yellow", "Orange", "Purple", "White"]
const MAIN_COLORS = 5
// In thousandths of the board's width
const WIDTHS = [2, 4, 8, 14]
const HL_WIDTHS = [14, 22, 32, 46]
const TEXT_SIZES = [18, 26, 38, 56]
const ERASER = 10
// A line that runs over the board's edge is kept this far beyond it: out of sight, and no further
const OVER = 26

interface Pens { tool: Tool; color: string; hlColor: string; size: number }

/** Something the trainer wrote for this slide, to look at. */
export interface Writing {
  /** The note's; "live" = the board of the class now */
  id: string
  name: string
  /** null = live */
  note: TeacherNote | null
  /** Its whiteboards in order, as keys of the drawing */
  boards: string[]
  /** There is something on the slide itself too */
  ink: boolean
}

export interface Whiteboard {
  store: BoardStore | null
  notes: TeacherNotes
  teacher: boolean
  word: "slide" | "page"
  /** The slide / page on show; null = this viewer can't tell (Office Online). */
  place: number | null
  view: BoardView
  /** The trainer has it open to write. */
  writing: boolean
  /** Else: what there is to look at for this slide, the class's board first, then the newest note. */
  writings: Writing[]
  /** The one of them that is looked at, or comes first */
  here: Writing | null
  toggle: () => void
  /** The trainer goes on with a note of theirs. */
  edit: (note: TeacherNote) => void
  /** The trainer closes the whiteboard, or (`then`) the file: Save or not is being asked. */
  asking: { then?: () => void } | null
  setAsking: (asking: { then?: () => void } | null) => void
  /** The question is answered: the drawing is let go; the next opening starts from what was saved. */
  drop: () => void
  pens: Pens
  setPens: React.Dispatch<React.SetStateAction<Pens>>
  /** The pens write on the slide itself too. */
  onSlide: boolean
  setOnSlide: (on: boolean) => void
}

const HIDDEN: BoardView = { shown: false, sheet: 1, board: 0, boards: 0, place: null }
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
  const word = kind === "ppt" ? "slide" : "page"
  const notes = useTeacherNotes({ enabled: on, courseId, fileId, kind })
  const [store, setStore] = useState<BoardStore | null>(null)
  const [wanted, setWanted] = useState(false) // the trainer pressed the button
  const [pens, setPens] = useState<Pens>({ tool: "pen", color: "#dc2626", hlColor: "#facc15", size: 1 })
  const [onSlide, setOnSlide] = useState(false)
  const [asking, setAsking] = useState<Whiteboard["asking"]>(null)
  const answered = useRef(false)
  const startNote = useRef<TeacherNote | null>(null)
  const placeRef = useRef(place)
  placeRef.current = place

  const running = on && (!teacher || wanted)
  useEffect(() => {
    if (!running) return
    const s = new BoardStore({ courseId: courseId!, fileId: fileId!, kind }, teacher)
    if (startNote.current) s.startWith(startNote.current)
    startNote.current = null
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

  // On to another slide: its own whiteboard. (Just opened on this one, it shows what it was opened with.)
  const known = useRef<BoardStore | null>(null)
  useEffect(() => {
    if (teacher && store && place !== null && (known.current === store || store.view.place !== pageKey(place))) store.goTo(pageKey(place))
    known.current = store
  }, [teacher, store, place])

  const view = useSyncExternalStore(store?.subscribe ?? never, () => store?.view ?? HIDDEN, () => HIDDEN)
  const writing = teacher && view.shown
  const writings = useWritings(teacher ? null : store, notes.list, place)
  const here = writings.find(w => w.id === notes.picked) || writings[0] || null
  // The trainer starts to write on this slide: that comes before an older note
  const live = !!writings[0] && !writings[0].note
  const was = useRef({ live, place })
  const { pick } = notes
  useEffect(() => {
    if (live && !was.current.live && was.current.place === place) pick(undefined)
    was.current = { live, place }
  }, [live, place, pick])
  // Opened again after a reload: Save goes over the note it already is
  const link = useSyncExternalStore(store?.subscribe ?? never, () => store?.link, () => undefined)
  useEffect(() => {
    if (teacher) store?.findNote(notes.list.filter(n => n.mine))
  }, [teacher, store, link, notes.list])

  // Undo / redo with the keys, as everywhere
  useEffect(() => {
    if (!writing || !store) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (!(e.ctrlKey || e.metaKey) || e.altKey || t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return
      const key = e.key.toLowerCase()
      if (key !== "z" && key !== "y") return
      e.preventDefault()
      const pages = inUse({ view, place: placeRef.current, word, onSlide })
      if (key === "y" || e.shiftKey) store.redo(pages)
      else store.undo(pages)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [writing, store, view, word, onSlide])

  if (!on) return null
  return {
    store, notes, teacher, word, place, view, writing, writings, here, pens, setPens, onSlide, setOnSlide, asking, setAsking,
    drop: () => { answered.current = true; setWanted(false) },
    toggle: () => {
      if (!store) setWanted(true)
      else if (!store.view.shown) store.setView(showing(store, place))
      else if (store.needsSave()) setAsking({})
      else store.setView({ shown: false })
    },
    edit: note => {
      notes.setOpen(false)
      notes.read(null)
      if (!store) {
        startNote.current = note
        return setWanted(true)
      }
      if (store.note?.id !== note.id) store.startWith(note)
      store.setView(showing(store, place))
    },
  }
}

const liveKeys = (store: BoardStore | null, place: number | null): string => {
  if (!store?.view.shown) return ""
  const { board } = store.view
  const loose = board && store.items(blankKey(board)).length ? [blankKey(board)] : []
  return [...loose, ...(place === null ? [] : store.keysOn(place))].join(" ")
}

/** What there is to look at for this slide: the class's board (`store`) first, then the newest note. */
function useWritings(store: BoardStore | null, notes: TeacherNote[], place: number | null): Writing[] {
  // As one text: one more line on a board changes nothing here
  const now = useSyncExternalStore(store?.subscribe ?? never, () => liveKeys(store, place), () => "")
  return useMemo(() => {
    const keys = now ? now.split(" ") : []
    // A note the trainer goes on with at this moment is the class's board already
    const strokes = new Set(keys.flatMap(k => store!.items(k).map(i => i.id)))
    const saved = [...notes].reverse().flatMap((note): Writing[] => {
      const its = keysFor(Object.entries(note.pages), place)
      if (!its.length || its.some(k => note.pages[k].some(i => strokes.has(i.id)))) return []
      return [{ id: note.id, name: note.name, note, boards: its.filter(k => k[0] !== "p"), ink: its.some(k => k[0] === "p") }]
    })
    // What is on the slide itself shows at once in the class: nothing to open
    const boards = keys.filter(k => k[0] !== "p")
    return boards.length ? [{ id: "live", name: "", note: null, boards, ink: false }, ...saved] : saved
  }, [now, notes, place, store])
}

/** Close the file: with something drawn and not saved, the trainer is asked first. */
export const closeWithBoard = (wb: Whiteboard | null, close: () => void) => {
  if (wb?.store?.needsSave()) wb.setAsking({ then: close })
  else close()
}

/** The whiteboard has its place under the slides now: written on, or looked at. */
export const boardOpen = (wb: Whiteboard | null): boolean =>
  !!wb && (wb.writing || !!wb.notes.reading || (wb.notes.open && !!wb.here?.boards.length))

/** For the slides' part of the viewer's middle column: with the whiteboard under it, the slide fits what is left (--slide-max). */
export const stageStyle = (board: boolean): React.CSSProperties => ({
  position: "relative", flex: "1 1 0", minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden",
  ...(board ? { containerType: "size", "--slide-max": "calc(100cqh - 12px)", "--slide-min": "0px" } : {}),
} as React.CSSProperties)

// Office Online doesn't say which slide it shows, so there the boards belong to no slide
const showing = (s: BoardStore, place: number | null): Partial<BoardView> =>
  place !== null ? { shown: true, place: pageKey(place) }
    : { shown: true, place: null, board: s.view.board || 1, boards: Math.max(1, s.view.boards) }

/** The whiteboard on show, as a key of the drawing. */
export const boardKey = (view: BoardView, place: number | null): string =>
  view.board || place === null ? blankKey(view.board || 1) : sheetKey(place, view.sheet)

/** What Undo and Redo work on: the board on show, and the slides the trainer can write on. */
const inUse = ({ view, place, word, onSlide }: Pick<Whiteboard, "view" | "place" | "word" | "onSlide">): string[] => {
  const slides = !onSlide || place === null ? [] : word === "slide" ? [place] : [place - 1, place, place + 1]
  return [boardKey(view, place), ...slides.map(pageKey)]
}

/** The trainer's button in the viewer's bar. */
export function WhiteboardButton({ wb }: { wb: Whiteboard | null }) {
  if (!wb?.teacher) return null
  return (
    <BarButton icon={<PenLine size={14} />} label="Whiteboard" on={wb.writing} onClick={wb.toggle} extra
      title={wb.writing ? "Close the whiteboard" : `Write on a whiteboard under the ${wb.word} — your class can see it live`} />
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

const LAYER: React.CSSProperties = { position: "absolute", inset: 0, zIndex: 3, overflow: "hidden", pointerEvents: "none" }

/** A drawing to look at. `zoom`: 1 = as wide as its box. */
export const Drawn = ({ items, zoom = 1 }: { items: BoardItem[]; zoom?: number }) => (
  <svg viewBox="0 0 1000 1000" aria-hidden style={{ display: "block", width: `${zoom * 100}%`, aspectRatio: "1", overflow: "visible" }}>
    {items.map(it => <Shape key={it.id} it={it} />)}
  </svg>
)

/** The saved note to draw on this slide: only while what the trainer wrote is looked at. */
const lookedAt = ({ writing, notes, here, place }: Whiteboard, page: string): TeacherNote | null => {
  if (writing || !notes.open) return null
  if (place !== null && page === pageKey(place)) return here?.note?.pages[page]?.length ? here.note : null
  const all = notes.list.filter(n => n.pages[page]?.length) // another page of a PDF in view
  return all.find(n => n.id === notes.picked) || all[all.length - 1] || null
}

/** What is written on a slide or page itself. Goes over its own box (position: relative) and fills it. */
export function DrawLayer({ wb, page }: { wb: Whiteboard | null; page: string }) {
  if (!wb) return null
  const note = lookedAt(wb, page)
  return (
    <>
      {note && <div style={LAYER} data-teacher-note={note.id}><Drawn items={note.pages[page]} /></div>}
      {wb.store && wb.view.shown && <Layer wb={wb} store={wb.store} page={page} on={wb.writing && wb.onSlide} />}
    </>
  )
}

/** The live drawing on one slide, page or whiteboard; the trainer writes on it while `on`. */
export function Layer({ wb, store, page, on, zoom = 1 }: { wb: Whiteboard; store: BoardStore; page: string; on: boolean; zoom?: number }) {
  const items = useSyncExternalStore(store.subscribe, () => store.items(page), () => store.items(page))
  const box = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null) // 1000 wide
  const { tool, color, hlColor, size } = wb.pens
  const active = on && tool !== "mouse"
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
    const r = paper.current!.getBoundingClientRect() // on-screen, like the pointer: any zoom cancels out
    let x = ((e.clientX - r.left) / r.width) * 1000, y = ((e.clientY - r.top) / r.width) * 1000
    if (page[0] !== "p") {
      const b = box.current!.getBoundingClientRect()
      const within = (n: number, length: number) => Math.max(-OVER, Math.min((length / r.width) * 1000 + OVER, n))
      x = within(x, b.width)
      y = within(y, b.height)
    }
    return [round(x), round(y)]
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
    const n = placeOf(page)
    if (n !== null) store.setView({ place: pageKey(n) })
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
        position: "absolute", inset: 0, zIndex: 3, overflow: "hidden",
        pointerEvents: active ? "auto" : "none", touchAction: active ? "none" : undefined, userSelect: "none",
        cursor: tool === "eraser" ? ERASER_CURSOR : tool === "text" ? "text" : tool === "move" ? "move" : "crosshair",
      }}
    >
      <div ref={paper} style={{ position: "relative", width: `${zoom * 100}%`, containerType: "inline-size" }}>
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
            width: `${Math.max(4, ...lines.map(l => l.length * 0.72 + 1))}em`, maxWidth: `${100 / zoom - typing.x / 10}cqw`,
            fontSize: `${typing.w / 10}cqw`, lineHeight: LINE_HEIGHT, fontFamily: FONT, fontWeight: 500, color: typing.c,
            padding: 0, margin: 0, border: "none", outline: "1.5px dashed #0f766e", outlineOffset: 3, borderRadius: 2,
            background: "transparent", resize: "none", overflow: "hidden", whiteSpace: "pre",
          }}
        />
      )}
      </div>
    </div>
  )
}

// ─── Toolbar ─────────────────────────────────────────────────────────────────

const CSS = `
  .wb-panel {
    min-width: min(232px, 44%); max-width: 520px; min-height: 0; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden;
    background: #fff; border: 1px solid #d9dcdf; color: #27303b; font-family: 'Poppins','Segoe UI',system-ui,sans-serif; user-select: none; touch-action: manipulation;
  }
  .wb-panel[data-full] { border-radius: 0; border-width: 0 0 0 1px; }
  .wb-top { display: flex; align-items: center; gap: 4px; padding: 6px 6px 6px 14px; border-bottom: 1px solid #eceeef; font-size: 14px; font-weight: 600; }
  .wb-top > .wb-b { width: 32px; height: 32px; }
  .wb-body { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; container-type: inline-size; }
  .wb-secs { display: flex; flex-direction: column; padding: 0 11px 8px; }
  .wb-secs > section { min-width: 0; }
  /* Always in view, in a low window too */
  .wb-save { position: sticky; bottom: 0; z-index: 1; margin-top: 12px; padding-bottom: 8px; border-top: 1px solid #eceeef; background: #fff; }
  .wb-h { margin: 12px 0 6px; font-size: 12px; font-weight: 600; color: #5a636d; }
  .wb-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; justify-items: center; }
  .wb-nm { display: none; }
  .wb-row { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; }
  .wb-row > .wb-b { width: 31px; }
  .wb-turn { display: inline-flex; align-items: center; margin-left: auto; }
  .wb-turn > .wb-b { width: 26px; }
  /* The rest of the tools: with "More tools", in a wide panel, or while one of them is in use */
  .wb-more { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; height: 32px; margin-top: 8px; border: none; border-radius: 8px; background: #eef6f4; color: #0f5f58; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; }
  .wb-more:hover { background: #dff0ec; }
  .wb-more svg, .wb-fold svg { transition: transform .15s; }
  .wb-more[aria-expanded=true] svg, .wb-fold[aria-expanded=true] svg { transform: rotate(180deg); }
  @container (max-width: 399px) { .wb-secs:not([data-more]) .wb-extra:not([aria-pressed=true]):not(.kept) { display: none; } }
  /* A wide panel has all of them, with their names */
  @container (min-width: 400px) {
    .wb-more { display: none; }
    .wb-grid > .wb-b.wb-tool { flex-direction: column; max-width: none; height: 50px; }
    .wb-nm { display: block; font-size: 10.5px; font-weight: 500; line-height: 1.2; }
  }
  @container (max-width: 180px) { .wb-grid { grid-template-columns: repeat(auto-fill, minmax(34px, 1fr)); } }
  .wb-switch { display: flex; align-items: center; gap: 9px; margin-top: 10px; font-size: 13px; font-weight: 500; cursor: pointer; }
  .wb-link { margin-top: 6px; padding: 4px 0; border: none; background: none; color: #b42318; font: inherit; font-size: 12.5px; font-weight: 600; text-align: left; cursor: pointer; }
  .wb-link:hover { text-decoration: underline; }
  .wb-fold { display: flex; align-items: center; justify-content: space-between; width: 100%; margin-top: 12px; padding: 8px 0 6px; border: none; border-top: 1px solid #eceeef; background: none; color: #27303b; font: inherit; font-size: 13px; font-weight: 600; text-align: left; cursor: pointer; }
  .wb-more:focus-visible, .wb-link:focus-visible, .wb-fold:focus-visible { outline: 2px solid #0f766e; outline-offset: 1px; }
  .wb-t {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 11px; border-radius: 8px; border: 1px solid #d5d9dc; background: #fff; color: #27303b;
    font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; white-space: nowrap;
  }
  .wb-t:hover:not(:disabled) { background: #f3f5f5; }
  .wb-t:disabled { opacity: .45; cursor: not-allowed; }
  .wb-t.main { border-color: #0f766e; background: #0f766e; color: #fff; }
  .wb-t.main:hover:not(:disabled) { background: #115e59; }
  .wb-t:focus-visible, .wb-name:focus-visible { outline: 2px solid #0f766e; outline-offset: 1px; }
  .wb-name { width: 100%; height: 36px; padding: 0 10px; border-radius: 8px; border: 1px solid #b9c0c5; font: inherit; font-size: 13px; color: #17181b; user-select: text; }
  .wb-say { margin: 6px 0 0; font-size: 12px; line-height: 1.45; color: #5a636d; overflow-wrap: anywhere; }
  .wb-say.bad { color: #b42318; }
  .wb-saved { display: flex; align-items: center; gap: 2px; padding: 6px 0; border-top: 1px solid #eceeef; }
  .wb-saved > div { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; }
  .wb-saved > div > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .wb-saved small { display: block; font-size: 11.5px; font-weight: 500; color: #5a636d; }
  .wb-ask { display: grid; gap: 8px; width: 100%; }
  .wb-ask > .vb-cf-btn { order: 9; justify-self: end; }
  .wb-choice { padding: 9px 12px; border-radius: 9px; border: 1px solid #d5d9dc; background: #fff; color: #5a636d; font: inherit; font-size: 12px; line-height: 1.45; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
  .wb-choice b { display: block; font-size: 13.5px; font-weight: 600; color: #17181b; }
  .wb-choice:hover:not(:disabled) { background: #f3f5f5; }
  .wb-choice:focus-visible { outline: 2px solid #0f766e; outline-offset: 1px; }
  .wb-choice.main { border-color: #0f766e; background: #0f766e; color: #dcf1ed; }
  .wb-choice.main b { color: #fff; }
  .wb-choice.main:hover:not(:disabled) { background: #115e59; }
  .wb-choice:disabled { opacity: .55; cursor: not-allowed; }
  .wb-b {
    display: inline-flex; align-items: center; justify-content: center; gap: 4px; width: 34px; height: 36px; flex-shrink: 0;
    border: none; border-radius: 9px; background: transparent; color: #27303b; cursor: pointer; transition: background .1s, color .1s;
  }
  .wb-grid > .wb-b { width: 100%; max-width: 46px; }
  .wb-b:hover:not(:disabled) { background: #eef2f1; }
  .wb-b:disabled { opacity: .3; cursor: not-allowed; }
  .wb-b[aria-pressed=true] { background: #0f766e; color: #fff; }
  .wb-b:focus-visible, .wb-c:focus-visible { outline: 2px solid #0f766e; outline-offset: 1px; }
  .wb-c {
    position: relative; width: 25px; height: 25px; margin: 4px 0; padding: 0; flex-shrink: 0; border-radius: 999px;
    border: 1px solid rgba(15,23,42,.25); cursor: pointer; overflow: hidden;
  }
  .wb-c[aria-pressed=true] { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #0f766e; }
  .wb-c input { position: absolute; inset: -8px; width: 48px; height: 48px; opacity: 0; cursor: pointer; }
  .wb-n { font-size: 12.5px; font-weight: 600; color: #27303b; font-variant-numeric: tabular-nums; min-width: 32px; text-align: center; white-space: nowrap; }
  .wb-live { display: inline-flex; align-items: center; gap: 5px; padding: 0 8px; margin-left: auto; font-size: 11px; font-weight: 600; white-space: nowrap; cursor: help; }
  .wb-live > i { width: 7px; height: 7px; border-radius: 999px; background: currentColor; }
  /* A phone: the tools under the whiteboard */
  @media (max-width: 700px) and (orientation: portrait) {
    .fq-row:has(> .wb-panel) { flex-direction: column; gap: 8px; }
    .fq-row > .wb-grip.across { display: none; }
    .fq-row > .wb-panel { flex: 0 0 auto !important; max-width: none; max-height: 42%; }
  }
  /* A touch board: room for a finger */
  @media (pointer: coarse) {
    .wb-b { width: 40px; height: 42px; }
    .wb-c { width: 30px; height: 30px; }
  }
`

/** `more`: not one of the main tools */
const TOOLS: { tool: Tool; Icon: LucideIcon; label: string; more?: boolean }[] = [
  { tool: "mouse", Icon: MousePointer2, label: "Pointer — nothing is written" },
  { tool: "pen", Icon: PenLine, label: "Pen" },
  { tool: "hl", Icon: Highlighter, label: "Highlighter" },
  { tool: "eraser", Icon: Eraser, label: "Eraser — rub over what should go" },
  { tool: "text", Icon: Type, label: "Text — click where it should go" },
  { tool: "move", Icon: Move, label: "Move — drag something you drew; Delete removes it", more: true },
  { tool: "line", Icon: Slash, label: "Line", more: true },
  { tool: "arrow", Icon: ArrowUpRight, label: "Arrow", more: true },
  { tool: "rect", Icon: Square, label: "Rectangle", more: true },
  { tool: "oval", Icon: Circle, label: "Circle", more: true },
]
const SIZE_NAMES = ["Thin", "Medium", "Thick", "Extra thick"]

/** What the trainer is asked on closing the whiteboard, or the file with something unsaved on it. In the viewer's outer box. */
export function WhiteboardQuestion({ wb }: { wb: Whiteboard | null }) {
  return wb?.store && wb.asking ? <SaveQuestion wb={wb} store={wb.store} /> : null
}

/** Asked when the trainer closes the whiteboard or the file with something new on it. */
function SaveQuestion({ wb, store }: { wb: Whiteboard; store: BoardStore }) {
  const { note, any } = store
  const [failed, setFailed] = useState("")
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState(() => note?.name || nextNoteName(wb.notes.list))
  const then = wb.asking?.then
  const today = new Date(clearsAt(Date.now())).getDate() === new Date().getDate()
  const close = () => {
    wb.setAsking(null)
    wb.drop()
    then?.()
  }
  const work = async (go: () => Promise<void>, after = close) => {
    setBusy(true)
    setFailed("")
    try {
      await go()
      after()
    } catch (e: any) {
      setFailed(e.message)
      setBusy(false)
    }
  }
  const forClass = () => work(async () => {
    const all = store.all()
    // Another name than the note it is: a new note, as with Save as
    store.savedAs(await wb.notes.save(all, { id: note?.name === name.trim() ? note.id : undefined, name: name.trim() }), all)
  }, then ? close : () => {
    // Opened again, the whiteboard goes on with this note
    wb.setAsking(null)
    store.setView({ shown: false })
  })
  const forToday = () => (store.save() ? close() : setFailed("This browser has no room for the drawing."))
  const choice = (title: string, says: string, onClick: () => void, main?: boolean) => (
    <button type="button" className={`wb-choice${main ? " main" : ""}`} disabled={busy || (main && !name.trim())} onClick={onClick}><b>{title}</b>{says}</button>
  )
  return (
    <ConfirmBox
      title={any ? "Save this whiteboard?" : "You erased everything"}
      onEscape={() => { if (!busy) wb.setAsking(null) }}
      text={<>
        <style>{CSS}</style>
        {any && (
          <label style={{ display: "block", marginTop: 4 }}>
            <span style={{ display: "block", marginBottom: 4 }}>Note name</span>
            <input className="wb-name" value={name} maxLength={80} onChange={e => setName(e.target.value)} />
          </label>
        )}
        {failed && <b role="alert" style={{ display: "block", marginTop: 8, color: "#b42318" }}>{failed}</b>}
      </>}
    >
      <div className="wb-ask">
        <button type="button" className="vb-cf-btn" disabled={busy} onClick={() => wb.setAsking(null)}>Cancel</button>
        {any ? <>
          {choice(busy ? "Saving…" : "Save for students", `They can open it on the ${wb.word}s, also after class`, forClass, true)}
          {choice("Keep for today", `Only on this computer, until 8 PM ${today ? "today" : "tomorrow"}`, forToday)}
          {choice("Don't save", store.saved ? "Only what you saved before stays" : "The drawing is removed", close)}
        </> : <>
          {note ? choice(`Delete "${note.name}"`, "Students will not see this note any more", () => work(() => wb.notes.remove(note.id)))
            : choice("Keep it empty", "The drawing you kept for today is removed too", forToday)}
          {choice("Don't save", note ? "The note stays as it was" : "The drawing you kept for today stays", close)}
        </>}
      </div>
    </ConfirmBox>
  )
}

/** The trainer's column beside the slides, with the line to drag before it. In the viewer's row of panels, last. */
export function WhiteboardPanel({ wb, full, onGo }: { wb: Whiteboard | null; full: boolean; onGo: (place: number) => void }) {
  const [size, setSize] = useKeptSize("lms_board_tools")
  if (!wb?.writing || !wb.store) return null
  return (
    <>
      <style>{CSS}</style>
      <Grip way="across" label="Size of the tools" size={size ?? 20} min={12} max={50} onSize={setSize} />
      <Tools wb={wb} store={wb.store} full={full} size={size ?? 20} onGo={onGo} />
    </>
  )
}

type Ask = { title: string; text: string; yes: string; go: () => void } | null

function Tools({ wb, store, full, size: width, onGo }: { wb: Whiteboard; store: BoardStore; full: boolean; size: number; onGo: (place: number) => void }) {
  const { view, pens, setPens, place, word, onSlide, setOnSlide } = wb
  const { tool, color, hlColor, size } = pens
  const page = boardKey(view, place)
  const pages = inUse(wb)
  const use = <T,>(read: () => T) => useSyncExternalStore(store.subscribe, read, read)
  const canUndo = use(() => store.canUndo(pages))
  const canRedo = use(() => store.canRedo(pages))
  const empty = use(() => !store.items(page).length)
  const inked = use(() => place !== null && store.items(pageKey(place)).length > 0)
  const link = use(() => store.link)
  const [more, setMore] = useState(() => { try { return localStorage.getItem("lms_board_more") === "1" } catch { return false } })
  const [ask, setAsk] = useState<Ask>(null)

  // The boards to turn to: the slide's own, then those of no slide
  const own = use(() => (place === null ? 0 : Math.max(1, view.sheet, ...store.keysOn(place).filter(k => k[0] === "b").map(k => Number(k.split("-")[1])))))
  const count = own + view.boards
  const at = view.board ? own + view.board : view.sheet
  const turn = (to: number) => (to > own || place === null ? store.setView({ board: to - own }) : store.turnTo(pageKey(place), to))
  const lastEmpty = use(() => !store.items(place === null ? blankKey(view.boards) : sheetKey(place, own)).length)
  const add = () => {
    if (place === null) store.setView({ board: view.boards + 1, boards: view.boards + 1 })
    else store.turnTo(pageKey(place), own + 1)
  }

  const isHl = tool === "hl"
  const ink = isHl ? hlColor : color
  const setInk = (c: string) => setPens(p => (p.tool === "hl" ? { ...p, hlColor: c } : { ...p, color: c, tool: ["mouse", "move", "eraser"].includes(p.tool) ? "pen" : p.tool }))
  const B = (props: { label: string; Icon: LucideIcon; onClick: () => void; pressed?: boolean; disabled?: boolean }) => (
    <button type="button" className="wb-b" title={props.label} aria-label={props.label.split(" — ")[0]} aria-pressed={props.pressed}
      disabled={props.disabled} onClick={props.onClick}><props.Icon size={18} /></button>
  )
  const live = link === "live"
  return (
    <div
      className="wb-panel"
      style={{ flex: `0 0 ${width}%` }}
      data-full={full || undefined}
      role="toolbar"
      aria-label="Whiteboard"
      aria-orientation="vertical"
      // The keys stay with the slides (Space = next), and a text being typed is finished first
      onPointerDownCapture={() => { const t = document.activeElement as HTMLElement | null; if (t?.matches("[data-wb-text]")) t.blur() }}
      onMouseDown={e => { if (!(e.target as HTMLElement).matches("input")) e.preventDefault() }}
    >
      <div className="wb-top">
        Whiteboard
        <span className="wb-live" style={{ color: live ? "#15803d" : "#b45309" }}
          title={live ? "Students who have this file open can see what you write"
            : link === "refused" ? "Your class can't see this drawing. Check that Whiteboard is on in Course Setup"
            : "No connection to the class. They get the drawing when it is back"}>
          <i />{live ? "Live" : "Not live"}
        </span>
        {B({ label: "Close the whiteboard", Icon: X, onClick: wb.toggle })}
      </div>
      <div className="wb-body">
        <div className="wb-secs" data-more={more || undefined}>
          <section>
            <p className="wb-h">Tools</p>
            <div className="wb-grid">
              {TOOLS.map(({ tool: t, Icon, label, more: extra }) => (
                <button key={t} type="button" className={`wb-b wb-tool${extra ? " wb-extra" : ""}`} title={label} aria-label={label.split(" — ")[0]} aria-pressed={tool === t}
                  onClick={() => setPens(p => ({ ...p, tool: t }))}><Icon size={18} /><span className="wb-nm">{label.split(" — ")[0]}</span></button>
              ))}
            </div>
            {place !== null && (
              <label className={`wb-switch wb-extra${onSlide ? " kept" : ""}`} title={`Off: the ${word} stays as it is. On: your class sees at once what you write on it`}>
                <Switch checked={onSlide} onCheckedChange={setOnSlide} className="data-[state=checked]:bg-teal-700 data-[state=unchecked]:bg-gray-300" />
                Write on the {word} too
              </label>
            )}
            {inked && <button type="button" className="wb-link" onClick={() => store.clear(pageKey(place!))}>Clear what is on the {word} itself</button>}
            <button type="button" className="wb-more" aria-expanded={more} onClick={() => {
              setMore(!more)
              try { localStorage.setItem("lms_board_more", more ? "0" : "1") } catch { /* for this time only, then */ }
            }}>{more ? "Fewer tools" : "More tools"} <ChevronDown size={15} /></button>
          </section>

          <section>
            <p className="wb-h">Colour</p>
            <div className="wb-grid">
              {COLORS.map((c, i) => (
                <button key={c} type="button" className={`wb-c${i < MAIN_COLORS ? "" : " wb-extra"}`} style={{ background: c }} title={COLOR_NAMES[i]} aria-label={COLOR_NAMES[i]}
                  aria-pressed={ink === c} onClick={() => setInk(c)} />
              ))}
              <label className={`wb-c wb-extra${COLORS.includes(ink) ? "" : " kept"}`} title="Another colour" aria-label="Another colour"
                style={COLORS.includes(ink) ? { background: "conic-gradient(#ef4444,#eab308,#22c55e,#06b6d4,#6366f1,#ec4899,#ef4444)" } : { background: ink, boxShadow: "0 0 0 2px #fff, 0 0 0 4px #0f766e" }}>
                <input type="color" value={ink} onChange={e => setInk(e.target.value)} />
              </label>
            </div>
          </section>

          <section>
            <p className="wb-h">Thickness</p>
            <div className="wb-grid">
              {SIZE_NAMES.map((name, i) => (
                <button key={name} type="button" className="wb-b" title={name} aria-label={name} aria-pressed={size === i}
                  onClick={() => setPens(p => ({ ...p, size: i }))}>
                  <span style={{ width: 6 + i * 4, height: 6 + i * 4, borderRadius: 99, background: "currentColor" }} />
                </button>
              ))}
            </div>
          </section>

          <section>
            <p className="wb-h">Board</p>
            <div className="wb-row">
              {B({ label: "Undo — Ctrl+Z", Icon: Undo2, disabled: !canUndo, onClick: () => store.undo(pages) })}
              {B({ label: "Redo — Ctrl+Y", Icon: Redo2, disabled: !canRedo, onClick: () => store.redo(pages) })}
              {B({ label: "Clear this board", Icon: Trash2, disabled: empty, onClick: () => store.clear(page) })}
              <span className="wb-turn">
                {B({ label: "Previous board", Icon: ChevronLeft, disabled: at <= 1, onClick: () => turn(at - 1) })}
                <span className="wb-n">{at} / {count}</span>
                {B({ label: "Next board", Icon: ChevronRight, disabled: at >= count, onClick: () => turn(at + 1) })}
                {B({ label: lastEmpty ? "New board — the last one is still empty" : `New board${place === null ? "" : ` for this ${word}`}`, Icon: Plus, disabled: lastEmpty || (place === null ? view.boards : own) >= MAX_BOARDS, onClick: add })}
              </span>
            </div>
          </section>

          <NotesPart wb={wb} store={store} icon={B} setAsk={setAsk} onGo={onGo} />
        </div>
      </div>
      {ask && (
        <ConfirmBox title={ask.title} text={ask.text} onEscape={() => setAsk(null)}>
          <button type="button" className="vb-cf-btn" onClick={() => setAsk(null)}>Cancel</button>
          <button type="button" className="vb-cf-btn vb-cf-yes" onClick={ask.go}>{ask.yes}</button>
        </ConfirmBox>
      )}
    </div>
  )
}

/** Save, Save as, and the notes saved for the students. */
function NotesPart({ wb, store, setAsk, onGo, icon }: {
  wb: Whiteboard
  store: BoardStore
  setAsk: (ask: Ask) => void
  onGo: (place: number) => void
  icon: (props: { label: string; Icon: LucideIcon; onClick: () => void; disabled?: boolean }) => React.ReactNode
}) {
  const { notes, word } = wb
  const use = <T,>(read: () => T) => useSyncExternalStore(store.subscribe, read, read)
  const note = use(() => store.note)
  const any = use(() => store.any)
  const unsaved = use(store.needsSave)
  const behind = use(store.behind) // also when it is only kept for today
  const [naming, setNaming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null)
  const [listed, setListed] = useState(false)
  const list = useRef<HTMLElement>(null)
  useEffect(() => { if (listed) list.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }) }, [listed])

  const work = async (go: () => Promise<string>) => {
    setBusy(true)
    setSaid(null)
    try { setSaid({ text: await go() }) } catch (e: any) { setSaid({ text: e.message, bad: true }) }
    setBusy(false)
  }
  const save = (o: { id?: string; name?: string }) => work(async () => {
    const all = store.all()
    const saved = await notes.save(all, o)
    store.savedAs(saved, all)
    setNaming(null)
    return `Saved. Students can open "${saved.name}" on the ${word}.`
  })
  // Another drawing on the board: what is new on this one is asked about first
  const change = (to: TeacherNote | null) => {
    const go = () => {
      setAsk(null); setSaid(null); setNaming(null)
      store.startWith(to)
      // To the first slide with something of the note, unless this one has
      const pages = to ? placesOf(to).pages : []
      if (pages.length && wb.place !== null && !pages.includes(wb.place)) onGo(pages[0])
    }
    if (!unsaved) return go()
    setAsk({ title: "Leave this drawing?", text: "It has changes that are not saved. They will be lost.", yes: to ? `Open "${to.name}"` : "Start a new note", go })
  }
  const remove = (n: TeacherNote) => setAsk({
    title: `Delete "${n.name}"?`, text: "Students will not see it any more. This can't be undone.", yes: "Delete",
    go: () => { setAsk(null); work(async () => { await notes.remove(n.id); store.noteGone(n.id); return `"${n.name}" is deleted.` }) },
  })
  const mine = notes.list.filter(n => n.mine)
  return (
    <>
      <section className="wb-save">
      <p className="wb-h">Save for students</p>
      {naming === null ? (
        <div className="wb-row">
          <button type="button" className="wb-t main" disabled={busy || !any || !behind} title={note ? `Save over "${note.name}"` : "Save as a teacher note"}
            onClick={() => (note ? save({ id: note.id }) : setNaming(nextNoteName(notes.list)))}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save
          </button>
          <button type="button" className="wb-t" disabled={busy || !any} title="Save as another note" onClick={() => setNaming(nextNoteName(notes.list))}><SaveAll size={15} /> Save as</button>
        </div>
      ) : (
        <form onSubmit={e => { e.preventDefault(); if (naming.trim() && !busy) save({ name: naming.trim() }) }}>
          <input className="wb-name" autoFocus onFocus={e => e.target.select()} aria-label="Note name" value={naming} maxLength={80} onChange={e => setNaming(e.target.value)}
            onKeyDown={e => { e.stopPropagation(); if (e.key === "Escape") setNaming(null) }} />
          <div className="wb-row" style={{ marginTop: 6 }}>
            <button type="submit" className="wb-t main" disabled={busy || !naming.trim()}>{busy ? "Saving…" : "Save"}</button>
            <button type="button" className="wb-t" disabled={busy} onClick={() => setNaming(null)}>Cancel</button>
          </div>
        </form>
      )}
      <p className={`wb-say${said?.bad ? " bad" : ""}`} role="status">
        {said && (said.bad || !behind) ? said.text : note ? `${note.name}${behind ? " · not saved yet" : " · saved"}` : any ? "Not saved yet" : "Nothing drawn yet"}
      </p>
      </section>
      {mine.length > 0 && (
        <section ref={list}>
          <button type="button" className="wb-fold" aria-expanded={listed} onClick={() => setListed(!listed)}>My notes ({mine.length}) <ChevronDown size={15} /></button>
          {listed && <>
            <button type="button" className="wb-t" style={{ width: "100%", marginBottom: 6 }} disabled={busy || (!any && !note)} title="Start with an empty whiteboard" onClick={() => change(null)}><FilePlus2 size={15} /> New note</button>
            {[...mine].reverse().map(n => (
              <div key={n.id} className="wb-saved">
                <div><span title={n.name}>{n.name}</span><small>{placesText(n, word)}</small></div>
                {icon({ label: "Open — go on with this note", Icon: FolderOpen, disabled: busy || note?.id === n.id, onClick: () => change(n) })}
                {icon({ label: "Delete this note", Icon: Trash2, disabled: busy, onClick: () => remove(n) })}
              </div>
            ))}
          </>}
        </section>
      )}
    </>
  )
}
