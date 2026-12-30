"use client"

// What the class answered, counted: on the trainer's poll window (../livePoll.tsx) and
// on a phone that has answered (PhoneAnswer.tsx): bars, or the word cloud. Students'
// questions: AnswerCards.tsx.
import React, { useLayoutEffect, useRef } from "react"
import { Check } from "lucide-react"
import { WordCloud } from "../wordCloud"
import { isAsk, plural, type PollKind } from "./pollKinds"
import type { PollPublic } from "./pollRoom"

export const RESULT_CSS = `
  .lpw-opt { margin-bottom: 16px; }
  .lpw-opt-row { display: flex; align-items: center; gap: 12px; font-size: clamp(16px, 1.6vw, 22px); }
  .lpw-opt-row img { max-height: 70px; max-width: 160px; border-radius: 6px; }
  .lpw-opt-letter { flex-shrink: 0; width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #F3F4F6; font-size: 15px; font-weight: 800; color: #4B5563; }
  .lpw-opt.right .lpw-opt-letter { background: #22C55E; color: #fff; }
  .lpw-opt-text { flex: 1; min-width: 0; line-height: 1.4; overflow-wrap: anywhere; }
  .lpw-opt-pct { font-weight: 800; min-width: 64px; text-align: right; white-space: nowrap; }
  .lpw-opt-n { font-size: 14px; color: #6B7280; min-width: 56px; text-align: right; }
  .lpw-bar { height: 12px; border-radius: 999px; background: #F3F4F6; margin: 8px 0 0 46px; overflow: hidden; }
  .lpw-bar span { display: block; height: 100%; border-radius: 999px; background: #F97316; transition: width .6s cubic-bezier(.4,0,.2,1); }
  .lpw-opt.right .lpw-bar span { background: #22C55E; }

  .pr.bare .lpw-bar { margin-left: 0; }
  .pr.many { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); column-gap: 34px; }
  .pr.many .lpw-opt-n { min-width: 26px; }
  .pr.small .lpw-opt { margin-bottom: 11px; }
  .pr.small .lpw-opt-row { gap: 9px; font-size: clamp(14px, 1.2vw, 17px); }
  .pr.small .lpw-opt-letter { width: 27px; height: 27px; font-size: 12.5px; }
  .pr.small .lpw-bar { height: 7px; margin-top: 4px; }
  .pr.small:not(.bare) .lpw-bar { margin-left: 36px; }
  .pr-you { flex-shrink: 0; padding: 2px 9px; border-radius: 99px; background: #FFEDD5; color: #9A3412; font-size: 12px; font-weight: 700; white-space: nowrap; }
  .pr-none { flex: 1; min-height: 200px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; color: #4B5563; font-size: 15px; }
  .pr-none b { margin-top: 6px; font-size: 20px; color: #1F2937; }
  .pr-why { margin-top: 18px; scroll-margin: 16px; padding: 13px 16px; border-radius: 12px; background: #F0FDF4; border: 1px solid #BBF7D0; font-size: clamp(15px, 1.35vw, 19px); line-height: 1.5; }
  .pr-why p { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
  .pr-why p + p { margin-top: 6px; }
  @media (prefers-reduced-motion: reduce) { .lpw-bar span { transition: none } }
`

export const letter = (i: number) => String.fromCharCode(65 + i)
/** An option's own mark: T / F, or its letter */
export const markOn = (kind: PollKind, text: string, i: number) => (kind === "true_false" ? text.charAt(0).toUpperCase() : letter(i))
export const share = (n: number, all: number) => (all ? Math.round((n / all) * 100) : 0)

/** Children marked data-k that change places glide there; `pop`: new ones pop up. */
export function useGlide<T extends HTMLElement = HTMLDivElement>(pop = false) {
  const box = useRef<T>(null)
  const before = useRef(new Map<string, [number, number]>())
  useLayoutEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const now = new Map<string, [number, number]>()
    box.current?.querySelectorAll<HTMLElement>("[data-k]").forEach(el => {
      const [x, y] = [el.offsetLeft, el.offsetTop]
      const was = before.current.get(el.dataset.k!)
      if (!calm && was && (was[0] !== x || was[1] !== y)) {
        el.animate([{ transform: `translate(${was[0] - x}px, ${was[1] - y}px)` }, { transform: "none" }], { duration: 500, easing: "cubic-bezier(.3,.8,.3,1)" })
      } else if (!calm && !was && pop) {
        el.animate([{ opacity: 0, transform: "scale(.8)" }, { opacity: 1, transform: "none" }], { duration: 450, easing: "cubic-bezier(.3,1.35,.5,1)" })
      }
      now.set(el.dataset.k!, [x, y])
    })
    before.current = now
  })
  return box
}

/** Many options stand in two columns on the trainer's window, very many are smaller */
const sized = (n: number, phone: boolean) => (phone || n <= 6 ? "pr" : n <= 12 ? "pr many" : "pr many small")

/** One option with its share as a bar */
function Row({ k, right, mark, text, image, you, value, n, width }: {
  k: number; right: boolean; mark: React.ReactNode; text: string; image?: string; you?: string; value: React.ReactNode; n?: number; width: number
}) {
  return (
    <div data-k={k} className={`lpw-opt${right ? " right" : ""}`}>
      <div className="lpw-opt-row">
        {mark && <span className="lpw-opt-letter">{mark}</span>}
        <span className="lpw-opt-text">{text}{image && <img src={image} alt="" style={{ display: "block", marginTop: text ? 5 : 0 }} />}</span>
        {you && <span className="pr-you">{you}</span>}
        <span className="lpw-opt-pct">{value}</span>
        {n !== undefined && <span className="lpw-opt-n">{n}</span>}
      </div>
      <div className="lpw-bar"><span style={{ width: `${width}%` }} /></div>
    </div>
  )
}

function Bars({ q, kind, phone }: { q: PollPublic; kind: PollKind; phone: boolean }) {
  const box = useGlide()
  const mine: unknown[] = Array.isArray(q.mine) ? q.mine : [q.mine]
  const list = kind === "dropdown" // the most votes on top; on a phone without those nobody picked
  const at = (i: number) => q.votes[i] || 0
  const all = q.options.map((_, i) => i)
  const rows = !list ? all : all.sort((a, b) => at(b) - at(a) || a - b).filter(i => !phone || at(i) || mine.includes(i) || q.correct.includes(i))
  return (
    <div ref={box} className={sized(q.options.length, phone) + (list ? " bare" : "")}>
      {rows.map(i => {
        const right = q.correct.includes(i)
        const { text, image } = q.options[i]
        return <Row key={i} k={i} right={right} mark={right ? <Check size={17} /> : !list && markOn(kind, text, i)} text={text} image={image}
          you={mine.includes(i) ? "You" : undefined} value={`${share(at(i), q.voted)}%`} n={phone ? undefined : at(i)} width={share(at(i), q.voted)} />
      })}
    </div>
  )
}

/** Not for students' questions: they are not counted but read. */
export default function PollResults({ q, phone = false, onWord, onMore }: {
  q: PollPublic
  /** On the phone that has answered: with its own answer marked */
  phone?: boolean
  /** The trainer's word cloud: a word was clicked, or "+ 12 more" */
  onWord?: (key: string) => void
  onMore?: () => void
}) {
  const kind = q.kind || "multiple_choice"
  if (kind === "cloud") return <WordCloud key={q.key} words={q.words || []} kinds={q.kinds} smallest={phone ? 11 : undefined} onWord={onWord} onMore={onMore} />
  return isAsk(kind) ? null : <Bars q={q} kind={kind} phone={phone} />
}

/** Once the trainer shows the answer: how many had it, and why */
export function PollWhy({ q, count = false }: { q: PollPublic; count?: boolean }) {
  if (!q.revealed || !(q.why || (count && q.right !== undefined))) return null
  return (
    <div className="pr-why">
      {count && q.right !== undefined && <p>{q.right} of {plural(q.voted, "person", "people")} had it right</p>}
      {q.why && <p>{q.why}</p>}
    </div>
  )
}
