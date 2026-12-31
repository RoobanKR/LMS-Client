"use client"

// The answer part of the quiz card (QuizCard.tsx), by the question's type:
//   AnswerBox    what the student answers with. On Multiple Choice and True / False a
//                tap is the answer; the others are put together first (a Draft) and
//                sent with the card's Check button.
//   AnswerShown  the answer given, with what is right about it.
// Matching and Ordering go by tapping, not dragging: that works the same on a phone,
// with a mouse and with the keyboard. A tap on an answer puts it in the marked place,
// a tap on a filled place takes it out again. The live poll's phone page has these
// rows too (poll/PhoneAnswer.tsx).
import React, { useMemo, useRef, useState } from "react"
import { Check, ChevronDown, CornerDownRight, X } from "lucide-react"
import { getUserId } from "@/lib/session"
import { isChoice, isText, markOf, rowsRight, typedNumber, type Given, type McqType } from "./mcqTypes"
import type { QuizAnswer, QuizQuestion } from "./quizModel"

// One colour per option. No green or red: those say right and wrong.
const COLOURS = [
  { main: "#1468ff", soft: "#eaf1ff", edge: "#b9d0ff" },
  { main: "#d9480f", soft: "#fff1e8", edge: "#ffcfb3" },
  { main: "#7c3aed", soft: "#f3ecff", edge: "#d8c4fd" },
  { main: "#c2255c", soft: "#ffeef4", edge: "#fbc2d5" },
  { main: "#0b7285", soft: "#e6f7fb", edge: "#a9dfea" },
  { main: "#8a5a00", soft: "#fff6dd", edge: "#f0d796" },
]
const colours = (n: number) => {
  const c = COLOURS[n % COLOURS.length]
  return { "--main": c.main, "--soft": c.soft, "--edge": c.edge, "--n": n } as React.CSSProperties
}

export const ANSWER_CSS = `
  .fq-options { display: flex; flex-direction: column; gap: 12px; margin-top: 16px; }
  .fq-opt { position: relative; display: flex; align-items: center; gap: 13px; width: 100%; min-height: 62px; padding: 11px 14px 11px 12px; border: 2px solid var(--edge); border-radius: 18px; background: #fff; color: #0b203c;
    font: inherit; font-size: 16px; font-weight: 600; line-height: 1.35; text-align: left; cursor: pointer; box-shadow: 0 5px 0 var(--edge); transition: transform .12s ease, box-shadow .12s ease, background .15s, border-color .15s, opacity .25s;
    animation: fq-in .45s cubic-bezier(.2,1.3,.4,1) backwards; animation-delay: calc(.12s + var(--n) * .07s); }
  .fq-opt:hover:enabled { transform: translateY(-3px); border-color: var(--main); background: var(--soft); box-shadow: 0 8px 0 var(--main); }
  .fq-opt:active:enabled { transform: translateY(4px); border-color: var(--main); background: var(--soft); box-shadow: 0 1px 0 var(--main); }
  .fq-letter { flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 13px; background: var(--main); color: #fff; font-size: 18px; font-weight: 800; transition: transform .2s cubic-bezier(.2,1.6,.4,1); }
  .fq-opt:hover:enabled .fq-letter { transform: rotate(-8deg) scale(1.1); }
  .fq-opt:enabled .fq-letter { animation: fq-hello .7s ease-in-out calc(3s + var(--n) * .16s) 2; }
  .fq-text { flex: 1; min-width: 0; overflow-wrap: anywhere; white-space: pre-line; }
  .fq-text img { display: block; max-width: 100%; max-height: 130px; margin-top: 8px; border-radius: 10px; }
  .fq-text.long { max-height: 190px; overflow-y: auto; font-size: 15px; font-weight: 500; line-height: 1.5; }
  .fq-tag { flex-shrink: 0; padding: 4px 9px; border-radius: 99px; background: #dbe7ff; color: #123a8a; font-size: 11.5px; font-weight: 700; line-height: 1.2; }
  /* Several may be right: a box to tick */
  .fq-tick { flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border: 2.5px solid #9fb2d2; border-radius: 9px; background: #fff; color: transparent; transition: background .12s, border-color .12s; }
  .fq-opt.picked { border-color: var(--main); background: var(--soft); box-shadow: 0 5px 0 var(--main); }
  .fq-opt.picked .fq-tick { border-color: var(--main); background: var(--main); color: #fff; }
  /* Answered */
  .fq-opt.off { cursor: default; animation: none; box-shadow: none; border-color: #dfe6f2; background: #fbfcff; color: #55637a; }
  .fq-opt.off .fq-letter { background: #dde5f3; color: #55637a; }
  .fq-opt.off.sent { border-color: #1468ff; background: #eaf1ff; color: #0b203c; }
  .fq-opt.off.right { border-color: #15803d; background: #e9f9ef; color: #0b4a26; }
  .fq-opt.off.right .fq-letter { background: #15803d; color: #fff; }
  .fq-opt.right .fq-tag { background: #15803d; color: #fff; }
  .fq-opt.off.wrong { border-color: #e5484d; background: #fff2f1; color: #7d1a1e; }
  .fq-opt.off.wrong .fq-letter { background: #d43a40; color: #fff; }
  .fq-opt.wrong .fq-tag { background: #ffd9d8; color: #7d1a1e; }
  .fq-opt.fresh.right { animation: fq-yes .55s cubic-bezier(.2,1.5,.4,1); }
  .fq-opt.fresh.wrong { animation: fq-no .4s ease-in-out; }
  .fq-opt.column { flex-wrap: wrap; row-gap: 8px; }
  .fq-opt.column .fq-text { flex: 1 0 100%; order: 1; padding: 0 2px; }
  .fq-opt.column .fq-tag { margin-left: auto; }

  .fq-field { display: block; width: 100%; min-height: 60px; margin-top: 16px; padding: 14px 16px; border: 2px solid #9dbcff; border-radius: 18px; background: #fff; color: #0b203c; font: inherit; font-size: 17px; font-weight: 600; line-height: 1.45; box-shadow: 0 5px 0 #b9d0ff; transition: border-color .15s, box-shadow .15s; }
  .fq-field::placeholder { color: #5d6c85; font-weight: 500; }
  .fq .fq-field:focus { border-color: #1468ff; box-shadow: 0 5px 0 #1468ff; outline: none; }
  textarea.fq-field { min-height: 168px; resize: vertical; font-size: 16px; font-weight: 500; line-height: 1.55; }
  .fq-field.number { font-size: 24px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .fq-select { position: relative; }
  .fq-select select { appearance: none; padding-right: 48px; cursor: pointer; text-overflow: ellipsis; }
  .fq-select select.none { color: #5d6c85; font-weight: 500; }
  .fq-select svg { position: absolute; right: 16px; top: 19px; pointer-events: none; color: #1468ff; }

  .fq-rows { display: flex; flex-direction: column; gap: 9px; margin: 16px 0 0; padding: 0; list-style: none; }
  .fq-rows li { display: grid; grid-template-columns: minmax(0, 1fr) 16px minmax(0, 1.15fr); align-items: center; column-gap: 7px; }
  .fq-rows.order li { grid-template-columns: 34px minmax(0, 1fr); column-gap: 9px; }
  .fq-item { align-self: stretch; display: flex; align-items: center; min-height: 48px; padding: 8px 12px; border-radius: 14px; background: #dfe9ff; font-size: 14.5px; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
  .fq-rows li > i { height: 3px; border-radius: 9px; background: #b9d0ff; }
  .fq-num { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 11px; background: #1468ff; color: #fff; font-size: 15px; font-weight: 800; }
  .fq-slot { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 48px; padding: 8px 12px; border: 2px dashed #9fb2d2; border-radius: 14px; background: #fff; color: #5d6c85; font: inherit; font-size: 13.5px; font-weight: 500; line-height: 1.35; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
  .fq-slot.now { border-color: #1468ff; background: #eaf1ff; color: #0d47b0; font-weight: 600; box-shadow: 0 0 0 4px rgba(20,104,255,.14); }
  .fq-slot.full { border-style: solid; border-color: #7aa5ff; color: #0b203c; font-size: 14.5px; font-weight: 600; }
  .fq-slot > span { flex: 1; min-width: 0; }
  .fq-slot > svg { flex-shrink: 0; color: #5d6c85; }
  .fq-slot.off { cursor: default; border-style: solid; box-shadow: none; }
  .fq-slot.off.right { border-color: #15803d; background: #e9f9ef; color: #0b4a26; }
  .fq-slot.off.wrong { border-color: #e5484d; background: #fff2f1; color: #7d1a1e; }
  .fq-slot.off > svg { color: inherit; }
  .fq-fix { grid-column: -2 / -1; display: flex; gap: 5px; margin: 4px 2px 0; font-size: 13.5px; font-weight: 600; line-height: 1.35; color: #0b5a2c; overflow-wrap: anywhere; }
  .fq-fix svg { flex-shrink: 0; margin-top: 1px; }
  /* What there is to put in: always in sight, however long the list */
  .fq-tray { position: sticky; bottom: -14px; z-index: 2; display: flex; flex-wrap: wrap; gap: 8px; max-height: 190px; overflow-y: auto; margin: 12px -16px -14px; padding: 12px 16px 14px; border-top: 1px solid #d3e0f8; background: #f4f8ff; }
  .fq-chip { max-width: 100%; min-height: 44px; padding: 8px 14px; border: 2px solid #ffc907; border-radius: 14px; background: #fff; color: #0b203c; font: inherit; font-size: 14.5px; font-weight: 600; line-height: 1.35; text-align: left; overflow-wrap: anywhere; cursor: pointer; box-shadow: 0 3px 0 #ffc907; transition: transform .1s, box-shadow .1s, opacity .15s; }
  .fq-chip:hover:enabled { background: #fffaea; transform: translateY(-1px); box-shadow: 0 4px 0 #ffc907; }
  .fq-chip:active:enabled { transform: translateY(2px); box-shadow: 0 1px 0 #ffc907; }
  .fq-chip:disabled { border: 2px dashed #c9d8f5; background: transparent; color: transparent; box-shadow: none; cursor: default; }
`

/** What the student has put together so far. `slots`: for each row, which of the answers is in it (-1 = none). */
export interface Draft { picks: number[]; text: string; slots: number[] }

/** A tap on an option is the answer: nothing to put together */
export const isTap = (t: McqType) => t === "multiple_choice" || t === "true_false"
const answersOf = (q: QuizQuestion) => (q.pairs ? q.pairs.map(p => p.right) : q.items || [])
export const newDraft = (q: QuizQuestion): Draft => ({ picks: [], text: "", slots: answersOf(q).map(() => -1) })
export const isReady = (q: QuizQuestion, d: Draft) =>
  isChoice(q.type) ? d.picks.length > 0 : q.type === "numeric" ? typedNumber(d.text) !== null : isText(q.type) ? !!d.text.trim() : !d.slots.includes(-1)
export const givenOf = (q: QuizQuestion, d: Draft): Given => ({ picks: d.picks, text: d.text.trim(), rows: d.slots.map(s => answersOf(q)[s] ?? "") })

/** What to do, said before the answer */
export const HINTS: Record<McqType, string> = {
  multiple_choice: "Tap your answer. It is saved right away.",
  true_false: "Tap True or False. It is saved right away.",
  multiple_select: "Tick every right answer",
  dropdown: "Choose your answer from the list",
  short_answer: "Type a short answer",
  essay: "Write it in your own words",
  numeric: "Type a number",
  matching: "Tap the answer that goes with each item",
  ordering: "Tap them in the right order",
}

/** The answers in an order of its own for each student, and not the right one. */
function mixed(texts: string[], seed: string): number[] {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const order = texts.map((_, i) => i)
  for (let i = order.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h ^= h >>> 13
    const j = (h >>> 0) % (i + 1)
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order.every((from, i) => texts[from] === texts[i]) ? [...order.slice(1), ...order.slice(0, 1)] : order
}

export function AnswerBox({ q, draft, onDraft, onTap, onEnter }: {
  q: QuizQuestion
  draft: Draft
  onDraft: (change: Partial<Draft>) => void
  onTap: (pick: number, e: React.MouseEvent<HTMLButtonElement>) => void
  /** Enter, in a one-line field */
  onEnter: () => void
}) {
  if (q.pairs || q.items) return <Rows q={q} draft={draft} onDraft={onDraft} />
  if (q.type === "dropdown") {
    return (
      <div className="fq-select">
        <select className={`fq-field${draft.picks.length ? "" : " none"}`} aria-label="Your answer" value={draft.picks[0] ?? ""} onChange={e => onDraft({ picks: e.target.value === "" ? [] : [Number(e.target.value)] })}>
          <option value="">Choose your answer…</option>
          {q.options.map((o, n) => (o.text.trim() ? <option key={n} value={n}>{o.text}</option> : null))}
        </select>
        <ChevronDown size={22} strokeWidth={2.6} aria-hidden="true" />
      </div>
    )
  }
  if (q.type === "essay") {
    return <textarea className="fq-field" aria-label="Your answer" placeholder="Write your answer…" maxLength={5000} value={draft.text} onChange={e => onDraft({ text: e.target.value })} />
  }
  if (!isChoice(q.type)) {
    const number = q.type === "numeric"
    return (
      <input className={`fq-field${number ? " number" : ""}`} aria-label="Your answer" autoComplete="off" value={draft.text} onChange={e => onDraft({ text: e.target.value })}
        onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter() } }}
        {...(number ? { type: "number", step: "any", placeholder: "Type a number…", onWheel: (e: React.WheelEvent<HTMLInputElement>) => e.currentTarget.blur() } : { type: "text", placeholder: "Type your answer…", maxLength: 500 })} />
    )
  }
  const several = q.type === "multiple_select"
  return (
    <div className="fq-options" role={several ? "group" : undefined}>
      {q.options.map((o, n) => {
        if (!o.text.trim() && !o.image) return null // a box of the trainer's form left empty
        const on = draft.picks.includes(n)
        return (
          <button key={n} type="button" className={`fq-opt${on ? " picked" : ""}`} style={colours(n)} role={several ? "checkbox" : undefined} aria-checked={several ? on : undefined}
            onClick={e => (several ? onDraft({ picks: on ? draft.picks.filter(p => p !== n) : [...draft.picks, n].sort((a, b) => a - b) }) : onTap(n, e))}>
            <span className="fq-letter" aria-hidden="true">{markOf(q, n)}</span>
            <span className="fq-text">{o.text}{o.image && <img src={o.image} alt="" />}</span>
            {several && <span className="fq-tick" aria-hidden="true"><Check size={18} strokeWidth={3.4} /></span>}
          </button>
        )
      })}
    </div>
  )
}

/** On a phone the answers lie over the rows further down: the place that is next comes out from behind them. */
function showPlace(tray: HTMLElement | null) {
  const place = tray?.previousElementSibling?.querySelector(".fq-slot.now")
  const page = document.scrollingElement
  const scroll = [tray?.closest(".fq-body"), tray?.closest(".fq"), page].find(el => el && el.scrollHeight > el.clientHeight + 1)
  if (!tray || !place || !scroll) return
  const at = place.getBoundingClientRect()
  const under = at.bottom + 14 - tray.getBoundingClientRect().top, over = (scroll === page ? 0 : scroll.getBoundingClientRect().top) + 14 - at.top
  if (under > 0 || over > 0) scroll.scrollTop += under > 0 ? under : -over
}

/** Matching and Ordering: rows with a place each, and the answers to put in them. */
function Rows({ q, draft, onDraft }: { q: QuizQuestion; draft: Draft; onDraft: (change: Partial<Draft>) => void }) {
  const texts = answersOf(q)
  const all = texts.join("\n")
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const order = useMemo(() => mixed(texts, q.id + (getUserId() || "")), [q.id, all])
  const { slots } = draft
  // The place the next tap fills: the one the student chose, else the first empty one
  const [chosen, setChosen] = useState<number | null>(null)
  const now = chosen !== null && slots[chosen] === -1 ? chosen : slots.indexOf(-1)
  const tray = useRef<HTMLDivElement>(null)
  const put = (answer: number, e: React.MouseEvent) => {
    if (now < 0) return
    onDraft({ slots: slots.map((s, i) => (i === now ? answer : s)) })
    setChosen(null)
    setTimeout(() => {
      showPlace(tray.current)
      // That answer is used up: the keyboard goes on to the next one, or to Check
      if (!e.detail) (tray.current?.querySelector<HTMLElement>("button:enabled") || tray.current?.closest(".fq")?.querySelector<HTMLElement>(".fq-check"))?.focus()
    }, 0)
  }
  const take = (row: number) => {
    if (slots[row] !== -1) onDraft({ slots: slots.map((s, i) => (i === row ? -1 : s)) })
    setChosen(row)
  }
  return (
    <>
      <ol className={`fq-rows${q.items ? " order" : ""}`}>
        {slots.map((s, i) => {
          const name = q.pairs ? q.pairs[i].left : `Place ${i + 1}`
          return (
            <li key={i}>
              {q.pairs ? <><span className="fq-item">{q.pairs[i].left}</span><i aria-hidden="true" /></> : <span className="fq-num" aria-hidden="true">{i + 1}</span>}
              <button type="button" className={`fq-slot${s !== -1 ? " full" : i === now ? " now" : ""}`} onClick={() => take(i)}
                aria-label={s !== -1 ? `${name}: ${texts[s]}. Take it out` : `${name}: empty`} title={s !== -1 ? "Tap to take it out" : undefined}>
                <span>{s !== -1 ? texts[s] : i !== now ? "" : q.pairs ? "Tap its answer below" : i ? "Tap what comes next" : "Tap what comes first"}</span>
                {s !== -1 && <X size={16} strokeWidth={2.6} aria-hidden="true" />}
              </button>
            </li>
          )
        })}
      </ol>
      <div className="fq-tray" ref={tray} role="group" aria-label="Answers">
        {order.map(a => <button key={a} type="button" className="fq-chip" disabled={slots.includes(a)} onClick={e => put(a, e)}>{texts[a]}</button>)}
      </div>
    </>
  )
}

export function AnswerShown({ q, given, fresh }: { q: QuizQuestion; given: QuizAnswer; /** Answered just now */ fresh: boolean }) {
  const look = given.right === null ? "sent" : given.right ? "right" : "wrong"
  if (q.pairs || q.items) {
    const texts = answersOf(q)
    const right = rowsRight(q, given.rows)
    return (
      <ol className={`fq-rows${q.items ? " order" : ""}`}>
        {texts.map((text, i) => (
          <li key={i}>
            {q.pairs ? <><span className="fq-item">{q.pairs[i].left}</span><i aria-hidden="true" /></> : <span className="fq-num" aria-hidden="true">{i + 1}</span>}
            <span className={`fq-slot off ${right[i] ? "right" : "wrong"}`}>
              <span>{given.rows[i] || "No answer"}</span>
              {right[i] ? <Check size={17} strokeWidth={3} aria-label="right" /> : <X size={17} strokeWidth={3} aria-label="not right" />}
            </span>
            {!right[i] && <span className="fq-fix"><CornerDownRight size={15} strokeWidth={2.6} aria-label="Right answer:" />{text}</span>}
          </li>
        ))}
      </ol>
    )
  }
  if (!isChoice(q.type)) {
    return (
      <div className="fq-options">
        <div className={`fq-opt off ${look}${/.{41}|\n/.test(given.text) ? " column" : ""}${fresh ? " fresh" : ""}`} style={colours(0)}>
          {given.right !== null && <span className="fq-letter" aria-hidden="true">{given.right ? <Check size={22} strokeWidth={3.2} /> : <X size={22} strokeWidth={3.2} />}</span>}
          <span className={`fq-text${q.type === "essay" ? " long" : ""}`} tabIndex={q.type === "essay" ? 0 : undefined}>{given.text}</span>
          <span className="fq-tag">Your answer</span>
        </div>
      </div>
    )
  }
  return (
    <div className="fq-options">
      {q.options.map((o, n) => {
        const mine = given.picks.includes(n)
        if (!o.text.trim() && !o.image) return null
        if (q.type === "dropdown" && !mine && !o.correct) return null // of a list, only what was chosen and what is right
        const tile = o.correct ? " right" : mine ? " wrong" : ""
        return (
          <div key={n} className={`fq-opt off${tile}${fresh && mine ? " fresh" : ""}`} style={colours(n)}>
            <span className="fq-letter" aria-hidden="true">{tile === " right" ? <Check size={22} strokeWidth={3.2} /> : tile === " wrong" ? <X size={22} strokeWidth={3.2} /> : markOf(q, n)}</span>
            <span className="fq-text">{o.text}{o.image && <img src={o.image} alt="" />}</span>
            {tile && <span className="fq-tag">{mine ? "Your answer" : "Right answer"}</span>}
          </div>
        )
      })}
    </div>
  )
}
