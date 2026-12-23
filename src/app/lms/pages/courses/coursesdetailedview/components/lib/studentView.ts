// Course Setup › Student view: what a student sees of their own work once it
// is handed in. Two switches on the course document (`studentView`); a course
// saved before they existed has neither, and both read as on.
//
// The course page (coursesdetailedview/[id]) hands them to its lists and keeps
// a copy per course in this browser for the pages it opens on their own route
// (the editors, View Result, Review my answers).
import type { TestResultState } from "../multi-file/BottomPanel"

export interface StudentView {
  /** Marks: View Result, View submission / View feedback, the Grades page, and the marks and test results after Submit. */
  viewGrade: boolean
  /** ⋮ › Review my answers. */
  reviewAnswers: boolean
}

export const STUDENT_VIEW_ALL: StudentView = { viewGrade: true, reviewAnswers: true }

/** The switches of a course payload (the course document spread into it). */
export function studentViewOf(course: unknown): StudentView {
  const s = (course as { studentView?: Partial<StudentView> | null } | null | undefined)?.studentView
  return { viewGrade: s?.viewGrade !== false, reviewAnswers: s?.reviewAnswers !== false }
}

const keyFor = (courseId: string) => `lms_student_view_${courseId}`

// ─── One exercise: Notifications › Student settings ─────────────────────────
// What a student may open from ⋮ once they have handed the exercise in. One of
// two: their answers ("Review my answers", with the marks too when showMarks),
// or the marks alone ("View my marks"). Neither = no button; an exercise saved
// before this existed has neither. Course Setup › Student view › Review code
// answer can still turn the answers off for the whole course. The marks are
// the exercise's own choice: they show here even while View grade is off,
// which keeps hiding the course's other marks (View Result, the Grades page,
// the marks after Submit).

export interface ExerciseStudentReview {
  showAnswers: boolean
  /** Only with showAnswers: the marks and test results beside the answers. */
  showMarks: boolean
  /** Only without showAnswers: each question's mark and the total. */
  marksOnly: boolean
  /** The View Result button on the submitted test (its result page); off
   *  unless ticked. Course Setup › Student view › View grade still has to
   *  be on. 18 Dec 2026. */
  viewResult: boolean
}

export const STUDENT_REVIEW_NONE: ExerciseStudentReview = { showAnswers: false, showMarks: false, marksOnly: false, viewResult: false }

/** A stored or typed setting, made consistent (the two never both hold). */
export function readStudentReview(raw: unknown): ExerciseStudentReview {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof ExerciseStudentReview, unknown>>
  const showAnswers = s.showAnswers === true
  return {
    showAnswers,
    showMarks: showAnswers && s.showMarks === true,
    marksOnly: !showAnswers && s.marksOnly === true,
    viewResult: s.viewResult === true,
  }
}

/** The setting saved on an exercise. */
export function studentReviewOf(exercise: unknown): ExerciseStudentReview {
  const ex = exercise as { notificationSettings?: { studentReview?: unknown } | null } | null | undefined
  return readStudentReview(ex?.notificationSettings?.studentReview)
}

export type StudentReviewMode = "answers" | "marks"

export const STUDENT_REVIEW_LABEL: Record<StudentReviewMode, string> = {
  answers: "Review my answers",
  marks: "View my marks",
}

export interface StudentReviewAccess {
  mode: StudentReviewMode
  label: string
  /** Marks on the answers screen (always on the marks screen). */
  showMarks: boolean
}

/** The ⋮ button a student gets on this exercise, or null for none. A
 *  non-graded exercise records no marks, so it never offers any. The course's
 *  View grade does not hide marks the exercise itself chose to show. */
export function studentReviewAccess(exercise: unknown, view: StudentView): StudentReviewAccess | null {
  const s = studentReviewOf(exercise)
  const graded = (exercise as { isGraded?: unknown } | null | undefined)?.isGraded !== false
  if (s.showAnswers && view.reviewAnswers) {
    return { mode: "answers", label: STUDENT_REVIEW_LABEL.answers, showMarks: s.showMarks && graded }
  }
  if (s.marksOnly && graded) return { mode: "marks", label: STUDENT_REVIEW_LABEL.marks, showMarks: true }
  return null
}

/** The course page's copy, for the pages it opens. */
export function rememberStudentView(courseId: string | number | null | undefined, view: StudentView): void {
  if (courseId == null || courseId === "" || typeof window === "undefined") return
  try {
    window.localStorage.setItem(keyFor(String(courseId)), JSON.stringify(view))
  } catch {
    /* storage blocked or full: the pages fall back to both on */
  }
}

/** What the course page last saw for this course; both on when it never ran in this browser. */
export function studentViewFor(courseId: string | number | null | undefined): StudentView {
  if (courseId == null || courseId === "" || typeof window === "undefined") return STUDENT_VIEW_ALL
  try {
    const raw = window.localStorage.getItem(keyFor(String(courseId)))
    return raw ? studentViewOf({ studentView: JSON.parse(raw) }) : STUDENT_VIEW_ALL
  } catch {
    return STUDENT_VIEW_ALL
  }
}

/** Marks shown after Submit? Reads the course id from the page URL when the caller has none. */
export function gradesShownAfterSubmit(courseId?: string | number | null): boolean {
  let id: string | number | null | undefined = courseId
  if ((id == null || id === "") && typeof window !== "undefined") {
    id = new URLSearchParams(window.location.search).get("courseId")
  }
  return studentViewFor(id).viewGrade
}

/** The Test Results panel after Submit while the course hides marks: handed in, nothing more. */
export const SUBMITTED_ONLY_RESULT: TestResultState = {
  status: "submitted",
  cases: [],
  message: "Your answer is submitted.",
}

/**
 * Run tests while the course hides marks: every test case with its pass /
 * fail, the hidden ones too, counted together (Passed / Failed / Total) — a
 * hidden case keeps its input and expected output concealed until it unlocks,
 * as always. No marks, no AI ratings. Errors and the evaluating / failed
 * states stay as they are.
 */
export function withoutMarks(result: TestResultState): TestResultState {
  if (result.status === "evaluating" || result.status === "submission-failed" || result.status === "submitted") return result
  return { ...result, score: null, maxMarks: null, ai: undefined }
}

/**
 * What Submit (or Run tests, `dryRun`) paints for this course. `keepCases`
 * (multi-file editor): Submit shows the test cases like Run tests, without
 * marks; an answer with no cases (manual, link) still shows just "submitted".
 */
export function resultForStudent(result: TestResultState, opts: { courseId?: string | number | null; dryRun?: boolean; keepCases?: boolean }): TestResultState {
  if (gradesShownAfterSubmit(opts.courseId) || result.status === "submission-failed") return result
  if (opts.dryRun || (opts.keepCases && result.cases.length > 0)) return withoutMarks(result)
  return SUBMITTED_ONLY_RESULT
}
