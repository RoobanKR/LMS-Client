// A file's MCQ (PPT slide, PDF / Word page, moment of a video) as the student's
// quiz shows it, out of the question as it is stored.
import { mcqText } from "../mcqText"
import { answerSide, answerText, givenToSend, isChoice, isText, markAnswer, rightAnswer, type AnswerSide, type Given } from "./mcqTypes"

export interface QuizQuestion extends AnswerSide {
  id: string
  /** Its slide, page or second */
  place: number
  title: string
  /** For the MCQ report, not shown to the student */
  topic: string
  image: string
  /** The trainer's explanation, shown after the answer */
  why: string
}
/** An answer given. `right`: null = the trainer reads it, it is not marked */
export interface QuizAnswer extends Given { right: boolean | null }

/** One answer as POST /student-file-progress takes it; the MCQ report reads it back. */
export interface FileMcqAnswer {
  questionId: string
  questionTitle: string
  topic: string
  selectedChoice: string
  given?: ReturnType<typeof givenToSend>
  correctChoice: string
  isCorrect: boolean
}

const placeOf = (q: any): number => {
  const raw = q?.videoTimestamp ?? q?.pageNumber ?? q?.timestamp ?? q?.slideNumber ?? 0
  return typeof raw === "number" ? Math.round(raw) : parseInt(String(raw)) || 0
}

export function quizQuestion(q: any): QuizQuestion {
  const inner = q?.mcqQuestion || q || {}
  return {
    id: String(q?._id || q?.id || ""),
    place: placeOf(q),
    title: mcqText(inner.questionTitle || inner.mcqQuestionTitle || inner.title || "") || "Question",
    topic: String(inner.topic || ""),
    image: inner.questionImage?.imageUrl || inner.questionImageUrl || "",
    why: mcqText(inner.explanation || inner.mcqQuestionDescription || ""),
    ...answerSide(inner),
  }
}

/** The questions a student can be asked: not switched off, and with something to answer. */
export const quizQuestions = (list: any[] | null | undefined): QuizQuestion[] =>
  (list || []).filter(q => q && q.isActive !== false).map(quizQuestion)
    .filter(q => q.id && (isText(q.type) || q.type === "numeric" || (isChoice(q.type) ? q.options : q.pairs || q.items || []).length > 0))

export const quizAnswer = (q: QuizQuestion, given: Given): QuizAnswer => ({ ...given, right: markAnswer(q, given) })

export const answerToSend = (q: QuizQuestion, given: Given): FileMcqAnswer => ({
  questionId: q.id,
  questionTitle: q.title,
  topic: q.topic,
  selectedChoice: answerText(q, given),
  given: givenToSend(q, given),
  correctChoice: rightAnswer(q),
  // The other reports know only right and wrong: an answer nobody marks doesn't count against the student
  isCorrect: markAnswer(q, given) !== false,
})
