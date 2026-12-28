"use client"

import React, { useState, useEffect, useRef, useCallback } from "react"
import {
  X, Download,
  FileText,
  Sparkles, MessageCircle, BookOpen,
} from "lucide-react"
import NotesPanel from "./notes-panel"
import AnchorNoteIndicator, { hasAnchoredNotes } from "./AnchorNoteIndicator"
import { fetchNotesByResource, type Note } from "../api/notesPanelService"
import SummaryChat from "./summary-chat"
import AIChat from "./ai-chat"
import { API_ORIGIN } from '@/lib/apiBase'
import PptShowFrame, { usePptShowMode, type PptShowHandle, type PptShowState, type PptViewerMode } from "../../components/PptShowFrame"
import ViewerBar, { BarButton, NoteChip, useFullViewBar, type ViewerPager } from "./ViewerBar"
import { fetchFileMcqs } from "../../components/fileMcqList"
import QuizCard, { QUIZ_CSS, QuizDone, QuizPill } from "./quiz/QuizCard"
import { useFileQuiz } from "./quiz/useFileQuiz"
import FileMCQAnnotationForm from "../../../../component/FileMCQAnnotationForm"
import { TEACHER_TOOLS_CSS, TeacherModeBadge, SlideMenu, CornerBadges, type SlideMenuState } from "./TeacherSlideTools"
import { useSlideExercises, type SlideExercise, type ConfiguredLanguages } from "./slide-exercise/slideExercises"
import ManageSlideExercise from "./slide-exercise/ManageSlideExercise"
import SlideExercisePopup from "./slide-exercise/SlideExercisePopup"
import { BackToClass, StrictChip, StrictSwitch, classPlace, classUpTo, closedPlace, strictCloseAsk, strictDownload, strictEndTitle, strictPagerTitle, strictUpToTitle, useStayWithClass, useStrictClass, useStrictLimit, useStrictNotice } from "./strictMode"
import { LivePollWindow, pollQuestionsOf } from "./livePoll"
import { useSlidePolls } from "./slidePolls"
import FileReport from "./file-report/FileReport"
import LiveMcq from "./file-report/LiveMcq"
import { boardOpen, DrawLayer, stageStyle, useWhiteboard, WhiteboardButton } from "./whiteboard/Whiteboard"
import { WhiteboardBar, WhiteboardQuestion } from "./whiteboard/WhiteboardBar"
import { BoardArea, InkBar, useSplit, WhiteboardChip, WhiteboardElsewhere, WhiteboardPill } from "./whiteboard/BoardArea"
import { pageKey } from "./whiteboard/boardStore"
import { TeacherNotesButton } from "./whiteboard/teacherNotes"
import { PrivateHelp, type HelpKind } from "./privateHelp"
import { closeWithBoard } from "./whiteboard/Whiteboard"

// ─── KEYFRAME STYLES ──────────────────────────────────────────────────────────
const GLOBAL_STYLES = `
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes slideUp {
    from { opacity:0; transform:translateY(14px) scale(0.97); }
    to   { opacity:1; transform:translateY(0)    scale(1);    }
  }
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.65} }
  @keyframes fadeIn { from{opacity:0} to{opacity:1} }

  .ppt-viewer-resize-handle {
    width: 10px;
    flex-shrink: 0;
    cursor: col-resize;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    transition: background 0.15s;
    position: relative;
    z-index: 10;
  }
  .ppt-viewer-resize-handle::after {
    content: '';
    display: block;
    width: 2px;
    height: 48px;
    border-radius: 2px;
    background: rgba(0,0,0,0.1);
    transition: all 0.15s;
  }
  .ppt-viewer-resize-handle:hover { background: rgba(249,115,22,0.06); }
  .ppt-viewer-resize-handle:hover::after,
  .ppt-viewer-resize-handle.dragging::after {
    width: 3px;
    height: 56px;
    background: #F97316;
    box-shadow: 0 0 8px rgba(249,115,22,0.35);
  }
  .ppt-viewer-resize-handle-blue:hover { background: rgba(249,115,22,0.06); }
  .ppt-viewer-resize-handle-blue::after { background: rgba(0,0,0,0.1); }
  .ppt-viewer-resize-handle-blue:hover::after,
  .ppt-viewer-resize-handle-blue.dragging::after {
    width: 3px;
    height: 56px;
    background: #EA580C;
    box-shadow: 0 0 8px rgba(249,115,22,0.35);
  }

  .ppt-toolbar-btn {
    display: flex; align-items: center; gap: 5px;
    padding: 6px 11px; border-radius: 9px; border: none; cursor: pointer;
    font-size: 12px; font-weight: 600; transition: all 0.15s;
    background: white; color: #4B5563;
    box-shadow: 0 1px 2px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.06);
    letter-spacing: 0.1px;
    white-space: nowrap;
  }
  .ppt-toolbar-btn:hover { background: #F9FAFB; box-shadow: 0 2px 6px rgba(0,0,0,0.1), 0 0 0 1px rgba(0,0,0,0.07); }
  .ppt-toolbar-btn:active { transform: scale(0.97); }
  .ppt-toolbar-btn.active-purple {
    background: linear-gradient(135deg,#F97316 0%,#EA580C 100%);
    color: white;
    box-shadow: 0 3px 10px rgba(249,115,22,0.4), 0 0 0 1px rgba(249,115,22,0.2);
  }
  .ppt-toolbar-btn.active-blue {
    background: linear-gradient(135deg,#F97316 0%,#EA580C 100%);
    color: white;
    box-shadow: 0 3px 10px rgba(249,115,22,0.4), 0 0 0 1px rgba(249,115,22,0.2);
  }
  .ppt-toolbar-btn.icon-only { padding: 6px 9px; }

  .panel-card {
    display: flex; flex-direction: column; overflow: hidden;
    background: white; border-radius: 14px; min-width: 0;
    box-shadow: 0 2px 16px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.05);
    animation: fadeIn 0.2s ease;
    transition: box-shadow 0.2s;
  }
  .panel-card:hover {
    box-shadow: 0 4px 20px rgba(0,0,0,0.08), 0 0 0 1px rgba(0,0,0,0.06);
  }
  .panel-header-purple {
    background: linear-gradient(135deg,#faf5ff 0%,#f0f0ff 100%);
    border-bottom: 1px solid rgba(249,115,22,0.1);
  }
  .panel-header-blue {
    background: linear-gradient(135deg,#FFF7ED 0%,#FFEDD5 100%);
    border-bottom: 1px solid rgba(249,115,22,0.12);
  }
  .panel-header-neutral {
    background: linear-gradient(135deg,#FAFBFC 0%,#F3F4F6 100%);
    border-bottom: 1px solid rgba(0,0,0,0.06);
  }

  .slide-page-input {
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
  .slide-page-input:focus { border-color: #F97316; box-shadow: 0 0 0 3px rgba(249,115,22,0.12); }

  /* Responsive: below lg the AI / Notes side panels float over the slides
     instead of squeezing them; desktop keeps the 3-panel split. */
  @media (max-width: 1023px) {
    .ppt-panels-row { position: relative; }
    .ppt-panels-row > .ppt-viewer-resize-handle { display: none !important; }
    .ppt-panels-row > .ppt-side-panel { position: absolute !important; inset: 10px; z-index: 40; flex: none !important; min-width: 0 !important; }
  }
  @media (max-width: 640px) {
    .ppt-topbar .ppt-toolbar-btn { font-size: 0 !important; gap: 0 !important; padding: 8px 9px !important; }
    .ppt-topbar .ppt-crumbs > button, .ppt-topbar .ppt-crumbs > svg { display: none; }
    .ppt-topbar .ppt-crumbs > span { flex-shrink: 1 !important; min-width: 0; }
  }
`

// ─── PROPS ────────────────────────────────────────────────────────────────────
interface PPTViewerProps {
  pptUrl: string
  slideImages?: string[]       // array of image URLs, one per slide
  title?: string
  onClose: () => void
  initialMcqs?: any[]
  aiChatEnabled?: boolean
  aiSummaryEnabled?: boolean
  notesEnabled?: boolean
  hierarchy?: string[]
  currentItemTitle?: string
  onNotesClick?: () => void
  showNotesPanel?: boolean
  onNotesStateChange?: (isOpen: boolean) => void
  onBreadcrumbNavigate?: (crumb: string, index: number) => void
  // Progress-tracking props (mirrors pdf-viewer)
  fileId?: string
  entityType?: string
  entityId?: string
  tabType?: string
  subcategory?: string
  folderPath?: string[]
  apiBaseUrl?: string
  courseId?: string
  // Course Setup › PPT › Viewer — omitted / "default" keeps the slide images
  viewerMode?: PptViewerMode
  // Shown as a Download button only when passed — the page passes it just
  // for a file whose Allow Download is on.
  onDownload?: () => void
  // Trainer view (Course Resources): the same viewer the student gets, with a
  // "Teacher Mode" badge. No progress is saved and no quiz pops up; the
  // trainer right-clicks a slide to add / edit its MCQs (and exercise), and a
  // blinking corner badge marks a slide that has some.
  teacherMode?: boolean
  // Course Setup › Resource Type › PPT › MCQ / Exercise
  mcqEnabled?: boolean
  exerciseEnabled?: boolean
  // Trainer: the node's languages (Course Structure skills) — which question
  // forms an exercise may use
  configuredLanguages?: ConfiguredLanguages | null
  // Course Setup › Resource Type › PPT › Strict mode: in class students can't
  // leave the trainer's slide; the trainer gets the switch (strictMode.tsx)
  strictMode?: boolean
  // Course Setup › Resource Type › PPT › Private help: Raise hand for the
  // students, the list of hands for the trainer (privateHelp.tsx)
  helpKind?: HelpKind | null
  // Course Setup › Resource Type › PPT › Whiteboard: the trainer writes on a
  // board beside the slide, the class can see it live (whiteboard/Whiteboard.tsx)
  whiteboard?: boolean
}

// ─── PANEL HEADER ─────────────────────────────────────────────────────────────
function PanelHeader({
  children,
  bgClass,
  onClose,
}: {
  children: React.ReactNode
  bgClass: string
  onClose?: () => void
}) {
  return (
    <div className={`panel-header ${bgClass}`} style={{ display:"flex",alignItems:"center",justifyContent:"space-between",padding:"12px 14px",flexShrink:0,borderRadius:"14px 14px 0 0" }}>
      {children}
      {onClose && (
        <button onClick={onClose} style={{ background:"none",border:"none",cursor:"pointer",color:"#9ca3af",display:"flex",padding:5,borderRadius:7,transition:"all 0.15s" }}
          onMouseEnter={e => { (e.currentTarget.style.background="#f3f4f6"); (e.currentTarget.style.color="#6b7280") }}
          onMouseLeave={e => { (e.currentTarget.style.background="none"); (e.currentTarget.style.color="#9ca3af") }}
        >
          <X size={13} />
        </button>
      )}
    </div>
  )
}

// ─── LAYOUT CONSTANTS ─────────────────────────────────────────────────────────
const PDF_MIN_FLEX = 35
const SIDE_MIN_FLEX = 18
const GAP = 10

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
export default function PPTViewer({
  onDownload,
  pptUrl,
  slideImages,
  title = "Presentation",
  onClose,
  initialMcqs = [],
  // Off by default, matching pdf-viewer: a caller that doesn't know the
  // course's Resource Type config must not surface features the course may
  // never have enabled.
  aiChatEnabled = false,
  aiSummaryEnabled = false,
  notesEnabled = false,
  hierarchy = [],
  currentItemTitle = "",
  onNotesClick,
  showNotesPanel = false,
  onNotesStateChange,
  onBreadcrumbNavigate,
  fileId = "",
  entityType = "",
  entityId = "",
  tabType = "",
  subcategory = "",
  folderPath = [],
  apiBaseUrl = `${API_ORIGIN}`,
  courseId,
  viewerMode,
  teacherMode = false,
  mcqEnabled = true,
  exerciseEnabled = false,
  configuredLanguages = null,
  strictMode = false,
  helpKind,
  whiteboard = false,
}: PPTViewerProps) {
  const [autoSlideImages, setAutoSlideImages] = useState<string[]>(slideImages ?? [])
  const [autoConverting, setAutoConverting] = useState(false)
  const [autoConvertError, setAutoConvertError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const autoCache = useRef<Record<string, string[]>>({})

  // LibreOffice / Office Online show the deck in a frame (PptShowFrame) instead
  // of slide images. The LibreOffice show reports its slide back, so the
  // counter, slide MCQs and progress run off that.
  const [showMode, showAnotherWay] = usePptShowMode(viewerMode, pptUrl, strictMode || whiteboard)
  const isLibreShow = showMode === "libreoffice"
  const showRef = useRef<PptShowHandle>(null)
  const [showState, setShowState] = useState<PptShowState | null>(null)

  const effectiveSlides = autoSlideImages.length > 0 ? autoSlideImages : (slideImages ?? [])
  const totalSlides = isLibreShow ? (showState?.total ?? 0) : effectiveSlides.length
  const safeSlideImages = effectiveSlides
  const useImageMode = totalSlides > 0

  // Auto-convert when opened with a pptUrl and no slideImages provided
  useEffect(() => {
    if (showMode) return // shown in a frame — no slide images needed
    if ((slideImages ?? []).length > 0) return // already have images
    if (!pptUrl) return

    if (autoCache.current[pptUrl]) {
      setAutoSlideImages(autoCache.current[pptUrl])
      return
    }

    let cancelled = false
    setAutoConverting(true)
    setAutoConvertError(null)

    ;(async () => {
      try {
        const res = await fetch(`${API_ORIGIN}/api/ppt/convert`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pptUrl }),
        })
        const data = await res.json()
        if (cancelled) return
        if (data.success && data.slideImages?.length > 0) {
          autoCache.current[pptUrl] = data.slideImages
          setAutoSlideImages(data.slideImages)
        } else if (!showAnotherWay()) {
          setAutoConvertError(data.error || 'Conversion failed')
        }
      } catch (err: any) {
        if (!cancelled) setAutoConvertError(err.message)
      } finally {
        if (!cancelled) setAutoConverting(false)
      }
    })()

    return () => { cancelled = true }
  }, [pptUrl, retryCount, showMode])

  // ── Viewer state
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [currentSlide, setCurrentSlide] = useState(1)
  const [imgLoaded, setImgLoaded] = useState(false)
  const [imgError, setImgError] = useState(false)
  const [slideScale, setSlideScale] = useState(1.2)

  // ── Strict mode: a student is on the class's slide (null = free)
  const strictFile = { courseId, fileId, kind: "ppt" as const }
  // The slide whose Live MCQ window is open (trainer)
  const [liveMcqAt, setLiveMcqAt] = useState<number | null>(null)
  const strictClass = useStrictClass({ ...strictFile, enabled: strictMode && teacherMode }, totalSlides ? currentSlide : null, false, liveMcqAt === currentSlide)
  const hold = useStrictLimit({ ...strictFile, enabled: strictMode && !teacherMode })
  const limit = classPlace(hold)
  // The last slide a student can open: the trainer's own ("Up to my slide"), or
  // between classes the one the trainer closed the file at
  const upTo = totalSlides ? classUpTo(hold) : null
  const end = upTo !== null ? Math.min(upTo, totalSlides) : closedPlace(hold, totalSlides)
  const endTitle = end === null ? undefined : upTo !== null ? strictUpToTitle("ppt", end) : strictEndTitle("ppt", end)
  const [strictNotice, showStrictNotice] = useStrictNotice(endTitle || strictPagerTitle("ppt"))
  const wb = useWhiteboard({ enabled: whiteboard, teacher: teacherMode, courseId, fileId, kind: "ppt", place: totalSlides ? currentSlide : null })
  // Student: the slide's MCQs, in a card beside it (quiz/). The slide counts as on
  // show once it is drawn and, in a class, is the one the student stays on
  const slideShown = !teacherMode && !!totalSlides && hold !== undefined && (isLibreShow || imgLoaded) &&
    (limit === null || currentSlide === Math.min(limit, totalSlides)) && (end === null || currentSlide <= end)
  const [openExercise, setOpenExercise] = useState<SlideExercise | null>(null)
  const quiz = useFileQuiz({
    on: !teacherMode && mcqEnabled,
    target: { apiBaseUrl, entityType, entityId, tabType, subcategory, folderPath, fileId, fileName: title, courseId },
    initial: initialMcqs,
    place: slideShown ? currentSlide : null,
    called: hold?.quiz === currentSlide,
    busy: !!openExercise,
    reading: () => ({ highestPageReached: currentSlide, totalPages: totalSlides }),
  })
  // The whiteboard and the quiz come beside the slide: all of the slide fits
  // while they are open, then the zoom is as it was
  const board = boardOpen(wb)
  const split = useSplit(board)
  const beside = board || !!quiz.open
  const zoomBefore = useRef<number | null>(null)
  useEffect(() => {
    if (beside) {
      zoomBefore.current = slideScale
      setSlideScale(z => Math.min(z, 1))
    } else if (zoomBefore.current !== null) {
      setSlideScale(zoomBefore.current)
      zoomBefore.current = null
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beside])

  // ── Iframe fallback state (used when no slideImages)
  const [iframeLoading, setIframeLoading] = useState(true)
  const [iframeError, setIframeError] = useState<string | null>(null)
  const [useGoogleViewer, setUseGoogleViewer] = useState(false)
  const isDirectPPT = /\.(ppt|pptx|pps|ppsx)$/i.test(pptUrl)
  const officeViewerUrl = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(pptUrl)}`
  const googleViewerUrl = `https://docs.google.com/gview?url=${encodeURIComponent(pptUrl)}&embedded=true`
  const iframeUrl = useGoogleViewer ? googleViewerUrl : officeViewerUrl

  // ── Panel visibility
  const [aiOpen, setAiOpen] = useState(false)
  const [aiTab, setAiTab] = useState<"chat" | "summary">("chat")
  const [notesOpen, setNotesOpen] = useState(false)
  const [shouldLoadSavedNote, setShouldLoadSavedNote] = useState(false)

  // ── Anchored notes (contextual, per-slide)
  const [resourceNotes, setResourceNotes] = useState<Note[]>([])
  const [pendingFilterNoteId, setPendingFilterNoteId] = useState<string | null>(null)
  const [notesVersion, setNotesVersion] = useState(0)
  useEffect(() => {
    if (!fileId) return
    const token = typeof window !== 'undefined' ? localStorage.getItem('smartcliff_token') : null
    if (!token) return
    let cancelled = false
    fetchNotesByResource(fileId, 'ppt', token).then(list => {
      if (!cancelled) setResourceNotes(list)
    })
    return () => { cancelled = true }
  }, [fileId, notesVersion])
  const notesWasOpen = useRef(false)
  useEffect(() => {
    if (notesWasOpen.current && !notesOpen && fileId) setNotesVersion(v => v + 1)
    notesWasOpen.current = notesOpen
  }, [notesOpen, fileId])

  // ── Flex values for side panels
  const [aiFlex, setAiFlex] = useState(30)
  const [notesFlex, setNotesFlex] = useState(30)

  // ── Drag state
  const draggingRef = useRef<"left" | "right" | null>(null)
  const dragStartXRef = useRef(0)
  const dragStartFlexesRef = useRef<{ ai: number; notes: number }>({ ai: 30, notes: 30 })
  const [draggingHandle, setDraggingHandle] = useState<"left" | "right" | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)
  const panelsRowRef = useRef<HTMLDivElement>(null)

  const showAIButton = aiChatEnabled || aiSummaryEnabled
  const showNotesButton = notesEnabled

  // ── MCQ setup
  const getMcqSlide = (q: any): number => {
    const raw = q.videoTimestamp ?? q.pageNumber ?? q.timestamp ?? q.slideNumber ?? 0
    return typeof raw === "number" ? Math.round(raw) : parseInt(String(raw)) || 0
  }

  // ── Teacher mode: the file's saved MCQs come from the server (the trainer's
  // resource list carries none), and are reloaded after each edit so Edit /
  // Delete get the saved _ids.
  const [teacherMcqs, setTeacherMcqs] = useState<any[]>([])
  const folderKey = JSON.stringify(Array.isArray(folderPath) ? folderPath : [])
  const reloadTeacherMcqs = useCallback(async () => {
    if (!teacherMode) return
    const qs = await fetchFileMcqs({ apiBaseUrl, entityType, entityId, tabType, subcategory, folderPath: JSON.parse(folderKey), fileId })
    if (qs) setTeacherMcqs(qs)
  }, [teacherMode, apiBaseUrl, entityType, entityId, tabType, subcategory, folderKey, fileId])
  useEffect(() => { reloadTeacherMcqs() }, [reloadTeacherMcqs])
  const teacherMcqsOn = (slide: number) => teacherMcqs.filter(q => getMcqSlide(q) === slide)
  const [slideMenu, setSlideMenu] = useState<SlideMenuState | null>(null)
  const [mcqEditSlide, setMcqEditSlide] = useState<number | null>(null)

  // ── Slide exercises: the trainer adds / manages them (right-click or the
  // badge); a student gets the slide's exercise in a small practice window after
  // the slide (on moving on from it), and a blinking button opens it any time.
  const exTarget = {
    apiBaseUrl, entityType, entityId, tabType, subcategory, folderPath, fileId,
    fileName: title, fileType: "ppt" as const, courseId,
  }
  const { byPosition: exercisesBy, reload: reloadExercises } = useSlideExercises(exTarget, exerciseEnabled && !!fileId)
  const [exerciseEditSlide, setExerciseEditSlide] = useState<number | null>(null)
  const shownExercises = useRef<Set<number>>(new Set())
  const exerciseOn = (slide: number) => exercisesBy.get(slide)
  // ── The slide's poll and word clouds (Create Poll, Create Word Cloud): the
  // trainer's poll window (livePoll.tsx) opens on going on from the slide, or from
  // its Live poll / Word cloud badge. Students get nothing of it here; the MCQs are
  // theirs, on the slide itself.
  const pollOn = teacherMode && mcqEnabled
  const { pollsOn, cloudsOn, save: savePoll } = useSlidePolls(exTarget, pollOn)
  const liveOn = (s: number) => [...pollsOn(s), ...cloudsOn(s)]
  const [pollEditAt, setPollEditAt] = useState<number | null>(null)
  const [cloudEdit, setCloudEdit] = useState(false) // its word clouds, not its polls
  const editPoll = (s: number, clouds: boolean) => { setCloudEdit(clouds); setPollEditAt(s) }
  const [reportOpen, setReportOpen] = useState(false)
  const [pollAt, setPollAt] = useState<number | null>(null)
  const [pollFrom, setPollFrom] = useState(0) // the question it opens on
  const polledSlides = useRef<Set<number>>(new Set())
  const pollThenNext = useRef<number | null>(null)
  const pollDue = (s: number) => liveOn(s).length > 0 && !polledSlides.current.has(s)
  const openPoll = (s: number, thenNext = false, from = 0) => {
    polledSlides.current.add(s)
    pollThenNext.current = thenNext ? s : null
    setPollFrom(from)
    setPollAt(s)
  }
  const teacherBusy = !!slideMenu || mcqEditSlide !== null || exerciseEditSlide !== null || !!openExercise || pollAt !== null || pollEditAt !== null || reportOpen || liveMcqAt !== null

  // ── Compute layout
  const computeLayout = useCallback(() => {
    const ai = aiOpen ? aiFlex : 0
    const notes = notesOpen ? notesFlex : 0
    const rawPdf = 100 - ai - notes
    const pdfFlex = Math.max(PDF_MIN_FLEX, rawPdf)
    if (rawPdf < PDF_MIN_FLEX && (ai > 0 || notes > 0)) {
      const available = 100 - PDF_MIN_FLEX
      const sideTotal = ai + notes
      const scale = sideTotal > 0 ? available / sideTotal : 1
      return { pdfFlex, aiFlexActual: ai * scale, notesFlexActual: notes * scale }
    }
    return { pdfFlex, aiFlexActual: ai, notesFlexActual: notes }
  }, [aiOpen, aiFlex, notesOpen, notesFlex])

  // ── Navigate to a slide (clamped)
  const goToSlide = useCallback((n: number) => {
    if (limit !== null ? n !== limit : end !== null && n > end) return showStrictNotice()
    if (isLibreShow) {
      // The show moves itself (Next plays the slide's next animation first; it
      // stays on the class's slide too) and reports the new slide back through onState.
      if (n === currentSlide + 1) showRef.current?.next()
      else if (n === currentSlide - 1) showRef.current?.prev()
      else showRef.current?.goTo(limit ?? n)
      return
    }
    const clamped = Math.max(1, Math.min(totalSlides || 1, limit ?? n))
    if (clamped === currentSlide) return
    setCurrentSlide(clamped)
    setImgLoaded(false)
    setImgError(false)
  }, [totalSlides, isLibreShow, currentSlide, limit, end, showStrictNotice])
  // Straight there: in the show Next would play an animation first
  const jumpTo = (n: number) => (isLibreShow ? showRef.current?.goTo(n) : goToSlide(n))
  const shownInClass = useStayWithClass(limit !== null && totalSlides ? Math.min(limit, totalSlides) : null, currentSlide, jumpTo, end, upTo !== null)
  const atLimit = limit !== null
  // In the LibreOffice show Next stays on while the last slide still has
  // animations to play, so "first/last" come from the show itself.
  const atFirstSlide = isLibreShow ? !showState?.canPrev : atLimit || currentSlide <= 1
  const atLastSlide = isLibreShow ? !showState?.canNext || (atLimit && !showState.more) : atLimit || currentSlide >= (end ?? totalSlides)

  // ── Preload adjacent slides so flips are instant
  useEffect(() => {
    if (!useImageMode) return
    for (const idx of [currentSlide, currentSlide - 2]) {
      if (idx < 0 || idx >= safeSlideImages.length || idx >= (limit ?? end ?? Infinity)) continue
      const url = safeSlideImages[idx]
      if (!url) continue
      const img = new window.Image()
      img.src = url
    }
  }, [currentSlide, useImageMode, safeSlideImages, limit, end])

  // ── Reset on new slideImages
  useEffect(() => {
    setCurrentSlide(1)
    setImgLoaded(false)
    setImgError(false)
  }, [slideImages])

  // ── Student: a slide's MCQs come up on the slide itself (quiz/useFileQuiz.ts);
  // its exercise comes AFTER the slide, not when it appears. Next (the button or
  // the keys) on a slide whose exercise still waits opens it first, then moves on
  // when it closes; moving on another way (inside the show) opens it over the next
  // slide. It shows once; on the last slide Next stays on while it waits. In the
  // LibreOffice show Next may still have the slide's animations to play, so
  // there the show moves first (but on its last slide Next opens it).
  // In a strict-mode class it opens when the trainer moves on; only on the
  // last slide, where the trainer can't, Next opens it.
  const slidePending = (s: number) => exerciseEnabled && !!exercisesBy.get(s) && !shownExercises.current.has(s)
  const [dueSlides, setDueSlides] = useState<number[]>([])
  const queueSlide = (s: number) => setDueSlides(d => (d.includes(s) ? d : [...d, s]))
  const advanceAfter = useRef<number | null>(null)
  const onTrainersSlide = limit !== null || (upTo !== null && currentSlide >= end!)
  const slideWaiting = !teacherMode && !!totalSlides && slidePending(currentSlide) && (!onTrainersSlide || currentSlide >= totalSlides)
  const nextSlide = () => {
    // The trainer: the slide's live poll first (after its animations)
    if (pollDue(currentSlide) && (!isLibreShow || !showState?.more || atLastSlide)) {
      openPoll(currentSlide, true)
    } else if (slideWaiting && (!isLibreShow || atLastSlide)) {
      advanceAfter.current = currentSlide
      queueSlide(currentSlide)
    } else if (!atLastSlide) goToSlide(currentSlide + 1)
    else if (atLimit || end !== null) showStrictNotice()
  }
  // The keys use the newest (the class switch, the slide's exercise may change)
  const nextSlideRef = useRef(nextSlide)
  nextSlideRef.current = nextSlide
  const lastSlideRef = useRef(currentSlide)
  useEffect(() => {
    const from = lastSlideRef.current
    lastSlideRef.current = currentSlide
    if (!teacherMode && currentSlide > from && slidePending(from) && shownInClass(from)) queueSlide(from)
    // The trainer went on inside the slideshow: the poll of the slide left
    if (teacherMode && currentSlide === from + 1 && pollDue(from)) openPoll(from)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSlide, teacherMode])
  const closePoll = () => {
    const s = pollAt
    setPollAt(null)
    if (s !== null && pollThenNext.current === s && currentSlide === s && !atLastSlide) goToSlide(s + 1)
    pollThenNext.current = null
  }
  useEffect(() => {
    if (teacherMode || !dueSlides.length || openExercise) return
    const s = dueSlides[0]
    const ex = exerciseEnabled ? exercisesBy.get(s) : undefined
    if (ex && !shownExercises.current.has(s)) {
      shownExercises.current.add(s)
      setOpenExercise(ex)
      return
    }
    setDueSlides(d => d.slice(1))
    // Done with the slide Next was pressed on: now go on to the next one
    if (advanceAfter.current === s) {
      advanceAfter.current = null
      if (currentSlide === s && !atLastSlide) goToSlide(s + 1)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherMode, dueSlides, openExercise, exerciseEnabled, exercisesBy])

  // ── Fullscreen
  const handleFullscreen = async () => {
    if (!containerRef.current) return
    try {
      if (!isFullscreen) await containerRef.current.requestFullscreen()
      else await document.exitFullscreen()
      setIsFullscreen(!isFullscreen)
    } catch { }
  }

  // ── Zoom (works correctly on <img>)
  const handleZoomIn  = () => setSlideScale(prev => Math.min(prev + 0.25, 3))
  const handleZoomOut = () => setSlideScale(prev => Math.max(prev - 0.25, 0.5))

  // ── Panel toggles
  // (the quiz takes their place while it is open: asking for one puts it aside)
  const quizInTheWay = !!quiz.open
  const clearQuiz = () => { if (quizInTheWay) quiz.later() }
  const clearQuizRef = useRef(clearQuiz)
  clearQuizRef.current = clearQuiz
  const handleAIToggle = () => { clearQuiz(); setAiOpen(prev => quizInTheWay || !prev) }
  const handleAITabChange = (tab: "chat" | "summary") => { setAiTab(tab); setAiOpen(true) }
  const handleNotesToggle = () => {
    clearQuiz()
    const next = quizInTheWay || !notesOpen
    setNotesOpen(next)
    onNotesClick?.()
    onNotesStateChange?.(next)
  }

  // ── Resize handles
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
        const maxAi = 100 - (notesOpen ? Math.max(SIDE_MIN_FLEX, notes) : 0) - PDF_MIN_FLEX
        setAiFlex(Math.max(SIDE_MIN_FLEX, Math.min(maxAi, ai + dFlex)))
      }
      if (draggingRef.current === "right" && notesOpen) {
        const maxNotes = 100 - (aiOpen ? Math.max(SIDE_MIN_FLEX, ai) : 0) - PDF_MIN_FLEX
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
    return () => {
      document.removeEventListener("mousemove", onMove)
      document.removeEventListener("mouseup", onUp)
    }
  }, [aiOpen, notesOpen, aiFlex, notesFlex])

  // ── Keyboard, as Kalvi: → ↓ PageDown Space next, ← ↑ PageUp back, F full
  // view. Not while typing (the slide box, notes, AI chat).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (teacherBusy || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return
      if (e.key === "Escape" && isFullscreen) document.exitFullscreen?.()
      const next = ["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)
      const back = ["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)
      // Space on a focused button presses that button instead
      if ((next || back) && !(e.key === " " && t.tagName === "BUTTON")) {
        e.preventDefault()
        if (next) nextSlideRef.current()
        if (back && !atFirstSlide) goToSlide(currentSlide - 1)
        else if (back && atLimit) showStrictNotice()
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault()
        handleFullscreen()
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacherBusy, isFullscreen, currentSlide, goToSlide, atFirstSlide, atLastSlide, slideWaiting])

  useEffect(() => {
    const fn = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", fn)
    return () => document.removeEventListener("fullscreenchange", fn)
  }, [])

  // ── Notes event
  useEffect(() => {
    const handleForceOpenNotes = () => {
      // Notes off for this resource type → the panel stays shut no matter who
      // asks. The toolbar button is already hidden; this closes the other way in.
      if (!notesEnabled) return
      clearQuizRef.current()
      setNotesOpen(true)
      onNotesStateChange?.(true)
      const savedNote = localStorage.getItem("lastCreatedNote")
      if (savedNote) { setShouldLoadSavedNote(true); setTimeout(() => setShouldLoadSavedNote(false), 500) }
    }
    window.addEventListener("force-open-notes-in-viewer", handleForceOpenNotes)
    return () => window.removeEventListener("force-open-notes-in-viewer", handleForceOpenNotes)
  }, [onNotesStateChange, notesEnabled])

  useEffect(() => { setNotesOpen(notesEnabled) }, [showNotesPanel, notesEnabled])

  const { pdfFlex, aiFlexActual, notesFlexActual } = computeLayout()
  const currentImageUrl = safeSlideImages[currentSlide - 1]

  // ── Teacher mode: right-click a slide. Office Online pages itself and reports
  // no slide number, so there the menu stays off (as before).
  const canAnnotate = teacherMode && (mcqEnabled || exerciseEnabled) &&
    (isLibreShow ? !!showState?.total : !showMode && useImageMode)
  const openSlideMenu = (e: React.MouseEvent) => {
    if (!canAnnotate) return
    e.preventDefault()
    setSlideMenu({ x: e.clientX, y: e.clientY, position: currentSlide })
  }
  // Over the LibreOffice show the frame (another origin) swallows mouse
  // events, so a clear layer takes them: click / wheel move the show as the
  // frame itself does for a student, right-click opens the menu.
  const wheelAt = useRef(0)
  const showCover = canAnnotate && isLibreShow ? (
    <div
      aria-hidden
      onContextMenu={openSlideMenu}
      onClick={nextSlide}
      onWheel={e => {
        const now = Date.now()
        if (now - wheelAt.current < 350 || Math.abs(e.deltaY) < 4) return
        wheelAt.current = now
        if (e.deltaY > 0) nextSlide()
        if (e.deltaY < 0 && !atFirstSlide) goToSlide(currentSlide - 1)
      }}
      style={{ position: "absolute", inset: 0, zIndex: 2, background: "transparent", cursor: "default" }}
    />
  ) : null
  const mcqsHere = teacherMode && mcqEnabled ? teacherMcqsOn(currentSlide).length : 0

  // ── Full view: the slides fill the screen, and the bar comes only when the mouse goes
  // to the top of it (useFullViewBar) — not on Next, a click or a key.
  const bar = useFullViewBar(isFullscreen)

  // ── The bar over the slides (ViewerBar, as Kalvi): ‹ Prev [n] of N Next ›.
  // Slide images and the LibreOffice show; Office Online has its own controls
  // and the Office / Google page fallback has no slides to count.
  const slideNotes = notesEnabled && fileId ? resourceNotes.filter(n => n.anchor?.page === currentSlide) : []
  const pagerShown = isLibreShow || (!showMode && (useImageMode || autoConverting))
  const closeAsk = strictCloseAsk(strictClass, "ppt", totalSlides)
  const pager: ViewerPager | null = pagerShown ? {
    word: "Slide",
    page: currentSlide,
    total: totalSlides,
    onPage: goToSlide,
    onPrev: () => goToSlide(currentSlide - 1),
    // A waiting exercise first, then the next slide
    onNext: nextSlide,
    atStart: atFirstSlide,
    atEnd: atLastSlide && !slideWaiting,
    nextTitle: atLimit ? strictPagerTitle("ppt") : endTitle,
    prevTitle: atLimit ? strictPagerTitle("ppt") : undefined,
    fixed: atLimit,
    onLocked: showStrictNotice,
    disabled: !totalSlides,
    // Zoom is for slide images only: the show sizes itself to the stage
    zoom: !showMode && useImageMode ? { value: slideScale, min: 0.5, max: 3, onIn: handleZoomIn, onOut: handleZoomOut } : undefined,
    chips: (
      <>
        <NoteChip count={slideNotes.length} word="Slide" page={currentSlide}
          onClick={() => { clearQuiz(); setPendingFilterNoteId(slideNotes[0]?._id || null); setNotesOpen(true); onNotesStateChange?.(true) }} />
        <WhiteboardChip wb={wb} />
        {limit !== null && <StrictChip limit={limit} kind="ppt" />}
        {end !== null && (upTo === null ? <StrictChip limit={end} kind="ppt" closed />
          : currentSlide < end ? <BackToClass now={end} kind="ppt" onClick={() => jumpTo(end)} />
          : <StrictChip limit={end} kind="ppt" live />)}
      </>
    ),
  } : null

  return (
    <>
      <style>{GLOBAL_STYLES}</style>
      {(teacherMode || exerciseEnabled) && <style>{TEACHER_TOOLS_CSS}</style>}
      {!teacherMode && mcqEnabled && <style>{QUIZ_CSS}</style>}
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
        {/* ── TOP BAR (as Kalvi): where the file is (✕ at the end of that row), its name,
            ‹ Prev n of N Next › with zoom and Full view, what to do with it. In full view it
            comes over the slide with the mouse at the top. A student's ✕ asks first. */}
        {strictNotice}
        <ViewerBar
          trail={hierarchy}
          title={title}
          pager={pager}
          {...bar.props}
          edge={notesOpen || aiOpen || !!quiz.open || teacherBusy || wb?.view.shown ? 10 : undefined}
          onClose={() => closeWithBoard(wb, () => { if (closeAsk) strictClass?.closing(); onClose() })}
          confirmClose={!teacherMode}
          closeAsk={closeAsk}
          fullView={{ on: isFullscreen, onToggle: handleFullscreen }}
          actions={
            <>
              {teacherMode && <TeacherModeBadge word="slide" mcqEnabled={mcqEnabled} exerciseEnabled={exerciseEnabled} clouds />}
              <StrictSwitch strict={strictClass} kind="ppt" total={totalSlides} />
              <WhiteboardButton wb={wb} />
              <TeacherNotesButton notes={wb?.notes} teacher={teacherMode} word="slide" onGo={goToSlide} />
              <PrivateHelp teacher={teacherMode} kind={helpKind} courseId={courseId} fileId={fileId} nodeId={entityId} tabType={tabType} {...(pager ? { word: "slide", place: currentSlide } : {})} />
              {/* Download — only for a file whose Allow Download is on */}
              {onDownload && <BarButton icon={<Download size={14} />} label="Download" onClick={onDownload} iconOnly {...strictDownload(limit ?? upTo, end)} />}
              {showAIButton && <BarButton icon={<Sparkles size={14} />} label="AI Assistant" on={aiOpen && !quizInTheWay} onClick={handleAIToggle} extra />}
              {showNotesButton && (
                <BarButton icon={<BookOpen size={14} />} label="Notes" on={notesOpen && !quizInTheWay} onClick={handleNotesToggle}
                  title={notesOpen && !quizInTheWay ? "Close notes" : "Your notes on this file"} />
              )}
            </>
          }
        />

        {/* ── THREE-PANEL ROW ────────────────────────────────────────────────── */}
        <div
          ref={panelsRowRef}
          className={`ppt-panels-row fq-row${isFullscreen ? " full" : ""}`}
          style={{ flex:1, display:"flex", padding: isFullscreen ? 0 : GAP, gap:0, minHeight:0, overflow:"hidden", background: isFullscreen ? "#101114" : undefined }}
        >
          {/* LEFT: AI Panel */}
          {aiOpen && showAIButton && (
            <>
              <div className="panel-card ppt-side-panel fq-aside" style={{ flex:aiFlexActual, transition:"flex 0.05s", minWidth:180 }}>
                <PanelHeader bgClass="panel-header-purple" onClose={handleAIToggle}>
                  <div style={{ display:"flex",alignItems:"center",gap:4 }}>
                    <div style={{ width:26,height:26,borderRadius:8,background:"linear-gradient(135deg,#F97316,#EA580C)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0 }}>
                      <Sparkles size={12} style={{ color:"white" }} />
                    </div>
                    {aiChatEnabled && (
                      <button onClick={() => handleAITabChange("chat")} style={{ display:"flex",alignItems:"center",gap:5,padding:"5px 10px",borderRadius:8,border:"none",cursor:"pointer",fontSize:12,fontWeight:600,transition:"all 0.15s",background:aiTab==="chat"?"white":"transparent",color:aiTab==="chat"?"#F97316":"#6b7280",boxShadow:aiTab==="chat"?"0 1px 4px rgba(249,115,22,0.15)":"none" }}>
                        <MessageCircle size={11} /> Chat
                      </button>
                    )}
                    {aiSummaryEnabled && (
                      <button onClick={() => handleAITabChange("summary")} style={{ display:"flex",alignItems:"center",gap:5,padding:"5px 10px",borderRadius:8,border:"none",cursor:"pointer",fontSize:12,fontWeight:600,transition:"all 0.15s",background:aiTab==="summary"?"white":"transparent",color:aiTab==="summary"?"#F97316":"#6b7280",boxShadow:aiTab==="summary"?"0 1px 4px rgba(249,115,22,0.15)":"none" }}>
                        <FileText size={11} /> Summary
                      </button>
                    )}
                  </div>
                </PanelHeader>
                <div style={{ flex:1,overflow:"hidden",position:"relative" }}>
                  {aiTab === "chat" && aiChatEnabled && (
                    <AIChat isOpen={true} embedded onClose={handleAIToggle}
                      context={{ topicTitle:currentItemTitle||title, fileName:title, fileType:"ppt", isDocumentView:true }}
                    />
                  )}
                  {aiTab === "summary" && aiSummaryEnabled && (
                    <SummaryChat isOpen={true} embedded
                      onClose={() => { if (aiTab==="summary") setAiOpen(false) }}
                      context={{ topicTitle:currentItemTitle||title, fileName:title, fileType:"ppt", isDocumentView:true, hierarchy:hierarchy.length>0?hierarchy:[title], pdfUrl:pptUrl, isPDF:false }}
                    />
                  )}
                </div>
              </div>
              <div className={`ppt-viewer-resize-handle fq-aside${draggingHandle==="left"?" dragging":""}`} onMouseDown={e => startDrag("left", e)} style={{ margin:`0 ${GAP/2}px` }} />
            </>
          )}

          {/* CENTER: the slides, straight on the grey stage (as Kalvi) */}
          <div style={{ flex:pdfFlex, minWidth:0, transition:"flex 0.05s", position:"relative", display:"flex", flexDirection:split, overflow:"hidden" }}>
            <div style={stageStyle(board)}>
            {/* Slide display area — the grey stage, dark and edge to edge in full view */}
            <div onContextMenu={canAnnotate && !isLibreShow ? openSlideMenu : undefined}
              style={{ flex:1, overflow:"auto", display:"flex", alignItems:"center", justifyContent:"center", padding: isFullscreen ? 0 : 6, background: isFullscreen ? "#101114" : "transparent", position:"relative" }}>

              {/* Auto-converting spinner */}
              {autoConverting && (
                <div style={{ textAlign:"center",padding:"48px 24px" }}>
                  <div style={{ width:56,height:56,border:"4px solid rgba(249,115,22,0.15)",borderTopColor:"#F97316",borderRadius:"50%",animation:"spin 0.75s linear infinite",margin:"0 auto 20px" }} />
                  <p style={{ fontSize:15,fontWeight:700,color:"#1f2937",marginBottom:6 }}>Converting presentation…</p>
                  <p style={{ fontSize:12,color:"#9ca3af",margin:0 }}>This may take 30–60 seconds on first load</p>
                </div>
              )}

              {/* Auto-convert error */}
              {autoConvertError && !autoConverting && (
                <div style={{ textAlign:"center",padding:"48px 24px",maxWidth:400 }}>
                  <div style={{ width:64,height:64,borderRadius:18,background:"#FEF2F2",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 16px" }}>
                    <FileText size={28} style={{ color:"#ef4444" }} />
                  </div>
                  <p style={{ fontWeight:700,color:"#1f2937",marginBottom:8,fontSize:15 }}>Conversion failed</p>
                  <p style={{ color:"#6b7280",fontSize:12,marginBottom:20,lineHeight:1.5 }}>{autoConvertError}</p>
                  <button
                    onClick={() => {
                      delete autoCache.current[pptUrl]
                      setAutoSlideImages([])
                      setAutoConvertError(null)
                      setRetryCount(c => c + 1)
                    }}
                    style={{ marginRight:10,padding:"10px 20px",background:"linear-gradient(135deg,#F97316,#EA580C)",color:"white",border:"none",borderRadius:10,fontWeight:600,cursor:"pointer",fontSize:13 }}
                  >
                    Retry
                  </button>
                  {onDownload && <button onClick={onDownload} style={{ padding:"10px 20px",background:"#4B5563",color:"white",border:"none",borderRadius:10,fontWeight:600,cursor:"pointer",fontSize:13 }}>
                    Download instead
                  </button>}
                </div>
              )}

              {/* Iframe fallback mode — only when not auto-converting and no error and no slide images */}
              {!showMode && !useImageMode && !autoConverting && !autoConvertError && (
                <>
                  {iframeLoading && (
                    <div style={{ position:"absolute",top:"50%",left:"50%",transform:"translate(-50%,-50%)",textAlign:"center",zIndex:10 }}>
                      <div style={{ width:42,height:42,border:"3px solid rgba(249,115,22,0.15)",borderTopColor:"#F97316",borderRadius:"50%",animation:"spin 0.75s linear infinite",margin:"0 auto 14px" }} />
                      <p style={{ fontSize:13,color:"#6b7280",margin:0,fontWeight:500 }}>Loading presentation…</p>
                    </div>
                  )}
                  {iframeError && !iframeLoading && (
                    <div style={{ textAlign:"center",padding:"48px 24px" }}>
                      <div style={{ width:64,height:64,borderRadius:18,background:"#FEF2F2",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 16px" }}>
                        <FileText size={28} style={{ color:"#ef4444" }} />
                      </div>
                      <p style={{ fontWeight:700,color:"#1f2937",marginBottom:8,fontSize:15 }}>Could not load presentation</p>
                      <p style={{ color:"#6b7280",fontSize:12,marginBottom:20,lineHeight:1.5 }}>{iframeError}</p>
                      {!useGoogleViewer && isDirectPPT && (
                        <button onClick={() => { setUseGoogleViewer(true); setIframeLoading(true); setIframeError(null) }}
                          style={{ marginRight:12,padding:"10px 20px",background:"linear-gradient(135deg,#F97316,#EA580C)",color:"white",border:"none",borderRadius:10,fontWeight:600,cursor:"pointer",fontSize:13 }}>
                          Switch to Google Viewer
                        </button>
                      )}
                      {onDownload && <button onClick={onDownload} style={{ padding:"10px 20px",background:"#4B5563",color:"white",border:"none",borderRadius:10,fontWeight:600,cursor:"pointer",fontSize:13 }}>
                        Download instead
                      </button>}
                    </div>
                  )}
                  {!iframeError && (
                    <div style={{ width:"100%",height:"100%",minHeight:"var(--slide-min, 400px)",background:"white",borderRadius:8,overflow:"hidden",boxShadow:"0 6px 24px rgba(0,0,0,0.12)" }}>
                      <iframe
                        key={iframeUrl}
                        src={iframeUrl}
                        title={title}
                        style={{ width:"100%",height:"100%",border:"none",background:"white" }}
                        allow="fullscreen"
                        // These pages send COEP: Microsoft's / Google's viewer loads only as a credentialless frame.
                        {...{ credentialless: "" }}
                        onLoad={() => { setIframeLoading(false); setIframeError(null) }}
                        onError={() => {
                          setIframeLoading(false)
                          setIframeError(!useGoogleViewer && isDirectPPT
                            ? "Office Online viewer failed. Try switching to Google Viewer."
                            : "Unable to load presentation. Please download the file.")
                        }}
                      />
                    </div>
                  )}
                </>
              )}

              {/* LibreOffice slideshow / Office Online (Course Setup › PPT › Viewer) */}
              {showMode && (
                <PptShowFrame key={showMode} ref={showRef} pptUrl={pptUrl} mode={showMode} title={title} onUnavailable={showAnotherWay} canUpload={teacherMode}
                  onState={s => { setShowState(s); setCurrentSlide(s.slide) }} overlay={<>{showCover}{isLibreShow && !!totalSlides && <DrawLayer wb={wb} page={pageKey(currentSlide)} />}</>}
                  limit={limit ?? end} stay={atLimit} onBlocked={() => (atLimit ? showStrictNotice() : nextSlideRef.current())} />
              )}

              {/* Slide image */}
              {totalSlides > 0 && currentImageUrl && (
                <div
                  style={{
                    display:"flex", alignItems:"center", justifyContent:"center",
                    width:"100%", height:"100%",
                  }}
                >
                  <div
                    style={{
                      transform: `scale(${slideScale})`,
                      transformOrigin: "center center",
                      transition: "transform 0.2s ease",
                      boxShadow: "0 6px 32px rgba(0,0,0,0.18)",
                      borderRadius: 8,
                      overflow: "hidden",
                      background: "white",
                      display: "inline-flex",
                      position: "relative",
                    }}
                  >
                    {/* Loading spinner while image loads */}
                    {!imgLoaded && !imgError && (
                      <div style={{ width:640, maxWidth:"calc(100vw - 48px)", height:480, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:14, background:"white" }}>
                        <div style={{ width:40,height:40,border:"3px solid rgba(249,115,22,0.15)",borderTopColor:"#F97316",borderRadius:"50%",animation:"spin 0.75s linear infinite" }} />
                        <p style={{ fontSize:13,color:"#6b7280",margin:0,fontWeight:500 }}>Loading slide {currentSlide}…</p>
                      </div>
                    )}

                    {/* Error state */}
                    {imgError && (
                      <div style={{ width:640,maxWidth:"calc(100vw - 48px)",height:480,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:12,background:"white" }}>
                        <FileText size={32} style={{ color:"#ef4444" }} />
                        <p style={{ fontSize:13,color:"#6b7280",margin:0 }}>Failed to load slide {currentSlide}</p>
                      </div>
                    )}

                    <img
                      key={currentImageUrl}
                      src={currentImageUrl}
                      alt={`Slide ${currentSlide}`}
                      onLoad={() => { setImgLoaded(true); setImgError(false) }}
                      onError={() => { setImgLoaded(true); setImgError(true) }}
                      style={{
                        display: imgLoaded && !imgError ? "block" : "none",
                        maxWidth: "100%",
                        maxHeight: "var(--slide-max, calc(100vh - 180px))",
                        width: "auto",
                        height: "auto",
                        userSelect: "none",
                        draggable: false,
                      } as React.CSSProperties}
                    />
                    {imgLoaded && !imgError && <DrawLayer wb={wb} page={pageKey(currentSlide)} />}
                  </div>
                </div>
              )}
            </div>

            {/* What there is with this slide, pinned to its corner (not scrolled with it) */}
            <div style={{ position:"absolute", right:18, bottom:18, zIndex:40, display:"flex", flexDirection:"column", alignItems:"flex-end", gap:10, maxWidth:"calc(100% - 36px)" }}>
              {/* Student: a quiz left open, the trainer's quiz on a slide further on, or this slide's answers */}
              {!teacherMode && !quiz.open && !openExercise && (<>
                {hold?.quiz && upTo !== null && currentSlide < hold.quiz && hold.quiz === end && quiz.leftOn(hold.quiz) ? (
                  <QuizPill title="Quiz now" note={`On slide ${hold.quiz}, with your trainer`} onClick={() => jumpTo(hold.quiz!)} />
                ) : quiz.waiting ? (
                  <QuizPill title={quiz.waiting.place === currentSlide ? "Quiz time!" : "Finish your quiz"}
                    note={[quiz.waiting.place !== currentSlide && `Slide ${quiz.waiting.place}`, `${quiz.waiting.left} question${quiz.waiting.left > 1 ? "s" : ""} left`, quiz.waiting.more && `+${quiz.waiting.more} more`].filter(Boolean).join(" · ")}
                    onClick={() => quiz.show(quiz.waiting!.place)} />
                ) : quiz.done && slideShown ? (
                  <QuizDone {...quiz.done} onClick={() => quiz.show(currentSlide)} />
                ) : null}
              </>)}
              <WhiteboardElsewhere wb={wb} onGo={jumpTo} />
              <InkBar wb={wb} />
              <WhiteboardPill wb={wb} />
              {/* The student's own notes */}
              {notesEnabled && fileId && resourceNotes.length > 0 && (
                <AnchorNoteIndicator
                  flow
                  notes={resourceNotes}
                  mode="page"
                  currentValue={currentSlide}
                  unitLabel="slide"
                  onOpenPanel={(noteId) => {
                    clearQuiz()
                    const fallback = resourceNotes.find(n => n.anchor?.page === currentSlide)
                    setPendingFilterNoteId(noteId || fallback?._id || null)
                    setNotesOpen(true)
                    onNotesStateChange?.(true)
                  }}
                />
              )}
            </div>

            {/* Teacher mode: blinking badges — this slide has MCQs / an exercise.
                Student: the slide's exercise, to reopen after closing it. */}
            {teacherMode ? (
              <CornerBadges
                top={bar.shown ? 104 : 14}
                mcqCount={mcqsHere}
                exerciseCount={exerciseEnabled && exerciseOn(currentSlide) ? exerciseOn(currentSlide)!.questions.length : null}
                onMcq={() => setLiveMcqAt(currentSlide)}
                onExercise={() => setExerciseEditSlide(currentSlide)}
                onPoll={() => openPoll(currentSlide)}
                onCloud={() => openPoll(currentSlide, false, pollsOn(currentSlide).length)}
                pollCount={pollsOn(currentSlide).length}
                cloudCount={cloudsOn(currentSlide).length}
              />
            ) : exerciseEnabled && exerciseOn(currentSlide) && !openExercise && !quiz.open && (
              <CornerBadges
                top={bar.shown ? 104 : 14}
                mcqCount={0}
                exerciseCount={exerciseOn(currentSlide)!.questions.length}
                onMcq={() => {}}
                onExercise={() => { shownExercises.current.add(currentSlide); setOpenExercise(exerciseOn(currentSlide)!) }}
                exerciseTitle="Open this slide's coding exercise"
              />
            )}
            </div>
            <BoardArea wb={wb} />

            {/* The trainer's live poll of the slide */}
            {pollAt !== null && (
              <LivePollWindow
                fileId={fileId}
                label={`Slide ${pollAt}`}
                questions={pollQuestionsOf(liveOn(pollAt), fileId, pollAt)}
                from={pollFrom}
                onClose={closePoll}
              />
            )}
          </div>

          {/* RIGHT: Notes Panel */}
          {notesOpen && notesEnabled && (
            <>
              <div className={`ppt-viewer-resize-handle ppt-viewer-resize-handle-blue fq-aside${draggingHandle==="right"?" dragging":""}`} onMouseDown={e => startDrag("right", e)} style={{ margin:`0 ${GAP/2}px` }} />
              <div className="panel-card ppt-side-panel fq-aside" style={{ flex:notesFlexActual, transition:"flex 0.05s", minWidth:180 }}>
                <PanelHeader bgClass="panel-header-blue" onClose={() => { setNotesOpen(false); onNotesStateChange?.(false) }}>
                  <div style={{ display:"flex",alignItems:"center",gap:7 }}>
                    <div style={{ width:26,height:26,borderRadius:8,background:"linear-gradient(135deg,#F97316,#EA580C)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0 }}>
                      <BookOpen size={12} style={{ color:"white" }} />
                    </div>
                    <span style={{ fontSize:13,fontWeight:700,color:"#9A3412" }}>Notes</span>
                  </div>
                </PanelHeader>
                <div style={{ flex:1, overflow:"hidden" }}>
                  <NotesPanel
                    isOpen={true}
                    onClose={() => { setNotesOpen(false); onNotesStateChange?.(false) }}
                    isDraggable={false}
                    initialNoteData={shouldLoadSavedNote ? localStorage.getItem("lastCreatedNote") : null}
                    resourceContext={fileId ? {
                      resourceId: fileId,
                      resourceType: 'ppt',
                      currentAnchor: { page: currentSlide },
                      onJumpTo: (a) => { if (a.page != null) goToSlide(a.page) },
                      onNotesChanged: () => setNotesVersion(v => v + 1),
                    } : null}
                    filterNoteId={pendingFilterNoteId}
                  />
                </div>
              </div>
            </>
          )}
          {/* Student: the slide's quiz */}
          {quiz.open && (
            <div className="fq-dock">
              <QuizCard
                key={quiz.open.place}
                label={`Slide ${quiz.open.place}`}
                questions={quiz.open.questions}
                answers={quiz.answers}
                saving={quiz.saving}
                focus={quiz.open.byHand}
                back="Back to the slide"
                onAnswer={quiz.answer}
                onLater={quiz.later}
                onClose={quiz.close}
              />
            </div>
          )}
        </div>

        <WhiteboardBar wb={wb} onGo={jumpTo} />
        <WhiteboardQuestion wb={wb} />

        {/* Teacher mode: right-click menu and the slide's MCQ editor */}
        {teacherMode && slideMenu && (
          <SlideMenu
            menu={slideMenu}
            word="Slide"
            pollCount={pollsOn(slideMenu.position).length}
            cloudCount={cloudsOn(slideMenu.position).length}
            mcqCount={teacherMcqsOn(slideMenu.position).length}
            exerciseCount={exerciseOn(slideMenu.position)?.questions.length || 0}
            hasExercise={!!exerciseOn(slideMenu.position)}
            mcqEnabled={mcqEnabled}
            exerciseEnabled={exerciseEnabled}
            onPoll={slide => editPoll(slide, false)}
            onCloud={slide => editPoll(slide, true)}
            onMcq={slide => setMcqEditSlide(slide)}
            onExercise={slide => setExerciseEditSlide(slide)}
            onClose={() => setSlideMenu(null)}
          />
        )}
        {teacherMode && pollEditAt !== null && (
          <FileMCQAnnotationForm
            positionValue={pollEditAt}
            positionLabel={`Slide ${pollEditAt}`}
            positionField="pageNumber"
            entityType={entityType}
            entityId={entityId}
            tabType={tabType}
            subcategory={subcategory}
            folderPath={folderPath}
            fileId={fileId}
            apiBaseUrl={apiBaseUrl}
            cloud={cloudEdit}
            initialQuestions={(cloudEdit ? cloudsOn : pollsOn)(pollEditAt)}
            onQuestionsChanged={() => {}}
            savePoll={questions => savePoll(pollEditAt, questions, cloudEdit)}
            onClose={() => setPollEditAt(null)}
          />
        )}
        {teacherMode && reportOpen && (
          <FileReport target={exTarget} trail={hierarchy} mcqEnabled={mcqEnabled} exerciseEnabled={exerciseEnabled}
            onGo={pagerShown && totalSlides ? n => { setLiveMcqAt(null); setExerciseEditSlide(null); goToSlide(n) } : undefined} onClose={() => setReportOpen(false)} />
        )}
        {/* The trainer's Live MCQ window of the slide; out of the way of its report and its editor */}
        {teacherMode && liveMcqAt !== null && !reportOpen && mcqEditSlide === null && (
          <LiveMcq target={exTarget} place={liveMcqAt} label={`Slide ${liveMcqAt}`} onPlace inClass={!!strictClass?.on && strictClass.way !== "upto" && liveMcqAt === currentSlide}
            onEdit={() => setMcqEditSlide(liveMcqAt)} onReport={() => setReportOpen(true)} onClose={() => setLiveMcqAt(null)} />
        )}
        {teacherMode && mcqEditSlide !== null && (
          <FileMCQAnnotationForm
            positionValue={mcqEditSlide}
            positionLabel={`Slide ${mcqEditSlide}`}
            positionField="pageNumber"
            entityType={entityType}
            entityId={entityId}
            tabType={tabType}
            subcategory={subcategory}
            folderPath={folderPath}
            fileId={fileId}
            apiBaseUrl={apiBaseUrl}
            initialQuestions={teacherMcqsOn(mcqEditSlide)}
            onQuestionsChanged={updated => {
              const slide = mcqEditSlide
              setTeacherMcqs(prev => [...prev.filter(q => getMcqSlide(q) !== slide), ...updated])
            }}
            onClose={() => { setMcqEditSlide(null); reloadTeacherMcqs() }}
          />
        )}
        {teacherMode && exerciseEditSlide !== null && !reportOpen && (
          <ManageSlideExercise
            target={exTarget}
            position={exerciseEditSlide}
            word="Slide"
            existing={exerciseOn(exerciseEditSlide)}
            configuredLanguages={configuredLanguages}
            hierarchy={hierarchy}
            onChanged={reloadExercises}
            onReport={() => setReportOpen(true)}
            onClose={() => { setExerciseEditSlide(null); reloadExercises() }}
          />
        )}
        {/* Student: the slide's exercise, a small window over the slide */}
        {!teacherMode && openExercise && (
          <SlideExercisePopup
            exercise={openExercise}
            word="Slide"
            apiBaseUrl={apiBaseUrl}
            onAttempt={reloadExercises}
            onClose={() => setOpenExercise(null)}
          />
        )}
      </div>
    </>
  )
}
