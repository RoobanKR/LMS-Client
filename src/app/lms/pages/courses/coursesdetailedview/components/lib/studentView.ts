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
 * Run tests while the course hides marks: the visible (sample) cases with
 * their pass / fail, counted on their own; no hidden cases, no marks, no AI
 * ratings. With no sample case the judged outcome would be the hidden cases'
 * own, so it reads "Run complete". Errors and the evaluating / failed states
 * stay as they are.
 */
export function sampleCasesOnly(result: TestResultState): TestResultState {
  if (result.status === "evaluating" || result.status === "submission-failed" || result.status === "submitted" || result.status === "ran") return result
  const cases = result.cases.filter((c) => !c.hidden)
  const passed = cases.filter((c) => c.passed).length
  const judged = result.status === "accepted" || result.status === "partial" || result.status === "wrong-answer"
  return {
    ...result,
    cases,
    passedCount: cases.length > 0 ? passed : undefined,
    totalCount: cases.length > 0 ? cases.length : undefined,
    status: !judged
      ? result.status
      : cases.length === 0
        ? "ran"
        : (passed === cases.length ? "accepted" : passed === 0 ? "wrong-answer" : "partial"),
    message: judged && cases.length === 0 ? "Your code ran. This question has no sample test to show." : result.message,
    score: null,
    maxMarks: null,
    ai: undefined,
  }
}

/** What Submit (or Run tests, `dryRun`) paints for this course. */
export function resultForStudent(result: TestResultState, opts: { courseId?: string | number | null; dryRun?: boolean }): TestResultState {
  if (gradesShownAfterSubmit(opts.courseId) || result.status === "submission-failed") return result
  return opts.dryRun ? sampleCasesOnly(result) : SUBMITTED_ONLY_RESULT
}
