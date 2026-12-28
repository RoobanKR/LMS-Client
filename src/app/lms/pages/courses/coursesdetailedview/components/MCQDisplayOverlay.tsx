"use client"

// The quiz over a PDF or Word page, or a paused video: it comes after its page, or at
// its moment, with the same card as on a slide (quiz/QuizCard.tsx) in the middle.
import { useEffect, useMemo, useState } from "react"
import QuizCard, { QUIZ_CSS } from "./quiz/QuizCard"
import type { Given } from "./quiz/mcqTypes"
import { answerToSend, quizAnswer, quizQuestions, type FileMcqAnswer, type QuizAnswer, type QuizQuestion } from "./quiz/quizModel"

const TYPING = "input, textarea, select, [contenteditable='true']"

export default function MCQDisplayOverlay({ questions, label, back, screen, again, onAnswer, onComplete, onClose }: {
  questions: any[]
  /** "Page 4", "At 3:20" */
  label: string
  /** What the button at the end says */
  back: string
  /** Over the whole screen, not only the page */
  screen?: boolean
  /** The result offers another try */
  again?: boolean
  /** Each answer, as it is given (also on another try) */
  onAnswer: (answer: FileMcqAnswer) => void
  /** Every question is answered */
  onComplete: () => void
  /** Done, or skipped */
  onClose: () => void
}) {
  const list = useMemo(() => quizQuestions(questions), [questions])
  const [answers, setAnswers] = useState<ReadonlyMap<string, QuizAnswer>>(new Map())
  const [round, setRound] = useState(0)
  // The keyboard goes to the quiz, unless the student is just writing a note
  const [focus] = useState(() => !document.activeElement?.matches(TYPING))
  const nothing = !list.length
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (nothing) onClose() }, [nothing])
  if (nothing) return null

  const answer = (q: QuizQuestion, given: Given) => {
    const next = new Map(answers).set(q.id, quizAnswer(q, given))
    setAnswers(next)
    onAnswer(answerToSend(q, given))
    if (list.every(x => next.has(x.id))) onComplete()
  }
  return (
    <div className={`fq-over${screen ? " screen" : ""}`} role="dialog" aria-modal="true" aria-label="Quiz">
      <style>{QUIZ_CSS}</style>
      <QuizCard key={round} label={label} questions={list} answers={answers} focus={focus} back={back} laterText="Skip"
        onAnswer={answer} onLater={onClose} onClose={onClose}
        onAgain={again ? () => { setAnswers(new Map()); setRound(r => r + 1) } : undefined} />
    </div>
  )
}
