"use client"

// What the class answered, counted: on the trainer's poll window (../livePoll.tsx) and
// on a phone that has answered (PhoneAnswer.tsx). By the question's kind bars, a
// ranking, pairs, columns or the word cloud. What was typed: AnswerCards.tsx.
import React, { useLayoutEffect, useRef } from "react"
import { Check } from "lucide-react"
import { isChoice, isText } from "../quiz/mcqTypes"
import { WordCloud } from "../wordCloud"
import { plural, POLL_KINDS, thingOf, type PollKind } from "./pollKinds"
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
  .pr-avg { font-size: .68em; font-weight: 600; color: #4B5563; }

  .pr-pair { display: grid; grid-template-columns: minmax(0, 1fr) 22px minmax(0, 1.5fr); align-items: center; gap: 10px; margin-bottom: 14px; font-size: clamp(15px, 1.5vw, 21px); }
  .pr-pair > span { align-self: stretch; display: flex; align-items: center; padding: 10px 14px; border-radius: 12px; background: #F3F4F6; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
  .pr-pair > i { height: 3px; border-radius: 9px; background: #D1D5DB; }
  .pr-pair > div { position: relative; min-height: 46px; padding: 9px 14px; border: 1.5px solid #E5E7EB; border-radius: 12px; overflow: hidden; line-height: 1.35; }
  .pr-pair > div.none { border-style: dashed; }
  .pr-pair .fill { position: absolute; inset: 0 auto 0 0; background: rgba(249,115,22,.15); transition: width .6s cubic-bezier(.4,0,.2,1); }
  .pr-pair p { position: relative; display: flex; align-items: center; gap: 10px; margin: 0; }
  .pr-pair p > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .pr-pair p + p { margin-top: 3px; font-size: 13px; color: #991B1B; }
  .pr-pair svg { flex-shrink: 0; }
  .pr-pair.right > i { background: #22C55E; }
  .pr-pair.right > div { border-color: #22C55E; }
  .pr-pair.right .fill { background: rgba(34,197,94,.17); }

  .pr-toput { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 22px; }
  .pr-toput b { padding: 9px 16px; border: 1.5px solid #FDBA74; border-radius: 12px; background: #FFF7ED; font-size: clamp(15px, 1.5vw, 21px); font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }

  .pr-numbers { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 250px; }
  .pr-cols { flex: 1; min-height: 0; display: flex; justify-content: center; gap: clamp(5px, 1.1vw, 18px); }
  .pr-col { flex: 1 1 0; min-width: 0; max-width: 130px; display: flex; flex-direction: column; text-align: center; }
  .pr-col > div { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: flex-end; padding-top: 26px; }
  .pr-col b { margin-top: -26px; height: 26px; font-size: clamp(14px, 1.4vw, 19px); }
  .pr-col i { flex-shrink: 0; min-height: 4px; border-radius: 8px 8px 0 0; background: #FDBA74; transition: height .6s cubic-bezier(.4,0,.2,1); }
  .pr-col.most i { background: #F97316; }
  .pr-col.right i { background: #22C55E; }
  .pr-col > span { padding: 7px 0 0; border-top: 2px solid #9CA3AF; font-size: clamp(12px, 1.25vw, 17px); font-weight: 600; white-space: nowrap; }
  .pr-col.mine > span { color: #C2410C; font-weight: 800; }
  .pr-facts { flex-shrink: 0; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 28px; margin-top: 14px; font-size: clamp(14px, 1.3vw, 18px); color: #4B5563; }
  .pr-facts b { margin-left: 5px; color: #111827; }

  .pr-none { flex: 1; min-height: 200px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; color: #4B5563; font-size: 15px; }
  .pr-none b { margin-top: 6px; font-size: 20px; color: #1F2937; }
  .pr-why { margin-top: 18px; scroll-margin: 16px; padding: 13px 16px; border-radius: 12px; background: #F0FDF4; border: 1px solid #BBF7D0; font-size: clamp(15px, 1.35vw, 19px); line-height: 1.5; }
  .pr-why p { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
  .pr-why p + p { margin-top: 6px; }
  @media (prefers-reduced-motion: reduce) { .lpw-bar span, .pr-pair .fill, .pr-col i { transition: none } }
`

export const letter = (i: number) => String.fromCharCode(65 + i)
/** An option's own mark: T / F, or its letter */
export const markOn = (kind: PollKind, text: string, i: number) => (kind === "true_false" ? text.charAt(0).toUpperCase() : letter(i))
export const share = (n: number, all: number) => (all ? Math.round((n / all) * 100) : 0)
/** 1,250.5 */
const number = (n: number, digits = 6) => n.toLocaleString("en-US", { maximumFractionDigits: digits })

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

export function Nobody({ kind }: { kind: PollKind }) {
  const { icon: Icon, colour } = POLL_KINDS[kind]
  const thing = kind === "ideas" || kind === "qna" ? thingOf(kind) : "answers"
  return <div className="pr-none"><Icon size={50} color={colour} strokeWidth={1.5} opacity={0.55} /><b>Waiting for {thing}</b>They show up here as they come in</div>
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

function Ranking({ q, phone }: { q: PollPublic; phone: boolean }) {
  const box = useGlide()
  const places = q.places || []
  const mine = Array.isArray(q.mine) ? (q.mine as number[]) : null
  const n = q.options.length
  // The class's order; once it is shown the right one
  const rows = q.correct.length ? q.correct : q.options.map((_, i) => i).sort((a, b) => places[a] - places[b] || a - b)
  return (
    <div ref={box} className={sized(n, phone)}>
      {rows.map((i, row) => {
        const place = q.correct.length ? row + 1 : 1 + places.filter(p => p < places[i]).length
        return <Row key={i} k={i} right={q.correct.length > 0} mark={q.voted || q.correct.length ? place : "–"} text={q.options[i].text}
          you={mine ? `You: ${mine.indexOf(i) + 1}` : undefined} value={q.voted > 0 && <span className="pr-avg" title="Its place on average">avg. {number(places[i], 1)}</span>}
          width={q.voted ? Math.max(3, Math.round(((n - places[i]) / (n - 1)) * 100)) : 0} />
      })}
    </div>
  )
}

// For each left item what most put there; on a phone what it put there itself. Before
// the first answer the class sees what there is to put.
function Pairs({ q, phone }: { q: PollPublic; phone: boolean }) {
  const mine = Array.isArray(q.mine) ? (q.mine as number[]) : null
  // Of two that read the same the first one has the count
  const same = (i: number) => q.options.findIndex(o => o.text === q.options[i].text)
  return (
    <div className="pr">
      {(q.lefts || []).map((left, row) => {
        const counts = q.matched?.[row] || []
        const right = q.correct.length > 0
        const top = counts.indexOf(Math.max(...counts))
        const at = right ? same(q.correct[row]) : mine ? same(mine[row]) : counts[top] ? top : -1
        const pct = share(counts[at] || 0, q.voted)
        const put = right && mine && same(mine[row]) !== at ? q.options[mine[row]].text : ""
        return (
          <div key={row} className={`pr-pair${right ? " right" : ""}`}>
            <span>{left}</span><i aria-hidden="true" />
            {at < 0 ? <div className="none" /> : (
              <div>
                <span className="fill" style={{ width: `${pct}%` }} />
                <p>{right && !put && <Check size={17} color="#15803D" strokeWidth={3} aria-hidden="true" />}<span>{q.options[at].text}</span><b title={mine ? "of the class put the same" : "of the class put this here"}>{pct}%</b></p>
                {put && <p><span>You put: {put}</span></p>}
              </div>
            )}
          </div>
        )
      })}
      {!phone && !q.voted && !q.correct.length && <div className="pr-toput">{q.options.map((o, i) => <b key={i}>{o.text}</b>)}</div>}
    </div>
  )
}

function Columns({ q }: { q: PollPublic }) {
  const columns = q.columns || []
  const most = Math.max(...columns.map(c => c.n))
  const holds = (v: number | null | undefined) => {
    if (typeof v !== "number") return -1
    const at = columns.reduce((found, c, i) => (c.from === null || c.from <= v ? i : found), -1)
    return at >= 0 && (columns[at].to === null || v <= columns[at].to!) ? at : -1
  }
  const mine = typeof q.mine === "string" ? holds(Number(q.mine)) : -1
  const right = q.revealed ? holds(q.answer) : -1
  const name = ({ from, to }: (typeof columns)[number]) => (from === null ? `≤ ${number(to!)}` : to === null ? `≥ ${number(from)}` : from === to ? number(from) : `${number(from)}–${number(to)}`)
  return (
    <div className="pr-numbers">
      <div className="pr-cols">
        {columns.map((c, i) => (
          <div key={`${c.from}:${c.to}`} className={`pr-col${c.n === most ? " most" : ""}${i === right ? " right" : ""}${i === mine ? " mine" : ""}`}>
            <div><b>{c.n || ""}</b><i style={{ height: `${(c.n / most) * 100}%` }} /></div>
            <span>{name(c)}</span>
          </div>
        ))}
      </div>
      <div className="pr-facts">
        <span>Average<b>{number(q.average || 0, 2)}</b></span>
        {q.lowest !== q.highest && <><span>Lowest<b>{number(q.lowest || 0)}</b></span><span>Highest<b>{number(q.highest || 0)}</b></span></>}
      </div>
    </div>
  )
}

/** Not for short answers, essays, ideas and questions: they are not counted but read. */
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
  if (kind === "numeric") return q.columns?.length ? <Columns q={q} /> : <Nobody kind={kind} />
  if (kind === "ordering") return <Ranking q={q} phone={phone} />
  if (kind === "matching") return <Pairs q={q} phone={phone} />
  return isChoice(kind) ? <Bars q={q} kind={kind} phone={phone} /> : null
}

/** Once the trainer shows it: the right answer where the results don't, and why */
export function PollWhy({ q, count = false }: { q: PollPublic; count?: boolean }) {
  const kind = q.kind || "multiple_choice"
  const answer = kind === "numeric" && typeof q.answer === "number" ? `${number(q.answer)}${q.tolerance ? ` (± ${number(q.tolerance)})` : ""}` : isText(kind) ? q.expected : ""
  if (!q.revealed || !(answer || q.why || (count && q.right !== undefined))) return null
  return (
    <div className="pr-why">
      {answer && <p><b>Answer:</b> {answer}</p>}
      {count && q.right !== undefined && <p>{q.right} of {plural(q.voted, "person", "people")} had it right</p>}
      {q.why && <p>{q.why}</p>}
    </div>
  )
}
