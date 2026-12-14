"use client"

// ════════════════════════════════════════════════════════════════════════════
// Student › Review my answers — data side.
// ----------------------------------------------------------------------------
// After a student submits, the We Do practical / You Do practice rows and the
// You Do assessment cards offer ⋮ › "Review my answers": a read-only copy of
// the questions and what the student handed in (code, MCQ choices, uploads,
// written pages). No marks, results, feedback, test cases or solutions.
//
// Everything comes from the student's own course payload
// (/getAll/courses-data/:courseId already holds the exercise and the caller's
// own answers), so nothing new is asked of the server. The list stashes a
// trimmed copy in localStorage and opens the review page in a new tab; the page
// falls back to that same payload when the stash is missing (another browser,
// a bookmark).
// ════════════════════════════════════════════════════════════════════════════

import { classCloseMs, resumeDeadlineMs } from "../YouDo/resumeWindow"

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
  status: string
  submittedAt?: string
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
    return {
      questionId: idOf(q._id),
      codeAnswer: typeof sub.codeAnswer === "string" ? sub.codeAnswer : "",
      language: String(sub.language || ""),
      files: filesOf(sub),
      othersFiles: Array.isArray(sub.othersFiles) ? sub.othersFiles.filter((f: any) => f && f.url) : [],
      notionPages: sub.notionPages,
      status: String(sub.status || ""),
      submittedAt: sub.submittedAt || sub.updatedAt,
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

/** A question with only what the review shows: never solutions, test cases,
 *  correct options, expected answers or marks. */
export function trimQuestion(q: any): any {
  const out = pick(q, [
    "_id", "questionType", "sequence", "sectionId", "title", "description", "sampleInput", "sampleOutput", "constraints",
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
  return out
}

export function trimExercise(ex: any): any {
  return {
    ...pick(ex, ["_id", "exerciseType", "isSectionBased", "availabilityPeriod", "questionConfiguration"]),
    exerciseInformation: pick(ex?.exerciseInformation, [
      "exerciseId", "exerciseName", "exerciseLevel", "totalDuration", "isTimeBased", "selectedModule", "selectedLanguages", "testType",
    ]),
    programmingSettings: pick(ex?.programmingSettings, ["selectedModule", "selectedLanguages"]),
    questions: (Array.isArray(ex?.questions) ? ex.questions : []).map(trimQuestion),
    sections: (Array.isArray(ex?.sections) ? ex.sections : []).map((s: any) => ({
      ...pick(s, ["_id", "sectionName", "name", "title"]),
      questions: (Array.isArray(s?.questions) ? s.questions : []).map(trimQuestion),
    })),
  }
}

/** An answer record with only the student's work: no marks, feedback or results. */
export function trimAnswerEntry(e: any): any {
  return {
    ...pick(e, ["exerciseId", "testSubmissions", "lastTestSubmittedAt", "updatedAt", "status"]),
    questions: (Array.isArray(e?.questions) ? e.questions : []).map((q: any) => ({
      ...pick(q, ["questionId", "codeAnswer", "language", "othersFiles", "notionPages", "status", "submittedAt", "updatedAt"]),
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
