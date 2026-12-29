"use client"

// Live poll: the poll questions of a slide (page, video moment; "Create Poll",
// slidePolls.ts) answered from phones in class, like Slido.
//   • The trainer's viewer opens LivePollWindow on going on from the slide, or
//     from its Live poll badge: the question with its answers on the left, the QR
//     code on the right. With several questions, Next question or the Questions
//     list changes the one on show.
//   • A question is of one of twelve kinds (poll/pollKinds.ts). What the phones
//     pick is counted (poll/PollResults.tsx), what they write is on cards to read
//     out (poll/AnswerCards.tsx).
//   • Anyone in the room scans the QR and answers on /poll/<code>, without signing
//     in (poll/PhoneAnswer.tsx). Only how many people are there and what was
//     answered is kept, and a name where somebody who writes adds one.
//   • The students' LMS pages show nothing of it. What pops up there are the
//     slide's MCQs. The server side is utils/livePoll.js; one code per trainer,
//     so a phone keeps its page open for every next question of the class.
import React, { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import QRCode from "qrcode"
import { ChevronRight, ListChecks, Lock, MessageCircle, Users, X } from "lucide-react"
import { syncSocketAuth } from "@/apiServices/socketClient"
import { API_ORIGIN } from "@/lib/apiBase"
import { getToken } from "@/lib/session"
import { mcqText } from "./mcqText"
import { AnswerCards, AnswerList, CARDS_CSS, onScreen, ReadAnswer, Typing, useAnswers } from "./poll/AnswerCards"
import { counted, isAsk, isRead, isShared, isTyped, plural, POLL_KINDS, pollKindOf, thingOf, type PollKind } from "./poll/pollKinds"
import PollResults, { PollWhy, RESULT_CSS } from "./poll/PollResults"
import type { PollPublic, PollState } from "./poll/pollRoom"
import { answerSide, isChoice } from "./quiz/mcqTypes"

// ─── What goes to the poll ───────────────────────────────────────────────────

/** A question as the server takes it. Beyond the first five it has what its kind has (Server: utils/livePoll.js, show). */
export interface PollQuestion {
  kind: PollKind
  key: string
  title: string
  image: string
  /** The explanation, shown with the answer */
  why: string
  options: { text: string; image?: string }[]
  /** Options; none: just asking */
  correct: number[]
  items?: string[]
  /** `items` are in the right order; else it is a ranking */
  rightOrder?: boolean
  pairs?: { left: string; right: string }[]
  answer?: number | null
  tolerance?: number
  expected?: string
}

/** The saved poll of one slide / page / moment, as the poll window takes it. */
export function pollQuestionsOf(saved: any[], fileId: string, place: number): PollQuestion[] {
  return saved
    .map((q, i): PollQuestion => {
      const inner = q?.mcqQuestion || q || {}
      const kind = pollKindOf(q)
      const { options, items, pairs, number, tolerance, expected } = isAsk(kind) ? { options: [] } as Partial<ReturnType<typeof answerSide>> : answerSide(inner)
      return {
        kind,
        key: `${fileId}:${place}:${q?._id || q?.id || i}`,
        title: mcqText(inner.questionTitle || inner.mcqQuestionTitle || inner.title || ""),
        image: inner.questionImageUrl || "",
        why: mcqText(inner.explanation || ""),
        options: options!.map(o => ({ text: mcqText(o.text), ...(o.image ? { image: o.image } : {}) })),
        correct: options!.flatMap((o, j) => (o.correct ? [j] : [])),
        ...(items ? { items, rightOrder: !!inner.rightOrder } : {}),
        ...(pairs ? { pairs } : {}),
        ...(kind === "numeric" ? { answer: number, tolerance } : {}),
        ...(expected ? { expected } : {}),
      }
    })
    .filter(q => (isTyped(q.kind) ? q.title : (q.items || q.pairs || q.options).length >= 2))
}

const hasAnswer = (q: PollQuestion) => q.correct.length > 0 || !!q.rightOrder || !!q.pairs || typeof q.answer === "number" || !!q.expected

const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`

/**
 * Where the poll's layers go: the fullscreen viewer, else the page. (A pager bar
 * with a blur would otherwise hold a fixed layer inside itself.)
 */
export function useLayerRoot() {
  const [root, setRoot] = useState<Element | null>(null)
  useEffect(() => {
    const pick = () => setRoot(document.fullscreenElement || document.body)
    pick()
    document.addEventListener("fullscreenchange", pick)
    return () => document.removeEventListener("fullscreenchange", pick)
  }, [])
  return root
}

// ─── The trainer's poll window ───────────────────────────────────────────────

const CODE_KEY = "lms_live_poll_code"
const SAY_MS = 30 * 1000 // tell the server again: after a restart the poll comes back

const sendPoll = (body: object, keepalive = false) =>
  fetch(`${API_ORIGIN}/live-poll`, {
    method: "PUT",
    keepalive,
    cache: "no-store",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() || ""}` },
    body: JSON.stringify(body),
  })

/** Also the Live MCQ window (file-report/LiveMcq.tsx) */
export const LPW_CSS = RESULT_CSS + CARDS_CSS + `
  .lpw { position: fixed; inset: 0; z-index: 3000; display: flex; flex-direction: column; background: #F5F6F8; color: #111827; font-family: inherit; }
  .lpw-top { height: 60px; flex-shrink: 0; display: flex; align-items: center; gap: 12px; padding: 0 18px; background: #fff; border-bottom: 1px solid #E5E7EB; }
  .lpw-live { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700; }
  .lpw-live i { width: 9px; height: 9px; border-radius: 50%; background: #22C55E; box-shadow: 0 0 0 4px rgba(34,197,94,.18); }
  .lpw-where { font-size: 14px; color: #6B7280; }
  .lpw-kind { display: inline-flex; align-items: center; gap: 7px; height: 30px; padding: 0 12px; border-radius: 999px; background: #F3F4F6; font-size: 14px; font-weight: 600; color: #374151; white-space: nowrap; }
  .lpw-gap { flex: 1; }
  .lpw-here { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px; border-radius: 10px; background: #F3F4F6; font-size: 15px; font-weight: 700; color: #374151; }
  .lpw-btn { display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 0 14px; border-radius: 10px; border: 1px solid #E5E7EB; background: #fff;
    color: #111827; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; white-space: nowrap; }
  .lpw-btn:hover { background: #F9FAFB; }
  .lpw-btn.on { border-color: #FDBA74; background: #FFF7ED; color: #C2410C; }
  .lpw-btn.main { border-color: #EA580C; background: #EA580C; color: #fff; }
  .lpw-btn.main:hover { background: #C2410C; }
  .lpw-count { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: #F3F4F6; color: #374151; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; }
  .lpw-x { width: 36px; padding: 0; justify-content: center; }
  .lpw-body { flex: 1; min-height: 0; display: flex; gap: 22px; padding: 22px; }
  .lpw-join { width: clamp(260px, 30vw, 440px); flex-shrink: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
    background: #fff; border: 1px solid #E5E7EB; border-radius: 18px; padding: 22px; text-align: center; }
  .lpw-join img { width: 100%; max-width: min(360px, 46vh); aspect-ratio: 1; image-rendering: pixelated; }
  .lpw-join-head { font-size: clamp(20px, 2vw, 30px); font-weight: 800; order: -1; }
  .lpw-join-at { font-size: clamp(14px, 1.3vw, 18px); color: #4B5563; line-height: 1.4; overflow-wrap: anywhere; }
  .lpw-join-at b { color: #111827; }
  .lpw-code { font-size: clamp(26px, 2.8vw, 40px); font-weight: 800; letter-spacing: 1px; color: #111827; }
  .lpw-card { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; background: #fff; border: 1px solid #E5E7EB; border-radius: 18px; overflow: hidden; }
  .lpw-q { padding: 26px 30px 6px; overflow-y: auto; flex: 1; }
  .lpw-q-label { font-size: 14px; font-weight: 600; color: #6B7280; margin: 0 0 8px; }
  .lpw-q-title { font-size: clamp(20px, 2.2vw, 32px); font-weight: 800; line-height: 1.35; margin: 0 0 22px; white-space: pre-line; overflow-wrap: anywhere; }
  .lpw-q-title.long { font-size: clamp(17px, 1.6vw, 23px); margin-bottom: 18px; }
  .lpw-foot { flex-shrink: 0; display: flex; align-items: center; gap: 10px; padding: 14px 22px; border-top: 1px solid #F3F4F6; background: #FAFAFA; }
  .lpw-foot-n { font-size: 15px; font-weight: 600; color: #374151; display: flex; align-items: center; gap: 7px; }
  .lpw-list { position: absolute; top: 56px; right: 18px; z-index: 2; width: min(440px, calc(100vw - 36px)); max-height: calc(100vh - 90px); overflow-y: auto;
    background: #fff; border: 1px solid #E5E7EB; border-radius: 14px; box-shadow: 0 18px 44px rgba(17,24,39,.16); padding: 8px; }
  .lpw-list-head { padding: 8px 10px 10px; font-size: 12px; font-weight: 700; color: #6B7280; text-transform: uppercase; letter-spacing: .4px; }
  .lpw-row { display: flex; align-items: flex-start; gap: 10px; padding: 10px; border-radius: 10px; }
  .lpw-row:hover { background: #F9FAFB; }
  .lpw-row-n { flex-shrink: 0; width: 26px; height: 26px; border-radius: 50%; background: #F3F4F6; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; color: #4B5563; }
  .lpw-row.live .lpw-row-n { background: #22C55E; color: #fff; }
  .lpw-row-text { flex: 1; min-width: 0; font-size: 14px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .lpw-row-side { flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
  .lpw-row-votes { font-size: 12px; color: #6B7280; }
  .lpw-now { height: 30px; display: inline-flex; align-items: center; font-size: 13px; font-weight: 700; color: #15803D; }
  .lpw-small { height: 30px; padding: 0 11px; font-size: 13px; border-radius: 8px; }
  .lpw-q-pic { display: block; max-width: 100%; max-height: 54vh; margin: 0 0 14px; border: 1px solid #E5E7EB; border-radius: 12px; }
  .lpw-why-top > .pr-why { margin: 0 0 18px; }
  .lpw-q.full { display: flex; flex-direction: column; padding-bottom: 22px; }
  .lpw-q.full > * { flex-shrink: 0; }
  .lpw-q.full .lpw-q-title { margin-bottom: 14px; }
  .lpw-q.full .wc { min-height: 220px; }
  /* A question with a picture has it beside the answers */
  .lpw-q.pic { display: grid; column-gap: 28px; grid-template: auto auto auto auto auto 1fr / minmax(0, 1fr) fit-content(44%); grid-template-areas: "label label" "title title" "top pic" "res pic" "why pic" ". pic"; }
  .lpw-q.pic.full { grid-template-rows: auto auto auto 1fr auto auto; }
  .lpw-q.pic > * { grid-area: res; min-width: 0; align-content: start; }
  .lpw-q.pic > .lpw-q-label { grid-area: label; }
  .lpw-q.pic > .lpw-q-title { grid-area: title; }
  .lpw-q.pic > .lpw-q-pic { grid-area: pic; align-self: start; }
  .lpw-q.pic > .lpw-why-top { grid-area: top; }
  .lpw-q.pic > .pr-why { grid-area: why; }
  @media (max-width: 760px) { .lpw-body { flex-direction: column; overflow-y: auto; } .lpw-join { width: auto; flex-direction: row; } .lpw-join img { max-width: 120px; }
    .lpw-q.pic { grid-template: none / minmax(0, 1fr); grid-template-areas: "label" "title" "pic" "top" "res" "why"; } .lpw-q-pic { max-height: 30vh; } }
`

const SCAN: Partial<Record<PollKind, string>> = { ideas: "Scan to add ideas", qna: "Scan to ask" }
/** The button of the list with everything that was sent (beside "Questions", the poll's own) */
const ALL: Partial<Record<PollKind, string>> = { ideas: "All ideas", qna: "All asked" }

/** The trainer's poll window over the viewer. A question is on from the start. */
export function LivePollWindow({ fileId, label, questions, onClose }: {
  fileId: string
  /** "Slide 12", "Page 4", "At 3:20" */
  label: string
  questions: PollQuestion[]
  onClose: () => void
}) {
  const [code, setCode] = useState<string | null>(() => {
    try { return localStorage.getItem(CODE_KEY) } catch { return null }
  })
  const [state, setState] = useState<PollState | null>(null)
  const [tallies, setTallies] = useState<Record<string, number>>({})
  const [live, setLive] = useState(0) // index of the question on show
  const [revealed, setRevealed] = useState(false)
  const [list, setList] = useState<"questions" | "answers" | null>(null)
  const [word, setWord] = useState<string | null>(null) // of the word cloud, clicked
  const [reading, setReading] = useState<string | null>(null) // the answer read out
  const [lost, setLost] = useState(false)
  const [qr, setQr] = useState("")
  const want = useRef({ live, revealed })
  want.current = { live, revealed }
  const codeRef = useRef(code)
  codeRef.current = code
  // Keys go to the window, not to the slideshow behind it: also after the button
  // that had them is gone
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (box.current && !box.current.contains(document.activeElement)) box.current.focus({ preventScroll: true })
  })

  // What the window shows goes to the server: now, on every change, and every 30 s
  const say = useRef<(more?: object) => void>(() => {})
  say.current = async (more = {}) => {
    const { live: i, revealed: r } = want.current
    const q = questions[i]
    try {
      const res = await sendPoll({
        code: codeRef.current,
        question: q ? { ...q, fileId, label, number: i + 1, total: questions.length } : null,
        open: !r,
        reveal: r,
        ...more,
      })
      if (!res.ok) throw new Error(String(res.status))
      const { data } = await res.json()
      setLost(false)
      setState({ code: data.code, here: data.here, question: data.question })
      setTallies(data.tallies || {})
      // The server knows the code from here on. Asked before (a remembered code
      // after a restart, or a day later), it refused the live votes: ask again.
      const socket = syncSocketAuth()
      if (socket?.connected) socket.emit("poll:join", { code: data.code })
      if (data.code !== codeRef.current) {
        setCode(data.code)
        try { localStorage.setItem(CODE_KEY, data.code) } catch { /* only for after a restart */ }
      }
    } catch {
      setLost(true)
    }
  }
  const onShow = questions[live]?.key
  useEffect(() => { say.current() }, [onShow, revealed])
  useEffect(() => {
    const t = setInterval(() => say.current(), SAY_MS)
    return () => {
      clearInterval(t)
      // Closed: the phones wait for the next question
      if (codeRef.current) sendPoll({ code: codeRef.current, question: null }, true).catch(() => {})
    }
  }, [])

  // The votes, live
  useEffect(() => {
    if (!code) return
    const socket = syncSocketAuth()
    if (!socket) return
    const onState = (d: PollState) => { if (d?.code === code && !d.gone) setState(d) }
    const join = () => socket.emit("poll:join", { code })
    socket.on("poll:state", onState)
    socket.on("connect", join)
    if (socket.connected) join()
    return () => {
      socket.off("poll:state", onState)
      socket.off("connect", join)
      socket.emit("poll:leave", code)
    }
  }, [code])

  const joinUrl = code && typeof window !== "undefined" ? `${window.location.origin}/poll/${code}` : ""
  const joinAt = typeof window !== "undefined" ? `${window.location.host}/poll` : "/poll"
  useEffect(() => {
    if (!joinUrl) return
    let gone = false
    QRCode.toDataURL(joinUrl, { errorCorrectionLevel: "M", margin: 1, width: 640, color: { dark: "#111827", light: "#FFFFFF" } })
      .then(url => { if (!gone) setQr(url) })
      .catch(() => setQr(""))
    return () => { gone = true }
  }, [joinUrl])

  const q = questions[live]
  const kind = q?.kind || "multiple_choice"
  const { icon: KindIcon, colour, label: kindName } = POLL_KINDS[kind]
  const shown = state?.question && q && state.question.key === q.key ? state.question : null
  // The options are there at once, what only the server knows follows
  const view: PollPublic | null = shown || (q && isChoice(kind)
    ? { kind, key: q.key, label, number: live + 1, total: questions.length, title: q.title, options: q.options, open: true, revealed: false, voted: 0, votes: [], correct: [] }
    : null)
  const several = kind === "cloud" || isShared(kind) // a phone sends as many as it likes
  const sent = (several ? shown?.answers : shown?.voted) ?? 0
  const answers = useAnswers(q && (isRead(kind) || (isTyped(kind) && list === "answers")) ? q.key : null, shown?.rev)
  const cards = onScreen(answers.list, kind)
  const read = cards.some(a => a.key === reading) ? reading : null
  const hide = (key: string, off: boolean) => {
    answers.hide(key, off)
    say.current({ hide: { word: key, off } })
  }

  // Esc closes the list, then the answer that is read, then the window
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      if (list) setList(null)
      else if (read) setReading(null)
      else onClose()
    }
    document.addEventListener("keydown", onKey, true)
    return () => document.removeEventListener("keydown", onKey, true)
  }, [list, read, onClose])

  // The explanation may be below what fits
  const answered = !!shown?.revealed
  useEffect(() => { if (answered) box.current?.querySelector(".pr-why")?.scrollIntoView({ block: "nearest", behavior: "smooth" }) }, [answered])

  const show = (i: number) => {
    if (i !== live) setRevealed(false)
    setLive(i)
    setList(null)
    setReading(null)
  }
  const openAnswers = (key: string | null) => { setWord(key); setList("answers") }
  const qrImg = qr ? <img src={qr} alt={`QR code for ${joinUrl}`} /> : <div style={{ width: "100%", aspectRatio: "1", background: "#F3F4F6", borderRadius: 12 }} />
  const why = shown && <PollWhy q={shown} />
  const root = useLayerRoot()
  if (!root) return null

  return createPortal(
    <div ref={box} tabIndex={-1} className="lpw" role="dialog" aria-label="Live poll" onKeyDown={e => e.stopPropagation()} style={{ outline: "none" }}>
      <style>{LPW_CSS}</style>
      <div className="lpw-top">
        <span className="lpw-live"><i /> Live poll</span>
        <span className="lpw-where">{label}</span>
        <span className="lpw-kind"><KindIcon size={16} color={colour} /> {kindName}</span>
        {lost && <span className="lpw-where" style={{ color: "#B91C1C" }}>No connection, trying again</span>}
        <span className="lpw-gap" />
        <span className="lpw-here" title="People on the poll page"><Users size={17} /> {state?.here ?? 0}</span>
        {q && isTyped(kind) && (
          <button type="button" className={`lpw-btn${list === "answers" ? " on" : ""}`} onClick={() => (list === "answers" ? setList(null) : openAnswers(null))} aria-expanded={list === "answers"}
            title="Everything that was sent, with the names people added. Take one off the screen, or put it back">
            <MessageCircle size={17} /> {ALL[kind] || "All answers"} <span className="lpw-count">{sent}</span>
          </button>
        )}
        {questions.length > 1 && (
          <button type="button" className={`lpw-btn${list === "questions" ? " on" : ""}`} onClick={() => setList(l => (l === "questions" ? null : "questions"))} aria-expanded={list === "questions"}>
            <ListChecks size={17} /> Questions <span className="lpw-count">{questions.length}</span>
          </button>
        )}
        <button type="button" className="lpw-btn lpw-x" onClick={onClose} aria-label="Close the poll" title="Close the poll"><X size={18} /></button>
      </div>

      {list === "answers" && q && isTyped(kind) && (
        <AnswerList head={`${label} · ${ALL[kind] || "All answers"}`} list={answers.list} failed={answers.failed} at={word} onHide={hide} />
      )}
      {list === "questions" && (
        <div className="lpw-list" role="menu">
          <div className="lpw-list-head">{label} · Questions</div>
          {questions.map((item, i) => {
            const { icon: Icon, colour: c, label: name } = POLL_KINDS[item.kind]
            const n = live === i ? sent : tallies[item.key] || 0
            return (
              <div key={item.key} className={`lpw-row${live === i ? " live" : ""}`}>
                <span className="lpw-row-n">{i + 1}</span>
                <span className="lpw-row-text" title={name}>
                  <Icon size={15} color={c} style={{ display: "inline", marginRight: 6, verticalAlign: "-2px" }} aria-label={name} />
                  {item.title || "Untitled question"}
                </span>
                <span className="lpw-row-side">
                  {live === i
                    ? <span className="lpw-now">On now</span>
                    : <button type="button" className="lpw-btn lpw-small" onClick={() => show(i)}>Show</button>}
                  {n > 0 && <span className="lpw-row-votes">{counted(item.kind, n)}</span>}
                </span>
              </div>
            )
          })}
        </div>
      )}

      <div className="lpw-body">
        {q && (
          <>
            <div className="lpw-card">
              <div className={`lpw-q${kind === "cloud" || kind === "numeric" || (isRead(kind) && !cards.length) ? " full" : ""}${q.image ? " pic" : ""}`} key={q.key}>
                {questions.length > 1 && <p className="lpw-q-label">Question {live + 1} of {questions.length}</p>}
                <p className={`lpw-q-title${q.title.length > 130 ? " long" : ""}`}>{q.title || "Untitled question"}</p>
                {q.image && <img className="lpw-q-pic" src={q.image} alt="" />}
                {isRead(kind) && <div className="lpw-why-top">{why}</div>}
                {isRead(kind)
                  ? answers.list ? <AnswerCards answers={cards} kind={kind} revealed={revealed} onRead={setReading} />
                    : answers.failed && <div className="pr-none">The answers could not be loaded, trying again</div>
                  : view && <PollResults q={view} onWord={openAnswers} onMore={() => openAnswers(null)} />}
                {!isRead(kind) && why}
              </div>
              <div className="lpw-foot">
                <span className="lpw-foot-n">
                  {revealed && <Lock size={15} />}
                  {counted(kind, sent)}{several && ` from ${plural(shown?.people ?? 0, "person", "people")}`}
                  {revealed && shown?.right !== undefined && ` · ${shown.right} right`}
                  {revealed && ` · ${thingOf(kind)} closed`}
                </span>
                {isTyped(kind) && !revealed && <Typing n={shown?.typing} />}
                <span className="lpw-gap" />
                <button type="button" className={`lpw-btn${revealed ? " on" : ""}`} onClick={() => setRevealed(r => !r)}>
                  {hasAnswer(q) ? (revealed ? "Hide answer" : "Show answer") : `${revealed ? "Open" : "Close"} ${thingOf(kind)}`}
                </button>
                {live < questions.length - 1
                  ? <button type="button" className="lpw-btn main" onClick={() => show(live + 1)}>Next question <ChevronRight size={16} /></button>
                  : <button type="button" className="lpw-btn main" onClick={onClose}>Done</button>}
              </div>
              {read && <ReadAnswer answers={cards} at={read} kind={kind} onAt={setReading} onHide={key => hide(key, true)} />}
            </div>
            <div className="lpw-join">
              {qrImg}
              <div className="lpw-join-head">{SCAN[kind] || (isChoice(kind) ? "Scan to vote" : "Scan to answer")}</div>
              <div className="lpw-join-at">or open <b>{joinAt}</b> and enter</div>
              <div className="lpw-code">{code ? spaced(code) : "··· ···"}</div>
            </div>
          </>
        )}
      </div>
    </div>,
    root,
  )
}
