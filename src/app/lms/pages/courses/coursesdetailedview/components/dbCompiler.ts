// Database exercises on real engines: MySQL, PostgreSQL and MongoDB.
//
// The student's script goes to the LMS server (POST /api/db/run), which hands
// it to lms-dbcompiler. Every Run gets a fresh database of its own: the
// question's setup script (none: an empty database) and then the script. The
// database is wiped right after, so two students can use the same names
// without ever seeing each other, and running the same script twice never
// says "already exists". A question that builds on the earlier ones first
// replays the student's own work on them (server-side, see dbChain.js), so
// Q2 sees the schema Q1 created.
//
// This replaces the old in-browser SQL emulator (EnhancedDatabaseManager).

import { API_ORIGIN } from '@/lib/apiBase'
import { getToken } from '@/lib/session'

export type DbEngine = 'mysql' | 'postgresql' | 'mongodb'

export interface DbStatementResult {
    statement: string
    line: number
    durationMs?: number
    /** rows: a result table · ok: a status message · value/output: MongoDB · error */
    kind: 'rows' | 'ok' | 'error' | 'value' | 'output'
    columns?: string[]
    rows?: (string | number | null)[][]
    rowCount?: number
    truncated?: boolean
    affectedRows?: number
    insertId?: number
    message?: string
    error?: string
    value?: unknown
    /** MongoDB value printed the way mongosh shows it. */
    display?: string
    output?: string[]
}

export interface DbSchemaColumn { name: string; type?: string; key?: string }
export interface DbSchemaTable { name: string; columns?: DbSchemaColumn[]; count?: number | null }
export interface DbSchema { current?: string; databases: { name: string; tables: DbSchemaTable[] }[] }

export interface DbRunResponse {
    ok: boolean
    engine?: DbEngine
    setupError?: string | null
    results: DbStatementResult[]
    stopped?: 'timeout' | 'syntax' | 'limit' | 'connection' | 'output' | 'error' | null
    schema?: DbSchema | null
    database?: string | null
    timing?: { queueMs: number; runMs: number }
    error?: string
    /** A question that builds on the earlier ones: which of the student's own
     *  earlier answers ran first, which of them failed, which are not saved yet. */
    chain?: DbChainInfo | null
}

export interface DbChainInfo {
    replayed: string[]
    failed: { label: string; error: string }[]
    missing: string[]
}

/** Where a question sits, so the server can continue from the student's own
 *  earlier answers in the same exercise (questions that build on each other). */
export interface DbRunContext {
    courseId?: string
    exerciseId?: string
    questionId?: string
    nodeId?: string
    nodeType?: string
    category?: string
    subcategory?: string
    /** The student's last run of each earlier question, by question id (see earlierRuns). */
    earlier?: Record<string, string>
}

const fullContext = (c?: DbRunContext | null): c is DbRunContext & { courseId: string; exerciseId: string; questionId: string } =>
    !!c && !!(c.courseId && c.exerciseId && c.questionId && c.nodeId && c.nodeType && c.category)

// The last script a student ran for each question, kept in this browser, so
// running Q1 is enough for Q2 to continue from it (a submission is not needed).
const runKey = (c: DbRunContext, questionId: string) => `lms_dbrun:${c.courseId}:${c.exerciseId}:${questionId}`

/** Remember the script this question just ran, for the questions after it. */
export function rememberRun(context: DbRunContext | null | undefined, script: string): void {
    if (!fullContext(context) || !script.trim()) return
    try { localStorage.setItem(runKey(context, context.questionId), script) } catch { /* storage off: submissions still carry over */ }
}

/** The remembered last runs of these (earlier) questions, by question id. */
export function earlierRuns(context: DbRunContext | null | undefined, questionIds: (string | undefined)[]): Record<string, string> {
    const out: Record<string, string> = {}
    if (!context?.courseId || !context.exerciseId) return out
    for (const id of questionIds) {
        if (!id) continue
        try {
            const script = localStorage.getItem(runKey(context, id))
            if (script && script.trim()) out[id] = script
        } catch { /* storage off */ }
    }
    return out
}

const NAMES: Record<string, DbEngine> = {
    sql: 'mysql', mysql: 'mysql', mariadb: 'mysql',
    postgresql: 'postgresql', postgres: 'postgresql', pg: 'postgresql', psql: 'postgresql',
    mongodb: 'mongodb', mongo: 'mongodb', mongosh: 'mongodb',
}

/** The first recognisable engine among the candidates (strings or arrays of strings). */
export function dbEngineOf(...candidates: unknown[]): DbEngine | null {
    const flat = (v: unknown): unknown[] => (Array.isArray(v) ? v.flatMap(flat) : [v])
    for (const c of candidates.flatMap(flat)) {
        const e = NAMES[String(c ?? '').trim().toLowerCase()]
        if (e) return e
    }
    return null
}

/** The engine a database question runs on: its own, else the exercise's languages, else MySQL. */
export function engineForExercise(exercise: any, question?: any): DbEngine {
    return dbEngineOf(
        question?.databaseType,
        exercise?.programmingSettings?.selectedLanguages,
        exercise?.exerciseInformation?.selectedLanguages,
        exercise?.selectedLanguages,
    ) || 'mysql'
}

export const ENGINE_LABEL: Record<DbEngine, string> = { mysql: 'MySQL', postgresql: 'PostgreSQL', mongodb: 'MongoDB' }
/** Monaco language id for the editor. */
export const editorLanguageOf = (e: DbEngine) => (e === 'mongodb' ? 'javascript' : 'sql')
/** Submitted file name extension and file language. */
export const fileExtensionOf = (e: DbEngine) => (e === 'mongodb' ? 'js' : 'sql')
export const fileLanguageOf = (e: DbEngine) => (e === 'mongodb' ? 'mongodb' : 'sql')
/** A cheap script that only shows the setup's tables (before the first Run). */
export const schemaProbe = (e: DbEngine) => (e === 'mongodb' ? 'db.getName()' : 'SELECT 1')
/** Placeholder text for an empty editor. */
export const placeholderOf = (e: DbEngine) =>
    e === 'mongodb'
        ? '// Write MongoDB shell commands, e.g.\n// db.employees.find({ salary: { $gt: 50000 } })\n'
        : e === 'postgresql'
            ? '-- Write PostgreSQL, e.g.\n-- SELECT first_name, salary FROM employees ORDER BY salary DESC;\n'
            : '-- Write MySQL, e.g.\n-- SELECT first_name, salary FROM employees ORDER BY salary DESC;\n'

function authHeaders(): Record<string, string> {
    const token = getToken()
    return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }
}

/**
 * Runs a script on a fresh database. `setup` is the question's own setup
 * script; without one the database starts empty. With a student's `context`,
 * a question that builds on the earlier ones first replays the student's own
 * work on them (server-side), so Q2 sees Q1's schema.
 */
export async function runDbScript({ engine, script, setup, context }: {
    engine: DbEngine; script: string; setup?: string | null; context?: DbRunContext | null
}): Promise<DbRunResponse> {
    try {
        const res = await fetch(`${API_ORIGIN}/api/db/run`, {
            method: 'POST',
            headers: authHeaders(),
            body: JSON.stringify({
                engine, script,
                ...(setup && setup.trim() ? { setup } : {}),
                ...(fullContext(context) ? { context } : {}),
            }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) {
            return { ok: false, results: [], error: data.error || `Could not run the query (HTTP ${res.status}).` }
        }
        return { ...data, ok: true, results: Array.isArray(data.results) ? data.results : [] }
    } catch {
        return { ok: false, results: [], error: 'Could not reach the server. Check your connection and try again.' }
    }
}

/**
 * "Database starts from" (Exercise Settings): the earlier exercise whose end
 * state this exercise's questions start on — its start, then the trainer's
 * answer query for each of its questions (server services/dbChain.js).
 */
export type DbStartsFrom = { exerciseId: string; nodeId?: string | null; nodeType?: string | null; exerciseName?: string }

/** One database exercise of the course, as the "Database starts from" picker lists it. */
export type DbExerciseOption = {
    exerciseId: string; code: string; name: string
    nodeId: string; nodeType: string; nodeTitle: string; category: string; subcategory: string
    engines: string[]; questions: number; withSolution: number; startsFrom: DbStartsFrom | null
}

/** The course's database exercises (`nodeId` = any node of the course). */
export async function fetchDbExercises(nodeId: string): Promise<{ ok: boolean; exercises: DbExerciseOption[]; error?: string }> {
    try {
        const res = await fetch(`${API_ORIGIN}/api/db/exercises?nodeId=${encodeURIComponent(nodeId)}`, { headers: authHeaders() })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) return { ok: false, exercises: [], error: data.error || `Could not load the database exercises (HTTP ${res.status}).` }
        return { ok: true, exercises: Array.isArray(data.exercises) ? data.exercises : [] }
    } catch {
        return { ok: false, exercises: [], error: 'Could not reach the server.' }
    }
}

/** What an exercise's questions start on: its "Database starts from" choice, built (script '' = empty). */
export type DbStartInfo = { ok: boolean; startsFrom: DbStartsFrom | null; script: string; from: string[]; missing: string[]; error?: string | null }

export async function fetchDbStart({ nodeId, exerciseId, engine }: { nodeId: string; exerciseId: string; engine: DbEngine }): Promise<DbStartInfo> {
    const none = (error?: string): DbStartInfo => ({ ok: false, startsFrom: null, script: '', from: [], missing: [], error })
    try {
        const res = await fetch(`${API_ORIGIN}/api/db/start`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ nodeId, exerciseId, engine }) })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) return none(data.error || `Could not build the starting database (HTTP ${res.status}).`)
        return {
            ok: true,
            startsFrom: data.startsFrom || null,
            script: typeof data.script === 'string' ? data.script : '',
            from: Array.isArray(data.from) ? data.from : [],
            missing: Array.isArray(data.missing) ? data.missing : [],
            error: data.error || null,
        }
    } catch {
        return none('Could not reach the server.')
    }
}

/** The sample company database's setup script for an engine (for trainers). */
export async function fetchSampleSetup(engine: DbEngine): Promise<string> {
    try {
        const res = await fetch(`${API_ORIGIN}/api/db/sample?engine=${engine}`, { headers: authHeaders() })
        const data = await res.json().catch(() => ({}))
        return typeof data.setup === 'string' ? data.setup : ''
    } catch {
        return ''
    }
}

/**
 * What a question without its own setup starts with — an empty database
 * (the runner's default, "practice") — so the schema panel shows it without
 * a run, and then only what the student creates.
 */
export function emptySchema(): DbSchema {
    return { current: 'practice', databases: [{ name: 'practice', tables: [] }] }
}

/** One line for a toast: how the run went. */
export function summarizeRun(r: DbRunResponse): { ok: boolean; text: string } {
    if (!r.ok) return { ok: false, text: r.error || 'The query could not run.' }
    if (r.setupError) return { ok: false, text: "The question's setup failed. Please tell your trainer." }
    const errors = r.results.filter((x) => x.kind === 'error').length
    if (r.stopped === 'timeout') return { ok: false, text: 'Stopped: a statement took too long.' }
    if (errors) return { ok: false, text: `${errors} statement${errors === 1 ? '' : 's'} failed` }
    const last = [...r.results].reverse().find((x) => x.kind === 'rows' || x.kind === 'value')
    if (last && last.kind === 'rows') return { ok: true, text: last.message || `${last.rowCount ?? 0} rows` }
    return { ok: true, text: `${r.results.length} statement${r.results.length === 1 ? '' : 's'} ran` }
}

/**
 * Sample query / expected result are optional on a question. They are stored
 * as a string or as editor blocks (an empty form still saves one blank text
 * block), so "is there anything to show" needs more than a truthy check.
 */
export function hasContent(value: unknown): boolean {
    if (typeof value === 'string') return value.trim().length > 0
    if (Array.isArray(value)) {
        return value.some((b: any) => {
            if (!b) return false
            if (typeof b === 'string') return b.trim().length > 0
            if (b.type === 'image') return !!b.url
            return typeof b.value === 'string' ? b.value.trim().length > 0 : !!b.value
        })
    }
    if (value && typeof value === 'object') return hasContent((value as any).text ?? (value as any).value)
    return false
}
