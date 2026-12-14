"use client"

// ════════════════════════════════════════════════════════════════════════════
// Student › Review my answers — the read-only screen.
// ----------------------------------------------------------------------------
// The questions of a submitted exercise and what the student handed in for
// each: code (read-only editor + file tree), MCQ choices, uploaded files and
// written pages. Deliberately NO marks, score, result, feedback, test cases or
// solution — this is for revising, the result stays on View Result.
// Data: reviewData.ts (the page and /dev/student-review feed it the same way).
// ════════════════════════════════════════════════════════════════════════════

import React, { useEffect, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import DOMPurify from "dompurify"
import {
  ArrowLeft, ArrowRight, BookOpen, ChevronRight, Clock, Code2, Download, ExternalLink,
  FileText, ListChecks, Lock, Paperclip, PenLine, Upload, X,
} from "lucide-react"
import CodeEditor from "@/app/lms/pages/courses/reviewSubmission/components/console/CodeEditor"
import FileExplorer from "@/app/lms/pages/courses/reviewSubmission/components/console/FileExplorer"
import {
  buildReviewItems, submittedAtOf,
  type ReviewAnswer, type ReviewFile, type ReviewItem, type StudentReviewContext,
} from "./reviewData"
import { mcqExtraHtml, mcqTitleHtml, othersQuestionHtml, plainText, programmingQuestionHtml, textOrHtml } from "./questionHtml"

// pdf.js and the page viewer load only when a question needs them.
const UploadedPdfPreview = dynamic(
  () => import("@/app/lms/pages/courses/coursesdetailedview/components/UploadedPdfPreview"),
  { ssr: false, loading: () => <div className="sr-muted" style={{ padding: 16 }}>Loading PDF…</div> },
)
const NotionPagesViewer = dynamic(
  () => import("@/app/lms/pages/courses/reviewSubmission/components/OthersNotionEditor").then((m) => m.NotionPagesViewer),
  { ssr: false, loading: () => <div className="sr-muted" style={{ padding: 16 }}>Loading pages…</div> },
)

const FONT = "'Poppins','Segoe UI','Roboto',system-ui,-apple-system,BlinkMacSystemFont,sans-serif"
const C = {
  page: "#F7F8FC", card: "#FFFFFF", border: "#E5E7EE", text: "#101426", sub: "#5B6275", muted: "#8A8FA3",
  orange: "#F97316", orangeSoft: "#FFF7F0", orangeBorder: "#FDBA74", chip: "#F1F3F8",
}

const CSS = `
.sr-root { font-family: ${FONT}; color: ${C.text}; background: ${C.page}; min-height: 100vh; }
.sr-muted { color: ${C.muted}; font-size: 13px; }
.sr-card { background: ${C.card}; border: 1px solid ${C.border}; border-radius: 14px; }
.sr-chip { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; border-radius: 999px; background: ${C.chip}; color: ${C.sub}; font-size: 11.5px; font-weight: 600; white-space: nowrap; }
.sr-chip.ro { background: #ECFDF3; color: #067647; }
.sr-label { font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: ${C.muted}; }
.sr-html { font-size: 14px; line-height: 1.7; color: #262B3D; overflow-wrap: anywhere; }
.sr-html p { margin: 0 0 8px; }
.sr-html ul, .sr-html ol { margin: 0 0 8px; padding-left: 22px; }
.sr-html ul { list-style: disc; } .sr-html ol { list-style: decimal; }
.sr-html li { margin: 2px 0; }
.sr-html h1, .sr-html h2, .sr-html h3, .sr-html h4 { font-weight: 700; margin: 10px 0 6px; }
.sr-html pre { background: #F5F6FA; border-radius: 8px; padding: 10px 14px; font-size: 12.5px; overflow-x: auto; margin: 6px 0; }
.sr-html code { font-family: 'JetBrains Mono','Fira Code',Consolas,monospace; font-size: 12.5px; }
.sr-html table { border-collapse: collapse; margin: 8px 0; }
.sr-html th, .sr-html td { border: 1px solid ${C.border}; padding: 6px 10px; font-size: 13px; }
.sr-html img { max-width: 100%; height: auto; }
.sr-qbtn { width: 100%; display: flex; gap: 10px; align-items: flex-start; text-align: left; padding: 10px 12px; border: none; background: transparent; border-left: 3px solid transparent; cursor: pointer; }
.sr-qbtn:hover { background: #F8F9FC; }
.sr-qbtn.on { background: ${C.orangeSoft}; border-left-color: ${C.orange}; }
.sr-num { width: 24px; height: 24px; border-radius: 999px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 11.5px; font-weight: 700; background: ${C.chip}; color: ${C.sub}; }
.sr-qbtn.on .sr-num { background: ${C.orange}; color: #fff; }
.sr-opt { display: flex; align-items: center; gap: 12px; padding: 11px 14px; border-radius: 12px; border: 1.5px solid ${C.border}; background: #fff; }
.sr-opt.on { border-color: ${C.orange}; background: ${C.orangeSoft}; }
.sr-letter { width: 28px; height: 28px; border-radius: 999px; border: 1.5px solid #CBD0DC; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; color: ${C.sub}; flex-shrink: 0; background: #fff; }
.sr-opt.on .sr-letter { border-color: ${C.orange}; background: ${C.orange}; color: #fff; }
.sr-yours { margin-left: auto; font-size: 10.5px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: #C2410C; white-space: nowrap; }
.sr-btn { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: 10px; font-size: 13px; font-weight: 600; border: 1px solid ${C.border}; background: #fff; color: ${C.text}; cursor: pointer; }
.sr-btn:hover:not(:disabled) { background: #F8F9FC; }
.sr-btn:disabled { opacity: .45; cursor: not-allowed; }
.sr-btn.primary { background: ${C.orange}; border-color: ${C.orange}; color: #fff; }
.sr-btn.primary:hover:not(:disabled) { background: #EA580C; }
.sr-empty { display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-radius: 12px; background: #F8F9FC; border: 1px dashed #D5D9E4; color: ${C.sub}; font-size: 13px; }
.sr-strip { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; }
.sr-strip button { min-width: 34px; height: 34px; border-radius: 10px; border: 1px solid ${C.border}; background: #fff; font-size: 12.5px; font-weight: 700; color: ${C.sub}; cursor: pointer; position: relative; }
.sr-strip button.on { background: ${C.orange}; border-color: ${C.orange}; color: #fff; }
.sr-strip button .dot { position: absolute; top: 4px; right: 4px; width: 6px; height: 6px; border-radius: 999px; background: #94A3B8; }
.sr-strip button.on .dot { background: #fff; }
`

const safeHtml = (html: string): string =>
  typeof window === "undefined" || !html ? "" : DOMPurify.sanitize(html, { ADD_ATTR: ["target"] })

function Html({ html, className = "sr-html" }: { html: string; className?: string }) {
  const clean = useMemo(() => safeHtml(html), [html])
  if (!clean.trim()) return null
  return <div className={className} dangerouslySetInnerHTML={{ __html: clean }} />
}

const CATEGORY_LABEL: Record<string, string> = { We_Do: "We Do", You_Do: "You Do", I_Do: "I Do" }
const subLabel = (s: string) => {
  const v = String(s || "").toLowerCase()
  if (!v) return ""
  if (v.startsWith("assesment") || v.startsWith("assessment")) return "Assessment"
  return v.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase())
}
const dateTime = (s?: string | null) => {
  if (!s) return ""
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })
}

const titleHtmlOf = (it: ReviewItem): string =>
  it.kind === "mcq" ? mcqTitleHtml(it.question) : textOrHtml(it.question?.title || "")
const listTitleOf = (it: ReviewItem, i: number): string =>
  plainText(titleHtmlOf(it)) || `Question ${i + 1}`
const answered = (a: ReviewAnswer | null): boolean =>
  !!a && (a.files.length > 0 || a.othersFiles.length > 0 || !!a.notionPages || !!a.codeAnswer.trim())

const KIND_CHIP: Record<string, { label: string; icon: React.ReactNode }> = {
  code: { label: "Coding", icon: <Code2 size={13} /> },
  mcq: { label: "MCQ", icon: <ListChecks size={13} /> },
  "file-upload": { label: "File upload", icon: <Upload size={13} /> },
  notion: { label: "Written answer", icon: <PenLine size={13} /> },
}

// ─── Code ───────────────────────────────────────────────────────────────────
function CodeAnswer({ files }: { files: ReviewFile[] }) {
  const first = files.find((f) => f.isEntryPoint)?.path || files[0]?.path || ""
  const [selected, setSelected] = useState(first)
  const [expanded, setExpanded] = useState(false)
  useEffect(() => { setSelected(first) }, [first])
  useEffect(() => {
    if (!expanded) return
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setExpanded(false) }
    document.addEventListener("keydown", esc)
    return () => document.removeEventListener("keydown", esc)
  }, [expanded])
  const file = files.find((f) => f.path === selected) || files[0]
  if (!file) return null
  const lines = file.content.split("\n").length
  const height = Math.min(Math.max(lines * 21 + 30, 180), 620)
  const multi = files.length > 1
  return (
    <div
      style={expanded
        ? { position: "fixed", inset: 0, zIndex: 300, display: "flex", flexDirection: "column", background: "#182331" }
        : { border: "1px solid #DEE7F3", borderRadius: 12, overflow: "hidden" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, height: 38, padding: "0 12px", background: "#F8FAFE", borderBottom: "1px solid #DEE7F3", flexShrink: 0 }}>
        <FileText size={14} color="#53658C" />
        <span style={{ fontSize: 12.5, fontWeight: 600, color: "#0B1437" }}>{file.name}</span>
        <span className="sr-chip" style={{ height: 20, fontSize: 10.5 }}>{file.language}</span>
        {multi && <span className="sr-muted" style={{ marginLeft: "auto", fontSize: 12 }}>{files.length} files</span>}
        {expanded && (
          <button className="sr-btn" style={{ height: 28, marginLeft: multi ? 8 : "auto" }} onClick={() => setExpanded(false)}>
            <X size={14} /> Close
          </button>
        )}
      </div>
      <div style={{ display: "flex", ...(expanded ? { flex: 1, minHeight: 0 } : { height }) }}>
        {multi && (
          <div style={{ width: 220, flexShrink: 0, borderRight: "1px solid #DEE7F3", background: "#fff", overflowY: "auto" }}>
            <FileExplorer files={files} selectedPath={file.path} onSelect={setSelected} projectName="Your files" />
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <CodeEditor
            value={file.content}
            language={file.language}
            height="100%"
            readOnly
            expanded={expanded}
            onToggleExpand={() => setExpanded((e) => !e)}
          />
        </div>
      </div>
    </div>
  )
}

// ─── MCQ ────────────────────────────────────────────────────────────────────
const norm = (s: string) => plainText(String(s || "")).toLowerCase()

function OptionText({ text }: { text: string }) {
  return /<\/?[a-z][\s\S]*>/i.test(text)
    ? <Html html={text} className="sr-html" />
    : <span style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.5 }}>{text}</span>
}

function McqAnswer({ q, answer }: { q: any; answer: ReviewAnswer | null }) {
  const type = String(q?.mcqQuestionType || "multiple_choice")
  const raw = (answer?.codeAnswer || "").trim()
  const none = <div className="sr-empty"><Clock size={15} /> You did not answer this question.</div>

  if (type === "short_answer" || type === "essay" || type === "numeric") {
    if (!raw) return none
    return (
      <div className="sr-opt on" style={{ alignItems: "flex-start" }}>
        <div style={{ fontSize: type === "numeric" ? 18 : 14, fontWeight: type === "numeric" ? 700 : 500, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{raw}</div>
      </div>
    )
  }

  if (type === "matching") {
    let pairs: { left: string; right: string }[] = []
    try { const p = JSON.parse(raw); if (Array.isArray(p)) pairs = p } catch { /* none */ }
    if (!pairs.length) return none
    const lefts: string[] = Array.isArray(q?.matchingPairs) && q.matchingPairs.length
      ? q.matchingPairs.map((p: any) => String(p?.left ?? ""))
      : pairs.map((p) => p.left)
    return (
      <div style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, padding: "0 14px" }}>
          <span className="sr-label">Item</span><span className="sr-label">Your match</span>
        </div>
        {lefts.map((left, i) => {
          const mine = pairs.find((p) => p.left === left)?.right
          return (
            <div key={i} className={`sr-opt${mine ? " on" : ""}`} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span className="sr-letter">{String.fromCharCode(65 + i)}</span>
                <span style={{ fontSize: 14, fontWeight: 500 }}>{left}</span>
              </span>
              <span style={{ fontSize: 14, fontWeight: 600, color: mine ? "#9A3412" : C.muted }}>{mine || "—"}</span>
            </div>
          )
        })}
      </div>
    )
  }

  if (type === "ordering") {
    let order: { itemId: string; order: number }[] = []
    try { const p = JSON.parse(raw); if (Array.isArray(p)) order = p } catch { /* none */ }
    if (!order.length) return none
    const items: any[] = Array.isArray(q?.orderingItems) ? q.orderingItems : []
    return (
      <div style={{ display: "grid", gap: 8 }}>
        <span className="sr-label">Your order</span>
        {[...order].sort((a, b) => a.order - b.order).map((o, i) => (
          <div key={i} className="sr-opt on">
            <span className="sr-letter">{i + 1}</span>
            <span style={{ fontSize: 14, fontWeight: 500 }}>{items.find((it) => String(it?._id) === String(o.itemId))?.text || o.itemId}</span>
          </div>
        ))}
      </div>
    )
  }

  // multiple_choice / dropdown / multiple_select / checkboxes / true_false
  const options: { text: string; imageUrl?: string }[] = type === "true_false"
    ? [{ text: "True" }, { text: "False" }]
    : (Array.isArray(q?.mcqQuestionOptions) ? q.mcqQuestionOptions : []).map((o: any) => ({ text: String(o?.text ?? ""), imageUrl: o?.imageUrl }))
  const multi = type === "multiple_select" || type === "checkboxes"
  const chosen = raw ? (multi ? raw.split(" || ") : [raw]).map(norm).filter(Boolean) : []
  const isMine = (t: string) => chosen.includes(norm(t))
  const unmatched = raw && !options.some((o) => isMine(o.text)) ? raw : ""
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {multi && <span className="sr-muted">Select all that apply — your choices are marked.</span>}
      {options.map((o, i) => {
        const mine = isMine(o.text)
        return (
          <div key={i} className={`sr-opt${mine ? " on" : ""}`}>
            <span className="sr-letter">{String.fromCharCode(65 + i)}</span>
            <div style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <OptionText text={o.text} />
              {o.imageUrl && <img src={o.imageUrl} alt="" style={{ height: 56, width: "auto", borderRadius: 6, objectFit: "contain" }} />}
            </div>
            {mine && <span className="sr-yours">Your answer</span>}
          </div>
        )
      })}
      {unmatched && (
        <div className="sr-opt on"><span className="sr-label" style={{ color: "#C2410C" }}>Your answer</span><span style={{ fontSize: 14, fontWeight: 600 }}>{unmatched}</span></div>
      )}
      {!raw && none}
    </div>
  )
}

// ─── Others: uploads and written pages ──────────────────────────────────────
function UploadedFile({ file }: { file: { name: string; url: string; mimeType: string } }) {
  const [text, setText] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const mime = String(file.mimeType || "").toLowerCase()
  const name = String(file.name || "").toLowerCase()
  const isPdf = mime.includes("pdf") || name.endsWith(".pdf")
  const isImage = mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(name)
  const isOffice = /wordprocessingml|spreadsheetml|presentationml|msword|ms-excel|ms-powerpoint/.test(mime) || /\.(docx?|xlsx?|pptx?)$/.test(name)
  const isText = mime.includes("text/plain") || mime.includes("text/csv") || /\.(txt|csv)$/.test(name)
  const loadText = async () => {
    setLoading(true)
    try { setText(await (await fetch(file.url)).text()) } catch { setText("Unable to load this file.") } finally { setLoading(false) }
  }
  return (
    <div className="sr-card" style={{ overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderBottom: "1px solid " + C.border, background: "#FAFBFD" }}>
        <Paperclip size={14} color={C.sub} />
        <span style={{ fontSize: 13, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={file.name}>{file.name}</span>
        <a href={file.url} target="_blank" rel="noopener noreferrer" className="sr-btn" style={{ height: 30, marginLeft: "auto", textDecoration: "none", fontSize: 12 }}>
          <ExternalLink size={13} /> Open
        </a>
      </div>
      <div style={{ padding: isPdf || isOffice ? 0 : 12 }}>
        {isPdf && <UploadedPdfPreview url={file.url} name={file.name} height={560} />}
        {isImage && <img src={file.url} alt={file.name} style={{ maxWidth: "100%", maxHeight: 520, objectFit: "contain", borderRadius: 8 }} />}
        {isOffice && (
          <iframe
            src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(file.url)}`}
            title={file.name}
            style={{ width: "100%", height: 560, border: "none", display: "block" }}
            // These pages send COEP: Microsoft's viewer loads only as a credentialless frame.
            {...{ credentialless: "" }}
          />
        )}
        {isText && (text === null
          ? <button className="sr-btn" onClick={loadText} disabled={loading}>{loading ? "Loading…" : "Show file content"}</button>
          : <pre style={{ background: "#182331", color: "#D6E2F0", fontSize: 12.5, padding: 14, borderRadius: 8, maxHeight: 360, overflow: "auto", margin: 0, whiteSpace: "pre-wrap" }}>{text}</pre>)}
        {!isPdf && !isImage && !isOffice && !isText && (
          <a href={file.url} download={file.name} target="_blank" rel="noopener noreferrer" className="sr-btn" style={{ textDecoration: "none" }}>
            <Download size={14} /> Download
          </a>
        )}
      </div>
    </div>
  )
}

function notionPagesOf(answer: ReviewAnswer | null): any[] | null {
  if (!answer) return null
  const np = answer.notionPages
  if (Array.isArray(np) && np.length) return np
  if (np && Array.isArray(np.pages) && np.pages.length) return np.pages
  const raw = answer.codeAnswer
  if (typeof raw === "string" && raw.trim().startsWith("{")) {
    try { const p = JSON.parse(raw); if (p?.type === "notionPages" && Array.isArray(p.pages)) return p.pages } catch { /* not pages */ }
  }
  return null
}

function OthersAnswer({ answer }: { answer: ReviewAnswer | null }) {
  const pages = notionPagesOf(answer)
  const files = answer?.othersFiles || []
  const raw = (answer?.codeAnswer || "").trim()
  const written = !pages && raw && !raw.startsWith("{") && !raw.startsWith("[") ? raw : ""
  if (!pages && !files.length && !written) {
    return <div className="sr-empty"><Clock size={15} /> You did not hand in anything for this question.</div>
  }
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {pages && <NotionPagesViewer pages={pages} isDark={false} />}
      {written && <div className="sr-card" style={{ padding: 16 }}><Html html={textOrHtml(written)} /></div>}
      {files.map((f, i) => <UploadedFile key={i} file={f} />)}
    </div>
  )
}

// ─── The question ───────────────────────────────────────────────────────────
function QuestionBody({ item }: { item: ReviewItem }) {
  const q = item.question
  if (item.kind === "mcq") {
    return (
      <>
        <Html html={mcqTitleHtml(q)} />
        <Html html={mcqExtraHtml(q)} />
      </>
    )
  }
  const html = item.kind === "others" ? othersQuestionHtml(q) : programmingQuestionHtml(q)
  const sampleIn = typeof q?.sampleInput === "string" ? q.sampleInput.trim() : ""
  const sampleOut = typeof q?.sampleOutput === "string" ? q.sampleOutput.trim() : ""
  const constraints = typeof q?.constraints === "string" ? q.constraints.trim() : Array.isArray(q?.constraints) ? q.constraints.filter(Boolean).join("\n") : ""
  const attachments = [...(Array.isArray(q?.attachments) ? q.attachments : []), ...(Array.isArray(q?.othersDescription?.attachments) ? q.othersDescription.attachments : [])]
    .filter((a: any, i: number, arr: any[]) => a?.url && arr.findIndex((x: any) => x?.url === a.url) === i)
  return (
    <>
      <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 10px", lineHeight: 1.4 }}>{q?.title || "Question"}</h2>
      <Html html={html} />
      {(sampleIn || sampleOut) && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginTop: 10 }}>
          {sampleIn && <div><div className="sr-label" style={{ marginBottom: 4 }}>Sample input</div><pre className="sr-pre">{sampleIn}</pre></div>}
          {sampleOut && <div><div className="sr-label" style={{ marginBottom: 4 }}>Sample output</div><pre className="sr-pre">{sampleOut}</pre></div>}
        </div>
      )}
      {constraints && (
        <div style={{ marginTop: 10 }}>
          <div className="sr-label" style={{ marginBottom: 4 }}>Constraints</div>
          <Html html={textOrHtml(constraints)} />
        </div>
      )}
      {attachments.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className="sr-label" style={{ marginBottom: 6 }}>Attachments</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {attachments.map((a: any, i: number) => (
              <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" className="sr-chip" style={{ textDecoration: "none" }}>
                <Paperclip size={12} /> {a.name || "Attachment"}
              </a>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

function AnswerBody({ item }: { item: ReviewItem }) {
  if (item.kind === "mcq") return <McqAnswer q={item.question} answer={item.answer} />
  if (item.kind === "others") return <OthersAnswer answer={item.answer} />
  const files = item.answer?.files || []
  if (!files.length) return <div className="sr-empty"><Clock size={15} /> No code was saved for this question.</div>
  return <CodeAnswer files={files} />
}

// ─── Page ───────────────────────────────────────────────────────────────────
export interface StudentSubmissionReviewProps {
  exercise: any
  answerEntries: any[]
  context: StudentReviewContext
  /** An assessment's review opens once nobody can still write it. */
  lockedUntilMs?: number | null
  onClose?: () => void
}

export default function StudentSubmissionReview({ exercise, answerEntries, context, lockedUntilMs, onClose }: StudentSubmissionReviewProps) {
  const items = useMemo(() => buildReviewItems(exercise, answerEntries), [exercise, answerEntries])
  const [index, setIndex] = useState(0)
  useEffect(() => { setIndex(0) }, [exercise?._id])
  const item = items[Math.min(index, Math.max(0, items.length - 1))]
  const info = exercise?.exerciseInformation || {}
  const name = String(info.exerciseName || "Exercise")
  const submittedAt = submittedAtOf(answerEntries)
  const trail = [context.courseName, ...(context.hierarchy || [])].filter(Boolean) as string[]
  const kindKey = item ? (item.kind === "others" ? (item.question?.othersQuestionType === "notion" ? "notion" : "file-upload") : item.kind) : "code"
  const answeredCount = items.filter((it) => answered(it.answer)).length

  // Scroll to the top of the question when moving between questions.
  useEffect(() => { if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" }) }, [index])

  const header = (
    <header style={{ background: "#fff", borderBottom: "1px solid " + C.border }}>
      <div style={{ maxWidth: 1320, margin: "0 auto", padding: "14px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12, color: C.muted }}>
          <BookOpen size={13} />
          {trail.map((t, i) => (
            <React.Fragment key={i}>
              {i > 0 && <ChevronRight size={12} />}
              <span style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={t}>{t}</span>
            </React.Fragment>
          ))}
          {onClose && (
            <button className="sr-btn" style={{ marginLeft: "auto", height: 32 }} onClick={onClose}>
              <X size={14} /> Close
            </button>
          )}
        </div>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: "8px 0 10px", lineHeight: 1.35 }}>Review: {name}</h1>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          <span className="sr-chip ro"><Lock size={12} /> Read only</span>
          {info.exerciseId && <span className="sr-chip">{info.exerciseId}</span>}
          {(CATEGORY_LABEL[context.category] || subLabel(context.subcategory)) && (
            <span className="sr-chip">{[CATEGORY_LABEL[context.category], subLabel(context.subcategory)].filter(Boolean).join(" · ")}</span>
          )}
          {!lockedUntilMs && <span className="sr-chip">{items.length} {items.length === 1 ? "question" : "questions"} · {answeredCount} answered</span>}
          {submittedAt && <span className="sr-chip"><Clock size={12} /> Submitted {dateTime(submittedAt)}</span>}
        </div>
      </div>
    </header>
  )

  if (lockedUntilMs) {
    return (
      <div className="sr-root">
        <style>{CSS}</style>
        {header}
        <main style={{ maxWidth: 640, margin: "48px auto", padding: "0 20px" }}>
          <div className="sr-card" style={{ padding: 28, textAlign: "center" }}>
            <Lock size={28} color={C.orange} />
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: "12px 0 6px" }}>Review opens after the test closes</h2>
            <p style={{ fontSize: 14, color: C.sub, margin: 0, lineHeight: 1.6 }}>
              Classmates may still be writing this test. Your answers open here on <b>{dateTime(new Date(lockedUntilMs).toISOString())}</b>.
            </p>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="sr-root">
      <style>{CSS + `.sr-pre { background: #F5F6FA; border: 1px solid ${C.border}; border-radius: 8px; padding: 10px 12px; font-size: 12.5px; font-family: 'JetBrains Mono',Consolas,monospace; white-space: pre-wrap; margin: 0; }`}</style>
      {header}
      {!items.length ? (
        <main style={{ maxWidth: 640, margin: "48px auto", padding: "0 20px" }}>
          <div className="sr-empty">This exercise has no questions to show.</div>
        </main>
      ) : (
        <main style={{ maxWidth: 1320, margin: "0 auto", padding: "18px 20px 40px", display: "flex", gap: 18, alignItems: "flex-start" }}>
          {/* Question list (wide screens) */}
          <aside className="sr-card hidden lg:block" style={{ width: 300, flexShrink: 0, position: "sticky", top: 16, maxHeight: "calc(100vh - 32px)", overflowY: "auto" }}>
            <div style={{ padding: "12px 14px", borderBottom: "1px solid " + C.border }} className="sr-label">Questions ({items.length})</div>
            {items.map((it, i) => (
              <button key={String(it.question?._id || i)} className={`sr-qbtn${i === index ? " on" : ""}`} onClick={() => setIndex(i)}>
                <span className="sr-num">{i + 1}</span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", fontSize: 13, fontWeight: 600, lineHeight: 1.45 }}>
                    {listTitleOf(it, i)}
                  </span>
                  <span style={{ fontSize: 11.5, color: answered(it.answer) ? C.sub : C.muted }}>
                    {answered(it.answer) ? "Answered" : "No answer"}
                  </span>
                </span>
              </button>
            ))}
          </aside>

          <section style={{ flex: 1, minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
            {/* Question strip (narrow screens) */}
            <div className="lg:hidden">
              <div className="sr-strip">
                {items.map((it, i) => (
                  <button key={i} className={i === index ? "on" : undefined} onClick={() => setIndex(i)} aria-label={`Question ${i + 1}`}>
                    {i + 1}{!answered(it.answer) && <span className="dot" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="sr-card" style={{ padding: "18px 20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                <span className="sr-label">Question {index + 1} of {items.length}</span>
                {item.question?.__sectionName && <span className="sr-chip">{item.question.__sectionName}</span>}
                <span className="sr-chip" style={{ marginLeft: "auto" }}>{KIND_CHIP[kindKey]?.icon}{KIND_CHIP[kindKey]?.label}</span>
              </div>
              <QuestionBody item={item} />
            </div>

            <div className="sr-card" style={{ padding: "16px 20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <span className="sr-label" style={{ color: C.text }}>Your answer</span>
                {item.answer?.submittedAt && answered(item.answer) && <span className="sr-muted" style={{ fontSize: 12 }}>· saved {dateTime(item.answer.submittedAt)}</span>}
              </div>
              <AnswerBody item={item} />
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <button className="sr-btn" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
                <ArrowLeft size={15} /> Previous
              </button>
              <button className="sr-btn primary" disabled={index >= items.length - 1} onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))}>
                Next <ArrowRight size={15} />
              </button>
            </div>
          </section>
        </main>
      )}
    </div>
  )
}
