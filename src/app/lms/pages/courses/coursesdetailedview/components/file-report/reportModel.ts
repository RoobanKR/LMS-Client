// The report on one file's MCQs and coding exercises (StudentReport.tsx): what the
// server sends (Server: fileReportController.js) counted per question and per
// student. Counting only, no React.
import { mcqText } from "../mcqText"
import { isChoice, isMarked, isText, markOf, rowsRight, sameText, typedNumber, type AnswerSide } from "../quiz/mcqTypes"
import { clock, placeName, type PlaceWord } from "../slide-exercise/slideExercises"

/** An MCQ also has its type and what is right about it (AnswerSide). */
export interface ReportQuestion extends Partial<AnswerSide> {
  id: string
  kind: "mcq" | "code"
  position: number // slide / page number, or the second of a video
  title: string
  /** What an MCQ is about; empty on those made before it was asked */
  topic?: string
  exercise?: string
  module?: string
}
export interface ReportStudent {
  id: string
  name: string
  regNo: string
  email: string
  batchIds: string[]
  /** A trial participant: seen on the screen, never counted or printed */
  isTrial?: boolean
}
export interface ReportAnswer {
  studentId: string
  questionId: string
  /** The option chosen; `picks`: all of them. -1 = one the trainer has changed since */
  pick: number
  picks?: number[]
  /** Matching: what was put at each left item; ordering: the items as arranged */
  rows?: string[]
  text: string
  /** null: the question has no right answer set, the trainer reads what was written */
  correct: boolean | null
  tries: number
  at: string | null
}
export interface ReportRun { studentId: string; questionId: string; runs: number; language: string; at: string | null }
export interface FileReportData {
  courseName: string
  nodeTitle: string
  fileName: string
  questions: ReportQuestion[]
  batches: { id: string; name: string }[]
  students: ReportStudent[]
  answers: ReportAnswer[]
  runs: ReportRun[]
  /** Student id -> the furthest slide / page they have reached */
  reached: Record<string, number>
}

export type Tone = "good" | "warn" | "bad" | "idle"
export interface Remark { text: string; tone: Tone }

interface McqMark { kind: "mcq"; student: ReportStudent; answer: ReportAnswer }
/** What one student did on one question; absent when nothing. */
export type Mark = McqMark | { kind: "code"; student: ReportStudent; run: ReportRun }

/** One line of an MCQ's answers: an option, something written, or a row of a
 *  matching or ordering question. */
export interface AnswerRow {
  /** The option's letter, the row's number; "" of something written */
  mark: string
  text: string
  image?: string
  /** Matching: what goes with it */
  goal?: string
  /** null: nobody marks it */
  right: boolean | null
  /** Who chose or wrote it; of a matching or ordering row, who had it right… */
  who: ReportStudent[]
  /** … and who hadn't */
  wrong?: ReportStudent[]
}

export interface QuestionLine {
  q: ReportQuestion
  code: string // "M1", "C2": numbered through the file, whatever is filtered
  text: string
  /** An MCQ's type and right answer; null for a coding question */
  side: AnswerSide | null
  /** It has a right answer to be marked with */
  marked: boolean
  done: Mark[]
  missing: ReportStudent[]
  correct: number
  correctPct: number | null // null: nobody answered, or it isn't marked
  rows: AnswerRow[]
  otherPicks: number // answers whose option has since been changed
  /** The wrong answer given most, when two or more gave it */
  trap: { mark: string; text: string; count: number } | null
  remark: Remark
}
export interface StudentLine {
  student: ReportStudent
  batch: string
  marks: (Mark | null)[] // in the order of the questions
  mcqDone: number
  mcqCorrect: number
  codeDone: number
  /** Correct out of all the marked MCQs of the file; null when it has none */
  scorePct: number | null
  last: string | null
  remark: Remark
}
/** The MCQs of one topic taken together. */
export interface TopicLine {
  topic: string // "" = the MCQs without one, always last
  questions: QuestionLine[]
  /** How many of them are marked */
  marked: number
  /** Answers that are marked, and those of them that are right */
  answers: number
  correct: number
  correctPct: number | null
  /** Who answered any of them, the weakest first; `done`: marked answers, `pct` of them right (null: none is marked) */
  students: { student: ReportStudent; done: number; correct: number; pct: number | null }[]
  missing: ReportStudent[]
  remark: Remark
}
export interface FileReportView {
  questions: QuestionLine[]
  topics: TopicLine[]
  students: StudentLine[]
  /** The trial participants, who are in none of the figures */
  trials: StudentLine[]
  mcqs: number
  /** Of the MCQs, those with a right answer to be marked with */
  marked: number
  codes: number
  attended: number
  finished: number
  /** Answers that are marked, by all students, and those of them that are right */
  answers: number
  correct: number
}

export const wordOf = (fileType: string): PlaceWord => (fileType === "video" ? "Video" : fileType === "ppt" ? "Slide" : "Page")
export const placeOf = (word: PlaceWord, position: number) => (position > 0 || word === "Video" ? placeName(word, position) : "—")
export const pctOf = (part: number, whole: number): number | null => (whole ? Math.round((part / whole) * 100) : null)
export const topicName = (topic?: string) => topic || "No topic"

const GOOD = 80
const WEAK = 50

export const toneOfPct = (p: number | null): Tone => (p == null ? "idle" : p >= GOOD ? "good" : p >= WEAK ? "warn" : "bad")

/** One question, or the MCQs of a topic. */
function questionRemark(kind: ReportQuestion["kind"], done: number, total: number, correctPct: number | null): Remark {
  if (!done) return { text: "Not attempted yet", tone: "idle" }
  const few = done * 2 < total // under half the class: too early to judge
  if (kind === "code") {
    if (done === total) return { text: "All attempted", tone: "good" }
    return few ? { text: "Few attempted", tone: "bad" } : { text: `${total - done} yet to attempt`, tone: "warn" }
  }
  if (few) return { text: "Few answered", tone: "idle" }
  if (correctPct == null) return { text: "For you to read", tone: "idle" }
  const p = correctPct
  if (p >= GOOD) return { text: "Well understood", tone: "good" }
  if (p >= WEAK) return { text: "Revise briefly", tone: "warn" }
  return { text: "Explain again", tone: "bad" }
}

/** "Slides 3, 7", "Page 4", "1:20, 3:05" */
export function placesText(word: PlaceWord, positions: number[], max = 4): string {
  const all = [...new Set(positions)]
  const shown = all.slice(0, max).map(p => (word === "Video" ? clock(p) : String(p))).join(", ")
  const more = all.length > max ? ` +${all.length - max}` : ""
  return word === "Video" ? `${shown}${more}` : `${word}${all.length > 1 ? "s" : ""} ${shown}${more}`
}

function studentRemark(l: Omit<StudentLine, "remark">, questions: ReportQuestion[], word: PlaceWord): Remark {
  if (!l.mcqDone && !l.codeDone) return { text: "Not started", tone: "idle" }
  const pending = questions.filter((_, i) => !l.marks[i]).map(q => q.position)
  if (pending.length) return { text: `Pending: ${placesText(word, pending)}`, tone: "warn" }
  if (l.scorePct != null && l.scorePct < WEAK) return { text: "Completed, needs help", tone: "bad" }
  return { text: "Completed", tone: "good" }
}

// ─── An MCQ's answers, added up ───────────────────

const picksOf = (a: ReportAnswer) => a.picks || [a.pick]

function answerRows(side: AnswerSide, done: McqMark[]): AnswerRow[] {
  const those = (has: (a: ReportAnswer) => boolean) => done.filter(m => has(m.answer)).map(m => m.student)
  if (isChoice(side.type)) {
    // A box of the form left empty is no option
    return side.options.flatMap((o, i) => (o.text.trim() || o.image
      ? [{ mark: markOf(side, i), text: o.text, image: o.image, right: o.correct, who: those(a => picksOf(a).includes(i)) }] : []))
  }
  if (!isText(side.type) && side.type !== "numeric") {
    const rows = side.pairs ? side.pairs.map(p => ({ text: p.left, goal: p.right })) : (side.items || []).map(text => ({ text }))
    return rows.map((r, i) => {
      const has = (a: ReportAnswer) => rowsRight(side, a.rows || [])[i]
      return { mark: String(i + 1), ...r, right: true, who: those(has), wrong: those(a => !has(a)) }
    })
  }
  // Written: an answer that many gave is one line, the most given first. Essays are read one by one
  const same = (a: string, b: string) => (side.type === "numeric" && typedNumber(a) !== null ? typedNumber(a) === typedNumber(b) : sameText(a, b))
  const list: AnswerRow[] = []
  for (const { student, answer } of done) {
    const known = side.type !== "essay" && list.find(r => same(r.text, answer.text))
    if (known) known.who.push(student)
    else list.push({ mark: "", text: answer.text, right: answer.correct, who: [student] })
  }
  return list.sort((a, b) => b.who.length - a.who.length)
}

/** The wrong answer given most, when two or more gave it. */
function trapOf(side: AnswerSide, rows: AnswerRow[], done: McqMark[]): QuestionLine["trap"] {
  const wrong = new Map<string, NonNullable<QuestionLine["trap"]>>()
  if (rows.some(r => r.wrong)) {
    for (const { answer: { rows: put = [] } } of done) {
      rowsRight(side, put).forEach((right, i) => {
        if (right || !put[i]) return
        const text = side.pairs ? `${side.pairs[i].left} → ${put[i]}` : `${i + 1}. ${put[i]}`
        wrong.set(text, { mark: "", text, count: (wrong.get(text)?.count || 0) + 1 })
      })
    }
  } else rows.forEach((r, i) => { if (r.right === false) wrong.set(String(i), { mark: r.mark, text: r.text.trim() || "Image", count: r.who.length }) })
  return [...wrong.values()].filter(w => w.count >= 2).sort((a, b) => b.count - a.count)[0] || null
}

/** An answer as short as it fits beside a name: "B", "A, C", "42", "3 of 4". "" for an essay. */
export function briefly(side: AnswerSide, a: ReportAnswer): string {
  if (isChoice(side.type)) return picksOf(a).filter(i => i >= 0).map(i => markOf(side, i)).join(", ")
  if (side.type === "essay") return ""
  if (isText(side.type) || side.type === "numeric") return a.text
  const right = rowsRight(side, a.rows || [])
  return `${right.filter(Boolean).length} of ${right.length}`
}

/** … and in full: an option with its letter. */
export function inFull(side: AnswerSide, a: ReportAnswer): string {
  const picks = isChoice(side.type) && side.type !== "true_false" ? picksOf(a) : []
  return picks.length && !picks.includes(-1) ? picks.map(i => `${markOf(side, i)}. ${side.options[i].text}`.trim()).join(", ") : a.text
}

export function buildView(data: FileReportData, { word, batchId }: { word: PlaceWord; batchId: string }): FileReportView {
  const counts = { mcq: 0, code: 0 }
  const questions = [...data.questions]
    .sort((a, b) => a.position - b.position || (a.kind === b.kind ? 0 : a.kind === "mcq" ? -1 : 1))
    .map(q => ({ q, code: `${q.kind === "mcq" ? "M" : "C"}${++counts[q.kind]}` }))
  const everyone = data.students
    .filter(s => !batchId || s.batchIds.includes(batchId))
    .sort((a, b) => a.name.localeCompare(b.name))
  const students = everyone.filter(s => !s.isTrial)

  const marks = new Map<string, Mark>()
  const byId = new Map(everyone.map(s => [s.id, s]))
  for (const answer of data.answers) {
    const student = byId.get(answer.studentId)
    if (student) marks.set(`${student.id}:${answer.questionId}`, { kind: "mcq", student, answer })
  }
  for (const run of data.runs) {
    const student = byId.get(run.studentId)
    if (student) marks.set(`${student.id}:${run.questionId}`, { kind: "code", student, run })
  }

  const questionLines = questions.map(({ q, code }): QuestionLine => {
    const done: Mark[] = []
    const missing: ReportStudent[] = []
    for (const s of students) {
      const m = marks.get(`${s.id}:${q.id}`)
      if (m) done.push(m)
      else missing.push(s)
    }
    const side: AnswerSide | null = q.kind === "mcq" ? { ...q, type: q.type || "multiple_choice", options: q.options || [] } : null
    const answers = done.flatMap(m => (m.kind === "mcq" ? [m] : []))
    const marked = !!side && isMarked(side)
    const correct = answers.filter(m => m.answer.correct).length
    const correctPct = marked ? pctOf(correct, done.length) : null
    const rows = side ? answerRows(side, answers) : []
    return {
      q, code, text: mcqText(q.title) || "Untitled question", side, marked, done, missing, correct, correctPct, rows,
      otherPicks: side && isChoice(side.type) ? answers.filter(m => picksOf(m.answer).includes(-1)).length : 0,
      trap: side && trapOf(side, rows, answers),
      remark: questionRemark(q.kind, done.length, students.length, correctPct),
    }
  })

  const byTopic = new Map<string, QuestionLine[]>()
  for (const l of questionLines) {
    if (l.q.kind !== "mcq") continue
    const key = (l.q.topic || "").toLowerCase()
    byTopic.set(key, [...(byTopic.get(key) || []), l])
  }
  const topics = [...byTopic.values()].map((list): TopicLine => {
    const own = students.map(student => {
      const given = list.flatMap(l => {
        const m = marks.get(`${student.id}:${l.q.id}`)
        return m?.kind === "mcq" ? [m.answer.correct] : []
      })
      const correct = given.filter(Boolean).length
      const done = given.filter(c => c !== null).length
      return { student, any: given.length > 0, done, correct, pct: pctOf(correct, done) }
    })
    const attended = own.filter(s => s.any).sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101))
    const answers = attended.reduce((n, s) => n + s.done, 0)
    const correct = attended.reduce((n, s) => n + s.correct, 0)
    const correctPct = pctOf(correct, answers)
    return {
      topic: list[0].q.topic || "", questions: list, marked: list.filter(l => l.marked).length, answers, correct, correctPct,
      students: attended,
      missing: own.filter(s => !s.any).map(s => s.student),
      remark: questionRemark("mcq", attended.length, students.length, correctPct),
    }
  }).sort((a, b) => Number(!a.topic) - Number(!b.topic))

  const batchName = new Map(data.batches.map(b => [b.id, b.name]))
  const mcqs = questions.filter(({ q }) => q.kind === "mcq").length
  const marked = questionLines.filter(l => l.marked).length
  const codes = questions.length - mcqs
  const list = questions.map(({ q }) => q)
  const lineOf = (student: ReportStudent): StudentLine => {
    const own = list.map(q => marks.get(`${student.id}:${q.id}`) || null)
    let mcqDone = 0, mcqCorrect = 0, codeDone = 0
    let last: string | null = null
    for (const m of own) {
      if (!m) continue
      if (m.kind === "mcq") { mcqDone++; if (m.answer.correct) mcqCorrect++ } else codeDone++
      const at = m.kind === "mcq" ? m.answer.at : m.run.at
      if (at && (!last || at > last)) last = at
    }
    const line = {
      student,
      batch: student.batchIds.filter(id => !batchId || id === batchId).map(id => batchName.get(id)).filter(Boolean).join(", "),
      marks: own, mcqDone, mcqCorrect, codeDone, scorePct: pctOf(mcqCorrect, marked), last,
    }
    return { ...line, remark: studentRemark(line, list, word) }
  }
  const studentLines = students.map(lineOf)

  return {
    questions: questionLines,
    topics,
    students: studentLines,
    trials: everyone.filter(s => s.isTrial).map(lineOf),
    mcqs, marked, codes,
    attended: studentLines.filter(l => l.mcqDone || l.codeDone).length,
    finished: list.length ? studentLines.filter(l => l.marks.every(Boolean)).length : 0,
    answers: topics.reduce((n, t) => n + t.answers, 0),
    correct: topics.reduce((n, t) => n + t.correct, 0),
  }
}

export const whenText = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "—"
