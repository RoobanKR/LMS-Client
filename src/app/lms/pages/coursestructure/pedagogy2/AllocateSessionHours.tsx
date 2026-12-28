"use client"

// Allocate session hours — the screen behind the button beside the phase
// dropdown. The course hours come from the structure and are read-only here;
// the user sets how long a session is and whether it runs on weekdays or
// weekends, for the ticked topics together or for one topic in its row.

import React, { useEffect, useMemo, useRef, useState } from "react"
import { ChevronRight, Loader2 } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
    DAY_TYPE_LABEL, MAX_SESSION_HOURS, commonSetting, dayNumber, describeDays, describeRowDays, formatDays, formatHours,
    parseSessionHours, settingFor, summarise,
    type AllocationModule, type AllocationRow, type DayType, type Days, type SessionSettings,
} from "./sessionAllocation"

/** What is in a row's two fields right now; `hours` is the text as typed. */
type Draft = { hours: string; dayType: DayType }

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`
const CARD = "rounded-xl border border-[#F0EFEE] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
const FIELD = "h-8 rounded-control border border-hairline-strong bg-white px-2.5 text-xs text-[#111827] outline-none transition-colors placeholder:text-slate-400 hover:border-line-hover focus-visible:border-[#F97316] focus-visible:ring-2 focus-visible:ring-[#F97316]/15 aria-invalid:border-red-500"
/** Tabbing to a field never leaves it under the bar pinned to the bottom. */
const CLEAR_OF_BAR = "scroll-mb-48"
const PRIMARY = "inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-gradient-to-r from-[#FB8C3C] to-[#F0701F] px-4 text-xs font-semibold text-white shadow-sm transition-colors hover:from-[#F0701F] hover:to-[#C2540F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 disabled:cursor-not-allowed disabled:opacity-50"
const SECONDARY = "inline-flex h-9 items-center justify-center rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 disabled:opacity-50"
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

function DayTypeField({ value, onChange, label }: { value: DayType; onChange: (dayType: DayType) => void; label: string }) {
    return (
        <Select value={value} onValueChange={(v) => onChange(v as DayType)}>
            <SelectTrigger aria-label={label} className={`h-8 w-28 bg-white text-xs ${CLEAR_OF_BAR}`}><SelectValue /></SelectTrigger>
            <SelectContent>
                <SelectItem value="weekday">{DAY_TYPE_LABEL.weekday}</SelectItem>
                <SelectItem value="weekend">{DAY_TYPE_LABEL.weekend}</SelectItem>
            </SelectContent>
        </Select>
    )
}

/** The big number: "109½", or "110 + 3 h" when the hours do not fill a session. */
const totalText = (days: Days) => {
    const none = !days.full && !days.half
    if (days.restHours) return none ? formatHours(days.restHours) : `${dayNumber(days)} + ${formatHours(days.restHours)}`
    return dayNumber(days)
}

export default function AllocateSessionHours({ courseName, phase, modules, initial, embedded, saving, onSave, onClose }: {
    courseName: string
    phase: string
    modules: AllocationModule[]
    /** What is saved for this phase; {} the first time. */
    initial: SessionSettings
    embedded: boolean
    saving: boolean
    onSave: (settings: SessionSettings) => Promise<void>
    onClose: () => void
}) {
    const rows = useMemo(() => modules.flatMap((m) => m.rows), [modules])
    const topicCount = modules.reduce((sum, m) => sum + m.topicCount, 0)

    const [drafts, setDrafts] = useState<Record<string, Draft | undefined>>(() => {
        const start: Record<string, Draft> = {}
        for (const row of rows) {
            const setting = settingFor(initial, row)
            if (setting) start[row.key] = { hours: String(setting.hoursPerSession), dayType: setting.dayType }
        }
        return start
    })
    const [picked, setPicked] = useState<Set<string>>(() => new Set(rows.map((row) => row.key)))
    const [openModules, setOpenModules] = useState<Set<string>>(() => new Set(modules.length === 1 ? [modules[0].id] : []))
    const [bulk, setBulk] = useState<Draft>(() => {
        const usual = commonSetting(rows, initial).setting
        return { hours: String(usual?.hoursPerSession ?? 4), dayType: usual?.dayType ?? "weekday" }
    })
    const [applied, setApplied] = useState("")
    const [error, setError] = useState("")
    const [leaving, setLeaving] = useState(false)

    const { settings, invalid } = useMemo(() => {
        const next: SessionSettings = {}
        let wrong = 0
        for (const row of rows) {
            const draft = drafts[row.key]
            if (!draft?.hours.trim()) continue
            const hoursPerSession = parseSessionHours(draft.hours)
            if (hoursPerSession === null) wrong += 1
            else next[row.key] = { hoursPerSession, dayType: draft.dayType }
        }
        return { settings: next, invalid: wrong }
    }, [drafts, rows])
    const summary = useMemo(() => summarise(rows, settings), [rows, settings])

    const changed = rows.some((row) => {
        const before = settingFor(initial, row), draft = drafts[row.key]
        return before
            ? draft?.hours.trim() !== String(before.hoursPerSession) || draft?.dayType !== before.dayType
            : Boolean(draft?.hours.trim())
    })

    const editRow = (key: string, change: Partial<Draft>) => {
        setApplied("")
        setDrafts((prev) => ({ ...prev, [key]: { ...(prev[key] ?? { hours: "", dayType: "weekday" }), ...change } }))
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

    const bulkHours = parseSessionHours(bulk.hours)
    const applyBulk = () => {
        if (bulkHours === null || !picked.size) return
        const usual = commonSetting(rows, settings).setting
        const replaced = usual ? rows.filter((row) => {
            const s = settings[row.key]
            return picked.has(row.key) && s && (s.hoursPerSession !== usual.hoursPerSession || s.dayType !== usual.dayType)
        }).length : 0
        setDrafts((prev) => {
            const next = { ...prev }
            for (const key of picked) next[key] = { hours: String(bulkHours), dayType: bulk.dayType }
            return next
        })
        setApplied(`${formatHours(bulkHours)}, ${DAY_TYPE_LABEL[bulk.dayType]} applied to ${plural(picked.size, "topic")}${replaced ? `, including ${plural(replaced, "custom topic")}` : ""}`)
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
    const leave = () => (changed ? setLeaving(true) : close())

    // Why Save is off, in the user's words; "" when it is on.
    const blocked = invalid > 0
        ? `Hours per session must be more than 0 and at most ${MAX_SESSION_HOURS}`
        : summary.unset.rows > 0
            ? Object.keys(settings).length ? `${plural(summary.unset.rows, "topic")} (${formatHours(summary.unset.hours)}) still without session hours` : "Apply the session hours to see the teaching days"
            : Object.keys(settings).length ? "" : "Apply the session hours to see the teaching days"
    const halfDays = [...new Set(summary.groups.filter((g) => g.days.half).map((g) => `${DAY_TYPE_LABEL[g.dayType]} half day = ${plural(g.halfHours, "hour")}`))]

    const pickedAll = tickOf(rows.map((row) => row.key))

    const topicRow = (row: AllocationRow, moduleSetting: ReturnType<typeof commonSetting>["setting"]) => {
        const setting = settings[row.key]
        const draft = drafts[row.key]
        const custom = setting && moduleSetting && (setting.hoursPerSession !== moduleSetting.hoursPerSession || setting.dayType !== moduleSetting.dayType)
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
                <td className="px-3 py-2 text-slate-600">{formatHours(row.hours)}</td>
                <td className="px-3 py-2"><HoursField value={draft?.hours ?? ""} onChange={(hours) => editRow(row.key, { hours })} label={`Hours per session for ${row.name}`} /></td>
                <td className="px-3 py-2"><DayTypeField value={draft?.dayType ?? "weekday"} onChange={(dayType) => editRow(row.key, { dayType })} label={`Session type for ${row.name}`} /></td>
                <td className="px-3 py-2 text-[#111827]">
                    {row.hours <= 0 ? <span className="text-slate-500">{row.countedIn.length ? "Counted above" : "Awaiting hours"}</span>
                        : setting ? describeRowDays(row.hours, setting)
                            : <span className="text-slate-400">Not set</span>}
                </td>
            </tr>
        )
    }

    return (
        <div ref={root} className={embedded ? "bg-gray-50 px-2 py-2" : "min-h-screen bg-gray-50 px-3 py-4 sm:px-6"}>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs">
                <button type="button" onClick={leave} className="text-[#0b5ed7] transition-colors hover:text-[#EA6A1F]">{courseName}</button>
                {phase && <><span className="text-slate-400">/</span><span className="font-semibold text-[#111827]">{phase}</span></>}
            </nav>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#111827]">Allocate session hours</h1>
            <p className="mt-1 text-[13px] text-slate-600">
                {plural(modules.length, "module")} · {plural(topicCount, "topic row")} · {plural(summary.hours, "course hour")}
            </p>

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
                    Hours per session
                    <HoursField value={bulk.hours} onChange={(hours) => setBulk((b) => ({ ...b, hours }))} label="Hours per session for the selected topics" />
                </span>
                <DayTypeField value={bulk.dayType} onChange={(dayType) => setBulk((b) => ({ ...b, dayType }))} label="Session type for the selected topics" />
                <button type="submit" disabled={bulkHours === null || !picked.size} className={PRIMARY}>Apply to selected</button>
                <span role="status" className="text-xs font-medium text-[#15803D]">{applied}</span>
            </form>

            <div className={`mt-3 overflow-x-auto ${CARD}`}>
                <table className="w-full min-w-[960px] table-fixed text-left text-[13px]">
                    <colgroup>
                        <col /><col className="w-24" /><col className="w-36" /><col className="w-40" /><col className="w-36" /><col className="w-72" />
                    </colgroup>
                    <thead>
                        <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] align-top text-xs font-semibold text-slate-700">
                            <th scope="col" className="py-2.5 pl-4 pr-3">Module</th>
                            <th scope="col" className="px-3 py-2.5">Topic rows</th>
                            <th scope="col" className="px-3 py-2.5">Course hours<span className="block text-[11px] font-normal text-slate-500">From the structure</span></th>
                            <th scope="col" className="px-3 py-2.5 text-[#C2540F]">Hours per session<span className="block text-[11px] font-normal text-slate-500">You set this</span></th>
                            <th scope="col" className="px-3 py-2.5 text-[#C2540F]">Session type<span className="block text-[11px] font-normal text-slate-500">You set this</span></th>
                            <th scope="col" className="px-3 py-2.5">Teaching days<span className="block text-[11px] font-normal text-slate-500">Calculated</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        {modules.map((module) => {
                            const isOpen = openModules.has(module.id)
                            const keys = module.rows.map((row) => row.key)
                            const { setting, custom } = commonSetting(module.rows, settings)
                            const { groups, unset } = summarise(module.rows, settings)
                            const sameType = new Set(groups.map((g) => g.dayType)).size === 1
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
                                            {setting ? formatHours(setting.hoursPerSession) : <span className="text-slate-400">Not set</span>}
                                            {custom > 0 && <span className="mt-1 block"><span className={PILL}>{plural(custom, "custom topic")}</span></span>}
                                        </td>
                                        <td className="px-3 py-3 text-[#111827]">{setting ? DAY_TYPE_LABEL[setting.dayType] : ""}</td>
                                        <td className="px-3 py-3 font-medium text-[#111827]">
                                            {module.hours <= 0
                                                ? <span className="inline-flex items-center rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-medium text-slate-600">Awaiting hours</span>
                                                : groups.length === 1 && !unset.rows
                                                    ? describeDays(groups[0])
                                                    : groups.map((g) => (
                                                        <span key={`${g.dayType}${g.hoursPerSession}`} className="block">
                                                            <span className="font-normal text-slate-500">{sameType ? `${formatHours(g.hoursPerSession)} sessions` : DAY_TYPE_LABEL[g.dayType]}: </span>{describeDays(g)}
                                                        </span>
                                                    ))}
                                            {module.hours > 0 && unset.rows > 0 && <span className="block font-normal text-slate-400">{groups.length ? `${formatHours(unset.hours)} not set` : "Not set"}</span>}
                                        </td>
                                    </tr>
                                    {isOpen && module.rows.map((row) => topicRow(row, setting))}
                                </React.Fragment>
                            )
                        })}
                    </tbody>
                </table>
            </div>
            <p className="mt-2 px-1 text-xs text-slate-500">
                Topics with the same session hours and session type share their sessions, so the total is worked out from their combined hours.
            </p>

            {/* Always in view: the answer, and Save */}
            <div className={`sticky bottom-0 z-10 mt-3 p-3 ${CARD} shadow-[0_-4px_16px_rgba(16,24,40,0.06)]`}>
                <div aria-live="polite" className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-lg bg-[#F0FDF4] px-4 py-3 text-[13px] text-[#14532D]">
                    <span className="flex items-baseline gap-3 font-semibold">Total teaching days <span className="text-2xl font-bold tabular-nums">{totalText(summary.total)}</span></span>
                    <span><span className="font-semibold">Weekdays:</span> {formatDays(summary.weekday.days)} · {formatHours(summary.weekday.hours)}</span>
                    <span><span className="font-semibold">Weekends:</span> {formatDays(summary.weekend.days)} · {formatHours(summary.weekend.hours)}</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
                    <span className="mr-auto min-w-0 px-1 text-xs text-slate-600">
                        {error ? <span role="alert" className="font-medium text-red-600">{error}</span> : blocked || halfDays.join(" · ")}
                    </span>
                    {leaving ? (
                        <>
                            <span className="text-xs font-medium text-[#111827]">Leave without saving your changes?</span>
                            <button type="button" onClick={() => setLeaving(false)} className={SECONDARY}>Keep editing</button>
                            <button type="button" onClick={close} className={SECONDARY}>Leave</button>
                        </>
                    ) : (
                        <>
                            <button type="button" onClick={leave} disabled={saving} className={SECONDARY}>Cancel</button>
                            <button type="button" onClick={save} disabled={Boolean(blocked) || saving} className={PRIMARY}>
                                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                {saving ? "Saving…" : "Save allocation"}
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}
