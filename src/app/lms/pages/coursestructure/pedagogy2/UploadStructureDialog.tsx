"use client"

// Upload document: pick the trainer's course-structure Excel, check what was
// read (modules, topics, I Do / We Do / You Do hours, totals), then build it
// into the selected phase. Parsing and saving live in importStructure.ts; this
// is only the picker, the preview and the progress.

import React, { useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from "lucide-react"
import {
    activityMapFor,
    hasHours,
    hierarchyModeOf,
    parseStructureWorkbook,
    type Hours,
    type ImportModule,
    type ImportResult,
    type ParsedWorkbook,
} from "./importStructure"
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink"

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))
const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase()
const topicHours = (m: ImportModule): Hours =>
    m.topics.reduce(
        (h, t) => ({ iDo: h.iDo + t.hours.iDo, weDo: h.weDo + t.hours.weDo, youDo: h.youDo + t.hours.youDo, assessment: h.assessment + t.hours.assessment }),
        { iDo: 0, weDo: 0, youDo: 0, assessment: 0 },
    )

export default function UploadStructureDialog({
    open,
    onClose,
    course,
    phase,
    existingModuleTitles,
    onImport,
}: {
    open: boolean
    onClose: () => void
    course: any
    /** The phase being worked on; "" for a course without phases. */
    phase: string
    /** Modules already in this phase. A sheet with the same module name is skipped. */
    existingModuleTitles: string[]
    onImport: (modules: ImportModule[], onProgress: (done: number, total: number, label: string) => void) => Promise<ImportResult>
}) {
    const fileRef = useRef<HTMLInputElement | null>(null)
    const [fileName, setFileName] = useState("")
    const [parsed, setParsed] = useState<ParsedWorkbook | null>(null)
    const [parseError, setParseError] = useState("")
    const [stage, setStage] = useState<"pick" | "parsing" | "preview" | "importing" | "done">("pick")
    const [selected, setSelected] = useState<boolean[]>([])
    const [progress, setProgress] = useState({ done: 0, total: 0, label: "" })
    const [result, setResult] = useState<ImportResult | null>(null)

    useEffect(() => {
        if (!open) return
        setFileName(""); setParsed(null); setParseError(""); setStage("pick")
        setSelected([]); setProgress({ done: 0, total: 0, label: "" }); setResult(null)
    }, [open])

    const activities = useMemo(() => activityMapFor(course), [course])
    const mode = useMemo(() => hierarchyModeOf(course), [course])
    const existing = useMemo(() => new Set(existingModuleTitles.map(key)), [existingModuleTitles])
    const phaseLabel = phase || "this course"

    const modules = parsed?.modules ?? []
    const isExisting = (m: ImportModule) => existing.has(key(m.title))
    const chosen = modules.filter((m, i) => selected[i] && !isExisting(m))

    const totals = useMemo(() => {
        const h = { iDo: 0, weDo: 0, youDo: 0, assessment: 0 }
        let topics = 0
        for (const m of chosen) {
            const t = topicHours(m)
            h.iDo += t.iDo; h.weDo += t.weDo; h.youDo += t.youDo; h.assessment += t.assessment
            topics += m.topics.length
        }
        return { h, topics }
    }, [chosen])

    if (!open) return null

    const busy = stage === "parsing" || stage === "importing"
    const close = () => { if (!busy) onClose() }

    const pickFile = async (file: File | undefined) => {
        if (!file) return
        setFileName(file.name); setParseError(""); setParsed(null); setStage("parsing")
        try {
            const wb = await parseStructureWorkbook(await file.arrayBuffer())
            if (!wb.modules.length) {
                setParseError("No sheet in this file looks like a course structure. Each module's sheet needs Module and Topic columns and I Do / We Do / You Do hour columns.")
                setStage("pick")
                return
            }
            setParsed(wb)
            setSelected(wb.modules.map((m) => !existing.has(key(m.title))))
            setStage("preview")
        } catch (err: any) {
            setParseError(`Could not read this file: ${err?.message || err}`)
            setStage("pick")
        } finally {
            if (fileRef.current) fileRef.current.value = ""
        }
    }

    const runImport = async () => {
        if (!chosen.length || !mode) return
        setStage("importing")
        setProgress({ done: 0, total: 0, label: "Starting…" })
        try {
            const r = await onImport(chosen, (done, total, label) => setProgress({ done, total, label }))
            setResult(r)
        } catch (err: any) {
            setResult({ modules: 0, subModules: 0, topics: 0, hourRows: 0, levelRows: 0, error: err?.message || String(err) })
        }
        setStage("done")
    }

    const missing: string[] = []
    if (totals.h.iDo && !activities.iDo) missing.push(`I Do (${fmt(totals.h.iDo)} h): the course has no I Do activity`)
    if (totals.h.weDo && !activities.weDo) missing.push(`We Do (${fmt(totals.h.weDo)} h): the course has no We Do activity`)
    if (totals.h.youDo && !activities.youDo) missing.push(`You Do (${fmt(totals.h.youDo)} h): the course has no You Do activity`)
    if (totals.h.assessment && !activities.assessment) missing.push(`Assessment (${fmt(totals.h.assessment)} h): the course has no Assessment activity`)

    const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0

    return (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" onClick={blinkOutside}>
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="pedagogy-upload-title"
                className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-3 border-b border-gray-200 bg-gradient-to-r from-[#FFF3EA] to-white px-4 py-3">
                    <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFE4D0] text-[#F97316]"><Upload className="h-4 w-4" /></span>
                        <div>
                            <h2 id="pedagogy-upload-title" className="text-sm font-semibold text-[#9A3F0A]">Upload document{phase ? ` · ${phase}` : ""}</h2>
                            <p className="text-[11px] text-gray-500">Course-structure Excel → modules, topics, levels and I Do / We Do / You Do hours.</p>
                        </div>
                    </div>
                    <button data-modal-close type="button" onClick={close} disabled={busy} aria-label="Close" className="rounded-md p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-40"><X className="h-4 w-4" /></button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                    {!mode && (
                        <div className="flex gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>Upload fills courses whose levels are Module → Topic or Module → Sub Module → Topic. This course uses {(course?.courseHierarchy || []).join(" → ") || "no levels"}.</span>
                        </div>
                    )}

                    <input
                        ref={fileRef}
                        type="file"
                        accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                        className="hidden"
                        onChange={(e) => pickFile(e.target.files?.[0])}
                    />

                    {(stage === "pick" || stage === "parsing" || stage === "preview") && (
                        <button
                            type="button"
                            disabled={busy || !mode}
                            onClick={() => fileRef.current?.click()}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => { e.preventDefault(); if (!busy && mode) pickFile(e.dataTransfer.files?.[0]) }}
                            className={`flex w-full items-center gap-3 rounded-lg border-2 border-dashed px-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${stage === "preview" ? "border-gray-200 py-2.5 hover:border-[#FDBA8C]" : "border-[#FDBA8C] bg-[#FFF8F2] py-6 hover:bg-[#FFF3EA]"}`}
                        >
                            {stage === "parsing"
                                ? <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#F97316]" />
                                : <FileSpreadsheet className="h-5 w-5 shrink-0 text-[#F97316]" />}
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-xs font-semibold text-gray-800">
                                    {stage === "parsing" ? `Reading ${fileName}…` : fileName || "Choose the course-structure Excel (.xlsx)"}
                                </span>
                                <span className="block text-[11px] text-gray-500">
                                    {stage === "preview" ? "Click to choose a different file" : "One sheet per module: Module | Topic | Learning Level | I Do | We Do | You Do"}
                                </span>
                            </span>
                        </button>
                    )}

                    {parseError && (
                        <div className="flex gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>{parseError}</span>
                        </div>
                    )}

                    {stage === "preview" && parsed && (
                        <>
                            <div className="rounded-lg border border-gray-200 bg-gray-50/60 px-3 py-2 text-[11px] text-gray-600">
                                Hours go into this course&apos;s activity columns:
                                {" "}<b className="text-gray-800">I Do</b> → {activities.iDo ?? <i>none</i>},
                                {" "}<b className="text-gray-800">We Do</b> → {activities.weDo ?? <i>none</i>},
                                {" "}<b className="text-gray-800">You Do</b> → {activities.youDo ?? <i>none</i>}
                                {activities.assessment && <>, <b className="text-gray-800">Assessment</b> → {activities.assessment.activity}</>}.
                                {" "}No activity column is added or renamed.
                            </div>

                            <div className="space-y-2">
                                {modules.map((m, i) => {
                                    const already = isExisting(m)
                                    const h = topicHours(m)
                                    const headings = m.topics.filter((t) => t.heading).length
                                    return (
                                        <div key={`${m.sheet}-${i}`} className={`rounded-lg border px-3 py-2 ${already ? "border-gray-200 bg-gray-50 opacity-70" : selected[i] ? "border-[#FFD9BC] bg-white" : "border-gray-200 bg-white"}`}>
                                            <label className="flex cursor-pointer items-start gap-2">
                                                <input
                                                    type="checkbox"
                                                    className="mt-0.5 h-3.5 w-3.5 accent-[#F97316]"
                                                    checked={!already && !!selected[i]}
                                                    disabled={already}
                                                    onChange={(e) => setSelected((s) => s.map((v, k) => (k === i ? e.target.checked : v)))}
                                                />
                                                <span className="min-w-0 flex-1">
                                                    <span className="flex flex-wrap items-baseline gap-x-2">
                                                        <span className="text-xs font-semibold text-gray-800">{m.title}</span>
                                                        <span className="text-[11px] text-gray-500">
                                                            {m.topics.length} topic{m.topics.length === 1 ? "" : "s"}
                                                            {headings > 0 && <> ({headings} heading{headings === 1 ? "" : "s"}{mode === "module-submodule-topic" ? " → sub modules" : ""})</>}
                                                        </span>
                                                    </span>
                                                    <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-gray-600">
                                                        <span>I Do <b>{fmt(h.iDo)}</b></span>
                                                        <span>We Do <b>{fmt(h.weDo)}</b></span>
                                                        <span>You Do <b>{fmt(h.youDo)}</b></span>
                                                        {h.assessment > 0 && <span>Assessment <b>{fmt(h.assessment)}</b></span>}
                                                        {m.totalsMatch === true && <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3 w-3" />matches Total Hours</span>}
                                                        {m.totalsMatch === false && <span className="inline-flex items-center gap-1 text-amber-700"><AlertTriangle className="h-3 w-3" />differs from the sheet&apos;s Total Hours</span>}
                                                    </span>
                                                    {already && <span className="mt-0.5 block text-[11px] font-medium text-gray-500">Already in {phaseLabel}; skipped. Delete it first to upload it again.</span>}
                                                    {m.titleFromSheet && <span className="mt-0.5 block text-[11px] text-amber-700">No module name in the sheet; the sheet name is used.</span>}
                                                    {hasHours(m.moduleRowHours) && (
                                                        <span className="mt-0.5 block text-[11px] text-amber-700">
                                                            Hours on the module&apos;s own row (no topic) are not imported: {fmt(m.moduleRowHours.iDo + m.moduleRowHours.weDo + m.moduleRowHours.youDo + m.moduleRowHours.assessment)} h.
                                                        </span>
                                                    )}
                                                </span>
                                            </label>
                                            <details className="mt-1 pl-5">
                                                <summary className="cursor-pointer select-none text-[11px] text-[#C2540F]">Show topics</summary>
                                                <div className="mt-1 overflow-x-auto rounded-md border border-gray-200">
                                                    <table className="w-full text-[11px]">
                                                        <thead className="bg-[#FFF3EA] text-[#9A3F0A]">
                                                            <tr>
                                                                <th className="px-2 py-1 text-left font-semibold">Topic</th>
                                                                <th className="px-2 py-1 text-left font-semibold">Level</th>
                                                                <th className="px-2 py-1 text-right font-semibold">I Do</th>
                                                                <th className="px-2 py-1 text-right font-semibold">We Do</th>
                                                                <th className="px-2 py-1 text-right font-semibold">You Do</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {m.topics.map((t, k) => (
                                                                <tr key={k} className={`border-t border-gray-100 ${t.heading ? "bg-gray-50 font-semibold text-gray-700" : "text-gray-700"}`}>
                                                                    <td className="px-2 py-0.5">{t.title}</td>
                                                                    <td className="px-2 py-0.5">{t.level || (t.levelRaw ? <span className="text-amber-700">{t.levelRaw}?</span> : "")}</td>
                                                                    <td className="px-2 py-0.5 text-right">{t.hours.iDo ? fmt(t.hours.iDo) : ""}</td>
                                                                    <td className="px-2 py-0.5 text-right">{t.hours.weDo ? fmt(t.hours.weDo) : ""}</td>
                                                                    <td className="px-2 py-0.5 text-right">{t.hours.youDo ? fmt(t.hours.youDo) : ""}</td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </details>
                                        </div>
                                    )
                                })}
                            </div>

                            {parsed.skippedSheets.length > 0 && (
                                <p className="text-[11px] text-gray-500">Not a module sheet, skipped: {parsed.skippedSheets.join(", ")}.</p>
                            )}
                            {missing.length > 0 && (
                                <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                    <span>Not imported: {missing.join("; ")}.</span>
                                </div>
                            )}
                            <div className="rounded-lg border border-[#FFD9BC] bg-[#FFF8F2] px-3 py-2 text-[11px] leading-relaxed text-[#9A3F0A]">
                                {chosen.length ? (
                                    <>
                                        Adds <b>{chosen.length}</b> module{chosen.length === 1 ? "" : "s"} and <b>{totals.topics}</b> topics to <b>{phaseLabel}</b>
                                        {" "}(I Do <b>{fmt(totals.h.iDo)}</b> · We Do <b>{fmt(totals.h.weDo)}</b> · You Do <b>{fmt(totals.h.youDo)}</b> h)
                                        {existingModuleTitles.length > 0 ? `, after the ${existingModuleTitles.length} module${existingModuleTitles.length === 1 ? "" : "s"} already there` : ""}.
                                        {" "}Nothing already in the course is changed or removed.
                                    </>
                                ) : (
                                    <>Nothing selected to import.</>
                                )}
                            </div>
                        </>
                    )}

                    {stage === "importing" && (
                        <div className="space-y-2 py-4">
                            <div className="flex items-center gap-2 text-xs font-semibold text-gray-800">
                                <Loader2 className="h-4 w-4 animate-spin text-[#F97316]" />
                                Building {phaseLabel}… {progress.total ? `${progress.done} / ${progress.total}` : ""}
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                                <div className="h-full rounded-full bg-gradient-to-r from-[#FB8C3C] to-[#F0701F] transition-all" style={{ width: `${pct}%` }} />
                            </div>
                            <p className="truncate text-[11px] text-gray-500">{progress.label}</p>
                            <p className="text-[11px] text-gray-500">Keep this window open until it finishes.</p>
                        </div>
                    )}

                    {stage === "done" && result && (
                        <div className="space-y-2 py-2">
                            <div className={`flex gap-2 rounded-lg border px-3 py-2 text-xs ${result.error ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
                                {result.error ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
                                <span>
                                    {result.error ? "Stopped part-way. " : "Done. "}
                                    Created <b>{result.modules}</b> module{result.modules === 1 ? "" : "s"}
                                    {result.subModules > 0 && <>, <b>{result.subModules}</b> sub modules</>}
                                    {" "}and <b>{result.topics}</b> topics in {phaseLabel}; hours on <b>{result.hourRows}</b> rows, levels on <b>{result.levelRows}</b>.
                                </span>
                            </div>
                            {result.error && <p className="text-[11px] text-red-700">Error: {result.error}</p>}
                        </div>
                    )}
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-gray-200 bg-gray-50 px-4 py-3">
                    {stage === "done" ? (
                        <button
                            type="button"
                            onClick={onClose}
                            className="h-8 rounded-md bg-gradient-to-r from-[#FB8C3C] to-[#F0701F] px-4 text-xs font-semibold text-white shadow-sm hover:from-[#F0701F] hover:to-[#C2540F]"
                        >
                            Done
                        </button>
                    ) : (
                        <>
                            <button data-modal-dismiss type="button" onClick={close} disabled={busy} className="h-8 rounded-md border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50">Cancel</button>
                            <button
                                type="button"
                                onClick={runImport}
                                disabled={stage !== "preview" || !chosen.length || !mode}
                                className="h-8 rounded-md bg-gradient-to-r from-[#FB8C3C] to-[#F0701F] px-4 text-xs font-semibold text-white shadow-sm hover:from-[#F0701F] hover:to-[#C2540F] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {stage === "importing" ? "Importing…" : `Import into ${phase || "course"}`}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}
