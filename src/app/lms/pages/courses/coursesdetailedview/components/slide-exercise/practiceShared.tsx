"use client"

// What the three practice panes (PracticeCode / PracticeWeb / PracticeDb) of the
// student's slide exercise share: the code box, the Run button, the bar over
// the editor, and the typed code while the page is open.
import React, { useState } from "react"
import dynamic from "next/dynamic"
import { Play, Square } from "lucide-react"
import type { SlideExercise } from "./slideExercises"

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), { ssr: false })

export interface PracticePaneProps {
  exercise: SlideExercise
  question: any
  /** Run was pressed with something to run. */
  onRun: (language: string) => void
}

// Typed code is never stored. It lives here, in this page's memory, so closing
// the window by mistake (or looking at another question) loses nothing; a
// reload starts again from the starter code. The starter is part of the key, so
// a starter the trainer changed is what opens next.
const drafts = new Map<string, string>()

export function useDraft(key: string, starter: string): [string, (value: string) => void] {
  const [, redraw] = useState(0)
  const at = `${key}\n${starter}`
  return [
    drafts.get(at) ?? starter,
    value => { drafts.set(at, value); redraw(n => n + 1) },
  ]
}

export function CodeBox({ path, language, value, placeholder, onChange }: {
  /** Each text's own name: a new one opens a fresh editor, so undo never mixes two texts. */
  path: string
  language: string
  value: string
  placeholder: string
  onChange: (value: string) => void
}) {
  return (
    <div className="sx-edit">
      <MonacoEditor
        key={path}
        height="100%"
        language={language}
        theme="vs"
        value={value}
        onChange={v => onChange(v ?? "")}
        options={{
          fontSize: 13,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 4,
          lineNumbersMinChars: 3,
          glyphMargin: false,
          folding: false,
          wordWrap: "on",
          placeholder,
          padding: { top: 8, bottom: 8 },
        }}
      />
    </div>
  )
}

/** The row over the editor: what is being written on the left, Run on the right. */
export function RunBar({ running, onRun, onStop, children }: {
  running: boolean
  onRun: () => void
  /** Given when a running program can be stopped: Run turns into Stop. */
  onStop?: () => void
  children?: React.ReactNode
}) {
  return (
    <div className="sx-bar">
      <div className="sx-bar-left">{children}</div>
      {running && onStop ? (
        <button type="button" className="sx-run sx-stop" onClick={onStop}><Square size={12} fill="currentColor" /> Stop</button>
      ) : (
        <button type="button" className="sx-run" onClick={onRun} disabled={running}>
          <Play size={13} fill="currentColor" /> {running ? "Running…" : "Run"}
        </button>
      )}
    </div>
  )
}
