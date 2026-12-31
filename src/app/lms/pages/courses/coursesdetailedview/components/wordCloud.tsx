"use client"

// The word cloud of a live poll (livePoll.tsx): the words the phones sent, on the
// trainer's window and on the phones, bigger the more people sent them.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Cloud } from "lucide-react"
import { layCloud, LINE, SIDES, type CloudSpot, type CloudWord } from "./cloudLayout"
import { plural } from "./poll/pollKinds"

// Letters and the box behind them
const INKS = [
  ["#C2410C", "#FFEDD5"], ["#1D4ED8", "#DBEAFE"], ["#15803D", "#DCFCE7"], ["#7E22CE", "#F3E8FF"],
  ["#BE185D", "#FCE7F3"], ["#0F766E", "#CCFBF1"], ["#92400E", "#FEF3C7"], ["#374151", "#E5E7EB"],
]

const WEIGHT = 800
const MORE = 34 // px: the line of "+n more"
let pen: CanvasRenderingContext2D | null = null
const widthOf = (text: string, font: string) => {
  pen ??= document.createElement("canvas").getContext("2d")
  if (!pen) return Array.from(text).length * 0.65
  pen.font = `${WEIGHT} 100px ${font}`
  return pen.measureText(text).width / 100
}

const WC_CSS = `
  .wc { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
  .wc-word { position: absolute; left: 50%; top: 50%; white-space: nowrap; transition: transform .6s cubic-bezier(.4,0,.2,1), font-size .6s cubic-bezier(.4,0,.2,1); }
  .wc-in { display: block; margin: 0; padding: 0 ${SIDES / 2}em; border: 0; border-radius: .3em; font: inherit; font-weight: ${WEIGHT}; line-height: ${LINE}; animation: wc-in .45s cubic-bezier(.34,1.5,.64,1); }
  button.wc-in { cursor: pointer; }
  button.wc-in:hover { filter: brightness(.95); }
  @keyframes wc-in { from { opacity: 0; transform: scale(.3) } to { opacity: 1; transform: scale(1) } }
  .wc-more { position: absolute; right: 0; bottom: 0; padding: 3px 10px; border: 0; border-radius: 999px; background: #F3F4F6; color: #4B5563; font: inherit; font-size: 13px; font-weight: 600; }
  button.wc-more { cursor: pointer; }
  .wc-none { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; color: #6B7280; font-size: 15px; }
  .wc-none b { font-size: 20px; color: #374151; }
  @media (prefers-reduced-motion: reduce) { .wc-word { transition: none } .wc-in { animation: none } }
`

export function WordCloud({ words, kinds = words.length, smallest, onWord, onMore }: {
  /** The ones most people sent first */
  words: CloudWord[]
  /** How many different words there are, when `words` are not all */
  kinds?: number
  /** No letters smaller than this, in px */
  smallest?: number
  /** The trainer's: who sent it, take it off the screen */
  onWord?: (key: string) => void
  onMore?: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ w: 0, h: 0, font: "" })
  const look = () => {
    const el = box.current
    if (el) setRoom({ w: el.clientWidth, h: el.clientHeight, font: getComputedStyle(el).fontFamily })
  }
  useLayoutEffect(() => {
    look()
    const watch = new ResizeObserver(look)
    if (box.current) watch.observe(box.current)
    return () => watch.disconnect()
  }, [])

  // Pushes come with every phone that types: laid out again only when a word changed
  const same = JSON.stringify(words)
  // A phone gets the bold letters only with its first word: measured again once they are there
  useEffect(() => {
    const bold = `${WEIGHT} 16px ${room.font.split(",")[0]}`
    const letters = (JSON.parse(same) as CloudWord[]).map(w => w.text).join("")
    if (room.font && document.fonts && !document.fonts.check(bold, letters)) document.fonts.load(bold, letters).then(look, () => {})
  }, [same, room.font])
  const before = useRef<{ room: typeof room; spots: CloudSpot[]; kinds: number; full: boolean } | null>(null)
  const { spots, up } = useMemo(() => {
    const was = before.current?.room === room ? before.current : null
    const lay = (h: number) => layCloud(JSON.parse(same) as CloudWord[], room.w, h, text => widthOf(text, room.font), smallest, was?.spots)
    // Words that find no room are counted on a line of their own below the others
    let full = !!was?.full && was.kinds <= kinds
    let spots = lay(full ? room.h - MORE : room.h)
    if (!full && spots.length && spots.length < kinds) {
      full = true
      spots = lay(room.h - MORE)
    }
    before.current = { room, spots, kinds, full: spots.length < kinds }
    return { spots, up: full ? MORE / 2 : 0 }
  }, [same, kinds, room, smallest])
  // In an order of their own that stays: an element that moves in the page starts its animation again
  const drawn = [...spots].sort((a, b) => (a.key < b.key ? -1 : 1))
  const left = spots.length ? kinds - spots.length : 0

  return (
    <div ref={box} className="wc" role="list" aria-label="Words">
      <style>{WC_CSS}</style>
      {drawn.map(s => {
        const [color, background] = INKS[(s.i || 0) % INKS.length]
        const people = plural(s.n, "person", "people")
        return (
          <span key={s.key} role="listitem" className="wc-word" style={{ fontSize: s.size, transform: `translate(-50%, -50%) translate(${s.x}px, ${s.y - up}px)` }}>
            {onWord
              ? <button type="button" className="wc-in" dir="auto" style={{ color, background }} title={`${people}. Click to see who, or to take it off the screen`} onClick={() => onWord(s.key)}>{s.text}</button>
              : <span className="wc-in" dir="auto" style={{ color, background }} title={people}>{s.text}</span>}
          </span>
        )
      })}
      {left > 0 && (onMore
        ? <button type="button" className="wc-more" onClick={onMore}>+{left} more</button>
        : <span className="wc-more">+{left} more</span>)}
      {!words.length && (
        <div className="wc-none">
          <Cloud size={54} color="#FDBA74" strokeWidth={1.5} />
          <b>Waiting for answers</b>
          The words show up here as they come in
        </div>
      )}
    </div>
  )
}
