"use client"

/* Teaching Elements checkbox dropdown — shared between the Program Calendar
 * tab (rendered inside ProgramCalendarBatchRow) and the Reports tab (rendered
 * above the review table). Wired to the SAME hideIDo / hideWeDo / hideYouDo
 * state owned by ProgramCalendarContent so ticking I Do / We Do / You Do on
 * either surface affects both — one source of truth. Extracted so both tabs
 * present identical chrome without duplicating the checkbox markup.
 */

import { useState } from 'react'
import { Check, ChevronDownIcon } from 'lucide-react'

type Props = {
    // hideIDo / hideWeDo hide the two teaching columns; hideYouDo hides the
    // Assessment rows (banner in the main tab, "Assessment" report rows in
    // the Reports tab).
    hideIDo: boolean
    hideWeDo: boolean
    hideYouDo: boolean
    setHideIDo: (value: boolean) => void
    setHideWeDo: (value: boolean) => void
    setHideYouDo: (value: boolean) => void
    /** Optional caption rendered to the LEFT of the dropdown trigger.
     *  Defaults to "Teaching Elements:" — override with an empty string when
     *  the caller already carries a label. */
    label?: string
}

/* Element metadata — kept in a small array so the checkbox rows loop over
 * one definition instead of repeating three near-identical blocks. */
const ELEMENTS = [
    { key: 'iDo',   label: 'I Do Activities' },
    { key: 'weDo',  label: 'We Do Activities' },
    { key: 'youDo', label: 'You Do Activities' },
] as const
type ElementKey = typeof ELEMENTS[number]['key']

export default function ProgramCalendarTeachingElements({
    hideIDo, hideWeDo, hideYouDo,
    setHideIDo, setHideWeDo, setHideYouDo,
    label = 'Teaching Elements:',
}: Props) {
    const [open, setOpen] = useState(false)

    // Read the three hide flags into a "visible?" tuple keyed by element.
    // The dropdown talks in "shown", not "hidden", to match how a reader
    // thinks about ticking / unticking a Teaching Element.
    const visible: Record<ElementKey, boolean> = {
        iDo:   !hideIDo,
        weDo:  !hideWeDo,
        youDo: !hideYouDo,
    }
    const setVisible = (key: ElementKey, on: boolean) => {
        if (key === 'iDo')   setHideIDo(!on)
        if (key === 'weDo')  setHideWeDo(!on)
        if (key === 'youDo') setHideYouDo(!on)
    }
    // Trigger label — brief summary of what is currently shown. Empty set
    // reads as a prompt to pick something, not as an error.
    const selected = ELEMENTS.filter(e => visible[e.key])
    const triggerLabel = selected.length === 0
        ? 'Select elements'
        : selected.map(e => e.label.replace(' Activities', '')).join(' · ')

    return (
        <div className="flex items-center gap-2">
            {label && (
                <span className="text-[12px] font-semibold text-heading">{label}</span>
            )}

            <div className="relative inline-block text-left"
                onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } }}>
                <button
                    type="button"
                    aria-label={`Teaching Elements: ${triggerLabel}`}
                    aria-expanded={open}
                    onClick={() => setOpen(v => !v)}
                    className={`inline-flex h-9 min-w-40 cursor-pointer items-center justify-between gap-2 rounded-control border bg-surface px-3 text-sm font-medium text-body transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20 ${open ? 'border-brand-400' : 'border-hairline-strong hover:border-line-hover'}`}
                >
                    <span className="max-w-[220px] truncate">{triggerLabel}</span>
                    <ChevronDownIcon aria-hidden="true" className={`size-4 shrink-0 text-subtle transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
                </button>

                {open && (
                    <div role="group" aria-label="Teaching Elements" className="absolute right-0 z-30 mt-1 w-56 rounded-tile border border-hairline bg-surface p-1 shadow-lg">
                        {ELEMENTS.map(el => {
                            const id = `pc-te-${el.key}`
                            const on = visible[el.key]
                            return (
                                <label
                                    key={el.key}
                                    htmlFor={id}
                                    className="flex h-9 cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-row-hover"
                                >
                                    <input
                                        id={id}
                                        type="checkbox"
                                        checked={on}
                                        onChange={e => setVisible(el.key, e.target.checked)}
                                        className="peer sr-only"
                                    />
                                    <span aria-hidden="true" className={`inline-flex size-4 shrink-0 items-center justify-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40 ${on ? 'border-brand-strong bg-brand-strong text-white' : 'border-hairline-strong bg-surface text-transparent'}`}>
                                        <Check className="size-3" />
                                    </span>
                                    <span className="text-sm font-medium text-body">{el.label}</span>
                                </label>
                            )
                        })}
                    </div>
                )}

                {open && (
                    <div
                        className="fixed inset-0 z-20"
                        onClick={() => setOpen(false)}
                        aria-hidden="true"
                    />
                )}
            </div>
        </div>
    )
}
