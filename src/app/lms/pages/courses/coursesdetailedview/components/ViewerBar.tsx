"use client"

// The bar over a full-page document viewer (PPT, PDF, Word), laid out like
// Kalvi's (Kalvi11.11.26 client/src/components/lms/ResourceStage.tsx):
//
//   Course › Module › Topic › I Do › Learning Resources › PPT
//   File name               ‹ Prev [ 3 ] of 24 Next ›  − 100% +      Notes  Full view  ✕
//
// Where the file is runs across the top. Below it, the file's name is on the
// left, the pager sits in the very middle (zoom and the slide's quiz or note
// chips beside it, so "‹ n of N ›" stays centred), and what to do with the file
// is on the right. On a narrower viewer (under 820 px) the pager moves under
// the name; under 480 px everything stacks. The pager's box takes a number:
// Enter or leaving it goes to that slide or page. In full view of slides the
// bar floats over the slide (`float`), so the slide fills the screen, and
// fades away while the mouse rests (`away`).
import React, { Fragment, useState } from "react"
import { ChevronLeft, ChevronRight, Minus, Plus, X } from "lucide-react"

const CSS = `
  .vb-wrap { container-type: inline-size; flex-shrink: 0; position: relative; z-index: 5; }
  .vb-wrap.vb-float { position: absolute; top: 0; left: 0; right: 0; z-index: 20; transition: opacity .3s ease; }
  .vb-wrap.vb-float.vb-away { opacity: 0; pointer-events: none; }
  .vb-wake { position: absolute; top: 0; left: 0; right: 0; height: 32px; z-index: 21; }
  .vb-bar {
    display: grid; grid-template-columns: minmax(0,1fr) auto minmax(0,1fr);
    align-items: center; column-gap: 12px; row-gap: 8px;
    min-height: 56px; padding: 6px 16px; background: #fff; border-bottom: 1px solid #eae9e5;
  }
  .vb-trail {
    grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; min-width: 0; padding-top: 4px;
    overflow: hidden; white-space: nowrap; font-size: 13px; color: #6b6f76;
  }
  .vb-trail > span { overflow: hidden; text-overflow: ellipsis; min-width: 3ch; max-width: 32%; flex-shrink: 1; }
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
  .vb-zoom-val { width: 40px; text-align: center; font-size: 12px; font-weight: 500; color: #45484f; font-variant-numeric: tabular-nums; }

  .vb-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap;
    height: 32px; padding: 0 12px; border-radius: 7px; border: 1px solid #e2e0db; background: #fff; color: #17181b;
    font: inherit; font-size: 13px; font-weight: 500; line-height: 1; cursor: pointer; user-select: none;
    transition: background .1s, border-color .1s, color .1s;
  }
  .vb-btn:hover:not(:disabled) { background: #f7f6f4; border-color: #d3d1cb; }
  .vb-btn:disabled { cursor: not-allowed; opacity: .45; }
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
  .vb-chip-quiz { border: 1px solid #F0D9AD; background: #fbf1e1; color: #6e4100; }
  .vb-chip-quiz > i { background: #b26b00; }
  .vb-chip-note { border: 1px solid #D5E6CC; background: #F4F8F1; color: #2E6B31; cursor: pointer; }
  .vb-chip-note:hover { background: #E8F1E2; }
  .vb-chip-note > i { background: #3E8E5A; }
  .vb-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

  /* Less room: the extra buttons (AI Assistant, Dictionary…) keep only their icon */
  @container (max-width: 1380px) {
    .vb-label-wide { display: none; }
    .vb-btn:has(> .vb-label-wide) { padding: 0 9px; }
  }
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
  }
`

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
  /** Everything off, e.g. while a quiz is open or the file is still loading. */
  disabled?: boolean
  zoom?: { value: number; min: number; max: number; onIn: () => void; onOut: () => void }
  /** Chips beside the pager: the slide's quiz, its notes. */
  chips?: React.ReactNode
}

export default function ViewerBar({
  trail = [],
  title,
  subtitle,
  pager,
  actions,
  float,
  away,
  onHover,
}: {
  /** Where the file is: Course › Module › Topic › I Do › Learning Resources › PPT. */
  trail?: Array<string | null | undefined | false>
  title: string
  subtitle?: string
  pager?: ViewerPager | null
  actions?: React.ReactNode
  /** Full view of slides (as Kalvi): the bar lies over the top of the file, which fills the screen. */
  float?: boolean
  /** With `float`: the bar has stepped aside (the mouse rested). */
  away?: boolean
  /** The mouse came onto the bar (true) or left it (false), so it can stay while the mouse is on it. */
  onHover?: (over: boolean) => void
}) {
  return (
    <>
      <div className={`vb-wrap${float ? " vb-float" : ""}${float && away ? " vb-away" : ""}`}
        onPointerEnter={onHover && (() => onHover(true))} onPointerLeave={onHover && (() => onHover(false))}>
        <style>{CSS}</style>
        <header className="vb-bar">
          <Trail items={trail} keep={3} />
          <div className="vb-title">
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2 className="vb-name" title={title}>{title}</h2>
              {subtitle && <p className="vb-sub">{subtitle}</p>}
            </div>
          </div>
          <div className="vb-mid">{pager && <Pager {...pager} />}</div>
          <div className="vb-actions">{actions}</div>
        </header>
      </div>
      {/* While the bar is away: a strip along the top edge of the screen. A slideshow's frame keeps
          the mouse's moves to itself, so this is where the mouse coming up is seen (its moves reach
          the viewer's listeners), bringing the bar back. It covers only the crumbs' row, which has
          nothing to click, so a tap that brings the bar back can't land on a button. */}
      {float && away && <div className="vb-wake" aria-hidden="true" />}
    </>
  )
}

/** `keep`: on a narrow viewer only the last few places show. */
function Trail({ items, keep }: { items: Array<string | null | undefined | false>; keep: number }) {
  const list = items.filter((x): x is string => typeof x === "string" && !!x.trim())
  if (!list.length) return null
  const whole = list.join(" › ")
  const far = (i: number) => i < list.length - keep
  return (
    <nav className="vb-trail" aria-label={`Where this is: ${whole}`} title={whole}>
      {list.map((t, i) => (
        <Fragment key={i}>
          {i > 0 && <ChevronRight size={12} strokeWidth={2} className={far(i - 1) ? "vb-far" : undefined} />}
          <span className={[i === list.length - 1 ? "vb-here" : "", far(i) ? "vb-far" : ""].join(" ").trim() || undefined}>{t}</span>
        </Fragment>
      ))}
    </nav>
  )
}

function Pager({ word, page, total, onPage, onPrev, onNext, atStart, atEnd, disabled, zoom, chips }: ViewerPager) {
  // What's being typed into the box, until Enter or leaving it.
  const [typed, setTyped] = useState<string | null>(null)
  const lower = word.toLowerCase()
  const jump = () => {
    const n = Number(typed)
    if (typed && Number.isInteger(n) && n !== page) onPage(Math.max(1, total ? Math.min(total, n) : n))
    setTyped(null)
  }
  return (
    <div className="vb-pager">
      <span aria-hidden="true" />
      <span className="vb-pager-main">
        <button type="button" className="vb-btn" aria-label={`Previous ${lower}`} title={`Previous ${lower}`} disabled={disabled || atStart} onClick={onPrev}>
          <ChevronLeft size={14} /> Prev
        </button>
        <span className="vb-count">
          <input
            className="vb-input"
            aria-label={`${word} number`}
            inputMode="numeric"
            disabled={disabled || !total}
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
        <button type="button" className="vb-btn" aria-label={`Next ${lower}`} title={`Next ${lower}`} disabled={disabled || atEnd} onClick={onNext}>
          Next <ChevronRight size={12} />
        </button>
      </span>
      <span className="vb-side">
        {zoom && (
          <span className="vb-zoom">
            <button type="button" className="vb-btn vb-icon" aria-label="Zoom out" title="Zoom out" disabled={zoom.value <= zoom.min} onClick={zoom.onOut}><Minus size={14} /></button>
            <span className="vb-zoom-val">{Math.round(zoom.value * 100)}%</span>
            <button type="button" className="vb-btn vb-icon" aria-label="Zoom in" title="Zoom in" disabled={zoom.value >= zoom.max} onClick={zoom.onIn}><Plus size={14} /></button>
          </span>
        )}
        {chips}
      </span>
    </div>
  )
}

/**
 * A toolbar button: an icon and a label (the label hides on a narrow viewer). `on`: pressed, e.g. Notes open.
 * `iconOnly`: never a label (Download, Full view — the tooltip names them). `extra`: a button beyond Kalvi's
 * own (AI Assistant, Dictionary…) — its label shows only on a wide bar, so the bar keeps to one row.
 */
export function BarButton({ icon, label, onClick, on, title, disabled, iconOnly, extra }: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  on?: boolean
  title?: string
  disabled?: boolean
  iconOnly?: boolean
  extra?: boolean
}) {
  return (
    <button type="button" className={`vb-btn${on ? " vb-on" : ""}${iconOnly ? " vb-square" : ""}`} aria-label={label}
      aria-pressed={on === undefined ? undefined : on} title={title || label} disabled={disabled} onClick={onClick}>
      {icon}{!iconOnly && <span className={extra ? "vb-label vb-label-wide" : "vb-label"}>{label}</span>}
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

/** The slide or page has quiz questions (`open`: they're on screen now). */
export function QuizChip({ open }: { open?: boolean }) {
  return <span className="vb-chip vb-chip-quiz" title={open ? "Answer the questions to go on" : "Quiz on this slide"}><i />{open ? "Quiz open" : "Quiz"}</span>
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
