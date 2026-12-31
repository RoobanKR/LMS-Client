"use client"

// Practice window, Frontend: HTML, CSS and JavaScript, and the page they make.
// Run shows the page as the code stands now; what the page writes to the
// console, errors too, is listed under it.
import React, { useEffect, useRef, useState } from "react"
import { applyFrontendLibraries, isBootstrapEnabled } from "@/lib/frontendLibraries"
import { isReactQuestion } from "@/lib/react/reactProject"
import PracticeReact from "./PracticeReact"
import { CodeBox, RunBar, useDraft, type PracticePaneProps } from "./practiceShared"

const TABS = [
  { key: "html", label: "HTML" },
  { key: "css", label: "CSS" },
  { key: "javascript", label: "JavaScript" },
] as const
type Tab = (typeof TABS)[number]["key"]

// Runs first in the student's page: sends its console lines and errors to this
// window, and keeps the page in place — a link or a submitted form would load
// the LMS itself in there.
const PAGE_SCRIPT = `<script>(function () {
  function show(v) {
    if (typeof v === "string") return v;
    if (v instanceof Error) return String(v);
    try { var s = JSON.stringify(v); return s === undefined ? String(v) : s } catch (e) { return String(v) }
  }
  function send(kind, args) { parent.postMessage({ practiceConsole: kind, text: [].map.call(args, show).join(" ") }, "*") }
  ["log", "info", "warn", "error"].forEach(function (kind) {
    var own = console[kind];
    console[kind] = function () { send(kind, arguments); own.apply(console, arguments) };
  });
  addEventListener("error", function (e) { if (e.message) send("error", [e.message]) });
  addEventListener("unhandledrejection", function (e) { send("error", ["Uncaught (in promise) " + show(e.reason)]) });
  addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (a && a.getAttribute("href").charAt(0) !== "#") e.preventDefault();
  });
  addEventListener("submit", function (e) { e.preventDefault() });
})()</script>`

/** One page out of the three texts. The page's own links to styles.css /
 *  script.js go: the CSS and JavaScript tabs are put in themselves. */
const pageOf = (html: string, css: string, javascript: string, bootstrap: boolean): string => {
  const before = (page: string, tag: RegExp, text: string) => (tag.test(page) ? page.replace(tag, m => text + m) : page + text)
  let page = html
    .replace(/<link\b[^>]*\bhref\s*=\s*["']?(?!https?:|\/\/)[^"'\s>]+\.css\b[^>]*>/gi, "")
    .replace(/<script\b[^>]*\bsrc\s*=\s*["']?(?!https?:|\/\/)[^"'\s>]+\.js\b[^>]*>\s*<\/script>/gi, "")
  if (!/<(?:!doctype|html|head|body)\b/i.test(page)) {
    page = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${page}</body></html>`
  }
  if (css.trim()) page = before(page, /<\/head\s*>/i, `<style>\n${css}\n</style>`)
  if (javascript.trim()) page = before(page, /<\/body\s*>/i, `<script>\n${javascript.replace(/<\/(script)/gi, "<\\/$1")}\n</script>`)
  page = /<head(?:\s[^>]*)?>/i.test(page)
    ? page.replace(/<head(?:\s[^>]*)?>/i, m => m + PAGE_SCRIPT)
    : page.replace(/^\s*(?:<!doctype[^>]*>\s*)?(?:<html[^>]*>)?/i, m => m + PAGE_SCRIPT)
  return applyFrontendLibraries(page, { bootstrap })
}

const LOG_LIMIT = 200

export default function PracticeWeb(props: PracticePaneProps) {
  return isReactQuestion(props.question, props.exercise.languages) ? <PracticeReact {...props} /> : <PracticePage {...props} />
}

function PracticePage({ exercise, question, onRun }: PracticePaneProps) {
  const key = `${exercise._id}:${question?._id}`
  const starter = question?.starterCode && typeof question.starterCode === "object" ? question.starterCode : { html: question?.starterCode }
  const drafts = {
    html: useDraft(`${key}:html`, String(starter.html || "")),
    css: useDraft(`${key}:css`, String(starter.css || "")),
    javascript: useDraft(`${key}:javascript`, String(starter.javascript || "")),
  }
  const [tab, setTab] = useState<Tab>("html")
  const [page, setPage] = useState<{ run: number; html: string } | null>(null)
  const [logs, setLogs] = useState<{ kind: string; text: string }[]>([])
  const [note, setNote] = useState("")
  const frame = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!e.data?.practiceConsole || e.source !== frame.current?.contentWindow) return
      setLogs(l => (l.length < LOG_LIMIT ? [...l, { kind: String(e.data.practiceConsole), text: String(e.data.text) }] : l))
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [])

  const showPage = () => {
    const [html, css, javascript] = [drafts.html[0], drafts.css[0], drafts.javascript[0]]
    if (![html, css, javascript].some(t => t.trim())) { setNote("Write your code first, then press Run."); return }
    setNote("")
    setLogs([])
    setPage(p => ({ run: (p?.run || 0) + 1, html: pageOf(html, css, javascript, isBootstrapEnabled(exercise.languages)) }))
    onRun("html")
  }

  return (
    <div className="sx-work">
      <RunBar running={false} onRun={showPage}>
        <div role="tablist" aria-label="Code" className="sx-tabs">
          {TABS.map(t => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className="sx-tab" onClick={() => setTab(t.key)}>{t.label}</button>
          ))}
        </div>
      </RunBar>
      <CodeBox path={`${key}:${tab}`} language={tab} value={drafts[tab][0]} onChange={drafts[tab][1]}
        placeholder={`Write your ${TABS.find(t => t.key === tab)!.label} here`} />
      <div className="sx-out">
        <div className="sx-out-head">Page</div>
        <div className="sx-out-body">
          {page && !note ? (
            <iframe ref={frame} key={page.run} title="Your page" srcDoc={page.html} className="sx-page"
              sandbox="allow-scripts allow-same-origin allow-forms allow-modals" />
          ) : (
            <p className="sx-empty">{note || "Press Run to see your page here."}</p>
          )}
          {logs.length > 0 && !note && (
            <div className="sx-console" aria-label="Console">
              {logs.map((l, i) => <div key={i} className={`sx-log sx-log-${l.kind}`}>{l.text}</div>)}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
