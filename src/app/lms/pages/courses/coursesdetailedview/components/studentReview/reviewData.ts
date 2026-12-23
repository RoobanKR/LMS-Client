"use client"

// ════════════════════════════════════════════════════════════════════════════
// Student › Review my answers — data side.
// ----------------------------------------------------------------------------
// After a student submits, the We Do practical / You Do practice rows and the
// You Do assessment cards offer ⋮ › "Review my answers": a read-only copy of
// the questions and what the student handed in (code, MCQ choices, uploads,
// written pages), laid out like the trainer's review console. The marks and
// test results show only while the course's Student view › View grade is on;
// feedback and the reference solution never do, and a hidden test case keeps
// its input and output hidden.
//
// Everything comes from the student's own course payload
// (/getAll/courses-data/:courseId already holds the exercise and the caller's
// own answers), so nothing new is asked of the server. The list stashes a
// trimmed copy in localStorage and opens the review page in a new tab; the page
// falls back to that same payload when the stash is missing (another browser,
// a bookmark).
// ════════════════════════════════════════════════════════════════════════════

import { classCloseMs, resumeDeadlineMs } from "../YouDo/resumeWindow"
import { buildAiTestResultState } from "../lib/aiTestResult"
import type { TestResultCase, TestResultState } from "../multi-file/BottomPanel"
import type { TermLine } from "../multi-file/RunTerminal"
import { studentReviewOf } from "../lib/studentView"
import {
  getDynamicExerciseTotal, getQuestionMaxScore, submissionRank, submissionRecency,
} from "@/app/lms/pages/courses/liveDashboard/utils/computeStudentMarks"

/** A stored record as the payload hands it over (exercise, question, answer). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Loose = Record<string, any>

export const REVIEW_STASH_PREFIX = "student_review_"
export const REVIEW_PAGE = "/lms/pages/courses/coursesdetailedview/review"

export interface StudentReviewContext {
  courseId: string
  courseName?: string
  /** "We_Do" / "You_Do" */
  category: string
  /** "practical", "practice", "assesment" … */
  subcategory: string
  hierarchy?: string[]
  nodeName?: string
}

export interface StudentReviewStash {
  v: 1
  savedAt: number
  exercise: any
  answerEntries: any[]
  context: StudentReviewContext
}

export interface ReviewFile {
  path: string
  name: string
  language: string
  content: string
  isEntryPoint?: boolean
}

export interface ReviewAnswer {
  questionId: string
  codeAnswer: string
  language: string
  files: ReviewFile[]
  othersFiles: { name: string; url: string; mimeType: string }[]
  notionPages?: any
  /** The graded copy's status ("evaluated" = the trainer saved a mark). */
  status: string
  submittedAt?: string
  /** The mark saved with the answer (auto-graded or the trainer's). */
  score: number | null
  /** MCQ: right or wrong. */
  isCorrect?: boolean | null
  /** The stored grading: test cases or AI. */
  evaluationBreakdown?: Loose
  /** What the program printed, saved at submit. */
  runOutput?: Loose
}

export type ReviewQuestionKind = "code" | "mcq" | "others"

// ─── Which records, which questions ─────────────────────────────────────────

const idOf = (v: any): string => (v == null ? "" : String(v))

/** Every answer record of this exercise in the student's answers, wherever the
 *  answers keep it (a grade save once landed a copy under another key). */
export function collectAnswerEntries(exerciseId: string, studentAnswers: any): any[] {
  const id = idOf(exerciseId)
  if (!id || !studentAnswers || typeof studentAnswers !== "object") return []
  const hits: any[] = []
  const seen = new Set<any>()
  const isEntry = (a: any) => a && typeof a === "object" && (idOf(a.exerciseId) === id || idOf(a._id) === id || idOf(a.id) === id)
  const walk = (node: any) => {
    if (!node || typeof node !== "object" || seen.has(node)) return
    seen.add(node)
    if (Array.isArray(node)) {
      node.forEach((x) => { if (isEntry(x)) hits.push(x); else walk(x) })
      return
    }
    Object.values(node).forEach(walk)
  }
  walk(studentAnswers)
  return hits
}

/** The exercise's questions in order, section-based tests included. */
export function questionsOf(exercise: any): any[] {
  const out: any[] = []
  const seen = new Set<string>()
  const add = (q: any, sectionName?: string) => {
    const id = idOf(q?._id)
    if (!q || !id || seen.has(id)) return
    seen.add(id)
    out.push(sectionName ? { ...q, __sectionName: sectionName } : q)
  }
  ;(Array.isArray(exercise?.questions) ? exercise.questions : []).forEach((q: any) => add(q))
  ;(Array.isArray(exercise?.sections) ? exercise.sections : []).forEach((s: any) => {
    const name = String(s?.sectionName || s?.name || s?.title || "").trim()
    ;(Array.isArray(s?.questions) ? s.questions : []).forEach((q: any) => add(q, name || undefined))
  })
  return out
}

/** How many questions each student gets (0 = all of them). */
function configuredCount(exercise: any): number {
  const qc = exercise?.questionConfiguration || {}
  const sum = (o: any) => (Number(o?.easy) || 0) + (Number(o?.medium) || 0) + (Number(o?.hard) || 0)
  const fromCfg = (cfg: any): number => {
    if (!cfg) return 0
    const t = cfg.questionConfigType
    if (t === "levelBased") return sum(cfg.levelBasedCounts)
    if (t === "general") return Number(cfg.generalQuestionCount) || 0
    if (t === "selectionLevel" || t === "selection") return sum(cfg.selectionLevelCounts)
    return sum(cfg.levelBasedCounts) || sum(cfg.selectionLevelCounts) || Number(cfg.generalQuestionCount) || 0
  }
  const type = String(exercise?.exerciseType || "")
  if (type === "MCQ") return Number(qc.mcqQuestionConfiguration?.totalMcqQuestions) || 0
  if (type === "Other") return fromCfg(qc.othersQuestionConfiguration)
  return fromCfg(qc.programmingQuestionConfiguration)
}

const PLACEHOLDER = /^Multi-file project with \d+ files?$/i

/** Does this stored copy hold the student's work (not just a status or a mark)? */
export function hasWork(sub: any): boolean {
  if (!sub) return false
  if (Array.isArray(sub.files) && sub.files.length) return true
  if (Array.isArray(sub.othersFiles) && sub.othersFiles.length) return true
  if (sub.notionPages) return true
  const code = typeof sub.codeAnswer === "string" ? sub.codeAnswer.trim() : ""
  return !!code && !PLACEHOLDER.test(code)
}

const when = (s: any) => String(s?.submittedAt || s?.updatedAt || "")

/** The copy of a question's answer that holds the work, newest first. */
function pickWork(entries: any[], questionId: string): any | null {
  const copies: any[] = []
  entries.forEach((e) => (Array.isArray(e?.questions) ? e.questions : []).forEach((q: any) => {
    if (idOf(q?.questionId) === questionId) copies.push(q)
  }))
  if (!copies.length) return null
  const byNewest = [...copies].sort((a, b) => when(b).localeCompare(when(a)))
  return byNewest.find(hasWork) || byNewest[0]
}

/** The copy that carries the mark: evaluated > solved > submitted > attempted,
 *  newest first (as the trainer's console reads it). */
function pickGraded(entries: Loose[], questionId: string): Loose | null {
  const copies: Loose[] = []
  entries.forEach((e) => (Array.isArray(e?.questions) ? e.questions : []).forEach((q: Loose) => {
    if (idOf(q?.questionId) === questionId) copies.push(q)
  }))
  if (!copies.length) return null
  return [...copies].sort((a, b) => submissionRank(b) - submissionRank(a) || submissionRecency(b).localeCompare(submissionRecency(a)))[0]
}

const ext = (name: string) => (name.split(".").pop() || "").toLowerCase()
const BY_EXT: Record<string, string> = {
  java: "java", py: "python", js: "javascript", jsx: "javascript", mjs: "javascript", ts: "typescript", tsx: "typescript",
  c: "c", h: "c", cpp: "cpp", cc: "cpp", hpp: "cpp", cs: "csharp", sql: "sql", html: "html", htm: "html", css: "css",
  json: "json", md: "markdown", go: "go", rs: "rust", php: "php", rb: "ruby", kt: "kotlin", txt: "plaintext",
}
const EXT_FOR: Record<string, string> = {
  python: "py", javascript: "js", typescript: "ts", java: "java", cpp: "cpp", "c++": "cpp", csharp: "cs", "c#": "cs",
  c: "c", go: "go", sql: "sql", html: "html", css: "css",
}
/** The Monaco language of a file. */
export function monacoLanguage(lang: string | undefined, filename = ""): string {
  const l = String(lang || "").toLowerCase().trim()
  if (/^(postgres(ql)?|mysql|sqlite|oracle|mssql|sql\s*server|plsql)$/.test(l)) return "sql"
  if (l === "c++") return "cpp"
  if (l === "c#" || l === "cs") return "csharp"
  if (l === "js") return "javascript"
  if (l === "py") return "python"
  if (l && !["multi-file", "json", "text", "plaintext", "txt"].includes(l)) return l
  return BY_EXT[ext(filename)] || (l === "json" ? "json" : "plaintext")
}

/** The student's code as files: files[] as handed in, or the one-file codeAnswer. */
function filesOf(sub: any): ReviewFile[] {
  const files = Array.isArray(sub?.files) ? sub.files : []
  if (files.length) {
    return files.map((f: any, i: number) => {
      const name = String(f?.filename || String(f?.path || "").split("/").pop() || `file${i + 1}`)
      const path = String(f?.path || `/${name}`)
      return { path, name, language: monacoLanguage(f?.language, name), content: String(f?.content ?? ""), isEntryPoint: !!f?.isEntryPoint }
    })
  }
  const code = typeof sub?.codeAnswer === "string" ? sub.codeAnswer : ""
  if (!code.trim() || PLACEHOLDER.test(code.trim())) return []
  const language = monacoLanguage(sub?.language)
  const name = `solution.${EXT_FOR[language] || "txt"}`
  return [{ path: `/${name}`, name, language, content: code, isEntryPoint: true }]
}

export function kindOfQuestion(q: any, answer?: ReviewAnswer | null): ReviewQuestionKind {
  if (q?.othersQuestionType === "notion" || q?.othersQuestionType === "file-upload") return "others"
  if (answer?.othersFiles?.length) return "others"
  if (String(q?.questionType || "").toLowerCase() === "mcq" || (!q?.title && q?.mcqQuestionTitle)) return "mcq"
  return "code"
}

export interface ReviewItem {
  question: any
  kind: ReviewQuestionKind
  answer: ReviewAnswer | null
}

/** The questions to show, each with the student's own answer (null = none saved). */
export function buildReviewItems(exercise: any, answerEntries: any[]): ReviewItem[] {
  const all = questionsOf(exercise)
  const answerFor = (q: any): ReviewAnswer | null => {
    const sub = pickWork(answerEntries, idOf(q._id))
    if (!sub) return null
    const graded = pickGraded(answerEntries, idOf(q._id)) || sub
    const score = graded.score ?? sub.score
    return {
      questionId: idOf(q._id),
      codeAnswer: typeof sub.codeAnswer === "string" ? sub.codeAnswer : "",
      language: String(sub.language || ""),
      files: filesOf(sub),
      othersFiles: Array.isArray(sub.othersFiles) ? sub.othersFiles.filter((f: any) => f && f.url) : [],
      notionPages: sub.notionPages,
      status: String(graded.status || sub.status || ""),
      submittedAt: sub.submittedAt || sub.updatedAt,
      score: score == null || score === "" || Number.isNaN(Number(score)) ? null : Number(score),
      isCorrect: sub.isCorrect ?? graded.isCorrect ?? null,
      evaluationBreakdown: sub.evaluationBreakdown || graded.evaluationBreakdown,
      runOutput: sub.runOutput,
    }
  }
  const items = all.map((q) => {
    const answer = answerFor(q)
    return { question: q, kind: kindOfQuestion(q, answer), answer }
  })
  // A test that draws a few questions per student: only the ones this student got.
  const n = configuredCount(exercise)
  if (n > 0 && n < all.length) {
    const got = items.filter((it) => it.answer)
    if (got.length) return got
  }
  return items
}

// ─── Marks, test results, program output ────────────────────────────────────

/** The exercise as the mark helpers read it: section questions included. */
const withAllQuestions = (exercise: Loose) => ({ ...exercise, questions: questionsOf(exercise) })

/** A question's full marks (the Live Dashboard's and the trainer's rules). */
export function questionMaxMarks(exercise: Loose, q: Loose): number {
  return getQuestionMaxScore(withAllQuestions(exercise), q)
}

/** Does this exercise record marks at all? */
export function isGradedExercise(exercise: Loose): boolean {
  return exercise?.isGraded !== false && getDynamicExerciseTotal(withAllQuestions(exercise)) > 0
}

/** The student's mark for one question: an MCQ by its key, anything else as saved. */
export function questionMark(exercise: Loose, item: ReviewItem): { earned: number; max: number } {
  const max = questionMaxMarks(exercise, item.question)
  const a = item.answer
  if (!a) return { earned: 0, max }
  if (a.status !== "evaluated" && item.kind === "mcq") return { earned: a.isCorrect ? max : 0, max }
  return { earned: Math.min(Number(a.score) || 0, max), max }
}

/** The Overall Marks ring: the questions this student got, against the exercise total. */
export function overallMarks(exercise: Loose, items: ReviewItem[]): { earned: number; total: number; attempted: boolean } {
  const total = getDynamicExerciseTotal(withAllQuestions(exercise))
  const attempted = items.some((it) => {
    const a = it.answer
    return !!a && (hasWork(a) || a.isCorrect != null || a.status === "evaluated" || (Number(a.score) || 0) > 0)
  })
  const earned = attempted ? items.reduce((sum, it) => sum + questionMark(exercise, it).earned, 0) : 0
  return { earned: Math.round(earned * 100) / 100, total, attempted }
}

/**
 * The stored grading as the Test Result panel shows it. Hidden cases open as
 * they did after Submit: once every visible case passed, one at a time up to
 * the first that failed; the rest stay hidden (pass / fail only).
 */
export function testResultOf(exercise: Loose, item: ReviewItem): TestResultState | null {
  const bd = item.answer?.evaluationBreakdown
  if (!bd) return null
  const maxMarks = questionMaxMarks(exercise, item.question)
  const score = Number(item.answer?.score) || 0
  if (bd.method === "ai" && bd.ai) return buildAiTestResultState({ ai: bd.ai, score, maxMarks })
  if (bd.method !== "testcase" || !bd.testcase) return null
  const qCases: Loose[] = Array.isArray(item.question?.testCases) ? item.question.testCases : []
  const raw: Loose[] = Array.isArray(bd.testcase.cases) ? bd.testcase.cases : []
  let unlockNext = raw.filter((c) => !c?.hidden).every((c) => !!c?.passed)
  const cases: TestResultCase[] = raw.map((c) => {
    const index = Number(c?.index ?? 0)
    const passed = !!c?.passed
    const src = qCases[index] || {}
    const extra = c?.notRun ? { notRun: true } : {}
    if (!c?.hidden) {
      return {
        index, hidden: false, passed, unlocked: true, runtimeMs: null, ...extra,
        input: String(c?.input || src.input || ""),
        expectedOutput: String(c?.expectedOutput || src.expectedOutput || ""),
        actualOutput: String(c?.actualOutput ?? ""),
        errorMessage: c?.errorMessage,
      } as TestResultCase
    }
    const unlocked = unlockNext
    if (unlocked && !passed) unlockNext = false
    return {
      index, hidden: true, passed, unlocked, runtimeMs: null, ...extra,
      input: unlocked ? String(c?.input ?? "") : "",
      expectedOutput: unlocked ? String(c?.expectedOutput ?? "") : "",
      actualOutput: unlocked ? String(c?.actualOutput ?? "") : "",
      errorMessage: unlocked ? c?.errorMessage : undefined,
    } as TestResultCase
  })
  const passed = typeof bd.testcase.passed === "number" ? bd.testcase.passed : cases.filter((c) => c.passed).length
  const total = typeof bd.testcase.total === "number" ? bd.testcase.total : cases.length
  return {
    status: total > 0 && passed === total ? "accepted" : passed === 0 ? "wrong-answer" : "partial",
    cases, passedCount: passed, totalCount: total, score, maxMarks,
  }
}

const TERM_KINDS = new Set(["stdout", "stderr", "system", "error", "success", "info", "stdin"])

/** What the program printed, saved with the answer at submit, for the Console. */
export function runOutputLines(answer: ReviewAnswer | null): TermLine[] {
  const out: TermLine[] = []
  const add = (kind: string, text: string) =>
    out.push({ id: `r${out.length}`, kind: (TERM_KINDS.has(kind) ? kind : "stdout") as TermLine["kind"], text: text.replace(/\n$/, "") })
  const ro = answer?.runOutput
  if (ro && Array.isArray(ro.lines) && ro.lines.length) {
    const when = ro.ranAt
      ? new Date(ro.ranAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" })
      : ""
    add("system", ro.source === "auto"
      ? `Output of your submitted code, run once with the sample input${when ? ` · ${when}` : ""}`
      : `Output of your last run before submitting${when ? ` · ${when}` : ""}`)
    if (ro.stale) add("info", "The code was changed after this run, so this output may not match the submitted code.")
    if (ro.source === "auto" && ro.stdin) {
      add("system", "Input:")
      String(ro.stdin).split("\n").forEach((l) => add("stdin", l))
      add("system", "Output:")
    }
    // A live console saved its output in pieces: join them back into lines.
    let buf: { kind: string; text: string } | null = null
    const flush = () => {
      if (!buf) return
      const { kind, text } = buf
      const parts = text.split("\n")
      parts.forEach((l, i) => { if (i < parts.length - 1 || l) add(kind, l) })
      buf = null
    }
    for (const l of ro.lines) {
      const kind = String(l?.kind || "stdout")
      const text = String(l?.text ?? "")
      if (l?.inline) {
        if (buf && buf.kind === kind) buf.text += text
        else { flush(); buf = { kind, text } }
      } else { flush(); add(kind, text) }
    }
    flush()
    if (ro.truncated) add("info", "… output trimmed.")
  } else {
    add("info", answer && hasWork(answer) ? "No program output was saved with this answer." : "Nothing was handed in for this question.")
  }
  return out
}

/** When the student last handed this in. */
export function submittedAtOf(answerEntries: any[]): string | null {
  const stamps = answerEntries.flatMap((e) => [e?.lastTestSubmittedAt, ...(Array.isArray(e?.questions) ? e.questions.map((q: any) => q?.submittedAt) : [])])
    .filter(Boolean).map(String).sort()
  return stamps.length ? stamps[stamps.length - 1] : null
}

// ─── When an assessment's review opens ──────────────────────────────────────

/** A You Do test (not practice) — its review waits until nobody can still write it. */
export function isAssessmentReview(ctx: Pick<StudentReviewContext, "category" | "subcategory">): boolean {
  return String(ctx.category) === "You_Do" && !/practice/i.test(String(ctx.subcategory || ""))
}

/**
 * When an assessment's review opens: once the class can no longer write it —
 * its close (end, grace or cut-off), plus one test-length for an attempt still
 * under way after the close. null = open now (no end set).
 */
export function reviewOpensAtMs(exercise: any): number | null {
  const close = classCloseMs(exercise?.availabilityPeriod || {})
  if (close == null) return null
  const info = exercise?.exerciseInformation || {}
  const minutes = info.isTimeBased === false ? 0 : Number(info.totalDuration) || 0
  return resumeDeadlineMs(close, minutes * 60)
}

// ─── Stash + open ───────────────────────────────────────────────────────────

const pick = (o: any, keys: string[]) => {
  const out: any = {}
  if (!o || typeof o !== "object") return out
  keys.forEach((k) => { if (o[k] !== undefined) out[k] = o[k] })
  return out
}

/** A question with only what the review shows: never solutions, correct
 *  options, expected answers or a hidden test case's input and output. */
export function trimQuestion(q: any): any {
  const out = pick(q, [
    "_id", "questionType", "sequence", "sectionId", "title", "description", "sampleInput", "sampleOutput", "constraints",
    "difficulty", "mcqQuestionDifficulty", "score", "points", "mcqQuestionScore",
    "isDatabase", "databaseType", "codeSetupLanguage",
    "mcqQuestionTitle", "mcqQuestionDescription", "mcqQuestionType",
    "mcqQuestionImageUrl", "mcqQuestionImageAlignment", "mcqQuestionImageSizePercent",
    "othersQuestionType", "othersDescription", "questionContent", "attachments",
    "descriptionImageUrl", "descriptionImageAlignment", "descriptionImageSizePercent",
    "__sectionName",
  ])
  if (Array.isArray(q?.mcqQuestionOptions)) out.mcqQuestionOptions = q.mcqQuestionOptions.map((o: any) => pick(o, ["_id", "text", "imageUrl"]))
  if (Array.isArray(q?.matchingPairs)) out.matchingPairs = q.matchingPairs.map((p: any) => pick(p, ["_id", "left"]))
  if (Array.isArray(q?.orderingItems)) out.orderingItems = q.orderingItems.map((it: any) => pick(it, ["_id", "text"]))
  if (Array.isArray(q?.testCases)) {
    out.testCases = q.testCases.map((tc: Loose) => (tc?.isHidden
      ? { isHidden: true, input: "", expectedOutput: "" }
      : { ...pick(tc, ["input", "expectedOutput", "explanation"]), isHidden: false }))
  }
  return out
}

export function trimExercise(ex: any): any {
  return {
    ...pick(ex, ["_id", "exerciseType", "isSectionBased", "availabilityPeriod", "questionConfiguration", "scoreSettings", "isGraded", "evaluationMethod"]),
    // Notifications › Student settings: which screen the review opens.
    notificationSettings: { studentReview: studentReviewOf(ex) },
    exerciseInformation: pick(ex?.exerciseInformation, [
      "exerciseId", "exerciseName", "exerciseLevel", "totalDuration", "isTimeBased", "selectedModule", "selectedLanguages", "testType", "totalMarks",
    ]),
    programmingSettings: pick(ex?.programmingSettings, ["selectedModule", "selectedLanguages"]),
    questions: (Array.isArray(ex?.questions) ? ex.questions : []).map(trimQuestion),
    sections: (Array.isArray(ex?.sections) ? ex.sections : []).map((s: any) => ({
      ...pick(s, ["_id", "sectionName", "name", "title"]),
      questions: (Array.isArray(s?.questions) ? s.questions : []).map(trimQuestion),
    })),
  }
}

/** An answer record with the student's work, its mark, its stored grading and
 *  program output: no feedback. */
export function trimAnswerEntry(e: any): any {
  return {
    ...pick(e, ["exerciseId", "testSubmissions", "lastTestSubmittedAt", "updatedAt", "status"]),
    questions: (Array.isArray(e?.questions) ? e.questions : []).map((q: any) => ({
      ...pick(q, [
        "questionId", "codeAnswer", "language", "othersFiles", "notionPages", "status", "submittedAt", "updatedAt", "evaluatedAt",
        "score", "isCorrect", "evaluationBreakdown", "runOutput",
      ]),
      files: (Array.isArray(q?.files) ? q.files : []).map((f: any) => pick(f, ["path", "filename", "content", "language", "isEntryPoint"])),
    })),
  }
}

export function reviewUrl(exerciseId: string, ctx: StudentReviewContext): string {
  const p = new URLSearchParams({
    exerciseId: idOf(exerciseId),
    courseId: ctx.courseId || "",
    category: ctx.category || "",
    subcategory: ctx.subcategory || "",
  })
  return `${REVIEW_PAGE}?${p.toString()}`
}

/** Stash this exercise + the student's own answers and open the review in a new tab. */
export function openStudentReview(exercise: any, studentAnswers: any, ctx: StudentReviewContext): void {
  if (typeof window === "undefined" || !exercise?._id) return
  const stash: StudentReviewStash = {
    v: 1,
    savedAt: Date.now(),
    exercise: trimExercise(exercise),
    answerEntries: collectAnswerEntries(exercise._id, studentAnswers).map(trimAnswerEntry),
    context: { ...ctx, hierarchy: Array.isArray(ctx.hierarchy) ? ctx.hierarchy.filter(Boolean).map(String) : [] },
  }
  try { window.localStorage.setItem(REVIEW_STASH_PREFIX + exercise._id, JSON.stringify(stash)) } catch { /* quota: the page loads it itself */ }
  window.open(reviewUrl(exercise._id, ctx), "_blank", "noopener,noreferrer")
}

export function readReviewStash(exerciseId: string): StudentReviewStash | null {
  if (typeof window === "undefined" || !exerciseId) return null
  try {
    const raw = window.localStorage.getItem(REVIEW_STASH_PREFIX + exerciseId)
    if (!raw) return null
    const s = JSON.parse(raw)
    return s && s.v === 1 && s.exercise && Array.isArray(s.answerEntries) ? (s as StudentReviewStash) : null
  } catch { return null }
}

// ─── Fallback: find it in the student's course payload ──────────────────────

/** The exercise (and where it sits) in a /getAll/courses-data payload. */
export function findExerciseInCourse(course: any, exerciseId: string): { exercise: any; category: string; subcategory: string; hierarchy: string[] } | null {
  const id = idOf(exerciseId)
  let found: { exercise: any; category: string; subcategory: string; hierarchy: string[] } | null = null
  const visit = (node: any, trail: string[]) => {
    if (found || !node || typeof node !== "object") return
    const here = [...trail, String(node.title || node.name || "")].filter(Boolean)
    for (const tab of ["We_Do", "You_Do"]) {
      const map = node.pedagogy?.[tab]
      if (!map || typeof map !== "object") continue
      for (const [sub, arr] of Object.entries(map)) {
        const list = Array.isArray(arr) ? arr : []
        const ex = list.find((x: any) => idOf(x?._id) === id)
        if (ex) { found = { exercise: ex, category: tab, subcategory: sub, hierarchy: here }; return }
      }
    }
    ;["subModules", "topics", "subTopics"].forEach((k) => (Array.isArray(node[k]) ? node[k] : []).forEach((n: any) => visit(n, here)))
  }
  ;(Array.isArray(course?.modules) ? course.modules : []).forEach((m: any) => visit(m, []))
  return found
}

/** The signed-in student's own answers in a /getAll/courses-data payload. */
export function ownAnswersInCourse(course: any, courseId: string, userId: string | null): any {
  if (!course || !userId) return null
  const me = (Array.isArray(course.batchAndParticipants) ? course.batchAndParticipants : [])
    .flatMap((b: any) => (Array.isArray(b?.users) ? b.users : []))
    .find((p: any) => idOf(p?.user?._id) === idOf(userId))
  const entry = (Array.isArray(me?.user?.courses) ? me.user.courses : []).find((c: any) => idOf(c?.courseId) === idOf(courseId))
  return entry?.answers ?? null
}
