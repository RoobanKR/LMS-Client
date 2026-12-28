"use client"

import React from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

// Course Setup › Approvals: who approves (role, then the person, level by
// level) and what of the course has to be approved before students see it.
// The server's side of it is server/utils/courseApproval.js.

export type ApprovalTab = 'I_Do' | 'We_Do' | 'You_Do'

export type ApprovalSettings = {
    enabled: boolean
    courseStructure: boolean
    feedback: boolean
    programCalendar: boolean
    // Names of the I Do / We Do / You Do activities that need approval.
    resources: Record<ApprovalTab, string[]>
}
export type ApproverStep = { roleId: string; userId: string }
export type CourseApprovals = { settings: ApprovalSettings; steps: ApproverStep[] }
export type ApproverDirectory = {
    availableRoles: { roleId: string; roleName: string }[]
    availableUsersByRole: Record<string, { userId: string; name: string; email?: string }[]>
}

export const DEFAULT_APPROVALS: CourseApprovals = {
    settings: {
        enabled: false, courseStructure: true, feedback: true, programCalendar: false,
        resources: { I_Do: [], We_Do: [], You_Do: [] },
    },
    steps: [],
}

const isPicked = (step: ApproverStep, directory: ApproverDirectory) =>
    (directory.availableUsersByRole[step.roleId] || []).some((u) => u.userId === step.userId)

/** What is wrong with the approver list, or '' when it can be saved. */
export const approversProblem = (steps: ApproverStep[], directory: ApproverDirectory): string => {
    if (steps.length === 0) return 'Pick at least one approver'
    const open = steps.findIndex((s) => !isPicked(s, directory))
    if (open >= 0) return `Level ${open + 1}: pick a role and a person`
    const people = steps.map((s) => s.userId)
    return new Set(people).size < people.length ? 'The same person is picked twice' : ''
}

const TRIGGER = 'h-9 w-full px-3 text-[13px] font-medium rounded-lg border-hairline-strong'
const ICON_BUTTON = 'inline-flex size-8 items-center justify-center rounded-lg text-subtle hover:bg-row-hover hover:text-heading transition-colors disabled:opacity-30 disabled:pointer-events-none'

export function ApproverRows({
    steps,
    directory,
    onChange,
    readOnly,
}: {
    steps: ApproverStep[]
    directory: ApproverDirectory
    onChange: (next: ApproverStep[]) => void
    readOnly: boolean
}) {
    const rows = steps.length ? steps : [{ roleId: '', userId: '' }]
    const set = (i: number, patch: Partial<ApproverStep>) => onChange(rows.map((s, n) => (n === i ? { ...s, ...patch } : s)))
    const move = (i: number, by: number) => {
        const next = [...rows]
        ;[next[i], next[i + by]] = [next[i + by], next[i]]
        onChange(next)
    }

    return (
        <div className="space-y-2 max-w-[640px]">
            {rows.map((step, i) => {
                const people = directory.availableUsersByRole[step.roleId] || []
                return (
                    <div key={i} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <span className="w-14 shrink-0 text-xs font-medium text-subtle">Level {i + 1}</span>
                        <div className="flex-1 min-w-[140px]">
                            <Select value={step.roleId} onValueChange={(roleId) => set(i, { roleId, userId: '' })}>
                                <SelectTrigger aria-label={`Level ${i + 1} role`} className={TRIGGER}>
                                    <SelectValue placeholder="Select role" />
                                </SelectTrigger>
                                <SelectContent className="max-h-60">
                                    {directory.availableRoles.map((r) => (
                                        <SelectItem key={r.roleId} value={r.roleId}>{r.roleName}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="flex-1 min-w-[140px]">
                            <Select value={step.userId} onValueChange={(userId) => set(i, { userId })} disabled={!step.roleId}>
                                <SelectTrigger aria-label={`Level ${i + 1} person`} className={TRIGGER}>
                                    <SelectValue placeholder={step.roleId ? 'Select person' : 'Role first'} />
                                </SelectTrigger>
                                <SelectContent className="max-h-60">
                                    {people.length === 0 ? (
                                        <div className="px-2 py-1.5 text-xs text-subtle">Nobody has this role</div>
                                    ) : people.map((u) => (
                                        <SelectItem key={u.userId} value={u.userId}>{u.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        {!readOnly && rows.length > 1 && (
                            <div className="flex shrink-0">
                                <button type="button" aria-label={`Move level ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)} className={ICON_BUTTON}><ArrowUp size={14} /></button>
                                <button type="button" aria-label={`Move level ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)} className={ICON_BUTTON}><ArrowDown size={14} /></button>
                                <button type="button" aria-label={`Remove level ${i + 1}`} onClick={() => onChange(rows.filter((_, n) => n !== i))} className={`${ICON_BUTTON} hover:text-danger-700`}><Trash2 size={14} /></button>
                            </div>
                        )}
                    </div>
                )
            })}
            {!readOnly && (
                <button
                    type="button"
                    onClick={() => onChange([...rows, { roleId: '', userId: '' }])}
                    className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-500 hover:text-brand-600 transition-colors"
                >
                    <Plus size={13} /> Add level
                </button>
            )}
        </div>
    )
}

function Tick({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
    return (
        <label className="inline-flex items-center gap-2 min-h-8 text-[13px] font-medium text-heading cursor-pointer">
            <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-brand-500" />
            {label}
        </label>
    )
}

export function ApprovalItems({
    settings,
    activities,
    onChange,
}: {
    settings: ApprovalSettings
    // The activities picked in the Resources section above.
    activities: Record<ApprovalTab, string[]>
    onChange: (next: ApprovalSettings) => void
}) {
    const groups = ([['I_Do', 'I Do'], ['We_Do', 'We Do'], ['You_Do', 'You Do']] as const)
        .filter(([tab]) => activities[tab].length > 0)
    const setActivity = (tab: ApprovalTab, name: string, on: boolean) => onChange({
        ...settings,
        resources: {
            ...settings.resources,
            [tab]: on ? [...settings.resources[tab], name] : settings.resources[tab].filter((n) => n !== name),
        },
    })

    return (
        <div>
            <div className="flex flex-wrap gap-x-6">
                <Tick label="Course structure" checked={settings.courseStructure} onChange={(v) => onChange({ ...settings, courseStructure: v })} />
                <Tick label="Program calendar" checked={settings.programCalendar} onChange={(v) => onChange({ ...settings, programCalendar: v })} />
                <Tick label="Feedback" checked={settings.feedback} onChange={(v) => onChange({ ...settings, feedback: v })} />
            </div>
            <p className="mt-3 text-[13px] font-medium text-heading">Resources</p>
            {groups.length === 0 ? (
                <p className="text-xs text-faint mt-1">Pick I Do, We Do or You Do activities in the Resources section first.</p>
            ) : groups.map(([tab, label]) => (
                <div key={tab} className="mt-1 flex flex-wrap items-center gap-x-5">
                    <span className="w-14 shrink-0 text-xs font-medium text-subtle">{label}</span>
                    {activities[tab].map((name) => (
                        <Tick key={name} label={name} checked={settings.resources[tab].includes(name)} onChange={(v) => setActivity(tab, name, v)} />
                    ))}
                </div>
            ))}
        </div>
    )
}
