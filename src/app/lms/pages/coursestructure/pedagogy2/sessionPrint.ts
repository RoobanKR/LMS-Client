// The session hours as a document for the client: the rows of the shared Print
// Preview (Business Reports' PrintPreviewModal), which prints them and downloads
// them as PDF or Excel. One row per topic, then the modules with the total.
// designedExport.ts sizes these columns by their exact header words.

import type { FieldRow } from "@/app/lms/pages/businessreports/components/PrintPreviewModal"
import { GROUP_SPAN_KEY } from "@/app/lms/pages/businessreports/groupSpans"
import type { ReportAppendix, ReportClientBlock } from "@/app/lms/pages/servicemapping/components/serviceReport"
import {
    DAYS_PER_WEEK, TYPE_LABELS, addDays, commonSetting, daysOf, formatDays, formatHours, settingFor, sumByType, summarise,
    type AllocationModule, type AllocationRow, type HoursByType, type SessionSettings,
} from "./sessionAllocation"

const FIELDS: FieldRow[] = [
    { key: "module", label: "Module", scope: "client", column: "Module name", dataKey: "client" },
    { key: "topic", label: "Topic", scope: "service", column: "Topic name", dataKey: "topic" },
    ...TYPE_LABELS.map(([type, label]): FieldRow => ({ key: type, label, scope: "service", column: label, dataKey: type, number: true, mergeGroup: true })),
    { key: "hours", label: "Total hours", scope: "service", column: "Total hours", dataKey: "hours", number: true, mergeGroup: true },
    { key: "perDay", label: "Hours per day", scope: "service", column: "Hours per day", dataKey: "perDay", number: true, mergeGroup: true },
    { key: "days", label: "Teaching days", scope: "service", column: "Teaching days", dataKey: "days", mergeGroup: true },
]
const ALL_FIELDS = new Set(FIELDS.map((f) => f.key))
const NONE = "—"
const typeCells = (hours: HoursByType, none: string) => TYPE_LABELS.map(([type]) => (hours[type] > 0 ? String(hours[type]) : none))

/** The next rows of a merged block: their hours are in the row that opens it. */
const countedAbove = (row: AllocationRow | undefined, first: AllocationRow) =>
    Boolean(row && row.hours <= 0 && row.countedIn.includes(first.name))

function topicRows(rows: AllocationRow[], settings: SessionSettings): Record<string, string>[] {
    let first: AllocationRow | null = null
    return rows.map((row, i) => {
        const topic = row.isTopic ? [row.context, row.name].filter(Boolean).join(" › ") : ""
        // One tall cell with the hours, as the structure has them. Excel's rows are not merged: it says so there.
        if (first && countedAbove(row, first)) return { topic, iDo: "", weDo: "", youDo: "", hours: "", perDay: "", days: "Counted above", [GROUP_SPAN_KEY]: "0" }
        first = row
        const perDay = settingFor(settings, row)
        const [iDo, weDo, youDo] = typeCells(row.byType, "")
        // Merged with a topic that is not right above it: said beside its name, where there is room
        const elsewhere = row.hours <= 0 && row.countedIn.length ? `(hours counted in “${row.countedIn.join("”, “")}”)` : ""
        return {
            topic: [topic, elsewhere].filter(Boolean).join(" "),
            iDo, weDo, youDo,
            hours: row.hours > 0 ? String(row.hours) : "",
            perDay: row.hours > 0 && perDay ? String(perDay) : "",
            days: row.hours > 0 && perDay ? formatDays(daysOf(row.hours, perDay)) : "",
            ...(countedAbove(rows[i + 1], row) ? { [GROUP_SPAN_KEY]: "1" } : {}),
        }
    })
}

/** "4", or "4, 6" when topics differ. */
const hoursPerDayOf = (rows: AllocationRow[], settings: SessionSettings) => {
    const used = new Set(rows.filter((row) => row.hours > 0).map((row) => settingFor(settings, row)).filter((n): n is number => Boolean(n)))
    return [...used].sort((a, b) => a - b).join(", ")
}

export function buildSessionPrint({ courseName, phase, modules, settings }: {
    courseName: string
    phase: string
    modules: AllocationModule[]
    settings: SessionSettings
}) {
    const rows = modules.flatMap((m) => m.rows)
    const { hours, total } = summarise(rows, settings)
    const withHours = rows.filter((row) => row.hours > 0)
    const { usual, custom } = commonSetting(withHours, settings)
    const days = modules.map((m) => summarise(m.rows, settings).total)
    const summary: ReportAppendix = {
        title: "Module Summary",
        // Only when adding up the column by hand would give something else
        note: formatDays(addDays(days)) === formatDays(total) ? undefined : "Hours left over in the modules are put together into full days in the total.",
        headers: ["Module name", "Topics", ...TYPE_LABELS.map(([, label]) => label), "Total hours", "Hours per day", "Teaching days"],
        widths: [30, 8, 8, 8, 8, 11, 12, 15],
        ownSheet: true,
        rows: [
            ...modules.map((m, i) => ({
                cells: [m.name, String(m.topicCount), ...typeCells(m.byType, NONE), m.hours > 0 ? String(m.hours) : NONE, hoursPerDayOf(m.rows, settings) || NONE, m.hours > 0 ? formatDays(days[i]) : NONE],
            })),
            {
                cells: ["Total", String(modules.reduce((sum, m) => sum + m.topicCount, 0)), ...typeCells(sumByType(modules), NONE), String(hours), hoursPerDayOf(rows, settings), formatDays(total)],
                fill: "#FFE9D9", color: "#7C2D12", fillAll: true, bold: true,
            },
        ],
    }
    return {
        fields: FIELDS,
        enabled: ALL_FIELDS,
        blocks: modules.map((m): ReportClientBlock => ({ client: m.name, business: "", services: topicRows(m.rows, settings) })),
        appendix: [summary],
        title: "Session Hours Allocation",
        scope: [courseName, phase].filter(Boolean).join(" / "),
        // The line under the title: what the client looks for first
        filters: [
            `Total hours: ${formatHours(hours)}`,
            usual && !custom && `Hours per day: ${formatHours(usual)}`,
            usual && !custom && `Hours per week: ${formatHours(usual * DAYS_PER_WEEK)}`,
            `Teaching days: ${formatDays(total)}`,
        ].filter(Boolean).join("   |   "),
        filename: [courseName, phase, "session hours"].filter(Boolean).join("-").replace(/[^\w-]+/g, "-"),
    }
}
