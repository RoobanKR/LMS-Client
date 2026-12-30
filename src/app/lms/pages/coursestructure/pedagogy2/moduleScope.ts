import type { CourseHours, MergedCell } from "./types"

/** The rows and hours of the ticked modules only (Action Settings → Module Wise). */
export function scopeToModules(ids: Set<string>, all: {
    tableRows: any[]
    courseHours: CourseHours
    mergedCells: { [key: string]: MergedCell[] }
}) {
    const tableRows = all.tableRows.filter((row) => ids.has(row.moduleId))
    const shown = new Set(tableRows.map((row) => row.rowId))
    const courseHours = Object.fromEntries(Object.entries(all.courseHours).filter(([moduleId]) => ids.has(moduleId))) as CourseHours

    // A merge over ticked and unticked modules has one number for all of them,
    // so it keeps that number; `sharedMerge` lets the page say so.
    let sharedMerge = false
    const mergedCells: { [key: string]: MergedCell[] } = {}
    for (const [column, merges] of Object.entries(all.mergedCells)) {
        mergedCells[column] = merges.flatMap((merge) => {
            const rowIds = (merge.rowIds || []).filter((id) => shown.has(id))
            if (!rowIds.length) return []
            if (rowIds.length < merge.rowIds.length) sharedMerge = true
            return [{ ...merge, rowIds }]
        })
    }
    return { tableRows, courseHours, mergedCells, sharedMerge }
}
