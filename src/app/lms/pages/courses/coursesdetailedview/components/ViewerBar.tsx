"use client"

// The bar over a full-page document viewer (PPT, PDF, Word, and the trainer's image and text), laid out like
// Kalvi's (Kalvi11.11.26 client/src/components/lms/ResourceStage.tsx):
//
//   Course › Module › Topic › I Do › Learning Resources › PPT                              ✕
//   File name               ‹ Prev [ 3 ] of 24 Next ›  − 100% +  ⛶            Notes  Download
//
// Where the file is runs across the top, with ✕ (close) at the end of that row.
// Below it, the file's name is on the left, the pager sits in the very middle
// (zoom, Full view and the slide's note chip beside it, so "‹ n of N ›"
// stays centred), and what to do with the file is on the right. Full view used
// to sit right beside ✕, so a click meant for Full view could close the file on
// slide 10; now the two are apart, and for a student ✕ asks "Close this file?"
// first (`confirmClose`). On a narrower viewer (under 820 px) the pager moves
// under the name; under 480 px everything stacks. The pager's box takes a
// number: Enter or leaving it goes to that slide or page. In full view of a PPT or
// PDF the bar floats over the file (`float`), so the file fills the screen, and
// stays away (`away`) until the mouse goes to the top of the screen (useFullViewBar).
import React, { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, Maximize, Minimize, Minus, Plus, X } from "lucide-react"
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink"

const CSS = `
  .vb-wrap { container-type: inline-size; flex-shrink: 0; position: relative; z-index: 5; }
  .vb-wrap.vb-float { position: absolute; top: 0; left: 0; right: 0; z-index: 20; transition: opacity .3s ease; }
  .vb-wrap.vb-float.vb-away { opacity: 0; pointer-events: none; }
  .vb-wake { position: absolute; top: 0; left: 0; right: 0; z-index: -1; pointer-events: auto; }
  .vb-bar {
    display: grid; grid-template-columns: minmax(0,1fr) auto minmax(0,1fr);
    align-items: center; column-gap: 12px; row-gap: 8px;
    min-height: 56px; padding: 6px 16px; background: #fff; border-bottom: 1px solid #eae9e5;
  }
  .vb-top { grid-column: 1 / -1; display: flex; align-items: center; gap: 12px; min-width: 0; padding-top: 4px; }
  .vb-top > .vb-close { margin-left: auto; }
  .vb-trail {
    flex: 1; display: flex; align-items: center; gap: 6px; min-width: 0;
    overflow: hidden; white-space: nowrap; font-size: 13px; color: #6b6f76;
  }
  .vb-trail > span { overflow: hidden; text-overflow: ellipsis; min-width: 3ch; max-width: 32%; flex-shrink: 1; }
  /* The long names give way first: "Dashboard" stays whole */
  .vb-trail > span.vb-long { flex-shrink: 99999; }
  .vb-trail > span.vb-here { min-width: 0; max-width: none; font-weight: 500; color: #45484f; }
  .vb-trail > svg { flex-shrink: 0; color: #8a8e95; }
  .vb-title { min-width: 0; display: flex; align-items: center; gap: 12px; }
  .vb-name { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; color: #17181b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .vb-sub { margin: 0; font-size: 12px; color: #6b6f76; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .vb-mid { grid-column: 2; display: flex; align-items: center; justify-content: center; gap: 8px; min-width: 0; }
  .vb-actions { grid-column: 3; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }

  .vb-pager { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; }
  .vb-pager-main { display: flex; align-items: center; gap: 8px; }
  .vb-count { display: flex; align-items: center; gap: 6px; white-space: nowrap; font-size: 13px; color: #6b6f76; font-variant-numeric: tabular-nums; }
  .vb-side { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .vb-zoom { display: flex; align-items: center; gap: 2px; border-left: 1px solid #eae9e5; padding-left: 6px; }
  .vb-mid > .vb-zoom { border-left: 0; padding-left: 0; }
  .vb-zoom-val { width: 40px; text-align: center; font-size: 12px; font-weight: 500; color: #45484f; font-variant-numeric: tabular-nums; }

  .vb-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap;
    height: 32px; padding: 0 12px; border-radius: 7px; border: 1px solid #e2e0db; background: #fff; color: #17181b;
    font: inherit; font-size: 13px; font-weight: 500; line-height: 1; cursor: pointer; user-select: none;
    transition: background .1s, border-color .1s, color .1s;
  }
  .vb-btn:hover:not(:disabled):not([aria-disabled=true]) { background: #f7f6f4; border-color: #d3d1cb; }
  .vb-btn:disabled, .vb-btn[aria-disabled=true] { cursor: not-allowed; opacity: .45; }
  .vb-btn:focus-visible, .vb-close:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(29,93,82,.25); }
  .vb-btn.vb-on { background: #17181b; border-color: #17181b; color: #fff; }
  .vb-btn.vb-on:hover:not(:disabled) { background: #2a2b30; border-color: #2a2b30; }
  .vb-btn.vb-square { width: 32px; padding: 0; }
  .vb-btn.vb-icon { width: 28px; height: 28px; padding: 0; border-color: transparent; background: transparent; }
  .vb-btn.vb-icon:hover:not(:disabled) { background: #efeeea; border-color: transparent; }
  .vb-close {
    display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex-shrink: 0;
    border-radius: 7px; border: none; background: #fdf0ee; color: #b42318; cursor: pointer; transition: background .1s, color .1s;
  }
  .vb-close:hover { background: #b42318; color: #fff; }
  .vb-input {
    height: 28px; width: 40px; border-radius: 6px; border: 1px solid #e2e0db; background: #fff; color: #17181b;
    text-align: center; font: inherit; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; outline: none;
  }
  .vb-input:focus { border-color: #1d5d52; box-shadow: 0 0 0 3px rgba(29,93,82,.15); }
  .vb-input:disabled { opacity: .45; cursor: not-allowed; }
  .vb-chip {
    display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: 999px; white-space: nowrap;
    font: inherit; font-size: 11px; font-weight: 600; line-height: 1;
  }
  .vb-chip > i { width: 6px; height: 6px; border-radius: 999px; }
  .vb-chip-note { border: 1px solid #D5E6CC; background: #F4F8F1; color: #2E6B31; cursor: pointer; }
  .vb-chip-note:hover { background: #E8F1E2; }
  .vb-chip-note > i { background: #3E8E5A; }
  /* "Teacher Mode" (TeacherSlideTools.tsx) */
  .tst-teacher {
    display: inline-flex; align-items: center; height: 24px; padding: 0 10px; border-radius: 999px;
    background: #FFF7ED; border: 1px solid #FED7AA; color: #C2410C; font-size: 11px; font-weight: 700;
    white-space: nowrap; cursor: help; user-select: none;
  }
  .vb-num {
    display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px;
    background: #e6f3f0; color: #0f5f58; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums;
  }
  .vb-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  /* The pager stays in the middle. Where the buttons don't fit beside it, they keep only
     their icon: first the extra ones (AI Assistant, Dictionary…), then all, then "Teacher Mode" goes, and at last zoom (useFit) */
  .vb-bar[data-tight~="roomy"] .vb-label-roomy, .vb-bar[data-tight~="wide"] .vb-label-wide, .vb-bar[data-tight~="all"] .vb-label, .vb-bar[data-tight~="badge"] .tst-teacher, .vb-bar[data-tight~="zoom"] .vb-zoom { display: none; }
  .vb-bar[data-tight~="roomy"] .vb-btn:has(> .vb-label-roomy), .vb-bar[data-tight~="wide"] .vb-btn:has(> .vb-label-wide), .vb-bar[data-tight~="all"] .vb-btn:has(> .vb-label) { padding: 0 9px; }
  @container (max-width: 820px) {
    .vb-bar { grid-template-columns: minmax(0,1fr) auto; }
    .vb-title { grid-column: 1 / span 2; }
    .vb-mid { grid-column: 1; justify-self: start; }
    .vb-actions { grid-column: 2; }
    .vb-zoom { display: none; }
  }
  @container (max-width: 620px) { .vb-trail > .vb-far { display: none; } }
  @container (max-width: 600px) {
    .vb-bar { padding: 6px 8px; }
    .vb-label { display: none; }
    .vb-btn:has(> .vb-label) { padding: 0 9px; }
  }
  @container (max-width: 480px) {
    .vb-bar { grid-template-columns: minmax(0,1fr); }
    .vb-title, .vb-mid, .vb-actions { grid-column: 1; }
    .vb-mid { justify-self: center; }
    /* The small labels ("Up to slide 10", "Whiteboard") have no room beside the pager: under it */
    .vb-pager, .vb-side { display: flex; flex-wrap: wrap; justify-content: center; }
  }
`

export interface ViewerZoom { value: number; min: number; max: number; onIn: () => void; onOut: () => void }

export interface ViewerPager {
  /** What one step is called: "Slide" for decks, "Page" for documents. */
  word: "Slide" | "Page"
  page: number
  /** 0 while not known yet (shown as "…"). */
  total: number
  /** A number typed into the box. */
  onPage: (n: number) => void
  onPrev: () => void
  onNext: () => void
  atStart: boolean
  atEnd: boolean
  /** Why Next stops here, when it isn't the file's end: its tooltip while it is off. */
  nextTitle?: string
  /** The same for Prev. */
  prevTitle?: string
  /** The number can't be typed over (strict mode: the class's slide). */
  fixed?: boolean
  /** Prev / Next with a title of its own, or the fixed number, pressed while off: say why. */
  onLocked?: () => void
  /** Everything off, e.g. while a quiz is open or the file is still loading. */
  disabled?: boolean
  zoom?: ViewerZoom
  /** Chips beside the pager: the slide's notes (no quiz badge — the quiz pops up on its own). */
  chips?: React.ReactNode
}

// How long the bar stays: after the mouse left it, and after a tap or Tab (no mouse on it)
const LEAVE_MS = 400
const TAP_MS = 3000

/**
 * The bar in full view (`on`): hidden, and only the mouse at the top edge of the
 * screen brings it down, ✕ with it. Next, clicks, keys and drawing don't. It
 * stays while the mouse is on it or a slide number is being typed. A tap at the
 * top (touch) or the Tab key shows it for a moment. Spread `props` on ViewerBar.
 */
export function useFullViewBar(on: boolean) {
  const [away, setAway] = useState(true)
  const over = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hideIn = useCallback((ms: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (over.current) return
      if (document.activeElement?.matches(".vb-input")) hideIn(LEAVE_MS)
      else setAway(true)
    }, ms)
  }, [])
  const onWake = useCallback(() => { setAway(false); hideIn(TAP_MS) }, [hideIn])
  const onHover = useCallback((isOver: boolean, touch: boolean) => {
    over.current = isOver && !touch
    if (isOver) setAway(false)
    hideIn(touch ? TAP_MS : LEAVE_MS)
  }, [hideIn])
  useEffect(() => {
    if (!on) return
    // Full view was just pressed: the bar goes once the mouse leaves that button
    setAway(!over.current)
    const onKey = (e: KeyboardEvent) => { if (e.key === "Tab") onWake() }
    window.addEventListener("keydown", onKey)
    return () => { window.removeEventListener("keydown", onKey); clearTimeout(timer.current); setAway(true) }
  }, [on, onWake])
  return { shown: on && !away, props: { float: on, away, onHover } }
}

/** Takes the names off the bar's buttons, step by step, until they are in one row beside the pager (CSS: data-tight). */
function useFit() {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const bar = ref.current!, mid = bar.querySelector<HTMLElement>(".vb-mid")!, actions = bar.querySelector<HTMLElement>(".vb-actions")!
    const fits = () => {
      const shown = ([...actions.children] as HTMLElement[]).filter(e => e.offsetWidth)
      const [first, last] = [shown[0], shown[shown.length - 1]]
      return (!first || last.offsetTop < first.offsetTop + first.offsetHeight) && mid.scrollWidth <= mid.clientWidth + 1
    }
    const fit = () => {
      for (const tight of ["", "roomy", "roomy wide", "roomy wide all", "roomy wide all badge", "roomy wide all badge zoom"]) {
        bar.dataset.tight = tight
        if (fits()) return
      }
    }
    fit()
    // Another width, or other buttons, names and numbers in it
    let frame = 0
    const size = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit) })
    const content = new MutationObserver(fit)
    size.observe(bar)
    content.observe(bar, { childList: true, characterData: true, subtree: true })
    return () => { cancelAnimationFrame(frame); size.disconnect(); content.disconnect() }
  }, [])
  return ref
}

/** Full view (the file fills the screen): `on` while it does. */
export interface FullView { on: boolean; onToggle: () => void }

export default function ViewerBar({
  trail = [],
  title,
  subtitle,
  pager,
  zoom,
  actions,
  float,
  away,
  onHover,
  edge = 32,
  onClose,
  confirmClose,
  closeAsk,
  fullView,
}: {
  /** Where the file is: Course › Module › Topic › I Do › Learning Resources › PPT. */
  trail?: Array<string | null | undefined | false>
  title: string
  subtitle?: string
  pager?: ViewerPager | null
  /** A file without pages: its zoom, in the pager's place. */
  zoom?: ViewerZoom
  actions?: React.ReactNode
  /** Full view of a PPT / PDF: the bar lies over the top of the file, which fills the screen. */
  float?: boolean
  /** With `float`: the bar is hidden, until the mouse goes to the top of the screen. */
  away?: boolean
  /** The mouse came onto the bar, or the screen's top edge while it is away (true), or left it (false). */
  onHover?: (over: boolean, touch: boolean) => void
  /** With `float`: how high the edge that brings the bar back is, in px. Low while something at the top is in use (a panel's ✕, the whiteboard). */
  edge?: number
  /** ✕ at the end of the crumbs' row. */
  onClose?: () => void
  /** Ask "Close this file?" (No / Yes) before closing — students, so a stray click doesn't lose their place. */
  confirmClose?: boolean
  /** Ask before closing, with this title and text in place of the usual ones. */
  closeAsk?: { title: string; text: React.ReactNode } | null
  /** The Full view button, beside zoom (away from ✕). */
  fullView?: FullView
}) {
  const [asking, setAsking] = useState(false)
  const bar = useFit()
  // While the bar is away, the first tap at the top of the screen only brings it back (vb-wake).
  // ✕ sits in that row, so a click just after the bar came back is not taken as a close.
  const backAt = useRef(0)
  const wasAway = useRef(false)
  useEffect(() => {
    const isAway = !!(float && away)
    if (wasAway.current && !isAway) backAt.current = Date.now()
    wasAway.current = isAway
  }, [float, away])
  const requestClose = () => {
    if (!onClose || Date.now() - backAt.current < 500) return
    if (confirmClose || closeAsk) setAsking(true)
    else onClose()
  }
  const hasTrail = trail.some(x => typeof x === "string" && !!x.trim())
  const where = pager && pager.total ? `${pager.word.toLowerCase()} ${pager.page} of ${pager.total}` : undefined
  return (
    <>
      <div className={`vb-wrap${float ? " vb-float" : ""}${float && away ? " vb-away" : ""}`}
        onPointerEnter={onHover && (e => onHover(true, e.pointerType !== "mouse"))} onPointerLeave={onHover && (e => onHover(false, e.pointerType !== "mouse"))}>
        <style>{CSS}</style>
        {/* The top edge of the screen: it takes the mouse while the bar is away, also over a
            slideshow's frame, which keeps the mouse's moves to itself. A tap there lands on
            this strip, not on ✕ (and requestClose ignores a click in the moment after). */}
        {float && <div className="vb-wake" aria-hidden="true" style={{ height: edge }} />}
        <header ref={bar} className="vb-bar">
          {(hasTrail || onClose) && (
            <div className="vb-top">
              <Trail items={trail} keep={3} />
              {onClose && <BarClose onClick={requestClose} />}
            </div>
          )}
          <div className="vb-title">
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2 className="vb-name" title={title}>{title}</h2>
              {subtitle && <p className="vb-sub">{subtitle}</p>}
            </div>
          </div>
          <div className="vb-mid">
            {pager ? <Pager {...pager} full={fullView} /> : <>{zoom && <Zoom {...zoom} />}{fullView && <FullViewButton {...fullView} />}</>}
          </div>
          <div className="vb-actions">{actions}</div>
        </header>
      </div>
      {/* Outside vb-wrap: its container-type would hold a fixed box inside the bar */}
      {asking && onClose && (
        <CloseConfirm name={title} where={where} ask={closeAsk}
          onNo={() => setAsking(false)} onYes={() => { setAsking(false); onClose() }} />
      )}
    </>
  )
}

function Zoom({ value, min, max, onIn, onOut }: ViewerZoom) {
  return (
    <span className="vb-zoom">
      <button type="button" className="vb-btn vb-icon" aria-label="Zoom out" title="Zoom out" disabled={value <= min} onClick={onOut}><Minus size={14} /></button>
      <span className="vb-zoom-val">{Math.round(value * 100)}%</span>
      <button type="button" className="vb-btn vb-icon" aria-label="Zoom in" title="Zoom in" disabled={value >= max} onClick={onIn}><Plus size={14} /></button>
    </span>
  )
}

function FullViewButton({ on, onToggle }: FullView) {
  return (
    <button type="button" className="vb-btn vb-square" aria-label={on ? "Exit full view" : "Full view"}
      title={on ? "Exit full view (Esc)" : "Full view (F)"} onClick={onToggle}>
      {on ? <Minimize size={14} /> : <Maximize size={14} />}
    </button>
  )
}

/** `keep`: on a narrow viewer only the last few places show. */
function Trail({ items, keep }: { items: Array<string | null | undefined | false>; keep: number }) {
  const list = items.filter((x): x is string => typeof x === "string" && !!x.trim())
  if (!list.length) return null
  const whole = list.join(" › ")
  const far = (i: number) => i < list.length - keep
  const look = (t: string, i: number) => [i === list.length - 1 && "vb-here", far(i) && "vb-far", t.length > 24 && "vb-long"].filter(Boolean).join(" ")
  return (
    <nav className="vb-trail" aria-label={`Where this is: ${whole}`} title={whole}>
      {list.map((t, i) => (
        <Fragment key={i}>
          {i > 0 && <ChevronRight size={12} strokeWidth={2} className={far(i - 1) ? "vb-far" : undefined} />}
          <span className={look(t, i) || undefined}>{t}</span>
        </Fragment>
      ))}
    </nav>
  )
}

function Pager({ word, page, total, onPage, onPrev, onNext, atStart, atEnd, nextTitle, prevTitle, fixed, onLocked, disabled, zoom, chips, full }: ViewerPager & { full?: FullView }) {
  // What's being typed into the box, until Enter or leaving it.
  const [typed, setTyped] = useState<string | null>(null)
  const lower = word.toLowerCase()
  const jump = () => {
    const n = Number(typed)
    if (typed && Number.isInteger(n) && n !== page) onPage(Math.max(1, total ? Math.min(total, n) : n))
    setTyped(null)
  }
  const prevLocked = !disabled && atStart && !!prevTitle && !!onLocked
  const nextLocked = !disabled && atEnd && !!nextTitle && !!onLocked
  return (
    <div className="vb-pager">
      <span aria-hidden="true" />
      <span className="vb-pager-main">
        <button type="button" className="vb-btn" aria-label={`Previous ${lower}`} title={(atStart && prevTitle) || `Previous ${lower}`} disabled={disabled || (atStart && !prevLocked)} aria-disabled={prevLocked || undefined} onClick={prevLocked ? onLocked : onPrev}>
          <ChevronLeft size={14} /> Prev
        </button>
        <span className="vb-count">
          <input
            className="vb-input"
            aria-label={`${word} number`}
            inputMode="numeric"
            disabled={disabled || !total}
            readOnly={fixed}
            onClick={fixed ? onLocked : undefined}
            value={typed ?? (total ? String(page) : "")}
            onChange={e => setTyped(e.target.value.replace(/\D/g, ""))}
            onBlur={jump}
            onKeyDown={e => {
              if (e.key === "Enter") e.currentTarget.blur()
              if (e.key === "Escape") { setTyped(null); e.currentTarget.blur() }
            }}
          />
          <span>of {total || "…"}</span>
          <span className="vb-sr" aria-live="polite">{total ? `${word} ${page} of ${total}` : ""}</span>
        </span>
        <button type="button" className="vb-btn" aria-label={`Next ${lower}`} title={(atEnd && nextTitle) || `Next ${lower}`} disabled={disabled || (atEnd && !nextLocked)} aria-disabled={nextLocked || undefined} onClick={nextLocked ? onLocked : onNext}>
          Next <ChevronRight size={12} />
        </button>
      </span>
      <span className="vb-side">
        {zoom && <Zoom {...zoom} />}
        {full && <FullViewButton {...full} />}
        {chips}
      </span>
    </div>
  )
}

/**
 * A toolbar button: an icon and a label (the label hides on a narrow viewer). `on`: pressed, e.g. Notes open.
 * `iconOnly`: never a label (Download, Full view — the tooltip names them). `extra`: a button beyond Kalvi's
 * own (AI Assistant, Dictionary…) — its label goes first when there is no room for all in one row.
 */
export function BarButton({ icon, label, count, onClick, on, title, disabled, iconOnly, extra }: {
  icon: React.ReactNode
  label: string
  /** How many there are, beside the label */
  count?: number
  onClick: () => void
  on?: boolean
  title?: string
  disabled?: boolean
  iconOnly?: boolean
  /** Among the first to keep only its icon when there is less room; "roomy": the very first */
  extra?: boolean | "roomy"
}) {
  return (
    <button type="button" className={`vb-btn${on ? " vb-on" : ""}${iconOnly ? " vb-square" : ""}`} aria-label={count === undefined ? label : `${label} (${count})`}
      aria-pressed={on === undefined ? undefined : on} title={title || label} disabled={disabled} onClick={onClick}>
      {icon}{!iconOnly && <span className={extra ? `vb-label vb-label-${extra === "roomy" ? "roomy" : "wide"}` : "vb-label"}>{label}</span>}
      {count !== undefined && <span className="vb-num">{count}</span>}
    </button>
  )
}

export function BarClose({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="vb-close" aria-label="Close" title="Close" onClick={onClick}>
      <X size={15} />
    </button>
  )
}

const CONFIRM_CSS = `
  .vb-cf-back {
    position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center;
    padding: 16px; background: rgba(15,17,20,.45);
  }
  .vb-cf {
    width: 100%; max-width: 360px; max-height: 100%; overflow-y: auto; border-radius: 14px; background: #fff; padding: 20px;
    box-shadow: 0 20px 50px rgba(0,0,0,.25); font-family: 'Poppins','Google Sans','Segoe UI',system-ui,sans-serif;
  }
  .vb-cf-title { margin: 0; font-size: 15px; font-weight: 600; color: #17181b; }
  .vb-cf-text { margin: 6px 0 0; font-size: 13px; line-height: 1.45; color: #6b6f76; overflow-wrap: anywhere; }
  .vb-cf-text b { color: #17181b; font-weight: 600; }
  .vb-cf-row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
  .vb-cf-btn {
    height: 34px; min-width: 76px; padding: 0 14px; border-radius: 8px; border: 1px solid #e2e0db; background: #fff;
    color: #17181b; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; transition: background .1s, border-color .1s;
  }
  .vb-cf-btn:hover { background: #f7f6f4; border-color: #d3d1cb; }
  .vb-cf-btn:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(29,93,82,.25); }
  .vb-cf-btn.vb-cf-save { background: #0f766e; border-color: #0f766e; color: #fff; }
  .vb-cf-btn.vb-cf-save:hover { background: #115e59; border-color: #115e59; }
  .vb-cf-btn.vb-cf-yes { background: #b42318; border-color: #b42318; color: #fff; }
  .vb-cf-btn.vb-cf-yes:hover { background: #912018; border-color: #912018; }
`

/**
 * "Close this file?" — No / Yes, before a student's file viewer closes (✕ or Esc). Keys stay
 * with the dialog while it's open: behind it the viewer would turn the slide (arrows, space), go
 * full view (F) or close (Esc). Esc or a click beside the box is No. Render it as a child of the
 * viewer's own full-screen box, so it also shows in full view.
 */
export function CloseConfirm({ name, where, ask, onNo, onYes }: {
  /** The file's name. */
  name?: string
  /** Where the student is, e.g. "slide 10 of 24". */
  where?: string
  /** Its own title and text. */
  ask?: { title: string; text: React.ReactNode } | null
  onNo: () => void
  onYes: () => void
}) {
  return (
    <ConfirmBox title={ask ? ask.title : "Close this file?"} onEscape={onNo}
      text={ask ? ask.text : <>{name ? <><b>{name}</b> will close</> : "The file will close"}{where ? ` — you are on ${where}.` : "."}</>}>
      <button type="button" className="vb-cf-btn" onClick={onNo}>No</button>
      <button type="button" className="vb-cf-btn vb-cf-yes" onClick={onYes}>Yes</button>
    </ConfirmBox>
  )
}

/** The box itself: a question over the viewer. Its first button (in `children`) has the focus; Esc is `onEscape`. */
export function ConfirmBox({ title, text, onEscape, children }: {
  title: string
  text: React.ReactNode
  onEscape: () => void
  children: React.ReactNode
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const escape = useRef(onEscape)
  escape.current = onEscape
  useEffect(() => {
    const first = () => boxRef.current?.querySelector("button")?.focus()
    first()
    // Caught on the way down, at the window: no key reaches the viewer while the dialog is open.
    // The viewers listen on the document, where React's own listener sits too, so stopping a key
    // in a React handler would come too late. What a key does by default still happens: Tab moves
    // between the buttons, Enter or Space presses the one in focus.
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation()
      if (e.key === "Escape") { e.preventDefault(); escape.current(); return }
      // Focus left the box (a click beside it): bring it back to the first button
      if (!boxRef.current?.contains(e.target as Node)) { e.preventDefault(); first() }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [])
  return (
    <div className="vb-cf-back" onClick={blinkOutside}>
      <style>{CONFIRM_CSS}</style>
      <div ref={boxRef} className="vb-cf" role="alertdialog" aria-modal="true"
        aria-labelledby="vb-cf-title" aria-describedby="vb-cf-text">
        <h3 id="vb-cf-title" className="vb-cf-title">{title}</h3>
        <p id="vb-cf-text" className="vb-cf-text">{text}</p>
        <div className="vb-cf-row">{children}</div>
      </div>
    </div>
  )
}

/** "2 notes" on this slide or page — opens them. */
export function NoteChip({ count, word, page, onClick }: { count: number; word: "Slide" | "Page"; page: number; onClick: () => void }) {
  if (!count) return null
  const label = `${count} note${count === 1 ? "" : "s"}`
  return (
    <button type="button" className="vb-chip vb-chip-note" title={`${label} on ${word.toLowerCase()} ${page} — open`} onClick={onClick}>
      <i />{label}
    </button>
  )
}
