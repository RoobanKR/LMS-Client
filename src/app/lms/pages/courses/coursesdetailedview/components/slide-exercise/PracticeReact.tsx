"use client"

// Practice window, React: the project's files, the code and the running app.
import React, { useMemo, useState } from "react"
import ReactProjectEditor, { PROJECT_EDITOR_CSS } from "@/components/react/ReactProjectEditor"
import { normalizeReactProject } from "@/lib/react/reactProject"
import { RunBar, useDraft, type PracticePaneProps } from "./practiceShared"

export default function PracticeReact({ exercise, question, onRun }: PracticePaneProps) {
  const key = `${exercise._id}:${question?._id}`
  const starter = useMemo(() => JSON.stringify(normalizeReactProject(question?.starterCode)), [question?.starterCode])
  const [text, setText] = useDraft(`${key}:react`, starter)
  const project = useMemo(() => JSON.parse(text), [text])
  const [run, setRun] = useState(0)

  return (
    <div className="sx-work">
      <RunBar running={false} onRun={() => { setRun(n => n + 1); onRun("react") }}>
        <span className="sx-bar-label">React JS</span>
      </RunBar>
      <style>{PROJECT_EDITOR_CSS}</style>
      <div className="sx-edit rcs rcs-fill">
        <ReactProjectEditor key={key} id={`sx-${key.replace(/[^A-Za-z0-9]/g, "")}`} project={project} onChange={p => setText(JSON.stringify(p))} runKey={run} pageDialogs />
      </div>
    </div>
  )
}
