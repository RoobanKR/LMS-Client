// A file's MCQ (PPT slide, PDF / Word page, moment of a video) as the student's
// quiz shows it, out of the question as it is stored.
import { mcqText } from "../mcqText"

export interface QuizOption {
  text: string
  /** "" = none */
  image: string
  right: boolean
}
export interface QuizQuestion {
  id: string
  /** Its slide, page or second */
  place: number
  title: string
  /** For the MCQ report, not shown to the student */
  topic: string
  image: string
  /** The trainer's explanation, shown after the answer */
  why: string
  options: QuizOption[]
}
/** `pick`: the option chosen, -1 when the trainer has taken it out since. */
export interface QuizAnswer { pick: number; right: boolean }

/** One answer as POST /student-file-progress takes it; the MCQ report reads it back. */
export interface FileMcqAnswer {
  questionId: string
  questionTitle: string
  topic: string
  selectedChoice: string
  correctChoice: string
  isCorrect: boolean
}

export const letterOf = (i: number) => String.fromCharCode(65 + i)

const placeOf = (q: any): number => {
  const raw = q?.videoTimestamp ?? q?.pageNumber ?? q?.timestamp ?? q?.slideNumber ?? 0
  return typeof raw === "number" ? Math.round(raw) : parseInt(String(raw)) || 0
}

// Some old options were saved as one character per key
const optionText = (o: any): string =>
  typeof o?.text === "string" ? o.text : Object.entries(o || {})
    .filter(([k]) => !isNaN(Number(k)))
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, v]) => v)
    .join("")

export function quizQuestion(q: any): QuizQuestion {
  const inner = q?.mcqQuestion || q || {}
  return {
    id: String(q?._id || q?.id || ""),
    place: placeOf(q),
    title: mcqText(inner.questionTitle || inner.mcqQuestionTitle || inner.title || "") || "Question",
    topic: String(inner.topic || ""),
    image: inner.questionImage?.imageUrl || inner.questionImageUrl || "",
    why: mcqText(inner.explanation || inner.mcqQuestionDescription || ""),
    options: (inner.options || inner.mcqQuestionOptions || []).map((o: any) => ({ text: optionText(o), image: o?.imageUrl || "", right: !!o?.isCorrect })),
  }
}

/** The questions a student can be asked: not switched off, and with something to choose. */
export const quizQuestions = (list: any[] | null | undefined): QuizQuestion[] =>
  (list || []).filter(q => q && q.isActive !== false).map(quizQuestion).filter(q => q.id && q.options.length > 0)

export const answerToSend = (q: QuizQuestion, pick: number): FileMcqAnswer => ({
  questionId: q.id,
  questionTitle: q.title,
  topic: q.topic,
  selectedChoice: q.options[pick]?.text || "",
  correctChoice: q.options.find(o => o.right)?.text || "",
  isCorrect: !!q.options[pick]?.right,
})
