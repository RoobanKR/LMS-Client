"use client"

// Over a text on the whiteboard or slide while it is typed, or picked with Select: how
// big its letters are, bold, italic, underlined, and its colour, as over a text in Word.
// It counts for the whole text. A new text starts as the one before it was.
import React, { useLayoutEffect, useRef, useState } from "react"
import { Bold, Italic, Minus, Plus, Underline, type LucideIcon } from "lucide-react"
import type { Box } from "./shapes"

export const COLORS: [string, string][] = [
  ["#111827", "Black"], ["#dc2626", "Red"], ["#2563eb", "Blue"], ["#16a34a", "Green"], ["#facc15", "Yellow"],
  ["#ea580c", "Orange"], ["#9333ea", "Purple"], ["#ffffff", "White"],
]

export interface TextLook {
  /** #rrggbb */
  c: string
  /** The letters' size */
  w: number
  /** b, i, u: bold, italic, underlined */
  f: string
}

const STYLES: { sign: string; name: string; Icon: LucideIcon }[] = [
  { sign: "b", name: "Bold", Icon: Bold }, { sign: "i", name: "Italic", Icon: Italic }, { sign: "u", name: "Underline", Icon: Underline },
]
/** With this one switched on or off, always in the order b, i, u. */
export const turned = (f: string, sign: string) => STYLES.map(s => s.sign).filter(s => (s === sign ? !f.includes(s) : f.includes(s))).join("")

const STEPS = [12, 14, 18, 22, 26, 32, 38, 46, 56, 68, 84, 100, 120]

const CSS = `
  .wb-tb { position: absolute; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 1px; width: max-content; max-width: calc(100% - 8px); padding: 4px 6px; border-radius: 10px; border: 1px solid #d5d9dc; background: #fff;
    box-shadow: 0 8px 24px rgba(15,23,42,.2); color: #27303b; font-family: 'Poppins','Segoe UI',system-ui,sans-serif; pointer-events: auto; cursor: default; }
  .wb-tb button { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 28px; height: 28px; padding: 0; border: none; border-radius: 7px; background: none; color: inherit; cursor: pointer; }
  .wb-tb button:hover:not(:disabled) { background: #eef2f1; }
  .wb-tb button:disabled { opacity: .35; cursor: not-allowed; }
  .wb-tb button[aria-pressed=true] { background: #0f766e; color: #fff; }
  .wb-tb output { min-width: 26px; text-align: center; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .wb-tb hr { width: 1px; height: 20px; margin: 0 4px; border: none; background: #e2e5e8; }
  .wb-tb button.ink, .wb-tb button.ink:hover, .wb-tb button.ink[aria-pressed=true] { width: 24px; background: none; }
  .wb-tb .ink > i { width: 17px; height: 17px; border-radius: 99px; border: 1px solid rgba(15,23,42,.22); }
  .wb-tb .ink:hover > i { transform: scale(1.12); }
  .wb-tb .ink[aria-pressed=true] > i { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #0f766e; }
  .wb-tb button:focus-visible { outline: 2px solid #0f766e; outline-offset: 1px; }
  @media (pointer: coarse) { .wb-tb button { width: 38px; height: 38px; } .wb-tb button.ink { width: 32px; } }
`

/** `around`: the text's box, in thousandths of the paper. `unit`: what size 1 is there (letters on a whiteboard are bigger than their number says). */
export function TextBar({ look, around, unit, paper, onChange }: {
  look: TextLook
  around: Box
  unit: number
  paper: React.RefObject<HTMLDivElement | null>
  onChange: (change: Partial<TextLook>) => void
}) {
  const bar = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<[number, number]>([0, 0])
  // Over the text, or under it where there is no room; never beyond the edge
  useLayoutEffect(() => {
    const el = bar.current!, board = el.offsetParent as HTMLElement | null
    if (!board || !paper.current) return
    const one = paper.current.offsetWidth / 1000, [l, t, , b] = around.map(n => n * one)
    const over = t - el.offsetHeight - 12
    const x = Math.round(Math.max(4, Math.min(board.clientWidth - el.offsetWidth - 4, l - 6)))
    const y = Math.round(Math.max(4, Math.min(board.clientHeight - el.offsetHeight - 4, over >= 4 ? over : b + 12)))
    if (x !== at[0] || y !== at[1]) setAt([x, y])
  })
  const size = Math.round(look.w / unit)
  const smaller = [...STEPS].reverse().find(n => n < size), bigger = STEPS.find(n => n > size)
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  return (
    <div ref={bar} className="wb-tb" role="toolbar" aria-label="Text style" style={{ left: at[0], top: at[1] }}
      // The cursor stays in the text
      onMouseDown={e => { e.preventDefault(); stop(e) }} onPointerDown={stop} onPointerMove={stop} onClick={stop} onDoubleClick={stop}>
      <style>{CSS}</style>
      <button type="button" title="Smaller letters" aria-label="Smaller letters" disabled={!smaller} onClick={() => onChange({ w: smaller! * unit })}><Minus size={15} /></button>
      <output aria-label="Letter size" title="Letter size">{size}</output>
      <button type="button" title="Bigger letters" aria-label="Bigger letters" disabled={!bigger} onClick={() => onChange({ w: bigger! * unit })}><Plus size={15} /></button>
      <hr />
      {STYLES.map(({ sign, name, Icon }) => (
        <button key={sign} type="button" title={`${name} — Ctrl+${sign.toUpperCase()}`} aria-label={name} aria-pressed={look.f.includes(sign)} onClick={() => onChange({ f: turned(look.f, sign) })}><Icon size={16} /></button>
      ))}
      <hr />
      {COLORS.map(([c, name]) => (
        <button key={c} type="button" className="ink" title={name} aria-label={name} aria-pressed={look.c === c} onClick={() => onChange({ c })}><i style={{ background: c }} /></button>
      ))}
    </div>
  )
}
