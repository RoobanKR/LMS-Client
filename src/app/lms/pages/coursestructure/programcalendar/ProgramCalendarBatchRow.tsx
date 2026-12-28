"use client"

/* Program Calendar ▸ batch-selector row.
 *
 * Extracted from ProgramCalendarContent so the "Program Calendar for
 * batch: [Batch ▼]" selector can sit alongside a Teaching Elements
 * filter without bloating the main file further:
 *
 *   [Program Calendar for batch: [Batch ▼]]  [Teaching Elements ▼]
 *
 * Teaching Elements is a MULTI-CHECKBOX dropdown — same pattern as
 * pedagogy2/pedagogyMainView (line 692–735). One row per element,
 * plus a leading "All Teaching Elements" checkbox that ticks / unticks
 * every option. Each per-element checkbox is independent, so the reader
 * can show any combination (e.g. I Do + You Do, no We Do). Wired to
 * the same hideIDo / hideWeDo / hideYouDo state the calendar reads.
 *
 * The whole component only makes sense when the course has real batches;
 * ProgramCalendarContent already guards on `realBatches.length > 0`.
 */

import type { SelectHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import ProgramCalendarTeachingElements from './ProgramCalendarTeachingElements'
import type { CalendarGroupInfo } from './api/programCalendarApi'

type Batch = { _id: string; batchName: string }

type Props = {
    /** Degree Program with a calendar per group: which group is on screen and
     *  what can be picked. null for every other course. */
    calendarGroup?: CalendarGroupInfo | null
    onCalendarGroupChange?: (group: string) => void
    // Existing batch selector props (unchanged behaviour).
    realBatches: Batch[]
    programCalendarViewBatchId: string
    onBatchChange: (value: string) => void
    programCalendarSameForAllBatches: boolean

    // Teaching Elements checkboxes drive calendar column / row visibility.
    // hideIDo / hideWeDo hide the two teaching columns; hideYouDo hides
    // the Assessment rows (state stored here; renderer wiring is a
    // follow-up if the reader needs it).
    hideIDo: boolean
    hideWeDo: boolean
    hideYouDo: boolean
    setHideIDo: (value: boolean) => void
    setHideWeDo: (value: boolean) => void
    setHideYouDo: (value: boolean) => void
}

/* A native select (it can go back to "Select a batch") in the shared
 * dropdown's clothes. */
function NativeSelect({ children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
    return (
        <span className="relative inline-flex max-w-full">
            <select {...rest} className="h-9 min-w-48 max-w-full appearance-none truncate rounded-control border border-hairline-strong bg-surface pl-3 pr-9 text-sm font-medium text-body transition-colors hover:border-line-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-subtle">
                {children}
            </select>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
        </span>
    )
}

export default function ProgramCalendarBatchRow(props: Props) {
    const {
        calendarGroup,
        onCalendarGroupChange,
        realBatches,
        programCalendarViewBatchId,
        onBatchChange,
        programCalendarSameForAllBatches,
        hideIDo,
        hideWeDo,
        hideYouDo,
        setHideIDo,
        setHideWeDo,
        setHideYouDo,
    } = props

    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3 px-4 py-3">
            {calendarGroup ? (
                // Degree Program: each group here has (or will have) its own
                // calendar. Switching loads that group's — the page remounts.
                <>
                    <label htmlFor="pc-group" className="text-base font-semibold text-heading">Program Calendar for</label>
                    <NativeSelect
                        id="pc-group"
                        value={calendarGroup.key}
                        onChange={e => onCalendarGroupChange?.(e.target.value)}
                    >
                        {calendarGroup.targets.map(t => (
                            <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                    </NativeSelect>
                    {calendarGroup.inherited ? (
                        <span className="inline-flex items-center rounded-chip bg-warn-50 px-2 py-1 text-xs font-medium text-warn-700">
                            Following {calendarGroup.inheritedFrom === 'Common calendar' ? 'the common calendar' : `${calendarGroup.inheritedFrom}'s calendar`}. Saving here gives {calendarGroup.label} its own.
                        </span>
                    ) : (
                        <span className="text-xs text-subtle">{calendarGroup.label} has its own calendar.</span>
                    )}
                </>
            ) : (<>
            <label htmlFor="pc-batch" className="text-base font-semibold text-heading">Program Calendar for batch</label>
            <NativeSelect
                id="pc-batch"
                value={programCalendarViewBatchId}
                onChange={e => onBatchChange(e.target.value)}
                disabled={programCalendarSameForAllBatches}
                title={programCalendarSameForAllBatches ? 'Common program calendar for all batches' : undefined}
            >
                <option value="">Select a batch</option>
                {realBatches.map(batch => (
                    <option key={batch._id} value={batch._id}>{batch.batchName}</option>
                ))}
            </NativeSelect>
            {programCalendarSameForAllBatches && (
                <span className="text-xs text-subtle">Every batch follows the same schedule.</span>
            )}
            </>)}

            {/* Right-hand controls — Teaching Elements only. The dropdown
                itself is a shared component so the Reports tab renders the
                same UI wired to the same state. */}
            <div className="ml-auto flex items-center gap-2">
                <span className="whitespace-nowrap text-base font-semibold text-heading">Teaching Elements</span>
                <ProgramCalendarTeachingElements
                    label=""
                    hideIDo={hideIDo}
                    hideWeDo={hideWeDo}
                    hideYouDo={hideYouDo}
                    setHideIDo={setHideIDo}
                    setHideWeDo={setHideWeDo}
                    setHideYouDo={setHideYouDo}
                />
            </div>
        </div>
    )
}
