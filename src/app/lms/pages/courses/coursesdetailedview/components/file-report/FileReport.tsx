"use client"

// Report on one PPT / PDF / Word / video: how the class did on its MCQs and
// coding exercises. Opened from the Live MCQ window (LiveMcq.tsx) and from the
// exercise window.
//   Questions  which slide needs explaining again: where it is (a click goes to
//              that slide), how many answered, how many were right, what most got
//              wrong. A row opens to the options, who picked them, who is left.
//   Topics     the MCQs taken together by the topic given to each when it was made:
//              how the class did, and a row opens to who needs help in it.
//   Students   who attended how many, and how many were correct; a row opens to
//              each MCQ with a green tick or a red cross.
// Preview & Print is the Reports page's own (PrintPreviewModal). The figures are
// counted in reportModel.ts from GET /file-report/:nodeId.
import React, { Fragment, useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { AlertCircle, Check, ChevronDown, ChevronRight, ClipboardList, Code2, HelpCircle, Loader2, MapPin, Printer, RefreshCw, Search, X } from "lucide-react"
import { PrintPreviewModal } from "@/app/lms/pages/businessreports/components/PrintPreviewModal"
import { usePrintSetup } from "@/app/lms/pages/courses/courseReport/usePrintSetup"
import { isChoice, isText, MCQ_TYPES, rightAnswer } from "../quiz/mcqTypes"
import type { PlaceWord, SlideExerciseTarget } from "../slide-exercise/slideExercises"
import {
  briefly, buildView, inFull, pctOf, placeOf, placesText, toneOfPct, topicName, whenText, wordOf,
  type KindFilter, type Mark, type QuestionLine, type Remark, type ReportStudent, type StudentLine, type Tone, type TopicLine,
} from "./reportModel"
import { RightWrong } from "./LiveMcq"
import { useFileReport } from "./useFileReport"
import { PRINT_LAYOUTS, printTable, type PrintLayout } from "./reportPrint"

const TONE: Record<Tone, string> = {
  good: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warn: "bg-amber-50 text-amber-800 border-amber-200",
  bad: "bg-rose-50 text-rose-700 border-rose-200",
  idle: "bg-gray-50 text-gray-600 border-gray-200",
}
const BAR: Record<Tone, string> = { good: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-rose-500", idle: "bg-gray-300" }
const TH = "sticky top-0 z-[1] bg-gray-50 border-b border-gray-200 px-3 py-2.5 text-left text-xs font-semibold text-gray-600 whitespace-nowrap"
const TD = "px-3 py-3 text-[13px] text-gray-800 align-top border-b border-gray-100"
const BTN = "inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-gray-200 bg-white text-[13px] font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
const SELECT = "h-9 max-w-[220px] rounded-lg border border-gray-200 bg-white px-2.5 text-[13px] text-gray-800"

const Chip = ({ remark }: { remark: Remark }) => (
  <span className={`inline-block rounded-md border px-2 py-0.5 text-xs font-medium ${TONE[remark.tone]}`}>{remark.text}</span>
)
const Meter = ({ pct, tone }: { pct: number | null; tone: Tone }) => (
  <span className="block h-1.5 w-20 overflow-hidden rounded-full bg-gray-100"><span className={`block h-full rounded-full ${BAR[tone]}`} style={{ width: `${pct || 0}%` }} /></span>
)
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

export default function FileReport({ target, trail = [], mcqEnabled, exerciseEnabled, onGo, onClose }: {
  target: SlideExerciseTarget
  trail?: string[]
  mcqEnabled: boolean
  exerciseEnabled: boolean
  /** Moves the viewer to a slide / page / second; absent when it can't */
  onGo?: (position: number) => void
  onClose: () => void
}) {
  const { fileType, fileName } = target
  const word = wordOf(fileType)
  const { data, error, loading, load } = useFileReport(target)
  const [tab, setTab] = useState<"students" | "topics" | "questions">("students")
  const [batchId, setBatchId] = useState("")
  const [kind, setKind] = useState<KindFilter>("all")
  const [search, setSearch] = useState("")
  const [openRow, setOpenRow] = useState<string | null>(null)
  const [printing, setPrinting] = useState<PrintLayout | null>(null)
  const [printMenu, setPrintMenu] = useState(false)


  // The report and its Print Preview sit on the page itself, so a viewer in the
  // browser's full screen comes out of it first
  useEffect(() => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) }, [])
  useEffect(() => {
    if (printing) return // the Print Preview has its own keys
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (printMenu) setPrintMenu(false); else onClose() }
      // Arrows and the like must not turn the slides behind the report
      e.stopPropagation()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [printing, printMenu, onClose])

  const view = useMemo(() => (data ? buildView(data, { word, batchId, kind }) : null), [data, word, batchId, kind])
  const needle = search.trim().toLowerCase()
  const has = (...texts: string[]) => !needle || texts.some(t => t.toLowerCase().includes(needle))
  const shown = tab === "topics" && !view?.mcqs ? "students" : tab // coding exercises have no topic
  const questions = (view?.questions || []).filter(l => has(l.text, l.code, l.q.topic || "", placeOf(word, l.q.position)))
  const topics = (view?.topics || []).filter(t => has(topicName(t.topic)))
  const students = (view?.students || []).filter(l => has(l.student.name, l.student.regNo, l.student.email))
  const bothKinds = !!data && data.questions.some(q => q.kind === "mcq") && data.questions.some(q => q.kind === "code")
  const go = onGo && ((position: number) => { onGo(position); onClose() })

  // ── Preview & Print
  const { letterhead, initialFormat } = usePrintSetup()
  const batchName = data?.batches.find(b => b.id === batchId)?.name || (data?.batches.length === 1 ? data.batches[0].name : "All batches")
  const print = useMemo(() => (view && printing ? printTable(view, printing, word) : null), [view, printing, word])
  const printMeta = useMemo(() => ({
    title: `${kind === "mcq" ? "MCQ" : kind === "code" ? "Coding" : "MCQ & Coding"} Report — ${PRINT_LAYOUTS.find(p => p.key === printing)?.label || ""}`,
    scope: data?.courseName || "",
    generated: new Date().toLocaleString(),
    filters: [`File: ${data?.fileName || fileName || ""}`, data?.nodeTitle ? `Course topic: ${data.nodeTitle}` : "", `Batch: ${batchName}`].filter(Boolean).join("   |   "),
    ...letterhead,
  }), [kind, printing, data, fileName, batchName, letterhead])
  const snapshot = useMemo(() => ({ draft: {}, rows: [], generated: printMeta.generated }), [printMeta.generated])

  if (typeof document === "undefined") return null

  return createPortal(
    // Portalled, but React still passes its events up to the viewer: stop them
    <div onClick={e => e.stopPropagation()} onContextMenu={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
      {/* The Print Preview's own menus (Export, element menus) open above it */}
      <style>{`[data-radix-popper-content-wrapper]{z-index:2700 !important}`}</style>
      <div role="dialog" aria-modal aria-label="File report" className="fixed inset-0 z-[2500] flex flex-col bg-[#F7F7F5] text-gray-900">
        <header className="flex flex-wrap items-center gap-3 border-b border-gray-200 bg-white px-4 py-3 sm:px-6">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600"><ClipboardList size={18} /></span>
          <div className="min-w-0 flex-1">
            <h2 className="m-0 truncate text-base font-semibold">Report · {data?.fileName || fileName}</h2>
            <p className="m-0 truncate text-xs text-gray-600">{trail.length ? trail.join(" › ") : [data?.courseName, data?.nodeTitle].filter(Boolean).join(" › ")}</p>
          </div>
          <button type="button" className={BTN} onClick={load} disabled={loading}><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
          <div className="relative">
            <button type="button" onClick={() => setPrintMenu(o => !o)} disabled={!view?.questions.length || !view.students.length} aria-expanded={printMenu}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 text-[13px] font-semibold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50">
              <Printer size={15} /> Preview &amp; Print <ChevronDown size={14} />
            </button>
            {printMenu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setPrintMenu(false)} />
                <div role="menu" className="absolute right-0 top-11 z-20 w-72 rounded-xl border border-gray-200 bg-white p-1.5 shadow-xl">
                  {PRINT_LAYOUTS.filter(p => !p.mcq || view?.mcqs).map(p => (
                    <button key={p.key} type="button" role="menuitem" onClick={() => { setPrintMenu(false); setPrinting(p.key) }} className="block w-full rounded-lg px-3 py-2 text-left hover:bg-orange-50">
                      <span className="block text-[13px] font-semibold text-gray-900">{p.label}</span>
                      <span className="block text-xs text-gray-600">{p.hint}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <button type="button" className={`${BTN} w-9 !px-0`} onClick={onClose} aria-label="Close the report" title="Close"><X size={16} /></button>
        </header>

        {error ? (
          <State icon={<AlertCircle size={22} className="text-rose-600" />} title={error} text="Your class's answers are safe. Try once more.">
            <button type="button" className={BTN} onClick={load}><RefreshCw size={14} /> Try again</button>
          </State>
        ) : !data || !view ? (
          <State icon={<Loader2 size={22} className="animate-spin text-orange-600" />} title="Loading the report" />
        ) : !data.questions.length ? (
          <State icon={<ClipboardList size={22} className="text-orange-600" />} title="Nothing to report on yet"
            text={`Right-click a ${word === "Video" ? "moment of the video" : word.toLowerCase()} to create ${[mcqEnabled && "an MCQ", exerciseEnabled && "an exercise"].filter(Boolean).join(" or ")}. Students' answers show here. Live polls are voted on without names, so they are not part of this report.`} />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 py-4 sm:px-6">
            <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
              <Tile label="Questions" value={String(view.questions.length)} note={[view.mcqs && `${view.mcqs} MCQ`, view.codes && `${view.codes} coding`].filter(Boolean).join(" · ")} />
              <Tile label="Students attended" value={`${view.attended} / ${view.students.length}`} note={view.students.length > view.attended ? `${view.students.length - view.attended} not started` : view.students.length ? "Everyone has started" : "No students in this batch"} />
              <Tile label="Completed everything" value={`${view.finished} / ${view.students.length}`} note={`${pctOf(view.finished, view.students.length) ?? 0}% of the class`} />
              {view.mcqs > 0
                ? <Tile label="Correct answers" value={view.accuracyPct == null ? "—" : `${view.accuracyPct}%`} note={view.marked ? "of the MCQs answered" : "No MCQ here has a right answer set"} />
                : <Tile label="Coding runs" value={String(view.questions.reduce((n, l) => n + l.done.reduce((r, m) => r + (m.kind === "code" ? m.run.runs : 0), 0), 0))} note="by all students" />}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <div role="tablist" className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5">
                {(["students", ...(view.mcqs ? ["topics" as const] : []), "questions"] as const).map(t => (
                  <button key={t} type="button" role="tab" aria-selected={shown === t} onClick={() => { setTab(t); setOpenRow(null); setSearch("") }}
                    className={`h-8 rounded-md px-3.5 text-[13px] font-semibold ${shown === t ? "bg-orange-600 text-white" : "text-gray-700 hover:bg-gray-50"}`}>
                    {t === "questions" ? `Questions (${view.questions.length})` : t === "topics" ? `Topics (${view.topics.filter(l => l.topic).length})` : `Students (${view.students.length})`}
                  </button>
                ))}
              </div>
              <span className="flex-1" />
              {data.batches.length > 1 && (
                <select aria-label="Batch" className={SELECT} value={batchId} onChange={e => setBatchId(e.target.value)}>
                  <option value="">All batches</option>
                  {data.batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              )}
              {bothKinds && (
                <select aria-label="Type" className={SELECT} value={kind} onChange={e => setKind(e.target.value as KindFilter)}>
                  <option value="all">MCQ and coding</option>
                  <option value="mcq">MCQ only</option>
                  <option value="code">Coding only</option>
                </select>
              )}
              <label className="flex h-9 w-56 items-center gap-2 rounded-lg border border-gray-200 bg-white px-2.5 focus-within:border-orange-400">
                <Search size={14} className="shrink-0 text-gray-500" />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder={shown === "questions" ? "Search question or topic" : shown === "topics" ? "Search topics" : "Search name or reg no"} className="w-full min-w-0 bg-transparent text-[13px] outline-none placeholder:text-gray-500" />
              </label>
            </div>

            <div className="min-h-[260px] flex-1 overflow-auto rounded-xl border border-gray-200 bg-white">
              {shown === "topics" ? (
                <table className="w-full min-w-[860px] border-collapse">
                  <thead>
                    <tr>
                      <th className={`${TH} w-8`} aria-label="Open" />
                      <th className={`${TH} w-[30%]`}>Topic</th>
                      <th className={TH}>{word === "Video" ? "Times" : `${word}s`}</th>
                      <th className={TH}>MCQs</th>
                      <th className={TH}>Attended</th>
                      <th className={TH}>Correct</th>
                      <th className={TH}>Needs help</th>
                      <th className={TH}>Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topics.map(t => {
                      const key = `topic:${t.topic}`
                      const open = openRow === key
                      const weak = t.students.filter(s => toneOfPct(s.pct) === "bad").length
                      return (
                        <Fragment key={key}>
                          <tr className="cursor-pointer hover:bg-orange-50/40" onClick={() => setOpenRow(open ? null : key)}>
                            <td className={TD}><Opener open={open} label={`Students in ${topicName(t.topic)}`} /></td>
                            <td className={`${TD} break-words font-semibold`}>
                              {topicName(t.topic)}
                              {!t.topic && <span className="block text-xs font-normal text-gray-600">Open these with Edit MCQ to add one</span>}
                            </td>
                            <td className={`${TD} tabular-nums`}>{placesText(word, t.questions.map(l => l.q.position)).replace(/^(Slide|Page)s? /, "")}</td>
                            <td className={`${TD} tabular-nums`}>{t.questions.length}</td>
                            <td className={`${TD} tabular-nums`}><b className="font-semibold">{t.students.length}</b> / {view.students.length}<Meter pct={pctOf(t.students.length, view.students.length)} tone={t.students.length ? "good" : "idle"} /></td>
                            <td className={`${TD} tabular-nums`}>{t.correctPct == null ? "—" : <><b className="font-semibold">{t.correctPct}%</b> <span className="text-gray-600">({t.correct} of {t.answers})</span><Meter pct={t.correctPct} tone={toneOfPct(t.correctPct)} /></>}</td>
                            <td className={TD}>{weak ? <span className="font-medium text-rose-700">{plural(weak, "student")}</span> : "—"}</td>
                            <td className={TD}><Chip remark={t.remark} /></td>
                          </tr>
                          {open && <tr><td colSpan={8} className="border-b border-gray-200 bg-[#FBFAF8] px-4 py-4 sm:pl-12"><TopicDetail line={t} word={word} go={go} /></td></tr>}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              ) : shown === "questions" ? (
                <table className="w-full min-w-[960px] border-collapse">
                  <thead>
                    <tr>
                      <th className={`${TH} w-8`} aria-label="Open" />
                      <th className={TH}>{word === "Video" ? "Time" : word}</th>
                      <th className={TH}>ID</th>
                      <th className={`${TH} w-[30%]`}>Question</th>
                      {view.mcqs > 0 && <th className={TH}>Topic</th>}
                      <th className={TH}>Attended</th>
                      {view.mcqs > 0 && <th className={TH}>Correct</th>}
                      {view.mcqs > 0 && <th className={TH}>Common wrong answer</th>}
                      <th className={TH}>Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {questions.map(l => {
                      const key = `${l.q.kind}:${l.q.id}`
                      const open = openRow === key
                      const donePct = pctOf(l.done.length, view.students.length)
                      return (
                        <Fragment key={key}>
                          <tr className="cursor-pointer hover:bg-orange-50/40" onClick={() => setOpenRow(open ? null : key)}>
                            <td className={TD}><Opener open={open} label={`Details of ${l.code}`} /></td>
                            <td className={TD}><Place text={placeOf(word, l.q.position)} onGo={go && (() => go(l.q.position))} /></td>
                            <td className={`${TD} font-semibold`}>
                              <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={l.q.kind === "mcq" ? "MCQ" : "Coding"}>
                                {l.q.kind === "mcq" ? <HelpCircle size={14} className="text-orange-600" /> : <Code2 size={14} className="text-blue-700" />}{l.code}
                              </span>
                            </td>
                            <td className={TD}><span className="line-clamp-2 whitespace-pre-line">{l.text}</span>{l.side && <span className="mt-0.5 block text-xs text-gray-600">{MCQ_TYPES[l.side.type].label}</span>}</td>
                            {view.mcqs > 0 && <td className={`${TD} max-w-[180px] break-words`}>{l.q.topic || "—"}</td>}
                            <td className={`${TD} tabular-nums`}><b className="font-semibold">{l.done.length}</b> / {view.students.length}<Meter pct={donePct} tone={l.done.length ? "good" : "idle"} /></td>
                            {view.mcqs > 0 && <td className={`${TD} tabular-nums`}>{l.correctPct == null ? "—" : <><b className="font-semibold">{l.correctPct}%</b> <span className="text-gray-600">({l.correct})</span><Meter pct={l.correctPct} tone={toneOfPct(l.correctPct)} /></>}</td>}
                            {view.mcqs > 0 && <td className={TD}>{l.trap ? <span className="line-clamp-2">{l.trap.mark && <b className="font-semibold">{l.trap.mark}. </b>}{l.trap.text} <span className="text-gray-600">({l.trap.count})</span></span> : "—"}</td>}
                            <td className={TD}><Chip remark={l.remark} /></td>
                          </tr>
                          {open && <tr><td colSpan={view.mcqs > 0 ? 9 : 6} className="border-b border-gray-200 bg-[#FBFAF8] px-4 py-4 sm:pl-12"><QuestionDetail line={l} /></td></tr>}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full min-w-[860px] border-collapse">
                  <thead>
                    <tr>
                      <th className={`${TH} w-8`} aria-label="Open" />
                      <th className={TH}>Reg No</th>
                      <th className={TH}>Student</th>
                      {data.batches.length > 1 && <th className={TH}>Batch</th>}
                      {view.mcqs > 0 && <th className={TH}>Attended</th>}
                      {view.marked > 0 && <th className={TH}>Correct</th>}
                      {view.codes > 0 && <th className={TH}>Coding attended</th>}
                      <th className={TH}>Last activity</th>
                      <th className={TH}>Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map(l => {
                      const open = openRow === l.student.id
                      return (
                        <Fragment key={l.student.id}>
                          <tr className="cursor-pointer hover:bg-orange-50/40" onClick={() => setOpenRow(open ? null : l.student.id)}>
                            <td className={TD}><Opener open={open} label={`Answers of ${l.student.name}`} /></td>
                            <td className={`${TD} whitespace-nowrap`}>{l.student.regNo || "—"}</td>
                            <td className={`${TD} font-medium`}>{l.student.name}</td>
                            {data.batches.length > 1 && <td className={TD}>{l.batch || "—"}</td>}
                            {view.mcqs > 0 && <td className={`${TD} tabular-nums`}><b className="font-semibold">{l.mcqDone}</b> / {view.mcqs}</td>}
                            {view.marked > 0 && <td className={`${TD} tabular-nums`}><b className="font-semibold">{l.mcqCorrect}</b> / {view.marked}<Meter pct={l.scorePct} tone={l.mcqDone ? toneOfPct(l.scorePct) : "idle"} /></td>}
                            {view.codes > 0 && <td className={`${TD} tabular-nums`}>{l.codeDone} / {view.codes}</td>}
                            <td className={`${TD} whitespace-nowrap`}>{whenText(l.last)}</td>
                            <td className={TD}><Chip remark={l.remark} /></td>
                          </tr>
                          {open && <tr><td colSpan={9} className="border-b border-gray-200 bg-[#FBFAF8] px-4 py-4 sm:pl-12"><StudentDetail line={l} questions={view.questions} topics={view.topics} word={word} go={go} /></td></tr>}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              )}
              {!(shown === "questions" ? questions : shown === "topics" ? topics : students).length && (
                <p className="m-0 px-4 py-10 text-center text-[13px] text-gray-600">{needle ? "Nothing matches your search" : shown === "students" ? "No students in this batch" : "No questions of this type"}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {print && (
        <PrintPreviewModal
          open
          onClose={() => setPrinting(null)}
          snapshot={snapshot}
          blocks={print.blocks}
          appendix={print.appendix}
          letterhead={letterhead}
          initialFormat={initialFormat}
          meta={printMeta}
          fields={print.fields}
          defaultEnabled={print.enabled}
          filenameBase={`${(data?.fileName || fileName || "file").replace(/\.\w+$/, "").replace(/[^\w-]+/g, "-")}-report-${printing}`}
          layerClassName="z-[2600]"
          serialPerRow
        />
      )}
    </div>,
    document.body,
  )
}

// ─── Pieces ────────────────────────────────────────

const cell = (m: Mark | null, side: QuestionLine["side"]) => {
  if (!m) return <span className="text-gray-500">Not attended</span>
  if (m.kind === "code") return <span className="text-emerald-700">Attended · {plural(m.run.runs, "run")}{m.run.language ? ` · ${m.run.language}` : ""}</span>
  const { correct, tries } = m.answer
  const partly = correct === false && (side?.pairs || side?.items) ? ` · ${briefly(side, m.answer)} right` : ""
  return (
    <span className={`inline-flex items-center gap-2 ${correct === null ? "text-blue-700" : correct ? "text-emerald-700" : "text-rose-700"}`}>
      <RightWrong right={correct} />{correct === null ? "Answered" : correct ? "Correct" : "Wrong"}{partly}{tries > 1 ? ` · ${tries} tries` : ""}
    </span>
  )
}

function QuestionDetail({ line }: { line: QuestionLine }) {
  const names = (list: ReportStudent[]) => list.map(s => s.name).join(", ")
  const { side } = line
  const written = !!side && (isText(side.type) || side.type === "numeric")
  return (
    <div className="flex max-w-4xl flex-col gap-3 text-[13px] text-gray-800">
      {side && written && (
        <p className="m-0 whitespace-pre-line break-words"><b className="font-semibold">{side.type === "numeric" ? "Right" : "Expected"} answer:</b> {rightAnswer(side) || "none set, so the answers are not marked"}</p>
      )}
      {side && !written && !isChoice(side.type) && <p className="m-0 text-gray-600">{side.items ? "In the right order, with how many had each one in its place" : "How many had each pair right"}</p>}
      {line.q.exercise && <p className="m-0 text-gray-600">Exercise: {line.q.exercise}{line.q.module ? ` · ${line.q.module}` : ""}</p>}
      {line.rows.map((r, i) => {
        const n = r.who.length
        const p = pctOf(n, line.done.length) || 0
        const good = r.right && !r.wrong
        return (
          <div key={i} className={`rounded-lg border bg-white px-3 py-2 ${good ? "border-emerald-300" : "border-gray-200"}`}>
            <div className="flex items-start gap-2">
              {(r.mark || good) && <span className={`flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-1 text-xs font-semibold ${good ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-700"}`}>{good ? <Check size={14} aria-label="Right" /> : r.mark}</span>}
              <span className="min-w-0 flex-1 whitespace-pre-line break-words leading-6">{r.text}{r.goal && <><span className="text-gray-500"> → </span><b className="font-semibold">{r.goal}</b></>}{r.image && <img src={r.image} alt="" className="mt-1 max-h-20 rounded" />}</span>
              {side!.type !== "essay" && <span className="whitespace-nowrap leading-6 tabular-nums"><b className="font-semibold">{n}</b> · {p}%</span>}
            </div>
            {side!.type !== "essay" && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className={`h-full rounded-full ${r.right ? "bg-emerald-500" : "bg-orange-400"}`} style={{ width: `${p}%` }} /></div>}
            {r.wrong ? r.wrong.length > 0 && <p className="m-0 mt-1.5 text-xs text-gray-600">Not right: {names(r.wrong)}</p>
              : n > 0 && <p className="m-0 mt-1.5 text-xs text-gray-600">{names(r.who)}</p>}
          </div>
        )
      })}
      {line.otherPicks > 0 && <p className="m-0 text-xs text-gray-600">{plural(line.otherPicks, "answer")} picked an option that has been changed since.</p>}
      {line.q.kind === "code" && (
        <p className="m-0"><b className="font-semibold">Attended ({line.done.length}):</b> {line.done.length ? line.done.map(m => m.kind === "code" ? `${m.student.name} (${plural(m.run.runs, "run")})` : "").join(", ") : "Nobody yet"}</p>
      )}
      <p className="m-0"><b className="font-semibold">Not attended ({line.missing.length}):</b> {line.missing.length ? names(line.missing) : "Nobody, everyone is done"}</p>
    </div>
  )
}

const GROUPS: { tone: Tone; label: string }[] = [{ tone: "bad", label: "Needs help" }, { tone: "warn", label: "Revise" }, { tone: "good", label: "Good" }, { tone: "idle", label: "Answered, not marked" }]

/** A topic: its MCQs, then the students by how much of it they had right. */
function TopicDetail({ line, word, go }: { line: TopicLine; word: PlaceWord; go?: (position: number) => void }) {
  return (
    <div className="flex max-w-4xl flex-col gap-3 text-[13px] text-gray-800">
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {line.questions.map(l => (
          <li key={l.code} className="flex items-baseline gap-3">
            <span className="w-20 shrink-0"><Place text={placeOf(word, l.q.position)} onGo={go && (() => go(l.q.position))} /></span>
            <b className="w-8 shrink-0 font-semibold">{l.code}</b>
            <span className="min-w-0 flex-1 truncate" title={l.text}>{l.text}</span>
            <span className="whitespace-nowrap tabular-nums">{!l.done.length ? "Not attended yet" : l.correctPct == null ? `${l.done.length} answered` : `${l.correctPct}% correct`}</span>
          </li>
        ))}
      </ul>
      {GROUPS.map(({ tone, label }) => {
        const list = line.students.filter(s => toneOfPct(s.pct) === tone)
        return list.length > 0 && (
          <p key={tone} className="m-0 leading-6"><Chip remark={{ tone, text: `${label} (${list.length})` }} /> {list.map(s => (s.done ? `${s.student.name} (${s.correct} of ${s.done})` : s.student.name)).join(", ")}</p>
        )
      })}
      <p className="m-0"><b className="font-semibold">Not attended ({line.missing.length}):</b> {line.missing.length ? line.missing.map(s => s.name).join(", ") : "Nobody, everyone is done"}</p>
    </div>
  )
}

function StudentDetail({ line, questions: all, topics, word, go }: { line: StudentLine; questions: QuestionLine[]; topics: TopicLine[]; word: PlaceWord; go?: (position: number) => void }) {
  return (<>
    {topics.some(t => t.topic) && (
      <p className="m-0 mb-2 flex flex-wrap items-center gap-1.5 text-xs">
        <span className="font-semibold text-gray-700">By topic:</span>
        {topics.map(t => {
          const own = t.students.find(s => s.student.id === line.student.id)
          return <Chip key={t.topic} remark={{ tone: own ? toneOfPct(own.pct) : "idle", text: `${topicName(t.topic)} · ${!own ? "not attended" : own.done ? `${own.correct} of ${own.done}` : "answered"}` }} />
        })}
      </p>
    )}
    <table className="w-full max-w-5xl border-collapse text-[13px]">
      <tbody>
        {all.map((l, i) => {
          const m = line.marks[i]
          return (
            <tr key={l.code} className="border-b border-gray-200 last:border-0">
              <td className="w-24 py-2 pr-3 align-top"><Place text={placeOf(word, l.q.position)} onGo={go && (() => go(l.q.position))} /></td>
              <td className="w-12 py-2 pr-3 align-top font-semibold">{l.code}</td>
              <td className="py-2 pr-3 align-top"><span className="line-clamp-2 whitespace-pre-line">{l.text}</span>{l.q.topic && <span className="block text-xs text-gray-600">{l.q.topic}</span>}</td>
              <td className="w-[30%] py-2 pr-3 align-top text-gray-700">{m?.kind === "mcq" && l.side && <div className="max-h-40 overflow-y-auto whitespace-pre-line break-words">{inFull(l.side, m.answer)}</div>}</td>
              <td className="w-48 py-2 align-top font-medium">{cell(m, l.side)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  </>)
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
      <p className="m-0 text-xs font-medium text-gray-600">{label}</p>
      <p className="m-0 mt-0.5 text-xl font-semibold tabular-nums text-gray-900">{value}</p>
      <p className="m-0 text-xs text-gray-600">{note}</p>
    </div>
  )
}

function Opener({ open, label }: { open: boolean; label: string }) {
  return <button type="button" aria-expanded={open} aria-label={label} className="rounded p-0.5 text-gray-600 hover:bg-gray-100">{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button>
}

/** "Slide 7": goes there when the viewer can. */
function Place({ text, onGo }: { text: string; onGo?: () => void }) {
  if (!onGo || text === "—") return <span className="whitespace-nowrap font-medium">{text}</span>
  return (
    <button type="button" onClick={e => { e.stopPropagation(); onGo() }} title={`Go to ${text}`}
      className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-orange-700 underline-offset-2 hover:underline">
      <MapPin size={13} /> {text}
    </button>
  )
}

function State({ icon, title, text, children }: { icon: React.ReactNode; title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
      {icon}
      <p className="m-0 text-sm font-semibold text-gray-900">{title}</p>
      {text && <p className="m-0 max-w-md text-[13px] text-gray-600">{text}</p>}
      {children}
    </div>
  )
}
