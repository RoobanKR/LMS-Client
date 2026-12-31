"use client"

// The report from the right side, over the exercise window it is opened from
// (slide-exercise/ManageSlideExercise.tsx). The Live MCQ window has it inside.
import React, { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { ClipboardList, X } from "lucide-react"
import type { SlideExerciseTarget } from "../slide-exercise/slideExercises"
import { useLayerRoot } from "../livePoll"
import { buildView, wordOf } from "./reportModel"
import type { PrintLayout } from "./reportPrint"
import PrintReport from "./PrintReport"
import StudentReport from "./StudentReport"
import { useFileReport } from "./useFileReport"

const CSS = `
  .srd { position: fixed; inset: 0; z-index: 9100; display: flex; justify-content: flex-end; background: rgba(17,24,39,.45); color: #111827; }
  .srd-panel { width: min(900px, 100vw); display: flex; flex-direction: column; min-height: 0; background: #fff; box-shadow: -16px 0 48px rgba(17,24,39,.2); outline: none; animation: srd-in .24s cubic-bezier(.2,.8,.2,1); }
  @keyframes srd-in { from { transform: translateX(48px); opacity: 0; } }
  .srd-top { display: flex; align-items: center; gap: 10px; min-height: 60px; padding: 10px 18px; border-bottom: 1px solid #E5E7EB; }
  .srd-top b { font-size: 16px; }
  .srd-top span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; color: #6B7280; }
  .srd-top select, .srd-top button { height: 36px; border: 1px solid #E5E7EB; border-radius: 10px; background: #fff; font-size: 14px; color: #111827; cursor: pointer; }
  .srd-top select { max-width: 200px; padding: 0 10px; }
  .srd-top button { width: 36px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .srd-top button:hover { background: #F9FAFB; }
  .srd-wait { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 24px; font-size: 14px; color: #4B5563; }
  .srd-wait button { height: 36px; padding: 0 14px; border: 1px solid #E5E7EB; border-radius: 10px; background: #fff; font-weight: 600; color: #111827; cursor: pointer; }
  @media (prefers-reduced-motion: reduce) { .srd-panel { animation: none; } }
`

export default function ReportDrawer({ target, onClose }: { target: SlideExerciseTarget; onClose: () => void }) {
  const word = wordOf(target.fileType)
  const { data, error, load } = useFileReport(target)
  const [batchId, setBatchId] = useState("")
  const [printing, setPrinting] = useState<PrintLayout | null>(null)
  const view = useMemo(() => (data ? buildView(data, { word, batchId }) : null), [data, word, batchId])

  const panel = useRef<HTMLDivElement>(null)
  const root = useLayerRoot()
  useEffect(() => { if (root) panel.current?.focus() }, [root])
  useEffect(() => {
    if (printing) return // the Print Preview has its own keys
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose() } }
    document.addEventListener("keydown", onKey, true)
    return () => document.removeEventListener("keydown", onKey, true)
  }, [printing, onClose])
  if (!root) return null

  return (
    <>
      {createPortal(
        // Portalled, but React still passes its events up to the viewer: stop them
        <div className="srd" onKeyDown={e => e.stopPropagation()} onContextMenu={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}
          onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose() }}>
          <style>{CSS}</style>
          <div ref={panel} tabIndex={-1} className="srd-panel" role="dialog" aria-modal="true" aria-label="Report">
            <div className="srd-top">
              <ClipboardList size={18} color="#EA580C" /><b>Report</b><span>{data?.fileName || target.fileName}</span>
              {data && data.batches.length > 1 && (
                <select aria-label="Batch" value={batchId} onChange={e => setBatchId(e.target.value)}>
                  <option value="">All batches</option>
                  {data.batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              )}
              <button type="button" onClick={onClose} aria-label="Close the report" title="Close"><X size={18} /></button>
            </div>
            {view ? <StudentReport view={view} word={word} onPrint={setPrinting} /> : (
              <div className="srd-wait"><p role="status">{error || "Loading the report…"}</p>{error && <button type="button" onClick={load}>Try again</button>}</div>
            )}
          </div>
        </div>,
        root,
      )}
      {data && view && <PrintReport layout={printing} data={data} view={view} word={word} batchId={batchId} onClose={() => setPrinting(null)} />}
    </>
  )
}
