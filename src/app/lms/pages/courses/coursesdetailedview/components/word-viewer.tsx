"use client"

import React, { useState, useEffect, useRef, useCallback } from "react"
import {
  X, Download, FileText,
  Sparkles, MessageCircle,
  BookOpen, RefreshCw, ExternalLink, AlertCircle,
} from "lucide-react"
import NotesPanel from "./notes-panel"
import SummaryChat from "./summary-chat"
import AIChat from "./ai-chat"
import ViewerBar, { BarButton, type ViewerPager } from "./ViewerBar"
import { API_ORIGIN } from '@/lib/apiBase'
import { getToken } from "@/lib/session"
import { fetchFileMcqs } from "../../components/fileMcqList"
import FileMCQAnnotationForm from "../../../../component/FileMCQAnnotationForm"
import { TEACHER_TOOLS_CSS, TeacherModeBadge, SlideMenu, CornerBadges, type SlideMenuState } from "./TeacherSlideTools"
import { StrictChip, StrictSwitch, classPlace, closedPlace, strictCloseAsk, strictDownload, strictEndTitle, strictPagerTitle, useStayWithClass, useStrictClass, useStrictLimit, useStrictNotice } from "./strictMode"
import { PrivateHelp, type HelpKind } from "./privateHelp"
import { LivePollWindow, pollQuestionsOf } from "./livePoll"
import { useSlidePolls } from "./slidePolls"
import { ALL_POLLS, type PollKind } from "./poll/pollKinds"
import FileReport from "./file-report/FileReport"
import LiveMcq, { useClassQuiz, useQuizAnswers } from "./file-report/LiveMcq"
import { useSlideExercises, type SlideExercise, type ConfiguredLanguages } from "./slide-exercise/slideExercises"
import ManageSlideExercise from "./slide-exercise/ManageSlideExercise"
import SlideExercisePopup from "./slide-exercise/SlideExercisePopup"
import MCQDisplayOverlay from "./MCQDisplayOverlay"
import type { FileMcqAnswer } from "./quiz/quizModel"

// ─── STYLES ───────────────────────────────────────────────────────────────────
const GLOBAL_STYLES = `
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes slideUp {
    from { opacity:0; transform:translateY(14px) scale(0.97); }
    to   { opacity:1; transform:translateY(0)    scale(1);    }
  }
  @keyframes fadeIn { from{opacity:0} to{opacity:1} }

  .wv-resize-handle {
    width: 10px; flex-shrink: 0; cursor: col-resize;
    display: flex; align-items: center; justify-content: center;
    border-radius: 6px; transition: background 0.15s;
    position: relative; z-index: 10;
  }
  .wv-resize-handle::after {
    content: ''; display: block; width: 2px; height: 48px;
    border-radius: 2px; background: rgba(0,0,0,0.1); transition: all 0.15s;
  }
  .wv-resize-handle:hover { background: rgba(124,58,237,0.06); }
  .wv-resize-handle:hover::after, .wv-resize-handle.dragging::after {
    width: 3px; height: 56px; background: #7C3AED;
    box-shadow: 0 0 8px rgba(124,58,237,0.35);
  }
  .wv-resize-handle-blue:hover { background: rgba(251,146,60,0.06); }
  .wv-resize-handle-blue::after { background: rgba(0,0,0,0.1); }
  .wv-resize-handle-blue:hover::after, .wv-resize-handle-blue.dragging::after {
    width: 3px; height: 56px; background: #FB923C;
    box-shadow: 0 0 8px rgba(251,146,60,0.35);
  }

  .wv-toolbar-btn {
    display: flex; align-items: center; gap: 5px;
    padding: 6px 11px; border-radius: 9px; border: none; cursor: pointer;
    font-size: 12px; font-weight: 600; transition: all 0.15s;
    background: white; color: #4B5563;
    box-shadow: 0 1px 2px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.06);
    white-space: nowrap;
  }
  .wv-toolbar-btn:hover { background: #F9FAFB; box-shadow: 0 2px 6px rgba(0,0,0,0.1), 0 0 0 1px rgba(0,0,0,0.07); }
  .wv-toolbar-btn:active { transform: scale(0.97); }
  .wv-toolbar-btn.active-purple {
    background: linear-gradient(135deg,#7C3AED 0%,#6366F1 100%); color: white;
    box-shadow: 0 3px 10px rgba(124,58,237,0.4), 0 0 0 1px rgba(124,58,237,0.2);
  }
  .wv-toolbar-btn.active-blue {
    background: linear-gradient(135deg,#F97316 0%,#FB923C 100%); color: white;
    box-shadow: 0 3px 10px rgba(251,146,60,0.4), 0 0 0 1px rgba(251,146,60,0.2);
  }
  .wv-toolbar-btn.icon-only { padding: 6px 9px; }

  .wv-panel-card {
    display: flex; flex-direction: column; overflow: hidden;
    background: white; border-radius: 14px; min-width: 0;
    box-shadow: 0 2px 16px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.05);
    animation: fadeIn 0.2s ease;
  }
  .wv-panel-header-purple {
    background: #ffffff; border-bottom: 1px solid rgba(0,0,0,0.08);
  }
  .wv-panel-header-blue {
    background: linear-gradient(135deg,#FFF7ED 0%,#FFEDD5 100%);
    border-bottom: 1px solid rgba(251,146,60,0.12);
  }
  .wv-panel-header-neutral {
    background: linear-gradient(135deg,#FAFBFC 0%,#F3F4F6 100%);
    border-bottom: 1px solid rgba(0,0,0,0.06);
  }

  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.65} }

  .wv-page-input {
    width: 42px;
    text-align: center;
    border: 1.5px solid #E5E7EB;
    border-radius: 7px;
    font-size: 13px;
    font-weight: 700;
    color: #111827;
    padding: 3px 5px;
    outline: none;
    transition: border-color 0.15s;
    background: white;
  }
  .wv-page-input:focus { border-color: #F97316; box-shadow: 0 0 0 3px rgba(249,115,22,0.12); }

  /* Responsive: below lg the AI / Notes side panels float over the document
     instead of squeezing it; desktop keeps the 3-panel split. */
  @media (max-width: 1023px) {
    .wv-panels-row { position: relative; }
    .wv-panels-row > .wv-resize-handle { display: none !important; }
    .wv-panels-row > .wv-side-panel { position: absolute !important; inset: 10px; z-index: 40; flex: none !important; }
  }
  @media (max-width: 640px) {
    .wv-topbar .wv-toolbar-btn { font-size: 0 !important; gap: 0 !important; padding: 8px 9px !important; }
    .wv-topbar .wv-engine-badge { display: none !important; }
    .wv-topbar .wv-crumbs > button, .wv-topbar .wv-crumbs > svg { display: none; }
    .wv-topbar .wv-crumbs > span { flex-shrink: 1 !important; min-width: 0; }
  }
`

// ─── HELPERS ──────────────────────────────────────────────────────────────────
// Microsoft's viewer in a new tab — the way out when a document can't be shown
// here. (Framed, it is blocked on these pages: they send COEP.)
const officeViewUrl = (url: string) =>
  `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(url)}`

const safeDownloadName = (name: string) => name.replace(/\.ocx$/i, ".docx")

// pdf.js — the same build the PDF viewer loads (pdf-viewer.tsx), shared on window.
const PDFJS_BASE = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174"
let pdfJsLoading: Promise<any> | null = null
function loadPdfJs(): Promise<any> {
  const ready = (lib: any) => { lib.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}/pdf.worker.min.js`; return lib }
  const w = window as any
  if (w.pdfjsLib) return Promise.resolve(ready(w.pdfjsLib))
  if (!pdfJsLoading) {
    pdfJsLoading = new Promise((resolve, reject) => {
      const s = document.createElement("script")
      s.src = `${PDFJS_BASE}/pdf.min.js`
      s.onload = () => resolve(ready((window as any).pdfjsLib))
      s.onerror = () => { pdfJsLoading = null; reject(new Error("The page viewer could not be loaded. Check the connection and try again.")) }
      document.head.appendChild(s)
    })
  }
  return pdfJsLoading
}

// The Word file as one PDF, made once on the server (POST /api/doc/pdf, as
// Kalvi does) — uploading starts it, so it is usually ready. The server holds
// each ask up to 20 s and answers 202 while it's still being made: ask again.
const docPdfCache = new Map<string, string>()
async function fetchDocPdf(fileUrl: string, isCancelled: () => boolean): Promise<string> {
  const known = docPdfCache.get(fileUrl)
  if (known) return known
  const started = Date.now()
  let hiccups = 0
  while (!isCancelled()) {
    let res: Response | null = null
    try {
      res = await fetch(`${API_ORIGIN}/api/doc/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: fileUrl }),
      })
    } catch { res = null }
    // No answer, or the proxy's 502–504: try a couple more times.
    if (!res || (res.status >= 502 && res.status <= 504)) {
      if (++hiccups >= 3) throw new Error("Could not reach the server. Check the connection and try again.")
      await new Promise(r => setTimeout(r, 1500))
      continue
    }
    const data = await res.json().catch(() => ({} as any))
    if (res.ok && data.success && data.pdfUrl) { docPdfCache.set(fileUrl, data.pdfUrl); return data.pdfUrl }
    if (res.status === 202 || data.pending) {
      if (Date.now() - started > 6 * 60_000) throw new Error("This document is still being prepared. Try again in a minute.")
      continue
    }
    throw new Error(data.error || `Could not prepare this document (HTTP ${res.status}).`)
  }
  throw new Error("cancelled")
}

// ─── LAYOUT CONSTANTS ─────────────────────────────────────────────────────────
const DOC_MIN_FLEX = 35
const SIDE_MIN_FLEX = 18
const GAP = 10

// ─── PROPS ────────────────────────────────────────────────────────────────────
interface WordViewerProps {
  isOpen?: boolean
  fileUrl: string
  fileName: string
  fileId?: string
  entityType?: string
  entityId?: string
  // Where the file sits (the keys its MCQs and exercises are found by)
  tabType?: string
  subcategory?: string
  folderPath?: string[]
  apiBaseUrl?: string
  courseId?: string
  // The file's MCQs as the page's resource list carries them; each pops up
  // on its page (pageNumber) the first time a student reaches it
  initialMcqs?: any[]
  // Trainer view (Course Resources): the same viewer with a "Teacher Mode"
  // badge — right-click a page to add / edit its MCQs and its exercise.
  teacherMode?: boolean
  // Course Setup › Resource Type › Word › MCQ (on unless turned off) / Exercise
  mcqEnabled?: boolean
  exerciseEnabled?: boolean
  // … › Poll: the kinds the trainer can create. None: no polls
  pollKinds?: PollKind[]
  // Trainer: the node's languages (Course Structure skills) — which question
  // forms an exercise may use
  configuredLanguages?: ConfiguredLanguages | null
  aiChatEnabled?: boolean
  aiSummaryEnabled?: boolean
  notesEnabled?: boolean
  hierarchy?: string[]
  currentItemTitle?: string
  onClose: () => void
  onNotesClick?: () => void
  showNotesPanel?: boolean
  onNotesStateChange?: (isOpen: boolean) => void
  onBreadcrumbNavigate?: (crumb: string, index: number) => void
  // Shown as a Download button only when passed — the page passes it just
  // for a file whose Allow Download is on.
  onDownload?: () => void
  // Course Setup › Resource Type › Word › Strict mode: in class students can't
  // go past the trainer's page; the trainer gets the switch (strictMode.tsx)
  strictMode?: boolean
  // Course Setup › Resource Type › Word › Private help: Raise hand for the
  // students, the list of hands for the trainer (privateHelp.tsx)
  helpKind?: HelpKind | null
}

// ─── PANEL HEADER ─────────────────────────────────────────────────────────────
function PanelHeader({
  children, bgClass, onClose,
}: {
  children: React.ReactNode
  bgClass: string
  onClose?: () => void
}) {
  return (
    <div
      className={`wv-panel-header ${bgClass}`}
      style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 14px", flexShrink:0, borderRadius:"14px 14px 0 0" }}
    >
      {children}
      {onClose && (
        <button
          onClick={onClose}
          style={{ background:"none", border:"none", cursor:"pointer", color:"#9ca3af", display:"flex", padding:5, borderRadius:7, transition:"all 0.15s" }}
          onMouseEnter={e => { (e.currentTarget.style.background="#f3f4f6"); (e.currentTarget.style.color="#6b7280") }}
          onMouseLeave={e => { (e.currentTarget.style.background="none"); (e.currentTarget.style.color="#9ca3af") }}
        >
          <X size={13} />
        </button>
      )}
    </div>
  )
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
export default function WordViewer({
  onDownload,
  fileUrl, fileName, onClose,
  aiChatEnabled = true, aiSummaryEnabled = true, notesEnabled = true,
  hierarchy = [], currentItemTitle = "",
  onNotesClick, showNotesPanel, onNotesStateChange,
  onBreadcrumbNavigate,
  fileId, entityType, entityId, tabType, subcategory, folderPath,
  apiBaseUrl = API_ORIGIN, courseId,
  initialMcqs, teacherMode = false, mcqEnabled = true, exerciseEnabled = false, pollKinds = ALL_POLLS,
  configuredLanguages = null, strictMode = false, helpKind,
}: WordViewerProps) {

  // ── The document: its PDF (made once on the server), a page at a time on a canvas
  const [pdfDoc, setPdfDoc] = useState<any>(null)
  const [preparing, setPreparing] = useState(true)
  const [slowPrepare, setSlowPrepare] = useState(false)
  const [prepareError, setPrepareError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [pageScale, setPageScale] = useState(1)
  const [pageRendered, setPageRendered] = useState(false)
  const [renderError, setRenderError] = useState(false)
  const [renderTry, setRenderTry] = useState(0)
  const [stageWidth, setStageWidth] = useState(0)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const drawnPageRef = useRef(0)
  const pdfReady = !!pdfDoc
  const totalPages: number = pdfDoc?.numPages || 0

  // ── Strict mode: a student is on the class's page (null = free)
  const strictFile = { courseId, fileId, kind: "word" as const }
  // The page whose Live MCQ window is open (trainer)
  const [liveMcqAt, setLiveMcqAt] = useState<number | null>(null)
  const strictClass = useStrictClass({ ...strictFile, enabled: strictMode && teacherMode }, pdfReady ? currentPage : null, false, liveMcqAt === currentPage)
  const hold = useStrictLimit({ ...strictFile, enabled: strictMode && !teacherMode })
  const classAt = classPlace(hold)
  const limit = classAt !== null && totalPages ? Math.min(classAt, totalPages) : null
  // Between classes: up to the page the trainer closed the file at
  const end = closedPlace(hold, totalPages)
  const lastPage = limit ?? Math.min(totalPages, end ?? totalPages)
  const [strictNotice, showStrictNotice] = useStrictNotice(end !== null ? strictEndTitle("word", end) : strictPagerTitle("word"))

  const [isFullscreen, setIsFullscreen] = useState(false)

  // ── Panel state
  const [aiOpen, setAiOpen] = useState(false)
  const [aiTab, setAiTab] = useState<"chat" | "summary">("chat")
  const [notesOpen, setNotesOpen] = useState(false)
  const [shouldLoadSavedNote, setShouldLoadSavedNote] = useState(false)

  // ── Flex values
  const [aiFlex, setAiFlex] = useState(30)
  const [notesFlex, setNotesFlex] = useState(30)

  // ── Drag state
  const draggingRef = useRef<"left" | "right" | null>(null)
  const dragStartXRef = useRef(0)
  const dragStartFlexesRef = useRef<{ ai: number; notes: number }>({ ai: 30, notes: 30 })
  const [draggingHandle, setDraggingHandle] = useState<"left" | "right" | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)
  const panelsRowRef = useRef<HTMLDivElement>(null)

  const downloadName = safeDownloadName(fileName)
  const showAIButton = aiChatEnabled || aiSummaryEnabled

  // ── Open the document: its PDF from the server, then pdf.js
  useEffect(() => {
    if (!fileUrl) return
    let cancelled = false
    let loadingTask: any = null
    setPdfDoc(null); setPreparing(true); setSlowPrepare(false); setPrepareError(null)
    setCurrentPage(1); setPageRendered(false); setRenderError(false)
    drawnPageRef.current = 0
    // Most files are ready (made when uploaded) — say more only if this one isn't.
    const slow = setTimeout(() => { if (!cancelled) setSlowPrepare(true) }, 4000)

    ;(async () => {
      try {
        const [pdfUrl, lib] = await Promise.all([fetchDocPdf(fileUrl, () => cancelled), loadPdfJs()])
        if (cancelled) return
        loadingTask = lib.getDocument({ url: pdfUrl, withCredentials: false })
        const doc = await loadingTask.promise
        if (cancelled) return
        setPdfDoc(doc)
      } catch (err: any) {
        if (!cancelled) setPrepareError(err?.message || "This document could not be shown.")
      } finally {
        clearTimeout(slow)
        if (!cancelled) setPreparing(false)
      }
    })()

    // Destroying the loading task frees the document too (pdf.js).
    return () => { cancelled = true; clearTimeout(slow); try { loadingTask?.destroy() } catch {} }
  }, [fileUrl, retryCount])

  // ── The stage's width: a page fits it (as Kalvi), and zoom goes from there
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const read = () => setStageWidth(el.clientWidth)
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // ── Ready: the stage takes the focus, so ↑ ↓ scroll the page
  useEffect(() => { if (pdfDoc) stageRef.current?.focus({ preventScroll: true }) }, [pdfDoc])

  // ── Draw the page on show. Drawn off screen, then copied over, so turning a
  // page never flashes white (as Kalvi). Sharp on a high-density screen,
  // without a canvas too large for a phone's memory.
  useEffect(() => {
    if (!pdfDoc || stageWidth <= 0) return
    let off = false
    let task: any = null
    setRenderError(false)
    ;(async () => {
      try {
        const page = await pdfDoc.getPage(currentPage)
        if (off) return
        const natural = page.getViewport({ scale: 1 })
        const margin = stageWidth < 640 ? 16 : 48
        const fit = Math.min((stageWidth - margin) / natural.width, isFullscreen ? 2 : 1.5)
        const scale = Math.max(0.1, fit) * pageScale
        const css = page.getViewport({ scale })
        const density = Math.min(window.devicePixelRatio || 1, 2, 4096 / css.width)
        const view = page.getViewport({ scale: scale * density })
        const back = document.createElement("canvas")
        back.width = Math.floor(view.width)
        back.height = Math.floor(view.height)
        const ctx = back.getContext("2d")
        if (!ctx) return
        task = page.render({ canvasContext: ctx, viewport: view })
        await task.promise
        const c = canvasRef.current
        if (off || !c) return
        c.width = back.width
        c.height = back.height
        c.style.width = `${Math.floor(css.width)}px`
        c.style.height = `${Math.floor(css.height)}px`
        c.getContext("2d")?.drawImage(back, 0, 0)
        // A page turned to starts at its top.
        if (drawnPageRef.current !== currentPage) {
          if (stageRef.current) stageRef.current.scrollTop = 0
          drawnPageRef.current = currentPage
        }
        setPageRendered(true)
        // Get the next page parsed while this one is read.
        if (currentPage < pdfDoc.numPages) pdfDoc.getPage(currentPage + 1).catch(() => {})
      } catch (e: any) {
        if (!off && e?.name !== "RenderingCancelledException") setRenderError(true)
      }
    })()
    return () => { off = true; try { task?.cancel() } catch {} }
  }, [pdfDoc, currentPage, pageScale, stageWidth, isFullscreen, renderTry])

  // ── Page navigation
  const goToPage = useCallback((n: number) => {
    if (limit !== null ? n !== limit : end !== null && n > end) return showStrictNotice()
    setCurrentPage(limit ?? Math.max(1, Math.min(lastPage || 1, n)))
  }, [lastPage, limit, end, showStrictNotice])
  const shownInClass = useStayWithClass(limit, currentPage, goToPage, end)

  const retryOpen = () => { docPdfCache.delete(fileUrl); setRetryCount(c => c + 1) }

  // ── MCQs and exercises on a page (as the PDF viewer has them)
  // Student: a page's quiz pops up after the page — when the student first
  // moves on from it (the answers are kept with the file's progress), then the
  // page's exercise opens in a small practice window; a blinking button on
  // the page opens it any time. Trainer (teacherMode): right-click a page → Add / Edit MCQ, Add /
  // Manage Exercise; blinking badges mark a page that has some.
  const getMcqPage = (q: any): number => {
    const raw = q?.pageNumber ?? q?.videoTimestamp ?? q?.timestamp ?? 0
    return typeof raw === "number" ? Math.round(raw) : parseInt(String(raw)) || 0
  }
  const mcqQuestions = React.useMemo(
    () => (mcqEnabled && !teacherMode && Array.isArray(initialMcqs) ? initialMcqs : []).filter((q: any) => q && q.isActive !== false),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fileId, fileUrl, mcqEnabled, teacherMode, initialMcqs?.length])
  const mcqPages = React.useMemo(() => new Set(mcqQuestions.map(getMcqPage).filter(p => p > 0)), [mcqQuestions])
  const [activeMcqGroup, setActiveMcqGroup] = useState<{ page: number; questions: any[] } | null>(null)
  const triggeredPages = useRef<Set<number>>(new Set())
  const highestPageRef = useRef(0)
  const folderKey = JSON.stringify(Array.isArray(folderPath) ? folderPath : [])
  const progressReady = !teacherMode && !!(fileId && entityType && entityId && tabType && subcategory)
  const [progressLoaded, setProgressLoaded] = useState(false)
  const authHeader = (): Record<string, string> => {
    const t = typeof window !== "undefined" ? getToken() : null
    return t ? { Authorization: `Bearer ${t}` } : {}
  }

  // Pages already answered (the file's progress) don't quiz again
  useEffect(() => {
    triggeredPages.current = new Set()
    if (!progressReady || !mcqQuestions.length) { setProgressLoaded(true); return }
    let off = false
    setProgressLoaded(false)
    const q = new URLSearchParams({ tabType: tabType || "", subcategory: subcategory || "", folderPath: folderKey, fileId: fileId || "" })
    fetch(`${apiBaseUrl}/student-file-progress/${entityType}/${entityId}?${q}`, { headers: authHeader() })
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (off || !json?.data) return
        const { highestPageReached, attemptedPages } = json.data
        if (highestPageReached) highestPageRef.current = Math.max(highestPageRef.current, Number(highestPageReached) || 0)
        if (Array.isArray(attemptedPages)) attemptedPages.forEach((p: any) => triggeredPages.current.add(Number(p)))
      })
      .catch(() => {})
      .finally(() => { if (!off) setProgressLoaded(true) })
    return () => { off = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressReady, fileId, entityId, folderKey, mcqQuestions.length])

  useEffect(() => { if (currentPage > highestPageRef.current) highestPageRef.current = currentPage }, [currentPage])

  // A finished quiz: its answers go with the file's progress (as PDF's do)
  const quiz = useQuizAnswers<FileMcqAnswer>(async extra => {
    if (!progressReady) return true
    try {
      const res = await fetch(`${apiBaseUrl}/student-file-progress/${entityType}/${entityId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({
          tabType, subcategory, folderPath: JSON.parse(folderKey), fileId, fileName,
          highestPageReached: highestPageRef.current, totalPages, courseId,
          ...extra,
        }),
      })
      return res.ok
    } catch { return false }
  })

  // Trainer: the file's saved MCQs come from the server, reloaded after each
  // edit so Edit / Delete get the saved _ids.
  const [teacherMcqs, setTeacherMcqs] = useState<any[]>([])
  const reloadTeacherMcqs = useCallback(async () => {
    if (!teacherMode) return
    const qs = await fetchFileMcqs({ apiBaseUrl, entityType: entityType || "", entityId: entityId || "", tabType: tabType || "", subcategory: subcategory || "", folderPath: JSON.parse(folderKey), fileId: fileId || "" })
    if (qs) setTeacherMcqs(qs)
  }, [teacherMode, apiBaseUrl, entityType, entityId, tabType, subcategory, folderKey, fileId])
  useEffect(() => { reloadTeacherMcqs() }, [reloadTeacherMcqs])
  const teacherMcqsOn = (page: number) => teacherMcqs.filter(q => getMcqPage(q) === page)
  const [slideMenu, setSlideMenu] = useState<SlideMenuState | null>(null)
  const [mcqEditPage, setMcqEditPage] = useState<number | null>(null)

  // Page exercises
  const exTarget = {
    apiBaseUrl, entityType: entityType || "", entityId: entityId || "", tabType: tabType || "",
    subcategory: subcategory || "", folderPath: JSON.parse(folderKey) as string[], fileId: fileId || "", fileName,
    fileType: "word" as const, courseId,
  }
  const { byPosition: exercisesBy, reload: reloadExercises } = useSlideExercises(exTarget, exerciseEnabled && !!fileId && !!entityId)
  const exerciseOn = (page: number) => exercisesBy.get(page)
  const [exerciseEditPage, setExerciseEditPage] = useState<number | null>(null)
  const [openExercise, setOpenExercise] = useState<SlideExercise | null>(null)
  const shownExercises = useRef<Set<number>>(new Set())
  const canAnnotate = teacherMode && !!fileId && !!entityId && (pollKinds.length > 0 || mcqEnabled || exerciseEnabled)
  // ── The page's poll (Create Poll): the trainer's poll window (livePoll.tsx)
  // opens on going on from the page, or from its Live poll badge. Students get
  // nothing of it here; the MCQs are theirs.
  const pollOn = teacherMode && pollKinds.length > 0
  const { pollsOn, save: savePoll } = useSlidePolls(exTarget, pollOn)
  const [pollEditAt, setPollEditAt] = useState<number | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [pollAt, setPollAt] = useState<number | null>(null)
  const polledPages = useRef<Set<number>>(new Set())
  const pollThenNext = useRef<number | null>(null)
  const pollDue = (p: number) => pollsOn(p).length > 0 && !polledPages.current.has(p)
  const openPoll = (p: number, thenNext = false) => {
    polledPages.current.add(p)
    pollThenNext.current = thenNext ? p : null
    setPollAt(p)
  }
  // Something is open over the pages: the keys don't turn pages under it
  const overlayOpen = !!slideMenu || mcqEditPage !== null || exerciseEditPage !== null || !!openExercise || !!activeMcqGroup || pollAt !== null || pollEditAt !== null || reportOpen || liveMcqAt !== null
  const openPageMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    if (!canAnnotate || !pdfReady) return
    setSlideMenu({ x: e.clientX, y: e.clientY, position: currentPage })
  }

  // Student: AFTER a page, not when it appears — its quiz first, then its
  // exercise (once each). Next (the button or the keys) on a page whose quiz /
  // exercise still waits opens them first, then moves on when they close;
  // moving on another way opens them over the next page. On the last page
  // Next stays on while they wait. In a strict-mode class they open when the
  // trainer moves on; only on the last page, where the trainer can't, Next does.
  const pagePending = (p: number) =>
    (mcqPages.has(p) && !triggeredPages.current.has(p)) ||
    (exerciseEnabled && !!exercisesBy.get(p) && !shownExercises.current.has(p))
  const [duePages, setDuePages] = useState<number[]>([])
  const queuePage = (p: number) => setDuePages(d => (d.includes(p) ? d : [...d, p]))
  const advanceAfter = useRef<number | null>(null)
  const pageWaiting = !teacherMode && pdfReady && progressLoaded && totalPages > 0 && pagePending(currentPage) && (limit === null || currentPage >= totalPages)
  const nextPage = () => {
    // The trainer: the page's live poll first
    if (pollDue(currentPage)) openPoll(currentPage, true)
    else if (pageWaiting) {
      advanceAfter.current = currentPage
      queuePage(currentPage)
    } else goToPage(currentPage + 1)
  }
  // The keys use the newest (the class switch, the page's MCQs may change)
  const nextPageRef = useRef(nextPage)
  nextPageRef.current = nextPage
  const lastPageRef = useRef(currentPage)
  useEffect(() => {
    const from = lastPageRef.current
    lastPageRef.current = currentPage
    if (!teacherMode && currentPage > from && pagePending(from) && shownInClass(from)) queuePage(from)
    // The trainer went on another way (the page box): the poll of the page left
    if (teacherMode && currentPage === from + 1 && pollDue(from)) openPoll(from)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, teacherMode])
  const closePoll = () => {
    const p = pollAt
    setPollAt(null)
    if (p !== null && pollThenNext.current === p && currentPage === p) goToPage(p + 1)
    pollThenNext.current = null
  }
  useEffect(() => {
    if (teacherMode || !progressLoaded || !duePages.length || activeMcqGroup || openExercise) return
    const p = duePages[0]
    if (mcqPages.has(p) && !triggeredPages.current.has(p)) {
      triggeredPages.current.add(p)
      setActiveMcqGroup({ page: p, questions: mcqQuestions.filter(q => getMcqPage(q) === p) })
      return
    }
    const ex = exerciseEnabled ? exercisesBy.get(p) : undefined
    if (ex && !shownExercises.current.has(p)) {
      shownExercises.current.add(p)
      setOpenExercise(ex)
      return
    }
    setDuePages(d => d.slice(1))
    // Done with the page Next was pressed on: now go on to the next one
    if (advanceAfter.current === p) {
      advanceAfter.current = null
      if (currentPage === p && p < lastPage) goToPage(p + 1)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherMode, progressLoaded, duePages, mcqPages, exercisesBy, exerciseEnabled, activeMcqGroup, openExercise])

  // In a strict-mode class: the trainer opened this page's Live MCQ window
  useClassQuiz({
    place: teacherMode || !mcqEnabled || hold?.quiz !== currentPage ? null : hold.quiz,
    busy: !!activeMcqGroup || !!openExercise,
    done: triggeredPages,
    load: async s => (await fetchFileMcqs({ apiBaseUrl, entityType: entityType || "", entityId: entityId || "", tabType: tabType || "", subcategory: subcategory || "", folderPath: JSON.parse(folderKey), fileId: fileId || "" }) || mcqQuestions).filter((q: any) => q.isActive !== false && getMcqPage(q) === s),
    ask: (s, questions) => setActiveMcqGroup({ page: s, questions }),
  })

  // ── Show notes panel from outside
  useEffect(() => { if (showNotesPanel) setNotesOpen(true) }, [showNotesPanel])

  // ── Notes event listener
  useEffect(() => {
    const handle = () => {
      setNotesOpen(true); setAiOpen(false)
      onNotesStateChange?.(true)
      const saved = localStorage.getItem("lastCreatedNote")
      if (saved) { setShouldLoadSavedNote(true); setTimeout(() => setShouldLoadSavedNote(false), 500) }
    }
    window.addEventListener("force-open-notes-in-viewer", handle)
    return () => window.removeEventListener("force-open-notes-in-viewer", handle)
  }, [onNotesStateChange])

  // ── Fullscreen events
  useEffect(() => {
    const fn = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", fn)
    return () => document.removeEventListener("fullscreenchange", fn)
  }, [])

  // ── Keyboard: → PageDown next page, ← PageUp back (↑ ↓ scroll the page, as
  // Kalvi), F full view. Not while typing (the page box, notes, AI chat).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (overlayOpen) return
      const t = e.target as HTMLElement
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return
      if (pdfReady && (e.key === "ArrowRight" || e.key === "PageDown")) {
        e.preventDefault()
        nextPageRef.current()
      }
      if (pdfReady && (e.key === "ArrowLeft"  || e.key === "PageUp"))   { e.preventDefault(); goToPage(currentPage - 1) }
      if (e.key === "f" || e.key === "F") { e.preventDefault(); handleFullscreen() }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfReady, currentPage, goToPage, isFullscreen, overlayOpen, pageWaiting])

  // ── Compute panel layout
  const computeLayout = useCallback(() => {
    const ai = aiOpen ? aiFlex : 0
    const notes = notesOpen ? notesFlex : 0
    const rawDoc = 100 - ai - notes
    const docFlex = Math.max(DOC_MIN_FLEX, rawDoc)
    if (rawDoc < DOC_MIN_FLEX && (ai > 0 || notes > 0)) {
      const available = 100 - DOC_MIN_FLEX
      const sideTotal = ai + notes
      const s = sideTotal > 0 ? available / sideTotal : 1
      return { docFlex, aiFlexActual: ai * s, notesFlexActual: notes * s }
    }
    return { docFlex, aiFlexActual: ai, notesFlexActual: notes }
  }, [aiOpen, aiFlex, notesOpen, notesFlex])

  // ── Resize drag
  const startDrag = useCallback((side: "left" | "right", e: React.MouseEvent) => {
    e.preventDefault()
    draggingRef.current = side
    dragStartXRef.current = e.clientX
    dragStartFlexesRef.current = { ai: aiFlex, notes: notesFlex }
    setDraggingHandle(side)
    document.body.style.cursor = "col-resize"
    document.body.style.userSelect = "none"
  }, [aiFlex, notesFlex])

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current || !panelsRowRef.current) return
      const totalW = panelsRowRef.current.offsetWidth
      const dx = e.clientX - dragStartXRef.current
      const { ai, notes } = dragStartFlexesRef.current
      const dFlex = (dx / totalW) * 100
      if (draggingRef.current === "left" && aiOpen) {
        const maxAi = 100 - (notesOpen ? Math.max(SIDE_MIN_FLEX, notes) : 0) - DOC_MIN_FLEX
        setAiFlex(Math.max(SIDE_MIN_FLEX, Math.min(maxAi, ai + dFlex)))
      }
      if (draggingRef.current === "right" && notesOpen) {
        const maxNotes = 100 - (aiOpen ? Math.max(SIDE_MIN_FLEX, ai) : 0) - DOC_MIN_FLEX
        setNotesFlex(Math.max(SIDE_MIN_FLEX, Math.min(maxNotes, notes - dFlex)))
      }
    }
    const onUp = () => {
      if (!draggingRef.current) return
      draggingRef.current = null
      setDraggingHandle(null)
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }
    document.addEventListener("mousemove", onMove)
    document.addEventListener("mouseup", onUp)
    return () => { document.removeEventListener("mousemove", onMove); document.removeEventListener("mouseup", onUp) }
  }, [aiOpen, notesOpen, aiFlex, notesFlex])

  const handleFullscreen = async () => {
    if (!containerRef.current) return
    try {
      if (!isFullscreen) await containerRef.current.requestFullscreen()
      else await document.exitFullscreen()
    } catch {}
  }

  const handleClose = () => {
    setAiOpen(false); setNotesOpen(false)
    onNotesStateChange?.(false); onClose()
  }

  const handleAIToggle = () => setAiOpen(prev => !prev)
  const handleAITabChange = (tab: "chat" | "summary") => { setAiTab(tab); setAiOpen(true) }
  const handleNotesToggle = () => {
    const next = !notesOpen
    setNotesOpen(next); onNotesClick?.(); onNotesStateChange?.(next)
  }

  const { docFlex, aiFlexActual, notesFlexActual } = computeLayout()

  // ── The bar over the pages (ViewerBar, as Kalvi): ‹ Prev [n] of N Next ›, zoom.
  const closeAsk = strictCloseAsk(strictClass, "word", totalPages)
  const pager: ViewerPager | null = preparing || pdfReady ? {
    word: "Page",
    page: currentPage,
    total: totalPages,
    onPage: goToPage,
    onPrev: () => goToPage(currentPage - 1),
    // A waiting quiz / exercise first, then the next page
    onNext: nextPage,
    atStart: limit !== null || currentPage <= 1,
    atEnd: currentPage >= lastPage && !pageWaiting,
    nextTitle: limit !== null ? strictPagerTitle("word") : end !== null ? strictEndTitle("word", end) : undefined,
    prevTitle: limit !== null ? strictPagerTitle("word") : undefined,
    fixed: limit !== null,
    onLocked: showStrictNotice,
    disabled: !pdfReady,
    zoom: pdfReady ? {
      value: pageScale, min: 0.5, max: 3,
      onIn: () => setPageScale(s => Math.min(3, s + 0.25)),
      onOut: () => setPageScale(s => Math.max(0.5, s - 0.25)),
    } : undefined,
    chips: limit !== null ? <StrictChip limit={limit} kind="word" /> : end !== null ? <StrictChip limit={end} kind="word" closed /> : undefined,
  } : null

  // Still getting the document ready, or its first page isn't drawn yet.
  const waiting = !prepareError && (preparing || (pdfReady && !pageRendered && !renderError))

  return (
    <>
      <style>{GLOBAL_STYLES}</style>
      {(teacherMode || exerciseEnabled) && <style>{TEACHER_TOOLS_CSS}</style>}
      <div
        ref={containerRef}
        style={{
          position: "fixed", inset: 0,
          background: "#E2E5EA",
          display: "flex", flexDirection: "column",
          zIndex: isFullscreen ? 2000 : 1000,
          fontFamily: "'Poppins','Google Sans','Segoe UI',system-ui,sans-serif",
        }}
      >
        {/* ── TOP BAR (as Kalvi): where the file is, its name, ‹ Prev n of N Next ›,
            what to do with it. It stays in full view too. */}
        {strictNotice}
        <ViewerBar
          trail={hierarchy}
          title={fileName}
          pager={pager}
          onClose={() => { if (closeAsk) strictClass?.closing(); handleClose() }}
          confirmClose={!teacherMode}
          closeAsk={closeAsk}
          fullView={{ on: isFullscreen, onToggle: handleFullscreen }}
          actions={
            <>
              {teacherMode && <TeacherModeBadge word="page" pollEnabled={pollOn} mcqEnabled={mcqEnabled} exerciseEnabled={exerciseEnabled} />}
              <StrictSwitch strict={strictClass} kind="word" />
              <PrivateHelp teacher={teacherMode} kind={helpKind} courseId={courseId} fileId={fileId} nodeId={entityId} tabType={tabType} {...(pager ? { word: "page", place: currentPage } : {})} />
              {/* Download — only for a file whose Allow Download is on */}
              {onDownload && <BarButton icon={<Download size={14} />} label="Download" onClick={onDownload} iconOnly {...strictDownload(limit, end)} />}
              {showAIButton && <BarButton icon={<Sparkles size={14} />} label="AI Assistant" on={aiOpen} onClick={handleAIToggle} extra />}
              {notesEnabled && (
                <BarButton icon={<BookOpen size={14} />} label="Notes" on={notesOpen} onClick={handleNotesToggle}
                  title={notesOpen ? "Close notes" : "Your notes on this file"} />
              )}
            </>
          }
        />

        {/* ── THREE-PANEL ROW ────────────────────────────────────────────────── */}
        <div
          ref={panelsRowRef}
          className="wv-panels-row"
          style={{ flex:1, display:"flex", padding: isFullscreen ? 0 : GAP, gap:0, minHeight:0, overflow:"hidden", background: isFullscreen ? "#101114" : undefined }}
        >
          {/* ─── LEFT: AI Panel ─────────────────────────────────────────── */}
          {aiOpen && showAIButton && (
            <>
              <div className="wv-panel-card wv-side-panel" style={{ flex: aiFlexActual, transition:"flex 0.05s" }}>
                <PanelHeader bgClass="wv-panel-header-purple" onClose={handleAIToggle}>
                  <div style={{ display:"flex", alignItems:"center", gap:10, flex:1 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:7 }}>
                      <div style={{ width:28, height:28, borderRadius:"50%", background:"linear-gradient(135deg,#7C3AED,#6366F1)", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, boxShadow:"0 2px 8px rgba(124,58,237,0.28)" }}>
                        <Sparkles size={13} style={{ color:"white" }} />
                      </div>
                      <span style={{ fontSize:13, fontWeight:700, color:"#111827" }}>AI Assistant</span>
                    </div>
                    {aiChatEnabled && aiSummaryEnabled && (
                      <div style={{ display:"flex", background:"#f3f4f6", borderRadius:20, padding:"2px", gap:0, marginLeft:4 }}>
                        <button
                          onClick={() => handleAITabChange("chat")}
                          style={{ display:"flex", alignItems:"center", gap:4, padding:"4px 10px", borderRadius:20, border:"none", cursor:"pointer", fontSize:11, fontWeight:600, transition:"all 0.15s", background:aiTab==="chat"?"white":"transparent", color:aiTab==="chat"?"#111827":"#6b7280", boxShadow:aiTab==="chat"?"0 1px 3px rgba(0,0,0,0.12)":"none" }}
                        >
                          <MessageCircle size={10} /> Chat
                        </button>
                        <button
                          onClick={() => handleAITabChange("summary")}
                          style={{ display:"flex", alignItems:"center", gap:4, padding:"4px 10px", borderRadius:20, border:"none", cursor:"pointer", fontSize:11, fontWeight:600, transition:"all 0.15s", background:aiTab==="summary"?"white":"transparent", color:aiTab==="summary"?"#111827":"#6b7280", boxShadow:aiTab==="summary"?"0 1px 3px rgba(0,0,0,0.12)":"none" }}
                        >
                          <FileText size={10} /> Summary
                        </button>
                      </div>
                    )}
                    {aiChatEnabled && !aiSummaryEnabled && (
                      <span style={{ fontSize:11, fontWeight:500, color:"#6b7280", background:"#f3f4f6", padding:"3px 10px", borderRadius:20 }}>Chat</span>
                    )}
                    {!aiChatEnabled && aiSummaryEnabled && (
                      <span style={{ fontSize:11, fontWeight:500, color:"#6b7280", background:"#f3f4f6", padding:"3px 10px", borderRadius:20 }}>Summary</span>
                    )}
                  </div>
                </PanelHeader>

                <div style={{ flex:1, overflow:"hidden", position:"relative" }}>
                  {aiTab === "chat" && aiChatEnabled && (
                    <AIChat
                      isOpen={true} embedded onClose={handleAIToggle}
                      context={{ topicTitle: currentItemTitle || fileName, fileName, fileType:"docx", isDocumentView:true }}
                    />
                  )}
                  {aiTab === "summary" && aiSummaryEnabled && (
                    <SummaryChat
                      isOpen={true} embedded
                      onClose={() => { if (aiTab === "summary") setAiOpen(false) }}
                      context={{ topicTitle: currentItemTitle || fileName, fileName, fileType:"docx", isDocumentView:true, hierarchy: hierarchy.length > 0 ? hierarchy : [fileName] }}
                    />
                  )}
                </div>
              </div>

              {/* Left resize handle */}
              <div
                className={`wv-resize-handle${draggingHandle === "left" ? " dragging" : ""}`}
                onMouseDown={e => startDrag("left", e)}
                style={{ margin:`0 ${GAP / 2}px` }}
              />
            </>
          )}

          {/* ─── CENTER: the document, straight on the grey stage (as Kalvi) ─── */}
          <div style={{ flex: docFlex, minWidth:0, transition:"flex 0.05s", position:"relative", display:"flex", flexDirection:"column", overflow:"hidden" }}>

            {/* The stage: the page on show, as wide as fits (zoom from there). Up and
                down scroll it; its scroll bar's room is kept from the start, so the
                width the page fits doesn't change under it. */}
            <div
              ref={stageRef}
              tabIndex={-1}
              style={{ flex:1, overflow:"auto", position:"relative", minHeight:0, outline:"none", scrollbarGutter:"stable", background: isFullscreen ? "#101114" : "transparent" }}
            >
              {pdfReady && (
                <div style={{ display:"flex", justifyContent:"center", alignItems:"flex-start", width:"max-content", minWidth:"100%", minHeight:"100%", padding: isFullscreen ? "12px 0" : "8px 0 16px", boxSizing:"border-box" }}>
                  <div style={{ position:"relative" }} onContextMenu={openPageMenu}>
                    <canvas
                      ref={canvasRef}
                      role="img"
                      aria-label={`${fileName} — page ${currentPage} of ${totalPages}`}
                      style={{ display:"block", background:"white", borderRadius: isFullscreen ? 2 : 6, boxShadow: "0 6px 32px rgba(0,0,0,0.18)", visibility: pageRendered ? "visible" : "hidden" }}
                    />
                    {/* Blinking badges: the page has MCQs / an exercise (trainer),
                        or an exercise to reopen (student) */}
                    {pageRendered && (teacherMode ? (
                      <CornerBadges
                        top={10}
                        word="Page"
                        mcqCount={mcqEnabled ? teacherMcqsOn(currentPage).length : 0}
                        exerciseCount={exerciseEnabled && exerciseOn(currentPage) ? exerciseOn(currentPage)!.questions.length : null}
                        onMcq={() => setLiveMcqAt(currentPage)}
                        onExercise={() => setExerciseEditPage(currentPage)}
                        onPoll={() => openPoll(currentPage)}
                      pollCount={pollsOn(currentPage).length}
                        exerciseTitle="Manage this page's exercise"
                      />
                    ) : exerciseEnabled && exerciseOn(currentPage) ? (
                      <CornerBadges
                        top={10}
                        word="Page"
                        mcqCount={0}
                        exerciseCount={exerciseOn(currentPage)!.questions.length}
                        onMcq={() => {}}
                        onExercise={() => { shownExercises.current.add(currentPage); setOpenExercise(exerciseOn(currentPage)!) }}
                        exerciseTitle="Open this page's coding exercise"
                      />
                    ) : null)}
                  </div>
                </div>
              )}

              {/* Getting it ready — usually a moment: it was made when uploaded */}
              {waiting && (
                <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:14, textAlign:"center", padding:24 }}>
                  <div style={{ width:44, height:44, border:"4px solid rgba(249,115,22,0.15)", borderTopColor:"#F97316", borderRadius:"50%", animation:"spin 0.75s linear infinite" }} />
                  <p style={{ fontSize:14, fontWeight:700, color:"#1f2937", margin:0 }}>{preparing ? "Preparing document…" : "Opening page…"}</p>
                  {preparing && slowPrepare && (
                    <p style={{ fontSize:12, color:"#6b7280", margin:0, maxWidth:320, lineHeight:1.5 }}>
                      The first time this file is opened can take up to a minute. After that it opens straight away.
                    </p>
                  )}
                </div>
              )}

              {/* Couldn't get it ready */}
              {prepareError && (
                <div style={{ position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}>
                  <div style={{ textAlign:"center", maxWidth:420, background:"white", borderRadius:14, padding:"28px 24px", boxShadow:"0 2px 16px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.05)" }}>
                    <div style={{ width:56, height:56, borderRadius:16, background:"rgba(239,68,68,0.08)", border:"1.5px solid rgba(239,68,68,0.20)", display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 14px" }}>
                      <AlertCircle size={26} style={{ color:"#EF4444" }} />
                    </div>
                    <p style={{ fontSize:15, fontWeight:700, color:"#1f2937", margin:"0 0 6px" }}>This document can&apos;t be shown</p>
                    <p style={{ fontSize:12.5, color:"#6b7280", margin:"0 0 18px", lineHeight:1.55 }}>{prepareError}</p>
                    <div style={{ display:"flex", gap:8, justifyContent:"center", flexWrap:"wrap" }}>
                      <button onClick={retryOpen} style={{ display:"flex", alignItems:"center", gap:6, padding:"9px 16px", borderRadius:10, border:"none", background:"linear-gradient(135deg,#F97316,#FB923C)", color:"white", cursor:"pointer", fontSize:12.5, fontWeight:700 }}>
                        <RefreshCw size={13} /> Try again
                      </button>
                      <button onClick={() => window.open(officeViewUrl(fileUrl), "_blank", "noopener,noreferrer")} style={{ display:"flex", alignItems:"center", gap:6, padding:"9px 16px", borderRadius:10, border:"1.5px solid #E5E7EB", background:"#fff", color:"#374151", cursor:"pointer", fontSize:12.5, fontWeight:700 }}>
                        <ExternalLink size={13} /> Open in Office Online
                      </button>
                      {onDownload && (
                        <button onClick={onDownload} style={{ display:"flex", alignItems:"center", gap:6, padding:"9px 16px", borderRadius:10, border:"none", background:"#4B5563", color:"white", cursor:"pointer", fontSize:12.5, fontWeight:700 }}>
                          <Download size={13} /> Download
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* A page that wouldn't draw */}
              {renderError && pdfReady && (
                <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:12, padding:24, textAlign:"center" }}>
                  <FileText size={30} style={{ color:"#ef4444" }} />
                  <p style={{ fontSize:13, color:"#4b5563", margin:0 }}>Page {currentPage} could not be drawn.</p>
                  <button onClick={() => setRenderTry(t => t + 1)} style={{ display:"flex", alignItems:"center", gap:6, padding:"8px 14px", borderRadius:10, border:"1.5px solid #E5E7EB", background:"#fff", color:"#374151", cursor:"pointer", fontSize:12, fontWeight:700 }}>
                    <RefreshCw size={13} /> Try again
                  </button>
                </div>
              )}
            </div>

            {/* Student: the page's quiz */}
            {activeMcqGroup && (
              <MCQDisplayOverlay
                questions={activeMcqGroup.questions}
                label={`Page ${activeMcqGroup.page}`}
                back="Continue reading"
                onClose={() => setActiveMcqGroup(null)}
                onAnswer={a => quiz.onAnswer(activeMcqGroup.page, a)}
                onComplete={() => quiz.onDone(activeMcqGroup.page)}
              />
            )}

            {/* The trainer's live poll of the page */}
            {pollAt !== null && (
              <LivePollWindow
                fileId={fileId || ""}
                label={`Page ${pollAt}`}
                questions={pollQuestionsOf(pollsOn(pollAt), fileId || "", pollAt)}
                onClose={closePoll}
              />
            )}
          </div>

          {/* ─── RIGHT: Notes Panel ─────────────────────────────────────── */}
          {notesOpen && (
            <>
              {/* Right resize handle */}
              <div
                className={`wv-resize-handle wv-resize-handle-blue${draggingHandle === "right" ? " dragging" : ""}`}
                onMouseDown={e => startDrag("right", e)}
                style={{ margin:`0 ${GAP / 2}px` }}
              />

              <div className="wv-panel-card wv-side-panel" style={{ flex: notesFlexActual, transition:"flex 0.05s" }}>
                <PanelHeader
                  bgClass="wv-panel-header-blue"
                  onClose={() => { setNotesOpen(false); onNotesStateChange?.(false) }}
                >
                  <div style={{ display:"flex", alignItems:"center", gap:7 }}>
                    <div style={{ width:26, height:26, borderRadius:8, background:"linear-gradient(135deg,#F97316,#FB923C)", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
                      <BookOpen size={12} style={{ color:"white" }} />
                    </div>
                    <span style={{ fontSize:13, fontWeight:700, color:"#C2410C" }}>Notes</span>
                  </div>
                </PanelHeader>

                <div style={{ flex:1, overflow:"hidden" }}>
                  <NotesPanel
                    isOpen={true}
                    onClose={() => { setNotesOpen(false); onNotesStateChange?.(false) }}
                    isDraggable={false}
                    initialNoteData={shouldLoadSavedNote ? localStorage.getItem("lastCreatedNote") : null}
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Trainer: right-click menu, the page's MCQ editor, its exercise */}
        {teacherMode && slideMenu && (
          <SlideMenu
            menu={slideMenu}
            head={`Page ${slideMenu.position}`}
            pollCount={pollsOn(slideMenu.position).length}
            mcqCount={teacherMcqsOn(slideMenu.position).length}
            exerciseCount={exerciseOn(slideMenu.position)?.questions.length || 0}
            hasExercise={!!exerciseOn(slideMenu.position)}
            pollKinds={pollKinds}
            mcqEnabled={mcqEnabled}
            exerciseEnabled={exerciseEnabled}
            onPoll={page => setPollEditAt(page)}
            onMcq={page => setMcqEditPage(page)}
            onExercise={page => setExerciseEditPage(page)}
            onClose={() => setSlideMenu(null)}
          />
        )}
        {teacherMode && pollEditAt !== null && (
          <FileMCQAnnotationForm
            positionValue={pollEditAt}
            positionLabel={`Page ${pollEditAt}`}
            positionField="pageNumber"
            entityType={entityType || ""}
            entityId={entityId || ""}
            tabType={tabType || ""}
            subcategory={subcategory || ""}
            folderPath={JSON.parse(folderKey)}
            fileId={fileId || ""}
            apiBaseUrl={apiBaseUrl}
            initialQuestions={pollsOn(pollEditAt)}
            onQuestionsChanged={() => {}}
            savePoll={questions => savePoll(pollEditAt, questions)}
            pollKinds={pollKinds}
            onClose={() => setPollEditAt(null)}
          />
        )}
        {teacherMode && reportOpen && (
          <FileReport target={exTarget} trail={hierarchy} mcqEnabled={mcqEnabled} exerciseEnabled={exerciseEnabled}
            onGo={n => { setLiveMcqAt(null); setExerciseEditPage(null); goToPage(n) }} onClose={() => setReportOpen(false)} />
        )}
        {/* The trainer's Live MCQ window of the page; out of the way of its report and its editor */}
        {teacherMode && liveMcqAt !== null && !reportOpen && mcqEditPage === null && (
          <LiveMcq target={exTarget} place={liveMcqAt} label={`Page ${liveMcqAt}`} inClass={!!strictClass?.on && liveMcqAt === currentPage}
            onEdit={() => setMcqEditPage(liveMcqAt)} onReport={() => setReportOpen(true)} onClose={() => setLiveMcqAt(null)} />
        )}
        {teacherMode && mcqEditPage !== null && (
          <FileMCQAnnotationForm
            positionValue={mcqEditPage}
            positionLabel={`Page ${mcqEditPage}`}
            positionField="pageNumber"
            entityType={entityType || ""}
            entityId={entityId || ""}
            tabType={tabType || ""}
            subcategory={subcategory || ""}
            folderPath={JSON.parse(folderKey)}
            fileId={fileId || ""}
            apiBaseUrl={apiBaseUrl}
            initialQuestions={teacherMcqsOn(mcqEditPage)}
            onQuestionsChanged={updated => {
              const page = mcqEditPage
              setTeacherMcqs(prev => [...prev.filter(q => getMcqPage(q) !== page), ...updated])
            }}
            onClose={() => { setMcqEditPage(null); reloadTeacherMcqs() }}
          />
        )}
        {teacherMode && exerciseEditPage !== null && !reportOpen && (
          <ManageSlideExercise
            target={exTarget}
            position={exerciseEditPage}
            word="Page"
            existing={exerciseOn(exerciseEditPage)}
            configuredLanguages={configuredLanguages}
            hierarchy={hierarchy}
            onChanged={reloadExercises}
            onReport={() => setReportOpen(true)}
            onClose={() => { setExerciseEditPage(null); reloadExercises() }}
          />
        )}
        {/* Student: the page's exercise, a small window over the page */}
        {!teacherMode && openExercise && (
          <SlideExercisePopup
            exercise={openExercise}
            word="Page"
            apiBaseUrl={apiBaseUrl}
            onAttempt={reloadExercises}
            onClose={() => setOpenExercise(null)}
          />
        )}
      </div>
    </>
  )
}
