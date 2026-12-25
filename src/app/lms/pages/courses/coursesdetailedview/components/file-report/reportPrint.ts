// The file report on paper: rows for the shared Print Preview (Business
// Reports' PrintPreviewModal), as the Daily Report does in dailyPrint.ts.
//   - Question-wise: one row per question
//   - Student-wise:  one row per student
//   - Answer sheet:  students down, questions across: 1 correct, 0 wrong,
//                    – not attended (a coding exercise has no right or wrong: Done)
// designedExport.ts sizes some columns by their exact header words.
import type { FieldRow } from "@/app/lms/pages/businessreports/components/PrintPreviewModal"
import type { ReportClientBlock } from "@/app/lms/pages/servicemapping/components/serviceReport"
import type { PlaceWord } from "../slide-exercise/slideExercises"
import { letterOf, placeOf, whenText, type FileReportView, type QuestionLine } from "./reportModel"

export type PrintLayout = "questions" | "students" | "sheet"
export const PRINT_LAYOUTS: { key: PrintLayout; label: string; hint: string }[] = [
  { key: "sheet", label: "Answer sheet (1 / 0)", hint: "Every student and MCQ: 1 correct, 0 wrong, – not attended" },
  { key: "students", label: "Student-wise", hint: "One row per student: attended, correct, score and remarks" },
  { key: "questions", label: "Question-wise", hint: "One row per question: attended, correct % and remarks" },
]

type Row = Record<string, string>
const field = (key: string, label: string, column = label, required = false): FieldRow =>
  ({ key, label, required, scope: "service", column, dataKey: key })
const pct = (p: number | null) => (p == null ? "—" : `${p}%`)

const trapText = (l: QuestionLine) =>
  l.trap ? `${letterOf(l.trap.index)} (${l.trap.count})` : "—"

export function printTable(view: FileReportView, layout: PrintLayout, word: PlaceWord): { fields: FieldRow[]; enabled: Set<string>; blocks: ReportClientBlock[] } {
  let fields: FieldRow[]
  let rows: Row[]
  const off = new Set<string>()
  const place = word === "Video" ? "Time" : word
  const total = view.students.length

  if (layout === "questions") {
    fields = [
      field("place", `${place} (location)`, place),
      field("code", "Question ID", "ID"),
      field("question", "Question", "Question", true),
      field("type", "Type"),
      field("answered", "Answered", "Attended"),
      field("missing", "Not answered", "Not attended"),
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
      type: l.q.kind === "mcq" ? "MCQ" : "Coding",
      answered: `${l.done.length} / ${total}`,
      missing: String(l.missing.length),
      correct: l.q.kind === "mcq" ? String(l.correct) : "—",
      correctPct: pct(l.correctPct),
      answer: (l.q.options || []).flatMap((o, i) => (o.correct ? [`${letterOf(i)}. ${o.text}`] : [])).join("; ") || "—",
      trap: trapText(l),
      remarks: l.remark.text,
    }))
  } else {
    fields = [field("regNo", "Register No", "Reg No"), field("student", "Student Name", "Student", true), field("batch", "Batch"), field("email", "Email")]
    off.add("email")
    if (layout === "students") {
      fields.push(
        ...(view.mcqs ? [field("mcq", "MCQs attended", "Attended"), field("correct", "Correct"), field("score", "Score %")] : []),
        ...(view.codes ? [field("coding", "Coding attended", "Coding")] : []),
        field("last", "Last activity"),
        field("remarks", "Remarks"),
      )
    } else {
      off.add("batch")
      fields.push(
        ...view.questions.map((l, i) => ({ ...field(`q${i}`, `${l.code} · ${placeOf(word, l.q.position)}`, l.code), number: true })),
        ...(view.mcqs ? [field("mcq", "MCQs attended", "Attended"), field("correct", "Correct"), field("score", "Score %")] : []),
      )
    }
    rows = view.students.map(l => ({
      regNo: l.student.regNo || "—",
      student: l.student.name,
      batch: l.batch || "—",
      email: l.student.email || "—",
      mcq: `${l.mcqDone} / ${view.mcqs}`,
      correct: `${l.mcqCorrect} / ${view.mcqs}`,
      score: pct(l.scorePct),
      coding: `${l.codeDone} / ${view.codes}`,
      last: whenText(l.last),
      remarks: l.remark.text,
      ...Object.fromEntries(l.marks.map((m, i) => [`q${i}`, !m ? "–" : m.kind === "code" ? "Done" : m.answer.correct ? "1" : "0"])),
    }))
  }
  return {
    fields,
    enabled: new Set(fields.map(f => f.key).filter(k => !off.has(k))),
    blocks: rows.length ? [{ client: "", business: "", services: rows }] : [],
  }
}
