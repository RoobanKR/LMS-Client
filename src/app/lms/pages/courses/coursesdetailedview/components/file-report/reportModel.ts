// The report on one file's MCQs and coding exercises (Report in a PPT / PDF /
// Word / video viewer): what the server sends (Server: fileReportController.js)
// counted per question and per student. Counting only, no React.
import { mcqText } from "../mcqText"
import { clock, placeName, type PlaceWord } from "../slide-exercise/slideExercises"

export interface ReportOption { text: string; correct: boolean; image?: string }
export interface ReportQuestion {
  id: string
  kind: "mcq" | "code"
  position: number // slide / page number, or the second of a video
  title: string
  /** What an MCQ is about; empty on those made before it was asked */
  topic?: string
  options?: ReportOption[]
  exercise?: string
  module?: string
}
export interface ReportStudent {
  id: string
  name: string
  regNo: string
  email: string
  batchIds: string[]
  /** A trial participant: only in the Live MCQ window, and never counted */
  isTrial?: boolean
}
export interface ReportAnswer { studentId: string; questionId: string; pick: number; text: string; correct: boolean; tries: number; at: string | null }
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

export type KindFilter = "all" | "mcq" | "code"
export type Tone = "good" | "warn" | "bad" | "idle"
export interface Remark { text: string; tone: Tone }

/** What one student did on one question; absent when nothing. */
export type Mark =
  | { kind: "mcq"; student: ReportStudent; answer: ReportAnswer }
  | { kind: "code"; student: ReportStudent; run: ReportRun }

export interface QuestionLine {
  q: ReportQuestion
  code: string // "M1", "C2": numbered through the file, whatever is filtered
  text: string
  done: Mark[]
  missing: ReportStudent[]
  correct: number
  correctPct: number | null
  picks: number[] // per option
  otherPicks: number // answers whose option has since been changed
  /** The wrong option picked most, when two or more picked it */
  trap: { index: number; count: number } | null
  remark: Remark
}
export interface StudentLine {
  student: ReportStudent
  batch: string
  marks: (Mark | null)[] // in the order of the questions
  mcqDone: number
  mcqCorrect: number
  codeDone: number
  /** Correct out of all the MCQs of the file; null when it has none */
  scorePct: number | null
  last: string | null
  remark: Remark
}
/** The MCQs of one topic taken together. */
export interface TopicLine {
  topic: string // "" = the MCQs without one, always last
  questions: QuestionLine[]
  answers: number
  correct: number
  correctPct: number | null
  /** Who answered any of them, the weakest first; `pct` of what they answered */
  students: { student: ReportStudent; done: number; correct: number; pct: number }[]
  missing: ReportStudent[]
  remark: Remark
}
export interface FileReportView {
  questions: QuestionLine[]
  topics: TopicLine[]
  students: StudentLine[]
  mcqs: number
  codes: number
  attended: number
  finished: number
  /** Correct out of the MCQs answered */
  accuracyPct: number | null
}

export const letterOf = (i: number) => String.fromCharCode(65 + i)
export const wordOf = (fileType: string): PlaceWord => (fileType === "video" ? "Video" : fileType === "ppt" ? "Slide" : "Page")
export const placeOf = (word: PlaceWord, position: number) => (position > 0 || word === "Video" ? placeName(word, position) : "—")
export const pctOf = (part: number, whole: number): number | null => (whole ? Math.round((part / whole) * 100) : null)
export const topicName = (topic?: string) => topic || "No topic"

const GOOD = 80
const WEAK = 50

export const toneOfPct = (p: number | null): Tone => (p == null ? "idle" : p >= GOOD ? "good" : p >= WEAK ? "warn" : "bad")

/** One question, or the MCQs of a topic. */
function questionRemark(kind: ReportQuestion["kind"], done: number, total: number, correctPct: number | null): Remark {
  if (!done) return { text: "Not attended yet", tone: "idle" }
  const few = done * 2 < total // under half the class: too early to judge
  if (kind === "code") {
    if (done === total) return { text: "All attended", tone: "good" }
    return few ? { text: "Few attended", tone: "bad" } : { text: `${total - done} yet to attend`, tone: "warn" }
  }
  if (few) return { text: "Few answered", tone: "idle" }
  const p = correctPct ?? 0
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

export function buildView(data: FileReportData, { word, batchId, kind }: { word: PlaceWord; batchId: string; kind: KindFilter }): FileReportView {
  const counts = { mcq: 0, code: 0 }
  const questions = [...data.questions]
    .sort((a, b) => a.position - b.position || (a.kind === b.kind ? 0 : a.kind === "mcq" ? -1 : 1))
    .map(q => ({ q, code: `${q.kind === "mcq" ? "M" : "C"}${++counts[q.kind]}` }))
    .filter(({ q }) => kind === "all" || q.kind === kind)
  const students = data.students
    .filter(s => !s.isTrial && (!batchId || s.batchIds.includes(batchId)))
    .sort((a, b) => a.name.localeCompare(b.name))

  const marks = new Map<string, Mark>()
  const byId = new Map(students.map(s => [s.id, s]))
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
    const picks = (q.options || []).map(() => 0)
    let correct = 0
    let otherPicks = 0
    for (const s of students) {
      const m = marks.get(`${s.id}:${q.id}`)
      if (!m) { missing.push(s); continue }
      done.push(m)
      if (m.kind !== "mcq") continue
      if (m.answer.correct) correct++
      if (m.answer.pick >= 0 && m.answer.pick < picks.length) picks[m.answer.pick]++
      else otherPicks++
    }
    let trap: QuestionLine["trap"] = null
    picks.forEach((count, index) => {
      if (!q.options![index].correct && count >= 2 && count > (trap?.count ?? 0)) trap = { index, count }
    })
    const correctPct = q.kind === "mcq" ? pctOf(correct, done.length) : null
    return {
      q, code, text: mcqText(q.title) || "Untitled question", done, missing, correct, correctPct, picks, otherPicks, trap,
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
      return { student, done: given.length, correct, pct: pctOf(correct, given.length) ?? 0 }
    })
    const attended = own.filter(s => s.done).sort((a, b) => a.pct - b.pct)
    const answers = attended.reduce((n, s) => n + s.done, 0)
    const correct = attended.reduce((n, s) => n + s.correct, 0)
    const correctPct = pctOf(correct, answers)
    return {
      topic: list[0].q.topic || "", questions: list, answers, correct, correctPct,
      students: attended,
      missing: own.filter(s => !s.done).map(s => s.student),
      remark: questionRemark("mcq", attended.length, students.length, correctPct),
    }
  }).sort((a, b) => Number(!a.topic) - Number(!b.topic))

  const batchName = new Map(data.batches.map(b => [b.id, b.name]))
  const mcqs = questions.filter(({ q }) => q.kind === "mcq").length
  const codes = questions.length - mcqs
  const list = questions.map(({ q }) => q)
  const studentLines = students.map((student): StudentLine => {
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
      marks: own, mcqDone, mcqCorrect, codeDone, scorePct: pctOf(mcqCorrect, mcqs), last,
    }
    return { ...line, remark: studentRemark(line, list, word) }
  })

  const answered = studentLines.reduce((n, l) => n + l.mcqDone, 0)
  return {
    questions: questionLines,
    topics,
    students: studentLines,
    mcqs, codes,
    attended: studentLines.filter(l => l.mcqDone || l.codeDone).length,
    finished: list.length ? studentLines.filter(l => l.marks.every(Boolean)).length : 0,
    accuracyPct: pctOf(studentLines.reduce((n, l) => n + l.mcqCorrect, 0), answered),
  }
}

export const whenText = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "—"
