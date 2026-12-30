"use client"

// The files a student uploaded, on the grading page: a card per file with View
// and Download. View opens the file under its card, in the page; a ZIP opens
// like a folder. Full view shows the same viewer on the whole screen.
//
// Student files are untrusted. HTML, SVG and scripts are never run: code is
// shown as text, an SVG only as a picture, and a blob made from a ZIP carries
// a type only when that type can't run anything (mediaTypeOf).

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import {
  AlertCircle, ArrowLeft, ChevronRight, Download, Eye, File as FileIcon, FileArchive, FileCode, FileSpreadsheet,
  FileText, Film, Folder, Image as ImageIcon, Loader2, Maximize2, Minimize2, Music, Presentation, X,
} from "lucide-react"
import UploadedPdfPreview from "@/app/lms/pages/courses/coursesdetailedview/components/UploadedPdfPreview"
import { extOf, kindOf, mediaTypeOf, sizeLabel, type FileKind } from "./fileKinds"
import {
  checkWorkbook, FileProblem, loadFile, openZip, readText, saveBlob, type FileSource, type ZipFolders, type ZipItem,
} from "./fileBytes"
import { officePages, type OfficePages } from "./officePages"
import type { SheetData, SheetReply, SheetRequest } from "./sheetWorker"

export type StudentFile = { name: string; url: string; mimeType: string }

const ICONS: Record<FileKind, typeof FileIcon> = {
  pdf: FileText, slides: Presentation, word: FileText, sheet: FileSpreadsheet, image: ImageIcon, video: Film,
  audio: Music, text: FileCode, zip: FileArchive, unsupported: FileIcon, unknown: FileIcon,
}

/** The link is saved by the student's browser: only a web address is used. */
const webUrl = (url: string): string | null => {
  try {
    const u = new URL(url)
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null
  } catch {
    return null
  }
}

async function downloadSource(source: FileSource) {
  saveBlob(await loadFile(source), source.name)
}

// ── The cards ───────────────────────────────────────────────────────────────
export default function StudentFiles({ files }: { files: StudentFile[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  return (
    <div className="space-y-4">
      {files.map((file, i) => (
        <StudentFileCard
          key={`${i}:${file.url}`}
          file={file}
          open={openIndex === i}
          onToggle={() => setOpenIndex((cur) => (cur === i ? null : i))}
        />
      ))}
    </div>
  )
}

function StudentFileCard({ file, open, onToggle }: { file: StudentFile; open: boolean; onToggle: () => void }) {
  const url = webUrl(file.url)
  const name = file.name || "File"
  const kind = kindOf(name, file.mimeType)
  const Icon = ICONS[kind]
  const [saving, setSaving] = useState(false)
  const source = useMemo<FileSource>(() => ({ name, mime: file.mimeType || "", url, entry: null }), [name, file.mimeType, url])

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-200">
          <Icon className="h-5 w-5 text-slate-500" />
        </div>
        <div className="min-w-0 flex-1 basis-40">
          <p className="break-words text-sm font-medium text-slate-700">{name}</p>
          <p className="truncate text-xs text-slate-500">{file.mimeType || "Unknown type"}</p>
        </div>
        {url ? (
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={open}
              className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-blue-700"
            >
              {open ? <X className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {open ? "Close" : "View"}
            </button>
            <a
              href={url}
              download={name}
              target="_blank"
              rel="noopener noreferrer"
              onClick={async (e) => {
                // The browser saves a ZIP or Office file from its link. What it
                // would open in a tab instead (PDF, picture, text) is saved here.
                if (kind === "zip" || kind === "slides" || kind === "word" || kind === "unsupported") return
                e.preventDefault()
                if (saving) return
                setSaving(true)
                try { await downloadSource(source) } catch { window.open(url, "_blank", "noopener,noreferrer") }
                setSaving(false)
              }}
              className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-indigo-600"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              Download
            </a>
          </div>
        ) : (
          <span className="ml-auto text-xs text-slate-500">This file has no valid link.</span>
        )}
      </div>
      {open && url && <FileViewer source={source} onClose={onToggle} />}
    </div>
  )
}

// ── The viewer: where the user is, and Back / Full view ─────────────────────
type Place =
  | { type: "file"; name: string; source: FileSource }
  | { type: "folder"; name: string; folders: ZipFolders; path: string }

function FileViewer({ source, onClose }: { source: FileSource; onClose: () => void }) {
  const [places, setPlaces] = useState<Place[]>([{ type: "file", name: source.name, source }])
  const boxRef = useRef<HTMLDivElement>(null)
  // "page" = no Fullscreen API for elements (iPhone): the box covers the page instead
  const [full, setFull] = useState<"off" | "screen" | "page">("off")
  const here = places[places.length - 1]

  useEffect(() => {
    boxRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    const onChange = () => setFull(document.fullscreenElement === boxRef.current ? "screen" : "off")
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [])
  useEffect(() => {
    if (full !== "page") return
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") setFull("off") }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [full])

  const toggleFull = async () => {
    if (full === "screen") return void document.exitFullscreen().catch(() => {})
    if (full === "page") return setFull("off")
    // Some browsers refuse (iPhone), some never answer: then the box covers the page
    const box = boxRef.current!
    await Promise.race([
      Promise.resolve().then(() => box.requestFullscreen()).catch(() => {}),
      new Promise((done) => setTimeout(done, 1000)),
    ])
    if (document.fullscreenElement !== box) setFull("page")
  }

  const goTo = (index: number) => setPlaces((p) => p.slice(0, index + 1))
  const openItem = (item: ZipItem) =>
    setPlaces((p) => {
      const cur = p[p.length - 1]
      if (cur.type !== "folder") return p
      return [...p, item.entry
        ? { type: "file", name: item.name, source: { name: item.name, mime: "", url: null, entry: item.entry } }
        : { type: "folder", name: item.name, folders: cur.folders, path: item.path }]
    })
  // A ZIP that has been read takes the place of its own file, so Back leaves it
  const showFolders = useCallback((folders: ZipFolders) => {
    setPlaces((p) => [...p.slice(0, -1), { type: "folder", name: p[p.length - 1].name, folders, path: "" }])
  }, [])

  const button = "flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
  return (
    <div
      ref={boxRef}
      role="region"
      aria-label={`Viewer: ${source.name}`}
      className={`flex flex-col overflow-hidden bg-white ${
        full === "off" ? "mt-2 h-[520px] rounded-lg border border-slate-200" : full === "page" ? "fixed inset-0 z-[9999]" : "h-full w-full"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        {places.length > 1 && (
          <button type="button" className={button} onClick={() => goTo(places.length - 2)}>
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
        )}
        <nav aria-label="Folder path" className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-0.5 text-xs">
          {places.map((place, i) => (
            <span key={i} className="flex min-w-0 items-center gap-0.5">
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
              {i < places.length - 1 ? (
                <button type="button" onClick={() => goTo(i)} title={place.name} className="max-w-[180px] truncate rounded px-1 py-0.5 font-medium text-blue-600 hover:underline">
                  {place.name}
                </button>
              ) : (
                <span title={place.name} className="max-w-[260px] truncate px-1 py-0.5 font-semibold text-slate-700">{place.name}</span>
              )}
            </span>
          ))}
        </nav>
        {places.length > 1 && here.type === "file" && <SaveButton key={places.length + here.name} source={here.source} className={button} />}
        <button type="button" className={button} onClick={toggleFull}>
          {full === "off" ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
          {full === "off" ? "Full view" : "Exit full view"}
        </button>
        {full === "off" && (
          <button type="button" className={button} onClick={onClose} aria-label="Close viewer" title="Close">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1">
        {here.type === "folder"
          ? <FolderList key={`${places.length}:${here.path}`} items={here.folders.get(here.path) || []} onOpen={openItem} />
          : <FileBody key={`${places.length}:${here.name}`} source={here.source} onZip={showFolders} />}
      </div>
    </div>
  )
}

function SaveButton({ source, className }: { source: FileSource; className: string }) {
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle")
  return (
    <button
      type="button"
      className={className}
      disabled={state === "saving"}
      onClick={async () => {
        setState("saving")
        try { await downloadSource(source); setState("idle") } catch { setState("failed") }
      }}
    >
      {state === "saving" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
      {state === "failed" ? "Download failed" : "Download"}
    </button>
  )
}

// ── A folder ────────────────────────────────────────────────────────────────
function FolderList({ items, onOpen }: { items: ZipItem[]; onOpen: (item: ZipItem) => void }) {
  const [selected, setSelected] = useState<string | null>(null)
  const pointer = useRef("")
  const shownAt = useRef(0)
  useEffect(() => { shownAt.current = Date.now() }, [])

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button"))
    const at = rows.indexOf(document.activeElement as HTMLButtonElement)
    const next = rows[at + (e.key === "ArrowDown" ? 1 : -1)]
    if (next) { e.preventDefault(); next.focus() }
  }

  if (!items.length) return <Notice>This folder is empty.</Notice>
  return (
    <div className="flex h-full flex-col">
      <ul className="min-h-0 flex-1 overflow-y-auto p-2" onKeyDown={onKeyDown}>
        {items.map((item, i) => {
          const Icon = item.entry ? ICONS[kindOf(item.name)] : Folder
          return (
            <li key={`${i}:${item.path}`}>
              <button
                type="button"
                onPointerDown={(e) => { pointer.current = e.pointerType }}
                // Mouse: a click selects, a double click opens. Touch and the
                // keyboard (detail 0) have no double click: they open at once.
                onClick={(e) => {
                  if (e.detail === 0) return onOpen(item)
                  if (pointer.current === "mouse") return setSelected(item.path)
                  // The second tap of a double tap must not open what just came under it
                  if (Date.now() - shownAt.current > 400) onOpen(item)
                }}
                onDoubleClick={() => { if (pointer.current === "mouse") onOpen(item) }}
                className={`flex w-full select-none items-center gap-3 rounded-md px-3 py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  selected === item.path ? "bg-blue-100" : "hover:bg-slate-100"
                }`}
              >
                <Icon className={`h-5 w-5 shrink-0 ${item.entry ? "text-slate-500" : "fill-amber-300 text-amber-500"}`} />
                <span className="min-w-0 flex-1 break-words text-slate-700">{item.name}</span>
                <span className="shrink-0 text-xs text-slate-500">{item.entry ? sizeLabel(item.size) : "Folder"}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="border-t border-slate-200 px-4 py-1.5 text-xs text-slate-500">
        {items.length} item{items.length === 1 ? "" : "s"} · double click to open
      </p>
    </div>
  )
}

// ── One file ────────────────────────────────────────────────────────────────
function Notice({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <div role="status" className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-slate-600">
      {icon}
      {children}
    </div>
  )
}

const Loading = ({ text }: { text: string }) => (
  <Notice icon={<Loader2 className="h-6 w-6 animate-spin text-blue-600" />}>{text}</Notice>
)

function CantShow({ source, error, onRetry }: { source: FileSource; error: unknown; onRetry?: () => void }) {
  const canRetry = !!onRetry && !(error instanceof FileProblem && !error.canRetry)
  const button = "flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
  return (
    <Notice icon={<AlertCircle className="h-6 w-6 text-slate-400" />}>
      <p className="max-w-md break-words">{error instanceof FileProblem ? error.message : "This file could not be shown."}</p>
      <div className="flex gap-2">
        {canRetry && <button type="button" className={button} onClick={onRetry}>Try again</button>}
        <SaveButton source={source} className={button} />
      </div>
    </Notice>
  )
}

/** Runs `load` when shown; stops it when the viewer moves on. */
function useLoaded<T>(load: (signal: AbortSignal, onProgress: (part: number) => void) => Promise<T>) {
  const [state, setState] = useState<{ value?: T; error?: unknown; part?: number }>({})
  const [turn, setTurn] = useState(0)
  const loadRef = useRef(load)
  useEffect(() => {
    const ctl = new AbortController()
    setState({})
    let shown = 0
    loadRef.current(ctl.signal, (part) => {
      if (ctl.signal.aborted || part - shown < 0.02) return
      shown = part
      setState({ part })
    }).then(
      (value) => { if (!ctl.signal.aborted) setState({ value }) },
      (error) => { if (!ctl.signal.aborted) setState({ error }) },
    )
    return () => ctl.abort()
  }, [turn])
  return { ...state, retry: () => setTurn((n) => n + 1) }
}

const percent = (part?: number) => (part ? ` ${Math.round(part * 100)}%` : "")

function FileBody({ source, onZip }: { source: FileSource; onZip: (folders: ZipFolders) => void }) {
  const kind = kindOf(source.name, source.mime)
  switch (kind) {
    case "zip": return <ZipBody source={source} onZip={onZip} />
    case "pdf": return <MediaBody source={source} kind="pdf" />
    case "image": return <MediaBody source={source} kind="image" />
    case "video": return <MediaBody source={source} kind="video" />
    case "audio": return <MediaBody source={source} kind="audio" />
    case "slides": case "word": return <OfficeBody source={source} kind={kind} />
    case "sheet": return <SheetBody source={source} />
    case "text": case "unknown": return <TextBody source={source} known={kind === "text"} />
    default: return <CantShow source={source} error={new FileProblem(`A .${extOf(source.name)} file can't be shown here. Download it to open it.`)} />
  }
}

function ZipBody({ source, onZip }: { source: FileSource; onZip: (folders: ZipFolders) => void }) {
  const { value, error, part, retry } = useLoaded(async (signal, onProgress) => openZip(await loadFile(source, { signal, onProgress })))
  useEffect(() => { if (value) onZip(value) }, [value, onZip])
  if (error) return <CantShow source={source} error={error} onRetry={retry} />
  return <Loading text={`Opening ZIP…${percent(part)}`} />
}

/** PDF, picture, video, sound: from the stored file's link, or a blob out of the ZIP. */
function MediaBody({ source, kind }: { source: FileSource; kind: "pdf" | "image" | "video" | "audio" }) {
  const [url, setUrl] = useState<string | null>(source.url)
  const [error, setError] = useState<unknown>(null)
  useEffect(() => {
    if (source.url) return
    const ctl = new AbortController()
    let made: string | null = null
    ;(async () => {
      try {
        const type = mediaTypeOf(source.name)
        const svg = type === "image/svg+xml"
        const blob = await loadFile(source, { signal: ctl.signal, limit: svg ? 5 * 1024 * 1024 : undefined })
        if (svg) {
          // A data: link, not a blob: "open image in new tab" on a blob would
          // run the SVG's scripts as a page of this site.
          const text = await blob.text()
          if (!ctl.signal.aborted) setUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`)
          return
        }
        if (ctl.signal.aborted) return
        made = URL.createObjectURL(new Blob([blob], { type }))
        setUrl(made)
      } catch (err) {
        if (!ctl.signal.aborted) setError(err)
      }
    })()
    return () => { ctl.abort(); if (made) URL.revokeObjectURL(made) }
  }, [source])

  const failed = () => setError(new FileProblem(`This ${kind} can't be played or shown by the browser. Download it to open it.`))
  if (error) return <CantShow source={source} error={error} />
  if (!url) return <Loading text="Opening…" />
  if (kind === "pdf") return <UploadedPdfPreview url={url} name={source.name} height="100%" framed={false} />
  if (kind === "audio") return <Notice><audio src={url} controls onError={failed} className="w-full max-w-lg" /></Notice>
  if (kind === "video") return <video src={url} controls onError={failed} className="h-full w-full bg-black" />
  return (
    <div className="flex h-full items-center justify-center overflow-auto bg-slate-100 p-3">
      <img src={url} alt={source.name} onError={failed} className="max-h-full max-w-full object-contain" />
    </div>
  )
}

function OfficeBody({ source, kind }: { source: FileSource; kind: "slides" | "word" }) {
  const { value, error, retry } = useLoaded<OfficePages>((signal) => officePages(source, kind, signal))
  if (error) return <CantShow source={source} error={error} onRetry={retry} />
  if (!value) return <Loading text={`Preparing ${kind === "slides" ? "slides" : "document"}… the first time can take a minute.`} />
  if ("pdfUrl" in value) return <UploadedPdfPreview url={value.pdfUrl} name={source.name} height="100%" framed={false} />
  const label = kind === "slides" ? "Slide" : "Page"
  return (
    <div className="h-full overflow-y-auto bg-slate-100 p-3">
      {value.images.map((src, i) => (
        <figure key={src} className="mx-auto mb-4 max-w-5xl">
          <img src={src} alt={`${label} ${i + 1}`} loading={i < 2 ? "eager" : "lazy"} className="min-h-24 w-full bg-white shadow" />
          <figcaption className="mt-1 text-center text-xs text-slate-500">{i + 1} / {value.images.length}</figcaption>
        </figure>
      ))}
    </div>
  )
}

const TEXT_LIMIT = 1024 * 1024
function TextBody({ source, known }: { source: FileSource; known: boolean }) {
  const { value, error, part, retry } = useLoaded(async (signal, onProgress) => {
    const read = await readText(await loadFile(source, { signal, onProgress, limit: known ? undefined : 10 * TEXT_LIMIT }), TEXT_LIMIT)
    if (!read) throw new FileProblem("This type of file can't be shown here. Download it to open it.")
    return read
  })
  const lines = useMemo(() => {
    const n = value ? value.text.split("\n").length : 0
    return Array.from({ length: n }, (_, i) => i + 1).join("\n")
  }, [value])
  if (error) return <CantShow source={source} error={error} onRetry={retry} />
  if (!value) return <Loading text={`Opening…${percent(part)}`} />
  if (!value.text) return <Notice>This file is empty.</Notice>
  return (
    <div className="flex h-full flex-col">
      {value.cut && <CutNote>Only the first 1 MB is shown. Download the file to see all of it.</CutNote>}
      <div className="min-h-0 flex-1 overflow-auto bg-slate-900">
        <div className="flex min-w-max font-mono text-xs leading-5 text-slate-200">
          <pre aria-hidden className="sticky left-0 select-none bg-slate-900 py-3 pl-3 pr-4 text-right text-slate-500">{lines}</pre>
          <pre className="py-3 pr-4" style={{ tabSize: 4 }}>{value.text}</pre>
        </div>
      </div>
    </div>
  )
}

const CutNote = ({ children }: { children: ReactNode }) => (
  <p className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">{children}</p>
)

const SHEET_TIMEOUT_MS = 30_000
async function readSheets(source: FileSource, signal: AbortSignal, onProgress: (part: number) => void): Promise<SheetData[]> {
  const blob = await loadFile(source, { signal, onProgress, limit: 30 * 1024 * 1024 })
  const ext = extOf(source.name)
  let request: SheetRequest
  if (ext === "csv" || ext === "tsv") {
    const read = await readText(blob, 5 * TEXT_LIMIT)
    if (!read) throw new FileProblem("This file is not readable text.")
    request = { text: read.text }
  } else {
    await checkWorkbook(blob)
    request = { bytes: await blob.arrayBuffer() }
  }
  signal.throwIfAborted()
  const worker = new Worker(new URL("./sheetWorker.ts", import.meta.url))
  try {
    return await new Promise<SheetData[]>((resolve, reject) => {
      const timer = setTimeout(() => reject(new FileProblem("This file took too long to read.", true)), SHEET_TIMEOUT_MS)
      signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason) })
      worker.onerror = () => { clearTimeout(timer); reject(new FileProblem("This file could not be read.")) }
      worker.onmessage = (e: MessageEvent<SheetReply>) => {
        clearTimeout(timer)
        if (e.data.sheets) resolve(e.data.sheets)
        else reject(new FileProblem(e.data.error === "password"
          ? "This workbook is locked with a password, so it can't be shown here."
          : "This file is damaged, so it can't be shown."))
      }
      worker.postMessage(request)
    })
  } finally {
    worker.terminate()
  }
}

const columnName = (i: number): string => (i >= 26 ? columnName(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26))

function SheetBody({ source }: { source: FileSource }) {
  const { value, error, part, retry } = useLoaded((signal, onProgress) => readSheets(source, signal, onProgress))
  const [at, setAt] = useState(0)
  if (error) return <CantShow source={source} error={error} onRetry={retry} />
  if (!value) return <Loading text={`Opening…${percent(part)}`} />
  const sheet = value[at]
  if (!sheet) return <Notice>This workbook is empty.</Notice>
  const head = "border border-slate-200 bg-slate-100 px-2 py-1 text-center font-medium text-slate-500"
  return (
    <div className="flex h-full flex-col">
      {sheet.cut && <CutNote>Only the first rows and columns are shown. Download the file to see all of it.</CutNote>}
      <div className="min-h-0 flex-1 overflow-auto">
        {sheet.rows.length === 0 ? <Notice>This sheet is empty.</Notice> : (
          <table className="border-collapse text-xs text-slate-700">
            <thead className="sticky top-0">
              <tr><th className={head} />{sheet.rows[0].map((_, c) => <th key={c} className={head}>{columnName(c)}</th>)}</tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, r) => (
                <tr key={r}>
                  <th className={head}>{r + 1}</th>
                  {row.map((cell, c) => <td key={c} className="max-w-xs truncate whitespace-nowrap border border-slate-200 px-2 py-1" title={cell}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {value.length > 1 && (
        <div role="tablist" aria-label="Sheets" className="flex shrink-0 gap-1 overflow-x-auto border-t border-slate-200 bg-slate-50 p-1.5">
          {value.map((s, i) => (
            <button
              key={i} type="button" role="tab" aria-selected={i === at} onClick={() => setAt(i)}
              className={`shrink-0 rounded px-3 py-1 text-xs font-medium ${i === at ? "bg-white text-blue-700 shadow-sm" : "text-slate-600 hover:bg-slate-200"}`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
