"use client"

// Practice window, Database: write SQL (or MongoDB), press Run, read the
// result. Every Run starts on a fresh database: the question's own tables,
// then what the student wrote.
import React, { useEffect, useState } from "react"
import {
  ENGINE_LABEL, editorLanguageOf, emptySchema, engineForExercise, placeholderOf, runDbScript, schemaProbe,
  type DbRunResponse, type DbSchema,
} from "../dbCompiler"
import { DbResultsView, DbSchemaPanel } from "../DbResultsView"
import { CodeBox, RunBar, useDraft, type PracticePaneProps } from "./practiceShared"

// The server takes one run per student at a time (the look at the question's
// tables is one too), so this window sends them one after another.
let turn: Promise<unknown> = Promise.resolve()
const runInTurn = (job: Parameters<typeof runDbScript>[0]): Promise<DbRunResponse> => {
  const mine = turn.then(() => runDbScript(job))
  turn = mine
  return mine
}

export default function PracticeDb({ exercise, question, onRun }: PracticePaneProps) {
  const engine = engineForExercise({ selectedLanguages: exercise.languages }, question)
  const setup = String(question?.setupScript || "").trim()
  const key = `${exercise._id}:${question?._id}`
  const [script, setScript] = useDraft(key, typeof question?.starterCode === "string" ? question.starterCode : "")
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<DbRunResponse | null>(null)
  const [note, setNote] = useState("")
  // The question's own tables are there to read before the first Run
  const [schema, setSchema] = useState<DbSchema | null>(() => (setup ? null : emptySchema()))
  const [looking, setLooking] = useState(!!setup)
  const [view, setView] = useState<"result" | "tables">(setup ? "tables" : "result")

  useEffect(() => {
    if (!setup) return
    let gone = false
    runInTurn({ engine, script: schemaProbe(engine), setup }).then(r => {
      if (gone) return
      setLooking(false)
      if (r.ok && r.schema) setSchema(s => s ?? r.schema!)
    })
    return () => { gone = true }
  }, [engine, setup])

  const runScript = async () => {
    setView("result")
    if (!script.trim()) { setNote("Write your query first, then press Run."); return }
    setNote("")
    onRun(engine)
    setRunning(true)
    const r = await runInTurn({ engine, script, setup })
    setResult(r)
    if (r.schema) setSchema(r.schema)
    setRunning(false)
  }

  return (
    <div className="sx-work">
      <RunBar running={running} onRun={runScript}>
        <span className="sx-bar-label">{ENGINE_LABEL[engine]}</span>
      </RunBar>
      <CodeBox path={key} language={editorLanguageOf(engine)} value={script} onChange={setScript} placeholder={placeholderOf(engine).trimEnd()} />
      <div className="sx-out">
        <div className="sx-out-head" role="tablist" aria-label="Output">
          {([["result", "Result"], ["tables", engine === "mongodb" ? "Collections" : "Tables"]] as const).map(([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className="sx-tab" onClick={() => setView(v)}>{label}</button>
          ))}
        </div>
        <div className="sx-out-body sx-scroll">
          {view === "tables" ? (
            looking ? <p className="sx-empty">Loading the tables…</p> : <DbSchemaPanel schema={schema} engine={engine} />
          ) : running || (result && !note) ? (
            <DbResultsView result={result} engine={engine} running={running} />
          ) : (
            <p className="sx-empty">{note || "Press Run to see the result here."}</p>
          )}
        </div>
      </div>
    </div>
  )
}
