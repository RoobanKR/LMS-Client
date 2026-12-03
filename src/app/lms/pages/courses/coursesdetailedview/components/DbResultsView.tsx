"use client"

// Results of one run on a real database (see dbCompiler.ts): every statement
// in the script gets its own block, like the mysql / psql / mongosh clients
// print them. Also the schema panel: the databases and tables the last run
// ended with.

import { useState } from "react"
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Clock, Database, Link2, Table as TableIcon, XCircle } from "lucide-react"
import type { DbChainInfo, DbEngine, DbRunResponse, DbSchema, DbStatementResult } from "./dbCompiler"
import { ENGINE_LABEL } from "./dbCompiler"

const listOf = (labels: string[]) =>
    labels.length <= 2 ? labels.join(" and ") : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`

/** A question that builds on the earlier ones: what ran before the script, and what didn't. */
function ChainNote({ chain }: { chain: DbChainInfo }) {
    return (
        <div className="space-y-1.5">
            {chain.replayed.length > 0 && (
                <p className="flex items-center gap-1.5 text-[11.5px] text-gray-500 dark:text-gray-400">
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    Continued from your answers to {listOf(chain.replayed)}.
                </p>
            )}
            {chain.failed.map((f, k) => (
                <div key={`f${k}`} className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 px-3 py-2 text-[12px] text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Your answer to {f.label} failed when it ran first, so what it should create is missing here.<br /><code className="font-mono">{f.error}</code></span>
                </div>
            ))}
            {chain.missing.length > 0 && (
                <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 px-3 py-2 text-[12px] text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>This question builds on {listOf(chain.missing)}. Run {chain.missing.length === 1 ? "that question" : "those questions"} first, then run this one again.</span>
                </div>
            )}
        </div>
    )
}

const ROWS_SHOWN = 100

function Cell({ v }: { v: string | number | null }) {
    if (v === null) return <span className="italic text-gray-400">NULL</span>
    return <>{String(v)}</>
}

function StatementBlock({ r, index }: { r: DbStatementResult; index: number }) {
    const [open, setOpen] = useState(true)
    const tone = r.kind === "error"
        ? "border-red-200 dark:border-red-900/60"
        : "border-gray-200 dark:border-gray-700"
    return (
        <div className={`rounded-lg border ${tone} bg-white dark:bg-gray-900 overflow-hidden`}>
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                className="w-full flex items-start gap-2 px-3 py-2 text-left bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
                {open ? <ChevronDown className="w-3.5 h-3.5 mt-0.5 shrink-0 text-gray-400" /> : <ChevronRight className="w-3.5 h-3.5 mt-0.5 shrink-0 text-gray-400" />}
                {r.kind === "error"
                    ? <XCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-red-500" />
                    : <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-500" />}
                <span className="text-[11px] text-gray-400 shrink-0 mt-px">#{index + 1}{r.line ? ` · line ${r.line}` : ""}</span>
                <code className="flex-1 min-w-0 text-[12px] text-gray-700 dark:text-gray-200 font-mono truncate">{r.statement || "(script)"}</code>
                {typeof r.durationMs === "number" && <span className="text-[11px] text-gray-400 shrink-0">{r.durationMs} ms</span>}
            </button>
            {open && (
                <div className="px-3 py-2 text-[12px]">
                    {r.kind === "error" && (
                        <pre className="whitespace-pre-wrap font-mono text-red-600 dark:text-red-400">{r.error}</pre>
                    )}
                    {r.kind === "rows" && (
                        <>
                            {(r.columns?.length ?? 0) > 0 && (r.rows?.length ?? 0) > 0 ? (
                                <div className="overflow-auto max-h-80 rounded border border-gray-200 dark:border-gray-700">
                                    <table className="min-w-full text-[12px] font-mono">
                                        <thead className="sticky top-0 bg-gray-100 dark:bg-gray-800">
                                            <tr>
                                                {r.columns!.map((c, k) => (
                                                    <th key={k} className="px-2 py-1 text-left font-semibold text-gray-700 dark:text-gray-200 border-b border-gray-200 dark:border-gray-700 whitespace-nowrap">{c}</th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {r.rows!.slice(0, ROWS_SHOWN).map((row, k) => (
                                                <tr key={k} className="odd:bg-white even:bg-gray-50 dark:odd:bg-gray-900 dark:even:bg-gray-800/40">
                                                    {row.map((v, j) => (
                                                        <td key={j} className="px-2 py-1 border-b border-gray-100 dark:border-gray-800 whitespace-nowrap text-gray-800 dark:text-gray-100"><Cell v={v} /></td>
                                                    ))}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : null}
                            <p className="mt-1.5 text-gray-500 dark:text-gray-400">
                                {r.message}
                                {(r.rowCount ?? 0) > ROWS_SHOWN && ` · first ${ROWS_SHOWN} shown`}
                                {r.truncated && " · large result cut short"}
                            </p>
                        </>
                    )}
                    {r.kind === "ok" && (
                        <pre className="whitespace-pre-wrap font-mono text-gray-700 dark:text-gray-200">{r.message}</pre>
                    )}
                    {(r.kind === "value" || r.kind === "output") && (
                        <>
                            {(r.output?.length ?? 0) > 0 && (
                                <pre className="whitespace-pre-wrap font-mono text-gray-700 dark:text-gray-200">{r.output!.join("\n")}</pre>
                            )}
                            {r.kind === "value" && (
                                <pre className="whitespace-pre-wrap font-mono text-gray-800 dark:text-gray-100 max-h-80 overflow-auto">{r.display}</pre>
                            )}
                            {r.kind === "value" && r.message && <p className="mt-1.5 text-gray-500 dark:text-gray-400">{r.message}</p>}
                        </>
                    )}
                </div>
            )}
        </div>
    )
}

/** Every statement's result, in order. */
export function DbResultsView({ result, engine, running }: { result: DbRunResponse | null; engine: DbEngine; running?: boolean }) {
    if (running) {
        return (
            <div className="flex items-center gap-2 p-4 text-sm text-gray-500">
                <span className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                Running on a fresh {ENGINE_LABEL[engine]} database…
            </div>
        )
    }
    if (!result) {
        return (
            <div className="p-4 text-sm text-gray-500 dark:text-gray-400">
                Press <b>Run</b>. Your script runs on a real {ENGINE_LABEL[engine]} database of your own. It starts empty
                (or with the question&apos;s tables), then what you ran for the earlier questions when this one builds on
                them, then your statements.
            </div>
        )
    }
    if (!result.ok) {
        return (
            <div className="m-3 flex gap-2 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 px-3 py-2 text-sm text-red-700 dark:text-red-300">
                <XCircle className="w-4 h-4 mt-0.5 shrink-0" /> {result.error}
            </div>
        )
    }
    return (
        <div className="p-3 space-y-2">
            {result.chain && <ChainNote chain={result.chain} />}
            {result.setupError && (
                <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 px-3 py-2 text-[12px] text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>The question&apos;s setup failed, so your script did not run. Please tell your trainer.<br /><code className="font-mono">{result.setupError}</code></span>
                </div>
            )}
            {result.results.map((r, k) => <StatementBlock key={k} r={r} index={k} />)}
            {result.stopped === "timeout" && (
                <p className="text-[12px] text-amber-700 dark:text-amber-400">The run was stopped because a statement took too long. Statements after it did not run.</p>
            )}
            {!result.setupError && result.results.length === 0 && (
                <p className="text-[12px] text-gray-500">The script had no statements to run.</p>
            )}
            {result.timing && (
                <p className="flex items-center gap-1 text-[11px] text-gray-400">
                    <Clock className="w-3 h-3" />
                    {ENGINE_LABEL[engine]} · ran in {result.timing.runMs} ms{result.timing.queueMs > 50 ? ` (waited ${result.timing.queueMs} ms for a free database)` : ""}
                </p>
            )}
        </div>
    )
}

/** Databases and tables (with columns) as the last run left them. */
export function DbSchemaPanel({ schema, engine, onPickTable }: { schema: DbSchema | null | undefined; engine: DbEngine; onPickTable?: (table: string, database: string) => void }) {
    const [closed, setClosed] = useState<Record<string, boolean>>({})
    const dbs = schema?.databases ?? []
    if (!dbs.length) {
        return <p className="px-3 py-2 text-[12px] text-gray-500 dark:text-gray-400">Run your script to see the tables.</p>
    }
    return (
        <div className="py-1 text-[12px]">
            {dbs.map((d) => (
                <div key={d.name}>
                    <div className="flex items-center gap-1.5 px-3 py-1 font-semibold text-gray-700 dark:text-gray-200">
                        <Database className="w-3.5 h-3.5 text-blue-500" />
                        <span className="truncate">{d.name}</span>
                        {schema?.current === d.name && <span className="text-[10px] font-normal text-gray-400">(connected)</span>}
                    </div>
                    {d.tables.length === 0 && <p className="pl-8 pr-3 py-0.5 text-gray-400">{engine === "mongodb" ? "no collections" : "no tables"}</p>}
                    {d.tables.map((t) => {
                        const key = `${d.name}.${t.name}`
                        const isClosed = closed[key] ?? true
                        return (
                            <div key={key}>
                                <div className="group flex items-center gap-1 pl-5 pr-3 py-0.5 hover:bg-gray-100 dark:hover:bg-gray-800">
                                    {t.columns?.length ? (
                                        <button type="button" onClick={() => setClosed((c) => ({ ...c, [key]: !isClosed }))} className="text-gray-400">
                                            {isClosed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                        </button>
                                    ) : <span className="w-3" />}
                                    <TableIcon className="w-3 h-3 text-gray-500" />
                                    <button
                                        type="button"
                                        title={onPickTable ? "Insert a query for this table" : undefined}
                                        onClick={() => onPickTable?.(t.name, d.name)}
                                        className="flex-1 min-w-0 truncate text-left text-gray-700 dark:text-gray-200"
                                    >
                                        {t.name}
                                    </button>
                                    {typeof t.count === "number" && <span className="text-[10px] text-gray-400">{t.count}</span>}
                                </div>
                                {!isClosed && t.columns?.map((c) => (
                                    <div key={c.name} className="flex items-center gap-2 pl-11 pr-3 py-px text-gray-600 dark:text-gray-300">
                                        <span className="truncate">{c.name}</span>
                                        <span className="ml-auto text-[10px] text-gray-400">{c.type}{c.key === "PRI" ? " · PK" : ""}</span>
                                    </div>
                                ))}
                            </div>
                        )
                    })}
                </div>
            ))}
        </div>
    )
}
