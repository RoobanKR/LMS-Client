// Upload document: a course-structure Excel → the selected phase's modules,
// topics, I Do / We Do / You Do hours and levels, saved through the same APIs
// the Add dialogs use.
//
// One sheet per module, laid out like the trainers' course-structure
// template:
//   Title
//   Module | Topic | [Action] | Learning Level | Teaching Learning Elements … | Trainer Name
//                                      I Do  | We Do             | You Do
//                             Lecture Hours | Hands-On Training | Self Study & Practice | Assessment
//   <module name> | topic | level | hours …     (module name on the first row, merged down)
//                 | topic | level | hours …
//                 | Heading (no level, no hours) — "BackEnd-FASTAPI"
//                 | Total Hours | … | sums       ← stop; its numbers check the rows above
//   Module Summary …                             ← ignored
//
// Hours land in the course's own activity columns (never added or renamed):
// I Do → the course's I Do activity (e.g. "Learning Resources"), We Do → its
// We Do activity ("practical"), You Do → its You Do activity ("Practice").
// Assessment hours go to an activity named like "Assessment" when the course
// has one, and are reported as skipped otherwise.

import { formatLevels } from "./constants"

export type Hours = { iDo: number; weDo: number; youDo: number; assessment: number }
export type ImportTopic = {
    title: string
    description: string
    /** Canonical level ("Basic", "Easy & Medium" …) or "" when the sheet has none. */
    level: string
    levelRaw: string
    hours: Hours
    /** A Topic row with no level and no hours: a heading inside the module. */
    heading: boolean
}
export type ImportModule = {
    sheet: string
    title: string
    /** The sheet had no module name, so the sheet's name is used. */
    titleFromSheet: boolean
    topics: ImportTopic[]
    /** Hours written on the module's own row (no topic) — not imported. */
    moduleRowHours: Hours
    sum: Hours
    excelTotal: Hours | null
    totalsMatch: boolean | null
}
export type ParsedWorkbook = { modules: ImportModule[]; skippedSheets: string[] }

type PedagogyKey = "iDo" | "weDo" | "youDo"
export type ActivityMap = {
    iDo?: string
    weDo?: string
    youDo?: string
    assessment?: { type: PedagogyKey; activity: string }
}
export type HierarchyMode = "module-topic" | "module-submodule-topic"

const text = (v: unknown) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim())
const num = (v: unknown) => {
    const n = typeof v === "number" ? v : parseFloat(text(v))
    return Number.isFinite(n) ? n : 0
}
const zero = (): Hours => ({ iDo: 0, weDo: 0, youDo: 0, assessment: 0 })
export const hasHours = (h: Hours) => !!(h.iDo || h.weDo || h.youDo || h.assessment)
const add = (a: Hours, b: Hours) => {
    a.iDo += b.iDo; a.weDo += b.weDo; a.youDo += b.youDo; a.assessment += b.assessment
}
const same = (a: Hours, b: Hours) =>
    (["iDo", "weDo", "youDo", "assessment"] as const).every((k) => Math.abs(a[k] - b[k]) < 0.001)

// Learning levels as trainers type them, typos included.
const LEVEL_WORDS: Record<string, string> = {
    basic: "Basic", beginner: "Basic", easy: "Easy",
    medium: "Medium", meduim: "Medium", medim: "Medium", intermediate: "Medium",
    hard: "Hard", advanced: "Hard",
}
export function normalizeLevel(raw: string): string {
    const words = text(raw).toLowerCase().split(/\s*(?:&|,|\/|\band\b)\s*/)
    const levels = words.map((w) => LEVEL_WORDS[w.trim()]).filter(Boolean) as string[]
    return levels.length ? formatLevels(levels) : ""
}

type Columns = { module: number; topic: number; action: number; level: number; hours: Partial<Record<keyof Hours, number>>; dataStart: number }

// The header row has "Module" and "Topic"; the hour columns are named on the
// rows just below it ("I Do" / "Lecture Hours", …).
function findColumns(rows: unknown[][]): Columns | null {
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
        const cells = (rows[r] || []).map((c) => text(c).toLowerCase())
        const module = cells.findIndex((c) => c === "module" || c === "modules" || c === "module name")
        const topic = cells.findIndex((c) => c === "topic" || c === "topics" || c === "topic name")
        if (module < 0 || topic < 0) continue
        const action = cells.findIndex((c) => c === "action" || c === "actions")
        const level = cells.findIndex((c) => c.includes("level"))
        const hours: Columns["hours"] = {}
        let last = r
        const rules: [keyof Hours, RegExp][] = [
            ["iDo", /^i\s*do\b|lecture/],
            ["weDo", /^we\s*do\b|hands?[\s-]*on/],
            ["youDo", /^you\s*do\b|self[\s-]*study/],
            ["assessment", /assess/],
        ]
        for (let k = r; k <= Math.min(r + 3, rows.length - 1); k++) {
            (rows[k] || []).forEach((c, i) => {
                const t = text(c).toLowerCase()
                if (!t) return
                for (const [key, re] of rules) {
                    if (hours[key] === undefined && re.test(t)) { hours[key] = i; last = Math.max(last, k) }
                }
            })
        }
        if (hours.iDo === undefined && hours.weDo === undefined && hours.youDo === undefined) return null
        return { module, topic, action, level, hours, dataStart: last + 1 }
    }
    return null
}

function readSheet(name: string, rows: unknown[][]): ImportModule | null {
    const cols = findColumns(rows)
    if (!cols) return null
    const hoursOf = (row: unknown[]): Hours => ({
        iDo: cols.hours.iDo !== undefined ? num(row[cols.hours.iDo]) : 0,
        weDo: cols.hours.weDo !== undefined ? num(row[cols.hours.weDo]) : 0,
        youDo: cols.hours.youDo !== undefined ? num(row[cols.hours.youDo]) : 0,
        assessment: cols.hours.assessment !== undefined ? num(row[cols.hours.assessment]) : 0,
    })
    let title = ""
    const topics: ImportTopic[] = []
    const moduleRowHours = zero()
    const sum = zero()
    let excelTotal: Hours | null = null
    for (let r = cols.dataStart; r < rows.length; r++) {
        const row = rows[r] || []
        const topicText = text(row[cols.topic])
        if (/^total\s*hours?$/i.test(topicText) || /^total\s*hours?$/i.test(text(row[cols.module]))) {
            excelTotal = hoursOf(row)
            break
        }
        if (/^module\s*summary$/i.test(topicText)) break
        if (!title && text(row[cols.module])) title = text(row[cols.module])
        const hours = hoursOf(row)
        add(sum, hours)
        if (!topicText) {
            add(moduleRowHours, hours)
            continue
        }
        const levelRaw = cols.level >= 0 ? text(row[cols.level]) : ""
        topics.push({
            title: topicText,
            description: cols.action >= 0 ? text(row[cols.action]) : "",
            level: normalizeLevel(levelRaw),
            levelRaw,
            hours,
            heading: !hasHours(hours) && !levelRaw,
        })
    }
    if (!topics.length) return null
    return {
        sheet: name,
        title: title || name.trim(),
        titleFromSheet: !title,
        topics,
        moduleRowHours,
        sum,
        excelTotal,
        totalsMatch: excelTotal ? same(sum, excelTotal) : null,
    }
}

/**
 * Every sheet laid out like the template becomes one module, in sheet order.
 * SheetJS is loaded only here, when a file is picked, so it stays out of the
 * page's own bundle.
 */
export async function parseStructureWorkbook(data: ArrayBuffer): Promise<ParsedWorkbook> {
    const XLSX = await import("xlsx")
    const wb = XLSX.read(data, { type: "array" })
    const modules: ImportModule[] = []
    const skippedSheets: string[] = []
    for (const name of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: null, blankrows: true })
        const mod = readSheet(name, rows)
        if (mod) modules.push(mod)
        else skippedSheets.push(name)
    }
    return { modules, skippedSheets }
}

/** Which of the course's activity columns each Excel hour column goes to. */
export function activityMapFor(course: any): ActivityMap {
    const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => text(x)).filter(Boolean) : [])
    const I = list(course?.I_Do), W = list(course?.We_Do), Y = list(course?.You_Do)
    const isAssessment = (a: string) => /assess|test|quiz|exam/i.test(a)
    const pick = (names: string[], prefer: RegExp) =>
        names.find((a) => prefer.test(a) && !isAssessment(a)) || names.find((a) => !isAssessment(a))
    let assessment: ActivityMap["assessment"]
    for (const [type, names] of [["youDo", Y], ["weDo", W], ["iDo", I]] as [PedagogyKey, string[]][]) {
        const a = names.find(isAssessment)
        if (a) { assessment = { type, activity: a }; break }
    }
    return {
        iDo: pick(I, /lecture|learning|resource|theory|concept/i),
        weDo: pick(W, /practical|hands|lab|practice|demo/i),
        youDo: pick(Y, /practice|self|study|assignment|exercise/i),
        assessment,
    }
}

/** null = the course's levels are not ones the import can fill. */
export function hierarchyModeOf(course: any): HierarchyMode | null {
    const levels = new Set<string>((course?.courseHierarchy || []).map((l: string) => String(l).toLowerCase().replace(/[\s_-]+/g, "")))
    if (!levels.has("module") || !levels.has("topic") || levels.has("subtopic")) return null
    return levels.has("submodule") ? "module-submodule-topic" : "module-topic"
}

export type PedagogyEntry = {
    module: string[]; subModule: string[]; topic: string[]; subTopic: string[]
    iDo: { type: string; duration: number }[]; weDo: { type: string; duration: number }[]; youDo: { type: string; duration: number }[]
}
export type LevelEntry = { module: string[]; subModule: string[]; topic: string[]; subTopic: string[]; level: string }

export type ImportDeps = {
    createModule: (data: Record<string, unknown>) => Promise<string>
    createSubModule: (data: Record<string, unknown>) => Promise<string>
    createTopic: (data: Record<string, unknown>) => Promise<string>
    saveHours: (entries: PedagogyEntry[]) => Promise<void>
    saveLevels: (entries: LevelEntry[]) => Promise<void>
    onProgress?: (done: number, total: number, label: string) => void
}
export type ImportResult = { modules: number; subModules: number; topics: number; hourRows: number; levelRows: number; error?: string }

const EMPTY_SKILLS = { coreProgram: [], frontend: [], database: [] }

function hourEntry(ids: { module: string; subModule?: string; topic: string }, h: Hours, map: ActivityMap): PedagogyEntry | null {
    const e: PedagogyEntry = {
        module: [ids.module], subModule: ids.subModule ? [ids.subModule] : [], topic: [ids.topic], subTopic: [],
        iDo: [], weDo: [], youDo: [],
    }
    if (h.iDo && map.iDo) e.iDo.push({ type: map.iDo, duration: h.iDo })
    if (h.weDo && map.weDo) e.weDo.push({ type: map.weDo, duration: h.weDo })
    if (h.youDo && map.youDo) e.youDo.push({ type: map.youDo, duration: h.youDo })
    if (h.assessment && map.assessment) e[map.assessment.type].push({ type: map.assessment.activity, duration: h.assessment })
    return e.iDo.length || e.weDo.length || e.youDo.length ? e : null
}

/**
 * Creates the modules (and sub modules) and topics one by one, in sheet
 * order, then saves all hours and all levels once. If a create fails, the
 * import stops there; the hours and levels of everything already created are
 * still saved so each created row is complete, and `error` says where it
 * stopped.
 */
export async function runStructureImport(
    modules: ImportModule[],
    opts: { courseId: string; phase: string; startIndex: number; mode: HierarchyMode; activities: ActivityMap },
    deps: ImportDeps,
): Promise<ImportResult> {
    const result: ImportResult = { modules: 0, subModules: 0, topics: 0, hourRows: 0, levelRows: 0 }
    const hours: PedagogyEntry[] = []
    const levels: LevelEntry[] = []
    const subMode = opts.mode === "module-submodule-topic"
    const total = modules.reduce((n, m) => n + 1 + m.topics.filter((t) => !subMode || !t.heading).length
        + (subMode ? Math.max(1, m.topics.filter((t) => t.heading).length) : 0), 0)
    let done = 0
    const step = (label: string) => deps.onProgress?.(++done, total, label)
    try {
        for (const [i, m] of modules.entries()) {
            const moduleId = await deps.createModule({
                courses: opts.courseId, phase: opts.phase, institution: "",
                title: m.title, description: "", duration: 0, level: "Easy", index: opts.startIndex + i,
                testConfiguration: EMPTY_SKILLS,
            })
            result.modules++
            step(`Module ${m.title}`)
            let subModuleId: string | undefined
            let subIndex = 0
            let topicIndex = 0
            for (const t of m.topics) {
                if (subMode && t.heading) {
                    subModuleId = await deps.createSubModule({
                        courses: opts.courseId, moduleId, title: t.title, description: "", duration: 0, level: "Easy",
                        index: subIndex++, testConfiguration: EMPTY_SKILLS,
                    })
                    result.subModules++
                    topicIndex = 0
                    step(`Sub module ${t.title}`)
                    continue
                }
                if (subMode && !subModuleId) {
                    // Topics before the first heading get a sub module named after the module.
                    subModuleId = await deps.createSubModule({
                        courses: opts.courseId, moduleId, title: m.title, description: "", duration: 0, level: "Easy",
                        index: subIndex++, testConfiguration: EMPTY_SKILLS,
                    })
                    result.subModules++
                    step(`Sub module ${m.title}`)
                }
                const parent = subMode ? subModuleId! : moduleId
                const topicId = await deps.createTopic({
                    courses: opts.courseId, moduleId, subModuleId: parent,
                    title: t.title, description: t.description, duration: 0, level: t.level || "Easy",
                    index: topicIndex++, testConfiguration: EMPTY_SKILLS,
                })
                result.topics++
                step(`Topic ${t.title}`)
                const ids = { module: moduleId, subModule: subMode ? subModuleId : undefined, topic: topicId }
                const e = hourEntry(ids, t.hours, opts.activities)
                if (e) hours.push(e)
                if (t.level) levels.push({ module: [moduleId], subModule: subMode ? [subModuleId!] : [], topic: [topicId], subTopic: [], level: t.level })
            }
        }
    } catch (err: any) {
        result.error = err?.response?.data?.message?.[0]?.value || err?.message || String(err)
    }
    try {
        if (hours.length) { await deps.saveHours(hours); result.hourRows = hours.length }
        if (levels.length) { await deps.saveLevels(levels); result.levelRows = levels.length }
    } catch (err: any) {
        const msg = err?.response?.data?.message?.[0]?.value || err?.message || String(err)
        result.error = result.error ? `${result.error}; ${msg}` : `Hours or levels not saved: ${msg}`
    }
    return result
}
