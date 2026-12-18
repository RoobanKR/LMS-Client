"use client"

// One program run for the practice window: what the program prints, the input
// it waits for, and Stop. Runs where the We Do editor runs its Run button —
// Python in the browser, the other languages on the live compiler, and a
// function question (no main to start) on the judge, called once with each
// example's input. Nothing is stored and nothing is marked.
import { useCallback, useEffect, useRef, useState } from "react"
import { startLiveSession, liveStartErrorText, type LiveLanguage, type LiveSession } from "../lib/liveCompilerSession"
import { functionRunPlan, runFunctionPlan } from "@/lib/functionRun"
import { LANGUAGE_CONFIG, type SupportedLanguage } from "@/lib/codeLanguages"
import {
  runInteractivePython, type InteractiveHandle,
} from "@/app/lms/pages/courses/reviewSubmission/components/rerun/pyodideRunner"
import type { TermLine } from "../multi-file/RunTerminal"
import { uid } from "../multi-file/types"

type Kind = TermLine["kind"]

// The program's own text flows on as one console (a prompt and its answer
// share a line); pieces of the same kind join into one.
const flow = (lines: TermLine[], kind: Kind, text: string): TermLine[] => {
  const last = lines[lines.length - 1]
  if (last?.inline && last.kind === kind) return [...lines.slice(0, -1), { ...last, text: last.text + text }]
  return [...lines, { id: uid("out"), kind, text, inline: true }]
}
// A line of its own. The program's last newline goes, or it would show as a blank line.
const lineAfter = (lines: TermLine[], kind: Kind, text: string): TermLine[] => {
  const last = lines[lines.length - 1]
  const before = last?.inline && last.text.endsWith("\n")
    ? [...lines.slice(0, -1), { ...last, text: last.text.replace(/\n$/, "") }]
    : lines
  return [...before, { id: uid("line"), kind, text }]
}

/** The last line of a Python run, from the error it ended with (none: it ran through). */
const pythonEnd = (error = ""): [Kind, string] => {
  if (!error) return ["success", "Finished."]
  if (error === "Execution stopped.") return ["system", "Stopped."]
  // exit() and sys.exit() end a program; they are not a mistake
  const exit = /(?:^|\n)SystemExit(?:: (.*))?$/.exec(error.trimEnd())
  if (exit) {
    const value = exit[1] || "0"
    if (value === "0" || value === "None") return ["success", "Finished."]
    return ["error", /^-?\d+$/.test(value) ? `The program ended with code ${value}.` : value]
  }
  // As the student's own Python would print it: without the steps Pyodide
  // took to start the program
  return ["error", error
    .replace(/^(Traceback[^\n]*\n)[\s\S]*?(?= {2}File "<exec>")/, "$1")
    .replaceAll('File "<exec>"', `File "${LANGUAGE_CONFIG.python.filename}"`)
    .trimEnd()]
}

/** Java keeps a public class in a file of its name; every other program in the language's usual file. */
const fileNameFor = (language: SupportedLanguage, code: string): string => {
  const own = language === "java" && /\bpublic\s+(?:final\s+|abstract\s+)*class\s+([A-Za-z_$][\w$]*)/.exec(code)
  return own ? `${own[1]}.java` : LANGUAGE_CONFIG[language].filename
}

export interface Program { language: SupportedLanguage; code: string; question: any }

export function useProgramRun() {
  const [lines, setLines] = useState<TermLine[]>([])
  const [running, setRunning] = useState(false)
  // The program can take a typed line now
  const [awaiting, setAwaiting] = useState(false)
  // "Starting…", "Compiling…", "Running…"
  const [status, setStatus] = useState("")
  // Place in the queue while every compiler is busy
  const [queue, setQueue] = useState<number | null>(null)

  // Each run has a number; a run that is no longer the latest goes quiet.
  const latest = useRef(0)
  const stopper = useRef<(() => void) | null>(null)
  const sender = useRef<((text: string) => void) | null>(null)

  // Closing the window (or going to another question) ends the program too.
  useEffect(() => () => {
    latest.current += 1
    stopper.current?.()
  }, [])

  const start = useCallback(async ({ language, code, question }: Program) => {
    const me = ++latest.current
    let over = false
    const live = () => !over && latest.current === me
    const out = (kind: Kind, text: string) => { if (text && live()) setLines(l => flow(l, kind, text)) }
    const say = (kind: Kind, text: string) => { if (text && live()) setLines(l => lineAfter(l, kind, text)) }
    const end = (kind: Kind, text: string) => {
      if (!live()) return
      say(kind, text)
      over = true
      setRunning(false)
      setAwaiting(false)
      setStatus("")
      setQueue(null)
      stopper.current = null
      sender.current = null
    }

    setLines([])
    setRunning(true)
    setAwaiting(false)
    setQueue(null)
    setStatus("Starting…")
    let stopped = false

    // ── A function question: the judge calls it with each example's input.
    if (question?.executionType === "function") {
      const plan = functionRunPlan(question, "")
      if (!plan.cases.length) { end("system", `This question has no example to call ${plan.fnName}(…) with.`); return }
      plan.cases.forEach((c, i) => { c.label = `Example ${i + 1}` })
      const abort = new AbortController()
      stopper.current = () => { stopped = true; abort.abort() }
      setStatus("Running…")
      try {
        const printed = await runFunctionPlan(plan, {
          question,
          language,
          files: [{ path: fileNameFor(language, code), content: code, isEntryPoint: true }],
          signal: abort.signal,
          showVerdicts: false,
        })
        for (const l of printed) say(l.kind, l.text)
        const failed = printed.some(l => l.kind === "error") // it already says what went wrong
        end(failed ? "error" : "success", failed ? "" : "Finished.")
      } catch (e: any) {
        end(stopped ? "system" : "error", stopped ? "Stopped." : `Could not run: ${e?.message || e}`)
      }
      return
    }

    // ── Python, in the browser.
    if (language === "python") {
      let handle: InteractiveHandle | null = null
      stopper.current = () => { stopped = true; handle?.stop(); end("system", "Stopped.") }
      sender.current = text => { setAwaiting(false); handle?.provideInput(text) }
      try {
        handle = await runInteractivePython(code, {
          onReady: () => { if (live()) setStatus("Running…") },
          // Pyodide hands over each printed line without its newline
          onStdout: t => out("stdout", `${t}\n`),
          onStderr: t => out("stderr", `${t}\n`),
          onInputRequest: prompt => { out("stdout", prompt); if (live()) setAwaiting(true) },
          onDone: error => end(...pythonEnd(error)),
        }, { files: [{ path: LANGUAGE_CONFIG.python.filename, content: code }] })
        if (stopped || latest.current !== me) handle.stop()
      } catch (e: any) {
        end("error", `Could not run: ${e?.message || e}`)
      }
      return
    }

    // ── Every other language, on the live compiler. A stopped run ends when
    // the server says so: it takes one program per student at a time.
    let session: LiveSession | null = null
    stopper.current = () => {
      stopped = true
      if (live()) setStatus("Stopping…")
      session?.stop()
    }
    sender.current = text => session?.send(`${text}\n`)
    const path = fileNameFor(language, code)
    try {
      const opened = await startLiveSession(language as LiveLanguage, { source: code, entry: path, files: [{ path, content: code }] }, {
        onQueued: position => { if (live()) { setQueue(position); setStatus("Waiting…") } },
        onStarted: () => { if (live()) setQueue(null) },
        onStatus: phase => {
          if (!live()) return
          if (!stopped) setStatus(phase === "compiling" ? "Compiling…" : "Running…")
          if (phase === "running") setAwaiting(true) // input can be typed any time
        },
        onStdout: d => out("stdout", d),
        onStderr: (d, source) => { if (source === "compiler") say("system", d.trimEnd()); else out("stderr", d) },
        onCompileError: output => { say("stderr", output.trimEnd()); end("error", "The code did not compile.") },
        onCompleted: ({ exitCode, signal }) => {
          if (exitCode === 0) end("success", "Finished.")
          else end("error", `The program ended with code ${exitCode ?? "?"}${signal ? ` (${signal})` : ""}.`)
        },
        onTimeout: ({ message }) => end("error", message),
        onStopped: () => end("system", "Stopped."),
        onError: ({ message }) => end("error", message),
      })
      // Ended before it was handed over, stopped meanwhile, or the window moved on
      if (over) { opened.dispose(); return }
      session = opened
      if (latest.current !== me) { opened.stop(); opened.dispose() }
      else if (stopped) opened.stop()
    } catch (e) {
      end("error", liveStartErrorText(e))
    }
  }, [])

  const stop = useCallback(() => stopper.current?.(), [])
  // The typed answer stays on screen right after the prompt, as in a console.
  const input = useCallback((text: string) => {
    if (!sender.current) return
    setLines(l => flow(l, "stdin", `${text}\n`))
    sender.current(text)
  }, [])
  const clear = useCallback(() => setLines([]), [])
  const tell = useCallback((text: string) => setLines([{ id: uid("line"), kind: "system", text }]), [])

  return { lines, running, awaiting, status, queue, start, stop, input, clear, tell }
}
