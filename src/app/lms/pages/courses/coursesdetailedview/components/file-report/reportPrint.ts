// The file report on paper: rows for the shared Print Preview (Business
// Reports' PrintPreviewModal), as the Daily Report does in dailyPrint.ts.
//   - Question-wise: one row per question
//   - Topic-wise:    one row per topic of the MCQs
//   - Student-wise:  one row per student
//   - Answer sheet:  students down, questions across: 1 correct, 0 wrong,
//                    – not attempted (a coding exercise, or an MCQ without a right
//                    answer: Done); under it, which question is about which topic
//   - Topic marks:   students down, topics across: how many correct
// designedExport.ts sizes some columns by their exact header words.
import type { FieldRow } from "@/app/lms/pages/businessreports/components/PrintPreviewModal"
import type { ReportAppendix, ReportClientBlock } from "@/app/lms/pages/servicemapping/components/serviceReport"
import { MCQ_TYPES, rightAnswer } from "../quiz/mcqTypes"
import type { PlaceWord } from "../slide-exercise/slideExercises"
import { placeOf, placesText, toneOfPct, topicName, whenText, type FileReportView, type QuestionLine } from "./reportModel"

export type PrintLayout = "questions" | "topics" | "students" | "sheet" | "topicMarks"
/** `mcq`: only for a report with MCQs in it */
export const PRINT_LAYOUTS: { key: PrintLayout; label: string; hint: string; mcq?: true }[] = [
  { key: "sheet", label: "Answer sheet (1 / 0)", hint: "Every student and MCQ: 1 correct, 0 wrong, – not attempted" },
  { key: "topicMarks", label: "Topic marks", hint: "Every student and topic: how many correct", mcq: true },
  { key: "topics", label: "Topic-wise", hint: "One row per topic: attempted, correct % and who needs help", mcq: true },
  { key: "students", label: "Student-wise", hint: "One row per student: attempted, correct, score and remarks" },
  { key: "questions", label: "Question-wise", hint: "One row per question: attempted, correct % and remarks" },
]

type Row = Record<string, string>
const field = (key: string, label: string, column = label, required = false): FieldRow =>
  ({ key, label, required, scope: "service", column, dataKey: key })
const pct = (p: number | null) => (p == null ? "—" : `${p}%`)

const trapText = (l: QuestionLine) =>
  l.trap ? `${l.trap.mark || l.trap.text} (${l.trap.count})` : "—"

export function printTable(view: FileReportView, layout: PrintLayout, word: PlaceWord): { fields: FieldRow[]; enabled: Set<string>; blocks: ReportClientBlock[]; appendix?: ReportAppendix[] } {
  let fields: FieldRow[]
  let rows: Row[]
  const off = new Set<string>()
  const place = word === "Video" ? "Time" : word
  const total = view.students.length
  let appendix: ReportAppendix[] | undefined

  if (layout === "topics") {
    fields = [
      field("topic", "Topic", "Topic", true),
      field("places", `${place}s`, place),
      field("mcqs", "Number of MCQs", "MCQs"),
      field("answered", "Attempted"),
      field("correct", "Correct answers", "Correct"),
      field("correctPct", "Correct %"),
      field("help", "Students who need help", "Needs help"),
      field("remarks", "Remarks"),
    ]
    rows = view.topics.map(t => ({
      topic: topicName(t.topic),
      places: placesText(word, t.questions.map(l => l.q.position), Infinity).replace(/^(Slide|Page)s? /, ""),
      mcqs: String(t.questions.length),
      answered: `${t.students.length} / ${total}`,
      correct: t.marked ? `${t.correct} / ${t.answers}` : "—",
      correctPct: pct(t.correctPct),
      help: t.students.filter(s => toneOfPct(s.pct) === "bad").map(s => s.student.name).join(", ") || "—",
      remarks: t.remark.text,
    }))
  } else if (layout === "questions") {
    fields = [
      field("place", `${place} (location)`, place),
      field("code", "Question ID", "ID"),
      field("question", "Question", "Question", true),
      ...(view.mcqs ? [field("topic", "Topic")] : []),
      field("type", "Type"),
      field("answered", "Answered", "Attempted"),
      field("missing", "Not answered", "Not attempted"),
      ...(view.mcqs ? [
        field("correct", "Correct"),
        field("correctPct", "Correct %"),
        field("answer", "Right answer"),
        field("trap", "Common wrong answer", "Common wrong"),
      ] : []),
      field("remarks", "Remarks"),
    ]
    off.add("type").add("missing").add("answer")
    rows = view.questions.map(l => ({
      place: placeOf(word, l.q.position).replace(/^(Slide|Page) /, ""),
      code: l.code,
      question: l.text.replace(/\s+/g, " "),
      topic: l.q.topic || "—",
      type: l.side ? MCQ_TYPES[l.side.type].label : "Coding",
      answered: `${l.done.length} / ${total}`,
      missing: String(l.missing.length),
      correct: l.marked ? String(l.correct) : "—",
      correctPct: pct(l.correctPct),
      answer: (l.side && rightAnswer(l.side, true)) || "—",
      trap: trapText(l),
      remarks: l.remark.text,
    }))
  } else {
    fields = [field("regNo", "Register No", "Reg No"), field("student", "Student Name", "Student", true), field("batch", "Batch"), field("email", "Email")]
    off.add("email")
    if (layout === "students") {
      fields.push(
        ...(view.mcqs ? [field("mcq", "MCQs attempted", "Attempted"), field("correct", "Correct"), field("score", "Score %")] : []),
        ...(view.codes ? [field("coding", "Coding attempted", "Coding")] : []),
        field("last", "Last activity"),
        field("remarks", "Remarks"),
      )
    } else {
      off.add("batch")
      fields.push(
        ...(layout === "sheet"
          ? view.questions.map((l, i) => ({ ...field(`q${i}`, `${l.code} · ${placeOf(word, l.q.position)}`, l.code), number: true }))
          : view.topics.map((t, i) => ({ ...field(`t${i}`, topicName(t.topic), t.marked ? `${topicName(t.topic)} (out of ${t.marked})` : topicName(t.topic)), number: true }))),
        ...(view.mcqs ? [field("mcq", "MCQs attempted", "Attempted"), field("correct", "Correct"), field("score", "Score %")] : []),
      )
    }
    if (layout === "sheet" && view.mcqs) {
      appendix = [{
        title: "Topics of the questions", headers: ["ID", place, "Topic"], widths: [12, 14, 74], leftAligned: [1, 2],
        rows: view.questions.filter(l => l.q.kind === "mcq").map(l => ({ cells: [l.code, placeOf(word, l.q.position), topicName(l.q.topic)] })),
      }]
    }
    const marks = view.topics.map(t => new Map(t.students.map(s => [s.student.id, t.marked ? String(s.correct) : "Done"])))
    rows = view.students.map(l => ({
      regNo: l.student.regNo || "—",
      student: l.student.name,
      batch: l.batch || "—",
      email: l.student.email || "—",
      mcq: `${l.mcqDone} / ${view.mcqs}`,
      correct: view.marked ? `${l.mcqCorrect} / ${view.marked}` : "—",
      score: pct(l.scorePct),
      coding: `${l.codeDone} / ${view.codes}`,
      last: whenText(l.last),
      remarks: l.remark.text,
      ...Object.fromEntries(l.marks.map((m, i) => [`q${i}`, !m ? "–" : m.kind === "code" || m.answer.correct === null ? "Done" : m.answer.correct ? "1" : "0"])),
      ...Object.fromEntries(marks.map((m, i) => [`t${i}`, m.get(l.student.id) ?? "–"])),
    }))
  }
  return {
    fields,
    enabled: new Set(fields.map(f => f.key).filter(k => !off.has(k))),
    blocks: rows.length ? [{ client: "", business: "", services: rows }] : [],
    appendix,
  }
}
