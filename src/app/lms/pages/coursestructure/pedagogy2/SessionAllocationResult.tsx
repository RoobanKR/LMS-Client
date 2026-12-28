"use client"

// What Course Structure shows of the session hours: the button beside the phase
// dropdown (or the saved teaching days), and the breakdown in View Summary.

import React from "react"
import { CalendarClock, Pencil } from "lucide-react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDays, formatHours } from "./sessionAllocation"
import type { SessionAllocationState } from "./useSessionAllocation"

const outlineButton = "inline-flex h-8 items-center gap-1.5 rounded-md border border-[#F0701F] bg-white px-3 text-xs font-semibold text-[#C2540F] transition-colors hover:bg-[#FFF3EA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 disabled:cursor-not-allowed disabled:opacity-50"

export function SessionAllocationControl({ allocation }: { allocation?: SessionAllocationState }) {
    if (!allocation) return null
    const { status, saved, summary, modules, setOpen, retry } = allocation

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

    if (!saved) {
        const empty = modules.length === 0
        return (
            <button
                type="button"
                onClick={() => setOpen(true)}
                disabled={empty}
                title={empty ? "Add modules and topics first" : "Set the hours per session and see the teaching days"}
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
            <button type="button" onClick={() => setOpen(true)} className={outlineButton}>
                <Pencil className="h-3.5 w-3.5" />
                Edit allocation
            </button>
        </>
    )
}

/** Below the course-hour totals in View Summary, once an allocation is saved. */
export function SessionAllocationSummary({ allocation }: { allocation?: SessionAllocationState }) {
    if (!allocation || allocation.status !== "ready" || !allocation.saved) return null
    const { weekday, weekend, total, unset } = allocation.summary
    const head = "border font-medium text-gray-700"
    const cell = "border text-gray-700"
    return (
        <Table className="mt-4 border">
            <TableHeader>
                <TableRow className="bg-gray-100 hover:bg-gray-100">
                    <TableHead className={`w-[200px] ${head}`}>Session type</TableHead>
                    <TableHead className={head}>Teaching days</TableHead>
                    <TableHead className={`w-[150px] ${head}`}>Hours</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {([["Weekdays", weekday], ["Weekends", weekend]] as const).map(([label, side]) => (
                    <TableRow key={label}>
                        <TableCell className={cell}>{label}</TableCell>
                        <TableCell className={cell}>{formatDays(side.days)}</TableCell>
                        <TableCell className={cell}>{side.hours}</TableCell>
                    </TableRow>
                ))}
                {unset.hours > 0 && (
                    <TableRow>
                        <TableCell className={cell}>Not allocated</TableCell>
                        <TableCell className={cell}>Set session hours</TableCell>
                        <TableCell className={cell}>{unset.hours}</TableCell>
                    </TableRow>
                )}
                <TableRow className="bg-gray-100 hover:bg-gray-100">
                    <TableCell className="border font-semibold text-gray-800">Total teaching days</TableCell>
                    <TableCell className="border font-semibold text-gray-800">{formatDays(total)}</TableCell>
                    <TableCell className="border font-semibold text-gray-800">{allocation.summary.hours}</TableCell>
                </TableRow>
            </TableBody>
        </Table>
    )
}
