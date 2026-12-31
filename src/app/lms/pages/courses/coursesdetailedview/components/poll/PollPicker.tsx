"use client"

// "Create Poll" begins here: the kinds of poll that Course Setup has ticked for this
// type of file, as cards with a small picture each. Pointing at one tells what it is
// for, with an example, and what the students and the trainer's screen get to see.
// A click opens the poll form for it (component/FileMCQAnnotationForm.tsx).
import React, { useEffect, useRef, useState } from "react"
import { BarChart3, KeyRound, Presentation, Smartphone, X } from "lucide-react"
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink"
import { isAsk, POLL_KINDS, pollGroupsOf, type PollKind } from "./pollKinds"
import { POLL_ART_CSS, PollArt } from "./PollArt"

interface About {
  /** In a few words, for the card itself */
  line: string
  /** What it is good for */
  use: string
  /** A question of this kind */
  ask: string
  students: string
  screen: string
}

export const ABOUT_POLL: Record<PollKind, About> = {
  multiple_choice: {
    line: "One answer out of a few",
    use: "Check what the class knows, or ask for an opinion.",
    ask: "Which loop runs at least once?",
    students: "Tap one option, then send",
    screen: "A bar for each option, growing with every vote",
  },
  multiple_select: {
    line: "More than one answer can fit",
    use: "For questions where more than one answer is right.",
    ask: "Which of these are Java keywords?",
    students: "Tick all that fit, then send",
    screen: "How much of the class picked each option",
  },
  true_false: {
    line: "One statement: right or wrong?",
    use: "The quickest check: you make a statement, the class says if it is right.",
    ask: "An array can change its size.",
    students: "Tap True or False, then send",
    screen: "Both sides as bars",
  },
  dropdown: {
    line: "One answer from a long list",
    use: "A choice out of many, up to 26 options, that still looks tidy on a phone.",
    ask: "Which topic shall we revise?",
    students: "Open the list and pick one",
    screen: "The options with the most votes on top",
  },
  cloud: {
    line: "Words that grow the more they are sent",
    use: "Collect first thoughts. The more students send a word, the bigger it gets.",
    ask: "One word for today's class?",
    students: "Type one word",
    screen: "All the words as one cloud",
  },
  short_answer: {
    line: "One line in their own words",
    use: "See if the class can say it without options to guess from.",
    ask: "What does HTML stand for?",
    students: "Type one line",
    screen: "Each answer as a card, the same ones counted together",
  },
  essay: {
    line: "A few sentences to read together",
    use: "Let the class explain something, then read the answers together.",
    ask: "Explain polymorphism in your own words.",
    students: "Write a few sentences",
    screen: "Each answer as a card. Click one to read it big",
  },
  numeric: {
    line: "A result, a guess or a rating",
    use: "A result to work out, a guess, or a rating from 1 to 10.",
    ask: "What does 7 % 3 give?",
    students: "Type a number",
    screen: "A column for each number, with the average",
  },
  ordering: {
    line: "What comes first, what comes last",
    use: "Find out what matters most to the class, or if it knows the order of the steps.",
    ask: "What matters most in clean code?",
    students: "Put the items in order",
    screen: "The ranking of the whole class",
  },
  matching: {
    line: "Which belongs to which",
    use: "Check if the class knows which two belong together.",
    ask: "Match each tag with what it does.",
    students: "Put a partner beside each item",
    screen: "What most of the class put together",
  },
  ideas: {
    line: "Collect ideas, like the best ones",
    use: "Collect ideas from everyone. The class likes the best ones, and those move up.",
    ask: "What should our project be about?",
    students: "Send one idea and like those of others",
    screen: "The ideas as notes, the most liked first",
  },
  qna: {
    line: "Your students ask, you answer",
    use: "Here the students ask you, also those who would not raise a hand.",
    ask: "What do you want to ask about this topic?",
    students: "Send one question and like those they have too",
    screen: "The questions most students want answered on top",
  },
}

const CSS = `
  .pp-back { position: fixed; inset: 0; z-index: 50010; display: flex; align-items: center; justify-content: center; padding: 14px; background: rgba(17,24,39,.58); animation: pp-in .18s ease-out; }
  /* One height for all, or the window would move with each card pointed at */
  .pp { display: flex; flex-direction: column; width: 100%; height: 640px; max-height: 100%; border-radius: 18px; background: #fff; box-shadow: 0 24px 70px rgba(17,24,39,.35); overflow: hidden; outline: none; color: #111827; animation: pp-up .28s cubic-bezier(.2,.9,.3,1); }
  .pp-head { display: flex; align-items: center; gap: 12px; padding: 13px 14px 12px 20px; border-bottom: 1px solid #ECEEF2; }
  .pp-logo { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; flex-shrink: 0; border-radius: 11px; background: #F27757; color: #fff; }
  .pp-head h2 { margin: 0; font-size: 17px; font-weight: 700; line-height: 1.3; }
  .pp-head h2 span { margin-left: 8px; padding: 2px 9px; border-radius: 99px; background: #FEF3EF; color: #B4451F; font-size: 11.5px; font-weight: 700; vertical-align: 2px; }
  .pp-head p { margin: 1px 0 0; font-size: 12.5px; color: #4B5563; }
  .pp-x { display: flex; margin-left: auto; padding: 8px; border: 0; border-radius: 9px; background: transparent; color: #4B5563; cursor: pointer; }
  .pp-x:hover { background: #F3F4F6; color: #111827; }
  .pp-body { display: grid; flex: 1 1 auto; grid-template-columns: minmax(0, 1fr) 306px; min-height: 0; overflow-y: auto; }
  /* The cards share the window's height: the fewer kinds, the bigger they are, and then with a word on each */
  .pp-kinds { display: grid; grid-auto-rows: 1fr; gap: 10px 12px; padding: 12px 20px 18px; }
  .pp-kinds section { display: flex; flex-direction: column; min-width: 0; }
  .pp-kinds h3 { margin: 0 0 6px; font-size: 12px; font-weight: 700; color: #4B5563; }
  .pp-row { display: grid; flex: 1; grid-auto-rows: 1fr; gap: 12px; }
  .pp-card { display: flex; flex-direction: column; min-width: 0; max-height: 270px; padding: 0; border: 1.5px solid #E3E6EB; border-radius: 14px; background: #fff; color: #111827; font: inherit; text-align: left; cursor: pointer; overflow: hidden; outline: none; transition: transform .16s, border-color .16s, box-shadow .16s; }
  .pp-card:hover, .pp-card:focus-visible { border-color: var(--c); transform: translateY(-2px); box-shadow: 0 10px 24px rgba(17,24,39,.13); }
  .pp-card:focus-visible { box-shadow: 0 0 0 3px #fff, 0 0 0 5.5px var(--c); }
  .pp-card:active { transform: none; }
  .pp-art { display: block; flex: 1 0 100px; width: 100%; min-height: 0; padding: 6px 8px; background: #F4F5F7; color: var(--c); transition: background .16s; }
  .pp-card:hover .pp-art, .pp-card:focus-visible .pp-art { background: color-mix(in srgb, var(--c) 8%, #fff); }
  .pp-name { display: flex; align-items: center; gap: 8px; padding: 10px 12px; font-size: 13.5px; font-weight: 600; line-height: 1.35; }
  .pp-name svg { flex-shrink: 0; }
  .pp-line { display: none; min-height: calc(2.8em + 11px); padding: 0 12px 11px; margin-top: -5px; font-size: 12px; line-height: 1.4; color: #4B5563; }
  .pp-side { border-left: 1px solid #ECEEF2; background: #FAFAFB; }
  .pp-about { display: flex; flex-direction: column; gap: 12px; padding: 18px; animation: pp-in .2s ease-out; }
  .pp-few .pp-line { display: block; }
  .pp-about .pp-art { flex: none; height: 146px; padding: 10px 14px; border-radius: 13px; background: #EFF1F4; background: color-mix(in srgb, var(--c) 10%, #fff); }
  .pp-about h3 { display: flex; align-items: center; gap: 9px; margin: 2px 0 0; font-size: 17px; font-weight: 700; }
  .pp-about > p { margin: 0; font-size: 13.5px; line-height: 1.5; color: #1F2937; }
  .pp-ask { padding: 9px 12px 10px; border-left: 3px solid var(--c); border-radius: 4px 10px 10px 4px; background: #fff; box-shadow: 0 1px 3px rgba(17,24,39,.09); font-size: 13.5px; font-weight: 600; line-height: 1.45; }
  .pp-ask small, .pp-does small { display: block; font-size: 11.5px; font-weight: 500; color: #4B5563; }
  .pp-does { display: grid; grid-template-columns: 30px 1fr; gap: 10px; align-items: start; font-size: 13px; font-weight: 500; line-height: 1.4; }
  .pp-does i { display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 9px; background: #fff; border: 1px solid #E3E6EB; color: #374151; font-style: normal; font-size: 13px; font-weight: 700; }
  @keyframes pp-in { from { opacity: 0 } }
  @keyframes pp-up { from { opacity: 0; transform: translateY(14px) scale(.985) } }
  @media (max-height: 640px) { .pp-art { flex-basis: 84px } .pp-name { padding: 8px 12px } .pp-about .pp-art { height: 110px } }
  @media (max-width: 1000px), (hover: none) {
    .pp { height: auto; }
    .pp-body { grid-template-columns: minmax(0, 1fr); }
    .pp-side { display: none; }
    .pp-line { display: block; }
  }
  @media (max-width: 760px) {
    .pp-back { padding: 0; }
    .pp { height: 100%; border-radius: 0; }
    .pp-head { padding-left: 14px; }
    .pp-kinds { display: block; padding: 12px 14px 24px; }
    .pp-kinds section { margin-bottom: 16px; }
    .pp-row { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
  }
  @media (prefers-reduced-motion: reduce) { .pp-back, .pp, .pp-about { animation: none } .pp-card { transition: none } .pp-card:hover { transform: none } }
`

/** As few cards side by side as give no more than two rows of them; with too many kinds for that: none */
const columnsFor = (groups: { types: PollKind[] }[]) => [1, 2, 3, 4].find(cols => {
  let rows = 1, used = 0
  for (const { types } of groups) {
    const wide = Math.min(cols, types.length)
    if (used + wide > cols) { rows++; used = 0 }
    used += wide
    rows += Math.ceil(types.length / cols) - 1
  }
  return rows <= 2
})

const Does = ({ icon, what, children }: { icon: React.ReactNode; what?: string; children: React.ReactNode }) => (
  <div className="pp-does"><i>{icon}</i><span>{what && <small>{what}</small>}{children}</span></div>
)

export default function PollPicker({ place, kinds, onPick, onClose }: {
  /** "Slide 3", "Page 3", "3:20" */
  place: string
  /** The ones to choose from */
  kinds: PollKind[]
  onPick: (kind: PollKind) => void
  onClose: () => void
}) {
  const [at, setAt] = useState<PollKind | null>(null) // the card pointed at last
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation() // not a key for the viewer behind
    if (e.key === "Escape") { onClose(); return }
    if (!/^Arrow/.test(e.key)) return
    e.preventDefault()
    const cards = [...box.current!.querySelectorAll<HTMLElement>(".pp-card")]
    const from = cards.indexOf(document.activeElement as HTMLElement)
    if (from < 0) { cards[0]?.focus(); return }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { cards[from + (e.key === "ArrowRight" ? 1 : -1)]?.focus(); return }
    // Up or down: the nearest card of the nearest row there
    const way = e.key === "ArrowDown" ? 1 : -1
    const at = cards[from].getBoundingClientRect()
    const far = (c: HTMLElement) => { const r = c.getBoundingClientRect(); return { c, y: Math.round((way * (r.top - at.top)) / 20), x: Math.abs(r.left - at.left) } }
    cards.map(far).filter(d => d.y > 0).sort((a, b) => a.y - b.y || a.x - b.x)[0]?.c.focus()
  }
  const groups = pollGroupsOf(kinds)
  const few = columnsFor(groups), cols = few || 4
  const kind = at && POLL_KINDS[at]
  const about = at && ABOUT_POLL[at]
  return (
    <div className="pp-back" onClick={blinkOutside} onContextMenu={e => e.preventDefault()}>
      <style>{CSS + POLL_ART_CSS}</style>
      <div ref={box} className="pp" style={{ maxWidth: 306 + cols * (cols < 4 ? 250 : 206) }} role="dialog" aria-modal="true" aria-label="Create a poll" tabIndex={-1} onKeyDown={onKey}>
        <div className="pp-head">
          <span className="pp-logo"><BarChart3 size={20} strokeWidth={2.4} /></span>
          <div>
            <h2>Create a poll <span>{place}</span></h2>
            <p>What do you want from your class? Students scan a QR code and answer on their phones, without signing in.</p>
          </div>
          <button type="button" className="pp-x" data-modal-close onClick={onClose} aria-label="Close"><X size={19} /></button>
        </div>
        <div className="pp-body">
          <div className={`pp-kinds ${few ? "pp-few" : ""}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {groups.map(({ group, types }) => (
              <section key={group} aria-label={group} style={{ gridColumn: `span ${Math.min(cols, types.length)}` }}>
                <h3>{group}</h3>
                <div className="pp-row" style={{ gridTemplateColumns: `repeat(${Math.min(cols, types.length)}, minmax(0, 1fr))` }}>
                  {types.map(k => {
                    const { label, icon: Icon, colour } = POLL_KINDS[k]
                    return (
                      <button key={k} type="button" className="pp-card pa-hover" style={{ "--c": colour } as React.CSSProperties} aria-label={`${label}. ${ABOUT_POLL[k].use}`}
                        onMouseEnter={() => setAt(k)} onFocus={() => setAt(k)} onClick={() => onPick(k)}>
                        <span className="pp-art"><PollArt kind={k} /></span>
                        <span className="pp-name"><Icon size={17} color={colour} strokeWidth={2.3} />{label}</span>
                        <span className="pp-line">{ABOUT_POLL[k].line}</span>
                      </button>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
          <aside className="pp-side" aria-hidden="true">
            {kind && about ? (
              <div key={at} className="pp-about pa-play" style={{ "--c": kind.colour } as React.CSSProperties}>
                <div className="pp-art"><PollArt kind={at} /></div>
                <h3><kind.icon size={20} color={kind.colour} strokeWidth={2.3} />{kind.label}</h3>
                <p>{about.use}</p>
                <div className="pp-ask"><small>For example</small>{about.ask}</div>
                <Does icon={<Smartphone size={16} />} what="Students">{about.students}</Does>
                <Does icon={<Presentation size={16} />} what="Your screen">{about.screen}</Does>
                {!isAsk(at) && <Does icon={<KeyRound size={16} />} what="Right answer">Up to you. If you set one, you decide when to show it</Does>}
              </div>
            ) : (
              <div className="pp-about pa-play" style={{ "--c": "#F27757" } as React.CSSProperties}>
                <div className="pp-art"><PollArt kind="poll" /></div>
                <h3>How it works</h3>
                <Does icon="1">Choose a kind and type your question</Does>
                <Does icon="2">In class it opens with a QR code beside it</Does>
                <Does icon="3">Students answer on their phones, and you see it live</Does>
                <p style={{ paddingTop: 10, borderTop: "1px solid #E3E6EB", color: "#4B5563" }}>Point at a card to see what it is for.</p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  )
}
