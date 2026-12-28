"use client"

// The student's side of a file's MCQs: which ones there are, which this student
// has answered, and when their card (QuizCard.tsx) is on the screen.
//   • The questions of a slide come up on that slide, a moment after it is shown,
//     and only those not answered yet; also one the trainer adds while the class
//     is on the slide ("file:mcqs", Server utils/fileAnswers.js).
//   • Leaving the slide closes the card. What is still open, or was put aside with
//     Later, waits behind a button (`waiting`).
//   • An answer is sent at once and again until the server has it, so the
//     trainer's Live MCQ window and the MCQ report show it with the student's name.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { syncSocketAuth } from "@/apiServices/socketClient"
import { getToken } from "@/lib/session"
import { isMarked, type Given } from "./mcqTypes"
import type { Draft } from "./QuizAnswer"
import { answerToSend, quizAnswer, quizQuestions, type QuizAnswer, type QuizQuestion } from "./quizModel"

const LOOK_MS = 700 // the slide first, then its quiz
const RETRY_MS = [2000, 4000, 8000, 15000, 30000]
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
// One of this student's answers, as GET /student-file-progress has it (an older server: only `pick`)
const storedAnswer = (a: any): QuizAnswer => ({ picks: a.picks || [a.pick ?? -1], text: a.text || "", rows: a.rows || [], right: a.correct ?? null })

export interface QuizTarget {
  apiBaseUrl: string
  entityType: string
  entityId: string
  tabType: string
  subcategory: string
  folderPath: string[]
  fileId: string
  fileName: string
  courseId?: string
}

export interface FileQuiz {
  /** The card on the screen */
  open: { place: number; questions: QuizQuestion[]; /** Opened by the student, not by itself */ byHand: boolean } | null
  answers: ReadonlyMap<string, QuizAnswer>
  /** The answers given: on the way, not taken by the server so far, or one it will not take */
  saving: "" | "saving" | "trying" | "refused"
  answer: (q: QuizQuestion, given: Given) => void
  /** Half-done answers: still there when the card is opened again */
  drafts: Map<string, Draft>
  /** Puts the card aside */
  later: () => void
  close: () => void
  show: (place: number) => void
  /** The last slide left with questions open; `more`: other such slides */
  waiting: { place: number; left: number; more: number } | null
  /** How many questions of a slide this student hasn't answered */
  leftOn: (place: number) => number
  /** All questions of the slide on show are answered; `total`: those that are marked */
  done: { right: number; total: number } | null
}

export function useFileQuiz({ on, target, initial, place, called, busy, reading }: {
  /** A student's viewer, with MCQs on for this type (Course Setup) */
  on: boolean
  target: QuizTarget
  /** The questions the page came with: until the server answers */
  initial: any[]
  /** The slide on show; null while there is none, or not sure yet that the student stays on it */
  place: number | null
  /** The trainer has this slide's Live MCQ window open */
  called: boolean
  /** Another window is over the slide */
  busy: boolean
  /** How far the file has been read, stored with a finished slide */
  reading: () => { highestPageReached: number; totalPages: number }
}): FileQuiz {
  const { apiBaseUrl, entityType, entityId, tabType, subcategory, fileId, fileName, courseId } = target
  const folders = JSON.stringify(Array.isArray(target.folderPath) ? target.folderPath : [])
  const known = !!fileId && !!entityType && !!entityId && !!tabType && !!subcategory
  const url = `${apiBaseUrl}/student-file-progress/${entityType}/${entityId}`

  // ── What there is, and what is answered
  const [stored, setStored] = useState<{ questions: QuizQuestion[]; before: ReadonlySet<number> } | null>(null)
  const [answers, setAnswers] = useState<ReadonlyMap<string, QuizAnswer>>(new Map())
  const [unsaved, setUnsaved] = useState({ on: 0, trying: 0, refused: false })
  const drafts = useRef(new Map<string, Draft>())
  const came = useRef(initial)
  came.current = initial
  const newest = useRef(0)
  const load = useCallback(async () => {
    const turn = ++newest.current
    const query = new URLSearchParams({ tabType, subcategory, folderPath: folders, fileId })
    let data: any = null
    for (let n = 0; n < 3 && !data; n++) {
      if (n) await wait(RETRY_MS[n - 1])
      if (turn !== newest.current) return
      data = await fetch(`${url}?${query}`, { cache: "no-store", headers: { Authorization: `Bearer ${getToken() || ""}` } })
        .then(r => (r.ok ? r.json() : null)).then(j => j?.data ?? null, () => null)
      // No connection: the questions the page came with, meanwhile
      if (!data && turn === newest.current) setStored(s => s || { questions: quizQuestions(came.current), before: new Set() })
    }
    if (!data || turn !== newest.current) return
    // An older server says only which slides were done
    setStored({ questions: quizQuestions(data.questions || came.current), before: new Set(data.mine ? [] : data.attemptedPages || []) })
    if (data.mine) setAnswers(m => new Map([...m, ...data.mine.map((a: any) => [String(a.questionId), storedAnswer(a)] as const)]))
  }, [url, tabType, subcategory, folders, fileId])

  useEffect(() => {
    setStored(null)
    setAnswers(new Map())
    drafts.current.clear()
    setUnsaved(u => ({ ...u, refused: false }))
    if (!on || !known) return
    load()
    const socket = syncSocketAuth()
    let timer: ReturnType<typeof setTimeout> | undefined
    const join = () => socket?.emit("file:mcqs", fileId)
    // Not the whole class in the same instant
    const onChanged = (d: { fileId: string }) => {
      if (String(d?.fileId) !== String(fileId)) return
      clearTimeout(timer)
      timer = setTimeout(load, Math.random() * 600)
    }
    const onConnect = () => { join(); load() }
    socket?.on("file:mcqs", onChanged)
    socket?.on("connect", onConnect)
    if (socket?.connected) join()
    return () => {
      newest.current++
      clearTimeout(timer)
      socket?.off("file:mcqs", onChanged)
      socket?.off("connect", onConnect)
      socket?.emit("file:mcqs:leave", fileId)
    }
  }, [on, known, fileId, load])

  const byPlace = useMemo(() => {
    const map = new Map<number, QuizQuestion[]>()
    for (const q of stored?.questions || []) map.set(q.place, [...(map.get(q.place) || []), q])
    return map
  }, [stored])
  const leftOn = (p: number | null) =>
    p === null || stored?.before.has(p) ? [] : (byPlace.get(p) || []).filter(q => !answers.has(q.id))

  // ── The card
  const arrived = useRef<{ place: number | null; at: number }>({ place: null, at: 0 })
  // `elsewhere`: opened again while another slide is on show, so it doesn't go with that one
  const [open, setOpen] = useState<{ place: number; byHand: boolean; elsewhere: boolean } | null>(null)
  const [aside, setAside] = useState<ReadonlySet<number>>(new Set())
  const [seen, setSeen] = useState<readonly number[]>([])
  const show = useCallback((p: number, byHand = true) => {
    setOpen({ place: p, byHand, elsewhere: p !== arrived.current.place })
    setSeen(s => [...s.filter(x => x !== p), p])
    setAside(s => new Set([...s].filter(x => x !== p)))
  }, [])
  const left = leftOn(place).length
  useEffect(() => {
    arrived.current = { place, at: Date.now() }
    setOpen(o => (!o || (o.elsewhere && o.place !== place) ? o : o.place === place ? { ...o, elsewhere: false } : null))
  }, [place])
  const due = on && place !== null && !busy && !open && left > 0 && !aside.has(place)
  useEffect(() => {
    if (!due || place === null) return
    const t = setTimeout(() => show(place, false), Math.max(0, LOOK_MS - (Date.now() - arrived.current.at)))
    return () => clearTimeout(t)
  }, [due, place, show])

  // The trainer opened this slide's Live MCQ window: the quiz, as it is on the server
  // now, also when it was put aside or another slide's is open
  const calledTo = on && called && !busy ? place : null
  useEffect(() => { if (calledTo !== null) load() }, [calledTo, load])
  const callNow = left > 0 ? calledTo : null
  useEffect(() => {
    if (callNow === null) return
    setOpen(o => (o?.place === callNow ? o : null))
    setAside(s => new Set([...s].filter(x => x !== callNow)))
  }, [callNow])

  // ── Answers
  const waitingToSend = useRef(new Set<object>())
  const latest = useRef(reading)
  latest.current = reading
  const post = async (body: object, last = false): Promise<"saved" | "again" | "refused"> => {
    try {
      const res = await fetch(url, {
        method: "POST",
        keepalive: true, // also when the file is closed right after the tap
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() || ""}` },
        body: JSON.stringify({ tabType, subcategory, folderPath: JSON.parse(folders), fileId, fileName, courseId, ...(last ? latest.current() : {}), ...body }),
      })
      return res.ok ? "saved" : res.status >= 500 || [401, 408, 429].includes(res.status) ? "again" : "refused"
    } catch { return "again" }
  }
  const send = async (body: object, last = false) => {
    let tried = false
    let taken: Awaited<ReturnType<typeof post>> = "again"
    waitingToSend.current.add(body)
    setUnsaved(u => ({ ...u, on: u.on + 1 }))
    for (let n = 0; n < 100 && (taken = await post(body, last)) === "again"; n++) {
      if (!tried) { tried = true; setUnsaved(u => ({ ...u, trying: u.trying + 1 })) }
      await wait(RETRY_MS[Math.min(n, RETRY_MS.length - 1)])
    }
    waitingToSend.current.delete(body)
    // `last` carries no answer, only that the slide is done
    setUnsaved(u => ({ on: u.on - 1, trying: u.trying - (tried ? 1 : 0), refused: u.refused || (!last && taken !== "saved") }))
  }
  const sending = useRef(new Map<number, Promise<void>[]>())
  const answered = useRef(new Set<string>()) // two taps at once: the first
  const answer = (q: QuizQuestion, given: Given) => {
    if (answers.has(q.id) || answered.current.has(q.id)) return
    answered.current.add(q.id)
    const now = new Map(answers).set(q.id, quizAnswer(q, given))
    setAnswers(m => new Map(m).set(q.id, now.get(q.id)!))
    if (!known) return
    const mine = sending.current.get(q.place) || []
    sending.current.set(q.place, mine)
    mine.push(send({ attendedPageNumber: q.place, answers: [answerToSend(q, given)], partial: true }))
    // The slide's last one: the slide counts as done
    if ((byPlace.get(q.place) || []).every(x => now.has(x.id))) Promise.all(mine).then(() => send({ attendedPageNumber: q.place }, true))
  }
  // The page goes away with an answer the server hasn't taken yet: once more
  const again = useRef(post)
  again.current = post
  useEffect(() => {
    const onHide = () => { for (const body of waitingToSend.current) again.current(body) }
    window.addEventListener("pagehide", onHide)
    return () => window.removeEventListener("pagehide", onHide)
  }, [])

  const questionsOpen = open ? byPlace.get(open.place) || [] : []
  const gone = !!open && !questionsOpen.length // the trainer deleted them
  useEffect(() => { if (gone) setOpen(null) }, [gone])
  const unfinished = seen.filter(p => p !== open?.place && leftOn(p).length > 0)
  const last = unfinished[unfinished.length - 1]
  const here = place === null ? [] : byPlace.get(place) || []

  return {
    open: open && !gone ? { ...open, questions: questionsOpen } : null,
    answers,
    saving: unsaved.trying ? "trying" : unsaved.on ? "saving" : unsaved.refused ? "refused" : "",
    answer,
    drafts: drafts.current,
    later: () => {
      if (open) setAside(s => new Set([...s, open.place]))
      setOpen(null)
    },
    close: () => setOpen(null),
    show,
    leftOn: p => leftOn(p).length,
    waiting: last === undefined ? null : { place: last, left: leftOn(last).length, more: unfinished.length - 1 },
    done: here.length && here.every(q => answers.has(q.id)) ? { right: here.filter(q => answers.get(q.id)!.right).length, total: here.filter(isMarked).length } : null,
  }
}
