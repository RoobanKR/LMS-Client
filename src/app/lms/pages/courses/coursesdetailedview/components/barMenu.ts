"use client"

// A list opened by a button in a viewer's bar (Teacher Notes, Raised hands): under
// the button and over the file, also in full screen, until a click beside it, Esc
// or a resize.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react"

/** What a fixed box goes into, so that it also shows over a file in full screen. */
export const overAll = () => document.fullscreenElement || document.body

/** Where a box of this width goes: under the button, or over it when the button is low on the screen. */
export function spotOf(button: HTMLElement, width: number): CSSProperties {
  const r = button.getBoundingClientRect()
  const zoom = (button as { currentCSSZoom?: number }).currentCSSZoom || 1 // the page is zoomed to 95% (globals.css)
  const right = Math.max(8, Math.min(window.innerWidth - r.right, window.innerWidth - width - 8)) / zoom
  return r.bottom > window.innerHeight * 0.7
    ? { right, bottom: (window.innerHeight - r.top) / zoom + 6 }
    : { right, top: r.bottom / zoom + 6 }
}

export function useBarMenu(width: number) {
  const [spot, setSpot] = useState<CSSProperties | null>(null)
  const at = useRef<HTMLSpanElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setSpot(null), [])
  const toggle = useCallback(() => setSpot(s => (s || !at.current ? null : spotOf(at.current, width))), [width])
  useEffect(() => {
    if (!spot) return
    const onDown = (e: PointerEvent) => { if (!menu.current?.contains(e.target as Node) && !at.current?.contains(e.target as Node)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close() } }
    document.addEventListener("pointerdown", onDown, true)
    window.addEventListener("keydown", onKey, true)
    window.addEventListener("resize", close)
    window.addEventListener("blur", close) // a click in the slideshow's frame
    return () => {
      document.removeEventListener("pointerdown", onDown, true)
      window.removeEventListener("keydown", onKey, true)
      window.removeEventListener("resize", close)
      window.removeEventListener("blur", close)
    }
  }, [spot, close])
  return {
    /** For the span around the button */
    at,
    /** For the list's box */
    menu,
    /** The box's place; null while closed */
    spot,
    toggle,
    close,
  }
}
