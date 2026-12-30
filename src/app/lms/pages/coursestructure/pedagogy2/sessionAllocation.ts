// Session hours → teaching days, for the Course Structure page.
// ─────────────────────────────────────────────────────────────────────────────
// The course hours are already in the structure (I Do / We Do / You Do cells).
// The user only says how many session hours ONE day has, per topic row;
// everything else here is worked out.
//
// THE ONE RULE: hours are added up first and turned into days last. Topics with
// the same hours per day share their days, so a 3 h topic and a 1 h topic at 4 h
// per day are one day together, not two. That is why a module's days, or the
// topics' days, need not add up to the total.

import type { CourseHours, MergedCell, PedagogyType } from "./types"

/** Hours per day by row key. A row without them has not been set yet. */
export type SessionSettings = Record<string, number>

/** Monday to Saturday, as the Program Calendar plans. */
export const DAYS_PER_WEEK = 6
export const MAX_SESSION_HOURS = 24
const PEDAGOGY_TYPES: PedagogyType[] = ["iDo", "weDo", "youDo"]
export const TYPE_LABELS: [PedagogyType, string][] = [["iDo", "I Do"], ["weDo", "We Do"], ["youDo", "You Do"]]

/** Hours of I Do, We Do and You Do. */
export type HoursByType = Record<PedagogyType, number>

export type AllocationRow = {
    /** The deepest real id of the row: sub topic, else topic, sub module, module. */
    key: string
    /** The same row in the page's table. */
    rowId: string
    /** The ids above it, nearest first — see settingFor. */
    parentKeys: string[]
    name: string
    /** What the row sits under inside its module ("" when nothing does). */
    context: string
    /** False for a module that has no topics yet: its single row IS the module. */
    isTopic: boolean
    /** Course hours counted on this row, and what they are made of. */
    hours: number
    byType: HoursByType
    /** Of `hours`, a merged block this row carries for itself and `others` more rows. */
    merged: { hours: number; others: number }
    /** Set on the other rows of a merged block: the row that carries its hours. */
    countedIn: string[]
}

export type AllocationModule = { id: string; name: string; rows: AllocationRow[]; hours: number; byType: HoursByType; topicCount: number }

const round2 = (n: number) => Math.round(n * 100) / 100
const byTypeOf = (hoursOf: (type: PedagogyType) => number): HoursByType =>
    ({ iDo: round2(hoursOf("iDo")), weDo: round2(hoursOf("weDo")), youDo: round2(hoursOf("youDo")) })
export const sumByType = (list: { byType: HoursByType }[]) => byTypeOf((type) => list.reduce((sum, { byType }) => sum + byType[type], 0))
const isReal = (id: unknown): id is string => typeof id === "string" && id !== "" && !id.includes("placeholder")

/**
 * The page's own table rows and hours, as the allocation needs them.
 *
 * `courseHours` and `mergedCells` are exactly what the table's Total Hours and
 * View Summary add up, so the three can never disagree. A merged block is
 * counted ONCE, on the first of its rows; the others say where it is counted.
 */
export function buildAllocationModules(input: {
    tableRows: any[]
    courseHours: CourseHours
    mergedCells: { [columnKey: string]: MergedCell[] }
    activityTypes: Record<PedagogyType, string[]>
}): AllocationModule[] {
    const { tableRows, courseHours, mergedCells, activityTypes } = input
    const columns = PEDAGOGY_TYPES.flatMap((type) => [...new Set(activityTypes[type] || [])].map((activity) => ({ type, activity })))

    const modules: AllocationModule[] = []
    const byRowId = new Map<string, AllocationRow>()

    for (const row of tableRows) {
        const levels: { id: string; name: string }[] = [
            { id: row.moduleId, name: row.moduleName },
            { id: row.subModuleId, name: row.subModuleName },
            { id: row.topicId, name: row.topicName },
            { id: row.subtopicId, name: row.subtopicName },
        ].filter((level) => isReal(level.id))
        const own = levels[levels.length - 1]
        if (!own) continue

        const topicKey = row.topicId || `${row.moduleId}-default-topic`
        const subtopicKey = row.subtopicId || (row.topicId ? `${row.topicId}-default-subtopic` : `${row.moduleId}-default-subtopic`)
        const cell = (courseHours[row.moduleId]?.[topicKey] as any)?.[subtopicKey]

        const byType = byTypeOf((type) => columns.reduce((sum, c) => sum + (c.type === type ? Number(cell?.[type]?.[c.activity]) || 0 : 0), 0))
        const entry: AllocationRow = {
            key: own.id,
            rowId: row.rowId,
            parentKeys: levels.slice(0, -1).map((level) => level.id).reverse(),
            name: own.name || "Untitled",
            context: levels.slice(1, -1).map((level) => level.name).filter(Boolean).join(" › "),
            isTopic: levels.length > 1,
            hours: byType.iDo + byType.weDo + byType.youDo,
            byType,
            merged: { hours: 0, others: 0 },
            countedIn: [],
        }
        byRowId.set(row.rowId, entry)

        let owner = modules.find((m) => m.id === row.moduleId)
        if (!owner) modules.push(owner = { id: row.moduleId, name: row.moduleName, rows: [], hours: 0, byType: byTypeOf(() => 0), topicCount: 0 })
        owner.rows.push(entry)
    }

    for (const { type, activity } of columns) {
        for (const block of mergedCells[`${type}-${activity}`] || []) {
            const covered = block.rowIds.map((id) => byRowId.get(id)).filter((r): r is AllocationRow => Boolean(r))
            const value = Number(block.value) || 0
            if (!covered.length || value <= 0) continue
            const [first, ...others] = covered
            first.hours += value
            first.byType[type] = round2(first.byType[type] + value)
            first.merged.hours += value
            first.merged.others = Math.max(first.merged.others, others.length)
            for (const other of others) if (!other.countedIn.includes(first.name)) other.countedIn.push(first.name)
        }
    }

    for (const owner of modules) {
        for (const row of owner.rows) {
            row.hours = round2(row.hours)
            row.merged.hours = round2(row.merged.hours)
        }
        owner.hours = round2(owner.rows.reduce((sum, row) => sum + row.hours, 0))
        owner.byType = sumByType(owner.rows)
        owner.topicCount = owner.rows.filter((row) => row.isTopic).length
    }
    return modules
}

/**
 * A row's hours per day. A topic split into sub topics after the allocation
 * was saved passes its own on to them, so nearest first, up to the module.
 */
export const settingFor = (settings: SessionSettings, row: Pick<AllocationRow, "key" | "parentKeys">): number | undefined => {
    for (const key of [row.key, ...row.parentKeys]) if (settings[key]) return settings[key]
    return undefined
}

// ── Days ────────────────────────────────────────────────────────────────────

/** Full days, plus what is left over: exactly half a day, or other hours. */
export type Days = { full: number; half: number; restHours: number }

export const daysOf = (hours: number, perDay: number): Days => {
    const full = Math.floor(round2(hours) / perDay + 1e-9)
    const left = round2(hours - full * perDay)
    if (left <= 0) return { full, half: 0, restHours: 0 }
    return Math.abs(left * 2 - perDay) < 0.005 ? { full, half: 1, restHours: 0 } : { full, half: 0, restHours: left }
}

export const addDays = (list: Days[]): Days => list.reduce<Days>(
    (sum, d) => ({ full: sum.full + d.full, half: sum.half + d.half, restHours: round2(sum.restHours + d.restHours) }),
    { full: 0, half: 0, restHours: 0 },
)

export type AllocationSummary = {
    /** Every course hour of the rows given, set or not. */
    hours: number
    total: Days
    /** Hours on rows that have no hours per day yet, and how many rows. */
    unset: { hours: number; rows: number }
}

export function summarise(rows: AllocationRow[], settings: SessionSettings): AllocationSummary {
    const byHoursPerDay = new Map<number, number>()
    const unset = { hours: 0, rows: 0 }
    let hours = 0
    for (const row of rows) {
        if (row.hours <= 0) continue
        hours += row.hours
        const perDay = settingFor(settings, row)
        if (!perDay) {
            unset.hours = round2(unset.hours + row.hours)
            unset.rows += 1
            continue
        }
        byHoursPerDay.set(perDay, (byHoursPerDay.get(perDay) || 0) + row.hours)
    }
    return { hours: round2(hours), total: addDays([...byHoursPerDay].map(([perDay, sum]) => daysOf(sum, perDay))), unset }
}

// ── Words ───────────────────────────────────────────────────────────────────

export const formatHours = (hours: number) => `${round2(hours)} h`

/** "109½" */
const dayNumber = (days: Days) => {
    const value = days.full + days.half / 2
    const whole = Math.floor(value)
    return value === whole ? String(whole) : `${whole || ""}½`
}

/** "109½ teaching days", "12½ days", "10 days + 3 h", "3 h", "0 days". */
export const formatDays = (days: Days, noun = "day") => {
    const value = days.full + days.half / 2
    if (!value && days.restHours) return formatHours(days.restHours)
    const text = `${dayNumber(days)} ${noun}${value > 0 && value <= 1 ? "" : "s"}`
    return days.restHours ? `${text} + ${formatHours(days.restHours)}` : text
}

/** The hours per day most of these rows share, and how many rows differ from it. */
export function commonSetting(rows: AllocationRow[], settings: SessionSettings): { usual?: number; custom: number } {
    const counts = new Map<number | undefined, number>()
    for (const row of rows) {
        const perDay = settingFor(settings, row)
        counts.set(perDay, (counts.get(perDay) || 0) + 1)
    }
    const top = [...counts].sort((a, b) => b[1] - a[1])[0]
    return top ? { usual: top[0], custom: rows.length - top[1] } : { custom: 0 }
}

/** What is typed in an hours box, or null when it cannot be a day's hours (or a week's: `most`). */
export const parseSessionHours = (text: string, most = MAX_SESSION_HOURS): number | null => {
    const value = Number(text.trim())
    return text.trim() !== "" && Number.isFinite(value) && round2(value) > 0 && value <= most ? round2(value) : null
}

// ── The whole course at one pace ────────────────────────────────────────────

/** What is filled in under Total Hours in the Summary card. */
export type OverallPace = { per: "day" | "week"; hours: string }
export const mostHours = (per: OverallPace["per"]) => MAX_SESSION_HOURS * (per === "week" ? DAYS_PER_WEEK : 1)

/** Its hours of one day, or null while there are none (or they are not possible). */
export const paceOfDay = ({ per, hours }: OverallPace): number | null => {
    const value = parseSessionHours(hours, mostHours(per))
    return value === null ? null : per === "week" ? value / DAYS_PER_WEEK : value
}
