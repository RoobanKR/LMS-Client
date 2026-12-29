// The question types of a file's MCQs (Create MCQ in the PPT, PDF, Word and video
// viewers): the nine of an MCQ exercise, and when an answer to one is right. The
// report marks by the same rules (Server utils/mcqTypes.js): what changes here
// changes there.
import { AlignLeft, Binary, BookOpen, CheckSquare, ChevronDown, Equal, List, MoveVertical, ToggleLeft, type LucideIcon } from "lucide-react"

export type McqType =
  | "multiple_choice" | "multiple_select" | "true_false" | "dropdown"
  | "short_answer" | "essay" | "matching" | "ordering" | "numeric"

export const MCQ_TYPES: Record<McqType, { label: string; icon: LucideIcon; colour: string }> = {
  multiple_choice: { label: "Multiple Choice", icon: List, colour: "#7c3aed" },
  multiple_select: { label: "Multiple Select", icon: CheckSquare, colour: "#2563eb" },
  true_false: { label: "True / False", icon: ToggleLeft, colour: "#0d9488" },
  dropdown: { label: "Dropdown", icon: ChevronDown, colour: "#374151" },
  short_answer: { label: "Short Answer", icon: AlignLeft, colour: "#ea580c" },
  essay: { label: "Essay", icon: BookOpen, colour: "#db2777" },
  matching: { label: "Matching", icon: Equal, colour: "#4f46e5" },
  ordering: { label: "Ordering / Sequence", icon: MoveVertical, colour: "#0891b2" },
  numeric: { label: "Numeric", icon: Binary, colour: "#e11d48" },
}
/** As the type menu of the MCQ exercise's form groups them */
export const MCQ_GROUPS: { group: string; types: McqType[] }[] = [
  { group: "Choice", types: ["multiple_choice", "multiple_select", "true_false", "dropdown"] },
  { group: "Text", types: ["short_answer", "essay"] },
  { group: "Complex", types: ["matching", "ordering", "numeric"] },
]

/** One of several options is the answer (or several of them) */
export const isChoice = (t: string) => (MCQ_GROUPS[0].types as string[]).includes(t)
/** The student writes the answer */
export const isText = (t: string) => t === "short_answer" || t === "essay"

/** What is right about a question. Of `expected`, `number`, `pairs` and `items` it has the one of its type. */
export interface AnswerSide {
  type: McqType
  options: { text: string; correct: boolean; image?: string }[]
  /** Short answer, essay: "" = none set, nobody marks it */
  expected?: string
  number?: number | null
  tolerance?: number
  pairs?: { left: string; right: string }[]
  /** Ordering: in the right order */
  items?: string[]
}

/** What a student answers it with */
export interface Given {
  /** The options chosen; -1 = one the trainer has taken out since */
  picks: number[]
  /** What was typed */
  text: string
  /** Matching: what was put at each left item; ordering: the items as arranged */
  rows: string[]
}

/** An MCQ's type; one saved before there were types is multiple choice. */
export function mcqTypeOf(inner: any): McqType {
  const t = String(inner?.mcqQuestionType || "")
  return t === "checkboxes" ? "multiple_select" : t in MCQ_TYPES ? (t as McqType) : "multiple_choice"
}

// Some old options were saved as one character per key
const optionText = (o: any): string =>
  typeof o?.text === "string" ? o.text : Object.entries(o || {})
    .filter(([k]) => !isNaN(Number(k)))
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([, v]) => v)
    .join("")

const toNumber = (v: unknown): number | null => {
  const s = String(v ?? "").trim()
  return s === "" || !Number.isFinite(Number(s)) ? null : Number(s)
}

/** Read from the question as it is stored (its `mcqQuestion`). */
export function answerSide(inner: any): AnswerSide {
  const type = mcqTypeOf(inner)
  if (isChoice(type)) {
    return { type, options: (inner?.options || inner?.mcqQuestionOptions || []).map((o: any) => ({ text: optionText(o), correct: !!o?.isCorrect, image: o?.imageUrl || "" })) }
  }
  if (type === "matching") return { type, options: [], pairs: (inner.matchingPairs || []).map((p: any) => ({ left: String(p?.left || ""), right: String(p?.right || "") })) }
  if (type === "ordering") return { type, options: [], items: [...(inner.orderingItems || [])].sort((a: any, b: any) => (a?.order || 0) - (b?.order || 0)).map((i: any) => String(i?.text || "")) }
  if (type === "numeric") return { type, options: [], number: toNumber(inner.numericAnswer), tolerance: Math.abs(toNumber(inner.numericTolerance) || 0) }
  return { type, options: [], expected: String(inner.shortAnswer || inner.essayAnswer || "").trim() }
}

/** False: no right answer is set, so an answer is neither right nor wrong */
export const isMarked = (q: AnswerSide) => (isText(q.type) ? !!q.expected : q.type !== "numeric" || typeof q.number === "number")

// ── Marking ────────────────────────────────────────────────────────────────

// Words that say nothing about whether an answer is right: as in the MCQ exercise
const STOPWORDS = new Set("the a an is are was were be been being and or of to in on at for with it its this that as by from will can has have had not but they their there then than these those which what when where who how also into about over after before between out up down off again more most some such only own same so too very just should now do does did you your we our he she his her them if because while during each few both any all no nor other here why am i me my".split(" "))
const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []
// "Operating System." and "operating  system" are the same; "C++" and "C" are not
const tight = (s: string) => {
  const t = s.normalize("NFC").toLowerCase().replace(/\s+/g, "")
  return t.replace(/[.,;:!?]+$/, "") || t
}
export const sameText = (a: string, b: string) => tight(a) === tight(b)
/** What was written is the expected answer, or has at least 70 % of its key words. */
function textRight(said: string, expected: string) {
  if (!tight(said)) return false
  if (sameText(said, expected)) return true
  const key = new Set(words(expected).filter(w => w.length > 2 && !STOPWORDS.has(w)))
  const has = new Set(words(said))
  return key.size > 0 && [...key].filter(w => has.has(w)).length / key.size >= 0.7
}

/** The number typed, or null */
export const typedNumber = (s: string) => toNumber(s.replace(/[\s,]/g, ""))
const same = (a: string | undefined, b: string) => (a || "").trim() === b.trim()

/** Per row of a matching or ordering question: is it right? */
export const rowsRight = (q: AnswerSide, rows: string[]): boolean[] =>
  (q.pairs ? q.pairs.map(p => p.right) : q.items || []).map((t, i) => same(rows[i], t))

/** Right, wrong, or null: the question has no right answer set. */
export function markAnswer(q: AnswerSide, g: Given): boolean | null {
  if (!isMarked(q)) return null
  if (q.type === "multiple_select") return q.options.every((o, i) => o.correct === g.picks.includes(i))
  if (isChoice(q.type)) return !!q.options[g.picks[0]]?.correct
  if (q.type === "numeric") {
    const n = typedNumber(g.text)
    // 0.4 is within 0.1 of 0.3, though not for a computer
    return n !== null && Math.abs(n - q.number!) <= (q.tolerance || 0) + 1e-9 * Math.max(1, Math.abs(q.number!))
  }
  if (isText(q.type)) return textRight(g.text, q.expected!)
  return rowsRight(q, g.rows).every(Boolean)
}

// ── In words ───────────────────────────────────────────────────────────────

export const letterOf = (i: number) => String.fromCharCode(65 + i)
/** An option's own mark: T / F, or its letter */
export const markOf = (q: AnswerSide, i: number) => (q.type === "true_false" ? q.options[i]?.text.charAt(0) || letterOf(i) : letterOf(i))
const optionName = (q: AnswerSide, i: number) => q.options[i]?.text.trim() || `Picture ${letterOf(i)}`

/** An answer in one line, as it is kept with the student's name */
export function answerText(q: AnswerSide, g: Given): string {
  if (isChoice(q.type)) return g.picks.map(i => optionName(q, i)).join(", ")
  if (q.type === "matching") return (q.pairs || []).map((p, i) => `${p.left} → ${g.rows[i] || "?"}`).join("; ")
  if (q.type === "ordering") return g.rows.map((t, i) => `${i + 1}. ${t}`).join(", ")
  return g.text.trim()
}

/** The right answer in one line; `letters`: an option with its letter. "" = none is set. */
export function rightAnswer(q: AnswerSide, letters = false): string {
  if (isChoice(q.type)) {
    return q.options.flatMap((o, i) => (o.correct ? [letters && q.type !== "true_false" ? `${letterOf(i)}. ${o.text.trim()}`.trim() : optionName(q, i)] : [])).join(", ")
  }
  if (q.type === "numeric") return typeof q.number === "number" ? `${q.number}${q.tolerance ? ` (± ${q.tolerance})` : ""}` : ""
  if (isText(q.type)) return q.expected || ""
  return answerText(q, { picks: [], text: "", rows: q.pairs ? q.pairs.map(p => p.right) : q.items || [] })
}

/** What an answer chose, as the server keeps it beside the line above: the options'
 *  texts (the address of a picture without one), the items as arranged, or the pairs. */
export function givenToSend(q: AnswerSide, g: Given): (string | { left: string; right: string })[] | undefined {
  if (isChoice(q.type)) return g.picks.map(i => q.options[i]?.text.trim() || q.options[i]?.image || "")
  if (q.type === "matching") return (q.pairs || []).map((p, i) => ({ left: p.left, right: g.rows[i] || "" }))
  return q.type === "ordering" ? g.rows : undefined
}
