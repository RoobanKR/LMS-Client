// Session hours → teaching days, for the Course Structure page.
// ─────────────────────────────────────────────────────────────────────────────
// The course hours are already in the structure (I Do / We Do / You Do cells).
// The user only says how long ONE session is and whether it runs on weekdays or
// weekends, per topic row; everything else here is worked out.
//
// THE ONE RULE: hours are added up first and turned into days last. Topics with
// the same session hours and the same day type share their sessions, so a 3 h
// topic and a 1 h topic at 4 h per session are one day together, not two. That
// is why a module's days, or the topics' days, need not add up to the total.

import type { CourseHours, MergedCell, PedagogyType } from "./types"

export type DayType = "weekday" | "weekend"
export type SessionSetting = { hoursPerSession: number; dayType: DayType }
/** Settings by row key. A row without one has not been given its hours yet. */
export type SessionSettings = Record<string, SessionSetting>

export const DAY_TYPE_LABEL: Record<DayType, string> = { weekday: "Weekday", weekend: "Weekend" }
export const MAX_SESSION_HOURS = 24
const PEDAGOGY_TYPES: PedagogyType[] = ["iDo", "weDo", "youDo"]

export type AllocationRow = {
    /** The deepest real id of the row: sub topic, else topic, sub module, module. */
    key: string
    /** The ids above it, nearest first — see settingFor. */
    parentKeys: string[]
    name: string
    /** What the row sits under inside its module ("" when nothing does). */
    context: string
    /** False for a module that has no topics yet: its single row IS the module. */
    isTopic: boolean
    /** Course hours counted on this row. */
    hours: number
    /** Of `hours`, a merged block this row carries for itself and `others` more rows. */
    merged: { hours: number; others: number }
    /** Set on the other rows of a merged block: the row that carries its hours. */
    countedIn: string[]
}

export type AllocationModule = { id: string; name: string; rows: AllocationRow[]; hours: number; topicCount: number }

const round2 = (n: number) => Math.round(n * 100) / 100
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

        const entry: AllocationRow = {
            key: own.id,
            parentKeys: levels.slice(0, -1).map((level) => level.id).reverse(),
            name: own.name || "Untitled",
            context: levels.slice(1, -1).map((level) => level.name).filter(Boolean).join(" › "),
            isTopic: levels.length > 1,
            hours: columns.reduce((sum, { type, activity }) => sum + (Number(cell?.[type]?.[activity]) || 0), 0),
            merged: { hours: 0, others: 0 },
            countedIn: [],
        }
        byRowId.set(row.rowId, entry)

        let owner = modules.find((m) => m.id === row.moduleId)
        if (!owner) modules.push(owner = { id: row.moduleId, name: row.moduleName, rows: [], hours: 0, topicCount: 0 })
        owner.rows.push(entry)
    }

    for (const { type, activity } of columns) {
        for (const block of mergedCells[`${type}-${activity}`] || []) {
            const covered = block.rowIds.map((id) => byRowId.get(id)).filter((r): r is AllocationRow => Boolean(r))
            const value = Number(block.value) || 0
            if (!covered.length || value <= 0) continue
            const [first, ...others] = covered
            first.hours += value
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
        owner.topicCount = owner.rows.filter((row) => row.isTopic).length
    }
    return modules
}

/**
 * A row's setting. A topic split into sub topics after the allocation was saved
 * passes its setting on to them, so nearest first, up to the module.
 */
export const settingFor = (settings: SessionSettings, row: Pick<AllocationRow, "key" | "parentKeys">): SessionSetting | undefined => {
    for (const key of [row.key, ...row.parentKeys]) if (settings[key]) return settings[key]
    return undefined
}

// ── Days ────────────────────────────────────────────────────────────────────

/** Full days, plus what is left over: exactly half a session, or other hours. */
export type Days = { full: number; half: number; restHours: number }

export type SessionGroup = SessionSetting & { hours: number; days: Days; halfHours: number }

const daysOf = (hours: number, perSession: number): Days => {
    const full = Math.floor(round2(hours) / perSession + 1e-9)
    const left = round2(hours - full * perSession)
    if (left <= 0) return { full, half: 0, restHours: 0 }
    return Math.abs(left * 2 - perSession) < 0.005 ? { full, half: 1, restHours: 0 } : { full, half: 0, restHours: left }
}

const addDays = (list: Days[]): Days => list.reduce<Days>(
    (sum, d) => ({ full: sum.full + d.full, half: sum.half + d.half, restHours: round2(sum.restHours + d.restHours) }),
    { full: 0, half: 0, restHours: 0 },
)

export type AllocationSummary = {
    /** Every course hour of the rows given, set or not. */
    hours: number
    total: Days
    weekday: { days: Days; hours: number }
    weekend: { days: Days; hours: number }
    /** One entry per session length + day type in use, weekdays first. */
    groups: SessionGroup[]
    /** Hours on rows that have no session hours yet, and how many rows. */
    unset: { hours: number; rows: number }
}

export function summarise(rows: AllocationRow[], settings: SessionSettings): AllocationSummary {
    const groups = new Map<string, SessionGroup>()
    const unset = { hours: 0, rows: 0 }
    let hours = 0
    for (const row of rows) {
        if (row.hours <= 0) continue
        hours += row.hours
        const setting = settingFor(settings, row)
        if (!setting) {
            unset.hours = round2(unset.hours + row.hours)
            unset.rows += 1
            continue
        }
        const id = `${setting.dayType}|${setting.hoursPerSession}`
        const group = groups.get(id) || { ...setting, hours: 0, halfHours: setting.hoursPerSession / 2, days: { full: 0, half: 0, restHours: 0 } }
        group.hours += row.hours
        groups.set(id, group)
    }
    const list = [...groups.values()]
        .map((g) => ({ ...g, hours: round2(g.hours), days: daysOf(g.hours, g.hoursPerSession) }))
        .sort((a, b) => a.dayType === b.dayType ? a.hoursPerSession - b.hoursPerSession : a.dayType === "weekday" ? -1 : 1)
    const side = (dayType: DayType) => {
        const mine = list.filter((g) => g.dayType === dayType)
        return { days: addDays(mine.map((g) => g.days)), hours: round2(mine.reduce((sum, g) => sum + g.hours, 0)) }
    }
    return { hours: round2(hours), total: addDays(list.map((g) => g.days)), weekday: side("weekday"), weekend: side("weekend"), groups: list, unset }
}

// ── Words ───────────────────────────────────────────────────────────────────

export const formatHours = (hours: number) => `${round2(hours)} h`

/** "109½" */
export const dayNumber = (days: Days) => {
    const value = days.full + days.half / 2
    const whole = Math.floor(value)
    return value === whole ? String(whole) : `${whole || ""}½`
}

/** "109½ teaching days", "1½ days", "10 days + 3 h", "3 h", "0 days". */
export const formatDays = (days: Days, noun = "day") => {
    const value = days.full + days.half / 2
    if (!value && days.restHours) return formatHours(days.restHours)
    const text = `${dayNumber(days)} ${noun}${value > 0 && value <= 1 ? "" : "s"}`
    return days.restHours ? `${text} + ${formatHours(days.restHours)}` : text
}

/** "12 full days + 1 half day (2 h)", "10 full days + 1 h", "3 h". */
export const describeDays = (group: Pick<SessionGroup, "days" | "halfHours">) => {
    const { full, half, restHours } = group.days
    return [
        full ? `${full} full day${full === 1 ? "" : "s"}` : "",
        half ? `1 half day (${formatHours(group.halfHours)})` : "",
        restHours ? formatHours(restHours) : "",
    ].filter(Boolean).join(" + ")
}

/** One row on its own: its hours at its own session length. */
export const describeRowDays = (hours: number, setting: SessionSetting) =>
    describeDays({ days: daysOf(hours, setting.hoursPerSession), halfHours: setting.hoursPerSession / 2 })

const sameSetting = (a?: SessionSetting, b?: SessionSetting) =>
    a?.hoursPerSession === b?.hoursPerSession && a?.dayType === b?.dayType

/** The setting most of these rows share, and how many rows differ from it. */
export function commonSetting(rows: AllocationRow[], settings: SessionSettings): { setting?: SessionSetting; custom: number } {
    const counts = new Map<string, { setting?: SessionSetting; rows: number }>()
    for (const row of rows) {
        const setting = settingFor(settings, row)
        const id = setting ? `${setting.dayType}|${setting.hoursPerSession}` : ""
        const entry = counts.get(id) || { setting, rows: 0 }
        entry.rows += 1
        counts.set(id, entry)
    }
    const top = [...counts.values()].sort((a, b) => b.rows - a.rows)[0]
    if (!top) return { custom: 0 }
    return { setting: top.setting, custom: rows.filter((row) => !sameSetting(settingFor(settings, row), top.setting)).length }
}

/** What is typed in an hours box, or null when it is not a session length. */
export const parseSessionHours = (text: string): number | null => {
    const value = Number(text.trim())
    return text.trim() !== "" && Number.isFinite(value) && round2(value) > 0 && value <= MAX_SESSION_HOURS ? round2(value) : null
}
