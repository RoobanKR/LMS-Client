"use client"

/* The Print Preview's Excel View: the workbook the Excel download writes,
 * drawn the way Excel shows it — column letters and row numbers, the
 * sheet's own widths, heights, merges, fills and borders, and a tab per
 * sheet along the bottom. The rows scroll as one, the top ones (title,
 * date, course band, headers) included; only the column letters stay on
 * top, and the sheet's frozen columns (S. No., Reg No, Student) stay at the
 * left when scrolling sideways. Holding the frozen rows too let the frozen
 * columns' cells slide over them. */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Loader2 } from 'lucide-react'
import { cellStyle, columnLetters, type SheetGrid } from '../excelGrid'

const HEAD_H = 20
const NUM_W = 40
const CHROME_BG = '#f3f4f6'
const CHROME_LINE = '#d4d4d8'

type Props = {
    sheets: SheetGrid[] | null
    loading: boolean
    error: string
    /** Percent. */
    zoom: number
    /** The zoom (percent) at which the open sheet's columns fit the pane. */
    onFitZoom?: (percent: number) => void
}

export function ExcelSheetView({ sheets, loading, error, zoom, onFitZoom }: Props) {
    const [active, setActive] = useState(0)
    const count = sheets?.length ?? 0
    useEffect(() => { if (active >= count) setActive(0) }, [active, count])
    const grid = sheets?.[Math.min(active, Math.max(0, count - 1))] ?? null

    // Where each frozen column sits while the rest scrolls sideways.
    const offsets = useMemo(() => {
        if (!grid) return { lefts: [] as number[], width: 0 }
        const lefts: number[] = []
        let x = NUM_W
        for (let i = 0; i < grid.frozenCols; i++) { lefts.push(x); x += grid.widths[i] }
        return { lefts, width: NUM_W + grid.widths.reduce((a, b) => a + b, 0) }
    }, [grid])

    const paneRef = useRef<HTMLDivElement>(null)
    useLayoutEffect(() => {
        const pane = paneRef.current
        if (!pane || !onFitZoom || !offsets.width) return
        const report = () => {
            const fit = Math.floor(((pane.clientWidth - 2) / offsets.width) * 100)
            onFitZoom(Math.max(25, Math.min(100, fit)))
        }
        report()
        const observer = new ResizeObserver(report)
        observer.observe(pane)
        return () => observer.disconnect()
    }, [offsets.width, onFitZoom])

    const chrome = (extra: React.CSSProperties): React.CSSProperties => ({
        background: CHROME_BG,
        color: '#4b5563',
        fontFamily: 'Arial, sans-serif',
        fontSize: 11,
        fontWeight: 400,
        textAlign: 'center',
        borderRight: `1px solid ${CHROME_LINE}`,
        borderBottom: `1px solid ${CHROME_LINE}`,
        padding: 0,
        ...extra,
    })

    if (!grid) {
        return (
            <div className="flex min-h-0 flex-1 items-center justify-center bg-white">
                {loading
                    ? <p className="flex items-center gap-2 text-xs text-subtle"><Loader2 className="size-4 animate-spin" />Building the Excel sheet…</p>
                    : <p className="text-xs text-subtle">{error || 'Nothing to show.'}</p>}
            </div>
        )
    }

    return (
        <div className="relative flex min-h-0 flex-1 flex-col bg-white">
            {loading && (
                <div className="absolute right-3 top-2 z-[6] flex items-center gap-1.5 rounded-control bg-white/90 px-2 py-1 text-[11px] text-subtle shadow-sm">
                    <Loader2 className="size-3.5 animate-spin" />Updating…
                </div>
            )}
            <div ref={paneRef} className="min-h-0 flex-1 overflow-auto">
                <div style={{ zoom: zoom / 100, width: offsets.width }}>
                    <table
                        style={{ borderCollapse: 'separate', borderSpacing: 0, tableLayout: 'fixed', width: offsets.width }}
                        aria-label={`Sheet ${grid.name}`}
                    >
                        <colgroup>
                            <col style={{ width: NUM_W }} />
                            {grid.widths.map((w, i) => <col key={i} style={{ width: w }} />)}
                        </colgroup>
                        <thead>
                            <tr style={{ height: HEAD_H }}>
                                <th style={chrome({ position: 'sticky', top: 0, left: 0, zIndex: 5 })} />
                                {grid.widths.map((_, i) => (
                                    <th
                                        key={i}
                                        scope="col"
                                        style={chrome({
                                            position: 'sticky', top: 0, zIndex: i < grid.frozenCols ? 5 : 4,
                                            ...(i < grid.frozenCols ? { left: offsets.lefts[i] } : {}),
                                        })}
                                    >
                                        {columnLetters(i + 1)}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {grid.rows.map((cells, ri) => (
                                <tr key={ri} style={{ height: grid.heights[ri] }}>
                                    <th scope="row" style={chrome({ position: 'sticky', left: 0, zIndex: 3 })}>
                                        {ri + 1}
                                    </th>
                                    {cells.map((cell) => {
                                        // Held at the left only when the whole cell is in the frozen columns.
                                        const style: React.CSSProperties = { ...cellStyle(cell, true) }
                                        if (cell.col + cell.colSpan - 1 <= grid.frozenCols) {
                                            style.position = 'sticky'
                                            style.zIndex = 2
                                            style.left = offsets.lefts[cell.col - 1]
                                        }
                                        return (
                                            <td key={cell.col} rowSpan={cell.rowSpan} colSpan={cell.colSpan} style={style}>
                                                {cell.filter ? (
                                                    // A filter header: Excel's dropdown at the right.
                                                    <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                                                        <span style={{ flex: 1, minWidth: 0 }}>{cell.text}</span>
                                                        <span
                                                            aria-hidden
                                                            style={{
                                                                flexShrink: 0, width: 15, height: 15, display: 'inline-flex',
                                                                alignItems: 'center', justifyContent: 'center',
                                                                background: '#fff', border: '1px solid #9ca3af', borderRadius: 2, color: '#4b5563',
                                                            }}
                                                        >
                                                            <ChevronDown size={10} strokeWidth={2.5} />
                                                        </span>
                                                    </span>
                                                ) : cell.text}
                                            </td>
                                        )
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
            {/* Sheet tabs, as along the bottom of Excel. */}
            <div role="tablist" aria-label="Sheets" className="flex shrink-0 items-stretch gap-0.5 overflow-x-auto border-t border-hairline bg-canvas/40 px-2">
                {sheets!.map((sheet, i) => (
                    <button
                        key={`${sheet.name}-${i}`}
                        type="button"
                        role="tab"
                        aria-selected={i === active}
                        onClick={() => setActive(i)}
                        className={`shrink-0 whitespace-nowrap border-b-2 px-3 py-1 text-[11px] font-medium transition-colors ${
                            i === active
                                ? 'border-emerald-600 bg-white text-emerald-700'
                                : 'border-transparent text-subtle hover:bg-white hover:text-heading'
                        }`}
                    >
                        {sheet.name}
                    </button>
                ))}
            </div>
        </div>
    )
}
