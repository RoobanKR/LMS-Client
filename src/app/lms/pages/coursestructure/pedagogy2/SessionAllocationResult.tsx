"use client"

// What Course Structure shows of the session hours: the button beside the phase
// dropdown (or the saved teaching days), and the last row of View Summary.

import React from "react"
import { ArrowLeft, CalendarClock, Pencil } from "lucide-react"
import { TableCell, TableRow } from "@/components/ui/table"
import { formatDays, formatHours } from "./sessionAllocation"
import type { SessionAllocationState } from "./useSessionAllocation"

const outlineButton = "inline-flex h-8 items-center gap-1.5 rounded-md border border-[#F0701F] bg-white px-3 text-xs font-semibold text-[#C2540F] transition-colors hover:bg-[#FFF3EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 disabled:cursor-not-allowed disabled:opacity-50"

export function SessionAllocationControl({ allocation }: { allocation?: SessionAllocationState }) {
    if (!allocation) return null
    const { status, saved, summary, modules, setOpen, retry, paused } = allocation

    if (status === "loading") return <span className="h-8 w-44 animate-pulse rounded-md bg-slate-100" aria-hidden />

    if (status === "error") {
        // Not the Allocate button: saving from an empty screen would replace
        // whatever is stored for this phase.
        return (
            <span className="inline-flex items-center gap-2 text-xs text-slate-600">
                Session hours did not load.
                <button type="button" onClick={retry} className="font-semibold text-[#C2540F] underline underline-offset-2">Try again</button>
            </span>
        )
    }

    // Here to edit a topic: the way back, with whatever was typed still there.
    const back = paused && (
        <button type="button" onClick={() => setOpen(true)} className={outlineButton}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to session hours
        </button>
    )
    if (paused?.unsaved) return <><span className="text-xs text-[#9A4310]">Session hours not saved yet</span>{back}</>

    if (!saved) {
        if (back) return back
        const empty = modules.length === 0
        return (
            <button
                type="button"
                onClick={() => setOpen(true)}
                disabled={empty}
                title={empty ? "Add modules and topics first" : "Set the hours per day and see the teaching days"}
                className={outlineButton}
            >
                <CalendarClock className="h-3.5 w-3.5" />
                Allocate session hours
            </button>
        )
    }

    return (
        <>
            <span className="inline-flex h-8 items-center rounded-md bg-[#F0FDF4] px-3 text-xs font-semibold text-[#15803D]">
                {summary.hours > 0 ? formatDays(summary.total, "teaching day") : "Awaiting hours"}
            </span>
            {summary.unset.hours > 0 && (
                <span className="text-xs text-[#9A4310]" title="Topics added or given hours after the last save">
                    {formatHours(summary.unset.hours)} not allocated
                </span>
            )}
            {back || (
                <button type="button" onClick={() => setOpen(true)} className={outlineButton}>
                    <Pencil className="h-3.5 w-3.5" />
                    Edit allocation
                </button>
            )}
        </>
    )
}

/** Under Total Hours in View Summary's table, once an allocation is saved. */
export function SessionAllocationSummary({ allocation }: { allocation?: SessionAllocationState }) {
    if (!allocation || allocation.status !== "ready" || !allocation.saved) return null
    const { hours, total, unset } = allocation.summary
    return (
        <TableRow className="bg-gray-100 hover:bg-gray-100">
            <TableCell className="font-semibold border text-gray-800" colSpan={3}>Total Teaching Days</TableCell>
            <TableCell className="font-semibold border text-gray-800">
                {hours > 0 ? formatDays(total) : "Awaiting hours"}
                {unset.hours > 0 && <span className="block text-xs font-normal text-gray-600">{formatHours(unset.hours)} not allocated</span>}
            </TableCell>
        </TableRow>
    )
}
