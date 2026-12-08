"use client"

// An uploaded PDF shown on the page: Other-type answers in Review Submission
// and in the student's own file preview. Every LMS page sends COEP
// (credentialless, for Pyodide), and the API's storage files don't opt in, so
// a PDF put in an <iframe> is blocked and the frame stays blank. pdf.js (the
// build pdf-viewer.tsx and word-viewer.tsx load, shared on window) fetches it
// over CORS instead, which COEP allows, and draws each page on a canvas as it
// scrolls into view.

import { useEffect, useRef, useState, type CSSProperties } from "react"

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
      s.onerror = () => { pdfJsLoading = null; reject(new Error("pdf.js could not be loaded")) }
      document.head.appendChild(s)
    })
  }
  return pdfJsLoading
}

type Props = {
  url: string
  name?: string
  /** Height of the scrolling box: px or any CSS length. */
  height?: number | string
  /** Thin border + rounded corners (off inside a modal that has its own frame). */
  framed?: boolean
}

export default function UploadedPdfPreview({ url, name, height = 520, framed = true }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  const [doc, setDoc] = useState<any>(null)
  const [ratio, setRatio] = useState(1.414)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)

  // ── The document: one plain GET (no range requests, so no CORS preflight)
  useEffect(() => {
    let cancelled = false
    let task: any = null
    setDoc(null)
    setFailed(false)
    ;(async () => {
      try {
        const lib = await loadPdfJs()
        if (cancelled) return
        task = lib.getDocument({ url, withCredentials: false, disableRange: true, disableStream: true })
        const d = await task.promise
        const first = await d.getPage(1)
        if (cancelled) return
        const v = first.getViewport({ scale: 1 })
        if (v.width > 0) setRatio(v.height / v.width)
        setDoc(d)
      } catch {
        if (!cancelled) setFailed(true)
      }
    })()
    // Destroying the loading task frees the document too (pdf.js).
    return () => { cancelled = true; try { task?.destroy() } catch {} }
  }, [url, retry])

  // ── Pages fit the box's width
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    setBox(el)
    const read = () => setWidth(el.clientWidth)
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pageWidth = Math.max(0, Math.min(width - 24, 1100))
  const center: CSSProperties = {
    height: "100%", display: "flex", flexDirection: "column", alignItems: "center",
    justifyContent: "center", gap: 10, padding: 24, textAlign: "center", fontSize: 13, color: "#64748b",
  }

  return (
    <div
      ref={boxRef}
      role="document"
      aria-label={name || "PDF"}
      style={{
        height, overflowY: "scroll", overflowX: "hidden", background: "#f1f5f9",
        padding: "12px 0", boxSizing: "border-box",
        ...(framed ? { border: "1px solid #e2e8f0", borderRadius: 8 } : {}),
      }}
    >
      {failed ? (
        <div style={center}>
          <span>This PDF could not be shown here.</span>
          <span style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => setRetry((n) => n + 1)}
              style={{ padding: "6px 12px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", color: "#334155", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
            >
              Try again
            </button>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ padding: "6px 12px", borderRadius: 6, background: "#4f46e5", color: "#fff", fontSize: 12, fontWeight: 600, textDecoration: "none" }}
            >
              Open in a new tab
            </a>
          </span>
        </div>
      ) : !doc || pageWidth <= 0 ? (
        <div style={center}>Loading PDF…</div>
      ) : (
        Array.from({ length: doc.numPages }, (_, i) => (
          <PdfPage key={i} doc={doc} pageNo={i + 1} total={doc.numPages} width={pageWidth} ratio={ratio} root={box} />
        ))
      )}
    </div>
  )
}

function PdfPage({ doc, pageNo, total, width, ratio, root }: {
  doc: any
  pageNo: number
  total: number
  width: number
  ratio: number
  root: HTMLDivElement | null
}) {
  const holderRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(pageNo === 1)
  const [drawnHeight, setDrawnHeight] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)

  // Drawn only once it comes near the view, so a long scan stays light.
  useEffect(() => {
    if (near) return
    const el = holderRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect() } },
      { root, rootMargin: "800px 0px" },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [near, root])

  // Drawn off screen, then copied over, so a redraw never flashes white.
  // Sharp on a high-density screen without a canvas too large for a phone.
  useEffect(() => {
    if (!near || width <= 0) return
    let off = false
    let task: any = null
    ;(async () => {
      try {
        const page = await doc.getPage(pageNo)
        if (off) return
        const scale = width / page.getViewport({ scale: 1 }).width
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
        c.getContext("2d")?.drawImage(back, 0, 0)
        setDrawnHeight(Math.floor(css.height))
        setFailed(false)
      } catch (e: any) {
        if (!off && e?.name !== "RenderingCancelledException") setFailed(true)
      }
    })()
    return () => { off = true; try { task?.cancel() } catch {} }
  }, [doc, pageNo, width, near])

  return (
    <div style={{ width, margin: "0 auto 12px" }}>
      <div
        ref={holderRef}
        style={{
          position: "relative", width, height: drawnHeight ?? Math.round(width * ratio),
          background: "#fff", boxShadow: "0 1px 3px rgba(15, 23, 42, 0.18)",
        }}
      >
        <canvas ref={canvasRef} style={{ display: "block", width: "100%", height: "100%" }} />
        {failed && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "#64748b" }}>
            Page {pageNo} could not be drawn.
          </div>
        )}
      </div>
      {total > 1 && (
        <div style={{ textAlign: "center", fontSize: 11, color: "#94a3b8", marginTop: 4 }}>
          {pageNo} / {total}
        </div>
      )}
    </div>
  )
}
