"use client"

// Practice window, Core Programming: write a program, press Run, read what it
// prints — and type its input right there.
import React, { useState } from "react"
import { LANGUAGE_CONFIG, normalizeLanguage, starterFitsLanguage, type SupportedLanguage } from "@/lib/codeLanguages"
import RunTerminal from "../multi-file/RunTerminal"
import { CodeBox, RunBar, useDraft, type PracticePaneProps } from "./practiceShared"
import { useProgramRun } from "./useProgramRun"

// The trainer's starter code, when it is written in this language
const starterFor = (q: any, language: SupportedLanguage): string => {
  const code = [q?.starterCode, q?.solutions?.startedCode, q?.solutions?.staetedCode].find(c => typeof c === "string") || ""
  return starterFitsLanguage(code, language, q?.codeSetupLanguage) ? code : ""
}

export default function PracticeCode({ exercise, question, onRun }: PracticePaneProps) {
  const languages = [...new Set((exercise.languages || []).map(normalizeLanguage).filter((l): l is SupportedLanguage => !!l))]
  // The question's own language first
  const own = normalizeLanguage(String(question?.codeSetupLanguage || ""))
  const [language, setLanguage] = useState<SupportedLanguage>(
    own && (!languages.length || languages.includes(own)) ? own : languages[0] || "python",
  )
  const key = `${exercise._id}:${question?._id}:${language}`
  const [code, setCode] = useDraft(key, starterFor(question, language))
  const run = useProgramRun()

  const runCode = () => {
    if (!code.trim()) { run.tell("Write your code first, then press Run."); return }
    onRun(language)
    run.start({ language, code, question })
  }

  return (
    <div className="sx-work">
      <RunBar running={run.running} onRun={runCode} onStop={run.stop}>
        {languages.length > 1 ? (
          <select className="sx-lang" aria-label="Language" value={language} disabled={run.running}
            onChange={e => setLanguage(e.target.value as SupportedLanguage)}>
            {languages.map(l => <option key={l} value={l}>{LANGUAGE_CONFIG[l].label}</option>)}
          </select>
        ) : (
          <span className="sx-bar-label">{LANGUAGE_CONFIG[language].label}</span>
        )}
      </RunBar>
      <CodeBox path={key} language={language} value={code} onChange={setCode} placeholder="Write your code here" />
      <div className="sx-out">
        <div className="sx-out-head">Output <span role="status">{run.status}</span></div>
        <div className="sx-out-body">
          <RunTerminal
            live
            lines={run.lines}
            running={run.running}
            stdin="" onStdinChange={() => {}}
            onClear={run.clear}
            interactive={run.running}
            awaitingInput={run.awaiting}
            onSubmitInput={run.input}
            onStop={run.stop}
            queuePosition={run.queue}
          />
        </div>
      </div>
    </div>
  )
}
