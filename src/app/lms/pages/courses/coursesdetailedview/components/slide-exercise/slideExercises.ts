"use client"

// Slide exercises: coding questions a trainer puts on one PPT slide, one PDF /
// Word page or one moment of a video (Server:
// controllers/courses/slideExerciseController.js). The trainer adds
// them from the viewer's right-click menu; a student meets them in a pop-up
// with the student's own editor for the exercise's module, and every submit
// is kept as an attempt.
import { useCallback, useEffect, useMemo, useState } from "react"
import { getToken } from "@/lib/session"

export type SlideModule = "Core Programming" | "Frontend" | "Database"
export const SLIDE_MODULES: SlideModule[] = ["Core Programming", "Frontend", "Database"]

export interface SlideAttemptSummary { attempts: number; best: any; last: any }

/** The kind of file an exercise sits in. */
export type SlideFileType = "ppt" | "pdf" | "video" | "word"
/** How a place in that file is named: "Slide 3", "Page 3", or a time in a
 *  video ("Video" — the position is whole seconds). */
export type PlaceWord = "Slide" | "Page" | "Video"

/** m:ss (h:mm:ss past an hour) for a time in seconds. */
export const clock = (sec: number): string => {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, "0")
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`
}
/** "Slide 3" / "Page 3" / "1:23" */
export const placeName = (word: PlaceWord, position: number): string =>
  word === "Video" ? clock(position) : `${word} ${position}`
/** "on this slide" / "on this page" / "when the video reaches 1:23" */
export const placeWhere = (word: PlaceWord, position: number): string =>
  word === "Video" ? `when the video reaches ${clock(position)}` : `on this ${word.toLowerCase()}`

export interface SlideExercise {
  _id: string
  position: number
  title: string
  fileType: SlideFileType
  module: SlideModule
  languages: string[]
  questions: any[]
  // Student: their attempts per question id
  myAttempts?: Record<string, SlideAttemptSummary>
}

/** Where the file sits — the same keys the file MCQs use. */
export interface SlideExerciseTarget {
  apiBaseUrl: string
  entityType: string
  entityId: string
  tabType: string
  subcategory: string
  folderPath: string[]
  fileId: string
  fileName?: string
  fileType: SlideFileType
  courseId?: string
}

/** The course's skills (Course Structure › languages) for the node. */
export interface ConfiguredLanguages { coreProgram?: string[]; frontend?: string[]; database?: string[] }

const auth = (): Record<string, string> => {
  const t = typeof window !== "undefined" ? getToken() : null
  return t ? { Authorization: `Bearer ${t}` } : {}
}
const ready = (t: SlideExerciseTarget) => !!(t.fileId && t.entityType && t.entityId)

export async function listSlideExercises(t: SlideExerciseTarget): Promise<SlideExercise[] | null> {
  if (!ready(t)) return null
  const q = new URLSearchParams({
    fileId: t.fileId, tabType: t.tabType || "", subcategory: t.subcategory || "",
    folderPath: JSON.stringify(Array.isArray(t.folderPath) ? t.folderPath : []),
  })
  try {
    const res = await fetch(`${t.apiBaseUrl}/slide-exercises/${t.entityType}/${t.entityId}?${q}`, { headers: auth() })
    if (!res.ok) return null
    const body = await res.json()
    return Array.isArray(body?.data?.exercises) ? body.data.exercises : null
  } catch {
    return null
  }
}

/** Create / replace a slide's exercise; an empty question list removes it. */
export async function saveSlideExercise(
  t: SlideExerciseTarget,
  position: number,
  data: { title: string; module: SlideModule; languages: string[]; questions: any[] },
): Promise<{ ok: boolean; exercise: SlideExercise | null; error?: string }> {
  try {
    const res = await fetch(`${t.apiBaseUrl}/slide-exercises/${t.entityType}/${t.entityId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...auth() },
      body: JSON.stringify({
        fileId: t.fileId, fileName: t.fileName || "", fileType: t.fileType, courseId: t.courseId || "",
        tabType: t.tabType, subcategory: t.subcategory, folderPath: t.folderPath, position, ...data,
      }),
    })
    const body = await res.json().catch(() => null)
    if (!res.ok) return { ok: false, exercise: null, error: body?.message?.[0]?.value || `HTTP ${res.status}` }
    return { ok: true, exercise: body?.data?.exercise ?? null }
  } catch (e: any) {
    return { ok: false, exercise: null, error: e?.message || "Network error" }
  }
}

export async function deleteSlideExercise(apiBaseUrl: string, id: string): Promise<boolean> {
  try {
    const res = await fetch(`${apiBaseUrl}/slide-exercises/item/${id}`, { method: "DELETE", headers: auth() })
    return res.ok
  } catch {
    return false
  }
}

/** Run tests / Submit for a Core Programming question — judged on the server. */
export function judgeSlideQuestion(apiBaseUrl: string, exerciseId: string, body: any): Promise<Response> {
  return fetch(`${apiBaseUrl}/slide-exercises/item/${exerciseId}/judge`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...auth() },
    body: JSON.stringify(body),
  })
}

/** Store a submit the browser checked itself (SQL, web pages). */
export async function recordSlideAttempt(apiBaseUrl: string, exerciseId: string, body: any): Promise<{ attemptNo?: number } | null> {
  try {
    const res = await fetch(`${apiBaseUrl}/slide-exercises/item/${exerciseId}/attempt`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth() },
      body: JSON.stringify(body),
    })
    if (!res.ok) return null
    const json = await res.json()
    return json?.data?.attempt ?? null
  } catch {
    return null
  }
}

/** The file's exercises by slide / page, reloaded on demand. */
export function useSlideExercises(t: SlideExerciseTarget, enabled: boolean) {
  const [list, setList] = useState<SlideExercise[]>([])
  const key = JSON.stringify([t.apiBaseUrl, t.entityType, t.entityId, t.tabType, t.subcategory, t.folderPath, t.fileId])
  const reload = useCallback(async () => {
    if (!enabled) { setList([]); return }
    const target = JSON.parse(key)
    const got = await listSlideExercises({
      apiBaseUrl: target[0], entityType: target[1], entityId: target[2], tabType: target[3],
      subcategory: target[4], folderPath: target[5], fileId: target[6], fileType: "ppt",
    })
    if (got) setList(got)
  }, [enabled, key])
  useEffect(() => { reload() }, [reload])
  const byPosition = useMemo(() => {
    const m = new Map<number, SlideExercise>()
    for (const e of list) if (e.questions?.length) m.set(Number(e.position), e)
    return m
  }, [list])
  return { byPosition, reload }
}

// ── Modules and languages ───────────────────────────────────────────────────
const DEFAULT_LANGUAGES: Record<SlideModule, string[]> = {
  "Core Programming": ["Python", "Java", "C", "C++"],
  Frontend: ["HTML", "CSS", "JavaScript"],
  Database: ["SQL"],
}

/** The modules this node's skills allow, each with its languages. A node with
 *  no skills set gets every module with the usual languages. */
export function modulesFor(cfg?: ConfiguredLanguages | null): { module: SlideModule; languages: string[] }[] {
  const pick: [SlideModule, string[] | undefined][] = [
    ["Core Programming", cfg?.coreProgram],
    ["Frontend", cfg?.frontend],
    ["Database", cfg?.database],
  ]
  const configured = pick.filter(([, l]) => Array.isArray(l) && l.some(Boolean))
  if (!configured.length) return SLIDE_MODULES.map(m => ({ module: m, languages: DEFAULT_LANGUAGES[m] }))
  return configured.map(([module, l]) => ({ module, languages: (l || []).filter(Boolean) }))
}

export const questionTypeOf = (m: SlideModule) => (m === "Frontend" ? "frontend" : m === "Database" ? "database" : "programming")

/** The slide exercise in the shape the exercise forms and the student editors
 *  read: a practice (non-graded) exercise of one module, test-case checked,
 *  multi-file editor for Core Programming, no question limit. */
export function asEditorExercise(ex: { _id?: string; title: string; module: SlideModule; languages: string[]; questions: any[] }) {
  const langs = ex.languages?.length ? ex.languages : DEFAULT_LANGUAGES[ex.module]
  return {
    _id: ex._id || "slide-exercise",
    exerciseType: "Programming",
    exerciseInformation: { exerciseName: ex.title || "Exercise", exerciseLevel: "beginner", selectedLanguages: langs },
    programmingSettings: { selectedModule: ex.module, selectedLanguages: langs, languageVersions: {} },
    questionConfiguration: {
      programmingQuestionConfiguration: {
        questionConfigType: "general",
        // No question limit: always room for more
        generalQuestionCount: (ex.questions?.length || 0) + 100,
        compilerFileMode: "multiple",
      },
    },
    evaluationMethod: { method: "testcase" },
    isGraded: false,
    questionBehavior: { attemptLimitEnabled: false, maxAttempts: 0 },
    securitySettings: {},
    questions: ex.questions || [],
  }
}

/** A fresh id for a new question (ObjectId-shaped, as the server keeps it). */
export function newQuestionId(): string {
  const bytes = new Uint8Array(12)
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes)
  else for (let i = 0; i < 12; i++) bytes[i] = Math.floor(Math.random() * 256)
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")
}

export const plainTitle = (q: any): string => {
  const t = q?.title
  const raw = Array.isArray(t)
    ? t.map((b: any) => (typeof b === "string" ? b : b?.content || b?.text || b?.value || "")).join(" ")
    : typeof t === "object" && t ? (t.text || t.content || "") : String(t || q?.questionTitle || "")
  return raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
}
