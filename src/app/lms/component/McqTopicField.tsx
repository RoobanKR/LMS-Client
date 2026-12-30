"use client"

// The Topic of an MCQ on a slide, page or moment of a video: asked for each MCQ,
// because the file's MCQ report counts by topic (file-report/reportModel.ts).
// Topics used before in the same file are offered, so that one topic is not
// written in two ways.
import React, { useEffect, useState } from "react"
import { AlertCircle, Tag } from "lucide-react"
import { fetchFileMcqs } from "../pages/courses/components/fileMcqList"

export const TOPIC_NEEDED = "Topic is required."
export const cleanTopic = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "")
export const topicOfMcq = (q: any) => cleanTopic(q?.mcqQuestion?.topic ?? q?.topic)

const distinct = (topics: string[]) => {
  const once = new Map<string, string>()
  for (const t of topics) if (t && !once.has(t.toLowerCase())) once.set(t.toLowerCase(), t)
  return [...once.values()]
}
/** What was typed, in the spelling this file already has for it. */
export const sameTopic = (typed: string, known: string[]) => {
  const t = cleanTopic(typed)
  return known.find(k => k.toLowerCase() === t.toLowerCase()) || t
}

/** The topics of the MCQs saved in the file, the newest first. */
export function useFileTopics(file: Parameters<typeof fetchFileMcqs>[0], on = true): string[] {
  const [stored, setStored] = useState<string[]>([])
  const key = JSON.stringify([file.entityId, file.fileId])
  useEffect(() => {
    if (!on) return
    let gone = false
    fetchFileMcqs(file).then(list => { if (!gone && list) setStored(list.map(topicOfMcq).filter(Boolean).reverse()) })
    return () => { gone = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, key])
  return stored
}

export default function McqTopicField({ value, onChange, known, missing, inputRef }: {
  value: string
  onChange: (topic: string) => void
  /** Topics to offer: those already used in this file */
  known: string[]
  /** Save was pressed without one */
  missing: boolean
  inputRef?: React.Ref<HTMLInputElement>
}) {
  const id = React.useId()
  const typed = cleanTopic(value).toLowerCase()
  const all = distinct(known)
  const isKnown = all.some(k => k.toLowerCase() === typed)
  const offered = all.filter(k => isKnown || k.toLowerCase().includes(typed)).slice(0, 8)
  const wrong = missing && !typed
  return (
    <div style={{ fontFamily: "'Poppins',-apple-system,BlinkMacSystemFont,sans-serif" }}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold text-slate-800">
        Topic <span aria-hidden className="text-red-600">*</span>
      </label>
      <div className={`flex h-10 max-w-md items-center gap-2 rounded-lg border-[1.5px] bg-white px-3 transition-colors ${wrong ? "border-red-500" : "border-slate-300 focus-within:border-[#F27757]"}`}>
        <Tag size={15} aria-hidden className={wrong ? "text-red-500" : "text-slate-500"} />
        <input id={id} ref={inputRef} type="text" value={value} maxLength={100} autoComplete="off" required aria-invalid={wrong} aria-describedby={`${id}-hint`}
          onChange={e => onChange(e.target.value)} onBlur={() => { if (typed) onChange(sameTopic(value, known)) }}
          placeholder="What is this question about?"
          className="w-full min-w-0 bg-transparent text-sm font-medium text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-500" />
      </div>
      <p id={`${id}-hint`} className={`m-0 mt-1.5 flex items-center gap-1 text-xs ${wrong ? "text-red-600" : "text-slate-600"}`}>
        {wrong ? <><AlertCircle size={13} /> Topic is required</> : "The MCQ report shows your students' results by topic."}
      </p>
      {offered.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-600">Used in this file:</span>
          {offered.map(t => {
            const on = t.toLowerCase() === typed
            return (
              <button key={t} type="button" aria-pressed={on} onClick={() => onChange(t)}
                className={`max-w-[220px] truncate rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${on ? "border-[#F27757] bg-[#FEF3EF] text-[#b84a24]" : "border-slate-300 bg-white text-slate-700 hover:border-[#F27757] hover:bg-[#FEF3EF]"}`}>
                {t}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
