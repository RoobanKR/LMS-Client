"use client"

// What Course Structure shows of the session hours: the rows and the button in
// the Summary card, and the way back from a topic's Edit beside the phase.

import React from "react"
import { ArrowLeft, CalendarClock, Pencil } from "lucide-react"
import { TableCell, TableRow } from "@/components/ui/table"
import { DAYS_PER_WEEK, commonSetting, formatDays, formatHours, settingFor } from "./sessionAllocation"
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
            {!saved && <span className="mr-auto text-xs text-slate-600">{empty ? "Add modules and topics first." : "Set the hours per day to see the teaching days."}</span>}
            <button type="button" onClick={onOpen} disabled={empty} className={outlineButton}>
                {saved ? <Pencil className="h-3.5 w-3.5" /> : <CalendarClock className="h-3.5 w-3.5" />}
                {saved ? "Edit allocation" : "Allocate session hours"}
            </button>
        </>
    )
}

function SummaryRow({ label, value, note }: { label: string; value: string; note?: string }) {
    return (
        <TableRow className="bg-gray-100 hover:bg-gray-100">
            <TableCell className="font-semibold border text-gray-800" colSpan={2}>{label}</TableCell>
            <TableCell className="font-semibold border text-gray-800">
                {value}
                {note && <span className="block text-xs font-normal text-gray-600">{note}</span>}
            </TableCell>
        </TableRow>
    )
}

/** Under Total Hours in the Summary card, once an allocation is saved. */
export function SessionAllocationRows({ allocation }: { allocation: SessionAllocationState }) {
    const { status, saved, settings, modules, summary } = allocation
    if (status !== "ready" || !saved) return null
    const { usual, custom } = commonSetting(modules.flatMap((m) => m.rows).filter((row) => settingFor(settings, row)), settings)
    return (
        <>
            {usual && (
                <>
                    <SummaryRow label="Hours per Day" value={formatHours(usual)} note={custom ? `${custom} custom topic${custom === 1 ? "" : "s"}` : undefined} />
                    <SummaryRow label="Hours per Week" value={formatHours(usual * DAYS_PER_WEEK)} />
                </>
            )}
            <SummaryRow
                label="Total Teaching Days"
                value={summary.hours > 0 ? formatDays(summary.total) : "Awaiting hours"}
                note={summary.unset.hours > 0 ? `${formatHours(summary.unset.hours)} not allocated` : undefined}
            />
        </>
    )
}
