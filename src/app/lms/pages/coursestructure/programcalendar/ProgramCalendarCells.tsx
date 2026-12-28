"use client"

/* Program Calendar ▸ the small pieces every table row is built from, shared by
 * the topic rows, the Assessment rows and the Planned vs Actual table so a
 * date or an action looks the same wherever it appears. Presentation only:
 * callers pass text that is already formatted. */

import { useId, useState } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export type DayTimeText = { date: string; time: string }

export function EmptyCell() {
    return <span className="text-faint" aria-label="Not available">—</span>
}

/** Two lines: the date, then the hours of that day. `movedFrom` marks a date
 *  that differs from the plan (Actual calendar only). */
export function DateCell({ date, time, movedFrom }: { date?: string; time?: string; movedFrom?: string }) {
    if (!date) return <EmptyCell />
    return (
        <div title={movedFrom ? `Planned: ${movedFrom}` : undefined}>
            <span className={`block whitespace-nowrap text-base font-medium ${movedFrom ? 'text-warn-700' : 'text-heading'}`}>
                {date}
                {movedFrom && <span className="sr-only"> (planned {movedFrom})</span>}
            </span>
            {time && <span className="block whitespace-nowrap text-xs text-subtle">{time}</span>}
        </div>
    )
}

/** The start and end cells carry the first and last day's hours. A block that
 *  runs longer keeps the days in between one click away. */
export function AllDayTimes({ days }: { days: DayTimeText[] }) {
    const [open, setOpen] = useState(false)
    const listId = useId()
    if (days.length < 3) return null
    return (
        <div className="mt-1">
            <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(v => !v)}
                className="-ml-1 inline-flex items-center gap-1 whitespace-nowrap rounded px-1 text-xs font-medium text-brand-strong hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30">
                {open ? 'Hide days' : `All ${days.length} days`}
                <ChevronDown className={`size-3 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            {open && (
                <ul id={listId} className="mt-1 space-y-1">
                    {days.map(day => (
                        <li key={day.date} className="text-xs text-subtle">
                            <span className="block whitespace-nowrap font-medium text-body">{day.date}</span>
                            <span className="block whitespace-nowrap">{day.time}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}

/** The one "add" action of a row: postpone (Planned) or deviation (Actual). */
export function CellAddButton({ label, onClick }: { label: string; onClick: () => void }) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <button type="button" aria-label={label} onClick={onClick}
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-control border border-hairline-strong bg-surface text-subtle transition-colors hover:border-brand-400 hover:bg-brand-wash hover:text-brand-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30">
                    <Plus className="size-4" aria-hidden="true" />
                </button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={4} className="max-w-64">{label}</TooltipContent>
        </Tooltip>
    )
}
