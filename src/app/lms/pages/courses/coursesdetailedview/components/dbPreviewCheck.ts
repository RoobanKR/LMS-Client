// Mock Preview (trainer): what Submit would say, without saving anything.
//
// The real Submit sends the script to the server, which runs it and the
// trainer's solution on fresh databases (lms-dbcompiler /grade) and compares
// them. The preview runs both through the ordinary /api/db/run and compares
// them here with the same rules as lms-dbcompiler/src/grade.js:
//   - column names are ignored, values are compared (numbers by value)
//   - row order matters only when the solution's query has ORDER BY
//     (MongoDB: .sort( … ) or a $sort stage)
// A task that only creates or changes data is compared on the tables it
// leaves; /run does not return those, so the preview says so instead.

import { runDbScript, type DbEngine, type DbRunContext, type DbRunResponse, type DbStatementResult } from './dbCompiler'

export type PreviewVerdict = { match: boolean | null; reason: string }

/** The trainer's answer query of a question ('' when there is none). */
export function solutionOf(question: any): string {
    const s = question?.solutionCode ?? question?.solution
    if (typeof s === 'string') return s
    if (s && typeof s.code === 'string') return s.code
    return ''
}

const asNumber = (v: unknown): number | null => {
    if (typeof v === 'number') return v
    if (typeof v === 'string' && v.trim() !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(v.trim())) return Number(v)
    return null
}
const norm = (v: unknown) => {
    if (v === null || v === undefined) return null
    const n = asNumber(v)
    return n !== null ? Number(n.toPrecision(12)) : String(v)
}
const rowKey = (row: unknown[]) => JSON.stringify(row.map(norm))
const lastOf = (run: DbRunResponse, kind: DbStatementResult['kind']) => {
    const list = (run.results || []).filter((r) => r.kind === kind)
    return list[list.length - 1] || null
}
const mongoKey = (v: unknown) =>
    JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && Object.keys(x).length === 1 && '$oid' in x ? '<ObjectId>' : x))

function compareRows(got: DbStatementResult, want: DbStatementResult, ordered: boolean): string | null {
    const gc = got.columns?.length ?? 0, wc = want.columns?.length ?? 0
    if (gc !== wc) return `Expected ${wc} column${wc === 1 ? '' : 's'}, your query returns ${gc}.`
    const gr = got.rowCount ?? got.rows?.length ?? 0, wr = want.rowCount ?? want.rows?.length ?? 0
    if (gr !== wr) return `Expected ${wr} row${wr === 1 ? '' : 's'}, your query returns ${gr}.`
    const a = (got.rows || []).map(rowKey)
    const b = (want.rows || []).map(rowKey)
    if (!ordered) { a.sort(); b.sort() }
    for (let k = 0; k < b.length; k++) {
        if (a[k] !== b[k]) return ordered ? `Row ${k + 1} is different. Check the values and the order.` : 'The rows are different from the expected result.'
    }
    return null
}

const STATE_ONLY = 'This question is checked on the tables your script leaves. The real Submit checks that on the server; the preview cannot.'

function compareMongo(student: DbRunResponse, expected: DbRunResponse): string | null | undefined {
    const want = lastOf(expected, 'value')
    if (!want) return undefined
    const got = lastOf(student, 'value')
    if (!got) return 'Your script does not return a result.'
    const ordered = /\.sort\s*\(|\$sort\b/.test(want.statement || '')
    if (Array.isArray(want.value)) {
        if (!Array.isArray(got.value)) return 'Expected a list of documents.'
        if (got.value.length !== want.value.length) return `Expected ${want.value.length} document${want.value.length === 1 ? '' : 's'}, your script returns ${got.value.length}.`
        const a = got.value.map(mongoKey)
        const b = want.value.map(mongoKey)
        if (!ordered) { a.sort(); b.sort() }
        return a.every((x, k) => x === b[k]) ? null : 'The documents are different from the expected result.'
    }
    return mongoKey(got.value) === mongoKey(want.value) ? null : 'The result is different from the expected result.'
}

/** Runs the script and the solution (same setup and start) and compares them. */
export async function previewCheck({ engine, script, solution, setup, context }: {
    engine: DbEngine; script: string; solution: string; setup?: string | null; context?: DbRunContext | null
}): Promise<{ student: DbRunResponse; verdict: PreviewVerdict }> {
    if (!solution.trim()) {
        const student = await runDbScript({ engine, script, setup, context })
        return { student, verdict: { match: null, reason: 'This question has no answer query, so Submit only saves the script (the trainer marks it).' } }
    }
    const [student, expected] = await Promise.all([
        runDbScript({ engine, script, setup, context }),
        runDbScript({ engine, script: solution, setup, context }),
    ])
    if (!student.ok) return { student, verdict: { match: false, reason: student.error || 'The script could not run.' } }
    if (!expected.ok) return { student, verdict: { match: null, reason: `Could not run the answer query: ${expected.error || 'unknown error'}` } }
    if (expected.setupError) return { student, verdict: { match: null, reason: `The question's setup failed: ${expected.setupError}` } }
    const solutionError = (expected.results || []).find((r) => r.kind === 'error')
    if (solutionError) return { student, verdict: { match: null, reason: `The answer query itself fails: ${solutionError.error}` } }
    if (student.setupError) return { student, verdict: { match: false, reason: `The question's setup failed: ${student.setupError}` } }

    let diff: string | null | undefined
    if (engine === 'mongodb') diff = compareMongo(student, expected)
    else {
        const want = lastOf(expected, 'rows')
        if (want) {
            const got = lastOf(student, 'rows')
            diff = got ? compareRows(got, want, /\border\s+by\b/i.test(want.statement || '')) : 'Your script does not return any rows.'
        }
    }
    if (diff === undefined) {
        const failed = (student.results || []).find((r) => r.kind === 'error')
        return { student, verdict: failed ? { match: false, reason: failed.error || 'A statement failed.' } : { match: null, reason: STATE_ONLY } }
    }
    return { student, verdict: diff ? { match: false, reason: diff } : { match: true, reason: 'Your result matches the expected result.' } }
}
