"use client"

// ════════════════════════════════════════════════════════════════════════════
// Student › Review my answers (new tab from ⋮ on a submitted exercise).
// ----------------------------------------------------------------------------
// Read-only. The exercise's Notifications › Student settings pick the screen:
// Review my answers (laid out like the trainer's review console: the
// questions and the student's own answers, with the marks and test results
// when "Show marks too" is ticked) or View my marks (each question's mark and
// the total). Course Setup › Student view › Review code answer can still turn
// the answers off; the marks follow the exercise's own setting, even while
// the course's View grade is off. Never feedback or the solution.
// The list stashed the exercise and the student's answers
// (reviewData.openStudentReview) and the page paints that at once; the
// student's own course payload is then loaded and searched, so the settings
// and the marks are current (and a link without the stash still opens).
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

// The exercise's Student settings (or Review code answer, for the answers) allow nothing.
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
    const cid = courseId || stash?.context?.courseId || ""
    const view = studentViewFor(cid)
    const allowedBy = (next: StudentReviewStash, courseView: StudentView) =>
      studentReviewAccess(next.exercise, courseView)
    const show = (next: StudentReviewStash, allowed: StudentReviewAccess) => {
      setError(null)
      setAccess(allowed)
      setData(next)
    }
    // The list's copy paints at once. It holds the exercise and the marks as
    // they were when the course page loaded, so the course is loaded again
    // either way: Student settings changed since ("Show marks too" ticked,
    // the button switched off) and marks given since show without the student
    // reloading their course page.
    const fromStash = stash ? allowedBy(stash, view) : null
    if (stash && fromStash) show(stash, fromStash)
    if (!exerciseId || !cid) {
      if (!fromStash) setError(stash ? REVIEW_OFF : "This review link is incomplete. Open Review again from your course.")
      return
    }
    ;(async () => {
      try {
        const res: any = await fetchCourseDetail(cid)
        const course = res?.data?.modules ? res.data : res?.modules ? res : res?.data?.data ?? null
        const hit = findExerciseInCourse(course, exerciseId)
        if (!hit) throw new Error("not found")
        const answers = ownAnswersInCourse(course, cid, currentUserId())
        const entries = collectAnswerEntries(exerciseId, answers).map(trimAnswerEntry)
        if (cancelled) return
        const fresh: StudentReviewStash = {
          v: 1,
          savedAt: Date.now(),
          exercise: trimExercise(hit.exercise),
          // The student's own record not found in the payload: the list's copy stays.
          answerEntries: entries.length || !stash ? entries : stash.answerEntries,
          context: stash?.context ?? {
            courseId: cid,
            courseName: course?.courseName || "",
            category: qCategory || hit.category,
            subcategory: qSubcategory || hit.subcategory,
            hierarchy: hit.hierarchy,
          },
        }
        const allowed = allowedBy(fresh, studentViewOf(course))
        if (allowed) show(fresh, allowed)
        else setError(REVIEW_OFF)
      } catch {
        // Offline or not found: what the list handed over stays on screen.
        if (cancelled) return
        if (!fromStash) setError(stash ? REVIEW_OFF : "Could not load your answers for this exercise. Open Review again from your course.")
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
