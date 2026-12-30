"use client"

// "Create Poll" on a slide, page or moment of a video, once its kind is chosen
// (PollPicker.tsx): a window with the question and its options on the left, and on the
// right what the students will get on their phones (PhoneAnswer.tsx, the same card).
// A place can have several questions; they are stored together (slidePolls.ts).
import React, { useRef, useState } from "react"
import { ChartNoAxesColumn, Check, ChevronDown, CircleX, Eye, GripVertical, Image as ImageIcon, Loader2, Plus, Presentation, Trash2, X } from "lucide-react"
import { ImageUploadModal } from "@/app/lms/component/FileMCQAnnotationForm"
import { answersMissing, answersToSend, MOST, newAnswers, readAnswers, withType, type AnswerForm, type MCQOpt } from "@/app/lms/component/McqAnswerFields"
import { blinkBox, blinkOutside } from "@/app/lms/shared/ui/useModalBlink"
import { mcqText } from "../mcqText"
import { PollVote } from "./PhoneAnswer"
import { isAsk, POLL_KINDS, pollGroupsOf, type PollKind } from "./pollKinds"
import PollPicker from "./PollPicker"
import type { PollPublic, PollRoom } from "./pollRoom"

const CSS = `
  .pf-back { position: fixed; inset: 0; z-index: 50010; display: flex; align-items: center; justify-content: center; padding: 14px; background: rgba(40,30,26,.5); animation: pf-in .18s ease-out; }
  .pf { --line: #E7E3E2; --edge: #CFC6C1; --soft: #6B625D; --main: #C2513A;
    display: flex; flex-direction: column; width: 100%; max-width: 1180px; height: 740px; max-height: 100%; border-radius: 16px; background: #fff; color: #17120F; box-shadow: 0 24px 70px rgba(40,30,26,.4); overflow: hidden; outline: none; animation: pf-up .28s cubic-bezier(.2,.9,.3,1); }
  .pf :where(button) { font: inherit; cursor: pointer; }
  .pf :is(button, input, textarea, select):focus-visible { outline: 2px solid var(--main); outline-offset: 1px; }
  .pf-head { display: flex; align-items: center; gap: 15px; flex-shrink: 0; padding: 17px 26px 16px 36px; border-bottom: 1px solid var(--line); }
  .pf-logo { display: flex; align-items: center; justify-content: center; width: 50px; height: 50px; flex-shrink: 0; border-radius: 10px; background: #FCE2D9; color: #C64A32; }
  .pf-head h2 { margin: 0; font-size: 21px; font-weight: 700; line-height: 1.3; }
  .pf-head p { display: flex; align-items: center; gap: 8px; margin: 2px 0 0; font-size: 14px; color: #3D3531; }
  .pf-x { display: flex; margin-left: auto; padding: 8px; border: 0; border-radius: 9px; background: none; color: #17120F; }
  .pf-x:hover { background: #F3EFEC; }

  .pf-body { display: grid; grid-template-columns: minmax(0, 55fr) minmax(0, 45fr); flex: 1; min-height: 0; }
  .pf-left { display: flex; flex-direction: column; gap: 17px; min-height: 0; padding: 19px 36px 22px; overflow-y: auto; }
  .pf-left > * { flex-shrink: 0; }
  .pf-label { display: block; margin: 0 0 7px; font-size: 14.5px; font-weight: 600; }
  .pf-box { display: block; width: 100%; min-height: 44px; padding: 10px 14px; border: 1px solid var(--edge); border-radius: 8px; background: #fff; color: inherit; font: inherit; font-size: 14.5px; line-height: 1.5; }
  .pf-box::placeholder { color: #857A74; }
  .pf .pf-box:focus { outline: none; border-color: var(--main); box-shadow: 0 0 0 3px rgba(194,81,58,.15); }
  .pf-box.bad { border-color: #DC2626; }
  textarea.pf-box { resize: none; field-sizing: content; max-height: 190px; }
  .pf-select { position: relative; }
  .pf-select select { appearance: none; padding-right: 42px; text-overflow: ellipsis; cursor: pointer; }
  .pf-select svg { position: absolute; right: 14px; top: 13px; pointer-events: none; }

  .pf-asked { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; font-size: 13.5px; color: var(--soft); }
  .pf-asked button { display: flex; align-items: center; justify-content: center; gap: 5px; min-width: 32px; height: 32px; padding: 0 9px; border: 1px solid var(--edge); border-radius: 8px; background: #fff; color: #17120F; font-size: 13.5px; font-weight: 600; }
  .pf-asked button:hover { border-color: var(--main); }
  .pf-asked button[aria-pressed="true"] { border-color: var(--main); background: var(--main); color: #fff; }
  .pf-asked .pf-del { margin-left: auto; border-color: transparent; color: #B42318; font-weight: 500; }
  .pf-asked .pf-del:hover { border-color: transparent; background: #FDF0EE; }

  .pf-opts { display: flex; flex-direction: column; gap: 9px; }
  .pf-opt { display: flex; align-items: center; gap: 9px; border-radius: 8px; }
  .pf-opt.moving { background: #FBEEE7; box-shadow: 0 0 0 4px #FBEEE7; }
  .pf .pf-grip { display: flex; padding: 9px 1px; border: 0; border-radius: 5px; background: none; color: #A79E98; cursor: grab; touch-action: none; }
  .pf-grip:hover { color: #5B514B; }
  .pf-opt.moving .pf-grip { cursor: grabbing; }
  .pf-in { position: relative; flex: 1; min-width: 0; }
  .pf-in .pf-box { padding-right: 74px; }
  .pf-in > span { position: absolute; right: 7px; top: 7px; display: flex; align-items: center; gap: 5px; }
  .pf-in > span > svg { color: #15803D; }
  .pf-pic { display: flex; padding: 7px; border: 0; border-radius: 7px; background: none; color: #857A74; }
  .pf-pic:hover { background: #F3EFEC; color: #17120F; }
  .pf-shot { position: relative; display: inline-block; margin: 8px 0 0; }
  .pf-shot img { display: block; max-width: 100%; max-height: 110px; border: 1px solid var(--line); border-radius: 8px; }
  .pf-shot button { position: absolute; top: 5px; right: 5px; display: flex; padding: 4px; border: 0; border-radius: 99px; background: rgba(23,18,15,.7); color: #fff; }
  .pf-off { display: flex; flex-shrink: 0; padding: 6px; border: 0; border-radius: 99px; background: none; color: #857A74; }
  .pf-off:hover { background: #FDF0EE; color: #B42318; }
  .pf-add { display: flex; align-items: center; gap: 8px; align-self: flex-start; margin: 3px 0 0; padding: 5px 8px 5px 3px; border: 0; border-radius: 7px; background: none; color: var(--main); font-size: 14.5px; font-weight: 600; }
  .pf-add:hover { background: #FBEEE7; }

  .pf-more { border: 1px solid var(--edge); border-radius: 8px; }
  .pf-more > button { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 44px; padding: 0 16px; border: 0; border-radius: 8px; background: none; color: inherit; font-size: 14.5px; font-weight: 600; text-align: left; }
  .pf-more > button svg { transition: transform .18s; }
  .pf-more > button[aria-expanded="true"] svg { transform: rotate(180deg); }
  .pf-more > div { display: flex; flex-direction: column; gap: 16px; padding: 6px 16px 18px; }
  .pf-more small { font-size: 13px; font-weight: 400; color: var(--soft); }
  .pf-ticks { display: flex; flex-direction: column; gap: 3px; }
  .pf-ticks label { display: flex; align-items: center; gap: 10px; min-height: 32px; font-size: 14.5px; overflow-wrap: anywhere; cursor: pointer; }
  .pf-ticks input { width: 17px; height: 17px; flex-shrink: 0; accent-color: #15803D; }
  .pf .pf-line { min-height: 38px; padding: 0 16px; border: 1px solid var(--edge); border-radius: 8px; background: #fff; color: inherit; font-size: 14px; font-weight: 500; }
  .pf .pf-line:hover { background: #FAF8F6; }

  .pf-right { display: flex; flex-direction: column; gap: 17px; min-height: 0; padding: 22px 36px 24px; border-left: 1px solid var(--line); background: #F3EFEC; overflow-y: auto; }
  .pf-right h3 { display: flex; align-items: center; gap: 11px; margin: 0; font-size: 15.5px; font-weight: 600; }
  .pf-card { flex-shrink: 0; border-radius: 12px; background: #fff; box-shadow: 0 2px 10px rgba(40,30,26,.13); overflow: hidden; }
  .pf-band { display: flex; align-items: flex-end; justify-content: space-between; height: 58px; padding: 0 18px 0 28px; background: #FBEEE7; color: #A8321C; font-size: 17px; font-weight: 600; }
  .pf-band b { align-self: center; font-weight: 600; }
  .pf-phone { padding: 20px 28px 26px; }
  .pf-phone .pv-send:disabled, .pf-phone .pv-send { background: #E3E1E2; color: #5F5854; }

  .pf-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 11px 16px; flex-shrink: 0; padding: 14px 32px 15px 36px; border-top: 1px solid var(--line); }
  .pf-state { display: flex; align-items: center; gap: 9px; margin: 0 auto 0 0; font-size: 14px; color: #3D3531; }
  .pf-state i { width: 9px; height: 9px; flex-shrink: 0; border-radius: 99px; background: #F59309; }
  .pf-state.bad { color: #B42318; font-weight: 500; }
  .pf-state.bad i { background: #DC2626; }
  .pf-state.ok { color: #166534; }
  .pf .pf-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 0 26px; border: 1px solid var(--main); border-radius: 9px; background: #fff; color: #17120F; font-size: 14.5px; font-weight: 600; transition: background .12s; }
  .pf .pf-btn:hover:enabled { background: #FBEEE7; }
  .pf .pf-btn.main { background: var(--main); color: #fff; }
  .pf .pf-btn.main:hover:enabled { background: #A5412C; }
  .pf .pf-btn:disabled { opacity: .6; cursor: default; }
  .pf-spin { animation: pf-spin .8s linear infinite; }
  @keyframes pf-spin { to { transform: rotate(360deg) } }
  @keyframes pf-in { from { opacity: 0 } }
  @keyframes pf-up { from { opacity: 0; transform: translateY(14px) scale(.985) } }

  @media (max-height: 700px) {
    .pf-head { padding-top: 11px; padding-bottom: 10px; }
    .pf-logo { width: 42px; height: 42px; }
    .pf-left, .pf-right { padding-top: 14px; }
    .pf-left { gap: 13px; }
    .pf-foot { padding-top: 10px; padding-bottom: 10px; }
  }
  /* One below the other, in one scroll */
  @media (max-width: 860px) {
    .pf-body { display: block; overflow-y: auto; }
    .pf-left, .pf-right { overflow: visible; padding-left: 22px; padding-right: 22px; }
    .pf-right { border: 0; border-top: 1px solid var(--line); }
    .pf-head { padding-left: 22px; padding-right: 14px; }
    .pf-foot { padding-left: 22px; padding-right: 22px; }
  }
  @media (max-width: 600px) {
    .pf-back { padding: 0; }
    .pf { height: 100%; border-radius: 0; }
    .pf-left, .pf-right, .pf-foot { padding-left: 14px; padding-right: 14px; }
    .pf-phone { padding: 18px 18px 22px; }
    .pf-band { padding-left: 18px; }
    .pf-state { flex-basis: 100%; }
    .pf .pf-btn { flex: 1; padding: 0 10px; }
  }
  @media (prefers-reduced-motion: reduce) { .pf-back, .pf { animation: none } }
`

/** A question while it is being made */
interface Draft {
  title: string
  image: string
  /** The explanation, shown with the right answer */
  why: string
  answers: AnswerForm
}
const blank = (kind: PollKind): Draft => ({ title: "", image: "", why: "", answers: newAnswers(kind) })
const idOf = (q: any): string => String(q?._id || q?.id || "")

/** Stored as HTML, like the MCQs' */
const asHtml = (text: string) => text.trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>")
/** An option as it was typed. Older ones were stored that way, "<p>" and all: only the signs are turned back */
const optionBack = (html: string) => html.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")

function readDraft(q: any): Draft {
  const inner = q.mcqQuestion || q
  const answers = readAnswers(q, true)
  return {
    title: mcqText(inner.questionTitle || inner.mcqQuestionTitle || inner.title || ""),
    image: inner.questionImageUrl || "",
    why: mcqText(inner.explanation || ""),
    answers: { ...answers, opts: answers.opts.map(o => ({ ...o, text: optionBack(o.text) })) },
  }
}

function toStore({ title, image, why, answers }: Draft) {
  const asked = { questionTitle: asHtml(title), questionImageUrl: image }
  return isAsk(answers.type) ? { kind: answers.type, mcqQuestion: asked }
    : { mcqQuestion: { ...asked, explanation: asHtml(why), ...answersToSend({ ...answers, opts: answers.opts.map(o => ({ ...o, text: asHtml(o.text) })) }) } }
}
const same = (a: Draft, b: Draft) => JSON.stringify(toStore(a)) === JSON.stringify(toStore(b))

const nameOf = (i: number) => `Option ${String.fromCharCode(65 + i)}`
const TRUTHS = [true, false]

export default function PollForm({ place, kinds, questions, save, onClose }: {
  /** "Slide 3", "Page 3", "3:20" */
  place: string
  /** The kinds Course Setup has ticked for this type of file */
  kinds: PollKind[]
  /** What this place has already */
  questions: any[]
  /** Stores all questions of the place; answers with them as saved */
  save: (questions: any[]) => Promise<any[]>
  onClose: () => void
}) {
  const [list, setList] = useState<any[]>(questions)
  const [draft, setDraft] = useState<Draft | null>(() => (questions[0] ? readDraft(questions[0]) : null)) // null: no kind chosen yet
  const [openId, setOpenId] = useState(idOf(questions[0])) // "": a new question
  const [picking, setPicking] = useState(!questions.length)
  const [more, setMore] = useState(() => !!draft && hasMore(draft))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [tried, setTried] = useState(false) // Save was pressed: what is missing is marked
  const [picFor, setPicFor] = useState<"question" | number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const asked = useRef<HTMLTextAreaElement>(null)
  const moreBox = useRef<HTMLDivElement>(null)

  const show = (next: Draft, id = "") => { setDraft(next); setOpenId(id); setMore(hasMore(next)); setError(""); setTried(false) }

  if (picking || !draft) {
    return <PollPicker place={place} kinds={kinds} onPick={kind => { show(blank(kind)); setPicking(false) }} onClose={() => (draft ? setPicking(false) : onClose())} />
  }

  const { answers } = draft
  const kind = answers.type as PollKind
  const saved = openId ? list.find(q => idOf(q) === openId) : null
  const unsaved = !same(draft, saved ? readDraft(saved) : blank(kind))
  const change = (by: Partial<Draft>) => { setDraft({ ...draft, ...by }); setError("") }
  const answer = (by: Partial<AnswerForm>) => change({ answers: { ...answers, ...by } })

  const store = async (all: any[]) => {
    setBusy(true)
    setError("")
    try {
      const now = await save(all)
      setList(now)
      return now
    } catch (e: any) {
      setError(e?.message || "Could not save the poll")
      return null
    } finally {
      setBusy(false)
    }
  }
  const onSave = async (another: boolean) => {
    if (busy) return
    setTried(true)
    const missing = !draft.title.trim() ? "Type your question" : answersMissing(answers, true)
    if (missing) {
      setError(missing)
      if (!draft.title.trim()) asked.current?.focus()
      return
    }
    const now = await store(saved ? list.map(q => (q === saved ? { _id: openId, ...toStore(draft) } : q)) : [...list, toStore(draft)])
    if (!now) return
    if (another) {
      show(blank(kind))
      asked.current?.focus()
    } else {
      // It stays open as the saved one it now is: Save again changes it, it doesn't add it twice
      const mine = saved ? now.find(q => idOf(q) === openId) : now[now.length - 1]
      if (mine) { setDraft(readDraft(mine)); setOpenId(idOf(mine)); setTried(false) }
    }
  }
  const onDelete = async () => {
    const now = await store(list.filter(q => q !== saved))
    if (now) show(now[0] ? readDraft(now[0]) : blank(kind), idOf(now[0]))
  }
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation() // not a key for the viewer behind
    if (e.key !== "Escape" || picFor !== null) return
    if (unsaved) blinkBox(box.current) // ✕ asks first
    else onClose()
  }

  const options = answers.opts
  const setOpts = (opts: MCQOpt[]) => answer({ opts })
  const plain = kind === "multiple_choice" || kind === "multiple_select" // with pictures; a dropdown has none

  return (
    <div className="pf-back" onClick={blinkOutside}>
      <style>{CSS}</style>
      <div ref={box} className="pf" role="dialog" aria-modal="true" aria-labelledby="pf-name" tabIndex={-1} onKeyDown={onKey}>
        <header className="pf-head">
          <span className="pf-logo"><ChartNoAxesColumn size={27} strokeWidth={3} /></span>
          <div>
            <h2 id="pf-name">{saved ? "Edit poll" : "Create poll"}</h2>
            <p><Presentation size={17} />{place}</p>
          </div>
          {/* The mark makes ModalCloseGuard ask before what is typed gets lost */}
          <button type="button" className="pf-x" aria-label="Close" title="Close" onClick={onClose} {...(unsaved ? { "data-modal-dismiss": "" } : {})}><X size={23} strokeWidth={2.3} /></button>
        </header>

        <div className="pf-body">
          <div className="pf-left">
            {list.length > 0 && (
              <div className="pf-asked" role="group" aria-label={`Questions at ${place}`}>
                Questions
                {list.map((q, i) => <button key={idOf(q)} type="button" aria-pressed={q === saved} aria-label={`Question ${i + 1}`} title={mcqText(q.mcqQuestion?.questionTitle || "")} disabled={busy} onClick={() => show(readDraft(q), idOf(q))}>{i + 1}</button>)}
                <button type="button" aria-pressed={!saved} disabled={busy} onClick={() => setPicking(true)}><Plus size={15} strokeWidth={2.6} />New</button>
                {saved && <button type="button" className="pf-del" disabled={busy} onClick={onDelete}><Trash2 size={15} />Delete</button>}
              </div>
            )}

            <div>
              <label className="pf-label" htmlFor="pf-kind">Poll type</label>
              <div className="pf-select" style={{ maxWidth: 330 }}>
                <select id="pf-kind" className="pf-box" value={kind} onChange={e => { change({ answers: withType(answers, e.target.value as PollKind) }); setTried(false) }}>
                  {/* A poll made before its kind was unticked keeps it */}
                  {pollGroupsOf([...kinds, kind]).map(g => (
                    <optgroup key={g.group} label={g.group}>{g.types.map(t => <option key={t} value={t}>{POLL_KINDS[t].label}</option>)}</optgroup>
                  ))}
                </select>
                <ChevronDown size={19} />
              </div>
            </div>

            <div>
              <label className="pf-label" htmlFor="pf-ask">Question</label>
              <textarea id="pf-ask" ref={asked} className={`pf-box${tried && !draft.title.trim() ? " bad" : ""}`} rows={1} autoFocus={!saved} placeholder="Type your question" value={draft.title} onChange={e => change({ title: e.target.value })} />
              {draft.image && <Shot url={draft.image} what="the question" onRemove={() => change({ image: "" })} />}
            </div>

            {!isAsk(kind) && (
              <div>
                <span className="pf-label">Answer options</span>
                {kind === "true_false" ? (
                  <div className="pf-opts">
                    {TRUTHS.map(t => <div key={String(t)} className="pf-in"><div className="pf-box">{t ? "True" : "False"}</div>{answers.truth === t && <span style={{ top: 13, right: 14 }}><RightMark /></span>}</div>)}
                  </div>
                ) : (
                  <Options opts={options} onChange={setOpts} onImage={plain ? setPicFor : undefined} bad={tried && !!answersMissing(answers, true)} />
                )}
              </div>
            )}

            <div className="pf-more">
              <button type="button" aria-expanded={more} aria-controls="pf-more" onClick={() => { setMore(!more); if (!more) setTimeout(() => moreBox.current?.scrollIntoView({ block: "nearest" })) }}><ChevronDown size={19} />More settings</button>
              {more && (
                <div id="pf-more" ref={moreBox}>
                  {!isAsk(kind) && <RightAnswer answers={answers} onChange={answer} />}
                  {!isAsk(kind) && (
                    <div>
                      <label className="pf-label" htmlFor="pf-why">Explanation <small>(optional)</small></label>
                      <textarea id="pf-why" className="pf-box" rows={2} placeholder="Shown with the right answer" value={draft.why} onChange={e => change({ why: e.target.value })} />
                    </div>
                  )}
                  <div>
                    <span className="pf-label">Picture <small>(optional)</small></span>
                    <button type="button" className="pf-line" onClick={() => setPicFor("question")}>{draft.image ? "Change picture" : "Add picture"}</button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <section className="pf-right" aria-label="Participant preview">
            <h3><Eye size={21} />Participant preview</h3>
            <Preview draft={draft} place={place} number={saved ? list.indexOf(saved) + 1 : list.length + 1} total={list.length + (saved ? 0 : 1)} />
          </section>
        </div>

        <footer className="pf-foot">
          {error ? <p className="pf-state bad" role="alert"><i />{error}</p>
            : unsaved ? <p className="pf-state"><i />Unsaved changes</p>
            : saved && <p className="pf-state ok" role="status"><Check size={17} strokeWidth={2.8} />Saved</p>}
          {!saved && <button type="button" className="pf-btn" disabled={busy} onClick={() => onSave(true)}>Save &amp; add another</button>}
          <button type="button" className="pf-btn main" disabled={busy} onClick={() => onSave(false)}>{busy && <Loader2 size={17} className="pf-spin" />}{busy ? "Saving…" : saved ? "Save changes" : "Save poll"}</button>
        </footer>
      </div>
      {picFor !== null && (
        <ImageUploadModal onClose={() => setPicFor(null)} onUpload={url => {
          if (picFor === "question") change({ image: url })
          else setOpts(options.map((o, i) => (i === picFor ? { ...o, imageUrl: url } : o)))
          setPicFor(null)
        }} />
      )}
    </div>
  )
}

/** What is under "More settings" is in use */
function hasMore({ image, why, answers }: Draft) {
  return !!(image || why || (answers.type === "true_false" ? answers.truth !== null : answers.opts.some(o => o.isCorrect)))
}

const RightMark = () => <Check size={18} strokeWidth={3} color="#15803D" aria-label="Right answer" />

const Shot = ({ url, what, onRemove }: { url: string; what: string; onRemove: () => void }) => (
  <div><span className="pf-shot"><img src={url} alt="" /><button type="button" aria-label={`Remove the picture of ${what}`} title="Remove" onClick={onRemove}><X size={13} strokeWidth={3} /></button></span></div>
)

function Options({ opts, onChange, onImage, bad }: {
  opts: MCQOpt[]
  onChange: (opts: MCQOpt[]) => void
  /** Asks for a picture for this option; left out: the kind has none */
  onImage?: (i: number) => void
  bad: boolean
}) {
  const [moving, setMoving] = useState<number | null>(null)
  const rows = useRef<HTMLDivElement>(null)
  const put = (i: number, by: Partial<MCQOpt>) => onChange(opts.map((o, n) => (n === i ? { ...o, ...by } : o)))
  const swap = (i: number, to: number) => {
    if (to < 0 || to >= opts.length) return false
    const next = [...opts]
    ;[next[i], next[to]] = [next[to], next[i]]
    onChange(next)
    return true
  }
  // Past the middle of the row next to it, the two change places
  const drag = (e: React.PointerEvent) => {
    if (moving === null) return
    const middle = (i: number) => { const r = rows.current?.children[i]?.getBoundingClientRect(); return r ? r.top + r.height / 2 : NaN }
    const to = e.clientY > middle(moving + 1) ? moving + 1 : e.clientY < middle(moving - 1) ? moving - 1 : moving
    if (to !== moving && swap(moving, to)) setMoving(to)
  }
  const focus = (what: string, i: number) => setTimeout(() => rows.current?.children[i]?.querySelector<HTMLElement>(what)?.focus())
  const pictures = !!onImage
  return (
    <>
      <div ref={rows} className="pf-opts">
        {opts.map((o, i) => (
          <div key={i} className={`pf-opt${moving === i ? " moving" : ""}`}>
            <button type="button" className="pf-grip" aria-label={`Move ${nameOf(i)}: drag it, or use the arrow keys`} title="Drag to move"
              onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); setMoving(i) }}
              onPointerMove={drag} onPointerUp={() => setMoving(null)} onPointerCancel={() => setMoving(null)}
              onKeyDown={e => {
                const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0
                if (!by) return
                e.preventDefault()
                if (swap(i, i + by)) focus(".pf-grip", i + by)
              }}><GripVertical size={19} strokeWidth={2.6} /></button>
            <div className="pf-in">
              <input className={`pf-box${bad && !o.text.trim() && !(pictures && o.imageUrl) ? " bad" : ""}`} type="text" aria-label={nameOf(i)} placeholder={nameOf(i)} value={o.text} onChange={e => put(i, { text: e.target.value })} />
              <span>
                {o.isCorrect && <RightMark />}
                {onImage && <button type="button" className="pf-pic" aria-label={`Picture for ${nameOf(i)}`} title={o.imageUrl ? "Change picture" : "Add picture"} onClick={() => onImage(i)}><ImageIcon size={16} /></button>}
              </span>
              {pictures && o.imageUrl && <Shot url={o.imageUrl} what={nameOf(i)} onRemove={() => put(i, { imageUrl: "" })} />}
            </div>
            <button type="button" className="pf-off" aria-label={`Remove ${nameOf(i)}`} title="Remove" style={opts.length > 2 ? undefined : { visibility: "hidden" }} onClick={() => onChange(opts.filter((_, n) => n !== i))}><CircleX size={20} /></button>
          </div>
        ))}
      </div>
      {opts.length < MOST && <button type="button" className="pf-add" onClick={() => { onChange([...opts, { text: "", isCorrect: false }]); focus("input", opts.length) }}><Plus size={18} strokeWidth={2.6} />Add option</button>}
    </>
  )
}

/** A poll can do without: it may ask for an opinion */
function RightAnswer({ answers, onChange }: { answers: AnswerForm; onChange: (by: Partial<AnswerForm>) => void }) {
  const { type, opts, truth } = answers
  const label = <>Right answer <small>(optional)</small></>
  const textOf = (o: MCQOpt, i: number) => o.text.trim() || nameOf(i)
  if (type === "multiple_select") {
    return (
      <div role="group" aria-label="Right answers">
        <span className="pf-label">Right answers <small>(optional)</small></span>
        <div className="pf-ticks">
          {opts.map((o, i) => <label key={i}><input type="checkbox" checked={o.isCorrect} onChange={() => onChange({ opts: opts.map((x, n) => (n === i ? { ...x, isCorrect: !x.isCorrect } : x)) })} />{textOf(o, i)}</label>)}
        </div>
      </div>
    )
  }
  const yesNo = type === "true_false"
  const now = yesNo ? (truth === null ? -1 : TRUTHS.indexOf(truth)) : opts.findIndex(o => o.isCorrect)
  const pick = (to: number) => onChange(yesNo ? { truth: to < 0 ? null : TRUTHS[to] } : { opts: opts.map((o, i) => ({ ...o, isCorrect: i === to })) })
  return (
    <div>
      <label className="pf-label" htmlFor="pf-right">{label}</label>
      <div className="pf-select">
        <select id="pf-right" className="pf-box" value={now} onChange={e => pick(Number(e.target.value))}>
          <option value={-1}>None</option>
          {yesNo ? TRUTHS.map((t, i) => <option key={i} value={i}>{t ? "True" : "False"}</option>) : opts.map((o, i) => <option key={i} value={i}>{textOf(o, i)}</option>)}
        </select>
        <ChevronDown size={19} />
      </div>
    </div>
  )
}

const nobody = async () => null

/** The phone's own card, with what is typed so far. Not to be pressed. */
function Preview({ draft, place, number, total }: { draft: Draft; place: string; number: number; total: number }) {
  const kind = draft.answers.type as PollKind
  const pictures = kind !== "dropdown"
  const all: { name: string; text: string; image?: string }[] = kind === "true_false" ? TRUTHS.map(t => ({ name: "", text: t ? "True" : "False" }))
    : draft.answers.opts.map((o, i) => ({ name: nameOf(i), text: o.text.trim(), image: (pictures && o.imageUrl) || undefined }))
  // Boxes left empty are not asked; until two are filled they show where the options go
  const filled = all.filter(o => o.text || o.image)
  const options = (filled.length >= 2 ? filled : all).map(({ name, text, image }) => ({ text: text || (image ? "" : name), image }))
  const question: PollPublic = {
    kind, key: "preview", label: place, number, total, title: draft.title.trim() || "Your question", image: draft.image || undefined,
    options: isAsk(kind) ? [] : options, open: true, revealed: false, voted: 0, votes: [], correct: [], mine: null,
  }
  const room: PollRoom = { state: { code: "", here: 0, question }, missing: false, device: null, vote: nobody, say: nobody, like: nobody, typing: () => {} }
  return (
    <div className="pf-card" inert>
      <div className="pf-band">
        <b>Live poll</b>
        <svg width="84" height="50" viewBox="0 0 84 50" aria-hidden="true"><rect y="24" width="24" height="26" rx="4" fill="#ED8F78" /><rect x="29" y="12" width="24" height="38" rx="4" fill="#E17A62" /><rect x="58" width="24" height="50" rx="4" fill="#D6674A" /></svg>
      </div>
      <div className="pf-phone"><PollVote room={room} /></div>
    </div>
  )
}
