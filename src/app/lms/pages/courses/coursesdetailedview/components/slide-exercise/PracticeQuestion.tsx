"use client"

// The question side of the practice window: title, text and pictures, an
// example, constraints and hints.
import { isReactQuestion } from "@/lib/react/reactProject"
import React from "react"
import DOMPurify from "dompurify"
import { Check, ExternalLink } from "lucide-react"
import { hasContent } from "../dbCompiler"
import { plainTitle } from "./slideExercises"

type Block = { type: string; value?: any; url?: string; alignment?: string; sizePercent?: number }

// A description is a plain string, a list of blocks (text, code, image), or an
// object holding either, with one picture beside the text.
const blocksOf = (d: any): Block[] => {
  if (!d) return []
  if (Array.isArray(d)) return d.map(b => (typeof b === "string" ? { type: "text", value: b } : b)).filter(Boolean)
  if (typeof d !== "object") return [{ type: "text", value: String(d) }]
  const list = [d.contentBlocks, d.text].find(l => Array.isArray(l) && l.length)
  if (list) return blocksOf(list)
  return [
    ...(typeof d.text === "string" ? [{ type: "text", value: d.text }] : []),
    ...(d.imageUrl ? [{ type: "image", url: d.imageUrl, alignment: d.imageAlignment, sizePercent: d.imageSizePercent }] : []),
  ]
}

// Text comes from a rich-text editor (HTML) or a plain box (the Database
// form): plain text keeps its line breaks and its "<".
const HTML_TEXT = /<\/?(?:p|br|div|span|ul|ol|li|strong|em|b|i|u|s|a|img|code|pre|h[1-6]|table|thead|tbody|tr|td|th|blockquote|mark|sub|sup|hr)(?:\s+[a-z-]+=(?:"[^"]*"|'[^']*'))*\s*\/?>|&(?:[a-z]+|#\d+);/i

function Blocks({ value }: { value: any }) {
  return (
    <>
      {blocksOf(value).map((b, i) => {
        if (b.type === "image") {
          return b.url ? (
            <img key={i} src={b.url} alt="" title="Click to enlarge"
              style={{ maxWidth: `${Number(b.sizePercent) || 100}%`, marginLeft: b.alignment === "center" || b.alignment === "right" ? "auto" : 0, marginRight: b.alignment === "center" ? "auto" : 0 }} />
          ) : null
        }
        const text = String(b.value ?? "")
        if (!text.trim()) return null
        if (b.type === "code") return <pre key={i} className="sx-pre">{text}</pre>
        return HTML_TEXT.test(text)
          ? <div key={i} className="sx-rich" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(text) }} />
          : <p key={i} className="sx-plain">{text.trim()}</p>
      })}
    </>
  )
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="sx-section"><h4>{title}</h4>{children}</section>
)

export default function PracticeQuestion({ question: q, number, attended, missed, onZoom }: {
  question: any
  number: number
  attended: boolean
  /** The last Run could not be stored. */
  missed: boolean
  /** A picture in the question was clicked. */
  onZoom: (src: string) => void
}) {
  // The trainer's sample, else the first visible cases
  const sample = { input: String(q?.sampleInput || ""), output: String(q?.sampleOutput || "") }
  const examples = sample.input.trim() || sample.output.trim()
    ? [sample]
    : (Array.isArray(q?.testCases) ? q.testCases : [])
        .filter((t: any) => t && t.isHidden !== true)
        .map((t: any) => ({ input: String(t.input ?? ""), output: String(t.expectedOutput ?? t.output ?? "") }))
        .filter((t: any) => t.input.trim() || t.output.trim())
        .slice(0, 2)
  const constraints: string[] = (Array.isArray(q?.constraints) ? q.constraints : []).map((c: any) => String(c || "").trim()).filter(Boolean)
  const hints: string[] = [q?.hint, ...(Array.isArray(q?.hints) ? q.hints : [])]
    .filter(h => h && h.isPublic !== false)
    .map(h => String(typeof h === "object" ? h.hintText || h.text || "" : h).trim())
    .filter((h, i, all) => h && all.indexOf(h) === i)

  return (
    <div className="sx-q" onClick={e => { if (e.target instanceof HTMLImageElement) onZoom(e.target.src) }}>
      <h3 className="sx-q-title">
        {plainTitle(q) || `Question ${number}`}
        {attended && <span className="sx-done"><Check size={12} strokeWidth={3} /> Attended</span>}
      </h3>
      {missed && !attended && <p className="sx-missed" role="alert">Your attendance could not be saved. Press Run once more.</p>}
      <Blocks value={q?.description} />
      {q?.isLinkQuestion === true && /^https?:\/\//i.test(q.questionLink || "") && (
        <a className="sx-link" href={q.questionLink} target="_blank" rel="noopener noreferrer">Open the question <ExternalLink size={13} /></a>
      )}
      {examples.map((x: { input: string; output: string }, i: number) => (
        <Section key={i} title={examples.length > 1 ? `Example ${i + 1}` : "Example"}>
          <div className="sx-example">
            {x.input.trim() && <div><span>Input</span><pre>{x.input}</pre></div>}
            {x.output.trim() && <div><span>Output</span><pre>{x.output}</pre></div>}
          </div>
        </Section>
      ))}
      {hasContent(q?.sampleQuery) && <Section title="Sample query"><pre className="sx-pre">{String(q.sampleQuery)}</pre></Section>}
      {hasContent(q?.sampleResult) && (
        <Section title="Sample result">
          {typeof q.sampleResult === "string" ? <pre className="sx-pre">{q.sampleResult}</pre> : <Blocks value={q.sampleResult} />}
        </Section>
      )}
      {constraints.length > 0 && (
        <Section title={isReactQuestion(q) ? "Requirements" : "Constraints"}><ul>{constraints.map((c, i) => <li key={i}>{c}</li>)}</ul></Section>
      )}
      {hints.length > 0 && (
        <details className="sx-hints">
          <summary>{hints.length > 1 ? `Hints (${hints.length})` : "Hint"}</summary>
          {hints.map((h, i) => <p key={i}>{h}</p>)}
        </details>
      )}
    </div>
  )
}
