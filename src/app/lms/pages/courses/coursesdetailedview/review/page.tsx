"use client"

// ════════════════════════════════════════════════════════════════════════════
// Student › Review my answers (new tab from ⋮ on a submitted exercise).
// ----------------------------------------------------------------------------
// Read-only. The exercise's Notifications › Student settings pick the screen:
// Review my answers (laid out like the trainer's review console: the
// questions and the student's own answers, with the marks and test results
// when "Show marks too" is ticked) or View my marks (each question's mark and
// the total). Course Setup › Student view still decides: Review code answer
// for the answers, View grade for any marks. Never feedback or the solution.
// The list stashed the exercise and the student's answers
// (reviewData.openStudentReview); without that stash (another browser, a
// bookmark) the student's own course payload is loaded and searched instead.
// A You Do test's answers open once nobody can still write it.
// ════════════════════════════════════════════════════════════════════════════

import React, { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { AlertCircle, Loader2 } from "lucide-react"
import { fetchCourseDetail } from "@/lib/api/courses"
import { getUserId } from "@/lib/session"
import StudentSubmissionReview from "@/app/lms/pages/courses/coursesdetailedview/components/studentReview/StudentSubmissionReview"
import {
  collectAnswerEntries, findExerciseInCourse, isAssessmentReview, ownAnswersInCourse, readReviewStash,
  reviewOpensAtMs, trimAnswerEntry, trimExercise, type StudentReviewStash,
} from "@/app/lms/pages/courses/coursesdetailedview/components/studentReview/reviewData"
import {
  studentReviewAccess, studentViewFor, studentViewOf, type StudentReviewAccess, type StudentView,
} from "@/app/lms/pages/courses/coursesdetailedview/components/lib/studentView"

// Course Setup › Student view, or the exercise's Student settings, allow nothing.
const REVIEW_OFF = "Review is not available for this exercise."

const FONT = "'Poppins','Segoe UI','Roboto',system-ui,-apple-system,BlinkMacSystemFont,sans-serif"

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F7F8FC", fontFamily: FONT, padding: 20 }}>
      {children}
    </div>
  )
}

function currentUserId(): string | null {
  try {
    const id = getUserId()
    if (id) return id
  } catch { /* no session helper value */ }
  try {
    const id = window.localStorage.getItem("smartcliff_userId")
    if (id) return id
    const raw = window.localStorage.getItem("smartcliff_userData")
    if (raw) return JSON.parse(raw)?._id || null
  } catch { /* none */ }
  return null
}

function ReviewPage() {
  const router = useRouter()
  const sp = useSearchParams()
  const exerciseId = sp.get("exerciseId") || ""
  const courseId = sp.get("courseId") || ""
  const qCategory = sp.get("category") || ""
  const qSubcategory = sp.get("subcategory") || ""
  const [data, setData] = useState<StudentReviewStash | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Which screen, and whether it shows marks.
  const [access, setAccess] = useState<StudentReviewAccess | null>(null)

  useEffect(() => {
    let cancelled = false
    const stash = readReviewStash(exerciseId)
    const view = studentViewFor(courseId || stash?.context?.courseId)
    if (!view.reviewAnswers && !view.viewGrade) { setError(REVIEW_OFF); return }
    const open = (next: StudentReviewStash, courseView: StudentView) => {
      const allowed = studentReviewAccess(next.exercise, courseView)
      if (!allowed) { setError(REVIEW_OFF); return }
      setAccess(allowed)
      setData(next)
    }
    if (stash) { open(stash, view); return }
    if (!exerciseId || !courseId) { setError("This review link is incomplete. Open Review again from your course."); return }
    ;(async () => {
      try {
        const res: any = await fetchCourseDetail(courseId)
        const course = res?.data?.modules ? res.data : res?.modules ? res : res?.data?.data ?? null
        const hit = findExerciseInCourse(course, exerciseId)
        if (!hit) throw new Error("not found")
        const answers = ownAnswersInCourse(course, courseId, currentUserId())
        if (cancelled) return
        open({
          v: 1,
          savedAt: Date.now(),
          exercise: trimExercise(hit.exercise),
          answerEntries: collectAnswerEntries(exerciseId, answers).map(trimAnswerEntry),
          context: {
            courseId,
            courseName: course?.courseName || "",
            category: qCategory || hit.category,
            subcategory: qSubcategory || hit.subcategory,
            hierarchy: hit.hierarchy,
          },
        }, course ? studentViewOf(course) : view)
      } catch {
        if (!cancelled) setError("Could not load your answers for this exercise. Open Review again from your course.")
      }
    })()
    return () => { cancelled = true }
  }, [exerciseId, courseId, qCategory, qSubcategory])

  useEffect(() => {
    const name = data?.exercise?.exerciseInformation?.exerciseName
    if (name) document.title = `${access?.mode === "marks" ? "Marks" : "Review"} · ${name}`
  }, [data, access])

  const close = () => {
    try { window.close() } catch { /* not closable */ }
    // A tab the browser will not close (opened by hand): back to the course.
    window.setTimeout(() => {
      if (!window.closed) router.push(courseId ? `/lms/pages/courses/coursesdetailedview/${courseId}` : "/lms/pages/courses")
    }, 150)
  }

  if (error) {
    return (
      <Centered>
        <div style={{ maxWidth: 460, background: "#fff", border: "1px solid #E5E7EE", borderRadius: 14, padding: 24, textAlign: "center" }}>
          <AlertCircle size={26} color="#F97316" />
          <p style={{ fontSize: 14, color: "#5B6275", margin: "10px 0 16px", lineHeight: 1.6 }}>{error}</p>
          <button onClick={close} style={{ height: 36, padding: "0 16px", borderRadius: 10, border: "1px solid #E5E7EE", background: "#fff", fontWeight: 600, cursor: "pointer" }}>Close</button>
        </div>
      </Centered>
    )
  }
  if (!data || !access) {
    return (
      <Centered>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "#5B6275", fontSize: 14 }}>
          <Loader2 size={18} className="animate-spin" /> Loading your answers…
        </span>
      </Centered>
    )
  }

  // The answers wait for the test to close for everyone; the marks do not.
  const opensAt = access.mode === "answers" && isAssessmentReview(data.context) ? reviewOpensAtMs(data.exercise) : null
  return (
    <StudentSubmissionReview
      exercise={data.exercise}
      answerEntries={data.answerEntries}
      context={data.context}
      lockedUntilMs={opensAt != null && Date.now() < opensAt ? opensAt : null}
      mode={access.mode}
      showGrades={access.showMarks}
      onClose={close}
    />
  )
}

export default function StudentReviewRoute() {
  return (
    <Suspense fallback={<Centered><Loader2 size={18} className="animate-spin" /></Centered>}>
      <ReviewPage />
    </Suspense>
  )
}
