"use client"

// The answer part of the Create MCQ and Create Poll form (FileMCQAnnotationForm.tsx):
// the type of the question, and what each type asks the trainer for, as in the MCQ
// exercise's form. A poll has a few kinds more (poll/pollKinds.ts), and may leave its
// right answer out: it can also ask for an opinion.
import React, { useEffect, useRef, useState } from "react"
import { AlertCircle, Check, ChevronDown, ChevronUp, Equal, Image as ImageIcon, Plus, Presentation, Smartphone, X, type LucideIcon } from "lucide-react"
import { answerSide, isChoice, isText } from "@/app/lms/pages/courses/coursesdetailedview/components/quiz/mcqTypes"
import { isAsk, POLL_KINDS, pollKindOf, type AskKind, type PollKind } from "@/app/lms/pages/courses/coursesdetailedview/components/poll/pollKinds"
import { ABOUT_POLL } from "@/app/lms/pages/courses/coursesdetailedview/components/poll/PollPicker"
import { PollArt } from "@/app/lms/pages/courses/coursesdetailedview/components/poll/PollArt"

export interface MCQOpt {
  text: string
  isCorrect: boolean
  imageUrl?: string
}

/** What the trainer has filled in. What another type asks for stays while the type is switched. */
export interface AnswerForm {
  type: PollKind
  opts: MCQOpt[]
  truth: boolean | null
  expected: string
  number: string
  tolerance: string
  pairs: { left: string; right: string }[]
  items: string[]
  /** A poll's items: typed in the right order, not only to be ranked */
  rightOrder: boolean
}

const MOST = 26 // options, pairs, items: A to Z
const noPair = { left: "", right: "" }
const boxes = (opts: MCQOpt[], n: number): MCQOpt[] => [...opts, ...Array.from({ length: Math.max(0, n - opts.length) }, () => ({ text: "", isCorrect: false }))]

export const newAnswers = (type: PollKind = "multiple_choice"): AnswerForm => ({
  type, opts: boxes([], 4), truth: null, expected: "", number: "", tolerance: "", pairs: [noPair, noPair, noPair], items: ["", "", ""], rightOrder: false,
})

/** A saved question's answers, back in the form. */
export function readAnswers(q: any, poll: boolean): AnswerForm {
  const inner = q?.mcqQuestion || q
  const side = answerSide(inner)
  const opts = side.options.map(o => ({ text: o.text, isCorrect: o.correct, imageUrl: o.image }))
  const form = newAnswers(poll ? pollKindOf(q) : side.type)
  if (isAsk(form.type)) return form
  if (side.type === "true_false") {
    const right = side.options.find(o => o.correct)
    return { ...form, truth: right ? right.text.trim().toLowerCase() === "true" : poll ? null : false }
  }
  return {
    ...form,
    ...(isChoice(side.type) && { opts: boxes(opts, 2) }),
    ...(side.pairs?.length && { pairs: side.pairs }),
    ...(side.items?.length && { items: side.items, rightOrder: !!inner?.rightOrder }),
    expected: side.expected || "",
    number: typeof side.number === "number" ? String(side.number) : "",
    tolerance: side.tolerance ? String(side.tolerance) : "",
  }
}

// Boxes and rows left empty are not part of the question
const filledOpts = (a: AnswerForm) => a.opts.filter(o => o.text.trim() || (a.type !== "dropdown" && o.imageUrl))
const filledPairs = (a: AnswerForm) => a.pairs.map(p => ({ left: p.left.trim(), right: p.right.trim() })).filter(p => p.left || p.right)
const filledItems = (a: AnswerForm) => a.items.map(t => t.trim()).filter(Boolean)
const isNumber = (s: string) => s.trim() !== "" && Number.isFinite(Number(s))

/** What is still missing before it can be saved; "" = nothing. A poll needs no right answer. */
export function answersMissing(a: AnswerForm, poll = false): string {
  if (a.type === "true_false") return a.truth === null && !poll ? "Select True or False." : ""
  if (isChoice(a.type)) {
    const opts = filledOpts(a)
    if (opts.length < 2) return "At least 2 options are required."
    return poll || opts.some(o => o.isCorrect) ? "" : a.type === "multiple_select" ? "Please mark the correct answers via Set Answer Key." : "Please mark one correct answer via Set Answer Key."
  }
  if (a.type === "matching") {
    const pairs = filledPairs(a)
    return pairs.length < 2 ? "At least 2 matching pairs are required." : pairs.some(p => !p.left || !p.right) ? "Fill both sides of every matching pair." : ""
  }
  if (a.type === "ordering") return filledItems(a).length < 2 ? "At least 2 items to put in order are required." : ""
  if (a.type === "numeric") return poll || isNumber(a.number) ? "" : "Enter a numeric answer."
  return "" // the expected answer to a text question may be left out
}

/** As /file-mcq-add and /file-mcq-update take it, and a poll of the same type. */
export function answersToSend(a: AnswerForm) {
  const mcqQuestionType = a.type
  if (a.type === "true_false") return { mcqQuestionType, trueFalseAnswer: a.truth }
  if (isChoice(a.type)) {
    const options = filledOpts(a).map(o => ({ text: o.text, isCorrect: o.isCorrect, ...(o.imageUrl && a.type !== "dropdown" ? { imageUrl: o.imageUrl } : {}) }))
    return { mcqQuestionType, mcqQuestionOptions: options, mcqQuestionCorrectAnswers: options.filter(o => o.isCorrect).map(o => o.text) }
  }
  if (a.type === "matching") return { mcqQuestionType, matchingPairs: filledPairs(a) }
  if (a.type === "ordering") return { mcqQuestionType, orderingItems: filledItems(a).map((text, i) => ({ text, order: i + 1 })), rightOrder: a.rightOrder }
  if (a.type === "numeric") return { mcqQuestionType, numericAnswer: isNumber(a.number) ? Number(a.number) : null, numericTolerance: isNumber(a.tolerance) ? Math.abs(Number(a.tolerance)) : null }
  return { mcqQuestionType, shortAnswer: a.expected.trim(), ...(a.type === "essay" ? { essayAnswer: a.expected.trim() } : {}) }
}

/** The answers as another type has them: the options stay, with one right answer where only one is allowed. */
export function withType(a: AnswerForm, type: PollKind): AnswerForm {
  const first = a.opts.findIndex(o => o.isCorrect)
  return { ...a, type, opts: type === "multiple_select" ? a.opts : a.opts.map((o, i) => (o.isCorrect && i !== first ? { ...o, isCorrect: false } : o)) }
}

const font: React.CSSProperties = { fontFamily: "var(--lms-font)" }

/** In the form's toolbar: which type the question is, and a menu to switch it. */
export function TypeMenu<T extends string>({ name, type, kinds, groups, about, onChange }: {
  /** "Question type", "Poll type" */
  name: string
  type: T
  kinds: Record<T, { label: string; icon: LucideIcon; colour: string }>
  groups: { group: string; types: T[] }[]
  /** What a type is for, shown on pointing at it */
  about?: Record<T, { use: string }>
  onChange: (t: T) => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener("mousedown", away)
    box.current?.querySelector<HTMLElement>("[aria-checked='true']")?.focus()
    return () => document.removeEventListener("mousedown", away)
  }, [open])
  const shut = () => { setOpen(false); box.current?.querySelector<HTMLElement>("button")?.focus() }
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) return
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); shut() }
    if (e.key === "Tab") setOpen(false)
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
    e.preventDefault()
    const all = [...box.current!.querySelectorAll<HTMLElement>("[role='menuitemradio']")]
    all[(all.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus()
  }
  const now = kinds[type]
  return (
    <div ref={box} className="relative flex items-center gap-2 flex-shrink-0" onKeyDown={onKey}>
      <span className="max-sm:hidden" style={{ ...font, fontSize: 12.5, fontWeight: 500, color: "var(--lms-text-sec)" }}>{name}</span>
      <button type="button" className="lms-diff-underline-btn has-value" aria-haspopup="menu" aria-expanded={open} aria-label={`${name}: ${now.label}. Change it`}
        onClick={() => setOpen(v => !v)} style={{ minWidth: 150, padding: "6px 26px 6px 2px", borderBottomColor: open ? "var(--lms-orange)" : undefined }}>
        <now.icon style={{ width: 14, height: 14, color: now.colour }} />
        {now.label}
        <ChevronDown style={{ position: "absolute", right: 4, top: "50%", width: 14, height: 14, marginTop: -7, color: "var(--lms-text-sec)", transform: open ? "rotate(180deg)" : undefined, transition: "transform .15s" }} />
      </button>
      {open && (
        <div className="lms-diff-dropdown" role="menu" aria-label={name} style={{ minWidth: 210, maxHeight: "calc(100vh - 120px)", overflowY: "auto" }}>
          {groups.map(({ group, types }) => (
            <div key={group} role="group" aria-label={group}>
              <div style={{ ...font, fontSize: 10.5, fontWeight: 700, color: "var(--lms-text-sec)", textTransform: "uppercase", letterSpacing: "0.07em", padding: "8px 14px 3px" }}>{group}</div>
              {types.map(t => {
                const { label, icon: Icon, colour } = kinds[t]
                return (
                  <button key={t} type="button" role="menuitemradio" aria-checked={t === type} title={about?.[t].use} className="lms-diff-dropdown-item w-full text-left focus:bg-[#f7f7fb] focus:outline-none"
                    style={{ fontWeight: t === type ? 700 : 500 }} onClick={() => { onChange(t); shut() }}>
                    <Icon style={{ width: 14, height: 14, color: colour }} />
                    {label}
                    {t === type && <Check style={{ width: 13, height: 13, color: "var(--lms-orange)", marginLeft: "auto" }} strokeWidth={3} />}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Right: a filled circle, or a ticked square where several may be right */
function Mark({ on, square }: { on: boolean; square?: boolean }) {
  return (
    <span className={`w-4 h-4 border-2 flex items-center justify-center flex-shrink-0 ${square ? "rounded-[4px]" : "rounded-full"}`}
      style={{ borderColor: on ? "var(--lms-success)" : "var(--lms-border-hover)", background: on ? "var(--lms-success)" : "transparent" }}>
      {on && (square ? <Check className="h-2.5 w-2.5 text-white" strokeWidth={4} /> : <span className="w-1.5 h-1.5 rounded-full bg-white" />)}
    </span>
  )
}

/** Under the rows it adds to; the cursor goes into the new one. */
const AddRow = ({ children, onClick }: { children: string; onClick: () => void }) => (
  <button type="button" onClick={e => { const rows = e.currentTarget.previousElementSibling; onClick(); setTimeout(() => rows?.lastElementChild?.querySelector("input")?.focus()) }} className="mt-3 flex items-center gap-1" style={{ ...font, fontSize: 13.5, fontWeight: 600, color: "#c2410c", background: "none", border: "none", cursor: "pointer" }}>
    <Plus className="h-3.5 w-3.5" />{children}
  </button>
)
const RemoveRow = ({ what, onClick }: { what: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} title="Remove" aria-label={`Remove ${what}`} className="p-1 rounded-md transition-colors hover:bg-red-50 flex-shrink-0">
    <X className="h-3.5 w-3.5" style={{ color: "var(--lms-text-muted)" }} />
  </button>
)
const lineInput = "flex-1 min-w-0 outline-none bg-transparent pb-1 border-b-[1.5px] border-[color:var(--lms-border)] focus:border-[color:var(--lms-orange)] transition-colors placeholder:text-[color:var(--lms-text-muted)]"
const lineStyle: React.CSSProperties = { ...font, fontSize: 14, fontWeight: 500, color: "var(--lms-text-main)" }
const boxed: React.CSSProperties = { ...font, fontSize: 14, fontWeight: 500, lineHeight: 1.6, color: "var(--lms-text-main)", border: "1.5px solid var(--lms-border)", borderRadius: "var(--lms-radius-md)", padding: "10px 12px" }
const small: React.CSSProperties = { ...font, fontSize: 12.5, lineHeight: 1.55, color: "var(--lms-text-sec)" }

/** A poll that only asks: nothing to fill in but its question. So what comes of it. */
function AskFields({ kind }: { kind: AskKind }) {
  const { icon: Icon, colour } = POLL_KINDS[kind]
  const { use, students, screen } = ABOUT_POLL[kind]
  return (
    <div className="px-5 py-3">
      <div className="flex flex-wrap items-center gap-5 rounded-xl p-4" style={{ maxWidth: 620, background: "var(--lms-bg-surface)" }}>
        <div className="flex-shrink-0 rounded-lg bg-white p-2" style={{ width: 172, height: 96, color: colour }}><PollArt kind={kind} /></div>
        <div className="min-w-[220px] flex-1 space-y-1.5" style={{ ...font, fontSize: 13, lineHeight: 1.5, color: "var(--lms-text-main)" }}>
          {([[Icon, use], [Smartphone, `Students: ${students}`], [Presentation, `Your screen: ${screen}`]] as const).map(([I, text], i) => (
            <p key={i} className="flex items-start gap-2"><I className="h-4 w-4 flex-shrink-0" style={{ marginTop: 2, color: i ? "var(--lms-text-sec)" : colour }} />{text}</p>
          ))}
        </div>
      </div>
    </div>
  )
}

export function McqAnswerFields({ value, onChange, poll, tried, onImage }: {
  value: AnswerForm
  onChange: (change: Partial<AnswerForm>) => void
  poll: boolean
  /** Save was pressed: what is missing is marked */
  tried: boolean
  /** Asks for a picture for this option */
  onImage: (option: number) => void
}) {
  const { type } = value
  const missing = tried ? answersMissing(value, poll) : ""
  const warning = missing && (
    <p className="mb-2 flex items-center gap-1.5 text-xs" style={{ ...font, color: "var(--lms-danger)" }}><AlertCircle className="h-3 w-3 flex-shrink-0" />{missing}</p>
  )
  const swap = <T,>(list: T[], i: number, by: T): T[] => list.map((x, n) => (n === i ? by : x))

  if (isAsk(type)) return <AskFields kind={type} />

  if (type === "true_false") {
    return (
      <div className="px-5 py-3" role="radiogroup" aria-label="Correct answer">
        <p className="lms-section-label" style={{ color: "var(--lms-text-sec)" }}>Correct answer{poll && " (optional)"}</p>
        {warning}
        <div className="space-y-1.5" style={{ maxWidth: 420 }}>
          {[true, false].map(v => {
            const on = value.truth === v
            return (
              <button key={String(v)} type="button" role="radio" aria-checked={on} onClick={() => onChange({ truth: poll && on ? null : v })} className={`lms-ak-option-btn ${on ? "correct" : "neutral"}`}>
                <Mark on={on} />
                <span className="flex-1 font-semibold">{v ? "True" : "False"}</span>
                {on && <span style={{ fontSize: 11.5, fontWeight: 700 }}>Correct answer</span>}
              </button>
            )
          })}
        </div>
        {poll ? <p className="mt-2" style={small}>{value.truth === null ? "Set it if there is one, or leave it open to ask for an opinion." : "You decide in class when to show it. Click it again to have none."}</p>
          : value.truth === null && !missing && <p className="mt-2" style={small}>Click the one that is right.</p>}
      </div>
    )
  }

  if (isText(type)) {
    return (
      <div className="px-5 py-3">
        <label className="lms-section-label block" htmlFor="mcq-expected" style={{ color: "var(--lms-text-sec)" }}>Expected answer (optional)</label>
        {type === "essay"
          ? <textarea id="mcq-expected" rows={5} value={value.expected} onChange={e => onChange({ expected: e.target.value })} placeholder="Type the expected answer here…" className="w-full outline-none focus:border-[color:var(--lms-orange)]" style={{ ...boxed, resize: "vertical" }} />
          : <input id="mcq-expected" type="text" value={value.expected} onChange={e => onChange({ expected: e.target.value })} placeholder="Type the expected answer here…" className="w-full outline-none focus:border-[color:var(--lms-orange)]" style={boxed} />}
        <p className="mt-2" style={small}>
          {poll ? value.expected.trim()
            ? "You decide in class when to show it, with how many had it: the same, or at least 70% of its key words."
            : "Set it if there is one. Every answer comes up on your screen as a card."
          : value.expected.trim()
            ? "A student's answer is right when it says this, or has at least 70% of its key words. Capital letters don't matter."
            : "Without an expected answer nothing is marked right or wrong: you read the answers in Live MCQ and in the report."}
        </p>
      </div>
    )
  }

  if (type === "matching") {
    return (
      <div className="px-5 py-3">
        <p className="lms-section-label" style={{ color: "var(--lms-text-sec)" }}>Matching pairs</p>
        {warning}
        <div className="space-y-3">
          {value.pairs.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-md text-[11px] font-bold flex items-center justify-center flex-shrink-0" style={{ ...font, background: "#eef2ff", color: "#4338ca" }}>{i + 1}</span>
              <input type="text" value={p.left} aria-label={`Left item ${i + 1}`} placeholder="Left item…" onChange={e => onChange({ pairs: swap(value.pairs, i, { ...p, left: e.target.value }) })} className={lineInput} style={lineStyle} />
              <Equal className="h-3.5 w-3.5 flex-shrink-0" style={{ color: "var(--lms-text-muted)" }} aria-hidden="true" />
              <input type="text" value={p.right} aria-label={`Right item ${i + 1}`} placeholder="Right item…" onChange={e => onChange({ pairs: swap(value.pairs, i, { ...p, right: e.target.value }) })} className={lineInput} style={lineStyle} />
              {value.pairs.length > 2 && <RemoveRow what={`pair ${i + 1}`} onClick={() => onChange({ pairs: value.pairs.filter((_, n) => n !== i) })} />}
            </div>
          ))}
        </div>
        {value.pairs.length < MOST && <AddRow onClick={() => onChange({ pairs: [...value.pairs, noPair] })}>Add pair</AddRow>}
        <p className="mt-2" style={small}>Students get the right side mixed up and put each one back to its left item.{poll && " You decide in class when to show the right pairs."}</p>
      </div>
    )
  }

  if (type === "ordering") {
    const move = (i: number, by: number) => {
      const items = [...value.items]
      ;[items[i], items[i + by]] = [items[i + by], items[i]]
      onChange({ items })
    }
    return (
      <div className="px-5 py-3">
        <p className="lms-section-label" style={{ color: "var(--lms-text-sec)" }}>{poll ? "Items to put in order" : "Correct order (top = first)"}</p>
        {warning}
        <div className="space-y-2.5">
          {value.items.map((t, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="flex flex-col flex-shrink-0">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move item ${i + 1} up`} className="p-0.5 rounded disabled:opacity-25 transition-colors hover:bg-slate-100"><ChevronUp className="h-3.5 w-3.5" style={{ color: "var(--lms-text-sec)" }} /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === value.items.length - 1} aria-label={`Move item ${i + 1} down`} className="p-0.5 rounded disabled:opacity-25 transition-colors hover:bg-slate-100"><ChevronDown className="h-3.5 w-3.5" style={{ color: "var(--lms-text-sec)" }} /></button>
              </div>
              <span className="w-6 h-6 rounded-md text-[11px] font-bold flex items-center justify-center flex-shrink-0" style={{ ...font, background: "#ecfeff", color: "#0e7490" }}>{i + 1}</span>
              <input type="text" value={t} aria-label={`Item ${i + 1}`} placeholder={`Item ${i + 1}…`} onChange={e => onChange({ items: swap(value.items, i, e.target.value) })} className={lineInput} style={lineStyle} />
              {value.items.length > 2 && <RemoveRow what={`item ${i + 1}`} onClick={() => onChange({ items: value.items.filter((_, n) => n !== i) })} />}
            </div>
          ))}
        </div>
        {value.items.length < MOST && <AddRow onClick={() => onChange({ items: [...value.items, ""] })}>Add item</AddRow>}
        {poll && (
          <label className="mt-4 flex w-fit cursor-pointer items-center gap-2" style={{ ...font, fontSize: 13.5, fontWeight: 500, color: "var(--lms-text-main)" }}>
            <input type="checkbox" checked={value.rightOrder} onChange={e => onChange({ rightOrder: e.target.checked })} style={{ width: 15, height: 15, cursor: "pointer" }} />
            The order above is the right one
          </label>
        )}
        <p className="mt-2" style={small}>
          {!poll ? "Students get the items mixed up and put them in this order."
            : value.rightOrder ? "Students get the items mixed up. You decide in class when to show the right order."
            : "Students get the items mixed up and rank them as they like. Your screen shows the ranking of the whole class."}
        </p>
      </div>
    )
  }

  if (type === "numeric") {
    const answer = Number(value.number), by = Math.abs(Number(value.tolerance))
    const show = (n: number) => String(Number(n.toFixed(6)))
    return (
      <div className="px-5 py-3">
        {warning}
        <div className="flex flex-wrap gap-6" style={{ maxWidth: 520 }}>
          {([["number", poll ? "Correct answer (optional)" : "Correct answer"], ["tolerance", "Tolerance (±, optional)"]] as const).map(([key, label]) => (
            <div key={key} className="flex flex-1 flex-col" style={{ minWidth: 180 }}>
              <label className="lms-section-label" htmlFor={`mcq-${key}`} style={{ color: "var(--lms-text-sec)", marginBottom: 4 }}>{label}</label>
              <input id={`mcq-${key}`} type="number" step="any" value={value[key]} placeholder="0" onWheel={e => e.currentTarget.blur()} onChange={e => onChange({ [key]: e.target.value })} className={lineInput} style={{ ...lineStyle, fontSize: 16 }} />
            </div>
          ))}
        </div>
        <p className="mt-3" style={small}>
          {isNumber(value.number) && by > 0
            ? <>Accepted: <b style={{ color: "var(--lms-text-main)" }}>{show(answer - by)}</b> to <b style={{ color: "var(--lms-text-main)" }}>{show(answer + by)}</b></>
            : poll && !isNumber(value.number) ? "Leave it empty for a guess or a rating. Your screen shows a column for each number, with the average."
            : "With a tolerance, answers close to the number count as right too."}
        </p>
      </div>
    )
  }

  return <Options value={value} onChange={onChange} poll={poll} warning={warning} onImage={onImage} />
}

/** Multiple Choice, Multiple Select, Dropdown. */
function Options({ value, onChange, poll, warning, onImage }: {
  value: AnswerForm
  onChange: (change: Partial<AnswerForm>) => void
  poll: boolean
  warning: React.ReactNode
  onImage: (option: number) => void
}) {
  const [keyOpen, setKeyOpen] = useState(false)
  const { opts } = value
  const several = value.type === "multiple_select"
  const list = value.type === "dropdown"
  const right = opts.filter(o => o.isCorrect).length
  const change = (i: number, by: Partial<MCQOpt>) => onChange({ opts: opts.map((o, n) => (n === i ? { ...o, ...by } : o)) })
  const mark = (i: number) => (several ? change(i, { isCorrect: !opts[i].isCorrect }) : onChange({ opts: opts.map((o, n) => ({ ...o, isCorrect: n === i && !(poll && o.isCorrect) })) }))
  const name = (i: number) => (list ? `Option ${i + 1}` : `Option ${String.fromCharCode(65 + i)}`)

  if (keyOpen) {
    return (
      <div className="px-5 py-3">
        <p style={{ fontSize: 13.5, color: "var(--lms-text-sec)", fontFamily: "var(--lms-font)", marginBottom: 10, paddingLeft: 2 }}>
          Select the correct answer{several ? "s" : ""} below, then click <strong style={{ color: "var(--lms-success)" }}>Done</strong>.
        </p>
        <div className="space-y-1.5" role={several ? "group" : "radiogroup"} aria-label="Correct answer">
          {opts.map((opt, i) => (
            <button key={i} type="button" onClick={() => mark(i)} role={several ? "checkbox" : "radio"} aria-checked={opt.isCorrect} className={`lms-ak-option-btn ${opt.isCorrect ? "correct" : "neutral"}`}>
              {list && <span className="w-5 flex-shrink-0 font-semibold" style={{ color: opt.isCorrect ? "var(--lms-success)" : "var(--lms-text-sec)" }}>{i + 1}.</span>}
              <Mark on={opt.isCorrect} square={several} />
              {opt.imageUrl && !list && <img src={opt.imageUrl} alt="" className="h-8 w-8 object-cover rounded flex-shrink-0" style={{ border: "1.5px solid var(--lms-border)" }} />}
              <span className={`flex-1 ${opt.isCorrect ? "font-semibold" : ""} ${!opt.text.trim() ? "italic" : ""}`} style={{ color: !opt.text.trim() ? "var(--lms-text-muted)" : undefined }}>
                {opt.text.trim() ? opt.text : name(i)}
              </span>
              {opt.isCorrect && <Check className="h-4 w-4 flex-shrink-0" style={{ color: "var(--lms-success)" }} strokeWidth={2.5} />}
            </button>
          ))}
        </div>
        <div className="mt-4 flex justify-center">
          <button type="button" onClick={() => setKeyOpen(false)} className="lms-ak-done-btn">Done</button>
        </div>
      </div>
    )
  }
  return (
    <div className="px-5 py-3">
      {warning}
      <div className="space-y-0">
        {opts.map((opt, i) => (
          <div key={i} className="group/opt">
            {opt.imageUrl && !list && (
              <div className="mb-1 ml-8">
                <div className="relative inline-block">
                  <img src={opt.imageUrl} alt={name(i)} className="max-h-48 object-contain rounded-lg" style={{ border: "1.5px solid var(--lms-border)", maxWidth: "60%" }} />
                  <button type="button" onClick={() => change(i, { imageUrl: "" })} aria-label={`Remove the picture of ${name(i)}`} className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center"
                    style={{ background: "rgba(0,0,0,0.55)", border: "none", cursor: "pointer", color: "white" }}>
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            )}
            <div className="lms-option-row relative" onClick={e => { if (!(e.target as HTMLElement).closest("input, button")) e.currentTarget.querySelector("input")?.focus() }}>
              {list ? <span className="w-5 flex-shrink-0 text-right" style={{ ...font, fontSize: 12.5, fontWeight: 600, color: "var(--lms-text-sec)" }}>{i + 1}.</span> : <Mark on={opt.isCorrect} square={several} />}
              <div className="flex-1 min-w-0 flex items-center">
                <input type="text" value={opt.text} onChange={e => change(i, { text: e.target.value })} placeholder={name(i)} className="lms-option-input min-w-0 outline-none bg-transparent"
                  style={{ width: opt.text ? `${opt.text.length + 1}ch` : "100%", maxWidth: "100%" }} />
                {opt.isCorrect && (
                  <span className="flex items-center gap-1 ml-2 flex-shrink-0 px-2 py-0.5 rounded-full" style={{ background: "var(--lms-success-bg)", border: "1.5px solid var(--lms-success-bdr)" }}>
                    <Check className="h-4 w-4" style={{ color: "var(--lms-success)" }} strokeWidth={3} />
                    <span style={{ ...font, fontSize: 11, fontWeight: 700, color: "var(--lms-success)", whiteSpace: "nowrap" }}>Marked as correct answer</span>
                  </span>
                )}
                <div className="flex-1" />
              </div>
              <div className="flex items-center gap-1 flex-shrink-0 opacity-100 lg:opacity-0 lg:group-hover/opt:opacity-100 focus-within:!opacity-100 transition-opacity">
                {!list && (
                  <button type="button" className="cursor-pointer p-1 rounded-md transition-colors hover:bg-slate-100" title={opt.imageUrl ? "Change image" : "Add image"} onClick={() => onImage(i)}>
                    <ImageIcon className="h-3.5 w-3.5" style={{ color: opt.imageUrl ? "var(--lms-info)" : "var(--lms-text-muted)" }} />
                  </button>
                )}
                {opts.length > 2 && <RemoveRow what={name(i)} onClick={() => onChange({ opts: opts.filter((_, n) => n !== i) })} />}
              </div>
            </div>
          </div>
        ))}
      </div>
      {opts.length < MOST && <AddRow onClick={() => onChange({ opts: [...opts, { text: "", isCorrect: false }] })}>Add option</AddRow>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className="lms-answer-key-btn" onClick={() => setKeyOpen(true)}>
          <div className="lms-answer-key-checkbox">{right > 0 && <Check className="h-2.5 w-2.5" style={{ color: "var(--lms-info)" }} />}</div>
          {right ? "Change Answer Key" : poll ? "Set Answer Key (optional)" : "Set Answer Key"}
        </button>
        {several && right > 0 && <span style={small}>({right} correct answer{right > 1 ? "s" : ""})</span>}
      </div>
    </div>
  )
}
