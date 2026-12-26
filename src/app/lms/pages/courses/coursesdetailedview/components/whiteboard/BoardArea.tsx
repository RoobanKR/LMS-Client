"use client"

// The whiteboard's place in the PPT and PDF viewers: under the slide, which stays
// whole and as it is above it.
//   • The trainer writes here (tools and drawing: Whiteboard.tsx). Every slide
//     has whiteboards of its own.
//   • A student finds a mark where the student's own Notes have theirs, on every
//     slide with something of the trainer's: a chip in the bar and a button over
//     the slide. It opens what was written, live in a class or saved as a teacher
//     note, to read only. A trainer who isn't writing sees the saved ones like that.
// All of a drawing is always in view: a smaller board shows it smaller.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { ChevronLeft, ChevronRight, PenLine, Presentation, X } from "lucide-react"
import { AnchorPill } from "../AnchorNoteIndicator"
import { blankKey, extentOf, placeOf, type BoardItem, type BoardStore } from "./boardStore"
import { Grip, useKeptSize } from "./Grip"
import { boardKey, boardOpen, Drawn, Layer, type Whiteboard, type Writing } from "./Whiteboard"

const CSS = `
  .wb-below { min-height: 0; display: flex; flex-direction: column; border-radius: 10px; overflow: hidden; background: #fff; border: 1px solid #d3d8de; font-family: 'Poppins','Segoe UI',system-ui,sans-serif; color: #17181b; }
  .wb-canvas { position: relative; flex: 1 1 0; min-height: 0; overflow: hidden; background: #fff; }
  /* A saved note takes no more room than its drawing needs, up to half */
  .wb-below.fits { flex: 0 1 auto; max-height: 50%; }
  .wb-below.fits > .wb-canvas { flex: 0 1 auto; min-height: 84px; }
  .wb-where { position: absolute; top: 8px; left: 12px; font-size: 12px; font-weight: 500; color: #6b7280; pointer-events: none; user-select: none; }
  .wb-bar { flex-shrink: 0; display: flex; align-items: center; gap: 4px; min-height: 40px; padding: 0 5px 0 12px; border-bottom: 1px solid #e8eaed; background: #fff; }
  .wb-bar > svg { flex-shrink: 0; color: #0f766e; }
  .wb-bar > b, .wb-bar > select { min-width: 0; margin: 0 4px; font: inherit; font-size: 13.5px; font-weight: 600; color: inherit; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .wb-bar > select { height: 30px; max-width: 260px; padding: 0 6px; border: 1px solid #d5d9dc; border-radius: 7px; background: #fff; cursor: pointer; }
  .wb-bar > small { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 12px; font-weight: 500; color: #5f656d; white-space: nowrap; }
  .wb-bar > span { font-size: 12.5px; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .wb-bar > .gap { flex: 1; }
  .wb-bar > button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex-shrink: 0; min-width: 30px; height: 30px; padding: 0 6px; border: none; border-radius: 7px; background: none; color: #27303b; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
  .wb-bar > button:hover:not(:disabled) { background: #eef1f3; }
  .wb-bar > button:disabled { opacity: .35; cursor: not-allowed; }
  .wb-bar > button:focus-visible, .wb-bar > select:focus-visible { outline: 2px solid #0f766e; outline-offset: 1px; }
  .wb-bar .wb-now { display: inline-flex; align-items: center; gap: 6px; margin: 0 6px; color: #15803d; }
  .wb-now > i { width: 7px; height: 7px; border-radius: 99px; background: currentColor; animation: wb-now 1.6s ease-in-out infinite; }
  @keyframes wb-now { 50% { opacity: .3; } }
  /* Only on the slide itself: the bar alone, with the buttons in the slide's corner */
  .wb-bar.alone { max-width: 100%; border: 1px solid #d3d8de; border-radius: 10px; box-shadow: 0 6px 20px rgba(15,23,42,.18); font-family: 'Poppins','Segoe UI',system-ui,sans-serif; color: #17181b; }
  @media (prefers-reduced-motion: reduce) { .wb-now > i { animation: none; } }
`

const NO_ITEMS: BoardItem[] = []
const never = () => () => {}
const useItems = (store: BoardStore | null, page: string) =>
  useSyncExternalStore(store?.subscribe ?? never, () => store?.items(page) ?? NO_ITEMS, () => NO_ITEMS)

/** How large the drawing is on this board: 1 = as wide as the board, less when some of it would not be in view. */
function useFit(box: React.RefObject<HTMLDivElement | null>, page: string, items: BoardItem[], slack: number): number {
  const [[w, h], setSize] = useState([0, 0])
  useLayoutEffect(() => {
    const el = box.current!
    const read = () => setSize(s => (s[0] === el.clientWidth && s[1] === el.clientHeight ? s : [el.clientWidth, el.clientHeight]))
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [box])
  // While the board stays the same the drawing only gets smaller: rubbing a line
  // out must not make the rest jump
  const held = useRef({ board: "", zoom: 1 })
  if (!w || !h) return 1
  const board = `${page} ${w} ${h}`
  if (held.current.board !== board) held.current = { board, zoom: 1 }
  const across = 1000, down = (1000 * h) / w
  const [right, bottom] = extentOf(items)
  const { zoom } = held.current
  if (right * zoom > across + slack || bottom * zoom > down + slack) {
    // In steps, and with a little room: not a bit smaller with every new line
    const room = (n: number) => Math.ceil((n + 8) / 40) * 40
    held.current.zoom = Math.min(1, across / room(right), down / room(bottom))
  }
  return held.current.zoom
}

/** Under the slide in the viewer's middle column, last in it. */
export function BoardArea({ wb }: { wb: Whiteboard | null }) {
  const [size, setSize] = useKeptSize("lms_board_height")
  if (!wb || !boardOpen(wb)) return null
  const { writing, notes, here } = wb
  const fits = size === null && !writing && (!!notes.reading || !!here?.note)
  return (
    <>
      <style>{CSS}</style>
      <Grip way="down" label="Size of the whiteboard" size={size ?? 50} min={20} max={80} onSize={setSize} />
      <section className={`wb-below${fits ? " fits" : ""}`} aria-label={writing ? "Whiteboard" : "What your trainer wrote"} style={fits ? undefined : { flex: `0 0 ${size ?? 50}%` }}>
        {writing ? <WriteOn wb={wb} store={wb.store!} /> : <Read wb={wb} fits={fits} />}
      </section>
    </>
  )
}

function WriteOn({ wb, store }: { wb: Whiteboard; store: BoardStore }) {
  const page = boardKey(wb.view, wb.place)
  const box = useRef<HTMLDivElement>(null)
  // The trainer writes within the board, so that a line at its edge changes nothing
  const zoom = useFit(box, page, useItems(store, page), 50)
  return (
    <div ref={box} className="wb-canvas">
      <span className="wb-where">{page[0] === "w" ? `Board ${wb.view.board}` : `Whiteboard of ${wb.word} ${wb.place}`}</span>
      <Layer wb={wb} store={store} page={page} on zoom={zoom} />
    </div>
  )
}

function Read({ wb, fits }: { wb: Whiteboard; fits: boolean }) {
  const { notes, view, place } = wb
  const { reading } = notes
  const w: Writing = reading ? { id: reading.note.id, name: reading.note.name, note: reading.note, boards: [blankKey(reading.board)], ink: false } : wb.here!
  // In a class the board the trainer is on; another one the student turned to stays until the trainer turns too
  const now = w.note ? w.boards[0] : [boardKey(view, place)].find(k => w.boards.includes(k)) || w.boards[w.boards.length - 1]
  const [turned, setTurned] = useState({ to: "", from: "" })
  const page = turned.from === now && w.boards.includes(turned.to) ? turned.to : now
  const at = w.boards.indexOf(page)

  const live = useItems(w.note ? null : wb.store, page)
  const items = w.note ? w.note.pages[page] || NO_ITEMS : live
  const box = useRef<HTMLDivElement>(null)
  const zoom = useFit(box, page, items, 0)
  const lowest = fits ? Math.max(...w.boards.map(k => extentOf(w.note!.pages[k])[1])) : 0
  const words = items.filter(i => i.t === "text").sort((a, b) => a.p[1] - b.p[1]).map(i => i.s).join(". ")
  return (
    <>
      <ReadBar wb={wb} writing={w} boards={w.boards.length > 1 ? { at, count: w.boards.length, turn: to => setTurned({ to: w.boards[to], from: now }) } : undefined} />
      <div ref={box} className="wb-canvas" role="img" aria-label={words || "Handwriting"} style={fits ? { aspectRatio: `1000 / ${Math.round(lowest + 28)}` } : undefined}
        data-reading={w.id}>
        <Drawn items={items} zoom={zoom} />
      </div>
    </>
  )
}

/** Whose writing it is, which of it, and the way out. */
function ReadBar({ wb, writing, boards, alone }: {
  wb: Whiteboard
  writing: Writing
  boards?: { at: number; count: number; turn: (to: number) => void }
  alone?: boolean
}) {
  const { notes, writings, teacher, word } = wb
  const { note } = writing
  const close = () => (notes.reading ? notes.read(null) : notes.setOpen(false))
  const name = (w: Writing) => (w.note ? w.name : "Now in class")
  return (
    <div className={`wb-bar${alone ? " alone" : ""}`}>
      <Presentation size={16} aria-hidden />
      {!notes.reading && writings.length > 1 ? (
        <select aria-label="What to see" value={writing.id} onChange={e => { notes.pick(e.target.value); e.target.blur() }}>
          {writings.map(w => <option key={w.id} value={w.id}>{name(w)}</option>)}
        </select>
      ) : <b>{note ? note.name : "Your trainer’s whiteboard"}</b>}
      {note?.by && !note.mine && <small>{note.by}</small>}
      {!note && <span className="wb-now"><i />Live</span>}
      <span className="gap" />
      {boards && <>
        <button type="button" aria-label="Previous board" title="Previous board" disabled={boards.at <= 0} onClick={() => boards.turn(boards.at - 1)}><ChevronLeft size={17} /></button>
        <span>{boards.at + 1} / {boards.count}</span>
        <button type="button" aria-label="Next board" title="Next board" disabled={boards.at >= boards.count - 1} onClick={() => boards.turn(boards.at + 1)}><ChevronRight size={17} /></button>
      </>}
      {teacher && note?.mine && <button type="button" title="Go on writing on this note" onClick={() => wb.edit(note)}><PenLine size={15} /> Edit</button>}
      <button type="button" aria-label="Close the whiteboard" title={`Back to the ${word} alone`} onClick={close}><X size={17} /></button>
    </div>
  )
}

/** What the trainer wrote on the slide itself, when there is no whiteboard with it: its name and ✕. */
export function InkBar({ wb }: { wb: Whiteboard | null }) {
  if (!wb || wb.writing || !wb.notes.open || boardOpen(wb) || !wb.here) return null
  return <><style>{CSS}</style><ReadBar wb={wb} writing={wb.here} alone /></>
}

/** In the viewer's bar, beside "1 note": the trainer wrote something for this slide. */
export function WhiteboardChip({ wb }: { wb: Whiteboard | null }) {
  if (!wb?.here || wb.writing) return null
  const { open, setOpen, read } = wb.notes
  const live = !wb.here.note
  return (
    <button type="button" className="vb-chip vb-chip-note" aria-pressed={open} style={open ? { background: "#2E6B31", borderColor: "#2E6B31", color: "#fff" } : undefined}
      title={open ? "Close the whiteboard" : live ? "Your trainer is writing on the whiteboard — open it" : `What the trainer wrote for this ${wb.word} — open it`}
      onClick={() => { read(null); setOpen(!open) }}>
      <i style={open ? { background: "#fff" } : undefined} />Whiteboard
    </button>
  )
}

/** The trainer writes on another slide than the student's: a button that goes there. */
export function WhiteboardElsewhere({ wb, onGo }: { wb: Whiteboard | null; onGo: (place: number) => void }) {
  const [up, setUp] = useState<number | null>(null)
  const store = wb?.store ?? null, view = wb?.view, place = wb?.place ?? null
  const at = !view?.shown || view.board || view.place === null || wb!.teacher ? null : placeOf(view.place)
  const written = useSyncExternalStore(store?.subscribe ?? never, () => at !== null && !!store?.keysOn(at).length, () => false)
  const there = written && place !== null && at !== place ? at : null
  useEffect(() => {
    setUp(null)
    if (there === null) return
    // In Strict mode the student is on the way there already
    const come = setTimeout(() => setUp(there), 600)
    return () => clearTimeout(come)
  }, [there])
  if (there === null || up !== there) return null
  return (
    <AnchorPill flow icon={<Presentation size={16} style={{ flexShrink: 0 }} />} live label={`Whiteboard on ${wb!.word} ${there}`}
      title="Your trainer is writing there — go to it" onClose={() => setUp(null)}
      onOpen={() => { wb!.notes.read(null); wb!.notes.setOpen(true); onGo(there) }} />
  )
}

/** Over the slide, in the place and look of "1 note on this slide" (AnchorNoteIndicator). */
export function WhiteboardPill({ wb }: { wb: Whiteboard | null }) {
  const [up, setUp] = useState(false)
  const waiting = !!wb?.here && !wb.writing && !wb.notes.open && !wb.notes.reading
  const live = waiting && !wb!.here!.note
  const place = wb?.place ?? null
  useEffect(() => {
    setUp(false)
    if (!waiting) return
    const come = setTimeout(() => setUp(true), 600)
    // Then the chip in the bar is enough, as with Notes. While the trainer writes it stays, and where there is no chip
    const go = live || place === null ? undefined : setTimeout(() => setUp(false), 8600)
    return () => { clearTimeout(come); clearTimeout(go) }
  }, [waiting, live, place])
  if (!up || !waiting) return null
  const whose = wb!.here!.note?.mine ? "Your" : "Teacher’s"
  return (
    <AnchorPill flow icon={<Presentation size={16} style={{ flexShrink: 0 }} />} live={live}
      label={live || place === null ? `${whose} whiteboard` : `${whose} whiteboard on this ${wb!.word}`}
      title="See what was written on the whiteboard" onOpen={() => wb!.notes.setOpen(true)} onClose={() => setUp(false)} />
  )
}
