"use client"

// The trainer's tools for the whiteboard: one slim bar over the full width of the
// viewer, under the slide and the whiteboard.
//   Pen, More tools, Whiteboard on / off | Select, Highlighter, Eraser, Text | colour,
//   thickness | Undo, Redo, Delete | whiteboard page ‹ 1 / 2 › + | Save for students |
//   Collapse, Close
//   • Whiteboard off: it is put away and all of this works on the slide itself.
//   • Save asks what to save: the slides and the whiteboard, or only one of them (SaveBox).
//   • Close asks to save first when something new is drawn (SaveQuestion).
//   • More tools opens upward over the lower left of the slide, never over the
//     whiteboard: photos, files, all colours, thickness, "Write on the slide too" and
//     the 24 shapes (shapes.ts).
//   • Where not all of it fits, what is needed least goes into "…" (useRoom); Pen,
//     More tools, Whiteboard and Close always stay.
//   • Collapsed, "Expand tools" is left in its place.
import React, { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore } from "react"
import { flushSync } from "react-dom"
import {
  ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Ellipsis, Eraser, FilePlus2, FolderOpen, Highlighter, ImagePlus, Loader2, MousePointer2,
  Paperclip, PenLine, Plus, Presentation, Redo2, Save, SaveAll, Trash2, Type, Undo2, X, type LucideIcon,
} from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { ConfirmBox } from "../ViewerBar"
import { Said } from "./BoardArea"
import { addPhoto, attachFile, shortName } from "./boardFiles"
import { blankKey, MAX_BOARDS, pageKey, partOf, placeOf, sheetKey, type BoardItem, type BoardStore, type Part } from "./boardStore"
import { clearsAt } from "./localBoards"
import { boxOf, pathOf, SHAPES, shapeName, typeOf, type ShapeTool } from "./shapes"
import { nextNoteName, placesOf, placesText, type TeacherNote } from "./teacherNotes"
import { boardKey, chipSize, closingPress, inUse, pageInUse, removePicked, widthOf, type Tool, type Whiteboard } from "./Whiteboard"

const CSS = `
  .wb-tools { position: relative; z-index: 50; flex-shrink: 0; margin: 0 10px 10px; color: #27303b; font-family: 'Poppins','Segoe UI',system-ui,sans-serif; user-select: none; touch-action: manipulation; }
  :fullscreen .wb-tools { margin: 0 8px 8px; }
  .wb-line { display: flex; align-items: center; justify-content: space-between; gap: 6px; height: 52px; padding: 0 12px; overflow: hidden; border-radius: 12px; border: 1px solid #d9dcdf; background: #fff; box-shadow: 0 2px 10px rgba(15,23,42,.06); }
  .wb-line.tight { gap: 2px; padding: 0 6px; }
  .wb-part { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
  .wb-part.wide { gap: 8px; }
  .wb-line > hr { flex-shrink: 0; width: 1px; height: 30px; margin: 0; border: none; background: #e2e5e8; }
  .wb-tools.folded { display: flex; justify-content: flex-end; margin-bottom: 6px; }

  .wb-t {
    display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 38px; padding: 0 13px; flex-shrink: 0; border-radius: 9px; border: 1px solid #d5d9dc; background: #fff; color: #27303b;
    font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: background .1s;
  }
  .wb-t:hover:not(:disabled) { background: #f3f5f5; }
  .wb-t:disabled { opacity: .5; cursor: not-allowed; }
  .wb-t.teal { border-color: #0f766e; color: #0f766e; }
  .wb-t.teal:hover:not(:disabled), .wb-t.teal[aria-expanded=true] { background: #eef6f4; }
  .wb-t.main, .wb-t[aria-pressed=true] { border-color: #0f766e; background: #0f766e; color: #fff; }
  .wb-t.main:hover:not(:disabled), .wb-t[aria-pressed=true]:hover { background: #115e59; }
  .wb-t.bare { border-color: transparent; padding: 0 9px; }
  /* In the bar itself they are a little smaller than in its panels */
  .wb-line .wb-t { gap: 5px; height: 32px; padding: 0 10px; border-radius: 8px; font-size: 12.5px; }
  .wb-line .wb-t.bare { padding: 0 7px; }
  .wb-b {
    display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 38px; flex-shrink: 0; padding: 0;
    border: none; border-radius: 9px; background: transparent; color: #27303b; cursor: pointer; transition: background .1s, color .1s;
  }
  .wb-b:hover:not(:disabled) { background: #eef2f1; }
  .wb-b:disabled { opacity: .32; cursor: not-allowed; }
  .wb-b[aria-pressed=true] { background: #0f766e; color: #fff; }
  .wb-b.board { height: 32px; border: 1px solid #d5d9dc; border-radius: 8px; }
  .wb-b.board[aria-pressed=true] { border-color: #0f766e; background: #e3f1ee; color: #0f766e; }
  .wb-tools > [role=status] > .wb-told { bottom: calc(100% + 14px); }
  .wb-b.edged { border: 1px solid #d5d9dc; height: 34px; width: 34px; }
  .wb-b.named { flex-direction: column; gap: 3px; width: 72px; height: 54px; font: inherit; font-size: 11px; font-weight: 500; }
  .wb-size { width: 30px; height: 33px; }
  .wb-n { min-width: 38px; text-align: center; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .wb-c {
    position: relative; width: 28px; height: 28px; margin: 5px; padding: 0; flex-shrink: 0; border-radius: 999px; border: 1px solid rgba(15,23,42,.22); cursor: pointer; overflow: hidden;
  }
  .wb-c[aria-pressed=true], .wb-c.on { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #0f766e; }
  .wb-c input { position: absolute; inset: -8px; width: 56px; height: 56px; opacity: 0; cursor: pointer; }
  .wb-note { display: flex; flex-direction: column; justify-content: center; min-width: 0; max-width: 240px; height: 40px; padding: 0 6px; border: none; border-radius: 8px; background: none; color: inherit; font: inherit; font-size: 13px; font-weight: 500; text-align: left; white-space: nowrap; }
  .wb-note > small { display: flex; align-items: center; gap: 3px; font-size: 11px; font-weight: 500; color: #5a636d; }
  .wb-note > small > svg { flex-shrink: 0; }
  .wb-note > small > span { overflow: hidden; text-overflow: ellipsis; }
  /* The note's name gets the room that is left in the bar; 126px: the words over it always show */
  .wb-part:has(> .wb-note) { display: grid; grid-auto-flow: column; grid-template-columns: minmax(126px, max-content); grid-auto-columns: max-content; flex-shrink: 1; }
  button.wb-note { cursor: pointer; }
  button.wb-note:hover, button.wb-note[aria-expanded=true] { background: #eef2f1; }

  .wb-pop { position: absolute; bottom: calc(100% + 12px); z-index: 1; padding: 14px 16px; border-radius: 14px; border: 1px solid #dfe3e6; background: #fff; box-shadow: 0 14px 40px rgba(15,23,42,.2); }
  .wb-pop::after { content: ""; position: absolute; left: var(--tip); top: 100%; width: 15px; height: 15px; margin: -8px 0 0 -8px; transform: rotate(45deg); border: solid #dfe3e6; border-width: 0 1px 1px 0; background: #fff; }
  .wb-scroll { max-height: var(--high); margin: -14px -16px; padding: 14px 16px; overflow-y: auto; scrollbar-width: thin; container-type: inline-size; }
  .wb-pop h4 { margin: 0 0 7px; font-size: 13px; font-weight: 600; line-height: 1.3; color: #17181b; }
  .wb-pop h4:not(:first-child) { margin-top: 13px; }
  .wb-two { display: grid; grid-template-columns: auto minmax(0, 1fr); }
  .wb-two > div:last-child { display: flex; flex-direction: column; margin-left: 16px; padding-left: 16px; border-left: 1px solid #e2e5e8; }
  .wb-two section + section { margin-top: 12px; padding-top: 11px; border-top: 1px solid #e8eaed; }
  .wb-insert { display: flex; gap: 8px; }
  .wb-insert > .wb-t { padding: 0 11px; font-size: 13px; }
  .wb-inks { display: grid; grid-template-columns: repeat(5, 38px); gap: 2px 9px; }
  .wb-sizes { display: flex; gap: 14px; padding-left: 2px; }
  .wb-sizes > .wb-size { width: 36px; height: 36px; }
  .wb-shapes { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 7px; }
  .wb-shapes > .wb-b { width: 100%; height: 42px; border: 1px solid #dde1e4; }
  .wb-shapes > .wb-b[aria-pressed=true] { border-color: #0f766e; }
  @container (max-width: 560px) {
    .wb-two { grid-template-columns: minmax(0, 1fr); }
    .wb-two > div:last-child { margin: 14px 0 0; padding: 12px 0 0; border-left: none; border-top: 1px solid #e2e5e8; }
    .wb-two .wb-shapes { gap: 5px; }
  }
  @container (max-width: 330px) { .wb-two .wb-shapes { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
  .wb-switch { display: flex; align-items: center; gap: 10px; margin-top: 13px; font-size: 13.5px; font-weight: 500; cursor: pointer; }
  .wb-link { align-self: flex-end; margin-top: auto; padding: 3px 0 0; border: none; background: none; color: #b42318; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; }
  .wb-link:hover { text-decoration: underline; }
  .wb-rows { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }

  .wb-name { width: 100%; height: 38px; padding: 0 10px; border-radius: 8px; border: 1px solid #b9c0c5; font: inherit; font-size: 13.5px; color: #17181b; user-select: text; }
  .wb-say { margin: 0; font-size: 12px; line-height: 1.45; color: #5a636d; overflow-wrap: anywhere; }
  .wb-saved { display: flex; align-items: center; gap: 2px; padding: 5px 0; border-top: 1px solid #eceeef; }
  .wb-saved > div { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; }
  .wb-saved > div > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .wb-saved small { display: block; font-size: 11.5px; font-weight: 500; color: #5a636d; }
  .wb-ask { display: grid; gap: 8px; width: 100%; }
  .wb-ask > .vb-cf-btn { order: 9; justify-self: end; }
  .wb-choice { padding: 9px 12px; border-radius: 9px; border: 1px solid #d5d9dc; background: #fff; color: #5a636d; font: inherit; font-size: 12px; line-height: 1.45; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
  .wb-choice b { display: block; font-size: 13.5px; font-weight: 600; color: #17181b; }
  .wb-choice:hover:not(:disabled) { background: #f3f5f5; }
  .wb-choice.main { border-color: #0f766e; background: #0f766e; color: #dcf1ed; }
  .wb-choice.main b { color: #fff; }
  .wb-choice.main:hover:not(:disabled) { background: #115e59; }
  .wb-choice:disabled { opacity: .55; cursor: not-allowed; }
  .wb-parts { display: grid; gap: 6px; margin: 0; padding: 0; border: none; }
  .wb-parts > legend, .wb-label { display: block; margin-bottom: 5px; padding: 0; font-size: 13px; font-weight: 600; color: #17181b; }
  .wb-parts > label { display: flex; gap: 10px; padding: 9px 12px; border-radius: 9px; border: 1px solid #d5d9dc; color: #5a636d; font-size: 12px; line-height: 1.45; cursor: pointer; }
  .wb-parts > label:hover { background: #f3f5f5; }
  .wb-parts > label:has(:checked) { border-color: #0f766e; background: #eef6f4; }
  .wb-parts > label:has(:disabled) { opacity: .55; cursor: not-allowed; }
  .wb-parts > label:has(:focus-visible) { outline: 2px solid #0f766e; outline-offset: 1px; }
  .wb-parts input { flex-shrink: 0; width: 16px; height: 16px; margin: 2px 0 0; accent-color: #0f766e; }
  .wb-parts b { display: block; font-size: 13.5px; font-weight: 600; color: #17181b; }
  .wb-form { display: grid; gap: 14px; width: 100%; font-size: 13px; }
  .wb-t:focus-visible, .wb-b:focus-visible, .wb-note:focus-visible, .wb-link:focus-visible, .wb-name:focus-visible, .wb-choice:focus-visible { outline: 2px solid #0f766e; outline-offset: 1px; }
  .wb-c:focus-visible, .wb-c:focus-within { outline: 2px solid #0f766e; outline-offset: 5px; }
  /* A touch board: room for a finger */
  @media (pointer: coarse) {
    .wb-line { height: 62px; }
    .wb-b, .wb-t, .wb-line .wb-t, .wb-b.board { min-width: 42px; height: 44px; }
    .wb-shapes > .wb-b { min-width: 0; }
    .wb-c { width: 32px; height: 32px; }
  }
`

const COLORS: [string, string][] = [
  ["#111827", "Black"], ["#dc2626", "Red"], ["#2563eb", "Blue"], ["#16a34a", "Green"], ["#facc15", "Yellow"],
  ["#ea580c", "Orange"], ["#9333ea", "Purple"], ["#ffffff", "White"],
]
const SIZE_NAMES = ["Thin", "Medium", "Thick", "Extra thick"]
const TOOLS: { tool: Tool; Icon: LucideIcon; label: string }[] = [
  { tool: "select", Icon: MousePointer2, label: "Select and move — click what you drew, or drag a frame around it, then drag it to another place" },
  { tool: "hl", Icon: Highlighter, label: "Highlighter" },
  { tool: "eraser", Icon: Eraser, label: "Eraser — rub over what should go" },
  { tool: "text", Icon: Type, label: "Text — click where it should go" },
]
const nameOf = (label: string) => label.split(" — ")[0]

// ─── What the bar is made of ─────────────────────────────────────────────────

interface Press { label: string; Icon: LucideIcon; onClick: () => void; pressed?: boolean; disabled?: boolean; edged?: boolean; named?: boolean }
const Button = ({ label, Icon, onClick, pressed, disabled, edged, named }: Press) => (
  <button type="button" className={`wb-b${edged ? " edged" : ""}${named ? " named" : ""}`} title={label} aria-label={nameOf(label)} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
    <Icon size={named ? 18 : 19} />{named && <span>{nameOf(label)}</span>}
  </button>
)

// Where each shape lies on its button (24 x 24)
const ICON: Record<ShapeTool, [number, number, number, number]> = {
  circle: [3.5, 3.5, 20.5, 20.5], oval: [2, 6.5, 22, 17.5], square: [4, 4, 20, 20], rect: [2, 6, 22, 18], round: [2, 6, 22, 18], tri: [3, 4, 21, 20], diamond: [2.5, 2.5, 21.5, 21.5], hex: [2, 4, 22, 20],
  line: [3, 12, 21, 12], dash: [2, 12, 22, 12], arc: [3, 16, 21, 16], elbow: [3, 6, 21, 18], larrow: [3, 12, 21, 12], arrow: [3, 12, 21, 12], arrow2: [2, 12, 22, 12], carrow: [4, 19, 20, 8],
  cyl: [4.5, 2.5, 19.5, 21.5], para: [2, 6, 22, 18], trap: [2, 6, 22, 18], doc: [4, 4, 20, 20], bubble: [3, 3.5, 21, 21.5], cloud: [2, 5, 22, 19], star: [2, 2.5, 22, 21.5], heart: [2.5, 4, 21.5, 20.5],
}
const ShapeIcon = ({ shape, size = 23 }: { shape: ShapeTool; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={pathOf(typeOf(shape), ...ICON[shape], 5.5)} strokeDasharray={shape === "dash" ? "4 4" : undefined} />
  </svg>
)

/** Where something this large goes without covering what is there, as near the middle as that allows. null: no room. */
function freeSpot(items: BoardItem[], w: number, h: number, wide: number, high: number): [number, number] | null {
  const taken = items.map(boxOf), x = Math.max(8, (wide - w) / 2), y = Math.max(8, (high - h) / 2)
  const free = (l: number, t: number) => !taken.some(o => o[0] < l + w + 8 && o[2] > l - 8 && o[1] < t + h + 8 && o[3] > t - 8)
  if (free(x, y)) return [x, y]
  let best: [number, number] | null = null, near = Infinity
  for (let t = 8; t + h <= high - 8; t += 16) {
    for (let l = 8; l + w <= wide - 8; l += 16) {
      const far = Math.hypot(l - x, t - y)
      if (far < near && free(l, t)) [best, near] = [[l, t], far]
    }
  }
  return best
}

/** `done`: false while a colour of one's own is still being looked for. */
function Swatches({ ink, onInk }: { ink: string; onInk: (color: string, done: boolean) => void }) {
  const own = useRef<HTMLInputElement>(null)
  const latest = useRef(onInk)
  latest.current = onInk
  useEffect(() => {
    const el = own.current!, chosen = () => latest.current(el.value, true)
    el.addEventListener("change", chosen)
    return () => el.removeEventListener("change", chosen)
  }, [])
  const other = !COLORS.some(([c]) => c === ink)
  return (
    <div className="wb-inks">
      {COLORS.map(([c, name]) => (
        <button key={c} type="button" className="wb-c" style={{ background: c }} title={name} aria-label={name} aria-pressed={ink === c} onClick={() => onInk(c, true)} />
      ))}
      <label className={`wb-c${other ? " on" : ""}`} title="Another colour" style={{ background: other ? ink : "conic-gradient(#ef4444,#eab308,#22c55e,#06b6d4,#6366f1,#ec4899,#ef4444)" }}>
        <input ref={own} type="color" aria-label="Another colour" value={ink} onChange={e => onInk(e.target.value, false)} />
      </label>
    </div>
  )
}

const Sizes = ({ size, onSize }: { size: number; onSize: (size: number) => void }) => <>
  {SIZE_NAMES.map((name, i) => (
    <button key={name} type="button" className="wb-b wb-size" title={`${name} line`} aria-label={`${name} line`} aria-pressed={size === i} onClick={() => onSize(i)}>
      <span style={{ width: 6 + i * 4, height: 6 + i * 4, borderRadius: 99, background: "currentColor" }} />
    </button>
  ))}
</>

/**
 * Opens upward from the bar's button with data-opens={name}, until a press beside it or Esc.
 * `width`: as wide as it wants to be. `bySlide`: it ends where the whiteboard begins.
 */
function Pop({ name, label, width, bySlide, onClose, children }: { name: string; label: string; width: number; bySlide?: boolean; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  // In its place before the first paint. Never hidden until then: a hidden field can't take the cursor
  const [at, setAt] = useState<React.CSSProperties>({ width })
  const close = useRef(onClose)
  close.current = onClose
  useLayoutEffect(() => {
    const bar = box.current!.closest<HTMLElement>(".wb-tools")!, viewer = bar.parentElement!
    const place = () => {
      const whole = bar.getBoundingClientRect(), scale = bar.offsetWidth / whole.width // the page is zoomed (globals.css)
      const x = (n: number) => (n - whole.left) * scale
      const button = bar.querySelector(`[data-opens="${name}"]`)?.getBoundingClientRect() || whole
      const middle = x((button.left + button.right) / 2)
      const board = bySlide ? x(viewer.querySelector(".wb-side")?.getBoundingClientRect().left ?? whole.right) : 0
      const room = board > 300 ? board - 14 : bar.offsetWidth // on an upright screen the whiteboard is under the slide
      const w = Math.min(width, room), left = Math.max(0, Math.min(room - w, middle - (bySlide ? 130 : w / 2)))
      setAt({ left, width: w, "--tip": `${Math.max(18, Math.min(w - 18, middle - left))}px`, "--high": `${(whole.top - viewer.getBoundingClientRect().top) * scale - 26}px` } as React.CSSProperties)
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(bar)
    return () => watch.disconnect()
  }, [name, width, bySlide])
  useEffect(() => {
    const el = box.current!, bar = el.closest(".wb-tools")!, button = () => bar.querySelector<HTMLElement>(`[data-opens="${name}"]`)
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element
      if (el.contains(t) || button()?.contains(t)) return
      closingPress.event = e
      close.current()
      // On the slide this press only closes: a slideshow would go on to its next step
      const slides = bar.parentElement!.querySelector(".wb-side")?.parentElement
      if (!slides?.contains(t) || t.closest(".wb-side, [data-wb-layer], button, a, [role=button]")) return
      const stop = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault() }
      window.addEventListener("click", stop, { capture: true, once: true })
      window.addEventListener("pointerup", () => setTimeout(() => window.removeEventListener("click", stop, true), 60), { capture: true, once: true })
    }
    // Esc closes only this: not the file, and not full view where the browser allows that
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      e.preventDefault()
      if (el.contains(document.activeElement)) button()?.focus()
      close.current()
    }
    const keys = document.fullscreenElement ? (navigator as { keyboard?: { lock?: (k: string[]) => Promise<void>; unlock?: () => void } }).keyboard : undefined
    keys?.lock?.(["Escape"]).catch(() => {})
    // A click in the slideshow's frame, which keeps its clicks to itself
    const onBlur = () => setTimeout(() => { if (document.activeElement?.tagName === "IFRAME") close.current() })
    document.addEventListener("pointerdown", onDown, true)
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("blur", onBlur)
    return () => {
      keys?.unlock?.()
      document.removeEventListener("pointerdown", onDown, true)
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("blur", onBlur)
    }
  }, [name])
  return <div ref={box} className="wb-pop" role="dialog" aria-label={label} style={at}><div className="wb-scroll">{children}</div></div>
}

// What leaves the bar for "…", one after the other, until the rest fits
const SIZES = 1, WORD = 2, LABEL = 3, SAVE_AS = 4, SOME_TOOLS = 5, PAGES = 6, SAVE = 7, ALL = 8, TIGHT = 9

/** How many steps of that it takes. */
function useRoom(line: React.RefObject<HTMLDivElement | null>, there: string): number {
  const [out, setOut] = useState(0)
  const [, measure] = useReducer((n: number) => n + 1, 0)
  useLayoutEffect(() => {
    const el = line.current
    if (el && out < TIGHT && el.scrollWidth > el.clientWidth + 1) setOut(out + 1)
  })
  useLayoutEffect(() => {
    const el = line.current
    if (!el) return
    setOut(0) // the bar is back, or has other things in it: measured from the start
    measure()
    let width = el.clientWidth, gone = false
    const again = () => { if (!gone) flushSync(() => { setOut(0); measure() }) }
    const watch = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      again()
    })
    watch.observe(el)
    if (document.fonts?.status === "loading") document.fonts.ready.then(again) // the words get their real width
    return () => { gone = true; watch.disconnect() }
  }, [line, there])
  return out
}

// ─── The bar ─────────────────────────────────────────────────────────────────

/** In the viewer's outer box, under the row with the slide and the whiteboard. */
export function WhiteboardBar({ wb, onGo }: { wb: Whiteboard | null; onGo: (place: number) => void }) {
  if (!wb?.writing || !wb.store) return null
  return <><style>{CSS}</style><Bar wb={wb} store={wb.store} onGo={onGo} /></>
}

type Ask = { title: string; text: string; yes: string; go: () => void } | null
type Open = "more" | "ink" | "rest" | "notes" | null

function Bar({ wb, store, onGo }: { wb: Whiteboard; store: BoardStore; onGo: (place: number) => void }) {
  const { view, pens, setPens, place, word, side, setSide, picked, tell } = wb
  const { tool, color, hlColor, size } = pens
  const page = pageInUse(wb), pages = inUse(wb)
  const use = <T,>(read: () => T) => useSyncExternalStore(store.subscribe, read, read)
  const canUndo = use(() => store.canUndo(pages))
  const canRedo = use(() => store.canRedo(pages))
  const empty = use(() => !store.items(page).length)
  const [open, setOpen] = useState<Open>(null)
  const [folded, setFolded] = useState(false)
  const [ask, setAsk] = useState<Ask>(null)
  const line = useRef<HTMLDivElement>(null)
  const out = useRoom(line, `${folded} ${side}`)
  const shut = useCallback(() => setOpen(null), [])
  const turnOpen = (what: Open) => setOpen(o => (o === what ? null : what))
  const saving = useSaving(wb, store, onGo, setAsk, shut)

  // ── Tools
  const choose = (t: Tool) => { setPens(p => ({ ...p, tool: t })); shut() }
  const anyPicked = picked.ids.length > 0
  /** What is picked gets this colour or thickness. */
  const restyle = (make: (it: BoardItem) => BoardItem) => {
    const before = store.items(picked.page).filter(i => picked.ids.includes(i.id) && i.t !== "img" && i.t !== "file"), after = before.map(make)
    store.put(picked.page, after)
    store.remember(picked.page, before, after)
  }
  const ink = tool === "hl" ? hlColor : color
  const setInk = (c: string, done: boolean) => {
    setPens(p => (p.tool === "hl" ? { ...p, hlColor: c } : { ...p, color: c, tool: !anyPicked && ["select", "eraser"].includes(p.tool) ? "pen" : p.tool }))
    if (done && anyPicked) restyle(it => ({ ...it, c }))
  }
  const setSize = (n: number) => {
    setPens(p => ({ ...p, size: n }))
    if (anyPicked) restyle(it => ({ ...it, w: widthOf(it.t, n, picked.page) }))
  }
  const shape = shapeName(tool)

  // ── Photos and files
  const photoBox = useRef<HTMLInputElement>(null), fileBox = useRef<HTMLInputElement>(null)
  const now = useRef(wb)
  now.current = wb
  const insert = async (as: "photo" | "file", file: File | undefined) => {
    if (!file) return
    // To the whiteboard page it was chosen for, wherever the trainer is when it has arrived
    const layer = document.querySelector<HTMLElement>(`[data-wb-layer="${page}"]`)
    const paper = layer?.firstElementChild?.getBoundingClientRect(), seen = layer?.getBoundingClientRect()
    const unit = paper ? 1000 / paper.width : 1, wide = seen ? seen.width * unit : 1000, high = seen ? seen.height * unit : 700
    tell({ text: `Adding "${shortName(file.name)}"…`, busy: true })
    try {
      let w: number, h: number, item: BoardItem
      if (as === "photo") {
        const photo = await addPhoto(store.file, file)
        // Whole, and with room beside it; a small one is not blown up
        const fit = Math.min((wide * 0.72) / photo.width, (high * 0.62) / photo.height, unit)
        ;[w, h] = [photo.width * fit, photo.height * fit]
        item = store.newItem("img", "#111827", 1, [], photo.name, photo.u)
      } else {
        const made = await attachFile(store.file, file)
        const letters = widthOf("text", 0, page)
        ;[w, h] = chipSize(made.name, letters)
        const fit = Math.min(1, (wide * 0.9) / w)
        ;[w, h] = [w * fit, h * fit]
        item = store.newItem("file", "#0f766e", letters * fit, [], made.name, made.u)
      }
      const there = store.items(page)
      let spot = freeSpot(there, w, h, wide, high)
      // A photo comes in smaller rather than over something
      if (as === "photo") for (const less of [0.8, 0.65, 0.5]) {
        if (spot) break
        spot = freeSpot(there, w * less, h * less, wide, high)
        if (spot) [w, h] = [w * less, h * less]
      }
      // No room at all: in the middle, the next one a little beside the one before
      const step = (there.filter(i => i.t === "img" || i.t === "file").length % 6) * 26
      const [l, t] = spot || [Math.max(8, (wide - w) / 2 + step), Math.max(8, (high - h) / 2 + step)]
      item.p = [l, t, l + w, t + h].map(n => Math.round(n * 10) / 10)
      store.put(page, [item])
      store.remember(page, [], [item])
      tell(null)
      const { setPens, setPicked } = now.current
      if (pageInUse(now.current) !== page) return tell({ text: `"${shortName(item.s!)}" is on the ${page[0] === "p" ? word : "whiteboard"} you added it to` })
      setPens(p => ({ ...p, tool: "select" }))
      setPicked({ page, ids: [item.id] })
    } catch (e: any) {
      tell({ text: e.message, bad: true })
    }
  }
  const inputs = <>
    <input ref={photoBox} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden data-wb-photo onChange={e => { insert("photo", e.target.files?.[0]); e.target.value = "" }} />
    <input ref={fileBox} type="file" hidden data-wb-file onChange={e => { insert("file", e.target.files?.[0]); e.target.value = "" }} />
  </>

  // ── Whiteboard pages: the slide's own, then those of no slide
  const own = use(() => (place === null ? 0 : Math.max(1, view.sheet, ...store.keysOn(place).filter(k => k[0] === "b").map(k => Number(k.split("-")[1])))))
  const count = own + view.boards
  const at = view.board ? own + view.board : view.sheet
  const turn = (to: number) => (to > own || place === null ? store.setView({ board: to - own }) : store.turnTo(pageKey(place), to))
  const lastEmpty = use(() => !store.items(place === null ? blankKey(view.boards) : sheetKey(place, own)).length)
  const add = () => {
    if (place === null) store.setView({ board: view.boards + 1, boards: view.boards + 1 })
    else store.turnTo(pageKey(place), own + 1)
  }

  const remove = () => {
    if (removePicked(wb)) return
    store.clear(page)
    tell({ text: side ? "This whiteboard page is cleared" : `What was on this ${word} is cleared`, undo: true })
  }

  if (folded) {
    return (
      <div className="wb-tools folded">
        {inputs}
        {!side && <Said wb={wb} store={store} page={page} />}
        <button type="button" className="wb-t teal" title="Show the whiteboard's tools again" onMouseDown={e => e.preventDefault()} onClick={() => setFolded(false)}><ChevronUp size={16} /> Expand tools</button>
      </div>
    )
  }

  const away = (t: Tool) => out >= SOME_TOOLS && !(t === "eraser" && out < ALL) // in "…"
  const inRest = TOOLS.find(t => t.tool === tool && away(t.tool))
  const tools = (named: boolean) => TOOLS
    .filter(t => away(t.tool) === named)
    .map(({ tool: t, ...o }) => <Button key={t} {...o} named={named} pressed={tool === t} onClick={() => choose(t)} />)
  const undo = <Button label="Undo — Ctrl+Z" Icon={Undo2} disabled={!canUndo} onClick={() => store.undo(pages)} />
  const redoDelete = <>
    <Button label="Redo — Ctrl+Y" Icon={Redo2} disabled={!canRedo} onClick={() => store.redo(pages)} />
    <Button label={anyPicked ? "Delete — what is selected" : `Delete — everything on this ${side ? "whiteboard page" : word}`} Icon={Trash2} disabled={empty && !anyPicked} onClick={remove} />
  </>
  const paging = (
    <div className="wb-part" role="group" aria-label="Whiteboard pages">
      <Button label="Previous whiteboard page" Icon={ChevronLeft} disabled={at <= 1} onClick={() => turn(at - 1)} />
      <span className="wb-n" title="Whiteboard page">{at} / {count}</span>
      <Button label="Next whiteboard page" Icon={ChevronRight} disabled={at >= count} onClick={() => turn(at + 1)} />
      <Button edged label={lastEmpty ? "Add whiteboard page — the last one is still empty" : "Add whiteboard page"} Icon={Plus} disabled={lastEmpty || (place === null ? view.boards : own) >= MAX_BOARDS} onClick={add} />
    </div>
  )
  const { note, busy, state, status, mine, press } = saving
  const save = (
    <button type="button" className="wb-t main" aria-haspopup="dialog" disabled={busy} title={note ? `Save over "${note.name}"` : "Save as a teacher note your students can open"} onClick={() => press()}>
      {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save
    </button>
  )
  const saveAs = (
    <button type="button" className="wb-t" aria-haspopup="dialog" disabled={busy} title="Save as another note" onClick={() => press(true)}><SaveAll size={14} /> Save as</button>
  )

  return (
    <div
      className="wb-tools"
      role="toolbar"
      aria-label="Whiteboard tools"
      // The keys stay with the slides (Space = next), and a text being typed is finished first
      onPointerDownCapture={() => { const t = document.activeElement as HTMLElement | null; if (t?.matches("[data-wb-text]")) t.blur() }}
      onMouseDown={e => { if (!(e.target as HTMLElement).matches("input")) e.preventDefault() }}
    >
      {inputs}
      {!side && <Said wb={wb} store={store} page={page} />}
      <div className={`wb-line${out < TIGHT ? "" : " tight"}`} ref={line}>
        <div className="wb-part wide">
          <button type="button" className="wb-t" title="Pen" aria-label="Pen" aria-pressed={tool === "pen"} onClick={() => choose("pen")}><PenLine size={15} />{out < SAVE && " Pen"}</button>
          <button type="button" className="wb-t teal" data-opens="more" aria-label="More tools" aria-haspopup="dialog" aria-expanded={open === "more"} aria-pressed={!!shape}
            title={shape ? `${shape} — drag on the whiteboard to draw it. Click for more tools` : "Photos, files, colours and shapes"} onClick={() => turnOpen("more")}>
            {shape && <ShapeIcon shape={tool as ShapeTool} size={16} />} {out < TIGHT ? "More tools" : "More"} {out < TIGHT && (open === "more" ? <ChevronDown size={14} /> : <ChevronUp size={14} />)}
          </button>
          {open === "more" && <MoreTools wb={wb} store={store} ink={ink} onInk={setInk} onSize={setSize} onShape={choose} onClose={shut}
            onPhoto={() => { shut(); photoBox.current!.click() }} onFile={() => { shut(); fileBox.current!.click() }} />}
          {place !== null && (
            <button type="button" className="wb-b board" aria-label="Whiteboard" aria-pressed={side}
              title={side ? `Whiteboard is on — click to put it away and write on the ${word} alone` : `Whiteboard is off, you write on the ${word} — click to bring it back`}
              onClick={() => { shut(); setSide(!side) }}><Presentation size={18} /></button>
          )}
        </div>
        {out < ALL && <><hr /><div className="wb-part">{tools(false)}</div></>}
        {out < TIGHT && <hr />}
        <div className="wb-part">
          <button type="button" className="wb-c on" data-opens="ink" style={{ background: ink }} title="Colour" aria-label={`Colour: ${COLORS.find(([c]) => c === ink)?.[1] || ink}`} aria-haspopup="dialog" aria-expanded={open === "ink"} onClick={() => turnOpen("ink")} />
          {open === "ink" && (
            <Pop name="ink" label="Colour and thickness" width={268} onClose={shut}>
              <h4>Colour</h4>
              <Swatches ink={ink} onInk={(c, done) => { setInk(c, done); if (done) shut() }} />
              {out >= SIZES && <><h4>Thickness</h4><div className="wb-sizes"><Sizes size={size} onSize={setSize} /></div></>}
            </Pop>
          )}
          {out < SIZES && <Sizes size={size} onSize={setSize} />}
        </div>
        {out < ALL && <><hr /><div className="wb-part">{undo}{out < PAGES && redoDelete}</div></>}
        {side && out < PAGES && <><hr />{paging}</>}
        {out < TIGHT && <hr />}
        <div className="wb-part wide">
          {out < LABEL && (mine.length || note ? (
            <button type="button" className="wb-note" data-opens="notes" aria-haspopup="dialog" aria-expanded={open === "notes"} title={`${status || "Save for students"} — open your saved notes`} onClick={() => turnOpen("notes")}>
              Save for students<small><span>{note?.name || status || `My notes (${mine.length})`}</span>{note && state}{open === "notes" ? <ChevronDown size={12} /> : <ChevronUp size={12} />}</small>
            </button>
          ) : <div className="wb-note">Save for students{status && <small><span>{status}</span></small>}</div>)}
          {out < SAVE && save}
          {out < SAVE_AS && saveAs}
          {out >= LABEL && (
            <button type="button" className="wb-t bare" data-opens="rest" title={inRest ? `${nameOf(inRest.label)} is on — click for more of the toolbar` : "More of the toolbar"} aria-label="More of the toolbar"
              aria-pressed={!!inRest} aria-haspopup="dialog" aria-expanded={open === "rest"} onClick={() => turnOpen("rest")}>{inRest && <inRest.Icon size={18} />}<Ellipsis size={19} /></button>
          )}
        </div>
        {out < WORD && <hr />}
        <button type="button" className="wb-t bare" title="Collapse the tools" aria-label="Collapse the tools" onClick={() => { shut(); setFolded(true) }}><ChevronDown size={17} />{out < WORD && " Collapse"}</button>
        <button type="button" className="wb-t" title="Close the whiteboard and its tools" aria-label="Close the whiteboard" onClick={() => { shut(); wb.toggle() }}><X size={15} />{out < WORD && " Close"}</button>
      </div>
      {open === "notes" && <Pop name="notes" label="Your saved notes" width={330} onClose={shut}><NotesList saving={saving} word={word} /></Pop>}
      {open === "rest" && (
        <Pop name="rest" label="More of the toolbar" width={344} onClose={shut}>
          {out >= SOME_TOOLS && <><h4>Tools</h4><div className="wb-rows">{tools(true)}</div></>}
          {out >= PAGES && <><h4>{side ? "Whiteboard page" : "Undo and delete"}</h4><div className="wb-rows">{side && paging}{out >= ALL && undo}{redoDelete}</div></>}
          <h4>Save for students</h4>
          {out >= SAVE_AS && <div className="wb-rows" style={{ marginBottom: 8 }}>{out >= SAVE && save}{saveAs}</div>}
          <NotesList saving={saving} word={word} said />
        </Pop>
      )}
      {saving.box && <SaveBox wb={wb} store={store} over={saving.box.over} onClose={saving.closeBox} />}
      {ask && (
        <ConfirmBox title={ask.title} text={ask.text} onEscape={() => setAsk(null)}>
          <button type="button" className="vb-cf-btn" onClick={() => setAsk(null)}>Cancel</button>
          <button type="button" className="vb-cf-btn vb-cf-yes" onClick={ask.go}>{ask.yes}</button>
        </ConfirmBox>
      )}
    </div>
  )
}

/** The panel over the lower left of the slide. */
function MoreTools({ wb, store, ink, onInk, onSize, onShape, onPhoto, onFile, onClose }: {
  wb: Whiteboard
  store: BoardStore
  ink: string
  onInk: (color: string, done: boolean) => void
  onSize: (size: number) => void
  onShape: (shape: ShapeTool) => void
  onPhoto: () => void
  onFile: () => void
  onClose: () => void
}) {
  const { place, word, pens, onSlide, setOnSlide, side } = wb
  const onIt = () => place !== null && store.items(pageKey(place)).length > 0
  const inked = useSyncExternalStore(store.subscribe, onIt, onIt)
  return (
    <Pop name="more" label="More tools" width={720} bySlide onClose={onClose}>
      <div className="wb-two">
        <div>
          <h4>Insert</h4>
          <div className="wb-insert">
            <button type="button" className="wb-t" onClick={onPhoto}><ImagePlus size={17} /> Add photo</button>
            <button type="button" className="wb-t" onClick={onFile}><Paperclip size={16} /> Attach file</button>
          </div>
          <h4>Colour</h4>
          <Swatches ink={ink} onInk={onInk} />
          <h4>Thickness</h4>
          <div className="wb-sizes"><Sizes size={pens.size} onSize={onSize} /></div>
          {place !== null && side && (
            <label className="wb-switch" title={`Off: the ${word} stays as it is. On: you can write on it too, and your class sees that at once`}>
              <Switch checked={onSlide} onCheckedChange={setOnSlide} className="data-[state=checked]:bg-teal-700 data-[state=unchecked]:bg-gray-300" />
              Write on the {word} too
            </label>
          )}
        </div>
        <div>
          {SHAPES.map(({ title, shapes }) => (
            <section key={title} aria-label={title}>
              <h4>{title}</h4>
              <div className="wb-shapes">
                {shapes.map(([t, name]) => (
                  <button key={t} type="button" className="wb-b" title={name} aria-label={name} aria-pressed={pens.tool === t} onClick={() => onShape(t)}><ShapeIcon shape={t} /></button>
                ))}
              </div>
            </section>
          ))}
          {inked && <button type="button" className="wb-link" onClick={() => store.clear(pageKey(place!))}>Clear what is on the {word} itself</button>}
        </div>
      </div>
    </Pop>
  )
}

// ─── Saving ──────────────────────────────────────────────────────────────────

/** Save, Save as, and the notes saved for the students. */
function useSaving(wb: Whiteboard, store: BoardStore, onGo: (place: number) => void, setAsk: (ask: Ask) => void, shut: () => void) {
  const { notes, tell } = wb
  const use = <T,>(read: () => T) => useSyncExternalStore(store.subscribe, read, read)
  const note = use(() => store.note)
  const any = use(() => store.any)
  const unsaved = use(store.needsSave)
  const behind = use(store.behind) // also when it is only kept for today
  const part = use(() => store.part)
  const [box, setBox] = useState<{ /** The note it goes into; null = a new one */ over: { id: string; name: string } | null } | null>(null)
  const [busy, setBusy] = useState(false)

  const work = async (go: () => Promise<string>) => {
    setBusy(true)
    try { tell({ text: await go() }) } catch (e: any) { tell({ text: e.message, bad: true }) }
    setBusy(false)
  }
  /** Save (`other`: as another note) was pressed: what to save is asked. */
  const press = (other = false) => {
    shut()
    if (!any) tell({ text: "Nothing is drawn yet" })
    else if (!other && note && !behind) tell({ text: `"${note.name}" is saved already` })
    else setBox({ over: other ? null : note })
  }
  // Another drawing on the board: what is new on this one is asked about first
  const change = (to: TeacherNote | null) => {
    const go = () => {
      setAsk(null)
      shut()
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
  const state = !behind ? "· saved" : unsaved || !part || part === "both" ? "· not saved yet" : `· only ${partNames(store)[part]} saved`
  return {
    note, any, busy, press, change, remove, box, closeBox: () => setBox(null),
    mine: notes.list.filter(n => n.mine),
    state, status: note ? `${note.name} ${state}` : any ? "Not saved yet" : "",
  }
}

// ─── What to save ────────────────────────────────────────────────────────────

/** In the middle of a sentence. */
const partNames = (store: BoardStore) => ({ slide: store.file.kind === "pdf" ? "PDF" : "slides", board: "whiteboard" })

/** The slides / pages something is written on, itself or on their whiteboards. */
const writtenOn = (store: BoardStore) => {
  const keys = Object.keys(store.all().pages)
  const on = (its: string[]) => [...new Set(its.map(placeOf))].filter((n): n is number => n !== null).sort((a, b) => a - b)
  const slide = keys.filter(k => k[0] === "p"), board = keys.filter(k => k[0] !== "p")
  return { slide: slide.length > 0, board: board.length > 0, slides: on(slide), boards: on(board) }
}

/** Saves `part` of the drawing: over note `over`, or as a new one called `name`. */
async function savePart(wb: Whiteboard, store: BoardStore, part: Part, over: { id: string; name: string } | null, name: string) {
  const all = store.all()
  // What is not chosen stays in the note as it was saved before
  const sent = partOf(all, part, over ? wb.notes.list.find(n => n.id === over.id) : undefined)
  const saved = await wb.notes.save(sent, over ? { id: over.id } : { name })
  store.savedAs(saved, all, part, sent)
  return saved
}

/** What note `id` holds. */
const heldBy = (wb: Whiteboard, id?: string) => {
  const keys = Object.keys(wb.notes.list.find(n => n.id === id)?.pages || {})
  return { slide: keys.some(k => k[0] === "p"), board: keys.some(k => k[0] !== "p") }
}

/** The part chosen at first: the one chosen last time, if there is something on it. Erased since it was saved counts too: saving takes it out of the note. */
function usePart(wb: Whiteboard, store: BoardStore, over: { id: string } | null) {
  const [on] = useState(() => writtenOn(store))
  const [part, setPart] = useState<Part>(() => {
    const old = heldBy(wb, over?.id), slide = on.slide || old.slide, board = on.board || old.board
    return slide && board ? store.part || "both" : slide ? "slide" : "board"
  })
  return { on, part, setPart }
}

/** Slides and whiteboard, or only one of them. */
function Parts({ wb, store, on, part, setPart, over, busy }: { wb: Whiteboard; store: BoardStore; over: { id: string } | null; busy: boolean } & ReturnType<typeof usePart>) {
  const pdf = store.file.kind === "pdf", W = pdf ? "PDF" : "Slides"
  const old = heldBy(wb, over?.id), slide = on.slide || old.slide, board = on.board || old.board
  const places = (n: number[]) => `${wb.word}${n.length > 1 ? "s" : ""} ${n.slice(0, 5).join(", ")}${n.length > 5 ? ` +${n.length - 5}` : ""}`
  const slideSays = on.slide ? `What you wrote on ${places(on.slides)}` : old.slide ? "You erased it: it goes from the note" : `Nothing is written on the ${wb.word}s`
  const boardSays = on.board ? (on.boards.length ? `The whiteboard of ${places(on.boards)}` : "What is on the whiteboard") : old.board ? "You erased it: it goes from the note" : "Nothing is on the whiteboard"
  const rows: [Part, string, string, boolean][] = [
    ["both", `${W} and whiteboard`, "Everything you wrote", slide && board],
    ["slide", `${W} only`, slideSays, slide],
    ["board", "Whiteboard only", boardSays, board],
  ]
  // What happens to the part that is drawn and not chosen
  const left = part === "slide" ? "board" : part === "board" ? "slide" : null
  const rest = left === "board" ? "The whiteboard" : pdf ? "What is on the PDF" : "What is on the slides"
  return (
    <fieldset className="wb-parts">
      <legend>What do you want to save?</legend>
      {rows.map(([p, title, says, can]) => (
        <label key={p}>
          <input type="radio" name="wb-part" value={p} checked={part === p} disabled={busy || !can} onChange={() => setPart(p)} />
          <span><b>{title}</b>{says}</span>
        </label>
      ))}
      {left && (on[left] || old[left]) && <p className="wb-say" role="status">{rest} {old[left] ? "stays in the note as you saved it before." : "is not saved. It is gone when you close."}</p>}
    </fieldset>
  )
}

/** Asked on Save and Save as: what to save, and a new note's name. */
function SaveBox({ wb, store, over, onClose }: { wb: Whiteboard; store: BoardStore; over: { id: string; name: string } | null; onClose: () => void }) {
  const chosen = usePart(wb, store, over)
  const [name, setName] = useState(() => nextNoteName(wb.notes.list))
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState("")
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.select(), []) // after ConfirmBox gave its first button the focus
  const save = async () => {
    if (busy || (!over && !name.trim())) return
    setBusy(true)
    setFailed("")
    try {
      const saved = await savePart(wb, store, chosen.part, over, name.trim())
      wb.tell({ text: `Saved. Students can open "${saved.name}" on the ${wb.word}.` })
      onClose()
    } catch (e: any) {
      setFailed(e.message)
      setBusy(false)
    }
  }
  return (
    <ConfirmBox title="Save for students" text={over ? <>Goes into your note <b>{over.name}</b>.</> : "Your students can open it, also after class."} onEscape={() => { if (!busy) onClose() }}>
      <form className="wb-form" onSubmit={e => { e.preventDefault(); save() }}>
        <Parts wb={wb} store={store} over={over} busy={busy} {...chosen} />
        {!over && <label><span className="wb-label">Note name</span><input ref={field} className="wb-name" value={name} maxLength={80} disabled={busy} onChange={e => setName(e.target.value)} /></label>}
        {failed && <b role="alert" style={{ color: "#b42318" }}>{failed}</b>}
        <div className="wb-rows" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="vb-cf-btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="vb-cf-btn vb-cf-save" disabled={busy || (!over && !name.trim())}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </ConfirmBox>
  )
}

/** `said`: with a line on how this drawing stands. */
function NotesList({ saving: { note, any, busy, status, mine, change, remove }, word, said }: { saving: ReturnType<typeof useSaving>; word: "slide" | "page"; said?: boolean }) {
  return (
    <>
      {said && <p className="wb-say" style={{ marginBottom: mine.length ? 8 : 0 }}>{status || "Nothing drawn yet"}</p>}
      {(mine.length > 0 || note) && <>
        {!said && <h4>My notes ({mine.length})</h4>}
        <button type="button" className="wb-t" style={{ width: "100%", marginBottom: 6 }} disabled={busy || (!any && !note)} title="Start with an empty whiteboard" onClick={() => change(null)}><FilePlus2 size={15} /> New note</button>
        {[...mine].reverse().map(n => (
          <div key={n.id} className="wb-saved">
            <div><span title={n.name}>{n.name}</span><small>{placesText(n, word)}</small></div>
            <Button label="Open — go on with this note" Icon={FolderOpen} disabled={busy || note?.id === n.id} onClick={() => change(n)} />
            <Button label="Delete this note" Icon={Trash2} disabled={busy} onClick={() => remove(n)} />
          </div>
        ))}
      </>}
    </>
  )
}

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
  const chosen = usePart(wb, store, note)
  const held = heldBy(wb, note?.id)
  const over = note?.name === name.trim() ? note : null // another name: a new note, as with Save as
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
  const forClass = () => work(async () => { await savePart(wb, store, chosen.part, over, name.trim()) }, then ? close : () => {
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
          {(chosen.on.slide || held.slide) && (chosen.on.board || held.board) && <Parts wb={wb} store={store} over={over} busy={busy} {...chosen} />}
          {choice(busy ? "Saving…" : "Save", `Your students can open it on the ${wb.word}s, also after class`, forClass, true)}
          {choice("Keep for today", `Only on this computer, until 8 PM ${today ? "today" : "tomorrow"}`, forToday)}
          {choice("Close without saving", store.saved ? "Only what you saved before stays" : "The drawing is removed", close)}
        </> : <>
          {note ? choice(`Delete "${note.name}"`, "Students will not see this note any more", () => work(() => wb.notes.remove(note.id)))
            : choice("Keep it empty", "The drawing you kept for today is removed too", forToday)}
          {choice("Close without saving", note ? "The note stays as it was" : "The drawing you kept for today stays", close)}
        </>}
      </div>
    </ConfirmBox>
  )
}
