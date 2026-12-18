"use client"

// ─────────────────────────────────────────────────────────────────────────────
// Native multi-file code editor (code-server FREE).
//
// Previous version embedded code-server (VS Code in Docker) in an iframe and
// proxied file ops through /api/workspace + a Railway agent. This rewrite drops
// all of that and runs the editor natively in React:
//   • Left  : custom file/folder Explorer (nested folders + drag-to-move)
//   • Center: tabbed Monaco editor
//   • Bottom: live Terminal for Run, plus Test results for Automation / AI
//   • Run: runs the whole project using the existing interactive compiler
//   • Run tests: Automation / AI only; evaluates without submitting
//   • Visualizer: PythonTutor-style step-through — Python via sys.settrace
//                 (lib/pythonTracer.ts), the rest instrumented and traced on
//                 the compiler service
//
// Persistence uses the existing LMS backend:
//   • Auto-save  → POST /draft/save           (files + folders)
//   • Restore    → GET  /draft/load  then  /courses/answers/previous-submission
//   • Submit     → POST /courses/answers/submit-multiple-files
// ─────────────────────────────────────────────────────────────────────────────

import { isPractice as isPracticeActivity } from "@/lib/activityKind"
import { useState, useEffect, useRef, useMemo, useCallback, type ReactNode } from "react"
import ExerciseInfoModals, { ExerciseInfoButtons } from "./ExerciseInfoModals"
import { CountdownPill } from "./multi-file/CountdownPill"
// Evaluation Method — Manual posts score:0 for the trainer to grade, Test Case
// is judged server-side by the submit endpoint, AI is graded client-side.
import { resolveEvaluationMethod } from "@/app/lms/pages/courses/coursesdetailedview/components/lib/resolveEvaluationMethod"
import { hostOf } from "@/lib/frameEmbed"
import { evaluateWithAi, cachedAiTestCasesFor, AI_TESTCASE_SET_VERSION } from "@/app/lms/pages/courses/coursesdetailedview/components/lib/aiEvaluator"
// Shared AI breakdown → Test Result mapping, so an AI-graded question shows
// the same case list Test Case scoring shows plus the parameter/allocation
// detail. Used identically by the We_Do and You_Do single-file editors.
import { buildAiTestResultState } from "@/app/lms/pages/courses/coursesdetailedview/components/lib/aiTestResult"
import { exerciseLanguageVersion } from "@/lib/pistonVersions"
import { isFunctionJava } from "@/lib/pistonClient"
import { functionRunPlan, runFunctionPlan } from "@/lib/functionRun"
import axios from "axios"
import toast from "react-hot-toast"
import {
  Loader2, CheckCircle, X, ChevronRight, ChevronLeft, ClipboardCheck, Sparkles,
  Award, Clock, Search, ArrowUpDown, FileCode, Info,
  FileText, Eye, Play, Square,
  AlertCircle,
  AlertTriangle, MinusCircle, CloudUpload, Check,
  NotebookPen,
} from "lucide-react"
import ProblemNavigator, { flowFrontier, isFlowLocked, lockedProblemToast } from "./ProblemNavigator"
import {
  LANGUAGE_CONFIG, STARTER_CODE,
  normalizeLanguage, detectLanguageFromFilename, exerciseLanguages, starterFitsLanguage,
  type SupportedLanguage,
} from "@/lib/codeLanguages"
import {
  runInteractivePython, isInteractiveTerminalSupported, withoutClashes,
  type InteractiveHandle, type OutputFile, type SkippedOutputFile, type PyFile,
} from "@/app/lms/pages/courses/reviewSubmission/components/rerun/pyodideRunner"
import {
  buildTracedPython, parseStreamLine, type TraceStep,
} from "@/app/lms/pages/courses/coursesdetailedview/components/lib/pythonTracer"
// Live interactive compiler (exercise setting `evaluationMethod.liveInteraction`)
// and the step-through visualizer for the non-Python languages: both run on
// the LMS compiler service. The visualizer instruments the program the same
// way the Live Interactive Compiler page does.
import {
  startLiveSession, liveStartErrorText, type LiveSession, type LiveLanguage,
} from "@/app/lms/pages/courses/coursesdetailedview/components/lib/liveCompilerSession"
import { buildTracedProgram, INPUT_LINE } from "@/app/lms/pages/live-intract-compailer/visualizer/runtimes"
import { TraceStream } from "@/app/lms/pages/live-intract-compailer/visualizer/traceStream"
import {
  type FileNode, type FolderNode, uid, normPath, basename, parentOf, joinPath,
} from "./multi-file/types"
import FileTree, { type DragItem } from "./multi-file/FileTree"
import SearchPanel from "./multi-file/SearchPanel"
import { Files as FilesIcon, Search as SearchIcon } from "lucide-react"
import MonacoTabs from "./multi-file/MonacoTabs"
import { type TermLine } from "./multi-file/RunTerminal"
import BottomPanel, { TestResultsDrawer, type SubmitStatus, type TestResultCase, type TestResultState } from "./multi-file/BottomPanel"
import { resultForStudent } from "./lib/studentView"
import { AiReviewPrompt, requestAiCodeReview, type AiReviewState } from "./multi-file/AiCodeReview"
import TraceVisualizer from "./multi-file/TraceVisualizer"
import { useAssignmentPresence } from "./useAssignmentPresence"
import { previewEvaluation } from "./multi-file/previewEvaluation"

// Backend base URL.
//   • In local dev → https://lmsserver-yeve.onrender.com (matches server/server.js PORT 5533).
//   • In production / non-localhost hosts → the Render-hosted backend.
//   • Override either with NEXT_PUBLIC_API_URL.
const API = (() => {
  const env = process.env.NEXT_PUBLIC_API_URL
  if (env) return env.replace(/\/+$/, "")
  if (typeof window !== "undefined" && /^(localhost|127\.|0\.0\.0\.0)/.test(window.location.hostname)) {
    return "https://lmsserver-yeve.onrender.com"
  }
  return "https://lms-server-3-wedg.onrender.com"
})()
const FONT = "'Poppins', -apple-system, BlinkMacSystemFont, sans-serif"

// Workspace palette: warm off-white page, white panels, thin warm-gray
// borders, dark navy headings, soft teal selection.
const UI = {
  page: "#FBFAF7",
  panel: "#FFFFFF",
  border: "#E7E5DF",
  hairline: "#EFEDE8",
  navy: "#101B3B",
  text: "#344054",
  muted: "#667085",
  teal: "#009F9A",
  tealDark: "#0F766E",
  tealBorder: "#7FD0C4",
  mint: "#E8F6F3",
  soft: "#F7F6F3",
} as const

// Difficulty badges — soft green / yellow / red.
const DIFF_BADGE: Record<string, { bg: string; fg: string; label: string }> = {
  easy:   { bg: "#E7F7EE", fg: "#157F3C", label: "Easy" },
  medium: { bg: "#FFF4D6", fg: "#8A6100", label: "Medium" },
  hard:   { bg: "#FDECEC", fg: "#B42318", label: "Hard" },
}

// Step-through visualizer languages: Python is traced in the browser
// (Pyodide); these are instrumented and run on the compiler service.
// Editor language → the instrumenter's language id.
const SERVER_TRACE_LANG: Partial<Record<SupportedLanguage, string>> = {
  java: "java", c: "c", cpp: "cpp", javascript: "nodejs", typescript: "nodejs", go: "go",
}

// ─── Props ──────────────────────────────────────────────────────────────────
/** You Do programming tests (Mock and Final) — passed by YouDo/MockMultiFileTest,
 *  which owns the attempt, the proctoring and the clock. The Visualize button
 *  is off while it is set. Absent everywhere else, so I Do / We Do / preview
 *  behave exactly as before. */
export interface MultiFileExamHooks {
  /** Shown in the header between the question paginator and the actions
   *  (the attempt's timer, the trainer-message bell). */
  headerSlot?: ReactNode
  /** Hands the page the final submit so it can auto-submit on time-up or a
   *  proctoring limit (see FinalSubmitOutcome). While `exam` is set the
   *  editor runs no countdown of its own. */
  registerFinalSubmit?: (submit: (reason: string) => Promise<FinalSubmitOutcome>) => void
  /** This browser's copy of the code: the key prefix for this attempt. Each
   *  question's code is also kept here as it is typed (`<prefix>_<questionId>`),
   *  so code typed while the server can't be reached survives a closed page. */
  localBackupKey?: string
  /** Live Dashboard hooks. */
  onQuestionChange?: (fromQuestionId: string | null, toQuestionId: string | null) => void
  onAnswerSaved?: (questionId: string) => void
  /** Run code / Run tests clicked (the Live Dashboard's Activity log). */
  onRun?: (what: "code" | "tests", questionId: string | null) => void
  /** A reopened attempt: the question the student was on when it closed —
   *  the editor opens there instead of at question 1. */
  initialQuestionId?: string | null
}

/** How an exam final submit ended. "stored": the server has it (the editor
 *  then ends the test through onCloseExercise); "busy": a submit is already
 *  in flight — that one ends the test; "retry": it did not reach the server,
 *  or the server failed — try again; "auth": the login ran out — try again
 *  after logging in; "refused": the server turned it down for good (the
 *  attempt is already closed). */
export type FinalSubmitOutcome = "stored" | "busy" | "retry" | "auth" | "refused"

/** Slide exercises (a PPT slide / PDF page): the editor runs in `preview`
 *  mode (nothing goes to the exercise answers), but Run tests / Submit are
 *  judged by the slide exercise's own endpoint — hidden test cases stay on
 *  the server — and a submit is stored there as an attempt. */
export interface SlidePracticeHooks {
  judge: (req: {
    questionId: string
    language: string
    files: { path: string; content: string; isEntryPoint?: boolean }[]
    version?: string | null
    queue_token: string
    submit: boolean
  }) => Promise<any>
  /** After a stored submit: how it went and which attempt it was. */
  onSubmitted?: (r: { questionId: string; passed: number; total: number; attemptNo?: number }) => void
}

interface MultiFileCodeEditorProps {
  /** Use the real editor with disposable work and grading, never student persistence. */
  preview?: boolean
  practice?: SlidePracticeHooks
  exercise?: any
  theme?: "light" | "dark"
  courseId?: string
  nodeId?: string
  nodeName?: string
  nodeType?: string
  subcategory?: string
  category?: string
  onBack?: () => void
  onCloseExercise?: () => void
  onNavigateToBreadcrumb?: (level: "course" | "hierarchy" | "category") => void
  /** Trainer's Mock Preview: an X at the top toolbar's far right closes it. */
  onClosePreview?: () => void
  courseName?: string
  hierarchy?: string[]
  exam?: MultiFileExamHooks
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const getToken = (): string =>
  (typeof window !== "undefined" &&
    (localStorage.getItem("smartcliff_token") || localStorage.getItem("token"))) || ""

const authHeaders = (): Record<string, string> => {
  const t = getToken()
  return t ? { Authorization: `Bearer ${t}` } : {}
}

const formatExerciseTime = (seconds: number | null): string => {
  if (seconds === null) return "--:--"
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

// A question's picture (e.g. a class diagram), shown the way the trainer set
// it: alignment and size are the question form's. Click opens it full size.
const escAttr = (s: string) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
const questionImageHtml = (url: string, alignment?: string, sizePercent?: number): string => {
  const justify = alignment === "right" ? "flex-end" : alignment === "center" ? "center" : "flex-start"
  const pct = Math.min(100, Math.max(10, Number(sizePercent) || 100))
  return `<div style="display:flex;justify-content:${justify};margin:10px 0"><img src="${escAttr(url)}" alt="Question image" title="Click to enlarge" style="max-width:${pct}%;height:auto;margin:0;border-radius:8px;border:1px solid #e4e4ed;cursor:zoom-in" /></div>`
}
// The question form's content blocks: text (HTML), code and image.
const questionBlocksHtml = (blocks: any[]): string =>
  blocks.map((b: any) => {
    if (!b) return ""
    if (b.type === "text") return String(b.value ?? "")
    if (b.type === "code") {
      const code = String(b.value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      return `<pre style="background:${escAttr(b.bgColor || "#f5f5f5")};border-radius:8px;padding:10px 14px;font-size:12.5px;overflow-x:auto;line-height:1.6;margin:6px 0"><code>${code}</code></pre>`
    }
    if (b.type === "image" && b.url) return questionImageHtml(b.url, b.alignment, b.sizePercent)
    return ""
  }).join("")

// The problem statement as HTML. A question's description is a plain string,
// a { text, imageUrl } object (the picture goes under the text) or the
// question form's blocks — the picture used to be dropped here, so students
// never saw a question's diagram.
const getQuestionHtml = (q: any): string => {
  if (!q) return ""
  const d = q.description
  if (typeof d === "string") return d
  if (Array.isArray(d)) return questionBlocksHtml(d)
  if (d && typeof d === "object") {
    if (Array.isArray(d.text) && d.text.length) return questionBlocksHtml(d.text)
    if (Array.isArray(d.contentBlocks) && d.contentBlocks.length) return questionBlocksHtml(d.contentBlocks)
    let html = typeof d.text === "string" ? d.text : ""
    if (typeof d.imageUrl === "string" && d.imageUrl) html += questionImageHtml(d.imageUrl, d.imageAlignment, d.imageSizePercent)
    return html
  }
  return ""
}

// The question's visible test cases — every non-hidden one, the same cases the
// trainer's Review Submission runs — shaped as judge test cases. Empty when
// there are none. (The question's Sample Input / Output is info only — shown
// with the question, never run.)
const visibleTestCases = (q: any): { input: string; expectedOutput: string; expectedType?: string; epsilon?: number }[] =>
  (Array.isArray(q?.testCases) ? q.testCases : [])
    .filter((t: any) => t && t.isHidden !== true)
    .map((t: any) => ({
      input: String(t.input ?? t.testInput ?? ""),
      expectedOutput: String(t.expectedOutput ?? t.output ?? t.expected ?? ""),
      expectedType: t.expectedType,
      epsilon: t.epsilon,
    }))
    .filter((t: any) => t.input || t.expectedOutput)

// A question's code as one comparable string — files by path, line endings
// and trailing blank space normalised — so "the same code that was
// submitted" is an exact check.
const codeSignature = (fs: { path: string; content: string }[]): string =>
  fs
    .map((f) => `${f.path}\u0000${String(f.content ?? "").replace(/\r\n?/g, "\n").replace(/\s+$/, "")}`)
    .sort()
    .join("\u0001")

// This browser's copy of a question's code in a test (exam.localBackupKey).
// `sig` is the code's codeSignature, `syncedSig` that of the code the server
// last confirmed: they differ while the server is missing edits.
type CodeBackup = {
  files: { path: string; content: string }[]
  folders: { path: string }[]
  language: string
  savedAt: number
  sig: string
  syncedSig: string | null
}
const readCodeBackup = (key: string): CodeBackup | null => {
  if (!key || typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(key)
    const b = raw ? JSON.parse(raw) : null
    return b && Array.isArray(b.files) ? (b as CodeBackup) : null
  } catch { return null }
}
const writeCodeBackup = (key: string, b: CodeBackup) => {
  if (!key || typeof window === "undefined") return
  try { window.localStorage.setItem(key, JSON.stringify(b)) } catch { /* full or unavailable */ }
}

// The author's Starter Code for a question (newer field, then the older
// `solutions.startedCode` / misspelled `staetedCode`), or "".
const authoredStarterOf = (q: any): string =>
  typeof q?.starterCode === "string" ? q.starterCode
  : typeof q?.solutions?.startedCode === "string" ? q.solutions.startedCode
  : typeof q?.solutions?.staetedCode === "string" ? q.solutions.staetedCode
  : ""

// Nothing worth submitting: every file blank, or the single entry file still
// exactly the starter it was seeded with.
const isEmptyCode = (fs: { content: string }[], starter: string): boolean => {
  if (fs.every((f) => !String(f.content ?? "").trim())) return true
  if (fs.length !== 1) return false
  const body = String(fs[0].content ?? "")
  if (starter && body.trim() === starter.trim()) return true
  return Object.values(STARTER_CODE).some((tpl) => tpl === body)
}

// Build a FileNode from a {path, content} draft/submission record.
const fileFromRecord = (r: any): FileNode => {
  const path = normPath(r.path || `/${r.filename || r.name || "main.txt"}`)
  const name = basename(path)
  return {
    id: uid("file"),
    filename: name,
    content: String(r.content ?? ""),
    language: (r.language as any) || detectLanguageFromFilename(name),
    path,
    folderPath: parentOf(path),
    isEntryPoint: !!r.isEntryPoint,
    lastModified: new Date(),
  }
}

// Reconstruct the full folder set: explicit folders + any implied by file paths.
const deriveFolders = (files: FileNode[], explicit: any[] = []): FolderNode[] => {
  const paths = new Set<string>()
  explicit.forEach((f) => { if (f?.path) paths.add(normPath(f.path)) })
  files.forEach((f) => {
    let p = f.folderPath
    while (p && p !== "/") { paths.add(p); p = parentOf(p) }
  })
  return Array.from(paths).map((p) => ({
    id: uid("folder"), name: basename(p), path: p, parentPath: parentOf(p),
  }))
}

// Seed a single starter file for a language.
// Content is intentionally BLANK per the workspace redesign — students see
// an empty editor and write their own solution instead of a language-agnostic
// "hello world" template. STARTER_CODE stays in the lib in case any other
// caller still wants it.
const seedFiles = (lang: SupportedLanguage): FileNode[] => {
  const cfg = LANGUAGE_CONFIG[lang]
  return [{
    id: uid("file"), filename: cfg.filename, content: "",
    language: lang, path: `/${cfg.filename}`, folderPath: "/",
    isEntryPoint: true, lastModified: new Date(),
  }]
}

// ═══════════════════════════════════════════════════════════════════════════════
export default function MultiFileCodeEditor({
  preview = false,
  practice,
  exercise,
  theme = "light",
  courseId,
  nodeId = "",
  nodeName = "",
  nodeType = "",
  subcategory = "",
  category = "",
  onBack,
  onCloseExercise,
  onNavigateToBreadcrumb,
  onClosePreview,
  courseName,
  hierarchy = [],
  exam,
}: MultiFileCodeEditorProps) {
  const examMode = !!exam
  // ─── Core editor state ──────────────────────────────────────────────────────
  const [files, setFiles] = useState<FileNode[]>([])
  const [folders, setFolders] = useState<FolderNode[]>([])
  const [openTabs, setOpenTabs] = useState<string[]>([])
  const [activeFileId, setActiveFileId] = useState<string | null>(null)
  const [selectedLanguage, setSelectedLanguage] = useState<SupportedLanguage>("python")
  const [ready, setReady] = useState(false)
  const previewDrafts = useRef(new Map<string, { files: { path: string; content: string }[]; folders: { path: string }[]; language: SupportedLanguage }>())
  const previewNotes = useRef(new Map<string, string>())

  const [questionWidth, setQuestionWidth] = useState(380)
  const [treeWidth, setTreeWidth] = useState(220)
  // VS Code-like Activity Bar: which side view is open. `null` collapses the
  // side panel entirely (only the icon rail stays visible); clicking the
  // selected icon again does that, and the editor takes the freed width.
  // Opens collapsed on every screen — the description and the editor get the
  // room; one tap on the activity bar opens the Explorer.
  const [sideView, setSideView] = useState<"explorer" | "search" | null>(null)
  const [isFull, setIsFull] = useState(false)
  const [showQDrawer, setShowQDrawer] = useState(false)
  // A question picture opened full size (click it in the description).
  const [zoomImg, setZoomImg] = useState<string | null>(null)
  useEffect(() => {
    if (!zoomImg) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setZoomImg(null) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [zoomImg])

  // ─── Run / terminal state ───────────────────────────────────────────────────
  const [termLines, setTermLines] = useState<TermLine[]>([])
  const [showTerminal, setShowTerminal] = useState(true)
  // Bottom-panel tab shown when the panel has both Terminal and Test Result
  // (graded exercise with the live compiler on); otherwise the panel's mode
  // fixes the one tab and this is ignored.
  const [bottomTab, setBottomTab] = useState<'terminal' | 'test-result'>('test-result')
  // Run tests / Submit show their results in a side drawer; the bottom panel
  // is the Console alone.
  const [resultsOpen, setResultsOpen] = useState(false)
  // Submit asks "Evaluate your code with AI?"; a Yes adds an AI code review
  // (complexity, parameters, suggestions) as the drawer's second tab.
  const [aiPromptOpen, setAiPromptOpen] = useState(false)
  const [aiReview, setAiReview] = useState<AiReviewState | null>(null)
  const [resultsView, setResultsView] = useState<"tests" | "ai">("tests")
  // Each question's AI review, kept like its test result: coming back to a
  // question shows its review again, and a review that finishes after the
  // student moved on is filed under its own question.
  const aiReviewsByQuestion = useRef(new Map<string, AiReviewState>())
  const [testResult, setTestResult] = useState<TestResultState | null>(null)
  // Each question's last finished Run tests / Submit result, so coming back to
  // a question shows its result (and the Test results button) again; a
  // question not tested yet still opens clean.
  const resultsByQuestion = useRef(new Map<string, TestResultState>())
  const [selectedCaseIndex, setSelectedCaseIndex] = useState<number>(0)
  // Monotonic counter bumped on every question switch AND on component
  // unmount, so any in-flight run's late continuations (a live run's output,
  // a Pyodide worker whose stop() was called before its handle had even been
  // assigned, etc.) can compare the generation they were STARTED under to
  // the current one and drop their writes when superseded — otherwise they
  // would land in the NEXT question's terminal.
  const runGenRef = useRef(0)

  // ─── Interactive (Pyodide) run state ────────────────────────────────────────
  const [interactiveActive, setInteractiveActive] = useState(false) // an interactive run is in progress
  const [awaitingInput, setAwaitingInput] = useState(false)
  const [inputPrompt, setInputPrompt] = useState("")
  const interactiveHandleRef = useRef<InteractiveHandle | null>(null)
  // Run of a Function-based Java question (see runFunctionCases): Stop and a
  // question switch abort it.
  const fnRunAbortRef = useRef<AbortController | null>(null)
  // Python Runs are numbered; Stop marks every run up to the current one as
  // stopped, so a run still starting (loading saved files, or Pyodide) does
  // not start after all — even if Run was clicked again meanwhile.
  const runSeqRef = useRef(0)
  const stoppedRunRef = useRef(0)
  const inputPromptRef = useRef("")
  // A live run on the compiler service (every language but Python, which
  // runs on Pyodide above). `interactiveActive` covers both kinds of run.
  const liveSessionRef = useRef<LiveSession | null>(null)

  // ─── Files the program creates on Run (Python) ──────────────────────────────
  // Saved on the server under today's date (GET/PUT /api/code-files, deleted
  // daily), loaded into every Run so the program can read them back, and shown
  // read-only in the Explorer. Kept apart from `files`, so drafts, Run tests
  // and Submit never include them.
  const [outputFiles, setOutputFiles] = useState<OutputFile[]>([])
  const previewOutputFiles = useRef(new Map<string, OutputFile[]>())
  // Every save still in flight, and the last run until it has fully ended
  // (a stopped run reports its files late) — the next Run waits for both
  // before loading, so it never starts from a set about to change.
  const outputSaveRef = useRef<Promise<void>>(Promise.resolve())
  const runSettledRef = useRef<Promise<void>>(Promise.resolve())

  // ─── Visualizer state (PythonTutor-style streaming trace) ───────────────────
  const [showVisualizer, setShowVisualizer] = useState(false)
  const [vizLoading, setVizLoading] = useState(false)
  const [vizRunning, setVizRunning] = useState(false)
  const [vizSteps, setVizSteps] = useState<TraceStep[]>([])
  const [vizSource, setVizSource] = useState("")
  const [vizComplete, setVizComplete] = useState(false)
  const [vizTruncated, setVizTruncated] = useState(false)
  const [vizInputs, setVizInputs] = useState<string[]>([])
  const [vizAwait, setVizAwait] = useState(false)
  const [vizPrompt, setVizPrompt] = useState("")
  const vizBufRef = useRef("")
  // Python traces in the browser; the other languages trace on the compiler
  // service (instrumented program, steps streamed back in its output).
  const [vizEngine, setVizEngine] = useState<"browser" | "server">("browser")
  const [vizLabel, setVizLabel] = useState("Python")
  const [vizQueuePos, setVizQueuePos] = useState<number | null>(null)
  const vizSessionRef = useRef<LiveSession | null>(null)
  const vizInputRef = useRef<((text: string) => void) | null>(null)
  const vizAwaitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const vizGenRef = useRef(0)

  // ─── Question / exercise state ──────────────────────────────────────────────
  const questions = useMemo(() => exercise?.questions ?? [], [exercise])
  // Category-aware noun for student-facing CTAs. Trainers author one
  // "Exercise" doc but attach it under We_Do (student practices → treated
  // as an assignment) or You_Do (student is graded → treated as an
  // assessment). Using the neutral "exercise" everywhere read as generic
  // and lost the pedagogy signal, so we resolve the noun from category.
  // I_Do (instructor demo) stays "exercise".
  const activityNoun: 'assignment' | 'assessment' | 'exercise' | 'practice' =
    isPracticeActivity(category, subcategory) ? 'practice'
    : category === 'We_Do' ? 'assignment'
    : category === 'You_Do' ? 'assessment'
    : 'exercise'
  const ActivityNoun = activityNoun.charAt(0).toUpperCase() + activityNoun.slice(1)
  // The Finish button calls a We Do assignment an exercise ("Finish Exercise").
  const finishNoun = activityNoun === "assignment" ? "exercise" : activityNoun
  const FinishNoun = finishNoun.charAt(0).toUpperCase() + finishNoun.slice(1)
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
  const currentQuestion = questions[currentQuestionIndex] || null
  // The question on screen right now — a run that finishes after the student
  // has moved on files its result under its own question instead of here.
  const shownQuestionId = useRef("")
  shownQuestionId.current = currentQuestion?._id ? String(currentQuestion._id) : ""

  // When each question was first opened — sent on submit as `questionStartedAt`
  // so the report can show the time taken per question.
  const questionOpenedAtRef = useRef<Record<string, string>>({})
  useEffect(() => {
    const id = currentQuestion?._id ? String(currentQuestion._id) : ""
    if (id && !questionOpenedAtRef.current[id]) questionOpenedAtRef.current[id] = new Date().toISOString()
  }, [currentQuestion?._id])

  // We Do: while this editor is open the trainer's Live Dashboard shows the
  // learner as Started. Submitting a question doesn't finish the assignment —
  // only Finish does. You Do reports through its exam session instead.
  useAssignmentPresence({
    assessmentId: exercise?._id ? String(exercise._id) : "",
    courseId, nodeId, nodeType,
    enabled: !preview && (category === "We_Do" || isPracticeActivity(category, subcategory)),
  })

  // The step-through visualizer: Python is traced in the browser with
  // sys.settrace (lib/pythonTracer.ts); Java, C, C++, JavaScript, TypeScript
  // and Go are instrumented and traced on the compiler service. The button
  // follows the selected language, which is always clamped to the languages
  // the trainer configured, so every configured language gets it. Not in a
  // You Do test (exam mode): there it would step through the answer.
  const canVisualize = !examMode && (selectedLanguage === "python" || !!SERVER_TRACE_LANG[selectedLanguage])

  const [fullExercise, setFullExercise] = useState<any>(exercise || null)

  // Manual exposes Run/Terminal only; Automation and AI keep test results.
  const evalMethod = useMemo(
    () => resolveEvaluationMethod(fullExercise ?? exercise, category).method,
    [fullExercise, exercise, category],
  )
  const isManualEval = evalMethod === 'manual'

  // The description panel beside the editor — the toolbar's Hide / Show
  // description toggles it for more editor room.
  const [showQuestionPanel, setShowQuestionPanel] = useState(true)
  useEffect(() => {
    if (typeof window === "undefined") return
    const lg = window.matchMedia("(min-width: 1024px)")
    // Crossing below 1024px folds the Explorer so the editor keeps a usable
    // width. Nothing opens by itself on the way back up — a panel the student
    // opened stays their choice.
    const onLg = (e: MediaQueryListEvent) => { if (!e.matches) setSideView(null) }
    lg.addEventListener("change", onLg)
    return () => lg.removeEventListener("change", onLg)
  }, [])
  const [solvedQuestions, setSolvedQuestions] = useState<Set<number>>(new Set())
  // Track which questions the student has started (typed real content into
  // any file). Drives the Finish modal's Completed / Incomplete / Not
  // attempted split so the counts are honest, not guesses. Filled by
  // onEditorChange for the current question, and pre-hydrated on load
  // when a draft or previous submission already carries non-empty files.
  const [attemptedQuestions, setAttemptedQuestions] = useState<Set<number>>(new Set())

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSubmittingQuestion, setIsSubmittingQuestion] = useState(false)
  // Run tests — evaluates the current code against the trainer's testcases
  // (server-side judge, same endpoint Submit uses) but does NOT mark the
  // question as solved. Separate loading flag so the Run tests button can
  // spin independently of the Submit button.
  const [isRunningTestCases, setIsRunningTestCases] = useState(false)
  // Run tests: its place in the queue while every runner is busy.
  const [testsQueuePos, setTestsQueuePos] = useState<number | null>(null)
  // Run: its place in the queue while every runner is busy. (No
  // "Input (optional)" box: the student types input in the Terminal while
  // the program runs.)
  const [runQueuePos, setRunQueuePos] = useState<number | null>(null)
  const isSubmitGuardRef = useRef(false)
  const isSubmitQuestionGuardRef = useRef(false)
  const isRunTestCasesGuardRef = useRef(false)
  const lastEvaluationWasPreview = useRef(false)

  const [showBackConfirm, setShowBackConfirm] = useState(false)
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false)
  // The Finish modal's question list: Completed or Incomplete.
  const [finishTab, setFinishTab] = useState<"completed" | "incomplete">("incomplete")
  const [showDetailsModal, setShowDetailsModal] = useState(false)
  const [showOverviewModal, setShowOverviewModal] = useState(false)
  // Notes panel — a lightweight per-exercise scratchpad. Toggled from the
  // Notes tab on the left nav rail; body autosaves to localStorage
  // (keyed by exercise + question so switching questions swaps context).
  const [showNotesPanel, setShowNotesPanel] = useState(false)
  const [notesText, setNotesText] = useState<string>("")
  const [pendingNavLevel, setPendingNavLevel] = useState<null | "course" | "hierarchy" | "category">(null)

  const [exerciseTimeLeft, setExerciseTimeLeft] = useState<number | null>(null)

  // Resize state captured on mouseDown so the mouseMove math is a pure
  // delta from the click point — no bounding-rect assumptions about the
  // Problems sidebar / activity bar widths. Fixes drag-jump-to-min when
  // those offsets don't match the old formula.
  type ResizeKind =
    | { kind: 'question'; startX: number; startWidth: number }
    | { kind: 'tree';     startX: number; startWidth: number }
    | { kind: 'bottom';   startY: number; startHeight: number }
  const resizing = useRef<null | ResizeKind>(null)
  // Bottom-panel (Terminal + Test Result) height. Drag grip on the top
  // edge updates this; clamped to a sensible min/max so the editor never
  // vanishes and the terminal never becomes too tiny to read.
  const [outputMaximized, setOutputMaximized] = useState(false)
  const [bottomPanelHeight, setBottomPanelHeight] = useState<number>(260)
  const containerRef = useRef<HTMLDivElement>(null)

  // ─── Re-fetch full exercise (totalMarks etc.) ───────────────────────────────
  useEffect(() => {
    setFullExercise(exercise || null)
    if (!exercise?._id || preview) return
    fetch(`${API}/exercise/${exercise._id}`, { headers: { ...authHeaders(), "Content-Type": "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return
        const full = data.data || data.exercise || data
        if (full?._id) setFullExercise({ ...full, questions: exercise.questions ?? full.questions })
      })
      .catch(() => {})
  }, [exercise?._id, preview])
  const exData = fullExercise ?? exercise
  // Exercise Settings › AI code review — Submit asks "Evaluate your code with AI?"
  const aiReviewOn = exData?.evaluationMethod?.aiReview === true

  // ─── Available languages from exercise ──────────────────────────────────────
  const availableLanguages = useMemo<SupportedLanguage[]>(() => {
    // programmingSettings, or exerciseInformation for tests saved by the You Do assessment form.
    const raw = [exData, exercise].map(exerciseLanguages).find((l) => l.length > 0) ?? []
    const normalized = (raw as string[]).map(normalizeLanguage).filter((l): l is SupportedLanguage => !!l)
    // Keep the trainer's order (dedupe only) so the default (first) language matches the instructions page.
    const unique = normalized.filter((l, i) => normalized.indexOf(l) === i)
    return unique.length > 0 ? unique : (["python"] as SupportedLanguage[])
  }, [exData, exercise])

  // Run and its existing live terminal are available for every evaluation method.
  const liveInteraction = true
  // The bottom panel is the Console only, for every evaluation method; test
  // results open in the drawer (TestResultsDrawer) when Run tests / Submit
  // starts evaluating.
  const panelMode = "terminal" as const
  useEffect(() => {
    setBottomTab("terminal")
    if (!isManualEval && testResult?.status === "evaluating") setResultsOpen(true)
  }, [testResult?.status, isManualEval])

  // ─── Terminal logging helper ────────────────────────────────────────────────
  const log = useCallback((kind: TermLine["kind"], text: string) => {
    if (!text) return
    setTermLines((prev) => [...prev, { id: uid("t"), kind, text }])
  }, [])

  // ─── Output files → read-only Explorer / tab nodes ──────────────────────────
  // The id is derived from the path so an open tab survives the list being
  // refreshed after every Run.
  const outputNodes = useMemo<FileNode[]>(() => outputFiles.map((o) => {
    const path = normPath(o.path)
    const name = basename(path)
    return {
      id: `output:${path}`,
      filename: name,
      content: o.encoding === "utf8" ? o.content : `(binary file, ${o.size} bytes — not shown)`,
      language: detectLanguageFromFilename(name),
      path,
      folderPath: parentOf(path),
      isEntryPoint: false,
      isOutput: true,
    }
  }), [outputFiles])

  // Close tabs of output files that no longer exist (deleted by the program,
  // or the day rolled over).
  useEffect(() => {
    const live = new Set(outputNodes.map((n) => n.id))
    const stale = (id: string) => id.startsWith("output:") && !live.has(id)
    setOpenTabs((prev) => {
      if (!prev.some(stale)) return prev
      const next = prev.filter((id) => !stale(id))
      setActiveFileId((cur) => (cur && stale(cur) ? (next[next.length - 1] ?? null) : cur))
      return next
    })
  }, [outputNodes])

  // ─── Active / entry file helpers ────────────────────────────────────────────
  // `activeFile` is always a project file; an open output tab leaves it null.
  const activeFile = files.find((f) => f.id === activeFileId) || null
  const activeTabFile = activeFile || outputNodes.find((f) => f.id === activeFileId) || null
  const openFileObjs = useMemo(
    () => openTabs
      .map((id) => files.find((f) => f.id === id) || outputNodes.find((f) => f.id === id))
      .filter(Boolean) as FileNode[],
    [openTabs, files, outputNodes],
  )

  const openFile = useCallback((id: string) => {
    setOpenTabs((prev) => (prev.includes(id) ? prev : [...prev, id]))
    setActiveFileId(id)
  }, [])

  const closeTab = useCallback((id: string) => {
    setOpenTabs((prev) => {
      const next = prev.filter((t) => t !== id)
      setActiveFileId((cur) => (cur === id ? (next[next.length - 1] ?? null) : cur))
      return next
    })
  }, [])

  // ═════════════════════════════════════════════════════════════════════════════
  // Reset the terminal + any in-flight run when the student switches question.
  //
  // The terminal is a singleton owned by this component (parent-owned
  // `termLines`, `interactiveActive`, `awaitingInput`, `inputPrompt`,
  // plus the live-run and Pyodide worker handles). None of
  // those get reset by the hydrate effect below, so without this teardown the
  // previous question's stdout/stderr, the "N ms" chip, and any live
  // `input()` prompt from a paused Pyodide worker all bleed into the next
  // question — exactly the bug being fixed. An in-flight Piston fetch or a
  // running Pyodide worker also keeps pumping output into `termLines` after
  // the switch (its onStdout/onStderr closures were captured against the
  // OLD question), so we must ABORT/STOP them first, not just wipe the array.
  //
  // The first render (initial mount) is deliberately skipped: nothing is
  // running yet and we don't want to noisily overwrite the initial state
  // that hasn't been touched.
  const didInitTerminalReset = useRef(false)
  useEffect(() => {
    if (!didInitTerminalReset.current) {
      didInitTerminalReset.current = true
      return
    }
    // Bump the run generation FIRST. Every in-flight run's continuations
    // (see runLive/runInteractive/visualize below) compare this against the
    // value they captured at start and no-op if the generation moved on —
    // so late output from a live run, or a Pyodide handle that resolves
    // several seconds after a cold-load Next click, cannot leak into the
    // new question's terminal.
    runGenRef.current += 1
    fnRunAbortRef.current?.abort()
    // Tear down any active Pyodide interactive run — this terminates the
    // Web Worker (see pyodideRunner.stop) so its onStdout/onStderr/onDone
    // callbacks stop firing.
    try { interactiveHandleRef.current?.stop() } catch { /* noop */ }
    interactiveHandleRef.current = null
    // Live runs on the compiler service (Run and the Visualizer) end too.
    for (const ref of [liveSessionRef, vizSessionRef]) { ref.current?.stop(); ref.current?.dispose(); ref.current = null }
    vizGenRef.current += 1
    clearTimeout(vizAwaitTimer.current)
    setVizQueuePos(null)

    // Fresh terminal state.
    setTermLines([])
    setInteractiveActive(false)
    setAwaitingInput(false)
    setInputPrompt("")
    inputPromptRef.current = ""

    // The visualizer is a modal peer of the terminal that hangs off the same
    // execution engine — resetting it here keeps the guarantee "fresh state
    // for the next question" honest (an open trace stepping through Q1's
    // program would be confusing on Q2).
    setShowVisualizer(false)
    setVizLoading(false)
    setVizRunning(false)
    setVizSteps([])
    setVizSource("")
    setVizComplete(false)
    setVizTruncated(false)
    setVizInputs([])
    setVizAwait(false)
    setVizPrompt("")
    vizBufRef.current = ""

    // Bottom-panel reset for the new question. A Test Result belongs to its
    // own question — showing one question's result above another would look
    // like that one had already been graded. So the opened question gets back
    // its own saved result (none yet → a clean panel).
    setTestResult(resultsByQuestion.current.get(shownQuestionId.current) ?? null)
    setSelectedCaseIndex(0)
    setBottomTab('terminal')
    setResultsOpen(false)
    setAiReview(aiReviewsByQuestion.current.get(shownQuestionId.current) ?? null)
    setResultsView('tests')

    // Load per-question notes from localStorage for the freshly-selected
    // question. Miss = blank scratchpad. Storage key includes both
    // exercise + question ids so the same student's notes on different
    // questions don't collide.
    try {
      const key = `lms_notes_${exercise?._id || 'ex'}_${currentQuestion?._id || 'q'}`
      const raw = preview ? previewNotes.current.get(key) : typeof window !== 'undefined' ? localStorage.getItem(key) : null
      setNotesText(raw ?? "")
    } catch { setNotesText("") }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentQuestion?._id])

  // Autosave notes on change (debounced 500ms) so the student's
  // scratchpad survives a reload without a Save button. Same key rule as
  // the load — question-scoped.
  useEffect(() => {
    if (!currentQuestion?._id) return
    const key = `lms_notes_${exercise?._id || 'ex'}_${currentQuestion._id}`
    const t = setTimeout(() => {
      try {
        if (preview) previewNotes.current.set(key, notesText)
        else localStorage.setItem(key, notesText)
      } catch { /* quota */ }
    }, 500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notesText, currentQuestion?._id])

  // Component-unmount teardown of the SAME run handles. Without this, a user
  // who clicks Back / closes the tab while a Pyodide run is still executing
  // leaves the Web Worker alive until the browser GCs it, and its onmessage
  // handler keeps calling setState on the unmounted tree (React 18 warns in
  // dev; silent in prod). Kept minimal — file drafts are handled elsewhere.
  useEffect(() => {
    return () => {
      runGenRef.current += 1
      fnRunAbortRef.current?.abort()
      try { interactiveHandleRef.current?.stop() } catch { /* noop */ }
      interactiveHandleRef.current = null
      // The server also ends a live run when the socket goes; this ends it now.
      for (const ref of [liveSessionRef, vizSessionRef]) { ref.current?.stop(); ref.current?.dispose(); ref.current = null }
      vizGenRef.current += 1
      clearTimeout(vizAwaitTimer.current)
    }
  }, [])

  // ═════════════════════════════════════════════════════════════════════════════
  // Load (draft → previous submission → starter) on question/exercise change
  // ═════════════════════════════════════════════════════════════════════════════
  //
  // `loadedForRef` tracks the (exerciseId, questionId) the files/folders in
  // state actually correspond to. saveDraft consults it to refuse writes
  // whose payload questionId doesn't match — this closes a race where, at
  // the moment the student clicks Next, `currentQuestion?._id` has already
  // moved to the new question but `files/folders` are still the previous
  // question's contents. Without the guard, the heartbeat-effect cleanup
  // fires `saveDraft(true)` and posts { NEW questionId, OLD files } to
  // /draft/save, so when the load effect then reads /draft/load for the new
  // question it hydrates the previous question's code — exactly the "typed
  // solution follows me to the next question" bug the user reported.
  const loadedForRef = useRef<{ exerciseId: string | null; questionId: string | null }>({ exerciseId: null, questionId: null })

  // A test (exam mode): each question's code is also kept in this browser, so
  // code typed while the server can't be reached survives a closed page —
  // written as it is typed, marked as on the server once a draft save
  // answers. On load it wins over the server's draft while it holds edits
  // the server never got, and when the server can't be reached.
  const backupPrefix = !preview && examMode ? String(exam?.localBackupKey || "") : ""
  // Per question: the codeSignature of the code the server last confirmed.
  const serverSigRef = useRef<Map<string, string | null>>(new Map())

  useEffect(() => {
    let cancelled = false
    const primary = availableLanguages[0] || "python"
    // Mark files as no longer trustworthy for saving under any question —
    // stale saves that fire during the async load window (heartbeat
    // cleanup, in-flight debounced write) will now be dropped in saveDraft.
    loadedForRef.current = { exerciseId: null, questionId: null }
    setReady(false)
    setSelectedLanguage((prev) => (availableLanguages.includes(prev) ? prev : primary))

    // The question can carry an author-provided Starter Code (Code Setup
    // section on ProgrammingQuestionForm). Read it here so the entry file
    // can seed with it when no draft/submission wins. Old records used
    // `solutions.startedCode` (and even the misspelled `staetedCode`) —
    // the single-file editor consults both, and we match that.
    const cq: any = currentQuestion || {}
    const authoredStarter: string = (
      typeof cq.starterCode === "string" ? cq.starterCode :
      typeof cq?.solutions?.startedCode === "string" ? cq.solutions.startedCode :
      typeof cq?.solutions?.staetedCode === "string" ? cq.solutions.staetedCode : ""
    )

    // seedFiles() creates one empty entry file; if the question shipped a
    // Starter Code, drop it into that file's content so the student opens
    // to the author's scaffold instead of a blank editor — only when it is
    // written in that language (the question's Code Setup language, else
    // told from the code): a test moved from Python to Java opens a blank
    // Main.java, not the Python starter inside it.
    const starterDeclared: string | undefined =
      typeof cq.starterCode === "string" && cq.codeSetupLanguage ? String(cq.codeSetupLanguage) : undefined
    const seedWithAuthorStarter = (lang: SupportedLanguage): FileNode[] => {
      const seed = seedFiles(lang)
      if (authoredStarter && seed[0] && starterFitsLanguage(authoredStarter, lang, starterDeclared)) seed[0].content = authoredStarter
      return seed
    }

    const hydrate = (fileRecords: any[], folderRecords: any[], lang: SupportedLanguage) => {
      if (cancelled) return
      const fs = fileRecords.map(fileFromRecord)
      const hydratedFromExistingWork = fs.length > 0
      if (fs.length === 0) { fs.push(...seedWithAuthorStarter(lang)) }
      if (!fs.some((f) => f.isEntryPoint)) {
        const entry = fs.find((f) => f.language === lang) || fs[0]
        if (entry) entry.isEntryPoint = true
      }
      const fol = deriveFolders(fs, folderRecords)
      setFiles(fs)
      setFolders(fol)
      const first = fs.find((f) => f.isEntryPoint) || fs[0]
      setOpenTabs(first ? [first.id] : [])
      setActiveFileId(first ? first.id : null)
      setSelectedLanguage(lang)
      // Files now correspond to this exercise+question. Re-open the save
      // gate; saveDraft will accept writes whose payload questionId matches.
      loadedForRef.current = { exerciseId: exercise?._id || null, questionId: currentQuestion?._id || null }
      setReady(true)
      // A load that came from an existing draft or previous submission
      // (rather than a fresh seed) means the student already worked on
      // this question — mark it attempted so the Finish modal shows it
      // as Incomplete (not Not-Attempted) even if they don't type again
      // this session.
      if (hydratedFromExistingWork && fs.some((f) => (f.content || '').trim().length > 0)) {
        setAttemptedQuestions((prev) => prev.has(currentQuestionIndex) ? prev : new Set(prev).add(currentQuestionIndex))
      }
    }

    ;(async () => {
      const exerciseId = exercise?._id
      const questionId = currentQuestion?._id
      if (preview) {
        // Let the old render's effects finish before marking the new files loaded.
        await Promise.resolve()
        if (cancelled) return
        const saved = previewDrafts.current.get(String(questionId))
        hydrate(saved?.files || [], saved?.folders || [], saved?.language || primary)
        return
      }

      // 1) draft — a draft whose only file is a pristine template (an old
      // library STARTER_CODE snapshot from before the workspace went blank,
      // or the question's own authored starter with no student edits) is
      // treated as "no work yet" so we fall through and re-seed from the
      // authored starter. Without this, once a student first opened the
      // question the autosaved starter would be locked in forever.
      const isPristineStarter = (files: any[]): boolean => {
        if (!files || files.length !== 1) return false
        const only = files[0]
        const body = (only?.content ?? "").toString()
        if (body.trim() === "") return true
        if (authoredStarter && body === authoredStarter) return true
        return Object.values(STARTER_CODE).some((tpl) => tpl === body)
      }
      const langOf = (l: unknown): SupportedLanguage => {
        const n = normalizeLanguage(String(l || ""))
        return n && availableLanguages.includes(n) ? n : primary
      }
      // This browser's copy (a test only) — see backupPrefix.
      const local = backupPrefix && questionId ? readCodeBackup(`${backupPrefix}_${questionId}`) : null
      const localUsable = !!local && local.files.length > 0 && !isPristineStarter(local.files)
      const localUnsynced = localUsable && local!.sig !== local!.syncedSig
      const fromLocal = () => {
        serverSigRef.current.set(String(questionId), local!.syncedSig)
        hydrate(local!.files, local!.folders || [], langOf(local!.language))
        // The next draft save sends it to the server.
      }
      if (exerciseId && questionId) {
        try {
          const r = await fetch(`${API}/draft/load?exerciseId=${exerciseId}&questionId=${questionId}`, { headers: authHeaders(), cache: "no-store" })
          if (backupPrefix && !r.ok) throw new Error(`draft load ${r.status}`)
          const data = await r.json()
          const d = data?.draft
          const serverHas = !!d && Array.isArray(d.files) && d.files.length > 0 && !isPristineStarter(d.files)
          // Edits this browser kept that the server never got — unless the
          // server's draft is newer (the test went on on another computer).
          const serverAt = serverHas ? Date.parse(d.updatedAt) : NaN
          if (localUnsynced && !(serverAt > local!.savedAt)) { fromLocal(); return }
          if (serverHas) {
            if (backupPrefix) serverSigRef.current.set(String(questionId), codeSignature(d.files))
            hydrate(d.files, d.folders || [], langOf(d.language))
            return
          }
        } catch {
          // The server can't be reached: this browser's copy, if any.
          if (localUsable) { fromLocal(); return }
        }
      }

      // 2) previous submission
      if (exerciseId && questionId && courseId && category) {
        try {
          const r = await fetch(`${API}/courses/answers/previous-submission?courseId=${courseId}&exerciseId=${exerciseId}&questionId=${questionId}&category=${category}`, { headers: authHeaders() })
          if (r.ok) {
            const data = await r.json()
            if (data?.success && data?.data?.files?.length) {
              const savedLang = normalizeLanguage(data.data.selectedProgrammingLanguage || "")
              const lang = savedLang && availableLanguages.includes(savedLang) ? savedLang : primary
              hydrate(data.data.files, data.data.folders || [], lang)
              return
            }
          }
        } catch { /* fall through */ }
      }

      // 3) starter — falls through hydrate([], …) which now consults the
      // authored Starter Code first, and finally an empty file.
      hydrate([], [], primary)
    })()

    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise?._id, currentQuestion?._id, availableLanguages.join(",")])

  // ═════════════════════════════════════════════════════════════════════════════
  // Submit only when there is something new to submit
  // ═════════════════════════════════════════════════════════════════════════════
  // Signature of the code last submitted, per question. Set on a successful
  // Submit, and read once per question from the stored submission so it holds
  // after a reload too (the editor itself opens on the autosaved draft, which
  // can be newer than what was submitted).
  const [submittedSigs, setSubmittedSigs] = useState<Record<string, string>>({})
  useEffect(() => {
    if (preview) return
    const exerciseId = exercise?._id
    const questionId = currentQuestion?._id ? String(currentQuestion._id) : ""
    if (!exerciseId || !questionId || !courseId || !category) return
    let cancelled = false
    ;(async () => {
      try {
        const r = await fetch(`${API}/courses/answers/previous-submission?courseId=${courseId}&exerciseId=${exerciseId}&questionId=${questionId}&category=${category}`, { headers: authHeaders() })
        if (!r.ok) return
        const data = await r.json()
        const recs = data?.success && Array.isArray(data?.data?.files) ? data.data.files : []
        if (cancelled || !recs.length) return
        const sig = codeSignature(recs.map(fileFromRecord))
        setSubmittedSigs((prev) => (prev[questionId] !== undefined ? prev : { ...prev, [questionId]: sig }))
      } catch { /* no stored submission — Submit stays available */ }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise?._id, currentQuestion?._id])

  // ═════════════════════════════════════════════════════════════════════════════
  // Rehydrate the solved set across the WHOLE exercise on load
  // ═════════════════════════════════════════════════════════════════════════════
  // The Finish modal's Completed / Incomplete split is driven by
  // `solvedQuestions`, which otherwise only fills as the student submits during
  // THIS session (submitQuestion / submitExercise). After a reload the earlier
  // submissions are still stored server-side — the code even hydrates back into
  // the editor — but the solved set started empty, so every already-submitted
  // question wrongly showed up under Incomplete (and the count read "0 of N").
  // Here we ask the submission store which questions already carry a real submit
  // (status submitted/solved — not an 'attempted'/'skipped' nav-save, matching
  // answer.js's own `realSubmit` rule) and seed the set, so the modal is correct
  // immediately after a refresh. Runs once per exercise; it only ADDS, never
  // clearing anything submitted live this session.
  useEffect(() => {
    if (preview) return
    const exerciseId = exercise?._id
    if (!exerciseId || !courseId || !category || questions.length === 0) return
    let cancelled = false
    ;(async () => {
      const marks = await Promise.all(
        questions.map(async (q: any, idx: number) => {
          const questionId = q?._id ? String(q._id) : ""
          if (!questionId) return null
          try {
            const r = await fetch(
              `${API}/courses/answers/previous-submission?courseId=${courseId}&exerciseId=${exerciseId}&questionId=${questionId}&category=${category}`,
              { headers: authHeaders() },
            )
            if (!r.ok) return null
            const data = await r.json()
            if (!data?.success) return null
            const status = String(data?.data?.status || "")
            // A genuine submit — exclude pure navigation / skip autosaves.
            const submitted = status !== "" && !["attempted", "skipped"].includes(status)
            return submitted ? idx : null
          } catch {
            return null
          }
        }),
      )
      if (cancelled) return
      const solved = marks.filter((i): i is number => i !== null)
      if (solved.length) {
        setSolvedQuestions((prev) => {
          const next = new Set(prev)
          solved.forEach((i) => next.add(i))
          return next
        })
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise?._id, questions.length])

  const currentCodeSig = useMemo(() => codeSignature(files), [files])
  // The code a Run started from - a later submit sends that run's output
  // with the answer, flagged stale when the code changed afterwards.
  const codeSigRef = useRef(currentCodeSig)
  codeSigRef.current = currentCodeSig
  const lastRunSigRef = useRef<string | null>(null)
  const lastRunAtRef = useRef<string | null>(null)
  const markRunStart = () => { lastRunSigRef.current = codeSigRef.current; lastRunAtRef.current = new Date().toISOString() }
  const submittedSig = currentQuestion?._id ? submittedSigs[String(currentQuestion._id)] : undefined
  // The code on screen is exactly what was last submitted — resubmitting it
  // would only store and grade the same answer again.
  // Only for a question the Finish summary also counts as submitted: Run tests
  // posts to the same endpoint, so a stored copy of this code alone is not a
  // Submit (it showed "Submitted ✓" while Finish listed the question as
  // "Started, not submitted", and Submit refused the unchanged code).
  const unchangedSinceSubmit = solvedQuestions.has(currentQuestionIndex) && submittedSig !== undefined && submittedSig === currentCodeSig
  const codeIsEmpty = useMemo(() => isEmptyCode(files, authoredStarterOf(currentQuestion)), [files, currentQuestion])
  const submitBlocked = isSubmittingQuestion || isSubmitting || isRunningTestCases || !ready || codeIsEmpty || unchangedSinceSubmit

  // ═════════════════════════════════════════════════════════════════════════════
  // Auto-save draft (debounced on change + 15s heartbeat + final flush)
  // ═════════════════════════════════════════════════════════════════════════════
  const buildDraftPayload = useCallback(() => ({
    exerciseId: exercise?._id,
    questionId: currentQuestion?._id,
    language: selectedLanguage,
    files: files.map((f) => ({ path: f.path, content: f.content })),
    folders: folders.map((f) => ({ path: f.path })),
  }), [exercise?._id, currentQuestion?._id, selectedLanguage, files, folders])

  const draftRef = useRef(buildDraftPayload)
  useEffect(() => { draftRef.current = buildDraftPayload }, [buildDraftPayload])

  const saveDraft = useCallback(async (keepalive = false) => {
    const payload = draftRef.current()
    if (!payload.exerciseId || !payload.questionId || !ready) return
    // Guard: the files/folders in state must actually correspond to the
    // payload's questionId. During a Next-question transition, currentQuestion
    // updates BEFORE the async load hydrates new files, so draftRef.current()
    // can briefly produce { NEW questionId, OLD files } — writing that would
    // stamp the previous question's code onto the new question's draft.
    const loaded = loadedForRef.current
    if (loaded.exerciseId !== payload.exerciseId || loaded.questionId !== payload.questionId) return
    if (preview) {
      previewDrafts.current.set(String(payload.questionId), payload)
      return
    }
    try {
      const r = await fetch(`${API}/draft/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(payload),
        keepalive,
      })
      // A test: the server has this code now — this browser's copy is in step.
      if (r.ok && backupPrefix) {
        const qid = String(payload.questionId)
        const sig = codeSignature(payload.files)
        serverSigRef.current.set(qid, sig)
        const key = `${backupPrefix}_${qid}`
        const b = readCodeBackup(key)
        if (b && b.syncedSig !== sig) writeCodeBackup(key, { ...b, syncedSig: sig })
      }
    } catch { /* best-effort */ }
  }, [ready, preview, backupPrefix])

  // Retain edits immediately between question switches without touching drafts.
  useEffect(() => {
    if (!preview || !ready) return
    const payload = buildDraftPayload()
    if (loadedForRef.current.questionId === payload.questionId) previewDrafts.current.set(String(payload.questionId), payload)
  }, [preview, ready, buildDraftPayload])

  // debounce on content/tree change
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => { void saveDraft(false) }, 1500)
    return () => clearTimeout(t)
  }, [files, folders, ready, saveDraft])

  // 15s heartbeat + final flush
  useEffect(() => {
    if (!ready) return
    const id = setInterval(() => { void saveDraft(false) }, 15000)
    return () => { clearInterval(id); void saveDraft(true) }
  }, [ready, saveDraft])

  // A test: this browser's copy of the code, written as it is typed (see
  // backupPrefix). Only once the files on screen are this question's.
  useEffect(() => {
    if (!backupPrefix || !ready) return
    const qid = currentQuestion?._id ? String(currentQuestion._id) : ""
    const loaded = loadedForRef.current
    if (!qid || loaded.exerciseId !== (exercise?._id || null) || loaded.questionId !== currentQuestion?._id) return
    const t = setTimeout(() => {
      const recFiles = files.map((f) => ({ path: f.path, content: f.content }))
      const sig = codeSignature(recFiles)
      const key = `${backupPrefix}_${qid}`
      const prev = readCodeBackup(key)
      if (prev && prev.sig === sig) return
      const known = serverSigRef.current.has(qid) ? serverSigRef.current.get(qid)! : prev?.syncedSig ?? null
      writeCodeBackup(key, {
        files: recFiles, folders: folders.map((f) => ({ path: f.path })), language: selectedLanguage,
        savedAt: Date.now(), sig, syncedSig: known,
      })
    }, 300)
    return () => clearTimeout(t)
  }, [backupPrefix, ready, files, folders, selectedLanguage, currentQuestion?._id, exercise?._id])

  // ═════════════════════════════════════════════════════════════════════════════
  // File / folder operations
  // ═════════════════════════════════════════════════════════════════════════════
  const pathExists = useCallback((p: string) =>
    files.some((f) => f.path === p) || folders.some((f) => f.path === p), [files, folders])

  const createFile = useCallback((parentFolder: string, rawName: string) => {
    const name = rawName.trim().replace(/^\/+/, "")
    if (!name) return
    const path = joinPath(parentFolder, name)
    if (pathExists(path)) { toast.error(`${name} already exists.`); return }
    const node: FileNode = {
      id: uid("file"), filename: basename(path), content: "",
      language: detectLanguageFromFilename(basename(path)),
      path, folderPath: parentFolder, isEntryPoint: false, lastModified: new Date(),
    }
    setFiles((prev) => [...prev, node])
    setFolders((prev) => deriveFolders([...files, node], prev))
    openFile(node.id)
  }, [files, pathExists, openFile])

  const createFolder = useCallback((parentFolder: string, rawName: string) => {
    const name = rawName.trim().replace(/[\/\\]/g, "")
    if (!name) return
    const path = joinPath(parentFolder, name)
    if (pathExists(path)) { toast.error(`${name} already exists.`); return }
    setFolders((prev) => [...prev, { id: uid("folder"), name, path, parentPath: parentFolder }])
  }, [pathExists])

  const renameFile = useCallback((file: FileNode, rawName: string) => {
    const name = rawName.trim().replace(/^\/+/, "")
    if (!name || name === file.filename) return
    const path = joinPath(file.folderPath, name)
    if (pathExists(path)) { toast.error(`${name} already exists.`); return }
    setFiles((prev) => prev.map((f) => f.id === file.id
      ? { ...f, filename: name, path, language: detectLanguageFromFilename(name) } : f))
  }, [pathExists])

  const renameFolder = useCallback((folder: FolderNode, rawName: string) => {
    const name = rawName.trim().replace(/[\/\\]/g, "")
    if (!name || name === folder.name) return
    const newPath = joinPath(folder.parentPath, name)
    if (pathExists(newPath)) { toast.error(`${name} already exists.`); return }
    const oldP = folder.path
    setFiles((prev) => prev.map((f) => f.path.startsWith(oldP + "/") || f.folderPath === oldP
      ? { ...f, path: f.path.replace(oldP, newPath), folderPath: f.folderPath.replace(oldP, newPath) } : f))
    setFolders((prev) => prev.map((f) => f.path === oldP || f.path.startsWith(oldP + "/")
      ? { ...f, path: f.path.replace(oldP, newPath), name: f.path === oldP ? name : f.name, parentPath: f.parentPath.replace(oldP, newPath) } : f))
  }, [pathExists])

  const deleteFile = useCallback((file: FileNode) => {
    if (!window.confirm(`Delete ${file.filename}?`)) return
    setFiles((prev) => prev.filter((f) => f.id !== file.id))
    closeTab(file.id)
  }, [closeTab])

  const deleteFolder = useCallback((folder: FolderNode) => {
    if (!window.confirm(`Delete folder ${folder.name} and everything inside?`)) return
    const p = folder.path
    const removedIds = files.filter((f) => f.folderPath === p || f.path.startsWith(p + "/")).map((f) => f.id)
    setFiles((prev) => prev.filter((f) => !(f.folderPath === p || f.path.startsWith(p + "/"))))
    setFolders((prev) => prev.filter((f) => !(f.path === p || f.path.startsWith(p + "/"))))
    setOpenTabs((prev) => prev.filter((id) => !removedIds.includes(id)))
    setActiveFileId((cur) => (cur && removedIds.includes(cur) ? null : cur))
  }, [files])

  const moveItem = useCallback((item: DragItem, targetFolder: string) => {
    if (item.kind === "file") {
      setFiles((prev) => prev.map((f) => {
        if (f.path !== item.path) return f
        const np = joinPath(targetFolder, f.filename)
        if (prev.some((o) => o.path === np && o.id !== f.id)) { toast.error("A file with that name already exists there."); return f }
        return { ...f, path: np, folderPath: targetFolder }
      }))
    } else {
      const oldP = normPath(item.path)
      const name = basename(oldP)
      const newP = joinPath(targetFolder, name)
      if (newP === oldP) return
      if (pathExists(newP)) { toast.error("A folder with that name already exists there."); return }
      setFiles((prev) => prev.map((f) => f.path.startsWith(oldP + "/") || f.folderPath === oldP
        ? { ...f, path: f.path.replace(oldP, newP), folderPath: f.folderPath.replace(oldP, newP) } : f))
      setFolders((prev) => prev.map((f) => f.path === oldP || f.path.startsWith(oldP + "/")
        ? { ...f, path: f.path.replace(oldP, newP), parentPath: f.path === oldP ? targetFolder : f.parentPath.replace(oldP, newP) } : f))
    }
  }, [pathExists])

  const onEditorChange = useCallback((id: string, value: string) => {
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, content: value, lastModified: new Date() } : f)))
    // Any keystroke on the current question marks it as attempted for
    // the Finish-modal split. `id` isn't tied to a question index, but
    // the editor is always scoped to the currently-selected question, so
    // recording `currentQuestionIndex` is accurate.
    if (value && value.trim().length > 0) {
      setAttemptedQuestions((prev) => prev.has(currentQuestionIndex) ? prev : new Set(prev).add(currentQuestionIndex))
    }
  }, [currentQuestionIndex])

  // The live terminal is one flowing console: program output and the answers
  // typed at its prompts are inline pieces (a prompt and its answer share a
  // line); consecutive pieces of the same kind join into one.
  const liveOut = useCallback((kind: "stdout" | "stderr" | "stdin", text: string) => {
    if (!text) return
    setTermLines((prev) => {
      const last = prev[prev.length - 1]
      if (last && last.inline && last.kind === kind) return [...prev.slice(0, -1), { ...last, text: last.text + text }]
      return [...prev, { id: uid("live"), kind, text, inline: true }]
    })
  }, [])

  // Before a line of its own (exit message, error), drop the program's last
  // newline so it doesn't show as a blank line.
  const trimLiveTail = useCallback(() => {
    setTermLines((prev) => {
      const last = prev[prev.length - 1]
      return last && last.inline && last.text.endsWith("\n")
        ? [...prev.slice(0, -1), { ...last, text: last.text.replace(/\n$/, "") }]
        : prev
    })
  }, [])

  // ─── Output files: load / save ──────────────────────────────────────────────
  // One folder per exercise + question on the server (ids are ObjectIds, so
  // the key stays within the server's [A-Za-z0-9_-] rule).
  const outputKey = exercise?._id && currentQuestion?._id ? `${exercise._id}_${currentQuestion._id}` : null

  // Today's saved files and the day they belong to, or null when they could
  // not be loaded (a slow server must not hold up Run for long).
  const fetchOutputFiles = useCallback(async (key: string): Promise<{ date: string; files: OutputFile[] } | null> => {
    if (preview) return { date: 'preview', files: previewOutputFiles.current.get(key) || [] }
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 5000)
    try {
      const r = await fetch(`${API}/api/code-files?questionId=${encodeURIComponent(key)}`, {
        headers: authHeaders(), cache: "no-store", signal: ctrl.signal,
      })
      if (!r.ok) return null
      const data = await r.json()
      return Array.isArray(data?.files) ? { date: String(data.date || ""), files: data.files } : null
    } catch { return null } finally { clearTimeout(timer) }
  }, [preview])

  // Only Run creates these, so only a question with the live compiler loads them.
  useEffect(() => {
    setOutputFiles([])
    if (!outputKey || !liveInteraction) return
    let cancelled = false
    void fetchOutputFiles(outputKey).then((loaded) => { if (!cancelled && loaded) setOutputFiles(loaded.files) })
    return () => { cancelled = true }
  }, [outputKey, liveInteraction, fetchOutputFiles])

  // After a Run: store the program's files on the server and report what
  // changed in the terminal. `before` is the set the run was loaded with, for
  // `date`. The save always goes to the question the run started on; the
  // terminal and Explorer only update if that is still the question on
  // screen (`gen`).
  const saveOutputFiles = useCallback((
    key: string, date: string, before: OutputFile[], after: OutputFile[], skipped: SkippedOutputFile[],
    projectFiles: PyFile[], gen: number,
  ) => {
    const current = () => runGenRef.current === gen
    const prev = new Map(before.map((f) => [f.path, f]))
    const next = new Map(after.map((f) => [f.path, f]))
    const skippedPaths = new Set(skipped.map((s) => s.path))
    // A saved file the project now overrides (same path, or a file/folder
    // clash) was not loaded into the run: drop it without a "Deleted" line.
    const shadowed = new Set(before.filter((f) => withoutClashes([f], projectFiles).length === 0).map((f) => f.path))
    // One the program could not hand over (too big, over a limit) keeps its
    // earlier saved copy instead of counting as deleted.
    const kept = before.filter((f) => skippedPaths.has(f.path) && !shadowed.has(f.path) && !next.has(f.path))
    const finalSet = [...after, ...kept]
    const written = after.filter((f) => {
      const old = prev.get(f.path)
      return !old || old.content !== f.content || old.encoding !== f.encoding
    })
    const removed = before.filter((f) => !next.has(f.path) && !skippedPaths.has(f.path) && !shadowed.has(f.path))
    if (current()) {
      setOutputFiles(finalSet)
      if (skipped.length) {
        trimLiveTail()
        skipped.slice(0, 20).forEach((s) => log("error",
          `Not saved: ${s.path} (${s.reason}${prev.has(s.path) && !shadowed.has(s.path) ? "; the earlier saved copy is kept" : ""})`))
        if (skipped.length > 20) log("error", `…and ${skipped.length - 20} more files not saved.`)
      }
    }
    if (preview) {
      previewOutputFiles.current.set(key, finalSet)
      return
    }
    if (!written.length && !removed.length && !shadowed.size) return

    const save = (async () => {
      // The next Run waits for this save, so it must not hang forever.
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 20000)
      try {
        const r = await fetch(`${API}/api/code-files`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ questionId: key, date, files: finalSet.map(({ path, content, encoding }) => ({ path, content, encoding })) }),
          signal: ctrl.signal,
        })
        const data = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`)
        if (!current()) return
        const refused: SkippedOutputFile[] = Array.isArray(data?.skipped) ? data.skipped : []
        const refusedPaths = new Set(refused.map((s) => s.path))
        trimLiveTail()
        written.filter((f) => !refusedPaths.has(f.path)).forEach((f) => log("info", `Saved: ${f.path}`))
        removed.forEach((f) => log("info", `Deleted: ${f.path}`))
        refused.forEach((s) => log("error", `Not saved: ${s.path} (${s.reason})`))
        if (refused.length) setOutputFiles(finalSet.filter((f) => !refusedPaths.has(f.path)))
      } catch (e: any) {
        if (!current()) return
        // Nothing changed on the server: show what is really saved.
        setOutputFiles(before)
        trimLiveTail()
        const why = e?.name === "AbortError" ? "the server did not answer" : (e?.message || e)
        log("error", `Could not save the program's files on the server: ${why}`)
      } finally { clearTimeout(timer) }
    })()
    const pending = outputSaveRef.current
    outputSaveRef.current = Promise.all([pending, save]).then(() => {})
  }, [log, trimLiveTail, preview])

  // ─── Interactive Python run (Pyodide, live input) ───────────────────────────
  const pickPythonEntry = useCallback((): FileNode | null => {
    if (activeFile && activeFile.language === "python") return activeFile
    return files.find((f) => f.isEntryPoint && detectLanguageFromFilename(f.filename) === "python")
      || files.find((f) => detectLanguageFromFilename(f.filename) === "python")
      || null
  }, [activeFile, files])

  const runInteractive = useCallback(async () => {
    if (interactiveActive) return
    const entry = pickPythonEntry()
    if (!entry || !entry.content.trim()) { toast("Write some Python first.", { icon: "ℹ️" }); return }

    setShowTerminal(true)
    setInteractiveActive(true)
    setAwaitingInput(false)
    setInputPrompt("")
    inputPromptRef.current = ""
    const myRun = ++runSeqRef.current
    const stopRequested = () => stoppedRunRef.current >= myRun
    const terminalMode = isInteractiveTerminalSupported()
    markRunStart()
    log("system", `$ Run ${basename(entry.path)} (Python · ${terminalMode ? "live console" : "input via popup"})`)

    // Capture the generation. Cold-load Pyodide can take several seconds
    // (getMainPyodide downloads ~10MB of wasm on first use), so a student
    // clicking Next during that await would return here with a handle
    // whose onStdout/onStderr closures still target Q1. Every callback
    // below checks the generation; if superseded, the write is dropped
    // and — for the handle-return branch — the handle is stopped without
    // being published to the shared ref.
    const myGen = runGenRef.current
    // This run's terminal updates: not after a question switch, and not once
    // a newer run has started (a run stopped while starting ends later).
    const live = () => runGenRef.current === myGen && runSeqRef.current === myRun
    try {
      // Include EVERY file in the project so cross-file imports
      // (`from utils.helper import foo`) resolve against the real folder layout.
      const projectFiles = files.map((f) => ({ path: f.path, content: f.content }))
      // Files earlier runs created today, fresh from the server — after the
      // previous run has ended and its save has landed — so the run sees the
      // latest set and a file deleted overnight stays deleted. If they cannot
      // be loaded, the run neither sees nor saves them: saving would replace
      // the saved set with one built without it.
      let preload: OutputFile[] = []
      let save: { key: string; date: string } | null = null
      if (outputKey) {
        const previous = (async () => { await runSettledRef.current; await outputSaveRef.current })()
        await Promise.race([previous, new Promise((resolve) => setTimeout(resolve, 25000))])
        const loaded = await fetchOutputFiles(outputKey)
        if (runGenRef.current !== myGen) return
        if (stopRequested()) { if (live()) log("system", "Execution stopped."); return }
        if (loaded) {
          preload = loaded.files
          save = { key: outputKey, date: loaded.date }
          setOutputFiles(loaded.files)
        } else {
          log("error", "Could not load your saved files from the server — this run starts without them, and files it creates will not be saved.")
        }
      }
      const handle = await runInteractivePython(entry.content, {
        onReady: () => {},
        // Pyodide hands over each printed line without its newline.
        onStdout: (t) => { if (live()) liveOut("stdout", `${t}\n`) },
        onStderr: (t) => { if (live()) liveOut("stderr", `${t}\n`) },
        // input("prompt") pauses the program: print the prompt and let the
        // student type the answer right after it.
        onInputRequest: (prompt) => {
          if (!live()) return
          inputPromptRef.current = prompt
          if (prompt) liveOut("stdout", prompt)
          setInputPrompt(prompt)
          setAwaitingInput(true)
        },
        onDone: (err) => {
          if (!live()) return
          setAwaitingInput(false)
          setInteractiveActive(false)
          interactiveHandleRef.current = null
          trimLiveTail()
          if (err) log(err === "Execution stopped." ? "system" : "error", err)
          else log("success", "Process finished.")
        },
        onFiles: (created, skipped) => {
          if (save) saveOutputFiles(save.key, save.date, preload, created, skipped, projectFiles, myGen)
        },
        onFilesLost: () => {
          if (runGenRef.current !== myGen) return
          trimLiveTail()
          log("error", "Files the program wrote before Stop could not be saved — it did not stop in time.")
        },
      }, {
        files: projectFiles,
        preloadFiles: preload,
        collectOutputs: !!save,
        // Reading a file that does not exist creates it (empty) instead of
        // failing — it then shows up with the other output files.
        autoCreateOnRead: true,
      })
      // The next Run waits until this one has ended and reported its files.
      runSettledRef.current = handle.settled
      if (runGenRef.current !== myGen) {
        // Question switched while we were awaiting the runner. The reset
        // effect's stop() was a no-op because the handle didn't exist
        // yet — stop it now, and DON'T publish it to the shared ref
        // (that ref may already point at Q2's fresh run).
        try { handle.stop() } catch { /* noop */ }
        return
      }
      // Stop was pressed while Pyodide was loading: stop the run now.
      if (stopRequested()) { try { handle.stop() } catch { /* noop */ } return }
      interactiveHandleRef.current = handle
    } catch (e: any) {
      if (!live()) return
      setInteractiveActive(false)
      log("error", `Interactive run failed: ${e?.message || e}`)
    }
  }, [interactiveActive, pickPythonEntry, files, log, liveOut, trimLiveTail, outputKey, fetchOutputFiles, saveOutputFiles])

  // ─── Live runs on the compiler service (all languages but Python) ─────────
  // The file that runs: the explicit entry point when it is in the selected
  // language, else that language's conventional main file, else the first
  // file of the language — the same choice the Piston run makes.
  const pickEntryFor = useCallback((lang: SupportedLanguage): FileNode | null => {
    const ofLang = (f: FileNode) => detectLanguageFromFilename(f.filename) === lang
    const conventional = LANGUAGE_CONFIG[lang].filename.toLowerCase()
    return files.find((f) => f.isEntryPoint && ofLang(f))
      || files.find((f) => f.filename.toLowerCase() === conventional)
      || files.find(ofLang)
      || null
  }, [files])

  // The whole project as the compiler service takes it. `entryContent`
  // replaces the entry file's code (the visualizer's instrumented version).
  const projectFor = useCallback((entry: FileNode, entryContent?: string) => {
    const rel = (p: string) => p.replace(/^\/+/, "")
    const source = entryContent ?? entry.content
    return {
      source,
      entry: rel(entry.path),
      files: files.map((f) => ({ path: rel(f.path), content: f.id === entry.id ? source : f.content })),
    }
  }, [files])

  const submitInteractiveInput = useCallback((text: string) => {
    // The answer stays on screen right after the prompt, as in a console.
    const live = liveSessionRef.current
    if (live) {
      liveOut("stdin", `${text}\n`)
      live.send(`${text}\n`)
      return
    }
    const handle = interactiveHandleRef.current
    if (!handle) return
    liveOut("stdin", `${text}\n`)
    setAwaitingInput(false)
    setInputPrompt("")
    handle.provideInput(text)
  }, [liveOut])

  const stopInteractive = useCallback(() => {
    // A live run reports "Stopped." itself once the server has ended it.
    if (liveSessionRef.current) { liveSessionRef.current.stop(); return }
    fnRunAbortRef.current?.abort()
    stoppedRunRef.current = runSeqRef.current
    interactiveHandleRef.current?.stop()
    interactiveHandleRef.current = null
    setAwaitingInput(false)
    setInteractiveActive(false)
  }, [])

  // Function-based Java question (Execution Setup → Function): the student
  // writes only class Solution, so there is no main for a console run. Run
  // calls the method on the server judge instead — once per visible test
  // case; nothing is stored — and prints each call's input, prints and
  // returned value.
  const runFunctionCases = useCallback(async () => {
    const q: any = currentQuestion
    const entry = pickEntryFor("java")
    if (!entry || !entry.content.trim()) { toast("Write some Java first.", { icon: "ℹ️" }); return }
    const plan = functionRunPlan(q, "")
    if (!plan.cases.length) { log("system", `This question has no visible test case to call ${plan.fnName}(…) with — use Run Tests.`); return }

    setInteractiveActive(true)
    markRunStart()
    log("system", `$ Run ${basename(entry.path)} (Java · calls ${plan.fnName}(…) once per case)`)
    const myGen = runGenRef.current
    const current = () => runGenRef.current === myGen
    const ctrl = new AbortController()
    fnRunAbortRef.current = ctrl
    try {
      const lines = await runFunctionPlan(plan, {
        question: q,
        language: "java",
        files: files.map((f) => ({ path: f.path, content: f.content && f.content.length ? f.content : "\n", isEntryPoint: !!f.isEntryPoint })),
        version: exerciseLanguageVersion(exData, "java"),
        signal: ctrl.signal,
      })
      if (!current()) return
      for (const l of lines) log(l.kind, l.text)
    } catch (e: any) {
      if (!current()) return
      if (ctrl.signal.aborted) log("system", "Stopped.")
      else log("error", `Run failed: ${e?.message || e}`)
    } finally {
      if (fnRunAbortRef.current === ctrl) fnRunAbortRef.current = null
      if (current()) setInteractiveActive(false)
    }
  }, [currentQuestion, pickEntryFor, files, exData, log])

  // Run with the live interactive compiler. Python keeps its in-browser
  // interactive run (Pyodide); every other language runs on the compiler
  // service, where the program waits for input and each line typed in the
  // Terminal reaches it while it runs.
  const runLive = useCallback(async () => {
    if (interactiveActive || vizRunning || !ready) return
    setShowTerminal(true)
    setBottomTab("terminal")
    if (isFunctionJava(currentQuestion, selectedLanguage)) { void runFunctionCases(); return }
    if (selectedLanguage === "python") { void runInteractive(); return }

    const label = LANGUAGE_CONFIG[selectedLanguage].label
    const entry = pickEntryFor(selectedLanguage)
    if (!entry || !entry.content.trim()) { toast(`Write some ${label} first.`, { icon: "ℹ️" }); return }

    setInteractiveActive(true)
    setAwaitingInput(false)
    setInputPrompt("")
    inputPromptRef.current = ""
    markRunStart()
    log("system", `$ Run ${basename(entry.path)} (${label} · live console)`)

    // Same generation guard as the other runs: a question switch mid-run
    // drops every late write.
    const myGen = runGenRef.current
    const current = () => runGenRef.current === myGen
    let over = false
    const end = (kind: TermLine["kind"], text: string) => {
      over = true
      if (!current()) return
      trimLiveTail()
      if (text) log(kind, text)
      setInteractiveActive(false)
      setAwaitingInput(false)
      setRunQueuePos(null)
      liveSessionRef.current = null
    }
    let announcedQueue = false
    try {
      const session = await startLiveSession(selectedLanguage as LiveLanguage, projectFor(entry), {
        onQueued: (position) => {
          if (!current()) return
          setRunQueuePos(position) // the Terminal's banner follows the position
          if (announcedQueue) return
          announcedQueue = true
          log("system", `All ${label} runners are busy — you are #${position} in the queue. It starts by itself.`)
        },
        onStarted: () => { if (current()) setRunQueuePos(null) },
        onStatus: (phase) => {
          if (!current()) return
          if (phase === "compiling") log("system", "Compiling…")
          else setAwaitingInput(true) // running: type input any time
        },
        onStdout: (d) => { if (current()) liveOut("stdout", d) },
        // Compiler warnings are informational; the program's own stderr is red.
        onStderr: (d, source) => { if (current()) { if (source === "compiler") log("system", d.trimEnd()); else liveOut("stderr", d) } },
        onCompileError: (output) => { if (current()) log("stderr", output); end("error", "Compilation failed.") },
        onCompleted: ({ exitCode, signal }) => {
          end(exitCode === 0 ? "success" : "error", `Process exited with code ${exitCode ?? "?"}${signal ? ` (${signal})` : ""}.`)
        },
        onTimeout: ({ message }) => end("error", message),
        onStopped: () => end("system", "Stopped."),
        onError: ({ message }) => end("error", message),
      })
      if (!current() || over) { if (!current()) session.stop(); session.dispose(); return }
      liveSessionRef.current = session
    } catch (e) {
      end("error", liveStartErrorText(e))
    }
  }, [interactiveActive, vizRunning, ready, selectedLanguage, runInteractive, pickEntryFor, projectFor, log, liveOut, trimLiveTail, currentQuestion, runFunctionCases])

  // ═════════════════════════════════════════════════════════════════════════════
  // Visualize (Python only) — PythonTutor-style.
  //
  // The instrumented (sys.settrace) program is run on the Pyodide interactive
  // engine, NOT Piston. That means when the program reaches input() the trace
  // build PAUSES and asks the student for the value (in the terminal, or a popup
  // when not cross-origin isolated) — exactly like pythontutor.com. Once every
  // input is supplied the full trace is produced and the stepper appears.
  // ═════════════════════════════════════════════════════════════════════════════
  // Parse streamed trace lines out of the worker's stdout as they arrive, and
  // grow the step array live so the student can step while it is still running.
  const ingestTraceChunk = useCallback((t: string) => {
    let buf = vizBufRef.current + t
    const newSteps: TraceStep[] = []
    const consume = (line: string): boolean => {
      const r = parseStreamLine(line)
      if (r?.kind === "step") newSteps.push(r.step)
      else if (r?.kind === "end") setVizTruncated(r.truncated)
      return !!r
    }
    let nl: number
    while ((nl = buf.indexOf("\n")) !== -1) { consume(buf.slice(0, nl)); buf = buf.slice(nl + 1) }
    // Pyodide's batched stdout may drop the trailing newline — try the remainder.
    if (buf && consume(buf)) buf = ""
    vizBufRef.current = buf
    if (newSteps.length) { setVizLoading(false); setVizSteps((prev) => [...prev, ...newSteps]) }
  }, [])

  const visualize = useCallback(async () => {
    if (selectedLanguage !== "python") {
      toast(`The step-through visualizer currently supports Python only.`, { icon: "ℹ️" })
      return
    }
    if (interactiveActive || vizRunning) { toast("Stop the current run first.", { icon: "ℹ️" }); return }
    const entry = pickPythonEntry()
    if (!entry || !entry.content.trim()) {
      toast("Write some Python first, then click Visualize.", { icon: "ℹ️" })
      return
    }

    vizBufRef.current = ""
    setVizEngine("browser"); setVizLabel("Python")
    setVizSteps([]); setVizInputs([]); setVizComplete(false); setVizTruncated(false)
    setVizAwait(false); setVizPrompt(""); setVizSource(entry.content)
    setVizRunning(true); setVizLoading(true); setShowVisualizer(true)
    openFile(entry.id)

    // Same generation-guard pattern as runInteractive/runLive — the trace
    // build runs on the Pyodide engine too, so a mid-trace question switch
    // could otherwise pump trace chunks into Q2's visualizer state.
    const myGen = runGenRef.current
    try {
      // The entry file's source is replaced by the instrumented harness, but
      // every OTHER file ships unmodified so imports work during the trace.
      const projectFiles = files.map((f) => ({
        path: f.path,
        content: f.id === entry.id ? buildTracedPython(entry.content) : f.content,
      }))
      // Same files as Run sees (today's saved output files, fresh from the
      // server; missing files created on read), but only Run saves what the
      // program writes.
      const saved = outputKey && liveInteraction ? await fetchOutputFiles(outputKey) : null
      if (runGenRef.current !== myGen) return
      const handle = await runInteractivePython(buildTracedPython(entry.content), {
        onReady: () => {},
        onStdout: (t) => { if (runGenRef.current === myGen) ingestTraceChunk(t) },
        onStderr: (t) => { if (runGenRef.current === myGen) log("stderr", t) },
        onInputRequest: (prompt) => {
          if (runGenRef.current !== myGen) return
          setVizPrompt(prompt); setVizAwait(true)
        },
        onDone: (err) => {
          if (runGenRef.current !== myGen) return
          setVizRunning(false); setVizLoading(false); setVizComplete(true); setVizAwait(false)
          interactiveHandleRef.current = null
          if (err && err !== "Execution stopped." && vizSteps.length === 0 && vizBufRef.current.indexOf("@@PTSTEP@@") === -1) {
            setShowVisualizer(false)
            toast.error(`Could not build the visualization. ${err.slice(0, 160)}`)
          }
        },
      }, { files: projectFiles, preloadFiles: saved?.files || [], autoCreateOnRead: true })
      if (runGenRef.current !== myGen) {
        try { handle.stop() } catch { /* noop */ }
        return
      }
      interactiveHandleRef.current = handle
    } catch (e: any) {
      if (runGenRef.current !== myGen) return
      setVizRunning(false); setVizLoading(false); setShowVisualizer(false)
      toast.error(`Visualizer error: ${e?.message || e}`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLanguage, interactiveActive, vizRunning, pickPythonEntry, files, openFile, log, ingestTraceChunk, outputKey, liveInteraction, fetchOutputFiles])

  // ─── Visualize: Java, C, C++, JavaScript, TypeScript, Go ──────────────────
  // The entry file is instrumented (a trace call before each statement, same
  // line, so line numbers and compiler errors stay true — see
  // live-intract-compailer/visualizer) and the project runs on the compiler
  // service exactly like Run. A program that reads input therefore pauses
  // for real: when its output goes quiet on a line that reads input (scanf,
  // nextLine, cin >>, readline…), the visualizer asks for the value.
  const visualizeOnServer = useCallback(async () => {
    const traceLang = SERVER_TRACE_LANG[selectedLanguage]
    if (!traceLang) return
    if (interactiveActive || vizRunning) { toast("Stop the current run first.", { icon: "ℹ️" }); return }
    const label = LANGUAGE_CONFIG[selectedLanguage].label
    const entry = pickEntryFor(selectedLanguage)
    if (!entry || !entry.content.trim()) { toast(`Write some ${label} first, then click Visualize.`, { icon: "ℹ️" }); return }
    const traced = buildTracedProgram(traceLang, entry.content)
    if (!traced.ok) { toast.error(`Could not visualize: ${traced.error}`); return }

    const stream = new TraceStream()
    const srcLines = entry.content.split("\n")
    const inputLine = INPUT_LINE[traceLang]
    setVizEngine("server"); setVizLabel(label)
    setVizSteps([]); setVizInputs([]); setVizComplete(false); setVizTruncated(false)
    setVizAwait(false); setVizPrompt(""); setVizSource(entry.content); setVizQueuePos(null)
    setVizRunning(true); setVizLoading(true); setShowVisualizer(true)
    openFile(entry.id)

    const myGen = runGenRef.current
    const myViz = ++vizGenRef.current
    const current = () => runGenRef.current === myGen && vizGenRef.current === myViz
    let ended = false
    let lastActivity = Date.now()

    // The program doesn't announce that it waits for input: when output goes
    // quiet and the last step is on a line that reads input, that is it.
    const checkAwait = (delay: number) => {
      clearTimeout(vizAwaitTimer.current)
      vizAwaitTimer.current = setTimeout(() => {
        if (!current() || ended || Date.now() - lastActivity < delay - 20) return
        const last = stream.steps[stream.steps.length - 1]
        if (!last || !inputLine || !inputLine.test(srcLines[last.line - 1] || "")) return
        setVizPrompt(stream.stdout.slice(stream.stdout.lastIndexOf("\n") + 1).slice(-80))
        setVizAwait(true)
      }, delay)
    }
    const publish = () => { setVizSteps([...stream.steps]); setVizTruncated(stream.truncated) }
    // `problem`: why the run ended early, if it did. With steps recorded the
    // visualizer stays open on them; the reason goes to the terminal.
    const finish = (problem?: string, compilerOutput?: string) => {
      if (ended || !current()) return
      ended = true
      clearTimeout(vizAwaitTimer.current)
      stream.finish()
      vizSessionRef.current = null
      vizInputRef.current = null
      setVizRunning(false); setVizLoading(false); setVizAwait(false); setVizComplete(true); setVizQueuePos(null)
      if (problem) log("error", problem)
      if (stream.steps.length === 0) {
        // Nothing to step through: usually a compile error.
        setShowVisualizer(false)
        const out = (compilerOutput ?? stream.stdout).trim()
        const ours = /__PT|__pt/.test(out)
        if (out) log("stderr", ours ? out.replace(/__PT\.\w+\([^)]*\);\s*|__pt\w*\([^;]*\);\s*/g, "") : out)
        toast.error(ours
          ? "The visualizer could not follow part of this program. Run still works as normal."
          : problem || "Could not visualize: the program did not start.")
        return
      }
      publish()
    }
    const feed = (text: string) => {
      if (!current() || ended) return
      lastActivity = Date.now()
      if (stream.feed(text)) { setVizLoading(false); publish() }
      checkAwait(450)
    }

    try {
      const session = await startLiveSession(selectedLanguage as LiveLanguage, projectFor(entry, traced.script), {
        onQueued: (position) => { if (current()) setVizQueuePos(position) },
        onStarted: () => { if (current()) setVizQueuePos(null) },
        onStdout: feed,
        onStderr: (d, source) => { if (source !== "compiler") feed(d) },
        onCompileError: (output) => finish("Could not visualize: the program does not compile.", output),
        onCompleted: () => finish(),
        onTimeout: ({ message }) => finish(message),
        onStopped: () => finish(),
        onError: ({ message }) => finish(message),
      })
      if (!current() || ended) { if (!current()) session.stop(); session.dispose(); return }
      vizSessionRef.current = session
      // Called by the visualizer's input box.
      vizInputRef.current = (text: string) => {
        if (ended) return
        lastActivity = Date.now()
        stream.addInput(text)
        session.send(`${text}\n`)
        // A line can read more than one value (scanf("%d %d")): if the
        // program still waits a moment later, ask again.
        checkAwait(1200)
      }
    } catch (e) {
      finish(`Could not visualize: ${liveStartErrorText(e)}`)
    }
  }, [selectedLanguage, interactiveActive, vizRunning, pickEntryFor, projectFor, openFile, log])

  const onVisualize = useCallback(() => {
    if (selectedLanguage === "python") void visualize()
    else void visualizeOnServer()
  }, [selectedLanguage, visualize, visualizeOnServer])

  const submitVizInput = useCallback((text: string) => {
    setVizInputs((prev) => [...prev, text])
    setVizAwait(false); setVizPrompt("")
    if (vizEngine === "server") vizInputRef.current?.(text)
    else interactiveHandleRef.current?.provideInput(text)
  }, [vizEngine])

  const closeVisualizer = useCallback(() => {
    if (vizEngine === "server") {
      vizGenRef.current += 1
      clearTimeout(vizAwaitTimer.current)
      vizSessionRef.current?.stop(); vizSessionRef.current?.dispose(); vizSessionRef.current = null
      vizInputRef.current = null
      setVizQueuePos(null)
    } else if (vizRunning) { interactiveHandleRef.current?.stop(); interactiveHandleRef.current = null }
    setShowVisualizer(false); setVizRunning(false); setVizAwait(false); setVizLoading(false)
  }, [vizRunning, vizEngine])

  // ═════════════════════════════════════════════════════════════════════════════
  // Submit
  // ═════════════════════════════════════════════════════════════════════════════
  // `dryRun` (Run tests) evaluates and paints the Test Result panel without
  // storing anything. It can only skip the POST when the grading happened
  // client-side — i.e. AI. Under Test Case the submit endpoint is ALSO the
  // judge (it re-runs the trainer's hidden cases server-side), so a dry run
  // there still has to call it; there is no evaluate-only endpoint.
  const postSubmission = async (
    isTestSubmission: boolean,
    // `meta` (exam mode only): how the attempt ended — a manual Finish, or an
    // auto-submit on time-up / a proctoring limit, with its reason.
    opts?: { dryRun?: boolean; meta?: { submitType: "USER" | "AUTO"; autoSubmitReason?: string } },
  ): Promise<{ ok: boolean; message?: string; result?: TestResultState; status?: number; network?: boolean }> => {
    const dryRun = !!opts?.dryRun
    lastEvaluationWasPreview.current = dryRun
    const exerciseId = exercise?._id
    const questionId = currentQuestion?._id
    if (!exerciseId || !questionId || !courseId) return { ok: false, message: "Missing exercise context." }
    // Saved under its question; painted only while that question is still on
    // screen (the student may have moved on while it was evaluating).
    const showResult = (result: TestResultState) => {
      resultsByQuestion.current.set(String(questionId), result)
      if (shownQuestionId.current === String(questionId)) setTestResult(result)
    }

    // Route the bottom panel to Test Result the moment Submit answer fires,
    // and paint an "Evaluating…" loading state. The Terminal tab keeps its
    // Run output — only the tab activation swaps. The previous test result
    // stays visible until the new one lands (marked evaluating so students
    // know it's outdated).
    if (!isManualEval) setResultsOpen(true)
    setSelectedCaseIndex(0)
    setTestResult((prev) => ({
      ...(prev || { cases: [] }),
      status: 'evaluating',
      message: 'Evaluating your answer…',
    }))

    // Link questions: solved on the external site — no project files exist.
    // Submit a single marker file naming the link and skip auto-evaluation.
    const _lq: any = currentQuestion as any
    const isLinkQ = !!(_lq?.isLinkQuestion && _lq?.questionLink)

    // Backend (answer.js submitMultipleFiles) strictly validates extensions for
    // a fixed set of language labels: html/css/javascript/json/text/markdown/xml/sql.
    // A file with NO extension (e.g. "ds") or an unknown one tagged "text" would
    // 400 with "extension does not match language text". Anything else slips past
    // the check, so we coerce mismatches to a neutral label.
    const langForSubmit = (filename: string, lang: string): string => {
      const ext = (filename.includes(".") ? filename.split(".").pop()! : "").toLowerCase()
      const strict: Record<string, string[]> = {
        html: ["html", "htm"], css: ["css"], javascript: ["js"], json: ["json"],
        text: ["txt", "md"], markdown: ["md", "markdown"], xml: ["xml"], sql: ["sql"],
      }
      if (lang === "text") {
        if (ext === "html" || ext === "htm") return "html"
        if (ext === "css") return "css"
        if (ext === "js") return "javascript"
        if (ext === "json") return "json"
        if (ext === "xml") return "xml"
        if (ext === "sql") return "sql"
        if (ext === "md" || ext === "markdown") return "markdown"
        if (ext === "txt") return "text"
        return "plaintext" // not in the strict map → validation skipped
      }
      // Anything else (python/java/cpp/...) bypasses the map already.
      return strict[lang] && !strict[lang].includes(ext) ? "plaintext" : lang
    }

    // Backend requires non-empty content per file — coerce empties to a newline.
    const submitFiles = isLinkQ
      ? [{
          id: "external-link", filename: "external-link.txt",
          content: `[Link question] Solved on external site: ${_lq.questionLink}\n`,
          language: "text", path: "external-link.txt", folderPath: "", isEntryPoint: true,
          lastModified: new Date(),
        }]
      : files.map((f) => ({
      id: f.id, filename: f.filename, content: f.content && f.content.length ? f.content : "\n",
      language: langForSubmit(f.filename, f.language as string),
      path: f.path, folderPath: f.folderPath, isEntryPoint: !!f.isEntryPoint,
      lastModified: f.lastModified || new Date(),
    }))
    const submitFolders = folders.map((f) => ({ name: f.name, path: f.path, parentPath: f.parentPath }))

    // ─── Evaluation Method branch (multi-file) ────────────────────────────
    // Manual / Test Case (falls back to Manual with a log) / AI. AI passes the
    // student's ENTRY file contents to Gemini (multi-file source concatenated
    // with filename headers so Gemini sees the project layout). This mirrors
    // the single-file editors, so a trainer using AI gets a consistent
    // breakdown regardless of whether the exercise is single- or multi-file.
    const { method, aiCriteria } = resolveEvaluationMethod(exData, category)

    let submitScore = 0
    let submitStatus: "submitted" | "solved" = "submitted"
    let evaluationBreakdown: any = null
    // The AI evaluator's own result, kept so the Test Result panel can render
    // the full per-criterion breakdown. The server echo is sanitised and
    // equivalent, but reading the local object avoids depending on the round
    // trip to paint a panel we already have the data for.
    let aiEval: Awaited<ReturnType<typeof evaluateWithAi>> | null = null

    if (isLinkQ) {
      // No auto-evaluation possible — the work lives on the external site;
      // the trainer reviews/marks it manually. No terminal log needed —
      // the Test Result panel carries the message now.
    } else if (method === "testcase") {
      // Server-side judge (Phase 1 P0). The submit endpoint re-runs the
      // project against the trainer's authoritative testCases — including
      // hidden ones the browser never sees — and returns the breakdown in
      // its response. The per-case pass/fail info lands in the Test Result
      // panel, not the terminal.
    } else if (method === "ai") {
      // AI evaluation runs client-side against Gemini; the Test Result panel
      // shows "Evaluating…" throughout. No terminal log.
      // Concatenate every file with a header so Gemini sees the whole project
      // layout at once — the same shape it sees for single-file code.
      const bundled = submitFiles
        .map((f) => `// ── ${f.path || f.filename} ──\n${f.content}`)
        .join("\n\n")
      const maxMarks = Number(currentQuestion?.score ?? currentQuestion?.points ?? 10) || 10
      // Per-question mode: pass the current question so the resolver picks
      // its `aiTestCasesCount` (falling back to the exercise's count).
      const { getAiTestCasesCountFor } = resolveEvaluationMethod(exData, category)
      const aiTestCasesCount = getAiTestCasesCountFor(currentQuestion)
      // A cached set made under older generation rules is regenerated once.
      const cachedGen = cachedAiTestCasesFor(currentQuestion)
      const aiResult = await evaluateWithAi({
        code: bundled,
        language: selectedLanguage,
        question: {
          title: currentQuestion?.title || "",
          description:
            typeof currentQuestion?.description === "string"
              ? currentQuestion.description
              : (currentQuestion?.description as any)?.text || "",
          testCases: (currentQuestion as any)?.testCases || [],
          constraints: (currentQuestion as any)?.constraints || [],
        },
        criteria: aiCriteria,
        maxMarks,
        testCasesCount: aiTestCasesCount,
        cachedGeneratedTestCases: cachedGen,
      })
      submitScore = aiResult.totalScore
      evaluationBreakdown = aiResult.breakdown
      aiEval = aiResult
      if (!preview && aiResult.newlyGeneratedTestCases && aiResult.newlyGeneratedTestCases.length > 0 && (currentQuestion as any)?._id) {
        const authToken = (authHeaders() as any)?.Authorization?.toString().replace(/^Bearer\s+/i, '') || ''
        fetch(`${API}/courses/answers/persist-ai-test-cases`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify({
            exerciseId,
            questionId: (currentQuestion as any)._id,
            courseId,
            nodeId,
            nodeType,
            category: category || 'We_Do',
            subcategory,
            testCases: aiResult.newlyGeneratedTestCases,
            model: aiResult.cacheModel || aiResult.breakdown.ai.model,
            version: AI_TESTCASE_SET_VERSION,
          }),
        }).catch(() => { /* silent */ })
      }
      if (aiResult.failed) {
        toast.error(
          aiResult.errorMessage ||
            "AI grader unavailable. Retry the evaluation or submit your answer for trainer review.",
        )
      }
      // AI success/failure is surfaced in the Test Result panel via the
      // final setTestResult call below; no terminal log needed.
    }
    // method === "manual" → score stays 0, no breakdown.

    // The last Run's console output (from its "$ Run" line to its end), kept
    // with the answer so the trainer's review shows what the program printed.
    const runOutput = (() => {
      let start = -1
      for (let i = termLines.length - 1; i >= 0; i--) {
        if (termLines[i].kind === "system" && termLines[i].text.startsWith("$ Run ")) { start = i; break }
      }
      if (start < 0 || !lastRunSigRef.current) return null
      const rest = termLines.slice(start)
      const endAt = rest.findIndex((l) => /^(Process (finished|exited)|Execution stopped)/.test(l.text))
      const lines = (endAt >= 0 ? rest.slice(0, endAt + 1) : rest)
        .filter((l) => !/^(Question \d+ saved\.|Exercise submitted\.|Saved: |Deleted: )/.test(l.text))
        .slice(0, 500)
        .map((l) => ({ kind: l.kind, text: l.text, ...(l.inline ? { inline: true } : {}) }))
      return lines.length
        ? { lines, stale: lastRunSigRef.current !== currentCodeSig, ranAt: lastRunAtRef.current }
        : null
    })()

    const payload = {
      courseId, exerciseId, questionId,
      questionTitle: currentQuestion?.title || `Question ${currentQuestionIndex + 1}`,
      exerciseName: exercise?.exerciseInformation?.exerciseName,
      category, subcategory,
      selectedProgrammingLanguage: selectedLanguage,
      nodeId, nodeName, nodeType,
      files: submitFiles,
      folders: submitFolders,
      hasFolders: submitFolders.length > 0,
      folderCount: submitFolders.length,
      totalFiles: submitFiles.length,
      isMultiFile: true,
      status: submitStatus,
      // Non-graded exercise: no marks are stored (the server enforces it too).
      score: exData?.isGraded !== false ? submitScore : 0,
      isTestSubmission,
      questionStartedAt: questionOpenedAtRef.current[String(questionId)] || undefined,
      // Only send when the client actually produced a breakdown, so Manual
      // submissions don't stamp an empty object onto the answer.
      ...(evaluationBreakdown ? { evaluationBreakdown } : {}),
      ...(opts?.meta ? { submitType: opts.meta.submitType, autoSubmitReason: opts.meta.autoSubmitReason || "" } : {}),
      ...(runOutput ? { runOutput } : {}),
    }
    // AI dry run — the score already exists locally, so the POST would be a
    // pure write. Skip it: Run tests must leave no stored answer behind.
    const skipPost = (dryRun || preview) && method === "ai"

    let res: any
    try {
      if (skipPost) res = null
      else if (preview) {
        let previewData = { score: 0, status: 'submitted', evaluationBreakdown: undefined as ReturnType<typeof previewEvaluation> | undefined }
        if (method === 'testcase' && !isLinkQ) {
          // This click's id: while it waits for a free runner, the button
          // shows its place in the queue (GET /api/run/judge/position).
          const queueToken = typeof globalThis.crypto?.randomUUID === 'function'
            ? globalThis.crypto.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
          let waiting = true
          void (async () => {
            while (waiting) {
              await new Promise((r) => setTimeout(r, 1500))
              if (!waiting) break
              try {
                const q = await fetch(`${API}/api/run/judge/position?language=${encodeURIComponent(selectedLanguage)}&token=${queueToken}`, { headers: authHeaders() })
                  .then((r) => (r.ok ? r.json() : null))
                if (waiting) setTestsQueuePos(q && q.position > 0 ? q.position : null)
              } catch { /* the position is only a hint */ }
            }
          })()
          let response: Response
          try {
            response = practice
              ? await practice.judge({
                  questionId: String(questionId),
                  language: selectedLanguage,
                  files: submitFiles.map((file) => ({ path: file.path, content: file.content, isEntryPoint: file.isEntryPoint })),
                  version: exerciseLanguageVersion(exData, selectedLanguage),
                  queue_token: queueToken,
                  submit: !dryRun,
                })
              : await fetch(`${API}/api/run/judge`, {
              method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
              body: JSON.stringify({ language: selectedLanguage,
                files: submitFiles.map((file) => ({ path: file.path, content: file.content, isEntryPoint: file.isEntryPoint })),
                testCases: currentQuestion?.testCases || [],
                functionName: currentQuestion?.solutions?.functionName || null,
                // Execution Setup → Function: class Solution + the judge's hidden driver.
                executionType: (currentQuestion as any)?.executionType || null,
                functionContract: (currentQuestion as any)?.functionContract || null,
                maxMarks: Number(currentQuestion?.score ?? currentQuestion?.points ?? 10) || 10,
                version: exerciseLanguageVersion(exData, selectedLanguage),
                queue_token: queueToken,
              }),
            })
          } finally {
            waiting = false
            setTestsQueuePos(null)
          }
          const judged = await response.json()
          if (!response.ok) throw new Error(judged.error || 'Preview evaluation failed')
          previewData = { score: judged.score, status: judged.status, evaluationBreakdown: previewEvaluation(judged) }
          if (practice && !dryRun) practice.onSubmitted?.({
            questionId: String(questionId), passed: judged.passed || 0, total: judged.total || 0, attemptNo: judged.attempt?.attemptNo,
          })
        }
        res = { data: { success: true, data: previewData } }
      } else res = await axios.post(`${API}/courses/answers/submit-multiple-files`, payload, {
          headers: { "Content-Type": "application/json", ...authHeaders() },
        })
    } catch (netErr: any) {
      // Network / 5xx / auth failure. The answer was NOT evaluated — the
      // Test Result panel says so and offers Try again; no false "wrong".
      // The server's message is often [{ key, value }]: always hand the panel
      // text, or React throws and the whole test page goes blank.
      const rawMsg = netErr?.response?.data?.message
      const serverMsg = Array.isArray(rawMsg)
        ? rawMsg.map((m: any) => (m && typeof m === "object" ? m.value ?? m.message ?? "" : String(m ?? ""))).filter(Boolean).join(" ")
        : rawMsg && typeof rawMsg === "object" ? String(rawMsg.value ?? rawMsg.message ?? "")
        : rawMsg ? String(rawMsg) : ""
      showResult({
        status: 'submission-failed',
        cases: [],
        message: 'Submission failed',
        errorDetail: serverMsg || netErr?.message || 'Network error — your answer was not evaluated.',
      })
      return {
        ok: false, message: serverMsg || netErr?.message || "network error",
        status: typeof netErr?.response?.status === "number" ? netErr.response.status : undefined,
        network: !netErr?.response,
      }
    }

    // Build the TestResult state from the server-authored breakdown. The
    // client never invents cases — everything comes from the response,
    // including hidden flags. If the response has no breakdown (Manual eval),
    // the panel still shows the accepted/submitted summary.
    // All null on an AI dry run (nothing was posted) — every read below falls
    // back to the locally computed aiEval / submitScore.
    const serverBreakdown = res?.data?.data?.evaluationBreakdown
    const serverScore: number | null = typeof res?.data?.data?.score === 'number' ? res.data.data.score : null
    const serverStatus: string | null = res?.data?.data?.status || null
    const maxMarks = Number(currentQuestion?.score ?? currentQuestion?.points ?? 10) || 10

    let nextResult: TestResultState
    if (serverBreakdown?.method === "testcase" && serverBreakdown.testcase) {
      const tc = serverBreakdown.testcase
      const rawCases: any[] = Array.isArray(tc.cases) ? tc.cases : []
      const cases: TestResultCase[] = rawCases.map((c) => ({
        index: c.index ?? 0,
        hidden: !!c.hidden,
        passed: !!c.passed,
        // Server marks hidden cases progressively as they unlock; anything
        // without the flag from an older response falls back to !hidden
        // (visible cases are always effectively unlocked).
        unlocked: typeof c.unlocked === 'boolean' ? c.unlocked : !c.hidden,
        input: c.input ?? "",
        expectedOutput: c.expectedOutput ?? "",
        actualOutput: c.actualOutput ?? "",
        ...(typeof c.stdout === "string" && c.stdout ? { stdout: c.stdout } : {}),
        ...(c.notRun ? { notRun: true } : {}),
        runtimeMs: typeof c.runtimeMs === "number" ? c.runtimeMs : null,
        errorMessage: c.errorMessage,
      }))
      const passed = typeof tc.passed === 'number' ? tc.passed : cases.filter(c => c.passed).length
      const total = typeof tc.total === 'number' ? tc.total : cases.length
      const status: SubmitStatus =
        passed === total && total > 0 ? 'accepted'
        : passed === 0 ? 'wrong-answer'
        : 'partial'
      nextResult = {
        status,
        cases,
        passedCount: passed,
        totalCount: total,
        runtimeMs: typeof tc.runtimeMs === 'number' ? tc.runtimeMs : null,
        memoryKb: typeof tc.memoryKb === 'number' ? tc.memoryKb : null,
        score: serverScore,
        maxMarks,
      }
    } else if (!isLinkQ && (method === "ai" || (serverBreakdown?.method === "ai" && serverBreakdown.ai))) {
      // AI grading — render the SAME case list Test Case scoring renders,
      // plus the parameter breakdown and score allocation. Prefer the local
      // evaluator result (richest); fall back to the server's sanitised echo.
      nextResult = buildAiTestResultState({
        ai: aiEval?.breakdown?.ai ?? serverBreakdown?.ai,
        score: serverScore ?? submitScore,
        maxMarks,
        failed: aiEval?.failed,
        errorMessage: aiEval?.errorMessage,
      })
    } else {
      // Manual / Link / no breakdown — just a submission acknowledgement.
      nextResult = {
        status: serverStatus === 'solved' ? 'accepted' : 'accepted',
        cases: [],
        score: serverScore,
        maxMarks,
        message: isLinkQ
          ? 'Link submission recorded. The trainer will review the external solution.'
          : 'Submission recorded. The trainer will grade this answer manually.',
      }
    }
    // Course Setup › Student view: a course that hides marks shows the test
    // cases without marks, after Submit the same as after Run tests. What is
    // stored is the same either way. A trainer's preview keeps its full result.
    if (!preview) nextResult = resultForStudent(nextResult, { courseId, dryRun, keepCases: true })
    // Submit (not Run tests) that stored the answer: "Submitted successfully"
    // under the results. A plain "Your answer is submitted." already says so.
    if (!dryRun && (res == null || !!res?.data?.success) && nextResult.status !== "submitted" && nextResult.status !== "submission-failed") {
      nextResult = { ...nextResult, handedIn: true }
    }
    showResult(nextResult)
    setSelectedCaseIndex(0)

    if (skipPost) return { ok: true, result: nextResult }
    return res.data?.success ? { ok: true, result: nextResult } : { ok: false, message: res.data?.message || "unknown" }
  }

  // `force` (Retry after a failed evaluation) resubmits the same code.
  const submitQuestion = async (opts?: { force?: boolean }) => {
    if (isSubmitQuestionGuardRef.current) return
    const q: any = currentQuestion
    const isLink = !!(q?.isLinkQuestion && q?.questionLink)
    if (!opts?.force) {
      // Nothing new to submit: an empty answer never goes in, and the exact
      // code already submitted is not stored and graded a second time.
      if (isLink) {
        if (solvedQuestions.has(currentQuestionIndex)) return
      } else if (codeIsEmpty) {
        toast("Write your code before submitting.", { icon: "✍️" })
        return
      } else if (unchangedSinceSubmit) {
        toast("Already submitted — change your code to submit again.", { icon: "ℹ️" })
        return
      }
    }
    isSubmitQuestionGuardRef.current = true
    setIsSubmittingQuestion(true)
    const submittedIndex = currentQuestionIndex
    const submittedQuestionId = q?._id ? String(q._id) : ""
    // The code as it is now is what gets submitted — later typing during the
    // request must not count as submitted.
    const sigAtSubmit = currentCodeSig
    try {
      await saveDraft(false)
      const result = await postSubmission(false)
      if (result.ok) {
        log("success", `Question ${submittedIndex + 1} saved.`)
        setSolvedQuestions((prev) => new Set(prev).add(submittedIndex))
        if (submittedQuestionId) setSubmittedSigs((prev) => ({ ...prev, [submittedQuestionId]: sigAtSubmit }))
        const savedId = questions[submittedIndex]?._id
        if (savedId) exam?.onAnswerSaved?.(String(savedId))
        // The student stays on this question with its Test Result showing —
        // moving on is their choice (Next / the question list).
        const r = result.result
        // A non-graded exercise never shows marks — just "submitted".
        const graded = exData?.isGraded !== false && r && r.cases.length > 0 && typeof r.score === "number"
        // Click-through, so it never covers or blocks the header's Submit /
        // Finish buttons, and hovering it cannot pause its auto-dismiss.
        toast.success(
          `Question ${submittedIndex + 1} submitted${graded ? ` · Score ${r.score} / ${r.maxMarks}` : ""}`,
          { duration: 3000, style: { pointerEvents: "none" } },
        )
      } else log("error", `Save failed: ${result.message}`)
    } catch (e: any) {
      log("error", `Save error: ${e?.message || e}`)
    } finally {
      setIsSubmittingQuestion(false)
      isSubmitQuestionGuardRef.current = false
    }
  }

  // Submit asks whether to add an AI review only when the exercise turned
  // that on (Exercise Settings › AI code review). Nothing to submit (empty or
  // unchanged code) goes straight to submitQuestion, which says why.
  const askThenSubmit = () => {
    if (isSubmitQuestionGuardRef.current) return
    if (aiReviewOn && !codeIsEmpty && !unchangedSinceSubmit) { setAiPromptOpen(true); return }
    void submitQuestion()
  }
  const startAiReview = async () => {
    const q: any = currentQuestion
    const questionId = q?._id ? String(q._id) : "q"
    // Saved under its question; painted only while that question is on screen.
    const showReview = (review: AiReviewState) => {
      aiReviewsByQuestion.current.set(questionId, review)
      if (shownQuestionId.current === questionId) setAiReview(review)
    }
    showReview({ status: "loading" })
    setResultsView("ai")
    setResultsOpen(true)
    // The whole project, each file under its path — the shape the AI grader sees.
    const code = files.map((f) => `// ── ${f.path || f.filename} ──\n${f.content || ""}`).join("\n\n")
    try {
      const data = await requestAiCodeReview({
        code,
        language: selectedLanguage,
        question: {
          title: q?.title || "",
          description: typeof q?.description === "string" ? q.description : q?.description?.text || "",
          constraints: q?.constraints || [],
        },
      })
      showReview({ status: "done", data })
    } catch (e: any) {
      showReview({ status: "error", error: e?.message || "AI review failed." })
    }
  }

  // Evaluation preview only: never available for manual grading.
  const runTestCases = async () => {
    if (isManualEval || isRunTestCasesGuardRef.current) return
    isRunTestCasesGuardRef.current = true
    setIsRunningTestCases(true)
    try {
      await saveDraft(false)
      const result = await postSubmission(false, { dryRun: true })
      if (!result.ok) log("error", `Run tests failed: ${result.message}`)
    } catch (e: any) {
      log("error", `Run tests error: ${e?.message || e}`)
    } finally {
      setIsRunningTestCases(false)
      isRunTestCasesGuardRef.current = false
    }
  }

  // Why the last submit did not store the answer (exam final submit).
  const lastSubmitFailRef = useRef<Exclude<FinalSubmitOutcome, "stored" | "busy">>("retry")
  // `reason` (exam mode): why an auto-submit fired. Resolves true once the
  // submission is stored.
  const submitExercise = async (opts?: { auto?: boolean; reason?: string }): Promise<boolean> => {
    if (isSubmitGuardRef.current) return false
    isSubmitGuardRef.current = true
    setIsSubmitting(true)
    try {
      // Fire the draft save in PARALLEL — it's a best-effort backup; the submit
      // payload itself carries the latest files, so we don't need its response
      // before submitting. Sequential awaiting was adding ~300–800 ms of dead time.
      void saveDraft(false)
      const result = await postSubmission(true, examMode
        ? { meta: { submitType: opts?.auto ? "AUTO" : "USER", autoSubmitReason: opts?.reason } }
        : undefined)
      if (result.ok) {
        log("success", "Exercise submitted.")
        setSolvedQuestions((prev) => new Set(prev).add(currentQuestionIndex))
        if (currentQuestion?._id) exam?.onAnswerSaved?.(String(currentQuestion._id))
        if (!preview && exercise?._id) localStorage.removeItem("ex_in_progress_" + exercise._id)

        // Restore-on-redirect safety net: also persist these three keys so the
        // course detail page can fall back to them if the redirect URL is lost.
        try {
          if (!preview) {
            const methodKey = category === "We_Do" ? "we-do" : category === "I_Do" ? "i-do" : "you-do"
            localStorage.setItem("lms_student_selected_method", methodKey)
            if (subcategory) localStorage.setItem("lms_student_selected_activity", subcategory)
            if (nodeId) localStorage.setItem("lms_student_selected_node_id", nodeId)
          }
        } catch { /* localStorage may be unavailable in some embed contexts */ }

        const exName = exercise?.exerciseInformation?.exerciseName || "Exercise"
        toast.success(practice ? 'Submitted — your attempt is saved. You can retake it any time.'
          : preview ? 'Mock preview completed. No student submission saved.'
          : opts?.auto && opts?.reason ? `"${exName}" submitted — ${opts.reason}.`
          : opts?.auto ? `Time's up! "${exName}" submitted successfully.`
          : `"${exName}" submitted successfully`)
        // Close the confirm modal (if open) and redirect immediately — no need
        // for the old 700 ms cosmetic delay; the toast survives the navigation
        // because react-hot-toast's Toaster lives at the page root.
        setShowSubmitConfirm(false)
        if (onCloseExercise) onCloseExercise(); else if (onBack) onBack()
        return true
      } else {
        log("error", `Submission failed: ${result.message}`)
        // A test's hand-in is tried again by the page: one toast, replaced in place.
        toast.error(`Submission failed: ${result.message || "unknown error"}`, examMode ? { id: "mf-submit-failed" } : undefined)
        // Exam mode: the test page ends the attempt itself — no "submit manually".
        if (opts?.auto && !examMode) toast.error("Auto-submit failed. Please submit manually.")
        const st = result.status
        lastSubmitFailRef.current = result.network ? "retry"
          : st === 401 ? "auth"
          : st != null && (st >= 500 || st === 408 || st === 425 || st === 429) ? "retry"
          : "refused"
        isSubmitGuardRef.current = false
        return false
      }
    } catch (e: any) {
      log("error", `Submission error: ${e?.message || e}`)
      toast.error(`Submission error: ${e?.message || e}`, examMode ? { id: "mf-submit-failed" } : undefined)
      // Offline: worth trying again; anything else would fail the same way.
      lastSubmitFailRef.current = typeof navigator !== "undefined" && navigator.onLine === false ? "retry" : "refused"
      // Exam mode: the test page ends the attempt itself — no "submit manually".
      if (opts?.auto && !examMode) toast.error("Auto-submit failed. Please submit manually.")
      isSubmitGuardRef.current = false
      return false
    } finally {
      setIsSubmitting(false)
    }
  }

  // ─── Auto-submit on time-up ─────────────────────────────────────────────────
  const autoSubmitRef = useRef<() => void>(() => {})
  useEffect(() => {
    autoSubmitRef.current = () => {
      if (isSubmitGuardRef.current || isSubmitting) return
      submitExercise({ auto: true })
    }
  })

  // Exam mode: the page auto-submits (time-up, proctoring limits) through
  // this — always the latest submitExercise, so the registered callback
  // never closes over stale files.
  const finalSubmitRef = useRef<(reason: string) => Promise<FinalSubmitOutcome>>(async () => "refused")
  useEffect(() => {
    finalSubmitRef.current = async (reason: string): Promise<FinalSubmitOutcome> => {
      if (isSubmitGuardRef.current) return "busy"
      lastSubmitFailRef.current = "retry"
      return (await submitExercise({ auto: true, reason })) ? "stored" : lastSubmitFailRef.current
    }
  })
  useEffect(() => {
    exam?.registerFinalSubmit?.((reason: string) => finalSubmitRef.current(reason))
  }, [exam?.registerFinalSubmit])

  // Exam mode, a reopened attempt: open the question the student was on.
  const resumedAtRef = useRef(false)
  useEffect(() => {
    const want = exam?.initialQuestionId
    if (resumedAtRef.current || !want || questions.length === 0) return
    resumedAtRef.current = true
    const idx = questions.findIndex((q: any) => String(q?._id) === String(want))
    if (idx > 0) setCurrentQuestionIndex(idx)
  }, [exam?.initialQuestionId, questions])

  // Exam mode: tell the Live Dashboard which question the student is on.
  const shownQuestionIdRef = useRef<string | null>(null)
  useEffect(() => {
    const id = currentQuestion?._id ? String(currentQuestion._id) : null
    if (id === shownQuestionIdRef.current) return
    exam?.onQuestionChange?.(shownQuestionIdRef.current, id)
    shownQuestionIdRef.current = id
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fires on question change only
  }, [currentQuestion?._id])

  // ─── Timer ──────────────────────────────────────────────────────────────────
  // Not in exam mode: there the attempt's server-held clock decides time-up.
  useEffect(() => {
    if (examMode) return
    const totalDuration = exData?.exerciseInformation?.totalDuration
    // Time based unticked in Exercise Settings → no timer at all.
    const timeBased = exData?.exerciseInformation?.isTimeBased !== false
    if (!timeBased || !totalDuration || totalDuration <= 0) { setExerciseTimeLeft(null); return }
    setExerciseTimeLeft(totalDuration * 60)
    const timer = setInterval(() => {
      setExerciseTimeLeft((prev) => {
        if (prev === null) return prev
        if (prev <= 1) {
          clearInterval(timer)
          toast("Time is up. Submitting your work…")
          autoSubmitRef.current()
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [exData?.exerciseInformation?.totalDuration, exData?.exerciseInformation?.isTimeBased, examMode])

  // ─── Resize handler ──────────────────────────────────────────────────────────
  // Delta-based: each drag adjusts the width/height by (current pointer -
  // start pointer), so layout offsets (sidebar, activity bar, borders) are
  // invisible to the math and the clamp only fires at the true min/max.
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      const r = resizing.current
      if (!r) return
      if (r.kind === "question") {
        setQuestionWidth(Math.max(220, Math.min(640, r.startWidth + (e.clientX - r.startX))))
      } else if (r.kind === "tree") {
        setTreeWidth(Math.max(150, Math.min(420, r.startWidth + (e.clientX - r.startX))))
      } else if (r.kind === "bottom") {
        const rect = containerRef.current?.getBoundingClientRect()
        const maxH = rect ? Math.max(160, rect.height - 200) : 800
        // Grip is on the panel's TOP edge, so dragging UP grows height —
        // startY - clientY yields positive delta on upward drags.
        setBottomPanelHeight(Math.max(120, Math.min(maxH, r.startHeight + (r.startY - e.clientY))))
      }
    }
    const handleUp = () => { resizing.current = null }
    window.addEventListener("mousemove", handleMove)
    window.addEventListener("mouseup", handleUp)
    return () => { window.removeEventListener("mousemove", handleMove); window.removeEventListener("mouseup", handleUp) }
  }, [])

  // ─── Question filtering / nav (unchanged behaviour) ─────────────────────────
  // Exercise Settings › Question Flow. "controlled": Next stays off until the
  // open question is submitted, and the Problem list (or the Submit dialog)
  // won't jump past the first question not submitted yet. Old exercises kept
  // the choice in questionBehavior.allowNext; nothing set = free flow.
  const freeFlow = useMemo(() => {
    const flow = [exData, exercise].map((e: any) => e?.questionConfiguration?.programmingQuestionConfiguration?.questionFlow).find(Boolean)
    if (flow === "freeFlow") return true
    if (flow === "controlled") return false
    return (exData?.questionBehavior?.allowNext ?? exercise?.questionBehavior?.allowNext) !== false
  }, [exData, exercise])
  // Controlled flow only: refuse (with a toast) a question that is still locked.
  const flowRefuses = (idx: number) => {
    if (!isFlowLocked(idx, { freeFlow, count: questions.length, currentIndex: currentQuestionIndex, solved: solvedQuestions })) return false
    lockedProblemToast(idx, flowFrontier(questions.length, solvedQuestions))
    return true
  }
  const goPrev = () => { if (currentQuestionIndex > 0) setCurrentQuestionIndex((i) => i - 1) }
  const goNext = () => {
    if (currentQuestionIndex >= questions.length - 1 || flowRefuses(currentQuestionIndex + 1)) return
    setCurrentQuestionIndex((i) => i + 1)
  }
  const selectQuestion = (idx: number) => { if (!flowRefuses(idx)) setCurrentQuestionIndex(idx) }

  // Examples = ALL non-hidden testCases (matches code-editor.tsx logic — the
  // forms only flag the first case isSample, so preferring flagged samples
  // collapsed a multi-case question to one example). The question's own
  // Sample Input / Output is shown separately, as info.
  const _tcs: any[] = (currentQuestion as any)?.testCases || []
  const _visibleTcs = _tcs.filter((tc: any) => tc.isHidden !== true)
  const examples: Array<{ input: string; output: string; explanation?: string }> = _visibleTcs.length > 0
    ? _visibleTcs
        .map((tc: any) => ({
          input: tc.input ?? tc.testInput ?? "",
          output: tc.expectedOutput ?? tc.output ?? tc.expected ?? "",
          explanation: tc.explanation || "Sample test case",
        }))
        .filter(e => e.input || e.output)
    : []
  const sampleIn: string = (currentQuestion as any)?.sampleInput || ""
  const sampleOut: string = (currentQuestion as any)?.sampleOutput || ""
  const hintsList: string[] = ((currentQuestion as any)?.hints || [])
    .filter((h: any) => h && (h.isPublic === undefined || h.isPublic === true))
    .map((h: any) => (typeof h === "string" ? h : (h.hintText || h.text || "")))
    .filter(Boolean)

  // Description panel content: "Description", the problem title, difficulty
  // and marks badges, the statement, Examples as a bordered table, then
  // Constraints and Hints. Also rendered in the full-screen drawer.
  const diffBadge = DIFF_BADGE[String(currentQuestion?.difficulty || "").toLowerCase()]
  const qMarks = exData?.isGraded !== false ? (currentQuestion?.score ?? currentQuestion?.points ?? null) : null
  const sectionTitle: React.CSSProperties = { fontSize: 14.5, fontWeight: 700, color: UI.navy, margin: "0 0 8px" }
  const cellStyle: React.CSSProperties = { padding: "9px 12px", verticalAlign: "top" }
  const monoPre: React.CSSProperties = { margin: 0, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12.5, color: UI.navy, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }
  const questionContent = (
    <div className="flex flex-col gap-5" style={{ fontFamily: FONT, color: UI.text }}>
      {/* Heading, title + badges */}
      <div>
        <div style={{ fontSize: 15, fontWeight: 700, color: UI.navy, marginBottom: 6 }}>Description</div>
        <h2 style={{ fontSize: 21, fontWeight: 700, color: UI.navy, margin: "0 0 10px", lineHeight: 1.3, overflowWrap: "anywhere" }}>
          {currentQuestion?.title || exercise?.exerciseInformation?.exerciseName || "Exercise"}
        </h2>
        {(diffBadge || qMarks != null) && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {diffBadge && (
              <span style={{ fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 6, background: diffBadge.bg, color: diffBadge.fg }}>
                {diffBadge.label}
              </span>
            )}
            {qMarks != null && (
              <span style={{ fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 6, background: "#E7F7EE", color: "#157F3C" }}>
                {qMarks} {qMarks === 1 ? "mark" : "marks"}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Problem statement */}
      <div
        className="prose prose-sm max-w-none [&_img]:max-w-full [&_img]:h-auto [&_img]:cursor-zoom-in"
        style={{ color: UI.text, fontSize: 14, lineHeight: 1.6 }}
        onClick={(e) => {
          const t = e.target as HTMLElement
          if (t && t.tagName === "IMG" && (t as HTMLImageElement).src) setZoomImg((t as HTMLImageElement).src)
        }}
        dangerouslySetInnerHTML={{ __html: getQuestionHtml(currentQuestion) || exercise?.exerciseInformation?.description || "<p>Solve the problem using the editor on the right.</p>" }}
      />

      {/* Sample Input & Output — the author's info-only sample */}
      {(sampleIn || sampleOut) && (
        <div>
          <h3 style={sectionTitle}>Sample input &amp; output</h3>
          <div style={{ border: `1px solid ${UI.border}`, borderRadius: 8, overflow: "hidden" }}>
            {sampleIn && (
              <div style={{ padding: "8px 12px" }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: UI.muted, marginBottom: 3 }}>Sample input</div>
                <pre style={monoPre}>{sampleIn}</pre>
              </div>
            )}
            {sampleOut && (
              <div style={{ padding: "8px 12px", borderTop: sampleIn ? `1px solid ${UI.border}` : undefined }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: UI.muted, marginBottom: 3 }}>Sample output</div>
                <pre style={monoPre}>{sampleOut}</pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Examples — the visible test cases */}
      {examples.length > 0 && (
        <div>
          <h3 style={sectionTitle}>Examples</h3>
          <div style={{ border: `1px solid ${UI.border}`, borderRadius: 8, overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }} aria-label="Problem examples">
              <thead style={{ background: UI.soft }}>
                <tr>
                  <th scope="col" style={{ ...cellStyle, fontSize: 12.5, fontWeight: 600, color: UI.navy }}>Input</th>
                  <th scope="col" style={{ ...cellStyle, fontSize: 12.5, fontWeight: 600, color: UI.navy, borderLeft: `1px solid ${UI.border}` }}>Expected output</th>
                </tr>
              </thead>
              <tbody>
                {examples.map((ex, i) => (
                  <tr key={i} style={{ borderTop: `1px solid ${UI.border}` }}>
                    <td style={cellStyle}><pre style={monoPre}>{ex.input || "(empty)"}</pre></td>
                    <td style={{ ...cellStyle, borderLeft: `1px solid ${UI.border}` }}><pre style={monoPre}>{ex.output || "(empty)"}</pre></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Constraints */}
      {currentQuestion?.constraints?.length > 0 && (
        <div>
          <h3 style={{ ...sectionTitle, display: "flex", alignItems: "center", gap: 8 }}>
            <AlertCircle size={16} style={{ color: "#D97706", flexShrink: 0 }} /> Constraints
          </h3>
          <ul style={{ margin: 0, paddingLeft: 20, listStyle: "disc", fontSize: 12.5, lineHeight: 1.7, color: UI.text }}>
            {currentQuestion.constraints.map((c: string, i: number) => <li key={i}>{c}</li>)}
          </ul>
        </div>
      )}

      {/* Hints */}
      {hintsList.length > 0 && (
        <div>
          <h3 style={sectionTitle}>Hints</h3>
          {hintsList.map((h, hi) => (
            <div key={hi} style={{ fontSize: 12.5, padding: "7px 10px", borderRadius: 6, marginBottom: 6, background: "#FFF8EB", color: "#8A4B0B", border: "1px solid #F8E3C0" }}>
              💡 {h}
            </div>
          ))}
        </div>
      )}
    </div>
  )

  // ═════════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═════════════════════════════════════════════════════════════════════════════

  // Finish opens the review-and-finish summary (which lists anything still
  // incomplete), so it is offered on every problem, not only the last.
  const finishAction = (<>
              <button
                onClick={() => {
                  if (isSubmitting) return
                  // Opens on what still needs work, or on Completed when nothing does.
                  setFinishTab(solvedQuestions.size < questions.length ? "incomplete" : "completed")
                  setShowSubmitConfirm(true)
                }}
                disabled={isSubmitting}
                title={`Review all answers and finish the ${activityNoun}`}
                aria-label={`Finish ${finishNoun}`}
                className="max-sm:min-w-0! max-sm:w-full! max-sm:px-2!"
                style={{
                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                  height: 36, minWidth: 168, padding: "0 18px", borderRadius: 6,
                  border: "1px solid transparent", background: "#F97316", color: "#fff",
                  fontSize: 13.5, fontWeight: 700, fontFamily: FONT,
                  cursor: isSubmitting ? "not-allowed" : "pointer",
                  opacity: isSubmitting ? 0.6 : 1,
                }}
              >
                {isSubmitting && <Loader2 style={{ width: 13, height: 13 }} className="animate-spin" />}
                Finish {FinishNoun}
              </button>
  </>);
  const visualizeAction = (<>
              {/* Visualize — every language the exercise is configured with
                  (Python in the browser, the rest on the compiler service). */}
              {canVisualize && (
                <button
                  onClick={onVisualize}
                  disabled={vizLoading || !ready}
                  title={`Step through your ${LANGUAGE_CONFIG[selectedLanguage].label} code`}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5,
                    height: 32, padding: "0 12px", borderRadius: 6,
                    border: "1px solid transparent", background: "#6200EE", color: "#fff",
                    fontSize: 12, fontWeight: 600, fontFamily: FONT,
                    cursor: vizLoading ? "wait" : "pointer",
                    opacity: ready ? 1 : 0.5,
                  }}
                >
                  {vizLoading ? <Loader2 size={12} className="animate-spin" /> : <Eye size={12} />}
                  Visualize
                </button>
              )}

  </>);
  const submitAction = (<>
              {exercise && (
                <button
                  onClick={askThenSubmit}
                  // Off while busy, while the question loads, for an empty
                  // answer, and for code identical to the last submission —
                  // any edit turns it back on.
                  disabled={submitBlocked}
                  title={
                    codeIsEmpty ? "Write your code before submitting"
                    : unchangedSinceSubmit ? "Already submitted — change your code to submit again"
                    : "Submit your answer to this question"
                  }
                  aria-label="Submit question"
                  className="max-sm:min-w-0! max-sm:w-full! max-sm:px-2!"
                  style={{
                    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                    height: 36, minWidth: 168, padding: "0 18px", borderRadius: 6,
                    border: "1px solid transparent",
                    background: submitBlocked ? "#94A3B8" : UI.teal,
                    color: "#fff", fontSize: 13.5, fontWeight: 700, fontFamily: FONT,
                    cursor: submitBlocked ? "not-allowed" : "pointer",
                  }}
                >
                  {isSubmittingQuestion && <Loader2 size={13} className="animate-spin" />}
                  {unchangedSinceSubmit && !isSubmittingQuestion ? "Submitted ✓" : "Submit Question"}
                </button>
              )}

  </>);

  const workspaceActions = (<div className="flex items-center gap-2 flex-wrap justify-end">
              {/* Run keeps the existing interactive terminal behavior. */}
              {exercise && liveInteraction && !interactiveActive && (
                <button
                  onClick={() => { exam?.onRun?.("code", currentQuestion?._id ? String(currentQuestion._id) : null); void runLive() }}
                  disabled={!ready || vizRunning}
                  title="Run your code in the Console: type input while it runs"
                  aria-label="Run code"
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5,
                    height: 32, padding: "0 14px", borderRadius: 6,
                    border: "1px solid transparent",
                    background: "#009F9A", opacity: (!ready || vizRunning) ? 0.5 : 1,
                    color: "#fff", fontSize: 12, fontWeight: 700, fontFamily: FONT,
                    cursor: (!ready || vizRunning) ? "not-allowed" : "pointer",
                  }}
                >
                  <Play size={12} fill="currentColor" />
                  Run Code
                </button>
              )}

              {interactiveActive ? (
                <button onClick={stopInteractive} style={{
                  display: "inline-flex", alignItems: "center", gap: 5,
                  height: 32, padding: "0 12px", borderRadius: 6,
                  border: "1px solid #fca5a5", background: "#fee2e2", color: "#b91c1c",
                  fontSize: 12, fontWeight: 600, fontFamily: FONT, cursor: "pointer",
                }}>
                  <Square size={12} /> Stop
                </button>
              ) : null}

              {/* Automated checks do not submit or mark the question solved. */}
              {exercise && !isManualEval && (
                <button
                  onClick={() => { exam?.onRun?.("tests", currentQuestion?._id ? String(currentQuestion._id) : null); void runTestCases() }}
                  disabled={!ready || isRunningTestCases || isSubmittingQuestion || isSubmitting}
                  title="Run your code against the testcases (does not submit)"
                  aria-label="Run tests"
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5,
                    height: 32, padding: "0 14px", borderRadius: 6,
                    border: "1px solid transparent",
                    background: "#009F9A", opacity: (!ready || isRunningTestCases || isSubmittingQuestion || isSubmitting) ? 0.5 : 1,
                    color: "#fff", fontSize: 12, fontWeight: 700, fontFamily: FONT,
                    cursor: (!ready || isRunningTestCases || isSubmittingQuestion || isSubmitting) ? "not-allowed" : "pointer",
                  }}
                >
                  {isRunningTestCases ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                  {isRunningTestCases && testsQueuePos ? `Queued (#${testsQueuePos})` : "Run tests"}
                </button>
              )}

  </div>)

  // ─── Workspace layout ──────────────────────────────────────────────────────
  // Top toolbar → Problems list | Description | activity bar · Explorer |
  // editor over Output → bottom bar. The list, the description and the
  // Explorer each hide on their own; the editor takes whatever they free.
  const _lq: any = currentQuestion as any
  const isLinkQ = !!(_lq?.isLinkQuestion && _lq?.questionLink)
  const exerciseName = exercise?.exerciseInformation?.exerciseName || ActivityNoun
  const isGradedExercise = exData?.isGraded !== false
  // Hide / Show description: the docked panel normally, the overlay drawer in
  // full screen (where the side panels are folded away).
  const descriptionShown = isFull ? showQDrawer : showQuestionPanel
  const toggleDescription = () => (isFull ? setShowQDrawer((v) => !v) : setShowQuestionPanel((v) => !v))
  const toolBtn: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", gap: 6, height: 32, padding: "0 12px",
    borderRadius: 6, border: `1px solid ${UI.border}`, background: UI.panel, color: UI.navy,
    fontSize: 12.5, fontWeight: 600, fontFamily: FONT, cursor: "pointer", flexShrink: 0, whiteSpace: "nowrap",
  }
  const toolIconBtn = (active: boolean): React.CSSProperties => ({
    display: "inline-flex", alignItems: "center", justifyContent: "center", width: 32, height: 32,
    borderRadius: 6, border: `1px solid ${active ? UI.tealBorder : UI.border}`,
    background: active ? UI.mint : UI.panel, color: active ? UI.tealDark : UI.text,
    cursor: "pointer", flexShrink: 0,
  })
  const closePreviewBtn = onClosePreview ? (
    <button type="button" onClick={onClosePreview} title="Close preview" aria-label="Close preview" style={toolIconBtn(false)}>
      <X size={16} />
    </button>
  ) : null
  const softBtn: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, height: 32,
    borderRadius: 6, border: `1px solid ${UI.border}`, background: UI.soft, color: UI.text,
    fontSize: 12.5, fontWeight: 500, fontFamily: FONT, cursor: "pointer", flexShrink: 0,
  }

  return (
    <div ref={containerRef} className="flex flex-col h-full w-full" style={{ background: UI.page, color: "#111827", fontFamily: FONT, userSelect: resizing.current ? "none" : "auto" }}>
      {/* A question picture at full size — click anywhere or Esc closes it. */}
      {zoomImg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Question image"
          onClick={() => setZoomImg(null)}
          style={{ position: "fixed", inset: 0, zIndex: 2147483000, background: "rgba(15,23,42,0.82)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, cursor: "zoom-out" }}
        >
          <img src={zoomImg} alt="Question image" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", background: "#fff", borderRadius: 8, boxShadow: "0 10px 40px rgba(0,0,0,0.4)" }} />
          <button
            type="button"
            aria-label="Close image"
            onClick={() => setZoomImg(null)}
            style={{ position: "absolute", top: 14, right: 18, width: 36, height: 36, borderRadius: 18, border: "none", background: "rgba(255,255,255,0.92)", color: "#111827", fontSize: 22, lineHeight: "36px", cursor: "pointer" }}
          >
            ×
          </button>
        </div>
      )}
      {/* TOP TOOLBAR — left: the assignment's name; centre: Notes / Score /
          Info and the time left (in exam mode the page's timer / bell);
          right: the actions on the code (Run Code, Run tests, Visualize,
          language). Hide description sits alone on the second row. */}
      {exercise && (
        <div className="flex items-center gap-x-3 gap-y-2 flex-wrap flex-shrink-0 max-sm:px-3! lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)]" style={{ position: "relative", background: UI.panel, borderBottom: `1px solid ${UI.border}`, padding: "8px 16px", minHeight: 56 }}>
          {/* lg+: name on the left, Notes / Score / Info / time left in the
              centre, code actions on the right. Below lg the name takes the
              first row and the rest wrap underneath. */}
          <div className="flex items-center gap-2 min-w-0 flex-1 max-lg:basis-full">
            <span aria-hidden="true" className="max-sm:hidden!" style={{
              width: 34, height: 34, borderRadius: 8, flexShrink: 0,
              display: "inline-flex", alignItems: "center", justifyContent: "center",
              background: "#0F9D94", color: "#fff",
            }}>
              <FileCode style={{ width: 18, height: 18 }} />
            </span>
            {/* The assignment's (We Do) or assessment's (You Do) own name —
                up to two lines, so a long name is read rather than cut. */}
            <span
              title={exerciseName}
              style={{
                fontSize: 14, fontWeight: 600, lineHeight: 1.35, color: UI.navy, minWidth: 0,
                display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
                overflow: "hidden", wordBreak: "break-word",
              }}
            >
              {exerciseName}
            </span>
          </div>

          {/* Centre: Notes / Score / Info and the time left. */}
          <div className="flex items-center justify-center gap-2 flex-wrap flex-shrink-0">
            {!isFull && (
              <button
                type="button"
                onClick={() => setShowNotesPanel((v) => !v)}
                aria-pressed={showNotesPanel}
                aria-label="Notes"
                title="Notes — private scratchpad for this question"
                style={toolIconBtn(showNotesPanel)}
              >
                <NotebookPen size={15} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowOverviewModal(true)}
              aria-label={isGradedExercise ? "Score" : "Overview"}
              title={isGradedExercise ? "Score" : "Overview"}
              style={toolIconBtn(showOverviewModal)}
            >
              <Award size={15} />
            </button>
            <button
              type="button"
              onClick={() => setShowDetailsModal(true)}
              aria-label={`${ActivityNoun} info`}
              title={`${ActivityNoun} info`}
              style={toolIconBtn(showDetailsModal)}
            >
              <Info size={15} />
            </button>

            {/* Exam mode: the page's timer / message bell. */}
            {exam?.headerSlot}

            {/* The exercise's duration counting down (Exercise Settings); at
                00:00 the work is submitted and the editor closes. */}
            {!examMode && exerciseTimeLeft !== null && <CountdownPill seconds={exerciseTimeLeft} font={FONT} />}
          </div>

          {/* Right: the actions on the code (kept as a cell for a link
              question too, so the centre group stays centred). */}
          {isLinkQ ? (closePreviewBtn
            ? <div className="flex items-center gap-2 flex-shrink-0 lg:justify-self-end lg:justify-end">{closePreviewBtn}</div>
            : <div aria-hidden="true" className="max-lg:hidden" />) : (
            <div className="flex items-center gap-2 flex-wrap flex-shrink-0 max-lg:flex-shrink lg:justify-self-end lg:justify-end">
              {workspaceActions}
              {visualizeAction}
              <select
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value as SupportedLanguage)}
                aria-label="Language"
                style={{
                  height: 32, padding: "0 8px", borderRadius: 6,
                  border: `1px solid ${UI.border}`, background: UI.panel,
                  color: UI.navy, fontSize: 12.5, fontWeight: 600,
                  fontFamily: FONT, cursor: "pointer",
                }}
              >
                {availableLanguages.map((lang) => <option key={lang} value={lang}>{LANGUAGE_CONFIG[lang].label}</option>)}
              </select>
              {closePreviewBtn}

            </div>
          )}

          {/* Second row: Hide / Show description, then the problems — the list
              and previous / next (ProblemNavigator). */}
          {(!isLinkQ || questions.length > 1) && (
            <div className="lg:col-span-3" style={{ flexBasis: "100%", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {!isLinkQ && (
                <button
                  type="button"
                  onClick={toggleDescription}
                  aria-pressed={descriptionShown}
                  title={descriptionShown ? "Hide the problem description" : "Show the problem description"}
                  style={toolBtn}
                >
                  <FileText size={14} />
                  {descriptionShown ? "Hide description" : "Show description"}
                </button>
              )}
              <ProblemNavigator
                title={exerciseName}
                problems={questions.map((q: any, i: number) => ({ id: q?._id ?? i, title: q?.title || `Problem ${i + 1}`, difficulty: q?.difficulty }))}
                currentIndex={currentQuestionIndex}
                solved={solvedQuestions}
                freeFlow={freeFlow}
                onSelect={selectQuestion}
                onPrev={goPrev}
                onNext={goNext}
                font={FONT}
              />
            </div>
          )}
        </div>
      )}

      {/* MAIN BODY */}
      <div className="flex flex-1 min-h-0 overflow-hidden max-lg:relative max-md:flex-col">
        {/* Notes panel — private per-question scratchpad, opened from the
            toolbar's Notes button. Autosaves to localStorage on every
            keystroke so a reload never loses the student's own notes. */}
        {showNotesPanel && !isFull && (
          <div
            className="flex-shrink-0 flex flex-col border-r max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-30 max-lg:shadow-2xl max-lg:w-[min(20rem,85vw)]! max-md:w-full!"
            style={{ width: 300, background: "#FFFDF7", borderColor: UI.border }}
          >
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "10px 14px", borderBottom: `1px solid ${UI.border}`, background: "#FFFBF0",
            }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <NotebookPen size={14} style={{ color: "#0F5B5D" }} />
                <span style={{ fontFamily: FONT, fontSize: 13, fontWeight: 700, color: UI.navy }}>
                  Notes
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowNotesPanel(false)}
                aria-label="Close notes"
                title="Close"
                className="max-lg:w-9! max-lg:h-9!"
                style={{
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  width: 24, height: 24, borderRadius: 6, border: "none",
                  background: "transparent", color: UI.muted, cursor: "pointer",
                }}
              >
                <X size={13} />
              </button>
            </div>
            <div style={{
              padding: "6px 14px 4px",
              fontFamily: FONT, fontSize: 11.5, color: UI.muted,
            }}>
              Private scratchpad for this question. Autosaved.
            </div>
            <textarea
              value={notesText}
              onChange={(e) => setNotesText(e.target.value)}
              placeholder="Jot ideas, edge cases, or pseudo-code here…"
              spellCheck={false}
              style={{
                flex: 1, resize: "none",
                margin: "6px 14px 14px", padding: "10px 12px",
                borderRadius: 8, border: `1px solid ${UI.border}`, background: "#fff",
                fontFamily: FONT, fontSize: 13, color: UI.navy, lineHeight: 1.55,
                outline: "none",
              }}
              onFocus={(e) => { e.currentTarget.style.borderColor = "#0F5B5D" }}
              onBlur={(e)  => { e.currentTarget.style.borderColor = UI.border }}
            />
          </div>
        )}

        {/* Link questions — the external site IS the question; a card with
            Open + Submit replaces the description panel and the editor. */}
        {isLinkQ && (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 max-sm:p-5 text-center" style={{ background: UI.page }}>
            <div className="text-md font-bold" style={{ color: UI.navy }}>This question opens on {hostOf(_lq.questionLink)}</div>
            <p className="text-xs max-w-md" style={{ color: UI.muted }}>
              Open the problem in a new tab, solve it there, then come back and press <b>Submit Question</b>.
            </p>
            <div className="flex items-center gap-2 flex-wrap justify-center">
              <button
                onClick={() => window.open(_lq.questionLink, "_blank", "noopener,noreferrer")}
                className="flex items-center gap-1.5 h-9 px-5 rounded-md text-sm font-bold text-white"
                style={{ background: "#FB923C", border: "none", cursor: "pointer" }}
              >
                Open the problem ↗
              </button>
              {exercise && (
                <button
                  onClick={() => void submitQuestion()}
                  disabled={isSubmittingQuestion || isSubmitting || solvedQuestions.has(currentQuestionIndex)}
                  className="flex items-center gap-1.5 h-9 px-5 rounded-md text-sm font-bold text-white"
                  style={{ background: (isSubmittingQuestion || isSubmitting || solvedQuestions.has(currentQuestionIndex)) ? "#9ca3af" : UI.teal, border: "none", cursor: "pointer" }}
                >
                  {isSubmittingQuestion ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
                  {solvedQuestions.has(currentQuestionIndex) ? "Submitted ✓" : "Submit Question"}
                </button>
              )}
            </div>
            <span className="text-2xs break-all max-w-md" style={{ color: "#98A2B3" }}>{_lq.questionLink}</span>
          </div>
        )}
        {!isLinkQ && (
        // Phones/tablets: one scroll column (description → workspace); lg+:
        // `contents` removes this wrapper so the desktop split is untouched.
        <div className="max-lg:flex max-lg:flex-col max-lg:flex-1 max-lg:min-h-0 max-lg:min-w-0 max-lg:overflow-y-auto lg:contents">
        {/* DESCRIPTION — toggled from the toolbar; scrolls on its own. */}
        {!isFull && showQuestionPanel && (
          <>
            <div className="flex flex-col flex-shrink-0 overflow-hidden border-r max-lg:w-full! max-lg:max-h-[40dvh] max-lg:border-r-0 max-lg:border-b" style={{ width: questionWidth, background: UI.panel, borderColor: UI.border }}>
              <div className="flex-1 overflow-y-auto" style={{ padding: "16px 20px 20px" }}>{questionContent}</div>
            </div>
            {/* Description resize grip — a strip with a centred ⇔ chip so
                the drag affordance is unambiguous. */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize the description"
              onMouseDown={(e) => { resizing.current = { kind: "question", startX: e.clientX, startWidth: questionWidth } }}
              className="flex-shrink-0 flex items-center justify-center max-lg:hidden"
              style={{ width: 6, cursor: "col-resize", background: UI.page, borderRight: `1px solid ${UI.border}` }}
              title="Drag to resize the description"
            >
              <span style={{
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                width: 14, height: 34, borderRadius: 6,
                background: UI.panel, border: `1px solid ${UI.border}`, color: UI.muted,
                pointerEvents: "none",
              }}>
                <ArrowUpDown size={11} style={{ transform: "rotate(90deg)" }} />
              </span>
            </div>
          </>
        )}

        {/* EDITOR AREA — activity bar · Explorer · (editor over Output) */}
        <div className={`flex-1 flex flex-col min-w-0 overflow-hidden ${isFull ? "" : "max-lg:flex-none max-lg:h-[85dvh] max-lg:min-h-[460px]"}`} style={{ background: UI.panel }}>
          <div className="flex-1 flex min-h-0 relative">
            {/* Full-screen description drawer */}
            {isFull && showQDrawer && (
              <div className="absolute top-0 left-0 bottom-0 z-20 flex flex-col bg-white shadow-2xl max-sm:w-[90vw]!" style={{ width: Math.min(questionWidth, 460), borderRight: `1px solid ${UI.border}` }}>
                <div className="flex items-center justify-end flex-shrink-0" style={{ padding: "6px 8px 0" }}>
                  <button
                    type="button"
                    onClick={() => setShowQDrawer(false)}
                    aria-label="Hide description"
                    title="Hide description"
                    className="hover:bg-[#F2F1ED]"
                    style={{
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      width: 30, height: 30, borderRadius: 6, border: "none",
                      background: "transparent", color: UI.text, cursor: "pointer",
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto" style={{ padding: "0 20px 20px" }}>{questionContent}</div>
              </div>
            )}

            {/* Activity bar — Explorer and Search. Clicking the selected icon
                folds its panel away; the editor widens into the space. */}
            <div className="flex-shrink-0 flex flex-col items-center gap-1.5" style={{ width: 48, padding: "8px 0", background: "#FAFAF8", borderRight: `1px solid ${UI.border}` }}>
              {([
                { key: "explorer" as const, icon: FilesIcon, label: "Explorer" },
                { key: "search"   as const, icon: SearchIcon, label: "Search across files" },
              ]).map(({ key, icon: Icon, label }) => {
                const active = sideView === key
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={label}
                    aria-pressed={active}
                    title={active ? `Hide ${label.toLowerCase()}` : label}
                    onClick={() => setSideView((v) => (v === key ? null : key))}
                    className={`flex items-center justify-center ${active ? "" : "hover:bg-[#F0EFEA]"}`}
                    style={{
                      width: 36, height: 36, borderRadius: 8, border: "none",
                      color: active ? UI.tealDark : "#475467",
                      background: active ? "#DDF2EC" : undefined,
                      cursor: "pointer",
                    }}
                  >
                    <Icon size={18} />
                  </button>
                )
              })}
            </div>

            {/* Side panel — Explorer / Search / folded away */}
            {sideView !== null && (
              <>
                <div className="flex-shrink-0 border-r overflow-hidden max-lg:absolute max-lg:inset-y-0 max-lg:left-[48px] max-lg:z-20 max-lg:shadow-xl max-lg:w-[min(260px,75vw)]!" style={{ width: treeWidth, borderColor: UI.border, background: UI.panel }}>
                  {sideView === "explorer" ? (
                    <FileTree
                      files={files} folders={folders} activeFileId={activeFileId} busy={!ready}
                      defaultTargetFolder={activeFile?.folderPath || "/"}
                      onOpenFile={openFile} onCreateFile={createFile} onCreateFolder={createFolder}
                      onRenameFile={renameFile} onRenameFolder={renameFolder}
                      onDeleteFile={deleteFile} onDeleteFolder={deleteFolder} onMove={moveItem}
                      outputFiles={outputNodes}
                      projectName={exerciseName}
                    />
                  ) : (
                    <SearchPanel files={files} onOpenFile={openFile} />
                  )}
                </div>
                {/* Explorer resize grip — same ⇔ chip as the description's. */}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize explorer"
                  onMouseDown={(e) => { resizing.current = { kind: "tree", startX: e.clientX, startWidth: treeWidth } }}
                  className="flex-shrink-0 flex items-center justify-center max-lg:hidden"
                  style={{ width: 6, cursor: "col-resize", background: UI.page, borderRight: `1px solid ${UI.border}` }}
                  title="Drag to resize the explorer"
                >
                  <span style={{
                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                    width: 14, height: 34, borderRadius: 6,
                    background: UI.panel, border: `1px solid ${UI.border}`, color: UI.muted,
                    pointerEvents: "none",
                  }}>
                    <ArrowUpDown size={11} style={{ transform: "rotate(90deg)" }} />
                  </span>
                </div>
              </>
            )}

            {/* Editor over Output */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              <div className={outputMaximized && showTerminal ? "hidden" : "flex-1 flex min-h-0"}>
                {/* Monaco */}
                <div className="flex-1 min-w-0 min-h-0">
                  {!ready ? (
                    <div className="flex items-center justify-center h-full gap-2 text-sm text-gray-500"><Loader2 className="w-5 h-5 animate-spin" /> Preparing your workspace…</div>
                  ) : (
                    <MonacoTabs
                      openFiles={openFileObjs} activeFileId={activeFileId} theme={theme}
                      onSelectTab={setActiveFileId} onCloseTab={closeTab} onChange={onEditorChange}
                    />
                  )}
                </div>
              </div>

              {/* Execution panel — Console (Run Code) and Test Results (Run
                  tests / Submit). Height drags from the grip on its top edge;
                  Hide panel folds it to its tab bar, and a tab, Show panel,
                  Run Code or Run tests opens it again. Switching tabs keeps
                  both states. */}
              <>
                {showTerminal && (
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label="Resize the output panel"
                    onMouseDown={(e) => { resizing.current = { kind: "bottom", startY: e.clientY, startHeight: bottomPanelHeight } }}
                    className="flex-shrink-0 flex items-center justify-center max-lg:hidden"
                    style={{
                      height: 6, cursor: "row-resize",
                      background: UI.page, borderTop: `1px solid ${UI.border}`, borderBottom: `1px solid ${UI.border}`,
                      position: "relative",
                    }}
                    title="Drag to resize the output panel"
                  >
                    <span style={{
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      width: 34, height: 14, borderRadius: 6,
                      background: UI.panel, border: `1px solid ${UI.border}`, color: UI.muted,
                      pointerEvents: "none",
                    }}>
                      <ArrowUpDown size={11} />
                    </span>
                  </div>
                )}
                  <div className="flex-shrink-0 flex flex-col max-lg:max-h-[40dvh] max-lg:border-t" style={{ height: !showTerminal ? "auto" : outputMaximized ? "100%" : bottomPanelHeight, borderColor: UI.border, background: UI.panel, ...(showTerminal ? null : { borderTop: `1px solid ${UI.border}` }) }}>
                  <BottomPanel
                    heading="Output"
                    closeLabel="Hide panel"
                    collapsed={!showTerminal}
                    onExpand={() => setShowTerminal(true)}
                    // Reopens the results drawer once tests have run.
                    headerAction={(testResult && !isManualEval) || aiReview ? (<>
                      {aiReview && (
                        <button
                          type="button"
                          onClick={() => { setResultsView("ai"); setResultsOpen(true) }}
                          title="Open the AI code review"
                          className="hover:bg-[#F4F3FF]"
                          style={{
                            display: "inline-flex", alignItems: "center", gap: 6, height: 28, padding: "0 10px",
                            borderRadius: 6, border: "1px solid #D9D6FE", background: "#FFFFFF", color: "#6941C6",
                            fontSize: 12.5, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
                          }}
                        >
                          {aiReview.status === "loading" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                          AI review
                          {aiReview.status === "done" && <span>{aiReview.data.overallScore}/100</span>}
                        </button>
                      )}
                      {testResult && !isManualEval && (
                      <button
                        type="button"
                        onClick={() => { setResultsView("tests"); setResultsOpen(true) }}
                        title="Open test results"
                        className="hover:bg-[#FFF4ED]"
                        style={{
                          display: "inline-flex", alignItems: "center", gap: 6, height: 28, padding: "0 10px",
                          borderRadius: 6, border: "1px solid #FFD2B8", background: "#FFFFFF", color: "#C2410C",
                          fontSize: 12.5, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
                        }}
                      >
                        {testResult.status === "evaluating"
                          ? <Loader2 size={13} className="animate-spin" />
                          : <ClipboardCheck size={13} />}
                        Test results
                        {testResult.status !== "evaluating" && typeof testResult.passedCount === "number" && typeof testResult.totalCount === "number" && testResult.totalCount > 0 && (
                          <span style={{ color: testResult.passedCount === testResult.totalCount ? "#047857" : "#B42318" }}>
                            {testResult.passedCount}/{testResult.totalCount}
                          </span>
                        )}
                      </button>
                      )}
                    </>) : undefined}
                    // Non-graded: pass/fail and feedback, no marks.
                    showScore={isGradedExercise}
                    activeTab={bottomTab}
                    onTabChange={setBottomTab}
                    testResult={testResult}
                    mode={panelMode}
                    onClose={() => { setShowTerminal(false); setOutputMaximized(false) }}
                    onToggleMaximize={() => setOutputMaximized(v => !v)}
                    maximized={outputMaximized}
                    // The terminal is always live here: the program asks for
                    // input as it runs, so there is no stdin box to pre-fill.
                    liveTerminal
                    onStopRun={stopInteractive}
                    // The run's place in the queue. No "Input (optional)"
                    // box: input is typed in the Terminal while it runs.
                    queuePosition={runQueuePos}
                    // Terminal props
                    termLines={termLines}
                    running={interactiveActive}
                    stdin=""
                    lastRuntime={null}
                    setStdin={() => {}}
                    onClearTerm={() => setTermLines([])}
                    interactive={interactiveActive}
                    awaitingInput={awaitingInput}
                    inputPrompt={inputPrompt}
                    onSubmitInput={submitInteractiveInput}
                    // TestResult props
                    selectedCaseIndex={selectedCaseIndex}
                    onSelectCase={setSelectedCaseIndex}
                    onRetrySubmit={() => { if (lastEvaluationWasPreview.current) void runTestCases(); else void submitQuestion({ force: true }) }}
                    isSubmitting={isSubmittingQuestion || isRunningTestCases}
                  />
                  </div>
              </>
            </div>
          </div>
        </div>
        </div>)}{/* end non-link description + editor */}
      </div>

      {/* BOTTOM BAR — Problem N of M on the left (the list and previous /
          next sit beside Hide description), Submit Answer (this problem) and
          Finish (the whole assignment) on the right. */}
      {exercise && (
        <div className="flex items-center gap-x-4 gap-y-2 flex-wrap flex-shrink-0 max-sm:px-3!" style={{ background: UI.panel, borderTop: `1px solid ${UI.border}`, padding: "10px 20px" }}>
          {questions.length > 1 && (
            <span style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: 700, color: UI.navy, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
              Problem {currentQuestionIndex + 1} of {questions.length}
            </span>
          )}
          {/* Phones: the two actions share one row, half each. */}
          <div className="ml-auto sm:justify-self-end flex items-start gap-4 flex-wrap max-sm:w-full max-sm:flex-nowrap max-sm:gap-3">
            <div className="flex flex-col items-center gap-1 max-sm:flex-1 max-sm:min-w-0 text-center">
              {submitAction}
            </div>
            {/* Finish only on the last question. */}
            {currentQuestionIndex >= questions.length - 1 && (
              <>
                <span aria-hidden="true" className="max-sm:hidden" style={{ width: 1, alignSelf: "stretch", background: UI.border }} />
                <div className="flex flex-col items-center gap-1 max-sm:flex-1 max-sm:min-w-0 text-center">
                  {finishAction}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* MODALS */}
      {/* Finish confirmation — summary modal. Progress from solvedQuestions +
          attemptedQuestions, then Completed / Incomplete tabs listing their
          questions (Review opens one), the save-status panel and Finish
          {activity}. X closes it. The modal stays open during the network
          call so the button shows the in-flight spinner. */}
      {showSubmitConfirm && (() => {
        const total = questions.length || 0
        const completedList: number[] = []
        const incompleteList: number[] = []
        const notAttemptedList: number[] = []
        for (let i = 0; i < total; i++) {
          if (solvedQuestions.has(i)) completedList.push(i)
          else if (attemptedQuestions.has(i)) incompleteList.push(i)
          else notAttemptedList.push(i)
        }
        const completed = completedList.length
        const incomplete = incompleteList.length
        const notAttempted = notAttemptedList.length
        const pct = total > 0 ? Math.round((completed / total) * 100) : 0
        const titleOf = (i: number) => String((questions[i] as any)?.title || "").trim()
        const tabRows = finishTab === "completed"
          ? completedList.map((i) => ({ index: i, label: "Submitted", Icon: CheckCircle, color: "#12A765" }))
          : [
              ...incompleteList.map((i) => ({ index: i, label: "Started, not submitted", Icon: AlertTriangle, color: "#B54708" })),
              ...notAttemptedList.map((i) => ({ index: i, label: "Not attempted", Icon: MinusCircle, color: "#B42318" })),
            ].sort((x, y) => x.index - y.index)
        const exerciseName = exercise?.exerciseInformation?.exerciseName || `this ${activityNoun}`
        const goToQuestion = (idx: number) => {
          if (flowRefuses(idx)) return
          setShowSubmitConfirm(false)
          setCurrentQuestionIndex(idx)
        }
        return (
          <div
            onClick={(e) => { if (!isSubmitting && e.target === e.currentTarget) setShowSubmitConfirm(false) }}
            style={{
              position: "fixed", inset: 0, zIndex: 99999,
              background: "rgba(15,23,42,0.55)", backdropFilter: "blur(3px)",
              display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
              fontFamily: FONT,
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="finish-modal-title"
              className="max-lg:max-h-[calc(100dvh-40px)] max-lg:overflow-y-auto!"
              style={{
                background: "#fff", borderRadius: 14, width: "100%", maxWidth: 600,
                boxShadow: "0 24px 60px rgba(15,23,42,0.24)", border: "1px solid #E4E7EC",
                display: "flex", flexDirection: "column", overflow: "visible",
              }}
            >
              {/* Header — compact so the whole modal fits without inner scroll */}
              <div style={{ padding: "14px 20px 4px", display: "flex", alignItems: "center", gap: 12 }}>
                <span aria-hidden="true" style={{
                  width: 34, height: 34, borderRadius: 999, flexShrink: 0,
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  background: "#FFF4EC", border: "1px solid #FFE0CC", color: "#FF641A",
                }}>
                  <CheckCircle style={{ width: 17, height: 17 }} />
                </span>
                <h2 id="finish-modal-title" style={{ fontSize: 17, fontWeight: 700, color: "#101828", margin: 0, flex: 1 }}>
                  {isSubmitting ? "Finishing…" : `Finish ${finishNoun}?`}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowSubmitConfirm(false)}
                  disabled={isSubmitting}
                  aria-label="Close"
                  title="Close"
                  className="hover:bg-[#F2F4F7]"
                  style={{
                    width: 32, height: 32, borderRadius: 8, border: "1px solid #EAECF0", background: "#fff", color: "#475467",
                    display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                    cursor: isSubmitting ? "not-allowed" : "pointer", opacity: isSubmitting ? 0.5 : 1,
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              {/* Assignment name + progress */}
              <div style={{ padding: "4px 20px 0" }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: "#101828", wordBreak: "break-word" }}>
                  {exerciseName}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "#667085", marginTop: 4 }}>
                  <span>{completed} of {total} questions completed</span>
                  <span>{pct}% complete</span>
                </div>
                <div style={{ marginTop: 4, height: 5, borderRadius: 999, background: "#F1F1F3", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${pct}%`, background: "#FF641A", transition: "width .3s ease" }} />
                </div>
              </div>

              {/* Completed | Incomplete — each lists its questions; Review opens one */}
              <div style={{ padding: "12px 20px 0" }}>
                <div role="tablist" aria-label="Questions" style={{ display: "flex", gap: 4, borderBottom: "1px solid #E4E7EC" }}>
                  {([
                    ["completed", "Completed", completed, "#12A765"],
                    ["incomplete", "Incomplete", incomplete + notAttempted, "#B54708"],
                  ] as const).map(([key, label, count, color]) => {
                    const active = finishTab === key
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setFinishTab(key)}
                        style={{
                          display: "inline-flex", alignItems: "center", gap: 7, height: 38, padding: "0 12px",
                          border: "none", background: "transparent", cursor: "pointer", marginBottom: -1,
                          fontSize: 13, fontWeight: 600, fontFamily: FONT, color: active ? "#101828" : "#667085",
                          borderBottom: `2px solid ${active ? "#FF641A" : "transparent"}`,
                        }}
                      >
                        {key === "completed" ? <Check size={14} style={{ color }} /> : <AlertTriangle size={14} style={{ color }} />}
                        {label}
                        <span style={{
                          minWidth: 20, height: 20, padding: "0 6px", borderRadius: 99, fontSize: 11.5, fontWeight: 700,
                          display: "inline-flex", alignItems: "center", justifyContent: "center",
                          background: active ? "#FFF4EC" : "#F2F4F7", color: active ? "#C2410C" : "#475467",
                        }}>
                          {count}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <div role="tabpanel" style={{ maxHeight: 240, overflowY: "auto", overscrollBehavior: "contain" }}>
                  {tabRows.length === 0 ? (
                    <div style={{ padding: "22px 8px", textAlign: "center", fontSize: 12.5, color: "#667085" }}>
                      {finishTab === "completed" ? "No question is completed yet." : "Every question is completed."}
                    </div>
                  ) : tabRows.map((row, i) => (
                    <div
                      key={row.index}
                      style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 2px", borderTop: i === 0 ? undefined : "1px solid #F1F1F3" }}
                    >
                      <row.Icon size={16} style={{ color: row.color, flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "#101828", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          Question {row.index + 1}{titleOf(row.index) ? ` · ${titleOf(row.index)}` : ""}
                        </div>
                        <div style={{ fontSize: 11.5, color: "#667085", marginTop: 1 }}>{row.label}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => goToQuestion(row.index)}
                        disabled={isSubmitting}
                        title={`Go to question ${row.index + 1}`}
                        className="hover:bg-[#FFF4EC]"
                        style={{
                          display: "inline-flex", alignItems: "center", gap: 4, height: 30, padding: "0 10px", borderRadius: 7,
                          border: "1px solid #FFD2B8", background: "#fff", color: "#C2410C", flexShrink: 0,
                          fontSize: 12, fontWeight: 600, fontFamily: FONT, cursor: isSubmitting ? "not-allowed" : "pointer",
                        }}
                      >
                        Review <ChevronRight size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Save state panel */}
              <div style={{
                margin: "10px 20px 0", padding: "10px 12px",
                border: "1px solid #E4E7EC", borderRadius: 10,
                display: "flex", alignItems: "center", gap: 10,
              }}>
                <span aria-hidden="true" style={{
                  width: 30, height: 30, borderRadius: 999, flexShrink: 0,
                  display: "inline-flex", alignItems: "center", justifyContent: "center",
                  background: "#ECFDF3", border: "1px solid #BBF7D0", color: "#12A765",
                }}>
                  <CloudUpload size={15} />
                </span>
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#101828" }}>All responses saved</div>
                  <div style={{ fontSize: 11.5, color: "#667085", marginTop: 1 }}>
                    Submitting locks all questions from further edits.
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="max-sm:flex-wrap" style={{
                marginTop: 12, padding: "10px 16px 14px", borderTop: "1px solid #E4E7EC",
                display: "flex", justifyContent: "flex-end", gap: 8,
              }}>
                <button
                  type="button"
                  onClick={() => submitExercise()}
                  disabled={isSubmitting}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    height: 36, padding: "0 16px", borderRadius: 8,
                    border: "none", background: isSubmitting ? "#94A3B8" : "#FF641A", color: "#fff",
                    fontSize: 12.5, fontWeight: 700, fontFamily: FONT,
                    cursor: isSubmitting ? "not-allowed" : "pointer",
                  }}
                >
                  {isSubmitting && <Loader2 size={13} className="animate-spin" />}
                  {isSubmitting ? "Finishing…" : `Finish ${finishNoun}`}
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {pendingNavLevel !== null && (
        <div style={{ position: "fixed", inset: 0, zIndex: 99999, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: "28px 32px", width: 360, maxWidth: "calc(100vw - 32px)", maxHeight: "90dvh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.35)", border: "1px solid #e5e7eb" }}>
            <p style={{ fontSize: 16, fontWeight: 700, color: "#111827", marginBottom: 8 }}>Leave Exercise?</p>
            <p style={{ fontSize: 13, color: "#6b7280", marginBottom: 24, lineHeight: 1.6 }}>Your progress is auto-saved as a draft, but you may want to submit first.</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button onClick={() => setPendingNavLevel(null)} style={{ fontSize: 13, fontWeight: 700, padding: "11px 16px", borderRadius: 8, border: "none", background: "#111827", color: "#fff", cursor: "pointer" }}>Stay in Exercise</button>
              <button onClick={() => { onNavigateToBreadcrumb?.(pendingNavLevel); setPendingNavLevel(null) }} style={{ fontSize: 13, fontWeight: 500, padding: "10px 16px", borderRadius: 8, border: "1px solid #d1d5db", background: "none", color: "#6b7280", cursor: "pointer" }}>Leave</button>
            </div>
          </div>
        </div>
      )}

      {exData && (
        <ExerciseInfoModals exercise={exData} showDetailsModal={showDetailsModal} setShowDetailsModal={setShowDetailsModal} showOverviewModal={showOverviewModal} setShowOverviewModal={setShowOverviewModal} solvedQuestions={solvedQuestions} />
      )}

      {/* Execution visualizer (PythonTutor-style, streamed trace): Python in
          the browser, the other languages on the compiler service. */}
      {showVisualizer && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) closeVisualizer() }}
          style={{ position: "fixed", inset: 0, zIndex: 500, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "rgba(15,23,42,0.55)", backdropFilter: "blur(3px)" }}
        >
          <div style={{ width: "min(1280px, 97vw)", height: "min(860px, 94dvh)", background: "#fff", borderRadius: 12, overflow: "hidden", boxShadow: "0 24px 60px rgba(0,0,0,0.3)", display: "flex", flexDirection: "column" }}>
            {vizLoading && vizSteps.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full gap-3">
                <Loader2 className="w-7 h-7 animate-spin" style={{ color: "#4338ca" }} />
                <div className="text-sm text-gray-600">
                  {vizEngine === "browser"
                    ? "Starting Python… (first run downloads Pyodide)"
                    : vizQueuePos
                      ? `All ${vizLabel} runners are busy: you are #${vizQueuePos} in the queue…`
                      : `Compiling and starting your ${vizLabel} program…`}
                </div>
                <button onClick={closeVisualizer} className="text-xs text-gray-400 hover:text-gray-600 underline">Cancel</button>
              </div>
            ) : (
              <TraceVisualizer
                source={vizSource}
                steps={vizSteps}
                complete={vizComplete}
                building={vizRunning}
                truncated={vizTruncated}
                awaitingInput={vizAwait}
                inputPrompt={vizPrompt}
                inputs={vizInputs}
                onSubmitInput={submitVizInput}
                onClose={closeVisualizer}
                {...(vizEngine === "server" ? { title: `${vizLabel} Execution Visualizer`, languageLabel: vizLabel } : {})}
              />
            )}
          </div>
        </div>
      )}

      {/* Run tests / Submit results — overview, then Test case | Status rows
          that open to each case's detail. */}
      <TestResultsDrawer
        open={resultsOpen && (!isManualEval || !!aiReview)}
        onClose={() => setResultsOpen(false)}
        state={isManualEval ? null : testResult}
        aiReview={aiReview}
        onRetryAiReview={() => void startAiReview()}
        view={resultsView}
        onViewChange={setResultsView}
        onRetry={() => { if (lastEvaluationWasPreview.current) void runTestCases(); else void submitQuestion({ force: true }) }}
        isSubmitting={isSubmittingQuestion || isRunningTestCases}
        showScore={isGradedExercise}
      />

      {/* Submit → "Evaluate your code with AI?" */}
      <AiReviewPrompt
        open={aiPromptOpen}
        onClose={() => setAiPromptOpen(false)}
        onSubmitOnly={() => {
          setAiPromptOpen(false)
          // An earlier review was of earlier code.
          aiReviewsByQuestion.current.delete(shownQuestionId.current)
          setAiReview(null)
          setResultsView("tests")
          void submitQuestion()
        }}
        onSubmitWithAi={() => {
          setAiPromptOpen(false)
          void startAiReview()
          void submitQuestion()
        }}
      />
    </div>
  )
}
