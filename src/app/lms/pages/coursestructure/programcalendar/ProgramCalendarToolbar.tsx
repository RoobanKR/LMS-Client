"use client"

import { CalendarDays, Check, LayoutList, Layers, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { CalendarReportView } from './reports/programCalendarReport'

type Props = {
    startDate: string
    onStartDateChange: (value: string) => void
    editable: boolean
    saving: boolean
    dirty: boolean
    canSave: boolean
    onSave: () => void
    endDate?: string
    workingDays: number
    holidays: number
    onWorkingDays: () => void
    onHolidays: () => void
    restriction?: string
    holidayWarning?: string
    mode: CalendarReportView
    onModeChange: (value: CalendarReportView) => void
    batches: { value: string; label: string }[]
    batch: string
    onBatchChange: (value: string) => void
    showViewToggle: boolean
    view: 'table' | 'calendar'
    onViewChange: (value: 'table' | 'calendar') => void
    // Phases, when this course runs in them. An empty list is the normal case
    // and renders nothing at all — see phaseOptionsFor. Every listed phase is
    // selectable: the course is set up once and runs in all of them.
    phases?: { name: string; courseId: string }[]
    phase?: string
    onPhaseChange?: (name: string) => void
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20'

/* One fact of the schedule: its name above its value, as tall as the controls
 * beside it. With onClick the value opens the list behind the number. */
function Fact({ label, value, onClick, title }: { label: string; value: string; onClick?: () => void; title?: string }) {
    return <div className="shrink-0 whitespace-nowrap">
        <span className="block text-xs text-subtle">{label}</span>
        {onClick
            ? <button type="button" onClick={onClick} title={title} className={`block rounded text-base font-medium text-brand-strong underline decoration-brand-strong/30 underline-offset-4 hover:decoration-brand-strong ${FOCUS}`}>{value}</button>
            : <span className="block text-base font-medium text-heading">{value}</span>}
    </div>
}

export default function ProgramCalendarToolbar(props: Props) {
    const phases = props.phases || []
    return <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 2xl:gap-x-6">
        {phases.length > 0 && <div className="flex shrink-0 items-center gap-2">
            <Layers className="size-4 text-subtle" />
            <label htmlFor="program-calendar-phase" className="whitespace-nowrap text-sm font-medium text-heading">Phase</label>
            <Select value={props.phase || undefined} onValueChange={value => props.onPhaseChange?.(value)}>
                <SelectTrigger id="program-calendar-phase" className="h-9 w-40 text-sm sm:text-sm">
                    <SelectValue placeholder="Select Phase" />
                </SelectTrigger>
                <SelectContent>
                    {phases.map(entry => <SelectItem key={entry.name} value={entry.name}>{entry.name}</SelectItem>)}
                </SelectContent>
            </Select>
        </div>}
        <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="program-calendar-start" className="whitespace-nowrap text-base font-semibold text-heading">Program start date</label>
            <input id="program-calendar-start" type="date" value={props.startDate} disabled={!props.editable}
                onChange={event => props.onStartDateChange(event.target.value)} title={props.restriction}
                className={`h-9 w-36 rounded-control border border-hairline-strong bg-surface px-3 text-sm text-body disabled:cursor-not-allowed disabled:bg-canvas disabled:text-subtle ${FOCUS}`} />
            {props.editable && (props.dirty || props.saving
                ? <Button size="sm" className="h-9 text-sm" disabled={!props.canSave || props.saving} onClick={props.onSave}>{props.saving ? 'Saving…' : 'Save'}</Button>
                : props.startDate && <span className="inline-flex items-center gap-1 text-xs text-success-700"><Check className="size-3.5" />Saved</span>)}
        </div>
        {props.endDate && <>
            <Fact label="Program end date" value={props.endDate} />
            <Fact label="Total working days" value={`${props.workingDays} ${props.workingDays === 1 ? 'day' : 'days'}`} onClick={props.onWorkingDays} title="See every working day" />
            <Fact label="Total holidays" value={`${props.holidays} ${props.holidays === 1 ? 'day' : 'days'}`} onClick={props.onHolidays} title="See the holidays between the start and end dates" />
        </>}
        {/* Only the locked case gets a chip: it explains a disabled input. An
            admin can still edit, so their "admin correction only" note lives
            on the date input's tooltip instead of taking toolbar space. */}
        {props.restriction && !props.editable && <span title={props.restriction} className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-chip bg-canvas px-2 text-xs text-subtle"><LockKeyhole className="size-3.5" />Start date locked</span>}
        {props.holidayWarning && <span className="text-xs text-warn-700">{props.holidayWarning}</span>}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {props.mode !== 'planned' && props.batches.length > 0 && <div role="group" aria-label="Calendar batch" className="flex flex-wrap items-center gap-1">
                {props.batches.map(batch => <button key={batch.value} type="button" aria-pressed={props.batch === batch.value} onClick={() => props.onBatchChange(batch.value)}
                    className={`h-9 whitespace-nowrap rounded-control border px-3 text-sm font-medium transition-colors ${FOCUS} ${props.batch === batch.value ? 'border-brand-500/25 bg-brand-wash text-brand-strong' : 'border-transparent text-subtle hover:bg-canvas hover:text-heading'}`}>{batch.label}</button>)}
            </div>}
            <Select value={props.mode} onValueChange={value => props.onModeChange(value as CalendarReportView)}>
                <SelectTrigger aria-label="Calendar view" className="h-9 w-44 shrink-0 text-sm font-medium sm:text-sm">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="planned">Planned Calendar</SelectItem>
                    <SelectItem value="actual">Actual Calendar</SelectItem>
                    <SelectItem value="comparison">Planned vs Actual</SelectItem>
                </SelectContent>
            </Select>
            {props.showViewToggle && <div role="group" aria-label="Schedule layout" className="flex h-9 shrink-0 items-center gap-0.5 rounded-control border border-hairline-strong p-0.5">
                {([{ value: 'table', label: 'Table view', icon: LayoutList }, { value: 'calendar', label: 'Calendar grid', icon: CalendarDays }] as const).map(({ value, label, icon: Icon }) => <button key={value} type="button" aria-label={label} title={label} aria-pressed={props.view === value} onClick={() => props.onViewChange(value)}
                    className={`inline-flex size-[30px] items-center justify-center rounded-md transition-colors ${FOCUS} ${props.view === value ? 'bg-brand-wash text-brand-strong' : 'text-subtle hover:bg-canvas hover:text-heading'}`}><Icon className="size-4" /></button>)}
            </div>}
        </div>
    </div>
}
