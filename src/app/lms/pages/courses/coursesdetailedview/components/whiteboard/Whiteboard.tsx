"use client"

// Whiteboard in the PPT and PDF viewers (Course Setup › Resource Type › PPT /
// PDF › Whiteboard), like the pen tools of a classroom board:
//   • The trainer's bar has a Whiteboard button. The slide stays on the left, whole,
//     and a white board to write on comes to its right (BoardArea.tsx), with one
//     slim bar of tools under both (WhiteboardBar.tsx).
//   • Every slide / page has whiteboards of its own; they come back with it. With
//     "Write on the slide too" the tools also write on the slide itself.
//   • The whiteboard can be put away (the bar's whiteboard icon, on at first): the
//     slide has all the room and the tools write on the slide itself.
//   • Pen, highlighter, text, 24 shapes (shapes.ts), photos and attached files
//     (boardFiles.ts). Select picks what is there, to move it, make it bigger or
//     smaller, give it another colour or delete it.
//   • Over a text that is typed or picked is a small bar for it: size, bold, italic,
//     underline, colour (textBar.tsx).
//   • The eraser takes away only what it is rubbed over (erase.ts), as wide as the
//     chosen thickness.
//   • Save and Save as keep the drawing as a teacher note (teacherNotes.tsx): the
//     students can open it on its slides from then on, in class or after. The trainer
//     picks what goes in: slides and whiteboard, or only one of them.
//   • Students in the class can open the board live and can't draw
//     (boardStore.ts). When the trainer writes on another slide than theirs, a
//     button takes them there (BoardArea.tsx).
//   • Closing the whiteboard (or the file) with something new drawn asks: Save
//     for students (a teacher note), Keep for today (in this browser until 8 that
//     night, localBoards.ts) or Don't save.
// Off in Course Setup, nothing runs and nothing shows.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { Paperclip, PenLine } from "lucide-react"
import { BarButton } from "../ViewerBar"
import { fileUrl, shortName } from "./boardFiles"
import { BoardStore, blankKey, keysFor, MAX_POINTS, pageKey, placeOf, sheetKey, type BoardItem, type BoardView, type ItemType } from "./boardStore"
import { rubbed } from "./erase"
import {
  boxAround, boxOf, FONT, handlesOf, isLine, itemAt, itemPath, LINE_HEIGHT, moved, resized, strokePath, textWidth, touches, typeOf, weightOf, within,
  type ShapeTool,
} from "./shapes"
import { TextBar, turned, type TextLook } from "./textBar"
import { useTeacherNotes, type TeacherNote, type TeacherNotes } from "./teacherNotes"

/** Whiteboard is on for this type in the course's settings. */
export const whiteboardOn = (resourcesType: any, kind: "ppt" | "pdf"): boolean => {
  const type = resourcesType?.iDo?.[kind]
  return type?.enabled === true && type?.whiteboard === true
}

export type Tool = "select" | "eraser" | "pen" | "hl" | "text" | ShapeTool

// In thousandths of the slide's width
const WIDTHS = [2, 4, 8, 14]
const HL_WIDTHS = [14, 22, 32, 46]
const TEXT_SIZES = [18, 26, 38, 56]
/** A whiteboard is narrower than the slide beside it: the same pen is as thick on both. */
const THICKER = 1.5
/** The chosen thickness for a line (for text: how big its letters are) on this board or slide. */
export const widthOf = (t: ItemType, size: number, page: string) =>
  (t === "hl" ? HL_WIDTHS : t === "text" ? TEXT_SIZES : WIDTHS)[size] * unitOf(page)
const unitOf = (page: string) => (page[0] === "p" ? 1 : THICKER)
// A line that runs over the board's edge is kept this far beyond it: out of sight, and no further
const OVER = 26

interface Pens {
  tool: Tool
  color: string
  hlColor: string
  size: number
  /** The next text: bold, italic, underlined as the last one (BoardItem.f) */
  style: string
  /** And as big, when that was chosen over the text; else as `size` says */
  letters?: number
}

/** What is picked with Select, on one board or slide. */
export interface Picked { page: string; ids: string[] }
export const NOTHING: Picked = { page: "", ids: [] }

/** A word to the trainer, on the board for a moment (`busy`: until the next one). */
export interface Told { text: string; busy?: boolean; bad?: boolean; /** With a button that takes it back */ undo?: boolean }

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
  /** The whiteboard is beside the slide. Put away, the tools write on the slide alone. */
  side: boolean
  setSide: (side: boolean) => void
  picked: Picked
  setPicked: (picked: Picked) => void
  told: Told | null
  tell: (told: Told | null) => void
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
  const [pens, setPens] = useState<Pens>({ tool: "pen", color: "#dc2626", hlColor: "#facc15", size: 1, style: "" })
  const [onSlideToo, setOnSlide] = useState(false)
  const [sideOn, setSide] = useState(true)
  const side = sideOn || place === null // which slide it is must be known to write on it
  const onSlide = onSlideToo || !side
  const [picked, setPicked] = useState<Picked>(NOTHING)
  const [told, tell] = useState<Told | null>(null)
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

  // Another tool or another board: nothing is picked any more
  const picks = pens.tool === "select", board = pageInUse({ view, place, side })
  useEffect(() => { if (!picks) setPicked(NOTHING) }, [picks])
  useEffect(() => setPicked(NOTHING), [board, writing])
  useEffect(() => {
    if (!told || told.busy) return
    const gone = setTimeout(() => tell(null), told.bad ? 9000 : 5000)
    return () => clearTimeout(gone)
  }, [told])

  // Undo / redo, Delete and Esc (nothing picked) with the keys, as everywhere
  useEffect(() => {
    if (!writing || !store) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.altKey || t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return
      if (e.key === "Escape") return setPicked(NOTHING)
      if (e.key === "Delete" || e.key === "Backspace") {
        if (removePicked({ store, picked, setPicked })) e.preventDefault()
        return
      }
      const key = e.key.toLowerCase()
      if (!(e.ctrlKey || e.metaKey) || (key !== "z" && key !== "y")) return
      e.preventDefault()
      const pages = inUse({ view, place: placeRef.current, word, onSlide, side })
      if (key === "y" || e.shiftKey) store.redo(pages)
      else store.undo(pages)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [writing, store, view, word, onSlide, side, picked])

  if (!on) return null
  const startWriting = () => { setPens(p => ({ ...p, tool: "pen" })); setSide(true); tell(null) }
  return {
    store, notes, teacher, word, place, view, writing, writings, here, pens, setPens, onSlide, setOnSlide, side, setSide, picked, setPicked, told, tell, asking, setAsking,
    drop: () => { answered.current = true; setWanted(false) },
    toggle: () => {
      if (!writing) startWriting()
      if (!store) setWanted(true)
      else if (!store.view.shown) store.setView(showing(store, place))
      else if (store.needsSave()) setAsking({})
      else store.setView({ shown: false })
    },
    edit: note => {
      startWriting()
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

/** The whiteboard has its place beside the slides now: written on, or looked at. */
export const boardOpen = (wb: Whiteboard | null): boolean =>
  !!wb && (wb.writing ? wb.side : !!wb.notes.reading || (wb.notes.open && !!wb.here?.boards.length))

/** For the slides' part of the viewer's middle column: with the whiteboard beside it, or the tools under it, the slide fits what is left (--slide-max). */
export const stageStyle = (board: boolean): React.CSSProperties => ({
  position: "relative", flex: "1 1 0", minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden",
  ...(board ? { containerType: "size", "--slide-max": "calc(100cqh - 12px)", "--slide-min": "0px" } : {}),
} as React.CSSProperties)

// Office Online doesn't say which slide it shows, so there the boards belong to no slide
const showing = (s: BoardStore, place: number | null): Partial<BoardView> =>
  place !== null ? { shown: true, place: pageKey(place) }
    : { shown: true, place: null, board: s.view.board || 1, boards: Math.max(1, s.view.boards) }

/** The whiteboard on show, as a key of the drawing. */
export const boardKey = (view: BoardView, place: number | null): string =>
  view.board || place === null ? blankKey(view.board || 1) : sheetKey(place, view.sheet)

/** What the trainer works on, as a key of the drawing: the whiteboard on show, or the slide itself while that is put away. */
export const pageInUse = ({ view, place, side }: Pick<Whiteboard, "view" | "place" | "side">): string =>
  side || place === null ? boardKey(view, place) : pageKey(place)

/** Takes away what is picked; false = nothing is. */
export const removePicked = ({ store, picked, setPicked }: Pick<Whiteboard, "store" | "picked" | "setPicked">): boolean => {
  const its = store?.items(picked.page).filter(i => picked.ids.includes(i.id)) || []
  if (!its.length) return false
  store!.del(picked.page, picked.ids)
  store!.remember(picked.page, its, [])
  setPicked(NOTHING)
  return true
}

/** What Undo and Redo work on: the board on show (not while it is put away), and the slides the trainer can write on. */
export const inUse = ({ view, place, word, onSlide, side }: Pick<Whiteboard, "view" | "place" | "word" | "onSlide" | "side">): string[] => {
  const slides = !onSlide || place === null ? [] : word === "slide" ? [place] : [place - 1, place, place + 1]
  return [...(side ? [boardKey(view, place)] : []), ...slides.map(pageKey)]
}

/** The trainer's button in the viewer's bar. */
export function WhiteboardButton({ wb }: { wb: Whiteboard | null }) {
  if (!wb?.teacher) return null
  return (
    <BarButton icon={<PenLine size={14} />} label="Whiteboard" on={wb.writing} onClick={wb.toggle} extra
      title={wb.writing ? "Close the whiteboard" : `Write on a whiteboard beside the ${wb.word} — your class can see it live`} />
  )
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

const Shape = memo(function Shape({ it }: { it: BoardItem }) {
  const [l, t, r, b] = boxOf(it)
  if (it.t === "text") {
    return (
      <text fontSize={it.w} fill={it.c} fontFamily={FONT} fontWeight={weightOf(it.f)} fontStyle={it.f?.includes("i") ? "italic" : undefined} textDecoration={it.f?.includes("u") ? "underline" : undefined} style={{ whiteSpace: "pre" }}>
        {(it.s || "").split("\n").map((line, i) => (
          <tspan key={i} x={it.p[0]} y={it.p[1] + (i * LINE_HEIGHT + 0.975) * it.w}>{line}</tspan>
        ))}
      </text>
    )
  }
  if (it.t === "img") return <image href={fileUrl(it.u)} x={l} y={t} width={r - l} height={b - t} preserveAspectRatio="none" />
  if (it.t === "file") {
    const h = b - t
    return (
      <>
        <rect x={l} y={t} width={r - l} height={h} rx={h * 0.24} fill="#f0f8f6" stroke="#8cc3ba" strokeWidth={h * 0.035} />
        <Paperclip x={l + h * CHIP.icon} y={t + h * 0.26} size={h * 0.48} color="#0f766e" />
        <text x={l + h * CHIP.text} y={t + h / 2} dy="0.35em" fontSize={it.w} fill="#0f5f58" fontFamily={FONT} fontWeight={600} style={{ whiteSpace: "pre" }}>{shortName(it.s || "")}</text>
      </>
    )
  }
  const line = { stroke: it.c, strokeWidth: it.w, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const }
  if (it.t === "pen" || it.t === "hl") return <path d={strokePath(it.p)} {...line} opacity={it.t === "hl" ? 0.4 : undefined} />
  return <path d={itemPath(it)} {...line} strokeDasharray={it.t === "dash" ? `${it.w * 2.5} ${it.w * 3}` : undefined} />
})

// An attached file: a paperclip and its name. In parts of its height
const CHIP = { height: 2.2, icon: 0.3, text: 0.94, end: 0.34 }
/** Width and height of an attached file with letters of size w. */
export function chipSize(name: string, w: number): [number, number] {
  const h = CHIP.height * w
  return [round(textWidth(shortName(name), w, 600) + h * (CHIP.text + CHIP.end)), round(h)]
}

interface Gesture {
  pointer: number
  does: "write" | "shape" | "erase" | "move" | "size" | "frame"
  page: string
  from: [number, number]
  last: [number, number]
  /** Written: the strokes made (a very long one goes on as another), or the shape. */
  made: string[]
  item?: BoardItem
  /** Moved, or made bigger or smaller: as they were. */
  held: BoardItem[]
  handle: number
  even: boolean
  /** Rubbed over: as they were, and what is left of them */
  erased: BoardItem[]
  rest: Set<string>
  /** The press that closed a list or panel: when it is no more than a click it leaves no dot. */
  closing: boolean
}

/** The press that just closed something of the toolbar (WhiteboardBar.tsx). */
export const closingPress: { event: Event | null } = { event: null }

// A hand resting on the screen beside the stylus is not a finger drawing
const PALM_MS = 2000
let stylusAt = 0

const round = (n: number) => Math.round(n * 10) / 10
// The eraser for each thickness: px around the pointer, as wide as its picture
const RUBS = [5, 9, 15, 24]
const ERASERS = RUBS.map(r => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${r * 2 + 4}" height="${r * 2 + 4}"><circle cx="${r + 2}" cy="${r + 2}" r="${r}" fill="white" fill-opacity=".7" stroke="#111827" stroke-width="1.5"/></svg>`)}") ${r + 2} ${r + 2}, cell`)
const CURSORS: Partial<Record<Tool, string>> = { text: "text", select: "default" }

const LAYER: React.CSSProperties = { position: "absolute", inset: 0, zIndex: 3, overflow: "hidden", pointerEvents: "none" }

/** A drawing to look at. `zoom`: 1 = as wide as its box. `files`: the attached ones can be opened. */
export const Drawn = ({ items, zoom = 1, files }: { items: BoardItem[]; zoom?: number; files?: boolean }) => (
  <svg viewBox="0 0 1000 1000" aria-hidden={files ? undefined : true} style={{ display: "block", width: `${zoom * 100}%`, aspectRatio: "1", overflow: "visible" }}>
    {items.map(it => (files && it.t === "file"
      ? <a key={it.id} data-wb-item="file" href={fileUrl(it.u)} target="_blank" rel="noreferrer" aria-label={`Open ${it.s}`}><title>{`Open ${it.s}`}</title><Shape it={it} /></a>
      : <g key={it.id} data-wb-item={it.t}><Shape it={it} /></g>))}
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

const NONE: BoardItem[] = []

/** The live drawing on one slide, page or whiteboard; the trainer writes on it while `on`. */
export function Layer({ wb, store, page, on, zoom = 1 }: { wb: Whiteboard; store: BoardStore; page: string; on: boolean; zoom?: number }) {
  const items = useSyncExternalStore(store.subscribe, () => store.items(page), () => store.items(page))
  const box = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null) // 1000 wide
  const { picked, setPicked } = wb
  const { tool, color, hlColor, size } = wb.pens
  const gesture = useRef<Gesture | null>(null)

  const mine = on && picked.page === page ? items.filter(i => picked.ids.includes(i.id)) : NONE
  // While they are moved, or made bigger or smaller
  const [shift, setShift] = useState<[number, number] | null>(null)
  const [held, setHeld] = useState<BoardItem[] | null>(null)
  // The frame drawn around what Select should pick
  const [frame, setFrame] = useState<[number, number, number, number] | null>(null)

  // ── Text being typed
  type Typing = TextLook & { x: number; y: number; s: string; page: string; was?: BoardItem }
  const [typing, setTyping] = useState<Typing | null>(null)
  const typingRef = useRef<Typing | null>(null)
  const type = useCallback((t: Typing | null) => { typingRef.current = t; setTyping(t) }, [])
  const typeOver = (was: BoardItem) => type({ x: was.p[0], y: was.p[1], s: was.s || "", c: was.c, w: was.w, f: was.f || "", page, was })
  const finishText = useCallback(() => {
    const t = typingRef.current
    if (!t) return
    type(null)
    const s = t.s.replace(/\s+$/, "")
    const look = { c: t.c, w: t.w, f: t.f }
    if (t.was ? s === t.was.s && t.c === t.was.c && t.w === t.was.w && t.f === (t.was.f || "") : !s) return
    const before = t.was ? [t.was] : []
    if (!s) {
      store.del(t.page, before.map(i => i.id))
      return store.remember(t.page, before, [])
    }
    const it = { ...(t.was || store.newItem("text", t.c, t.w, [t.x, t.y])), s, ...look }
    store.put(t.page, [it])
    store.remember(t.page, before, [it])
  }, [store, type])

  // ── One stroke, from pointer down to up
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = paper.current!.getBoundingClientRect() // on-screen, like the pointer: any zoom cancels out
    let x = ((e.clientX - r.left) / r.width) * 1000, y = ((e.clientY - r.top) / r.width) * 1000
    if (page[0] !== "p") {
      const b = box.current!.getBoundingClientRect()
      const inside = (n: number, length: number) => Math.max(-OVER, Math.min((length / r.width) * 1000 + OVER, n))
      x = inside(x, b.width)
      y = inside(y, b.height)
    }
    return [round(x), round(y)]
  }
  /** So many pixels of the screen, on this paper */
  const px = (n: number) => (n * 1000) / paper.current!.getBoundingClientRect().width
  const eraseTo = (g: Gesture, x: number, y: number) => {
    const reach = px(RUBS[size]), gone: string[] = [], rest: BoardItem[] = []
    for (const it of store.items(g.page)) {
      const left = rubbed(it, [...g.last, x, y], reach)
      if (!left) continue
      gone.push(it.id)
      if (!g.rest.delete(it.id)) g.erased.push(it)
      for (const part of left) {
        const made = { ...store.newItem(it.t, it.c, it.w, part.p, it.s), ...(it.f ? { f: it.f } : {}), ...part, z: it.z }
        g.rest.add(made.id)
        rest.push(made)
      }
    }
    store.put(g.page, rest)
    store.del(g.page, gone)
  }
  const finish = useCallback(() => {
    const g = gesture.current
    gesture.current = null
    if (!g) return
    const now = store.items(g.page)
    const dx = round(g.last[0] - g.from[0]), dy = round(g.last[1] - g.from[1])
    if (g.does === "erase") store.remember(g.page, g.erased, now.filter(i => g.rest.has(i.id)))
    else if (g.does === "move" || g.does === "size") {
      setShift(null)
      setHeld(null)
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
      const after = g.does === "move" ? moved(g.held, dx, dy) : resized(g.held, g.handle, dx, dy, g.even)
      store.put(g.page, after)
      store.remember(g.page, g.held, after)
    } else if (g.does === "frame") {
      setFrame(null)
      const l = Math.min(g.from[0], g.last[0]), t = Math.min(g.from[1], g.last[1]), r = l + Math.abs(dx), b = t + Math.abs(dy)
      const all = now.filter(it => { const o = boxOf(it); return o[0] >= l && o[1] >= t && o[2] <= r && o[3] <= b })
      if (all.length) setPicked({ page: g.page, ids: all.map(i => i.id) })
    } else {
      const made = now.filter(i => g.made.includes(i.id))
      // A click with a shape draws nothing
      const nothing = g.does === "shape" ? Math.hypot(dx, dy) < 3 : g.closing && made.length === 1 && made[0].p.length === 2
      if (nothing) store.del(g.page, g.made)
      else store.remember(g.page, [], made)
    }
  }, [store, setPicked])

  // Of two PDF pages in view, the class hears which one is written on
  const writeHere = () => {
    const n = placeOf(page)
    if (n !== null) store.setView({ place: pageKey(n) })
  }

  const onDown = (e: React.PointerEvent) => {
    if (!on) return
    e.stopPropagation() // in full view the bar stays away while writing
    if (gesture.current) return
    const eraserEnd = e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32) !== 0)
    if (e.button !== 0 && !eraserEnd) return
    if (e.pointerType === "pen") stylusAt = Date.now()
    if (e.pointerType === "touch" && Date.now() - stylusAt < PALM_MS) return
    const does: Tool = eraserEnd ? "eraser" : tool
    if (does === "text") return // on click, below
    const [x, y] = at(e)
    const g: Gesture = {
      pointer: e.pointerId, does: "write", page, from: [x, y], last: [x, y], made: [], held: [], handle: 0, even: e.shiftKey, erased: [], rest: new Set(),
      closing: closingPress.event === e.nativeEvent,
    }
    writeHere()
    if (does === "eraser") {
      g.does = "erase"
      eraseTo(g, x, y)
    } else if (does === "select") {
      const pick = (its: BoardItem[]) => setPicked({ page, ids: its.map(i => i.id) })
      const handle = (e.target as HTMLElement).dataset?.handle, reach = px(8)
      const hit = itemAt(items, x, y, reach)
      g.does = "move"
      if (handle !== undefined && mine.length) {
        g.does = "size"
        g.handle = Number(handle)
        g.held = mine
      } else if (hit && e.shiftKey) return pick(mine.includes(hit) ? mine.filter(i => i !== hit) : [...mine, hit])
      else if (mine.length && (hit ? mine.includes(hit) : within(boxAround(mine), x, y, reach))) g.held = mine
      else if (hit) {
        pick([hit])
        g.held = [hit]
      } else {
        pick([])
        g.does = "frame"
      }
    } else if (does === "pen" || does === "hl") {
      const it = store.newItem(does, does === "hl" ? hlColor : color, widthOf(does, size, page), [x, y])
      g.made.push(it.id)
      store.put(page, [it])
    } else {
      g.does = "shape"
      g.item = store.newItem(typeOf(does), color, widthOf(typeOf(does), size, page), [x, y, x, y])
      g.made.push(g.item.id)
      store.put(page, [g.item])
    }
    gesture.current = g
    try { box.current!.setPointerCapture(e.pointerId) } catch { /* the pointer is already up */ }
  }

  const onMove = (e: React.PointerEvent) => {
    if (!on) return
    e.stopPropagation()
    if (e.pointerType === "pen") stylusAt = Date.now()
    const g = gesture.current
    if (!g || g.pointer !== e.pointerId || g.page !== page) return
    if (g.does === "write") {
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
        const next = store.newItem(it.t, it.c, it.w, g.last)
        g.made.push(next.id)
        store.put(g.page, [next])
      }
      return
    }
    let [x, y] = at(e)
    const [ax, ay] = g.from
    g.even = e.shiftKey
    if (g.does === "erase") eraseTo(g, x, y)
    else if (g.does === "move") setShift([x - ax, y - ay])
    else if (g.does === "size") setHeld(resized(g.held, g.handle, x - ax, y - ay, g.even))
    else if (g.does === "frame") setFrame([ax, ay, x, y])
    else {
      const dx = x - ax, dy = y - ay
      if (tool === "circle" || tool === "square" || (g.even && !isLine(g.item!.t))) {
        const s = Math.max(Math.abs(dx), Math.abs(dy))
        x = round(ax + s * (dx < 0 ? -1 : 1)); y = round(ay + s * (dy < 0 ? -1 : 1))
      } else if (g.even) {
        if (Math.abs(dx) > Math.abs(dy)) y = ay
        else x = ax
      }
      store.put(g.page, [{ ...g.item!, p: [ax, ay, x, y] }])
    }
    g.last = [x, y]
  }
  const onUp = (e: React.PointerEvent) => { if (gesture.current?.pointer === e.pointerId) finish() }

  const onClick = (e: React.MouseEvent) => {
    if (!on || tool !== "text" || typingRef.current) return
    const [x, y] = at(e)
    writeHere()
    const was = [...items].reverse().find(it => it.t === "text" && touches(it, x, y, 2))
    if (was) return typeOver(was)
    const { letters, style } = wb.pens
    const w = letters ? letters * unitOf(page) : widthOf("text", size, page)
    type({ x, y: round(y - w * 0.6), s: "", c: color, w, f: style, page })
  }
  // With Select: into a text, or an attached file
  const onDouble = (e: React.MouseEvent) => {
    if (!on || tool !== "select") return
    const hit = itemAt(items, ...at(e), px(8))
    if (hit?.t === "text") typeOver(hit)
    else if (hit?.t === "file") window.open(fileUrl(hit.u), "_blank", "noopener")
  }

  // Chosen in the bar over the text: for the one being typed (and the next new one), or the one picked
  const restyle = (change: Partial<TextLook>) => {
    const t = typingRef.current
    if (!t) {
      if (!one) return
      const it = { ...one, ...change }
      store.put(page, [it])
      return store.remember(page, [one], [it])
    }
    type({ ...t, ...change })
    if (!t.was) wb.setPens(p => ({
      ...p,
      ...(change.c ? { color: change.c } : {}), ...(change.f !== undefined ? { style: change.f } : {}), ...(change.w ? { letters: change.w / unitOf(page) } : {}),
    }))
  }

  // Another slide, another tool, or the viewer closes: what was begun is kept
  useEffect(() => () => { finish(); finishText() }, [page, tool, finish, finishText])

  const now = typing ? NONE : held || mine, one = now.length === 1 ? now[0] : undefined
  const [mx, my] = shift || [0, 0]
  const around = now.length ? boxAround(now) : null
  const pad = one && (isLine(one.t) || one.t === "img" || one.t === "file") ? 0 : 6
  const handles = tool === "select" && around ? handlesOf(now).map(([x, y], i) => (one && isLine(one.t) ? [x, y] : [x + (i === 1 || i === 2 ? pad : -pad), y + (i >= 2 ? pad : -pad)])) : []
  const place = (x: number, y: number) => ({ left: `${(x + mx) / 10}cqw`, top: `${(y + my) / 10}cqw` })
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
      onDoubleClick={onDouble}
      // A long press with a finger or stylus is not a right-click here
      onContextMenu={on ? e => { e.preventDefault(); e.stopPropagation() } : undefined}
      style={{
        position: "absolute", inset: 0, zIndex: 3, overflow: "hidden",
        pointerEvents: on ? "auto" : "none", touchAction: on ? "none" : undefined, userSelect: "none", cursor: tool === "eraser" ? ERASERS[size] : CURSORS[tool] || "crosshair",
      }}
    >
      <div ref={paper} style={{ position: "relative", width: `${zoom * 100}%`, containerType: "inline-size" }}>
      <svg viewBox="0 0 1000 1000" aria-hidden style={{ display: "block", width: "100%", aspectRatio: "1", overflow: "visible", pointerEvents: "none" }}>
        {items.map(it => it.id !== typing?.was?.id && (
          <g key={it.id} data-wb-item={it.t} transform={shift && mine.includes(it) ? `translate(${mx} ${my})` : undefined}><Shape it={held?.find(h => h.id === it.id) || it} /></g>
        ))}
        {around && !(one && isLine(one.t)) && (
          <rect data-wb-picked x={around[0] - pad + mx} y={around[1] - pad + my} width={around[2] - around[0] + pad * 2} height={around[3] - around[1] + pad * 2}
            fill="none" stroke="#0f766e" strokeWidth={1.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        )}
        {frame && (
          <rect x={Math.min(frame[0], frame[2])} y={Math.min(frame[1], frame[3])} width={Math.abs(frame[2] - frame[0])} height={Math.abs(frame[3] - frame[1])}
            fill="#0f766e" fillOpacity={0.08} stroke="#0f766e" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {handles.map(([x, y], i) => (
        <i key={i} className="wb-handle" data-handle={i} style={{ ...place(x, y), cursor: one && isLine(one.t) ? "move" : i % 2 ? "nesw-resize" : "nwse-resize" }} />
      ))}
      {one?.t === "file" && around && !shift && !held && (
        <a className="wb-open" href={fileUrl(one.u)} target="_blank" rel="noreferrer" title={one.s} onPointerDown={e => e.stopPropagation()}
          style={{ ...place(around[0], around[3]), marginTop: 12 }}>Open file</a>
      )}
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
            const sign = e.key.toLowerCase()
            if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && "biu".includes(sign)) { e.preventDefault(); restyle({ f: turned(typing.f, sign) }) }
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finishText() }
          }}
          onPointerDown={e => e.stopPropagation()}
          onClick={e => e.stopPropagation()}
          onDoubleClick={e => e.stopPropagation()}
          style={{
            position: "absolute", left: `${typing.x / 10}cqw`, top: `${typing.y / 10}cqw`,
            width: `${Math.max(4, ...lines.map(l => l.length * 0.72 + 1))}em`, maxWidth: `${100 / zoom - typing.x / 10}cqw`,
            fontSize: `${typing.w / 10}cqw`, lineHeight: LINE_HEIGHT, fontFamily: FONT, fontWeight: weightOf(typing.f), fontStyle: typing.f.includes("i") ? "italic" : "normal", textDecoration: typing.f.includes("u") ? "underline" : "none", color: typing.c,
            padding: 0, margin: 0, border: "none", outline: "1.5px dashed #0f766e", outlineOffset: 3, borderRadius: 2,
            background: "transparent", resize: "none", overflow: "hidden", whiteSpace: "pre",
          }}
        />
      )}
      </div>
      {typing ? (
        <TextBar look={typing} around={[typing.x, typing.y, typing.x, typing.y + lines.length * typing.w * LINE_HEIGHT]} unit={unitOf(page)} paper={paper} onChange={restyle} />
      ) : tool === "select" && one?.t === "text" && around && !shift && !held && (
        <TextBar look={{ c: one.c, w: one.w, f: one.f || "" }} around={around} unit={unitOf(page)} paper={paper} onChange={restyle} />
      )}
    </div>
  )
}
