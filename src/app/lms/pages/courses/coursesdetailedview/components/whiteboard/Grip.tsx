"use client"

// A line to drag between two parts of a viewer: the part after it (below it, or
// to its right) gets bigger or smaller. The arrow keys do it too, and a double
// click gives the first size back. The size is in percent of both parts together
// and is remembered in this browser.
import React, { useRef, useState } from "react"

/** null = never changed. */
export function useKeptSize(key: string): [number | null, (size: number | null, done: boolean) => void] {
  const [size, setSize] = useState<number | null>(() => {
    try { return Number(localStorage.getItem(key)) || null } catch { return null }
  })
  return [size, (next, done) => {
    setSize(next)
    if (!done) return
    try {
      if (next === null) localStorage.removeItem(key)
      else localStorage.setItem(key, String(Math.round(next)))
    } catch { /* for this time only, then */ }
  }]
}

const CSS = `
  .wb-grip { position: relative; z-index: 5; flex: 0 0 14px; display: flex; align-items: center; justify-content: center; touch-action: none; user-select: none; outline: none; }
  .wb-grip::after { content: ""; width: 46px; height: 4px; border-radius: 4px; background: #a9b1bb; transition: background .12s, width .12s, height .12s; }
  .wb-grip.down { cursor: row-resize; }
  .wb-grip.across { cursor: col-resize; }
  .wb-grip.across::after { width: 4px; height: 46px; }
  .wb-grip:hover::after, .wb-grip.held::after, .wb-grip:focus-visible::after { background: #F97316; }
  .wb-grip.down:hover::after, .wb-grip.down.held::after, .wb-grip.down:focus-visible::after { width: 72px; }
  .wb-grip.across:hover::after, .wb-grip.across.held::after, .wb-grip.across:focus-visible::after { height: 72px; }
`

export function Grip({ way, label, size, min, max, onSize }: {
  /** "down": one part under the other; "across": beside it. */
  way: "down" | "across"
  label: string
  /** Of the part after it, in percent */
  size: number
  min: number
  max: number
  onSize: (size: number | null, done: boolean) => void
}) {
  const line = useRef<HTMLDivElement>(null)
  const drag = useRef<{ from: number; at: number; whole: number; now: number | null } | null>(null)
  const [held, setHeld] = useState(false)
  // As it is on the screen: the part may have limits of its own
  const measure = () => {
    const box = line.current!.parentElement!, css = getComputedStyle(box), on = box.getBoundingClientRect()
    const pad = (a: string, b: string) => parseFloat(a) + parseFloat(b)
    const whole = way === "down" ? on.height - pad(css.paddingTop, css.paddingBottom) * (on.height / box.offsetHeight)
      : on.width - pad(css.paddingLeft, css.paddingRight) * (on.width / box.offsetWidth)
    const next = line.current!.nextElementSibling!.getBoundingClientRect()
    return { whole, at: ((way === "down" ? next.height : next.width) / whole) * 100 }
  }
  const fit = (n: number) => Math.max(min, Math.min(max, n))
  const where = (e: React.PointerEvent) => (way === "down" ? e.clientY : e.clientX)
  const end = () => {
    const now = drag.current?.now
    drag.current = null
    setHeld(false)
    if (now) onSize(now, true)
  }
  return (
    <>
      <style>{CSS}</style>
      <div
        ref={line}
        className={`wb-grip ${way}${held ? " held" : ""}`}
        role="separator"
        tabIndex={0}
        aria-label={label}
        aria-orientation={way === "down" ? "horizontal" : "vertical"}
        aria-valuenow={Math.round(size)}
        aria-valuemin={min}
        aria-valuemax={max}
        title={`${label}: drag, or double-click for the usual size`}
        // After a drag the arrow keys turn the slides again
        onMouseDown={e => e.preventDefault()}
        onPointerDown={e => {
          if (e.button) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { from: where(e), ...measure(), now: null }
          setHeld(true)
        }}
        onPointerMove={e => {
          const d = drag.current
          if (!d || (d.now === null && Math.abs(where(e) - d.from) < 3)) return
          d.now = fit(d.at - ((where(e) - d.from) / d.whole) * 100)
          onSize(d.now, false)
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onDoubleClick={() => onSize(null, true)}
        onKeyDown={e => {
          const more = way === "down" ? "ArrowUp" : "ArrowLeft", less = way === "down" ? "ArrowDown" : "ArrowRight"
          if (e.key !== more && e.key !== less) return
          e.preventDefault()
          e.nativeEvent.stopImmediatePropagation() // the viewer would turn the slide
          onSize(fit(measure().at + (e.key === more ? 4 : -4)), true)
        }}
      />
    </>
  )
}
