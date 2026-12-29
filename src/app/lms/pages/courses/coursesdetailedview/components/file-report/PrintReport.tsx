"use client"

// Preview & Print of the report: the button with the ways to print it (PrintMenu), and
// the Reports page's own Print Preview with the layouts of reportPrint.ts. That one is
// in the page before a `layout` is chosen, so that the institution's saved print design
// is there by then.
import React, { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { ChevronDown, Printer } from "lucide-react"
import { PrintPreviewModal } from "@/app/lms/pages/businessreports/components/PrintPreviewModal"
import { usePrintSetup } from "@/app/lms/pages/courses/courseReport/usePrintSetup"
import type { PlaceWord } from "../slide-exercise/slideExercises"
import type { FileReportData, FileReportView } from "./reportModel"
import { PRINT_LAYOUTS, printTable, type PrintLayout } from "./reportPrint"

const MENU_CSS = `
  .prm { position: relative; }
  .prm-menu { position: absolute; top: 42px; right: 0; z-index: 5; width: min(300px, 80vw); padding: 6px; border: 1px solid #E5E7EB; border-radius: 14px; background: #fff; box-shadow: 0 16px 40px rgba(17,24,39,.16); }
  .prm-way { display: block; width: 100%; padding: 9px 11px; border: 0; border-radius: 9px; background: none; text-align: left; cursor: pointer; }
  .prm-way:hover { background: #FFF7ED; }
  .prm-way b { display: block; font-size: 14px; font-weight: 600; color: #111827; }
  .prm-way span { font-size: 12.5px; color: #4B5563; }
  .prm-what { display: flex; gap: 4px; margin-bottom: 6px; padding: 4px; border-radius: 10px; background: #F3F4F6; }
  .prm-what button { flex: 1; height: 32px; border: 0; border-radius: 7px; background: none; font-size: 13.5px; font-weight: 600; color: #4B5563; cursor: pointer; }
  .prm-what button[aria-checked=true] { background: #fff; color: #C2410C; box-shadow: 0 1px 3px rgba(17,24,39,.16); }
  .prm button:focus-visible { outline: 2px solid #EA580C; outline-offset: 2px; }
  .prm-veil { position: fixed; inset: 0; z-index: 4; }
`

export function PrintMenu({ view, className, only, what, onNear, onPrint }: {
  view: FileReportView
  className: string
  /** Not all of the ways to print */
  only?: PrintLayout[]
  /** What there is to print, when there is a choice */
  what?: { names: string[]; at: number; onPick: (at: number) => void }
  /** The pointer or the keyboard is at the button: it may be needed soon */
  onNear?: () => void
  onPrint: (layout: PrintLayout) => void
}) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    // Before the window's own Escape, which would close all of it
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false) } }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [open])
  return (
    <div className="prm" onPointerEnter={onNear} onFocus={onNear}>
      <style>{MENU_CSS}</style>
      <button type="button" className={className} onClick={() => setOpen(o => !o)} disabled={!view.students.length} aria-expanded={open} aria-label="Preview and print" title="Preview, print or download this report">
        <Printer size={16} /><span className="prm-text"><span className="prm-more">Preview &amp; </span>Print</span><ChevronDown size={15} />
      </button>
      {open && <>
        <div className="prm-veil" onClick={() => setOpen(false)} />
        <div role="menu" className="prm-menu">
          {what && (
            <div role="group" aria-label="What to print" className="prm-what">
              {what.names.map((name, n) => <button key={name} type="button" role="menuitemradio" aria-checked={n === what.at} onClick={() => what.onPick(n)}>{name}</button>)}
            </div>
          )}
          {PRINT_LAYOUTS.filter(p => (only ? only.includes(p.key) : !p.mcq || view.mcqs)).map(p => (
            <button key={p.key} type="button" role="menuitem" className="prm-way" onClick={() => { setOpen(false); onPrint(p.key) }}><b>{p.label}</b><span>{p.hint}</span></button>
          ))}
        </div>
      </>}
    </div>
  )
}

interface Props {
  data: FileReportData
  view: FileReportView
  word: PlaceWord
  batchId: string
  /** "Slide 12": the report of that alone, not of the whole file */
  place?: string
  onClose: () => void
}

export default function PrintReport({ layout, ...rest }: Props & { layout: PrintLayout | null }) {
  const setup = usePrintSetup()
  return layout && <Preview layout={layout} setup={setup} {...rest} />
}

function Preview({ layout, setup, data, view, word, batchId, place, onClose }: Props & { layout: PrintLayout; setup: ReturnType<typeof usePrintSetup> }) {
  // As it was when it was opened: answers that come in later must not change a page being printed
  const [print] = useState(() => printTable(view, layout, word))
  const [about] = useState(() => {
    const batch = data.batches.find(b => b.id === batchId)?.name || (data.batches.length === 1 ? data.batches[0].name : "All batches")
    return {
      title: `${[view.mcqs && "MCQ", view.codes && "Coding"].filter(Boolean).join(" & ")} Report — ${PRINT_LAYOUTS.find(p => p.key === layout)!.label}`,
      scope: data.courseName,
      generated: new Date().toLocaleString(),
      filters: [`File: ${data.fileName}`, place, data.nodeTitle && `Course topic: ${data.nodeTitle}`, `Batch: ${batch}`].filter(Boolean).join("   |   "),
    }
  })
  const { letterhead, initialFormat } = setup
  const meta = useMemo(() => ({ ...about, ...letterhead }), [about, letterhead])
  const snapshot = useMemo(() => ({ draft: {}, rows: [], generated: about.generated }), [about])
  // Its menus open on the page itself, which the browser's full screen would hide
  useEffect(() => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}) }, [])

  return createPortal(
    // Portalled, but React still passes its events up to the viewer: stop them
    <div onClick={e => e.stopPropagation()} onContextMenu={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
      {/* Above the exercise window (9000) and the report beside it; its own menus above that */}
      <style>{`[data-radix-popper-content-wrapper]{z-index:9700 !important}`}</style>
      <PrintPreviewModal
        open
        onClose={onClose}
        snapshot={snapshot}
        blocks={print.blocks}
        appendix={print.appendix}
        letterhead={letterhead}
        initialFormat={initialFormat}
        meta={meta}
        fields={print.fields}
        defaultEnabled={print.enabled}
        filenameBase={`${[(data.fileName || "file").replace(/\.\w+$/, ""), place].filter(Boolean).join("-").replace(/[^\w-]+/g, "-")}-report-${layout}`}
        layerClassName="z-[9600]"
        serialPerRow
      />
    </div>,
    document.body,
  )
}
