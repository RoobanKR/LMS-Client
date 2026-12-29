"use client"

// Allocate session hours — the screen behind the button beside the phase
// dropdown. The course hours come from the structure; a topic's Edit goes there
// to change them. The user sets the hours per day, for the ticked topics together
// or for one topic in its row.

import React, { useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, ChevronRight, Loader2, Pencil } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
    MAX_SESSION_HOURS, commonSetting, daysOf, formatDays, formatHours, parseSessionHours, settingFor, summarise,
    type AllocationModule, type AllocationRow, type SessionSettings,
} from "./sessionAllocation"
import type { PausedAllocation } from "./useSessionAllocation"

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`
const CARD = "rounded-xl border border-[#F0EFEE] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
const FIELD = "h-8 rounded-control border border-hairline-strong bg-white px-2.5 text-xs text-[#111827] outline-none transition-colors placeholder:text-slate-400 hover:border-line-hover focus-visible:border-[#F97316] focus-visible:ring-2 focus-visible:ring-[#F97316]/15 aria-invalid:border-red-500"
/** Tabbing to a field never leaves it under the bar pinned to the bottom. */
const CLEAR_OF_BAR = "scroll-mb-48"
const PRIMARY = "inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-gradient-to-r from-[#FB8C3C] to-[#F0701F] px-4 text-xs font-semibold text-white shadow-sm transition-colors hover:from-[#F0701F] hover:to-[#C2540F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 disabled:cursor-not-allowed disabled:opacity-50"
const SECONDARY = "inline-flex h-9 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 disabled:opacity-50"
const DANGER = "inline-flex h-9 items-center justify-center rounded-md bg-red-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/40"
const LINK = "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold text-[#C2540F] transition-colors hover:bg-[#FFE4D0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 disabled:opacity-50"
const PILL = "inline-flex items-center rounded-full bg-[#FFF3EA] px-2 py-0.5 text-[11px] font-medium text-[#C2540F]"

function TickBox({ checked, onChange, label }: { checked: boolean | "some"; onChange: () => void; label: string }) {
    const ref = useRef<HTMLInputElement>(null)
    useEffect(() => { if (ref.current) ref.current.indeterminate = checked === "some" }, [checked])
    return <input ref={ref} type="checkbox" checked={checked === true} onChange={onChange} aria-label={label} className={`size-4 shrink-0 cursor-pointer accent-[#EA6A1F] ${CLEAR_OF_BAR}`} />
}

function HoursField({ value, onChange, label }: { value: string; onChange: (text: string) => void; label: string }) {
    return (
        <span className="inline-flex items-center gap-1.5">
            <input
                type="text"
                inputMode="decimal"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder="Hours"
                aria-label={label}
                aria-invalid={value.trim() !== "" && parseSessionHours(value) === null}
                className={`${FIELD} ${CLEAR_OF_BAR} w-16`}
            />
            <span className="text-xs text-slate-500">h</span>
        </span>
    )
}

export default function AllocateSessionHours({ courseName, phase, modules, initial, resume, embedded, saving, onSave, onEditTopic, onClose }: {
    courseName: string
    phase: string
    modules: AllocationModule[]
    /** What is saved for this phase; {} the first time. */
    initial: SessionSettings
    /** Back from editing a topic in Course Structure: the screen as it was left. */
    resume?: PausedAllocation
    embedded: boolean
    saving: boolean
    onSave: (settings: SessionSettings) => Promise<void>
    onEditTopic: (paused: PausedAllocation) => void
    onClose: () => void
}) {
    const rows = useMemo(() => modules.flatMap((m) => m.rows), [modules])
    const topicCount = modules.reduce((sum, m) => sum + m.topicCount, 0)

    /** Each row's hours per day, as typed. */
    const [drafts, setDrafts] = useState<Record<string, string | undefined>>(() => {
        const start: Record<string, string> = {}
        for (const row of rows) {
            // A topic split into sub topics meanwhile passes on what was typed for it.
            const typed = [row.key, ...row.parentKeys].map((key) => resume?.drafts[key]).find((text) => text !== undefined)
            start[row.key] = typed ?? String(settingFor(initial, row) ?? "")
        }
        return start
    })
    const [picked, setPicked] = useState<Set<string>>(() => new Set(rows.map((row) => row.key).filter((key) => !resume?.unticked.includes(key))))
    const [openModules, setOpenModules] = useState<Set<string>>(() => new Set(resume?.openModules ?? (modules.length === 1 ? [modules[0].id] : [])))
    const [bulk, setBulk] = useState(() => resume?.bulk ?? String(commonSetting(rows, initial).usual ?? 4))
    const [applied, setApplied] = useState("")
    const [error, setError] = useState("")
    const [leaving, setLeaving] = useState(false)

    const { settings, invalid } = useMemo(() => {
        const next: SessionSettings = {}
        let wrong = 0
        for (const row of rows) {
            const typed = drafts[row.key]
            if (!typed?.trim()) continue
            const perDay = parseSessionHours(typed)
            if (perDay === null) wrong += 1
            else next[row.key] = perDay
        }
        return { settings: next, invalid: wrong }
    }, [drafts, rows])
    const summary = useMemo(() => summarise(rows, settings), [rows, settings])

    const changed = rows.some((row) => (drafts[row.key]?.trim() ?? "") !== String(settingFor(initial, row) ?? ""))

    const editRow = (key: string, text: string) => {
        setApplied("")
        setDrafts((prev) => ({ ...prev, [key]: text }))
    }
    const toggle = (keys: string[]) => {
        setApplied("")
        setPicked((prev) => {
            const next = new Set(prev)
            const allOn = keys.every((key) => next.has(key))
            for (const key of keys) if (allOn) next.delete(key); else next.add(key)
            return next
        })
    }
    const tickOf = (keys: string[]): boolean | "some" => {
        const on = keys.filter((key) => picked.has(key)).length
        return on === 0 ? false : on === keys.length ? true : "some"
    }

    const bulkHours = parseSessionHours(bulk)
    const applyBulk = () => {
        if (bulkHours === null || !picked.size) return
        const { usual } = commonSetting(rows, settings)
        const replaced = usual ? rows.filter((row) => picked.has(row.key) && settings[row.key] && settings[row.key] !== usual).length : 0
        setDrafts((prev) => {
            const next = { ...prev }
            for (const key of picked) next[key] = String(bulkHours)
            return next
        })
        setApplied(`${formatHours(bulkHours)} applied to ${plural(picked.size, "topic")}${replaced ? `, including ${plural(replaced, "custom topic")}` : ""}`)
    }

    // Back to the top of the page, where the result is, before it is swapped in.
    const root = useRef<HTMLDivElement>(null)
    const close = () => {
        root.current?.scrollIntoView({ block: "start" })
        onClose()
    }
    const save = async () => {
        setError("")
        try {
            await onSave(settings)
            close()
        } catch (e: any) {
            setError(e?.response?.data?.message || "Not saved. Check your connection and try again.")
        }
    }
    // Straight to the topic in Course Structure; nothing typed here is lost.
    const editTopic = (row: AllocationRow) => {
        root.current?.scrollIntoView({ block: "start" })
        onEditTopic({
            rowId: row.rowId, rowKey: row.key, drafts, bulk, unsaved: changed,
            unticked: rows.map((r) => r.key).filter((key) => !picked.has(key)),
            openModules: [...openModules],
        })
    }
    // ... and back at that topic afterwards.
    useEffect(() => {
        const button = resume && root.current?.querySelector<HTMLElement>(`[data-edit="${resume.rowKey}"]`)
        button?.focus({ preventScroll: true })
        button?.scrollIntoView({ block: "center" })
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
    }, [])
    // Back, the course name and Cancel: straight back to the phase, or the question first.
    const leave = () => (changed ? setLeaving(true) : close())

    // Why Save is off, in the user's words; "" when it is on.
    const blocked = invalid > 0
        ? `Hours per day must be more than 0 and at most ${MAX_SESSION_HOURS}`
        : summary.unset.rows > 0
            ? Object.keys(settings).length ? `${plural(summary.unset.rows, "topic")} (${formatHours(summary.unset.hours)}) still without hours per day` : "Apply the hours per day to see the teaching days"
            : Object.keys(settings).length ? "" : "Apply the hours per day to see the teaching days"

    const pickedAll = tickOf(rows.map((row) => row.key))

    const topicRow = (row: AllocationRow, usual?: number) => {
        const perDay = settings[row.key]
        const custom = Boolean(perDay && usual && perDay !== usual)
        return (
            <tr key={row.key} className={`border-b border-[#F3F4F6] ${custom ? "bg-[#FFF3EA]" : "bg-[#FFFBF7]"}`}>
                <td className="py-2 pl-10 pr-3">
                    <label className="flex cursor-pointer items-start gap-2.5">
                        <span className="pt-0.5"><TickBox checked={picked.has(row.key)} onChange={() => toggle([row.key])} label={`Select ${row.name}`} /></span>
                        <span className="min-w-0">
                            <span className="text-[13px] text-[#111827]">{row.name}</span>
                            {custom && <span className="ml-2 inline-flex items-center rounded-full border border-[#FFD9BC] bg-white px-2 text-[11px] font-medium text-[#C2540F]">Custom</span>}
                            {row.context && <span className="block text-[11px] text-slate-500">{row.context}</span>}
                            {row.merged.others > 0 && <span className="block text-[11px] text-slate-500">Includes {formatHours(row.merged.hours)} merged with {plural(row.merged.others, "more topic")}</span>}
                            {row.countedIn.length > 0 && <span className="block text-[11px] text-slate-500">Merged hours are counted in “{row.countedIn.join("”, “")}”</span>}
                        </span>
                    </label>
                </td>
                <td />
                <td className="px-3 py-2 text-slate-600">
                    <span className="flex items-center gap-1">
                        <span className="min-w-12">{formatHours(row.hours)}</span>
                        <button
                            type="button"
                            data-edit={row.key}
                            onClick={() => editTopic(row)}
                            disabled={saving}
                            title="Edit this topic in Course Structure"
                            aria-label={`Edit ${row.name} in Course Structure`}
                            className={`${LINK} ${CLEAR_OF_BAR}`}
                        >
                            <Pencil className="h-3 w-3" aria-hidden />
                            Edit
                        </button>
                    </span>
                </td>
                <td className="px-3 py-2"><HoursField value={drafts[row.key] ?? ""} onChange={(text) => editRow(row.key, text)} label={`Hours per day for ${row.name}`} /></td>
                <td className="px-3 py-2 text-[#111827]">
                    {row.hours <= 0 ? <span className="text-slate-500">{row.countedIn.length ? "Counted above" : "Awaiting hours"}</span>
                        : perDay ? formatDays(daysOf(row.hours, perDay))
                            : <span className="text-slate-400">Not set</span>}
                </td>
            </tr>
        )
    }

    return (
        <div ref={root} className={embedded ? "bg-gray-50 px-2 py-2" : "min-h-screen bg-gray-50 px-3 py-4 sm:px-6"}>
            <header className="flex items-center gap-4">
                <button type="button" onClick={leave} disabled={saving} title="Back to Course Structure" className={`${SECONDARY} shrink-0 gap-1.5`}>
                    <ArrowLeft className="h-4 w-4" aria-hidden />
                    Back
                </button>
                <div className="min-w-0">
                    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs">
                        <button type="button" onClick={leave} className="text-[#0b5ed7] transition-colors hover:text-[#EA6A1F]">{courseName}</button>
                        {phase && <><span className="text-slate-400">/</span><span className="font-semibold text-[#111827]">{phase}</span></>}
                    </nav>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#111827]">Allocate session hours</h1>
                    <p className="mt-1 text-[13px] text-slate-600">
                        {plural(modules.length, "module")} · {plural(topicCount, "topic row")} · {plural(summary.hours, "course hour")}
                    </p>
                </div>
            </header>

            {/* One setting for everything that is ticked */}
            <form
                onSubmit={(e) => { e.preventDefault(); applyBulk() }}
                className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-[#FFD9BC] bg-[#FFF8F2] px-4 py-3"
            >
                <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-semibold text-[#111827]">
                    <TickBox checked={pickedAll} onChange={() => toggle(rows.map((row) => row.key))} label="Select all topics" />
                    {pickedAll === true ? "All topics selected" : picked.size ? `${picked.size} of ${rows.length} topics selected` : "No topics selected"}
                </label>
                <span className="flex items-center gap-2 text-xs text-slate-600">
                    Hours per day
                    <HoursField value={bulk} onChange={setBulk} label="Hours per day for the selected topics" />
                </span>
                <button type="submit" disabled={bulkHours === null || !picked.size} className={PRIMARY}>Apply to selected</button>
                <span role="status" className="text-xs font-medium text-[#15803D]">{applied}</span>
            </form>

            <div className={`mt-3 overflow-x-auto ${CARD}`}>
                <table className="w-full min-w-[840px] table-fixed text-left text-[13px]">
                    <colgroup>
                        <col /><col className="w-28" /><col className="w-40" /><col className="w-44" /><col className="w-48" />
                    </colgroup>
                    <thead>
                        <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] align-top text-xs font-semibold text-slate-700">
                            <th scope="col" className="py-2.5 pl-4 pr-3">Module</th>
                            <th scope="col" className="px-3 py-2.5">Topic rows</th>
                            <th scope="col" className="px-3 py-2.5">Course hours<span className="block text-[11px] font-normal text-slate-500">From the structure</span></th>
                            <th scope="col" className="px-3 py-2.5 text-[#C2540F]">Hours per day<span className="block text-[11px] font-normal text-slate-500">Session hours in a day</span></th>
                            <th scope="col" className="px-3 py-2.5">Teaching days<span className="block text-[11px] font-normal text-slate-500">Calculated</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        {modules.map((module) => {
                            const isOpen = openModules.has(module.id)
                            const keys = module.rows.map((row) => row.key)
                            const { usual, custom } = commonSetting(module.rows, settings)
                            const { total, unset } = summarise(module.rows, settings)
                            const anySet = unset.hours < module.hours
                            return (
                                <React.Fragment key={module.id}>
                                    <tr className="border-b border-[#F3F4F6] align-top">
                                        <td className="py-3 pl-4 pr-3">
                                            <span className="flex items-start gap-2.5">
                                                <span className="pt-0.5"><TickBox checked={tickOf(keys)} onChange={() => toggle(keys)} label={`Select every topic of ${module.name}`} /></span>
                                                <button
                                                    type="button"
                                                    aria-expanded={isOpen}
                                                    onClick={() => setOpenModules((prev) => { const next = new Set(prev); if (!next.delete(module.id)) next.add(module.id); return next })}
                                                    className="flex min-w-0 flex-1 cursor-pointer items-start gap-1.5 rounded text-left font-semibold text-[#111827] outline-none hover:text-[#C2540F] focus-visible:ring-2 focus-visible:ring-[#F97316]/40"
                                                >
                                                    <ChevronRight className={`mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-90" : ""}`} />
                                                    {module.name}
                                                </button>
                                            </span>
                                        </td>
                                        <td className="px-3 py-3 text-slate-600">{module.topicCount}</td>
                                        <td className="px-3 py-3 text-slate-600">{formatHours(module.hours)}</td>
                                        <td className="px-3 py-3 text-[#111827]">
                                            {usual ? formatHours(usual) : <span className="text-slate-400">Not set</span>}
                                            {custom > 0 && <span className="mt-1 block"><span className={PILL}>{plural(custom, "custom topic")}</span></span>}
                                        </td>
                                        <td className="px-3 py-3 font-medium text-[#111827]">
                                            {module.hours <= 0
                                                ? <span className="inline-flex items-center rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-medium text-slate-600">Awaiting hours</span>
                                                : anySet && formatDays(total)}
                                            {unset.hours > 0 && <span className="block font-normal text-slate-400">{anySet ? `${formatHours(unset.hours)} not set` : "Not set"}</span>}
                                        </td>
                                    </tr>
                                    {isOpen && module.rows.map((row) => topicRow(row, usual))}
                                </React.Fragment>
                            )
                        })}
                    </tbody>
                </table>
            </div>
            <p className="mt-2 px-1 text-xs text-slate-500">
                Topics with the same hours per day share their days, so the total is worked out from their combined hours.
            </p>

            {/* Always in view: the answer, and Save */}
            <div className={`sticky bottom-0 z-10 mt-3 p-3 ${CARD} shadow-[0_-4px_16px_rgba(16,24,40,0.06)]`}>
                <div aria-live="polite" className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-lg bg-[#F0FDF4] px-4 py-3 text-[13px] text-[#14532D]">
                    <span className="flex items-baseline gap-3 font-semibold">Total teaching days <span className="text-2xl font-bold tabular-nums">{formatDays(summary.total)}</span></span>
                    <span><span className="font-semibold">Course hours:</span> {formatHours(summary.hours)}</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                    <span className="mr-auto min-w-0 px-1 text-xs text-slate-600">
                        {error ? <span role="alert" className="font-medium text-red-600">{error}</span> : blocked}
                    </span>
                    <button type="button" onClick={leave} disabled={saving} className={SECONDARY}>Cancel</button>
                    <button type="button" onClick={save} disabled={Boolean(blocked) || saving} className={PRIMARY}>
                        {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {saving ? "Saving…" : "Save allocation"}
                    </button>
                </div>
            </div>

            {/* In the middle of the screen: Back is at the top, Cancel at the bottom */}
            <Dialog open={leaving} onOpenChange={setLeaving}>
                <DialogContent showCloseButton={false} className="sm:max-w-[420px]">
                    <DialogHeader>
                        <DialogTitle>Leave without saving?</DialogTitle>
                        <DialogDescription>Your changes to the session hours{phase ? ` of ${phase}` : ""} will be lost.</DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2">
                        <button type="button" onClick={() => setLeaving(false)} className={SECONDARY}>Keep editing</button>
                        <button type="button" onClick={close} className={DANGER}>Leave</button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
