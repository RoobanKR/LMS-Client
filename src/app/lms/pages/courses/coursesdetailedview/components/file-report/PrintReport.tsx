"use client"

// Preview & Print of the report: the Reports page's own Print Preview, with the
// layouts of reportPrint.ts. In the page while the report is open, so that the
// institution's saved print design is there by the time `layout` is chosen.
import React, { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { PrintPreviewModal } from "@/app/lms/pages/businessreports/components/PrintPreviewModal"
import { usePrintSetup } from "@/app/lms/pages/courses/courseReport/usePrintSetup"
import type { PlaceWord } from "../slide-exercise/slideExercises"
import type { FileReportData, FileReportView } from "./reportModel"
import { PRINT_LAYOUTS, printTable, type PrintLayout } from "./reportPrint"

interface Props {
  data: FileReportData
  view: FileReportView
  word: PlaceWord
  batchId: string
  onClose: () => void
}

export default function PrintReport({ layout, ...rest }: Props & { layout: PrintLayout | null }) {
  const setup = usePrintSetup()
  return layout && <Preview layout={layout} setup={setup} {...rest} />
}

function Preview({ layout, setup, data, view, word, batchId, onClose }: Props & { layout: PrintLayout; setup: ReturnType<typeof usePrintSetup> }) {
  // As it was when it was opened: answers that come in later must not change a page being printed
  const [print] = useState(() => printTable(view, layout, word))
  const [about] = useState(() => {
    const batch = data.batches.find(b => b.id === batchId)?.name || (data.batches.length === 1 ? data.batches[0].name : "All batches")
    return {
      title: `${[view.mcqs && "MCQ", view.codes && "Coding"].filter(Boolean).join(" & ")} Report — ${PRINT_LAYOUTS.find(p => p.key === layout)!.label}`,
      scope: data.courseName,
      generated: new Date().toLocaleString(),
      filters: [`File: ${data.fileName}`, data.nodeTitle && `Course topic: ${data.nodeTitle}`, `Batch: ${batch}`].filter(Boolean).join("   |   "),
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
        filenameBase={`${(data.fileName || "file").replace(/\.\w+$/, "").replace(/[^\w-]+/g, "-")}-report-${layout}`}
        layerClassName="z-[9600]"
        serialPerRow
      />
    </div>,
    document.body,
  )
}
