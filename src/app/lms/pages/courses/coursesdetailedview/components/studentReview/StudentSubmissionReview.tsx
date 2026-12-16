"use client"

// ════════════════════════════════════════════════════════════════════════════
// Student › Review my answers — the read-only screen.
// ----------------------------------------------------------------------------
// The trainer's review console, read-only: the question list on the left; the
// question and the student's answer in the middle (code in the console's
// workspace with its Problem Statement and Test Cases tabs, the test result
// beside it and the program output under it; MCQ choices, uploads and written
// pages in a card); the Overall Marks and this question's mark on the right.
// Nothing here changes anything: no mark override, feedback box or Save.
// Marks and test results show only when the exercise's Student settings tick
// "Show marks too" and Course Setup › Student view › View grade is on
// (`showGrades`); feedback and the reference solution never do, and a hidden
// test case keeps its input and output hidden.
// `mode="marks"` (Student settings › Show marks only) is View my marks
// instead: the total and each question's mark, no questions or answers.
// Data: reviewData.ts.
// ════════════════════════════════════════════════════════════════════════════

import React, { useEffect, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import { Inter } from "next/font/google"
import DOMPurify from "dompurify"
import {
  BookOpen, ChevronRight, Clock, Code2, Download, ExternalLink, ListChecks, Lock, Paperclip, PenLine, Upload, X,
} from "lucide-react"
import AssessmentQuestionSidebar from "@/app/lms/pages/courses/reviewSubmission/components/console/AssessmentQuestionSidebar"
import QuestionHeader from "@/app/lms/pages/courses/reviewSubmission/components/console/QuestionHeader"
import CodeWorkspace from "@/app/lms/pages/courses/reviewSubmission/components/console/CodeWorkspace"
import OverallMarksCard from "@/app/lms/pages/courses/reviewSubmission/components/console/OverallMarksCard"
import type { QuestionFilterOption } from "@/app/lms/pages/courses/reviewSubmission/components/console/DifficultySelect"
import { CARD, DIFFICULTY_PILL } from "@/app/lms/pages/courses/reviewSubmission/components/console/tokens"
import type {
  CodeTabId, ConsoleQuestion, ConsoleTestCase, Difficulty, QuestionKind,
} from "@/app/lms/pages/courses/reviewSubmission/components/console/types"
import BottomPanel from "../multi-file/BottomPanel"
import type { StudentReviewMode } from "../lib/studentView"
import type { TermLine } from "../multi-file/RunTerminal"
import {
  buildReviewItems, isGradedExercise, overallMarks, questionMark, runOutputLines, submittedAtOf, testResultOf,
  type Loose, type ReviewAnswer, type ReviewItem, type StudentReviewContext,
} from "./reviewData"
import { escText, mcqExtraHtml, mcqTitleHtml, othersQuestionHtml, plainText, programmingQuestionHtml, textOrHtml } from "./questionHtml"

const inter = Inter({ subsets: ["latin"] })

// pdf.js and the page viewer load only when a question needs them.
const UploadedPdfPreview = dynamic(
  () => import("@/app/lms/pages/courses/coursesdetailedview/components/UploadedPdfPreview"),
  { ssr: false, loading: () => <div className="sr-muted" style={{ padding: 16 }}>Loading PDF…</div> },
)
const NotionPagesViewer = dynamic(
  () => import("@/app/lms/pages/courses/reviewSubmission/components/OthersNotionEditor").then((m) => m.NotionPagesViewer),
  { ssr: false, loading: () => <div className="sr-muted" style={{ padding: 16 }}>Loading pages…</div> },
)

const C = {
  page: "#F7F8FC", card: "#FFFFFF", border: "#E5E7EE", text: "#101426", sub: "#5B6275", muted: "#8A8FA3",
  orange: "#F97316", orangeSoft: "#FFF7F0", orangeBorder: "#FDBA74", chip: "#F1F3F8",
}

const CSS = `
.sr-root { color: ${C.text}; }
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
.sr-opt { display: flex; align-items: center; gap: 12px; padding: 11px 14px; border-radius: 12px; border: 1.5px solid ${C.border}; background: #fff; }
.sr-opt.on { border-color: ${C.orange}; background: ${C.orangeSoft}; }
.sr-letter { width: 28px; height: 28px; border-radius: 999px; border: 1.5px solid #CBD0DC; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; color: ${C.sub}; flex-shrink: 0; background: #fff; }
.sr-opt.on .sr-letter { border-color: ${C.orange}; background: ${C.orange}; color: #fff; }
.sr-yours { margin-left: auto; font-size: 10.5px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: #C2410C; white-space: nowrap; }
.sr-btn { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: 10px; font-size: 13px; font-weight: 600; border: 1px solid ${C.border}; background: #fff; color: ${C.text}; cursor: pointer; }
.sr-btn:hover:not(:disabled) { background: #F8F9FC; }
.sr-btn:disabled { opacity: .45; cursor: not-allowed; }
.sr-empty { display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-radius: 12px; background: #F8F9FC; border: 1px dashed #D5D9E4; color: ${C.sub}; font-size: 13px; }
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
const difficultyOf = (q: Loose): string => String(q?.difficulty || q?.mcqQuestionDifficulty || "").toLowerCase().trim()

const KIND_CHIP: Record<string, { label: string; icon: React.ReactNode }> = {
  code: { label: "Coding", icon: <Code2 size={13} /> },
  mcq: { label: "MCQ", icon: <ListChecks size={13} /> },
  "file-upload": { label: "File upload", icon: <Upload size={13} /> },
  notion: { label: "Written answer", icon: <PenLine size={13} /> },
}

// ─── Console view data ──────────────────────────────────────────────────────
const STUDENT_TABS: { id: CodeTabId; label: string }[] = [
  { id: "editor", label: "Your Answer" },
  { id: "problem", label: "Problem Statement" },
  { id: "testcases", label: "Test Cases" },
]

const QUESTION_FILTERS: QuestionFilterOption[] = [
  { value: "all", label: "All Questions" },
  { value: "easy", label: "Easy", tone: "#12A15C" },
  { value: "medium", label: "Medium", tone: "#DE8100" },
  { value: "hard", label: "Hard", tone: "#DE3450" },
]

const KIND: Record<ReviewItem["kind"], QuestionKind> = { code: "CODE", mcq: "MCQ", others: "OTHERS" }

const NO_CODE = { title: "No code submitted", hint: "You did not hand in any code for this question." }

/** The Problem Statement tab: the description, sample input / output, written constraints and attachments. */
function problemHtmlOf(q: Loose): string {
  let html = programmingQuestionHtml(q)
  const sampleIn = typeof q?.sampleInput === "string" ? q.sampleInput.trim() : ""
  const sampleOut = typeof q?.sampleOutput === "string" ? q.sampleOutput.trim() : ""
  if (sampleIn) html += `<h3>Sample input</h3><pre>${escText(sampleIn)}</pre>`
  if (sampleOut) html += `<h3>Sample output</h3><pre>${escText(sampleOut)}</pre>`
  if (typeof q?.constraints === "string" && q.constraints.trim()) html += `<h3>Constraints</h3>${textOrHtml(q.constraints)}`
  const attachments = [...(Array.isArray(q?.attachments) ? q.attachments : []), ...(Array.isArray(q?.othersDescription?.attachments) ? q.othersDescription.attachments : [])]
    .filter((a: Loose, i: number, arr: Loose[]) => a?.url && arr.findIndex((x) => x?.url === a.url) === i)
  if (attachments.length) {
    html += `<h3>Attachments</h3><ul>${attachments
      .map((a: Loose) => `<li><a href="${escText(String(a.url)).replace(/"/g, "&quot;")}" target="_blank" rel="noopener noreferrer">${escText(String(a.name || "Attachment"))}</a></li>`)
      .join("")}</ul>`
  }
  return html
}

/** Constraints kept as a list (a written block goes into the statement instead). */
const constraintsOf = (q: Loose): string[] =>
  (Array.isArray(q?.constraints) ? q.constraints : [])
    .map((c: string | Loose) => (typeof c === "string" ? c : String(c?.text || "")))
    .filter((c: string) => !!c && !!c.trim())

/** The Test Cases tab: a hidden case shows as Hidden, never its input or output. */
function testCasesOf(q: Loose): ConsoleTestCase[] {
  const cases: Loose[] = Array.isArray(q?.testCases) ? q.testCases : []
  if (cases.length) {
    return cases.map((tc) => (tc?.isHidden
      ? { input: "", expectedOutput: "", isHidden: true }
      : { input: String(tc?.input ?? ""), expectedOutput: String(tc?.expectedOutput ?? ""), isHidden: false, explanation: tc?.explanation || undefined }))
  }
  if (q?.sampleInput || q?.sampleOutput) return [{ input: String(q.sampleInput || ""), expectedOutput: String(q.sampleOutput || "") }]
  return []
}

function useViewportHeight(): number {
  const [height, setHeight] = useState(900)
  useEffect(() => {
    const measure = () => setHeight(window.innerHeight)
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [])
  return height
}

const noop = () => { /* read-only */ }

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
  const attachments = [...(Array.isArray(q?.attachments) ? q.attachments : []), ...(Array.isArray(q?.othersDescription?.attachments) ? q.othersDescription.attachments : [])]
    .filter((a: any, i: number, arr: any[]) => a?.url && arr.findIndex((x: any) => x?.url === a.url) === i)
  return (
    <>
      <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 10px", lineHeight: 1.4 }}>{q?.title || "Question"}</h2>
      <Html html={othersQuestionHtml(q)} />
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

/** An MCQ or a file-upload / written question: the question, then what the student handed in. */
function AnswerCard({ item }: { item: ReviewItem }) {
  const kindKey = item.kind === "others" ? (item.question?.othersQuestionType === "notion" ? "notion" : "file-upload") : item.kind
  return (
    <section className="flex-none rounded-[8px] border border-[#E5E7EB] bg-white px-5 py-4">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {item.question?.__sectionName && <span className="sr-chip">{item.question.__sectionName}</span>}
        <span className="sr-chip" style={{ marginLeft: "auto" }}>{KIND_CHIP[kindKey]?.icon}{KIND_CHIP[kindKey]?.label}</span>
      </div>
      <QuestionBody item={item} />
      <div style={{ borderTop: "1px solid " + C.border, marginTop: 16, paddingTop: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <span className="sr-label" style={{ color: C.text }}>Your answer</span>
          {item.answer?.submittedAt && answered(item.answer) && <span className="sr-muted" style={{ fontSize: 12 }}>· saved {dateTime(item.answer.submittedAt)}</span>}
        </div>
        {item.kind === "mcq" ? <McqAnswer q={item.question} answer={item.answer} /> : <OthersAnswer answer={item.answer} />}
      </div>
    </section>
  )
}

/** How a question's mark came about, in a few words. */
function markNote(item: ReviewItem): string {
  const a = item.answer
  const bd = a?.evaluationBreakdown
  if (!answered(a)) return "Not answered"
  if (a?.status === "evaluated") return "Marked by your trainer"
  if (item.kind === "mcq") return a?.isCorrect == null ? "Not marked yet" : a.isCorrect ? "Correct answer" : "Not the correct answer"
  if (bd?.method === "testcase" && bd.testcase) {
    const total = Number(bd.testcase.total ?? (Array.isArray(bd.testcase.cases) ? bd.testcase.cases.length : 0))
    const passed = Number(bd.testcase.passed ?? 0)
    return total > 0 ? `${passed} of ${total} test cases passed` : "Marked by the test cases"
  }
  if (bd?.method === "ai") return "Marked by the AI grader"
  return "Not marked yet"
}

const TYPE_LABEL = (it: ReviewItem): string =>
  it.kind === "mcq" ? "MCQ" : it.kind === "code" ? "Coding" : it.question?.othersQuestionType === "notion" ? "Written answer" : "File upload"

/** This question's mark, read-only: where the trainer's mark override sits. */
function QuestionMarkCard({ item, earned, max }: { item: ReviewItem; earned: number; max: number }) {
  const note = `${markNote(item)}.`
  return (
    <section className={`${CARD} px-4 py-3.5`}>
      <h2 className="text-[14px] font-bold tracking-[-0.01em] text-[#0B1437]">This Question</h2>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="text-[26px] font-bold tabular-nums text-[#0B1437]">{earned}</span>
        <span className="text-[15px] font-semibold tabular-nums text-[#66789C]">/ {max}</span>
      </div>
      <p className="m-0 mt-1 text-[12.5px] font-medium text-[#66789C]">{note}</p>
    </section>
  )
}

// ─── Page ───────────────────────────────────────────────────────────────────
export interface StudentSubmissionReviewProps {
  exercise: any
  answerEntries: any[]
  context: StudentReviewContext
  /** An assessment's review opens once nobody can still write it. */
  lockedUntilMs?: number | null
  /** Marks and test results beside the answers (Show marks too + View grade). */
  showGrades?: boolean
  /** "answers" = Review my answers; "marks" = View my marks (Show marks only). */
  mode?: StudentReviewMode
  onClose?: () => void
}

export default function StudentSubmissionReview({
  exercise, answerEntries, context, lockedUntilMs, showGrades = true, mode = "answers", onClose,
}: StudentSubmissionReviewProps) {
  const items = useMemo(() => buildReviewItems(exercise, answerEntries), [exercise, answerEntries])
  const [index, setIndex] = useState(0)
  const [filter, setFilter] = useState("all")
  const [collapsed, setCollapsed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [codeTab, setCodeTab] = useState<CodeTabId>("editor")
  const [filePath, setFilePath] = useState("")
  const [termLines, setTermLines] = useState<TermLine[]>([])
  const viewportHeight = useViewportHeight()

  useEffect(() => { setIndex(0) }, [exercise?._id])
  const item: ReviewItem | undefined = items[Math.min(index, Math.max(0, items.length - 1))]
  const info = exercise?.exerciseInformation || {}
  const name = String(info.exerciseName || "Exercise")
  const submittedAt = submittedAtOf(answerEntries)
  const trail = [context.courseName, ...(context.hierarchy || [])].filter(Boolean) as string[]
  const answeredCount = items.filter((it) => answered(it.answer)).length
  const showMarks = showGrades && isGradedExercise(exercise)

  // Each question opens on its entry file, with the output saved with it.
  useEffect(() => {
    const files = item?.answer?.files || []
    setFilePath(files.find((f) => f.isEntryPoint)?.path || files[0]?.path || "")
    setTermLines(runOutputLines(item?.answer ?? null))
  }, [item])

  const go = (i: number, tab: CodeTabId = "editor") => {
    setIndex(Math.min(items.length - 1, Math.max(0, i)))
    setCodeTab(tab)
  }

  const filterOptions = useMemo(() => {
    const present = new Set(items.map((it) => difficultyOf(it.question)))
    return QUESTION_FILTERS.filter((o) => o.value === "all" || present.has(o.value))
  }, [items])
  useEffect(() => {
    if (filter !== "all" && !filterOptions.some((o) => o.value === filter)) setFilter("all")
  }, [filterOptions, filter])

  const consoleQuestions: ConsoleQuestion[] = useMemo(() => items
    .map((it, i) => {
      const mark = questionMark(exercise, it)
      return {
        id: String(it.question?._id || i),
        index: i,
        number: i + 1,
        title: listTitleOf(it, i),
        kind: KIND[it.kind],
        difficulty: difficultyOf(it.question) as Difficulty,
        score: mark.earned,
        maxScore: mark.max,
        hasSubmission: answered(it.answer),
      }
    })
    .filter((q) => filter === "all" || q.difficulty === filter), [items, exercise, filter])

  const overall = useMemo(() => overallMarks(exercise, items), [exercise, items])
  const testResult = useMemo(() => (showGrades && item ? testResultOf(exercise, item) : null), [showGrades, exercise, item])
  const mark = item ? questionMark(exercise, item) : null
  const editorHeight = expanded ? Math.max(320, viewportHeight - 150) : Math.max(340, viewportHeight - 470)
  const graderLabel = testResult ? (item?.answer?.evaluationBreakdown?.method === "ai" ? "AI graded" : "Test-case graded") : ""

  const header = (
    <header className="flex-none border-b border-[#E5E7EB] bg-white px-4 py-2.5 sm:px-5">
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12, color: C.muted }}>
        <BookOpen size={13} />
        {trail.map((t, i) => (
          <React.Fragment key={i}>
            {i > 0 && <ChevronRight size={12} />}
            <span style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={t}>{t}</span>
          </React.Fragment>
        ))}
        {onClose && (
          <button className="sr-btn" style={{ marginLeft: "auto", height: 30 }} onClick={onClose}>
            <X size={14} /> Close
          </button>
        )}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 6 }}>
        <h1 style={{ fontSize: 17, fontWeight: 700, margin: 0, lineHeight: 1.35 }}>{mode === "marks" ? "Marks" : "Review"}: {name}</h1>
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

  if (lockedUntilMs || !item) {
    return (
      <div className={`sr-root ${inter.className}`} style={{ minHeight: "100vh", background: C.page }}>
        <style>{CSS}</style>
        {header}
        <main style={{ maxWidth: 640, margin: "48px auto", padding: "0 20px" }}>
          {lockedUntilMs ? (
            <div className="sr-card" style={{ padding: 28, textAlign: "center" }}>
              <Lock size={28} color={C.orange} />
              <h2 style={{ fontSize: 17, fontWeight: 700, margin: "12px 0 6px" }}>Review opens after the test closes</h2>
              <p style={{ fontSize: 14, color: C.sub, margin: 0, lineHeight: 1.6 }}>
                Classmates may still be writing this test. Your answers open here on <b>{dateTime(new Date(lockedUntilMs).toISOString())}</b>.
              </p>
            </div>
          ) : (
            <div className="sr-empty">This exercise has no questions to show.</div>
          )}
        </main>
      </div>
    )
  }

  // ── View my marks: the total and each question's mark, nothing else ──────
  if (mode === "marks") {
    const pct = overall.total > 0 ? Math.round((overall.earned / overall.total) * 100) : 0
    const marked = items.filter((it) => it.answer?.status === "evaluated").length
    const stat = (label: string, value: React.ReactNode) => (
      <div className="flex items-center justify-between gap-3 border-b border-[#EDF2F9] py-2.5 last:border-b-0">
        <span className="text-[13px] font-medium text-[#53658C]">{label}</span>
        <span className="text-[14px] font-bold tabular-nums text-[#0B1437]">{value}</span>
      </div>
    )
    return (
      <div className={`sr-root ${inter.className}`} style={{ minHeight: "100vh", background: C.page }}>
        <style>{CSS}</style>
        {header}
        <main className="mx-auto grid max-w-[1100px] gap-4 px-4 py-5 sm:px-5">
          {!isGradedExercise(exercise) ? (
            <div className="sr-empty">This exercise records no marks.</div>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
                <OverallMarksCard earned={overall.earned} total={overall.total} attempted={overall.attempted} />
                <section className={`${CARD} px-4 py-3.5`}>
                  <h2 className="text-[14px] font-bold tracking-[-0.01em] text-[#0B1437]">Summary</h2>
                  <div className="mt-1.5">
                    {stat("Your marks", `${overall.earned} / ${overall.total}`)}
                    {stat("Percentage", `${pct}%`)}
                    {stat("Questions answered", `${answeredCount} of ${items.length}`)}
                    {stat("Marked by your trainer", `${marked} of ${items.length}`)}
                  </div>
                </section>
              </div>

              <section className={`${CARD} overflow-hidden`}>
                <div className="flex items-center justify-between border-b border-[#E7EEF8] px-4 py-3">
                  <h2 className="text-[14px] font-bold tracking-[-0.01em] text-[#0B1437]">Marks by question</h2>
                  <span className="text-[12px] font-medium text-[#8090AF]">{items.length} {items.length === 1 ? "question" : "questions"}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left">
                    <thead className="bg-[#F8FAFE]">
                      <tr className="text-[11.5px] font-semibold uppercase tracking-wide text-[#66789C]">
                        <th className="w-[52px] px-4 py-2.5">#</th>
                        <th className="px-2 py-2.5">Question</th>
                        <th className="w-[120px] px-2 py-2.5">Type</th>
                        <th className="w-[100px] px-2 py-2.5">Difficulty</th>
                        <th className="w-[100px] px-2 py-2.5 text-right">Marks</th>
                        <th className="w-[200px] px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((it, i) => {
                        const m = questionMark(exercise, it)
                        const diff = difficultyOf(it.question)
                        return (
                          <tr key={String(it.question?._id || i)} className="border-t border-[#EDF2F9] text-[13px] text-[#39496B]">
                            <td className="px-4 py-3 font-bold tabular-nums text-[#8090AF]">{i + 1}</td>
                            <td className="px-2 py-3 font-semibold text-[#0B1437]">
                              <span className="line-clamp-2">{listTitleOf(it, i)}</span>
                            </td>
                            <td className="px-2 py-3">{TYPE_LABEL(it)}</td>
                            <td className="px-2 py-3">
                              {diff ? (
                                <span className={`inline-flex h-[20px] items-center rounded-[4px] px-1.5 text-[11px] font-semibold ${DIFFICULTY_PILL[diff] || "bg-[#EEF2F8] text-[#66789C]"}`}>
                                  {diff}
                                </span>
                              ) : "—"}
                            </td>
                            <td className="px-2 py-3 text-right font-bold tabular-nums text-[#0B1437]">
                              {m.earned} <span className="font-semibold text-[#8090AF]">/ {m.max}</span>
                            </td>
                            <td className="px-4 py-3 text-[12.5px] font-medium text-[#66789C]">{markNote(it)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </main>
      </div>
    )
  }

  return (
    <div className={`sr-root flex min-h-[100dvh] flex-col bg-white lg:h-screen lg:min-h-0 lg:overflow-hidden ${inter.className}`}>
      <style>{CSS}</style>
      {header}

      <div className="flex min-h-0 flex-1 flex-col bg-white lg:flex-row lg:overflow-hidden">
        <AssessmentQuestionSidebar
          questions={consoleQuestions}
          selectedId={String(item.question?._id || index)}
          filter={filter}
          filterOptions={filterOptions}
          onFilterChange={setFilter}
          onSelect={(q) => go(q.index)}
          // The eye opens the question on its statement.
          onPreview={(q) => go(q.index, items[q.index]?.kind === "code" ? "problem" : "editor")}
          showScore={showMarks}
          collapsed={collapsed}
          onToggleCollapsed={() => setCollapsed((v) => !v)}
        />

        <div className="flex min-w-0 flex-1 flex-col gap-3 px-3 py-3.5 sm:px-4 lg:flex-row lg:overflow-hidden">
          {/* ── CENTRE: the question and the answer ─────────────────────── */}
          <div
            className={
              expanded
                ? "fixed inset-0 z-[60] flex min-h-0 flex-col gap-3 overflow-y-auto bg-white p-3 custom-scrollbar"
                : "flex min-h-0 min-w-0 flex-col gap-3 pr-0.5 custom-scrollbar lg:flex-1 lg:overflow-y-auto"
            }
          >
            <QuestionHeader
              number={index + 1}
              title={listTitleOf(item, index)}
              difficulty={difficultyOf(item.question)}
              onPrev={() => go(index - 1)}
              onNext={() => go(index + 1)}
              canPrev={index > 0}
              canNext={index < items.length - 1}
              expanded={expanded}
              onToggleExpand={() => setExpanded((v) => !v)}
            />

            {item.kind === "code" ? (
              <>
                <CodeWorkspace
                  tabs={STUDENT_TABS}
                  activeTab={codeTab}
                  onTabChange={setCodeTab}
                  files={item.answer?.files || []}
                  selectedPath={filePath}
                  onSelectFile={setFilePath}
                  onFileContentChange={noop}
                  // reviewData already gives every file its editor language.
                  toMonacoLanguage={(language) => language}
                  projectName="Your files"
                  language={item.answer?.files?.[0]?.language || ""}
                  languages={[]}
                  onLanguageChange={noop}
                  readOnly
                  running={false}
                  descriptionHtml={problemHtmlOf(item.question)}
                  constraints={constraintsOf(item.question)}
                  hints={[]}
                  testCases={testCasesOf(item.question)}
                  solution=""
                  showTestResult={!!testResult}
                  testResult={testResult}
                  showScore={showMarks}
                  editorHeight={editorHeight}
                  expanded={expanded}
                  onToggleExpand={() => setExpanded((v) => !v)}
                  noCode={NO_CODE}
                />

                {/* Console: what the program printed, saved with the answer. Nothing runs here. */}
                <div className="flex-none border-t border-[#E7EEF8] bg-white">
                  {graderLabel && (
                    <div className="flex items-center px-3 py-1.5">
                      <span className="rounded-[5px] bg-[#EEF2F8] px-2 py-[2px] text-[10px] font-semibold uppercase tracking-wide text-[#66789C]">
                        {graderLabel}
                      </span>
                    </div>
                  )}
                  <div style={{ height: 240 }}>
                    <BottomPanel
                      activeTab="terminal"
                      onTabChange={noop}
                      mode="terminal"
                      // The live console's look: output only, no input bar or
                      // stdin box while nothing runs (and nothing runs here).
                      liveTerminal
                      isSubmitting={false}
                      testResult={null}
                      termLines={termLines}
                      running={false}
                      stdin=""
                      lastRuntime={null}
                      setStdin={noop}
                      onClearTerm={() => setTermLines([])}
                      interactive
                      awaitingInput={false}
                      inputPrompt=""
                      onSubmitInput={noop}
                      selectedCaseIndex={0}
                      onSelectCase={noop}
                    />
                  </div>
                </div>
              </>
            ) : (
              <AnswerCard item={item} />
            )}
          </div>

          {/* ── RIGHT: marks, read-only ─────────────────────────────────── */}
          {showMarks && !expanded && (
            <div className="flex w-full min-h-0 flex-none flex-col gap-3 pr-0.5 custom-scrollbar lg:w-[300px] lg:overflow-y-auto">
              <OverallMarksCard earned={overall.earned} total={overall.total} attempted={overall.attempted} />
              {mark && <QuestionMarkCard item={item} earned={mark.earned} max={mark.max} />}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
