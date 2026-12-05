"use client"

// The student's slide exercise: on its slide / page the exercise opens over
// the slides in the student's own editor for its module —
//   Core Programming → the multi-file code editor (Run, Run tests, Submit)
//   Frontend         → the web workspace with its live page
//   Database         → the SQL / MongoDB editor
// — in their "preview" mode (nothing goes into the course's exercise
// answers). Run tests and Submit go to the slide exercise instead: hidden
// test cases are judged on the server, and every Submit is kept as an
// attempt, so a student can retake it as often as they like.
// `trainerPreview`: the trainer's "Preview as student" — same screen, and
// nothing is stored.
import React, { useEffect } from "react"
import dynamic from "next/dynamic"
import { useTheme } from "next-themes"
import { ArrowLeft, Code2 } from "lucide-react"
import {
  type SlideExercise, type PlaceWord, asEditorExercise, judgeSlideQuestion, recordSlideAttempt, placeName,
} from "./slideExercises"

const MultiFileCodeEditor = dynamic(() => import("../multi-file-code-editor"), { ssr: false })
const DBQueryEditor = dynamic(() => import("../db-queryEditor"), { ssr: false })
const FrontendCompiler = dynamic(() => import("../frontendCompiler"), { ssr: false })

export default function SlideExercisePopup({
  exercise, word, apiBaseUrl, courseId = "", entityId = "", entityType = "", subcategory = "",
  hierarchy = [], trainerPreview = false, onClose, onAttempt,
}: {
  exercise: SlideExercise
  word: PlaceWord
  apiBaseUrl: string
  courseId?: string
  entityId?: string
  entityType?: string
  subcategory?: string
  hierarchy?: string[]
  trainerPreview?: boolean
  onClose: () => void
  /** A submit was stored (the viewer refreshes the student's attempts). */
  onAttempt?: () => void
}) {
  const { resolvedTheme } = useTheme()
  const theme = resolvedTheme === "dark" ? "dark" : "light"
  const ex = asEditorExercise(exercise)
  const place = placeName(word, exercise.position)
  const crumbs = [...hierarchy, place]

  // Esc while no editor field has focus: back to the slides
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      const t = e.target as HTMLElement
      if (t?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t?.tagName)) return
      onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])

  const mine = exercise.myAttempts || {}
  const solved = exercise.questions.filter(q => mine[String(q._id)]?.best?.status === "passed").length
  const tried = Object.values(mine).reduce((n, a) => n + (a?.attempts || 0), 0)

  const record = async (body: any) => {
    if (trainerPreview) return { attemptNo: undefined }
    const saved = await recordSlideAttempt(apiBaseUrl, exercise._id, body)
    if (saved) onAttempt?.()
    return saved
  }

  const common = {
    courseId: courseId || "slide-exercise",
    nodeId: entityId,
    nodeType: entityType,
    subcategory,
    category: "I_Do",
    onBack: onClose,
    onCloseExercise: onClose,
  }

  return (
    <div
      role="dialog" aria-modal="true" aria-label={`${place} exercise`}
      style={{ position: "fixed", inset: 0, zIndex: 9500, display: "flex", flexDirection: "column", overflow: "hidden", background: theme === "dark" ? "#1e1e1e" : "#fff" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 14px", borderBottom: "1px solid #eae9e5", background: "#fff", flexShrink: 0, fontFamily: "inherit" }}>
        <button type="button" onClick={onClose}
          style={{ height: 30, padding: "0 10px", borderRadius: 7, border: "1px solid #e2e0db", background: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <ArrowLeft size={14} /> Back to {word === "Slide" ? "slides" : word === "Page" ? "pages" : "the video"}
        </button>
        <Code2 size={16} color="#1D4ED8" />
        <span style={{ fontSize: 13, fontWeight: 700, color: "#17181b", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {exercise.title || "Exercise"} · {place}
        </span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: "#6b6f76", whiteSpace: "nowrap" }}>
          {trainerPreview
            ? "Preview as student — nothing is saved"
            : `${exercise.questions.length} question${exercise.questions.length === 1 ? "" : "s"}${tried ? ` · ${solved} solved · ${tried} attempt${tried === 1 ? "" : "s"}` : ""} · Practice: retake any time`}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden [&>div]:h-full!" style={{ minHeight: 0, flex: 1 }}>
        {exercise.module === "Frontend" ? (
          <FrontendCompiler
            preview
            practice={{ record: r => record({ ...r, total: 0, passed: 0, status: "submitted" }) }}
            exerciseData={ex}
            onBack={onClose}
            title={exercise.title || "Exercise"}
            questions={exercise.questions}
            selectedLanguages={ex.programmingSettings.selectedLanguages}
            level="beginner"
            attemptLimitEnabled={false}
            maxAttempts={0}
            entityId={entityId}
            entityType={entityType || "topics"}
            security={{}}
            exerciseId={exercise._id}
            courseId={courseId}
            category="I_Do"
            subcategory={subcategory}
            selectedProgrammingLanguage={ex.programmingSettings.selectedModule}
            initialQuestionIndex={0}
            hierarchy={crumbs}
          />
        ) : exercise.module === "Database" ? (
          <DBQueryEditor
            {...common}
            exercise={ex}
            preview
            practice={{ record }}
            theme={theme}
            trail={crumbs}
          />
        ) : (
          <MultiFileCodeEditor
            {...common}
            exercise={ex}
            preview
            theme={theme}
            hierarchy={crumbs}
            onNavigateToBreadcrumb={onClose}
            practice={{
              judge: req => judgeSlideQuestion(apiBaseUrl, exercise._id, { ...req, submit: trainerPreview ? false : req.submit }),
              onSubmitted: () => { if (!trainerPreview) onAttempt?.() },
            }}
          />
        )}
      </div>
    </div>
  )
}
