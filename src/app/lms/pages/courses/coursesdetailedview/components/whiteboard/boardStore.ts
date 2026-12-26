// ─── Whiteboard: what is drawn, and the way to the class ────────────────────
// One BoardStore per open viewer. The trainer's draws and sends every change on
// the shared socket; a student's only listens. The server
// (utils/whiteboard.js, controllers/courses/whiteboardController.js) keeps the
// drawing while the class lasts and decides whose board a student sees. When
// the trainer saves it as a teacher note it is on the server for the class
// (teacherNotes.tsx); kept for the day, in their browser until that night
// (localBoards.ts).
//
// Places are in thousandths of the WIDTH of the whiteboard (or slide / page), down as
// well as across, so a drawing stays where it was made at any zoom or window size.
import { syncSocketAuth } from "@/apiServices/socketClient"
import { clearOldBoards, clearsAt, readBoard, writeBoard } from "./localBoards"

export type ItemType = "pen" | "hl" | "line" | "arrow" | "rect" | "oval" | "text"

export interface BoardItem {
  id: string
  t: ItemType
  /** #rrggbb */
  c: string
  /** Line width; for text, the letters' size. */
  w: number
  /** Order: later ones lie on top. */
  z: number
  /** x, y, x, y… A shape has its two corners, text its top left. */
  p: number[]
  /** text only */
  s?: string
}

export interface BoardView {
  /** The whiteboard is open, for the trainer and the class. */
  shown: boolean
  /** Which of the slide's whiteboards is on show, from 1. */
  sheet: number
  /** Instead of it, a board of no slide; 0 = none. */
  board: number
  boards: number
  /** The slide / page the trainer is on ("p3"). */
  place: string | null
}

/** On slide or page n itself. */
export const pageKey = (n: number) => `p${n}`
/** The k-th whiteboard under slide or page n. */
export const sheetKey = (n: number, k: number) => `b${n}-${k}`
/** Board k of no slide: for a viewer that can't tell the slide (Office Online), and in older notes. */
export const blankKey = (k: number) => `w${k}`
/** The slide or page a key belongs to; null = none. */
export const placeOf = (key: string): number | null => (key[0] === "w" ? null : parseInt(key.slice(1), 10))
const numberOf = (key: string) => Number(key.split("-")[1] || key.slice(1))

export const MAX_BOARDS = 30

/** What is written for slide n (null: the boards of no slide): its whiteboards in order, then the slide itself. */
export const keysFor = (pages: Iterable<[string, BoardItem[]]>, n: number | null): string[] =>
  [...pages].filter(([key, items]) => items.length && placeOf(key) === n).map(([key]) => key)
    .sort((a, b) => (a[0] === "p" ? 1 : b[0] === "p" ? -1 : numberOf(a) - numberOf(b)))

type Op =
  | { a: "put"; page: string; items: BoardItem[] }
  | { a: "more"; page: string; id: string; p: number[] }
  | { a: "del"; page: string; ids: string[] }
  | ({ a: "view" } & BoardView)
  | { a: "reset" }
  | { a: "none" }

interface BoardState { epoch: string; rev: number; view: BoardView; pages: Record<string, BoardItem[]> }

const NONE: BoardItem[] = []
const START: BoardView = { shown: false, sheet: 1, board: 0, boards: 0, place: null }
// The server takes this many numbers in one stroke (utils/whiteboard.js)
export const MAX_POINTS = 8000
const UNDO_STEPS = 300
// Well under the 1 MB a socket message may have
const CHUNK_NUMBERS = 20000
const SEND_MS = 45
const STILL_WRITING_MS = 30 * 60 * 1000

interface Step { page: string; before: BoardItem[]; after: BoardItem[] }

/** The newest on top. */
const inOrder = (pages: Record<string, BoardItem[]>) => new Map(Object.entries(pages).map(([k, v]) => [k, [...v].sort((a, b) => a.z - b.z)]))

export class BoardStore {
  view: BoardView = START
  /** live = the class sees it; off = no connection; refused = the server said no. */
  link: "off" | "live" | "refused" = "off"
  /** The teacher note this drawing is: Save goes over it. Null = not saved as one. */
  note: { id: string; name: string } | null = null
  /** What closing would not lose: it is in that note, or in the copy for today. */
  private kept = ""
  /** What that note holds. */
  private inNote = ""
  /** The strokes it was opened with: from the copy for today, or the class that still goes on. */
  private loaded = new Set<string>()
  /** When it was last drawn on: the night after that clears it. */
  private touched = Date.now()
  private pages = new Map<string, BoardItem[]>()
  private undone: Step[] = []
  private done: Step[] = []
  private listeners = new Set<() => void>()
  /** The whiteboard last used under each slide. */
  private sheets = new Map<string, number>()
  private z = 0
  private epoch: string | null = null
  private rev = 0

  constructor(private file: { courseId: string; fileId: string; kind: "ppt" | "pdf" }, private trainer: boolean) {
    const was = trainer ? readBoard(file) : null
    if (!was) return
    this.pages = new Map(Object.entries(was.pages))
    this.pages.forEach(items => items.forEach(i => this.loaded.add(i.id)))
    this.view = { ...START, boards: was.boards }
    this.touched = was.at
    this.kept = this.drawing()
  }

  // ── Reading ────────────────────────────────────────────────────────────────
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  private tell() { this.listeners.forEach(fn => fn()) }
  items = (page: string) => this.pages.get(page) || NONE
  /** What is written for slide n (keysFor). */
  keysOn = (n: number | null) => keysFor(this.pages, n)
  canUndo = (pages: string[]) => this.done.some(s => pages.includes(s.page))
  canRedo = (pages: string[]) => this.undone.some(s => pages.includes(s.page))

  // ── The trainer's changes ──────────────────────────────────────────────────
  newItem(t: ItemType, c: string, w: number, p: number[], s?: string): BoardItem {
    this.z = Math.max(this.z + 1, Date.now())
    return { id: `${this.z.toString(36)}${Math.random().toString(36).slice(2, 7)}`, t, c, w, z: this.z, p, ...(s ? { s } : {}) }
  }
  put(page: string, items: BoardItem[]) { if (items.length) this.change({ a: "put", page, items }) }
  /** A stroke goes on. */
  more(page: string, id: string, p: number[]) { if (p.length) this.change({ a: "more", page, id, p }) }
  del(page: string, ids: string[]) { if (ids.length) this.change({ a: "del", page, ids }) }
  setView(v: Partial<BoardView>) {
    const next = { ...this.view, ...v }
    if ((Object.keys(next) as (keyof BoardView)[]).every(k => next[k] === this.view[k])) return
    this.change({ a: "view", ...next })
  }
  /** On to this slide: its own whiteboard comes up, the one last used. */
  goTo(place: string) { this.setView({ place, board: 0, sheet: this.sheets.get(place) || 1, boards: this.looseBoards() }) }
  /** Boards of no slide, in a viewer that knows its slides: only those of an older note, with something on them. */
  private looseBoards = () => Math.max(0, ...this.keysOn(null).map(numberOf))
  /** Another of the slide's whiteboards. */
  turnTo(place: string, sheet: number) {
    this.sheets.set(place, sheet)
    this.setView({ place, board: 0, sheet })
  }
  /** One step for Undo: what was there before it, and what is there now. */
  remember(page: string, before: BoardItem[], after: BoardItem[]) {
    if (!before.length && !after.length) return
    this.done = [...this.done, { page, before, after }].slice(-UNDO_STEPS)
    this.undone = this.undone.filter(s => s.page !== page)
    this.tell()
  }
  /** The newest step on these pages; what is off screen stays as it is. */
  undo(pages: string[]) { this.step(this.done, this.undone, pages, s => [s.after, s.before]) }
  redo(pages: string[]) { this.step(this.undone, this.done, pages, s => [s.before, s.after]) }
  private step(from: Step[], to: Step[], pages: string[], way: (s: Step) => [BoardItem[], BoardItem[]]) {
    let i = from.length - 1
    while (i >= 0 && !pages.includes(from[i].page)) i--
    if (i < 0) return
    const [s] = from.splice(i, 1)
    to.push(s)
    const [away, back] = way(s)
    this.del(s.page, away.filter(x => !back.some(y => y.id === x.id)).map(x => x.id))
    this.put(s.page, back)
    this.tell()
  }
  clear(page: string) {
    const all = this.items(page)
    this.del(page, all.map(i => i.id))
    this.remember(page, all, [])
  }

  private filled = () => [...this.pages].filter(([, items]) => items.length > 0).sort(([a], [b]) => (a < b ? -1 : 1))
  /** The drawing as text, "" when there is none. */
  private drawing = () => this.textOf(this.filled())
  private textOf(pages: [string, BoardItem[]][]) {
    return pages.length ? JSON.stringify(pages.map(([page, items]) => [page, items.map(i => [i.id, i.t, i.c, i.w, i.p, i.s || ""])])) : ""
  }
  get saved() { return this.kept !== "" }
  /** Something would be lost on closing: ask Save / Don't save. */
  needsSave = () => this.trainer && this.drawing() !== this.kept
  /** The note the students see does not have all of this. */
  behind = () => this.trainer && this.drawing() !== this.inNote
  /** Something is drawn, on any slide or board. */
  get any() { return this.filled().length > 0 }
  /** All of it, to keep as a note. */
  all = () => ({ boards: this.view.boards, pages: Object.fromEntries(this.filled()) })
  /** `sent` (from all()) is on the server as this note; what was drawn meanwhile is still new. */
  savedAs(note: { id: string; name: string }, sent: { pages: Record<string, BoardItem[]> }) {
    this.note = note
    this.kept = this.inNote = this.textOf(Object.entries(sent.pages))
    writeBoard(this.file, { at: Date.now(), boards: 0, pages: {} }) // the copy for today is not needed any more
    this.tell()
  }
  /** Opened again after a reload, or from the copy for today: the note it is, known by its strokes. */
  findNote(mine: { id: string; name: string; at: string; pages: Record<string, BoardItem[]> }[]) {
    if (this.note || !this.loaded.size) return
    // "Save as" makes a second note with the same strokes: the one that fits best, then the newest
    const [note] = mine
      .map(n => {
        const ids = Object.values(n.pages).flat().map(i => i.id)
        const here = ids.filter(id => this.loaded.has(id)).length
        return { ...n, here, fits: here * 2 - ids.length }
      })
      .filter(n => n.here)
      .sort((a, b) => b.fits - a.fits || Date.parse(b.at) - Date.parse(a.at))
    if (!note) return
    this.note = { id: note.id, name: note.name }
    this.inNote = this.textOf([...inOrder(note.pages)].sort(([a], [b]) => (a < b ? -1 : 1)))
    if (!this.kept) this.kept = this.inNote
    this.tell()
  }
  /** Start again with a saved note, or (null) with nothing. */
  startWith(note: { id: string; name: string; boards: number; pages: Record<string, BoardItem[]> } | null) {
    this.done = []
    this.undone = []
    this.change({ a: "reset" })
    for (const [page, items] of Object.entries(note?.pages || {})) { this.apply({ a: "put", page, items }); this.sendItems(page, items) }
    this.note = note && { id: note.id, name: note.name }
    this.kept = this.inNote = this.drawing()
    this.loaded.clear()
    this.sheets.clear()
    const least = this.view.place === null ? 1 : 0 // Office Online has only boards of no slide
    const boards = Math.max(least, note?.boards || 0)
    this.setView({ sheet: 1, boards, board: this.view.place === null || (note && Object.keys(note.pages).every(p => p[0] === "w")) ? Math.min(1, boards) : 0 })
    this.tell()
  }
  /** The note was deleted: the drawing is nobody's again. */
  noteGone(id: string) { if (this.note?.id === id) { this.note = null; this.kept = this.inNote = ""; this.loaded.clear(); this.tell() } }
  /** Keep the drawing in this browser until tonight. False: there is no room for it. */
  save(): boolean {
    const ok = writeBoard(this.file, { at: Date.now(), boards: this.view.boards, pages: Object.fromEntries(this.filled()) })
    if (ok) this.kept = this.drawing()
    return ok
  }
  /** Asked now and then: at 8 in the evening everything goes, but not while the trainer is still writing. */
  nightly(now = Date.now()) {
    clearOldBoards(now)
    if (clearsAt(this.touched) > now || now - this.touched < STILL_WRITING_MS) return
    this.touched = now
    this.kept = this.inNote = ""
    this.note = null
    this.loaded.clear()
    this.done = []
    this.undone = []
    if (this.filled().length) this.change({ a: "reset" })
    this.sheets.clear()
    const n = this.view.place === null ? 1 : 0 // Office Online has only boards of no slide
    this.setView({ sheet: 1, board: n, boards: n })
    this.tell()
  }

  private change(op: Op) {
    if (op.a !== "view") this.touched = Date.now()
    this.apply(op)
    this.send(op)
  }
  private apply(op: Op) {
    if (op.a === "reset") this.pages.clear()
    else if (op.a === "view") this.view = { shown: op.shown, sheet: op.sheet || 1, board: op.board, boards: op.boards, place: op.place }
    else if (op.a === "put") {
      const now = [...this.items(op.page)]
      for (const it of op.items) {
        const i = now.findIndex(x => x.id === it.id)
        if (i >= 0) now[i] = it
        else now.push(it)
      }
      this.pages.set(op.page, now.sort((a, b) => a.z - b.z))
    } else if (op.a === "more") {
      this.pages.set(op.page, this.items(op.page).map(x => (x.id === op.id ? { ...x, p: [...x.p, ...op.p] } : x)))
    } else if (op.a === "del") {
      this.pages.set(op.page, this.items(op.page).filter(x => !op.ids.includes(x.id)))
    }
    this.tell()
  }

  // ── The connection ─────────────────────────────────────────────────────────
  private socket: ReturnType<typeof syncSocketAuth> = null
  private asking: object | null = null
  private retry: ReturnType<typeof setTimeout> | undefined

  // Changes wait a moment, so a stroke goes out in pieces, not point by point
  private waiting: Op[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  // Something was not sent: the server gets everything when it is there again
  private missed = false

  private send(op: Op) {
    if (this.link !== "live") { this.missed = true; return }
    const last = this.waiting[this.waiting.length - 1]
    if (op.a === "more" && last?.a === "more" && last.id === op.id) last.p = [...last.p, ...op.p]
    else if (op.a === "put" && last?.a === "put" && op.items.length === 1 && last.items.length === 1 && last.items[0].id === op.items[0].id) last.items = op.items
    else this.waiting.push({ ...op })
    if (!this.timer) this.timer = setTimeout(this.flush, SEND_MS)
  }
  private flush = () => {
    clearTimeout(this.timer)
    this.timer = undefined
    for (const op of this.waiting) {
      this.rev += 1
      this.socket?.emit("board:op", { courseId: this.file.courseId, fileId: this.file.fileId, op })
    }
    this.waiting = []
  }
  private sendAll() {
    this.missed = false
    this.send({ a: "reset" })
    this.pages.forEach((items, page) => this.sendItems(page, items))
    this.send({ a: "view", ...this.view })
  }
  private sendItems(page: string, items: BoardItem[]) {
    let part: BoardItem[] = [], size = 0
    for (const it of items) {
      if (part.length && (size + it.p.length > CHUNK_NUMBERS || part.length >= 200)) { this.send({ a: "put", page, items: part }); part = []; size = 0 }
      part.push(it)
      size += it.p.length + 40
    }
    if (part.length) this.send({ a: "put", page, items: part })
  }

  private take(s: BoardState | null) {
    this.pages = inOrder(s?.pages || {})
    this.view = s?.view || START
    this.tell()
  }

  private ask = () => {
    clearTimeout(this.retry)
    const s = this.socket
    if (!s?.connected) return
    const turn = (this.asking = {})
    const first = this.epoch === null
    const have = this.trainer && !first ? { epoch: this.epoch, rev: this.rev } : undefined
    s.emit(this.trainer ? "board:open" : "board:watch", { ...this.file, have }, (r: { ok: boolean; again?: boolean; same?: boolean; state?: BoardState | null }) => {
      if (this.asking !== turn) return
      if (!r?.ok) {
        if (this.trainer) { this.link = "refused"; this.tell() }
        // Switched on in Course Setup only now, or a hiccup: ask again
        this.retry = setTimeout(this.ask, r?.again ? 5000 : 60000)
        return
      }
      this.link = "live"
      if (!this.trainer) return this.take(r.state || null)
      if (r.same) {
        if (this.missed) this.sendAll()
        return this.tell()
      }
      if (!r.state) return
      this.epoch = r.state.epoch
      this.rev = r.state.rev
      if (first) {
        // Opened again during the class: go on with what was drawn before,
        // and add what was drawn while this was on its way.
        this.missed = false
        // It has changes when another tab has the board open, or this one was
        // reloaded: then what was saved is in there, or was wiped since.
        const mine = [...this.pages].map(([page, items]) => [page, r.state!.rev ? items.filter(i => !this.loaded.has(i.id)) : items] as const)
        this.pages = inOrder(r.state.pages)
        this.pages.forEach(items => items.forEach(i => this.loaded.add(i.id)))
        for (const [page, items] of mine) if (items.length) { this.apply({ a: "put", page, items }); this.sendItems(page, items) }
        this.view = { ...this.view, boards: this.view.place === null ? Math.max(this.view.boards, r.state.view.boards) : this.looseBoards() }
        this.send({ a: "view", ...this.view })
        this.tell()
      } else {
        this.sendAll() // drawn on while the connection was gone, or the server restarted
        this.tell()
      }
    })
  }
  private onOp = (d: { fileId: string; op: Op }) => {
    if (String(d?.fileId) !== this.file.fileId || this.link !== "live") return
    this.rev += 1
    if (d.op.a !== "view" && d.op.a !== "none") this.touched = Date.now()
    this.apply(d.op)
  }
  private onState = (d: { fileId: string; state: BoardState | null }) => {
    if (!this.trainer && String(d?.fileId) === this.file.fileId) this.take(d.state)
  }
  private onDown = () => { 
    this.asking = null
    this.link = "off"
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.waiting.length) this.missed = true
    this.waiting = []
    this.tell()
  }

  start() {
    const s = (this.socket = syncSocketAuth())
    if (!s) return
    s.on("board:op", this.onOp)
    s.on("board:state", this.onState)
    s.on("connect", this.ask)
    s.on("disconnect", this.onDown)
    this.ask()
  }
  /** `forget`: the trainer said Save or Don't save. The server then lets the drawing go; it does too with nothing unsaved. */
  stop(forget = false) {
    if (this.link === "live") this.flush()
    const s = this.socket
    this.asking = null
    clearTimeout(this.retry)
    this.socket = null
    this.link = "off"
    if (!s) return
    s.off("board:op", this.onOp)
    s.off("board:state", this.onState)
    s.off("connect", this.ask)
    s.off("disconnect", this.onDown)
    if (s.connected) s.emit(this.trainer ? "board:leave" : "board:unwatch", { courseId: this.file.courseId, fileId: this.file.fileId, forget: forget || !this.needsSave() })
  }
}

// ─── Geometry ────────────────────────────────────────────────────────────────

const toSegment = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0
  return Math.hypot(x - ax - t * dx, y - ay - t * dy)
}

export const LINE_HEIGHT = 1.25

/** left, top, right, bottom */
export function boundsOf(it: BoardItem): [number, number, number, number] {
  if (it.t === "text") {
    const lines = (it.s || "").split("\n")
    return [it.p[0], it.p[1], it.p[0] + Math.max(...lines.map(l => l.length)) * it.w * 0.56, it.p[1] + lines.length * it.w * LINE_HEIGHT]
  }
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity
  for (let i = 0; i < it.p.length; i += 2) {
    l = Math.min(l, it.p[i]); r = Math.max(r, it.p[i])
    t = Math.min(t, it.p[i + 1]); b = Math.max(b, it.p[i + 1])
  }
  return [l - it.w / 2, t - it.w / 2, r + it.w / 2, b + it.w / 2]
}

const bounds = new WeakMap<BoardItem, [number, number, number, number]>()

/** How far to the right and down a drawing goes. */
export function extentOf(items: BoardItem[]): [number, number] {
  let right = 0, bottom = 0
  for (const it of items) {
    let b = bounds.get(it)
    if (!b) bounds.set(it, (b = boundsOf(it)))
    right = Math.max(right, b[2])
    bottom = Math.max(bottom, b[3])
  }
  return [right, bottom]
}

/** The place x, y is on this item's line (within `reach`), or in its text. */
export function touches(it: BoardItem, x: number, y: number, reach: number): boolean {
  const [l, t, r, b] = boundsOf(it)
  if (x < l - reach || x > r + reach || y < t - reach || y > b + reach) return false
  if (it.t === "text") return true
  const near = reach + it.w / 2
  let p = it.p
  const [ax, ay, bx = p[0], by = p[1]] = p
  if (it.t === "rect") p = [ax, ay, bx, ay, bx, by, ax, by, ax, ay]
  if (it.t === "oval") {
    p = []
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * 2 * Math.PI
      p.push((ax + bx) / 2 + (Math.cos(a) * (bx - ax)) / 2, (ay + by) / 2 + (Math.sin(a) * (by - ay)) / 2)
    }
  }
  if (p.length === 2) return Math.hypot(x - p[0], y - p[1]) <= near
  for (let i = 2; i < p.length; i += 2) if (toSegment(x, y, p[i - 2], p[i - 1], p[i], p[i + 1]) <= near) return true
  return false
}

const n1 = (n: number) => Math.round(n * 10) / 10

/** SVG path of a pen stroke, rounded through the middles between its points. */
export function strokePath(p: number[]): string {
  if (p.length < 4) return `M${p[0]} ${p[1]}h.01`
  let d = `M${p[0]} ${p[1]}`
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${n1((p[i] + p[i + 2]) / 2)} ${n1((p[i + 1] + p[i + 3]) / 2)}`
  return `${d}L${p[p.length - 2]} ${p[p.length - 1]}`
}
