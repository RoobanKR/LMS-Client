"use client"

import React, { useState, useEffect, useRef, useCallback } from "react"
import {
  X, Download, Maximize, Minimize, FileText,
  Sparkles, MessageCircle,
  BookOpen, RefreshCw, ExternalLink, AlertCircle, Loader2,
} from "lucide-react"
import NotesPanel from "./notes-panel"
import SummaryChat from "./summary-chat"
import AIChat from "./ai-chat"
import ViewerBar, { BarButton, BarClose, type ViewerPager } from "./ViewerBar"
import { API_ORIGIN } from '@/lib/apiBase'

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
const buildViewerUrl = (url: string, engine: "ms" | "google") => {
  const encoded = encodeURIComponent(url)
  return engine === "ms"
    ? `https://view.officeapps.live.com/op/embed.aspx?src=${encoded}`
    : `https://docs.google.com/gview?url=${encoded}&embedded=true`
}

const safeDownloadName = (name: string) => name.replace(/\.ocx$/i, ".docx")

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
}: WordViewerProps) {

  // ── Image-pipeline state (Word → PDF → images via backend)
  const [pageImages, setPageImages] = useState<string[]>([])
  const [converting, setConverting] = useState(false)
  const [convertError, setConvertError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [imgLoaded, setImgLoaded] = useState(false)
  const [imgError, setImgError] = useState(false)
  const [pageScale, setPageScale] = useState(1)
  const imageCache = useRef<Record<string, string[]>>({})
  const useImageMode = pageImages.length > 0
  const totalPages = pageImages.length

  // ── Iframe fallback state
  const [engine, setEngine] = useState<"ms" | "google">("ms")
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [iframeKey, setIframeKey] = useState(0)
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

  // ── Auto-convert Word → PDF → images on open
  useEffect(() => {
    if (!fileUrl) return
    if (imageCache.current[fileUrl]) {
      setPageImages(imageCache.current[fileUrl])
      return
    }

    let cancelled = false
    setConverting(true)
    setConvertError(null)

    ;(async () => {
      try {
        const res = await fetch(`${API_ORIGIN}/api/ppt/convert`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pptUrl: fileUrl }),
        })
        const data = await res.json()
        if (cancelled) return
        if (data.success && data.slideImages?.length > 0) {
          imageCache.current[fileUrl] = data.slideImages
          setPageImages(data.slideImages)
        } else {
          setConvertError(data.error || 'Conversion failed')
        }
      } catch (err: any) {
        if (!cancelled) setConvertError(err.message)
      } finally {
        if (!cancelled) setConverting(false)
      }
    })()

    return () => { cancelled = true }
  }, [fileUrl, retryCount])

  // ── Page navigation helpers
  const goToPage = useCallback((n: number) => {
    const clamped = Math.max(1, Math.min(totalPages || 1, n))
    if (clamped === currentPage) return
    setCurrentPage(clamped)
    setImgLoaded(false)
    setImgError(false)
  }, [totalPages, currentPage])

  // ── Preload adjacent page images
  useEffect(() => {
    if (!useImageMode) return
    const next = pageImages[currentPage]
    const prev = pageImages[currentPage - 2]
    if (next) { new window.Image().src = next }
    if (prev) { new window.Image().src = prev }
  }, [useImageMode, currentPage, pageImages])

  // ── Reset on fileUrl change
  useEffect(() => {
    setLoading(true); setLoadError(false); setEngine("ms"); setIframeKey(k => k + 1)
    setPageImages([]); setCurrentPage(1); setConvertError(null)
  }, [fileUrl])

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

  // ── Keyboard: → PageDown next page, ← PageUp back (page images only — ↑ ↓
  // scroll the page, as Kalvi), F full view. Not while typing (the page box,
  // notes, AI chat).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return
      if (useImageMode && (e.key === "ArrowRight" || e.key === "PageDown")) { e.preventDefault(); goToPage(currentPage + 1) }
      if (useImageMode && (e.key === "ArrowLeft"  || e.key === "PageUp"))   { e.preventDefault(); goToPage(currentPage - 1) }
      if (e.key === "f" || e.key === "F") { e.preventDefault(); handleFullscreen() }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useImageMode, currentPage, goToPage, isFullscreen])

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

  // ── iframe callbacks
  const handleLoad = () => setLoading(false)
  const handleError = () => {
    if (engine === "ms") { setEngine("google"); setIframeKey(k => k + 1); setLoading(true); setLoadError(false) }
    else { setLoading(false); setLoadError(true) }
  }

  const handleReload = () => {
    setLoading(true); setLoadError(false); setEngine("ms"); setIframeKey(k => k + 1)
  }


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
  const viewerUrl = buildViewerUrl(fileUrl, engine)

  // ── The bar over the pages (ViewerBar, as Kalvi): ‹ Prev [n] of N Next ›
  // over the page images; the Office / Google fallback pages itself.
  const pager: ViewerPager | null = useImageMode || converting ? {
    word: "Page",
    page: currentPage,
    total: totalPages,
    onPage: goToPage,
    onPrev: () => goToPage(currentPage - 1),
    onNext: () => goToPage(currentPage + 1),
    atStart: currentPage <= 1,
    atEnd: currentPage >= totalPages,
    disabled: !useImageMode,
    zoom: useImageMode ? {
      value: pageScale, min: 0.5, max: 3,
      onIn: () => setPageScale(s => Math.min(3, s + 0.25)),
      onOut: () => setPageScale(s => Math.max(0.5, s - 0.25)),
    } : undefined,
  } : null

  return (
    <>
      <style>{GLOBAL_STYLES}</style>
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
        <ViewerBar
          trail={hierarchy}
          title={fileName}
          subtitle={!useImageMode && !converting && !convertError ? `Shown with ${engine === "ms" ? "Office Online" : "Google Docs"}` : undefined}
          pager={pager}
          actions={
            <>
              {/* Office / Google fallback: reload it, or open the file in a new tab */}
              {!useImageMode && !converting && (
                <>
                  <BarButton icon={<RefreshCw size={14} />} label="Reload" title="Reload document" onClick={handleReload} extra />
                  <BarButton icon={<ExternalLink size={14} />} label="New tab" title="Open in new tab" extra
                    onClick={() => window.open(fileUrl, "_blank", "noopener,noreferrer")} />
                </>
              )}
              {/* Download — only for a file whose Allow Download is on */}
              {onDownload && <BarButton icon={<Download size={14} />} label="Download" onClick={onDownload} iconOnly />}
              {showAIButton && <BarButton icon={<Sparkles size={14} />} label="AI Assistant" on={aiOpen} onClick={handleAIToggle} extra />}
              {notesEnabled && (
                <BarButton icon={<BookOpen size={14} />} label="Notes" on={notesOpen} onClick={handleNotesToggle}
                  title={notesOpen ? "Close notes" : "Your notes on this file"} />
              )}
              <BarButton icon={isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
                label={isFullscreen ? "Exit full view" : "Full view"}
                title={isFullscreen ? "Exit full view (Esc)" : "Full view (F)"} onClick={handleFullscreen} iconOnly />
              <BarClose onClick={handleClose} />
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

            {/* Viewer body */}
            <div style={{ flex:1, overflow:"auto", display:"flex", alignItems:"center", justifyContent:"center", padding: useImageMode && !isFullscreen ? 6 : 0, background: isFullscreen ? "#101114" : useImageMode ? "transparent" : "#F0F0F0", position:"relative", minHeight:0 }}>

              {/* ── Image mode: converting spinner */}
              {converting && (
                <div style={{ textAlign:"center", padding:"48px 24px" }}>
                  <div style={{ width:56,height:56,border:"4px solid rgba(249,115,22,0.15)",borderTopColor:"#F97316",borderRadius:"50%",animation:"spin 0.75s linear infinite",margin:"0 auto 20px" }} />
                  <p style={{ fontSize:15, fontWeight:700, color:"#1f2937", marginBottom:6 }}>Converting document…</p>
                  <p style={{ fontSize:12, color:"#9ca3af", margin:0 }}>This may take 30–60 seconds on first load</p>
                </div>
              )}

              {/* ── Image mode: convert error */}
              {convertError && !converting && !useImageMode && (
                <div style={{ textAlign:"center", padding:"48px 24px", maxWidth:400 }}>
                  <div style={{ width:64,height:64,borderRadius:18,background:"#FEF2F2",display:"flex",alignItems:"center",justifyContent:"center",margin:"0 auto 16px" }}>
                    <FileText size={28} style={{ color:"#ef4444" }} />
                  </div>
                  <p style={{ fontWeight:700, color:"#1f2937", marginBottom:8, fontSize:15 }}>Conversion failed</p>
                  <p style={{ color:"#6b7280", fontSize:12, marginBottom:20, lineHeight:1.5 }}>{convertError}</p>
                  <button
                    onClick={() => { delete imageCache.current[fileUrl]; setConvertError(null); setRetryCount(c => c + 1) }}
                    style={{ marginRight:10, padding:"10px 20px", background:"linear-gradient(135deg,#F97316,#FB923C)", color:"white", border:"none", borderRadius:10, fontWeight:600, cursor:"pointer", fontSize:13 }}
                  >
                    Retry
                  </button>
                  {onDownload && <button onClick={onDownload} style={{ padding:"10px 20px", background:"#4B5563", color:"white", border:"none", borderRadius:10, fontWeight:600, cursor:"pointer", fontSize:13 }}>
                    Download instead
                  </button>}
                </div>
              )}

              {/* ── Image mode: slide image */}
              {useImageMode && !converting && (
                <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"center", width:"100%", minHeight:"100%" }}>
                  <div style={{
                    width: `${Math.round(pageScale * 100)}%`,
                    transition: "width 0.2s ease",
                    boxShadow: "0 6px 32px rgba(0,0,0,0.18)",
                    borderRadius: 8,
                    overflow: "hidden",
                    background: "white",
                  }}>
                    {!imgLoaded && !imgError && (
                      <div style={{ width:"100%", paddingBottom:"75%", position:"relative", background:"white" }}>
                        <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:14 }}>
                          <div style={{ width:40,height:40,border:"3px solid rgba(249,115,22,0.15)",borderTopColor:"#F97316",borderRadius:"50%",animation:"spin 0.75s linear infinite" }} />
                          <p style={{ fontSize:13, color:"#6b7280", margin:0, fontWeight:500 }}>Loading page {currentPage}…</p>
                        </div>
                      </div>
                    )}
                    {imgError && (
                      <div style={{ width:"100%", paddingBottom:"75%", position:"relative", background:"white" }}>
                        <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:12 }}>
                          <FileText size={32} style={{ color:"#ef4444" }} />
                          <p style={{ fontSize:13, color:"#6b7280", margin:0 }}>Failed to load page {currentPage}</p>
                        </div>
                      </div>
                    )}
                    <img
                      key={pageImages[currentPage - 1]}
                      src={pageImages[currentPage - 1]}
                      alt={`Page ${currentPage}`}
                      onLoad={() => { setImgLoaded(true); setImgError(false) }}
                      onError={() => { setImgLoaded(true); setImgError(true) }}
                      style={{
                        display: imgLoaded && !imgError ? "block" : "none",
                        width: "100%",
                        height: "auto",
                        userSelect: "none",
                      } as React.CSSProperties}
                    />
                  </div>
                </div>
              )}

              {/* ── Iframe fallback: only when not yet converted and not converting */}
              {!useImageMode && !converting && !convertError && (
                <>
                  {loading && !loadError && (
                    <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", background:"#F9FAFB", zIndex:2, gap:12 }}>
                      <div style={{ width:48, height:48, borderRadius:12, background:"rgba(249,115,22,0.10)", display:"flex", alignItems:"center", justifyContent:"center" }}>
                        <Loader2 size={22} style={{ color:"#F97316", animation:"spin 1s linear infinite" }} />
                      </div>
                      <p style={{ fontSize:13, fontWeight:600, color:"#374151", margin:0 }}>Loading document…</p>
                      <p style={{ fontSize:11, color:"#9CA3AF", margin:0 }}>This may take a few seconds</p>
                    </div>
                  )}
                  {loadError && (
                    <div style={{ position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", background:"#F9FAFB", zIndex:2, gap:16 }}>
                      <div style={{ width:56, height:56, borderRadius:16, background:"rgba(239,68,68,0.08)", border:"1.5px solid rgba(239,68,68,0.20)", display:"flex", alignItems:"center", justifyContent:"center" }}>
                        <AlertCircle size={26} style={{ color:"#EF4444" }} />
                      </div>
                      <div style={{ textAlign:"center" }}>
                        <p style={{ fontSize:14, fontWeight:700, color:"#1A1A1E", margin:"0 0 4px" }}>Could not preview this document</p>
                        <p style={{ fontSize:12, color:"#8F8F9A", margin:0 }}>The file URL may not be publicly accessible for online preview.</p>
                      </div>
                      <div style={{ display:"flex", gap:8 }}>
                        <button onClick={handleReload} style={{ padding:"8px 16px", borderRadius:10, border:"1.5px solid #E5E7EB", background:"#fff", cursor:"pointer", fontSize:12, fontWeight:700, color:"#374151" }}>
                          Try again
                        </button>
                        {onDownload && <button onClick={onDownload} style={{ padding:"8px 16px", borderRadius:10, border:"none", background:"#F97316", cursor:"pointer", fontSize:12, fontWeight:700, color:"#fff", display:"flex", alignItems:"center", gap:6 }}>
                          <Download size={13} /> Download instead
                        </button>}
                      </div>
                    </div>
                  )}
                  {!loadError && (
                    <iframe
                      key={iframeKey}
                      src={viewerUrl}
                      title={fileName}
                      style={{ width:"100%", height:"100%", border:"none", display:"block" }}
                      onLoad={handleLoad}
                      onError={handleError}
                      allowFullScreen
                    />
                  )}
                </>
              )}
            </div>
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
      </div>
    </>
  )
}
