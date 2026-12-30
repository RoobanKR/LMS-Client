"use client"

// What Course Structure shows of the session hours: the rows and the button in
// the Summary card, and the way back from a topic's Edit beside the phase.

import React from "react"
import { ArrowLeft, CalendarClock, Pencil } from "lucide-react"
import { TableCell, TableRow } from "@/components/ui/table"
import { DAYS_PER_WEEK, commonSetting, daysOf, formatDays, formatHours, mostHours, paceOfDay, settingFor, type OverallPace } from "./sessionAllocation"
import type { SessionAllocationState } from "./useSessionAllocation"

const outlineButton = "inline-flex h-8 items-center gap-1.5 rounded-md border border-[#F0701F] bg-white px-3 text-xs font-semibold text-[#C2540F] transition-colors hover:bg-[#FFF3EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 disabled:cursor-not-allowed disabled:opacity-50"

/** Beside the phase while a topic is being edited: back, with whatever was typed still there. */
export function BackToSessionHours({ allocation }: { allocation?: SessionAllocationState }) {
    if (!allocation?.paused || allocation.status !== "ready") return null
    return (
        <>
            {allocation.paused.unsaved && <span className="text-xs text-[#9A4310]">Session hours not saved yet</span>}
            <button type="button" onClick={() => allocation.setOpen(true)} className={outlineButton}>
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to session hours
            </button>
        </>
    )
}

/** At the foot of the Summary card. */
export function SessionAllocationButton({ allocation, onOpen }: { allocation: SessionAllocationState; onOpen: () => void }) {
    const { status, saved, modules, retry } = allocation

    if (status === "loading") return <span className="h-8 w-44 animate-pulse rounded-md bg-slate-100" aria-hidden />

    if (status === "error") {
        // Not the Allocate button: saving from an empty form would replace
        // whatever is stored for this phase.
        return (
            <span className="inline-flex items-center gap-2 text-xs text-slate-600">
                Session hours did not load.
                <button type="button" onClick={retry} className="font-semibold text-[#C2540F] underline underline-offset-2">Try again</button>
            </span>
        )
    }

    const empty = modules.length === 0
    return (
        <>
            {!saved && <span className="mr-auto text-xs text-slate-600">{empty ? "Add modules and topics first." : "Different hours for some topics?"}</span>}
            <button type="button" onClick={onOpen} disabled={empty} className={outlineButton}>
                {saved ? <Pencil className="h-3.5 w-3.5" /> : <CalendarClock className="h-3.5 w-3.5" />}
                {saved ? "Edit allocation" : "Allocate session hours"}
            </button>
        </>
    )
}

const cell = "border text-gray-800"
const field = "h-8 rounded-md border border-slate-300 bg-white text-xs text-gray-800 outline-none focus-visible:border-[#F97316] focus-visible:ring-2 focus-visible:ring-[#F97316]/15"

/**
 * Under Total Hours in the Summary card: the hours of one day or one week, and
 * how many days the whole course takes at that. Needs nothing saved.
 */
export function OverallDaysRow({ allocation, totalHours }: { allocation: SessionAllocationState; totalHours: number }) {
    const { overall, setOverall } = allocation
    const perDay = paceOfDay(overall)
    const wrong = overall.hours.trim() !== "" && perDay === null
    return (
        <TableRow className="bg-[#FFF8F3] hover:bg-[#FFF8F3]">
            <TableCell className={`${cell} font-semibold`}>Teaching Days</TableCell>
            <TableCell className={cell}>
                <div className="flex flex-wrap items-center gap-1.5">
                    {/* The browser's own list: Esc in it does not close the card with it. */}
                    <select
                        value={overall.per}
                        onChange={(e) => setOverall({ ...overall, per: e.target.value as OverallPace["per"] })}
                        aria-label="Hours per day or per week"
                        className={`${field} cursor-pointer pl-2 pr-1`}
                    >
                        <option value="day">Per day</option>
                        <option value="week">Per week</option>
                    </select>
                    <input
                        type="text"
                        inputMode="decimal"
                        value={overall.hours}
                        onChange={(e) => setOverall({ ...overall, hours: e.target.value })}
                        placeholder="Hours"
                        aria-label={`Hours per ${overall.per}`}
                        aria-invalid={wrong}
                        className={`${field} w-16 px-2.5 placeholder:text-slate-500 aria-invalid:border-red-500`}
                    />
                    <span className="text-xs text-gray-600">h</span>
                </div>
            </TableCell>
            <TableCell className={cell} aria-live="polite">
                {wrong ? <span className="text-xs text-red-700">{`More than 0, at most ${mostHours(overall.per)} h`}</span>
                    : perDay === null ? <span className="text-xs text-gray-600">Enter the hours</span>
                    : totalHours <= 0 ? <span className="text-xs text-gray-600">No course hours yet</span>
                    : (
                        <>
                            <span className="font-semibold text-[#C2540F]">{formatDays(daysOf(totalHours, perDay))}</span>
                            {overall.per === "week" && <span className="block text-xs text-gray-600">{`${formatHours(perDay)} per day, ${DAYS_PER_WEEK} days a week`}</span>}
                        </>
                    )}
            </TableCell>
        </TableRow>
    )
}

/** Below it, once an allocation is saved: the days with each topic at its own hours. */
export function TopicWiseDaysRow({ allocation }: { allocation: SessionAllocationState }) {
    const { status, saved, settings, modules, summary } = allocation
    if (status !== "ready" || !saved) return null
    const { usual, custom } = commonSetting(modules.flatMap((m) => m.rows).filter((row) => settingFor(settings, row)), settings)
    return (
        <TableRow className="bg-gray-100 hover:bg-gray-100">
            <TableCell className={`${cell} font-semibold`}>By topic allocation</TableCell>
            <TableCell className={`${cell} text-xs`}>
                {usual && `${formatHours(usual)} per day · ${formatHours(usual * DAYS_PER_WEEK)} per week`}
                {custom > 0 && <span className="block text-gray-600">{`${custom} custom topic${custom === 1 ? "" : "s"}`}</span>}
            </TableCell>
            <TableCell className={`${cell} font-semibold`}>
                {summary.hours > 0 ? formatDays(summary.total) : "Awaiting hours"}
                {summary.unset.hours > 0 && <span className="block text-xs font-normal text-gray-600">{`${formatHours(summary.unset.hours)} not allocated`}</span>}
            </TableCell>
        </TableRow>
    )
}
