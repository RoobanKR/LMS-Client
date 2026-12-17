// Attendance ▸ Excel.
//
// The workbook the team already keeps by hand ("<Client>-<Degree>-Attendance
// Summary"), column for column, so a download can be sent on without editing:
//   · Attendance — a title band ("<client> - <degree> - <batches>",
//     "Attendance_Tracker", "Date : 07-Sep-2026 Till 21-Oct-2026"), a Module
//     row carrying the course, then S.NO · Student Name · Specialization ·
//     Batch & Trainers · Email · Contact Number and one column per working day
//     (P / A / H — an absence in bold on red). Two columns on, the Attendance
//     Summary Report: No of Working Days, Present, Absent and Percentage as
//     live formulas, so a corrected cell recounts. Under the students, each
//     day's Status count (Present / Absent / OD / Half Day / Late Entry /
//     Total) and the date it was generated.
//   · Leave Reason — every absence by date: Date · Name · Department · Batch
//     (and the reason, when one was given).
//   · Total Count — students and trainers per batch.
//   · Module Wise — each student's attendance module by module, over the days
//     the Program Calendar teaches that module to their batch (in the report's
//     dates): a column per date (P / A / H), then Days · Present · Absent ·
//     Percentage per module, then Overall.
// Batch & Trainers merges down its students, like the sample. Specialization /
// Department is the student's department, shown when the course has any.

import { saveAs } from "file-saver";
import type { Workbook } from "exceljs";
import { phaseOrdinal } from "@/lib/phaseGroups";
import type { ModuleSchedule } from "@/app/lms/pages/attendancemanagement/api/attendanceApi";

export type WorkbookStatus = "P" | "A" | "H";

/** The roster shapes both callers hold (the report's and the modal's). */
export type RosterStudent = {
    _id: string;
    firstName: string;
    lastName: string;
    email: string;
    userId?: string;
    regNo?: string;
    phone?: string;
    department?: string;
};
type RosterBatch = { id: string; name: string; phase?: string; trainers?: string[]; students: RosterStudent[] };

export type SheetBatch = { id: string; name: string; phase: string; trainers: string[] };
export type SheetLine = { s: RosterStudent; name: string; batch: SheetBatch };

export interface AttendanceWorkbookSource {
    courseName: string;
    clientName?: string;
    degree?: string;
    studentType?: string;
    batchGroups: RosterBatch[];
    /** The students on the sheet. */
    students: RosterStudent[];
    /** Only these batches place a student (every batch when empty). */
    batchIds?: string[];
    from: string;
    to: string;
    /** The working days — one column each (UTC midnight). */
    days: Date[];
    records: { studentId: string; date: string; status: string; reason?: string }[];
    /** The Program Calendar's module per day (Module Wise sheet); null when it
     *  could not be loaded. */
    moduleSchedule?: ModuleSchedule | null;
}

// ── Look (taken off the sample workbook) ───────────────────────────────────
const FONT = "Calibri";
const FILL_TITLE = "FFD9E1F2";
const FILL_MODULE = "FFF0D3E6";
const FILL_COURSE = "FFD7FC7E";
const FILL_HEAD = "FFC0EBF0";
const FILL_SUMMARY = "FF0070C0";
const FILL_ABSENT = "FFFF0000";
const FILL_OD = "FF92D050";
const FILL_HALF = "FFFFFF00";
const FILL_LATE = "FFD7FC7E";
const FILL_STATUS_DATE = "FF9BC2E6";
const FILL_TOTAL = "FFE39696";
const FILL_COURSE_ALT = "FFFCE4D6";
const THIN = { style: "thin" as const, color: { argb: "FF000000" } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };
const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayKeyOf = (d: Date) => d.toISOString().slice(0, 10);
/** "2026-09-07" → "07-Sep-2026". */
const dateWords = (key: string) => {
    const [y, m, d] = key.split("-");
    return `${d}-${MONTHS[Number(m) - 1] || m}-${y}`;
};
const keyToDate = (key: string) => new Date(`${key}T00:00:00.000Z`);
const nameOf = (s: RosterStudent) => `${s.firstName || ""} ${s.lastName || ""}`.trim() || s.email || "Student";
const colName = (n: number) => {
    let s = "";
    for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
    return s;
};
const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim() || "Attendance";

/** "Batch I" — with its phase when the course runs in phases ("Batch I - Phase III"). */
export const batchCaption = (b: SheetBatch) => (b.phase ? `${b.name} - ${b.phase}` : b.name);

/** The students in sheet order — phase, then batch, then name — each placed
 *  in the first of their (picked) batches. Shared with the on-screen list so
 *  the page and the download read the same. */
export function orderedLines(batchGroups: RosterBatch[], students: RosterStudent[], batchIds?: string[]): SheetLine[] {
    const groups = batchIds?.length ? batchGroups.filter((g) => batchIds.includes(g.id)) : batchGroups;
    const placed = new Map<string, SheetBatch>();
    for (const g of groups) {
        const batch: SheetBatch = { id: g.id, name: g.name, phase: (g.phase || "").trim(), trainers: g.trainers || [] };
        for (const s of g.students) if (!placed.has(s._id)) placed.set(s._id, batch);
    }
    const none: SheetBatch = { id: "", name: "No batch", phase: "", trainers: [] };
    const lines = students.map((s) => ({ s, name: nameOf(s), batch: placed.get(s._id) || none }));
    lines.sort((a, b) =>
        phaseOrdinal(a.batch.phase) - phaseOrdinal(b.batch.phase) ||
        a.batch.phase.localeCompare(b.batch.phase) ||
        a.batch.name.localeCompare(b.batch.name, undefined, { numeric: true }) ||
        a.batch.id.localeCompare(b.batch.id) ||
        a.name.localeCompare(b.name)
    );
    return lines;
}

/** [start, length] of each run of equal keys. */
export function runs<T>(items: T[], key: (item: T) => string): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 0; i < items.length;) {
        let j = i;
        while (j < items.length && key(items[j]) === key(items[i])) j++;
        out.push([i, j - i]);
        i = j;
    }
    return out;
}

export async function downloadAttendanceWorkbook(src: AttendanceWorkbookSource): Promise<void> {
    const { wb, filename } = await buildAttendanceWorkbook(src);
    const buf = await wb.xlsx.writeBuffer();
    saveAs(
        new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        filename,
    );
}

/** The workbook above and its file name — also what Print Preview's Excel
 *  View draws. */
export async function buildAttendanceWorkbook(src: AttendanceWorkbookSource): Promise<{ wb: Workbook; filename: string }> {
    const ExcelJS = (await import("exceljs")).default;

    const lines = orderedLines(src.batchGroups, src.students, src.batchIds);
    const days = src.days;
    const dayKeys = days.map(dayKeyOf);
    const showDept = lines.some((l) => (l.s.department || "").trim());

    // studentId → dayKey → mark
    const marks = new Map<string, Map<string, { status: WorkbookStatus; reason: string }>>();
    for (const r of src.records) {
        const status = String(r.status) as WorkbookStatus;
        if (status !== "P" && status !== "A" && status !== "H") continue;
        const sid = String(r.studentId);
        const dk = String(r.date || "").slice(0, 10);
        if (!marks.has(sid)) marks.set(sid, new Map());
        marks.get(sid)!.set(dk, { status, reason: String(r.reason || "").trim() });
    }

    // Title: "<client> - <degree> - Batch I - Batch VI", else the course.
    const degree = src.studentType === "degree-program" ? (src.degree || "").trim() : "";
    const head = [src.clientName?.trim(), degree].filter(Boolean).join(" - ") || src.courseName || "Course";
    const batchNames = [...new Set(lines.map((l) => l.batch.name).filter((n) => n !== "No batch"))];
    const batchText = batchNames.length > 1 ? `${batchNames[0]} - ${batchNames[batchNames.length - 1]}` : batchNames[0] || "";
    const title = [head, batchText].filter(Boolean).join(" - ");
    const period = `Date : ${dateWords(src.from)} Till ${dateWords(src.to)}`;

    const wb = new ExcelJS.Workbook();
    wb.creator = "SmartCliff LMS";
    wb.created = new Date();

    // ── Sheet 1 · Attendance ─────────────────────────────────────────────
    const infoHeads = ["S.NO", "Student Name", ...(showDept ? ["Specialization"] : []), "Batch & Trainers", "Email", "Contact Number"];
    const nInfo = infoHeads.length;
    const col = {
        sno: 1, name: 2,
        dept: showDept ? 3 : 0,
        batch: showDept ? 4 : 3,
        email: showDept ? 5 : 4,
        phone: nInfo,
    };
    const firstDay = nInfo + 1;
    const lastDay = nInfo + days.length; // = nInfo when the range has no working day
    const sumStart = Math.max(lastDay, nInfo) + 3; // two empty columns, as in the sample
    const sumCols = { wd: sumStart, present: sumStart + 1, absent: sumStart + 2, pct: sumStart + 3 };
    // Frozen past the student's name and the three header rows.
    const ws = wb.addWorksheet("Attendance", {
        views: [{ state: "frozen", xSplit: col.name, ySplit: 3, zoomScale: 75, showGridLines: false }],
        pageSetup: {
            orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
            printTitlesRow: "1:3",
            margins: { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 },
        },
    });

    const style = (
        cell: import("exceljs").Cell,
        opts: { bold?: boolean; size?: number; fill?: string; color?: string; h?: "left" | "center"; wrap?: boolean; fmt?: string } = {},
    ) => {
        cell.font = { name: FONT, size: opts.size ?? 12, bold: !!opts.bold, color: { argb: opts.color || "FF000000" } };
        if (opts.fill) cell.fill = solid(opts.fill);
        cell.alignment = { horizontal: opts.h ?? "center", vertical: "middle", wrapText: opts.wrap ?? false };
        cell.border = BORDER;
        if (opts.fmt) cell.numFmt = opts.fmt;
    };
    const merge = (r1: number, c1: number, r2: number, c2: number) => {
        if (r2 > r1 || c2 > c1) ws.mergeCells(r1, c1, r2, c2);
    };
    const band = (r1: number, c1: number, r2: number, c2: number, value: string, fill: string, size = 14) => {
        merge(r1, c1, r2, c2);
        for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) style(ws.getCell(r, c), { bold: true, size, fill, wrap: true });
        ws.getCell(r1, c1).value = value;
    };

    // Row 1 — title band, and the summary's own band over rows 1–2.
    band(1, 1, 1, Math.max(lastDay, nInfo), `${title}\nAttendance_Tracker\n${period}`, FILL_TITLE);
    band(1, sumCols.wd, 2, sumCols.pct, `Attendance Summary Report\n${period}`, FILL_TITLE);
    // Row 2 — "Module" over the student columns, the course over the days.
    band(2, 1, 2, nInfo, "Module", FILL_MODULE);
    if (days.length) band(2, firstDay, 2, lastDay, src.courseName || "Course", FILL_COURSE);
    // Row 3 — headers.
    infoHeads.forEach((h, i) => {
        const cell = ws.getCell(3, i + 1);
        cell.value = h;
        style(cell, { bold: true, fill: FILL_HEAD, wrap: true });
    });
    days.forEach((d, i) => {
        const cell = ws.getCell(3, firstDay + i);
        cell.value = d;
        style(cell, { bold: true, fill: FILL_HEAD, fmt: "dd-mmm-yy" });
    });
    (["No of Working Days", "No of Days Present", "No of Days Absent", "Percentage"] as const).forEach((h, i) => {
        const cell = ws.getCell(3, sumCols.wd + i);
        cell.value = h;
        style(cell, { bold: true, fill: FILL_SUMMARY, color: "FFFFFFFF", wrap: true });
    });
    ws.getRow(1).height = 56.25;
    ws.getRow(2).height = 48.75;
    ws.getRow(3).height = 55.5;

    // Students.
    const FIRST_ROW = 4;
    const dayRange = (r: number) => `${colName(firstDay)}${r}:${colName(lastDay)}${r}`;
    lines.forEach((l, i) => {
        const r = FIRST_ROW + i;
        ws.getRow(r).height = 17.1;
        const put = (c: number, value: import("exceljs").CellValue, opts: Parameters<typeof style>[1] = {}) => {
            const cell = ws.getCell(r, c);
            cell.value = value;
            style(cell, opts);
        };
        put(col.sno, i + 1);
        put(col.name, l.name, { h: "left", wrap: true });
        if (col.dept) put(col.dept, (l.s.department || "").trim(), { bold: true, wrap: true });
        put(col.batch, l.batch.trainers.length ? `${batchCaption(l.batch)}\n${l.batch.trainers.join(" & ")}` : batchCaption(l.batch), { bold: true, wrap: true });
        put(col.email, l.s.email || "", { h: "left", wrap: true });
        const phone = (l.s.phone || "").replace(/\s+/g, "");
        put(col.phone, /^\d{6,15}$/.test(phone) ? Number(phone) : phone, { wrap: true, fmt: "0" });

        let p = 0, a = 0, h = 0;
        dayKeys.forEach((dk, k) => {
            const mark = marks.get(l.s._id)?.get(dk)?.status;
            if (mark === "P") p++;
            else if (mark === "A") a++;
            else if (mark === "H") h++;
            put(firstDay + k, mark || null, { bold: mark === "A", fill: mark === "A" ? FILL_ABSENT : undefined });
        });
        const wdRef = `${colName(sumCols.wd)}${r}`;
        const prRef = `${colName(sumCols.present)}${r}`;
        if (days.length) {
            put(sumCols.wd, { formula: `COLUMNS(${dayRange(r)})`, result: days.length });
            put(sumCols.present, { formula: `COUNTIF(${dayRange(r)},"P")+COUNTIF(${dayRange(r)},"H")*0.5`, result: p + h * 0.5 });
            put(sumCols.absent, { formula: `COUNTIF(${dayRange(r)},"A")+COUNTIF(${dayRange(r)},"H")*0.5`, result: a + h * 0.5 });
        } else {
            put(sumCols.wd, 0);
            put(sumCols.present, 0);
            put(sumCols.absent, 0);
        }
        put(sumCols.pct, {
            formula: `IF(${wdRef}=0,0,${prRef}/${wdRef})`,
            result: days.length ? (p + h * 0.5) / days.length : 0,
        }, { bold: true, fmt: "0%" });
    });

    // Batch & Trainers merges down its students.
    const lastRow = FIRST_ROW + lines.length - 1;
    for (const [start, len] of runs(lines, (l) => l.batch.id || l.batch.name)) {
        merge(FIRST_ROW + start, col.batch, FIRST_ROW + start + len - 1, col.batch);
        // A one-student batch still shows its trainers on a second line.
        if (len === 1 && lines[start].batch.trainers.length) ws.getRow(FIRST_ROW + start).height = 34;
    }

    // Absences stay bold on red when someone edits a cell, as in the sample.
    if (lines.length && days.length) {
        ws.addConditionalFormatting({
            ref: `${colName(firstDay)}${FIRST_ROW}:${colName(lastDay)}${lastRow}`,
            rules: [
                { type: "containsText", operator: "containsText", text: "A", priority: 1, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: FILL_ABSENT } }, font: { bold: true } } },
            ],
        });
    }

    // Each day's Status count, two rows under the students.
    if (days.length) {
        const top = (lines.length ? lastRow : FIRST_ROW - 1) + 3;
        const colRange = (c: number) => `${colName(c)}${FIRST_ROW}:${colName(c)}${Math.max(lastRow, FIRST_ROW)}`;
        const count = (k: number, status: string) =>
            lines.filter((l) => marks.get(l.s._id)?.get(dayKeys[k])?.status === status).length;

        const label = (r: number, text: string, fill?: string) => {
            const cell = ws.getCell(r, col.phone);
            cell.value = text;
            style(cell, { bold: true, size: 11, fill });
        };
        label(top, "Status", FILL_HEAD);
        days.forEach((d, k) => {
            const cell = ws.getCell(top, firstDay + k);
            cell.value = d;
            style(cell, { bold: true, fill: FILL_STATUS_DATE, fmt: "d-mmm-yy" });
        });
        // The sample's rows. The LMS marks P / A / H; OD and Late Entry count
        // whatever is typed into the sheet afterwards.
        const rowsOf: { text: string; fill?: string; code: string }[] = [
            { text: "Present", code: "P" },
            { text: "Absent", fill: FILL_ABSENT, code: "A" },
            { text: "OD", fill: FILL_OD, code: "OD" },
            { text: "Half Day", fill: FILL_HALF, code: "H" },
            { text: "Late Entry", fill: FILL_LATE, code: "Late Entry" },
        ];
        rowsOf.forEach((spec, i) => {
            const r = top + 1 + i;
            label(r, spec.text, spec.fill);
            days.forEach((_, k) => {
                const cell = ws.getCell(r, firstDay + k);
                cell.value = lines.length ? { formula: `COUNTIF(${colRange(firstDay + k)},"${spec.code}")`, result: count(k, spec.code) } : 0;
                style(cell);
            });
        });
        const totalRow = top + 1 + rowsOf.length;
        label(totalRow, "Total", FILL_TOTAL);
        days.forEach((_, k) => {
            const c = firstDay + k;
            const cell = ws.getCell(totalRow, c);
            cell.value = {
                formula: `SUM(${colName(c)}${top + 1}:${colName(c)}${totalRow - 1})`,
                result: lines.length ? rowsOf.reduce((sum, spec) => sum + count(k, spec.code), 0) : 0,
            };
            style(cell, { bold: true, size: 11, fill: FILL_TOTAL });
        });
        const genCell = ws.getCell(totalRow + 3, col.phone);
        const now = new Date();
        genCell.value = `Generated on ${String(now.getDate()).padStart(2, "0")}-${MONTHS[now.getMonth()]}-${now.getFullYear()}`;
        genCell.font = { name: FONT, size: 11, bold: true };
    }

    const width = (c: number, w: number) => { ws.getColumn(c).width = w; };
    width(col.sno, 7);
    width(col.name, 24);
    if (col.dept) width(col.dept, 14.5);
    width(col.batch, 20);
    width(col.email, 40);
    width(col.phone, 20);
    for (let c = firstDay; c <= lastDay; c++) width(c, 13);
    width(sumStart - 2, 9);
    width(sumStart - 1, 9);
    width(sumCols.wd, 13);
    width(sumCols.present, 13);
    width(sumCols.absent, 13);
    width(sumCols.pct, 12.6);

    // ── Sheet 2 · Leave Reason ───────────────────────────────────────────
    type Leave = { dk: string; l: SheetLine; reason: string };
    const leaves: Leave[] = [];
    for (const dk of dayKeys) {
        for (const l of lines) {
            const m = marks.get(l.s._id)?.get(dk);
            if (m?.status === "A") leaves.push({ dk, l, reason: m.reason });
        }
    }
    const showReason = leaves.some((lv) => lv.reason);
    const lr = wb.addWorksheet("Leave Reason", { views: [{ state: "frozen", ySplit: 1, showGridLines: false }] });
    const lrHeads = ["Date", "Name", ...(showDept ? ["Department"] : []), "Batch", ...(showReason ? ["Reason"] : [])];
    lrHeads.forEach((h, i) => {
        const cell = lr.getCell(1, i + 1);
        cell.value = h;
        style(cell, { bold: true, fill: FILL_HEAD });
    });
    const lrCol = { date: 1, name: 2, dept: showDept ? 3 : 0, batch: showDept ? 4 : 3, reason: showReason ? (showDept ? 5 : 4) : 0 };
    if (!leaves.length) {
        lr.mergeCells(2, 1, 2, lrHeads.length);
        const cell = lr.getCell(2, 1);
        cell.value = "No absences in this period";
        style(cell);
    }
    leaves.forEach((lv, i) => {
        const r = 2 + i;
        const put = (c: number, value: import("exceljs").CellValue, opts: Parameters<typeof style>[1] = {}) => {
            const cell = lr.getCell(r, c);
            cell.value = value;
            style(cell, opts);
        };
        put(lrCol.date, keyToDate(lv.dk), { fmt: "dd-mmm-yy" });
        put(lrCol.name, lv.l.name, { h: "left" });
        if (lrCol.dept) put(lrCol.dept, (lv.l.s.department || "").trim(), { bold: true });
        put(lrCol.batch, batchCaption(lv.l.batch), { bold: true });
        if (lrCol.reason) put(lrCol.reason, lv.reason || "", { h: "left", wrap: true });
    });
    for (const [start, len] of runs(leaves, (lv) => lv.dk)) {
        if (len > 1) lr.mergeCells(2 + start, lrCol.date, 1 + start + len, lrCol.date);
        const day = leaves.slice(start, start + len);
        for (const [s2, len2] of runs(day, (lv) => lv.l.batch.id || lv.l.batch.name)) {
            if (len2 > 1) lr.mergeCells(2 + start + s2, lrCol.batch, 1 + start + s2 + len2, lrCol.batch);
        }
    }
    lr.getColumn(lrCol.date).width = 12;
    lr.getColumn(lrCol.name).width = 24;
    if (lrCol.dept) lr.getColumn(lrCol.dept).width = 13;
    lr.getColumn(lrCol.batch).width = 22;
    if (lrCol.reason) lr.getColumn(lrCol.reason).width = 44;

    // ── Sheet 3 · Total Count ────────────────────────────────────────────
    const tc = wb.addWorksheet("Total Count", { views: [{ showGridLines: false }] });
    const tcHeads = ["S.No", ...(showDept ? ["Specialisation"] : []), "Batch", "No Of Students", "Trainer/s"];
    tcHeads.forEach((h, i) => {
        const cell = tc.getCell(1, i + 1);
        cell.value = h;
        style(cell, { bold: true, fill: FILL_HEAD, wrap: true });
    });
    const batchRuns = runs(lines, (l) => l.batch.id || l.batch.name);
    batchRuns.forEach(([start, len], i) => {
        const b = lines[start].batch;
        const depts = [...new Set(lines.slice(start, start + len).map((l) => (l.s.department || "").trim()).filter(Boolean))];
        const values: import("exceljs").CellValue[] = [i + 1, ...(showDept ? [depts.join(", ")] : []), batchCaption(b), len, b.trainers.join(" & ")];
        values.forEach((v, c) => {
            const cell = tc.getCell(2 + i, c + 1);
            cell.value = v;
            style(cell, { h: c === values.length - 1 ? "left" : "center", wrap: true });
        });
    });
    const tcTotal = 2 + batchRuns.length;
    const countCol = showDept ? 4 : 3;
    tc.getCell(tcTotal, countCol - 1).value = "Total";
    style(tc.getCell(tcTotal, countCol - 1), { bold: true, fill: FILL_TOTAL });
    tc.getCell(tcTotal, countCol).value = batchRuns.length
        ? { formula: `SUM(${colName(countCol)}2:${colName(countCol)}${tcTotal - 1})`, result: lines.length }
        : 0;
    style(tc.getCell(tcTotal, countCol), { bold: true, fill: FILL_TOTAL });
    tcHeads.forEach((h, i) => { tc.getColumn(i + 1).width = h === "Trainer/s" ? 36 : h === "S.No" ? 7 : 18; });

    addModuleWiseSheet(wb, { src, lines, dayKeys, marks, showDept, title, period, style });

    const range = src.from === src.to ? src.from : `${src.from}_to_${src.to}`;
    return { wb, filename: `${fileSafe(title)}-Attendance Summary-${range}.xlsx` };
}

// ── Sheet 4 · Module Wise ──────────────────────────────────────────────────
// One row per student, as on Attendance. Per module of the Program Calendar
// (in teaching order), under a band with the module's dates: one column per
// day from its first to its last that the calendar has a session for it
// ("7-Dec-26", with a filter dropdown) — holidays, Sundays (the calendar's
// "Sunday Off") and cancelled days have none, so they get no column; a
// Saturday class does. Each holds the student's mark, then Days · Present ·
// Absent · Percentage over those days that are the Attendance sheet's working
// days, counted the way it counts (a half day is ½ present, ½ absent); a
// Saturday nobody marked is shown in grey and not counted, as there. A date
// that is not the module's day for the student's batch reads "-". A day that
// teaches two modules counts in both. Marked days the calendar gives no
// module get their own group; Overall closes the row with the Attendance
// sheet's own totals.
type MarkMap = Map<string, Map<string, { status: WorkbookStatus; reason: string }>>;
type StyleFn = (
    cell: import("exceljs").Cell,
    opts?: { bold?: boolean; size?: number; fill?: string; color?: string; h?: "left" | "center"; wrap?: boolean; fmt?: string },
) => void;

const OTHER_GROUP = "\u0000other";
const ALL_GROUP = "\u0000all";
const FILL_DATE_HEAD = "FFF2BDBD";
const FILL_IDLE = "FFEDEDED";

function addModuleWiseSheet(
    wb: Workbook,
    ctx: {
        src: AttendanceWorkbookSource; lines: SheetLine[]; dayKeys: string[]; marks: MarkMap;
        showDept: boolean; title: string; period: string; style: StyleFn;
    },
): void {
    const { src, lines, dayKeys, marks, showDept, title, period, style } = ctx;
    const mw = wb.addWorksheet("Module Wise", {
        views: [{ state: "frozen", xSplit: 2, ySplit: 3, zoomScale: 75, showGridLines: false }],
        pageSetup: {
            orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
            printTitlesRow: "1:3",
            margins: { left: 0.5, right: 0.5, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 },
        },
    });
    const band = (r1: number, c1: number, r2: number, c2: number, value: string, fill: string, opts: { size?: number; color?: string } = {}) => {
        if (r2 > r1 || c2 > c1) mw.mergeCells(r1, c1, r2, c2);
        for (let r = r1; r <= r2; r++) {
            for (let c = c1; c <= c2; c++) style(mw.getCell(r, c), { bold: true, size: opts.size ?? 14, fill, color: opts.color, wrap: true });
        }
        mw.getCell(r1, c1).value = value;
    };

    // Each student's batch calendar: day → modules. A batch the server does
    // not know reads the common calendar.
    const schedule = src.moduleSchedule;
    const byBatch = new Map((schedule?.batches || []).map((b) => [b.batchId, b.days]));
    const daysOf = (l: SheetLine) => byBatch.get(l.batch.id) || byBatch.get("") || {};
    // Every calendar day of the report's dates, not only its working days: a
    // Saturday class is the module's day too.
    const inRange = (dk: string) => dk >= src.from && dk <= src.to;
    const working = new Set(dayKeys);

    // Per student: module → its calendar days in range, and the working days
    // with no module.
    const perLine = lines.map((l) => {
        const bd = daysOf(l);
        const byModule = new Map<string, Set<string>>();
        const other = new Set<string>();
        for (const dk of dayKeys) if (!(bd[dk] || []).length) other.add(dk);
        for (const [dk, names] of Object.entries(bd)) {
            if (!inRange(dk)) continue;
            for (const n of names) {
                const set = byModule.get(n);
                if (set) set.add(dk);
                else byModule.set(n, new Set([dk]));
            }
        }
        return { byModule, other };
    });
    // Each module's days in range, over the batches on the sheet — its columns.
    const moduleDates = new Map<string, Set<string>>();
    for (const bd of new Set(lines.map(daysOf))) {
        for (const [dk, names] of Object.entries(bd)) {
            if (!inRange(dk)) continue;
            for (const n of names) {
                const set = moduleDates.get(n);
                if (set) set.add(dk);
                else moduleDates.set(n, new Set([dk]));
            }
        }
    }
    const known = schedule?.modules || [];
    const modules = [...known, ...[...moduleDates.keys()].filter((n) => !known.includes(n))].filter((n) => moduleDates.has(n));
    // Days marked for someone whose batch's calendar has no module that day.
    const otherDates = dayKeys.filter((dk) => lines.some((l, i) => perLine[i].other.has(dk) && marks.get(l.s._id)?.has(dk)));

    const infoHeads = ["S.NO", "Student Name", ...(showDept ? ["Specialization"] : []), "Batch & Trainers"];
    const nInfo = infoHeads.length;
    const col = { sno: 1, name: 2, dept: showDept ? 3 : 0, batch: showDept ? 4 : 3 };
    const sorted = (set: Set<string>) => [...set].sort();
    const spanText = (dates: string[]) => `${dateWords(dates[0])} – ${dateWords(dates[dates.length - 1])}`;
    type Group = { key: string; text: string; dates: string[]; start: number };
    const groups: Group[] = [];
    let next = nInfo + 1;
    const addGroup = (key: string, text: string, dates: string[]) => {
        groups.push({ key, text, dates, start: next });
        next += dates.length + 4;
    };
    for (const m of modules) {
        const dates = sorted(moduleDates.get(m)!);
        addGroup(m, `${m}\n${spanText(dates)}`, dates);
    }
    if (otherDates.length) addGroup(OTHER_GROUP, "Not in Program Calendar", otherDates);
    addGroup(ALL_GROUP, `Overall\n${dateWords(src.from)} – ${dateWords(src.to)}`, []);
    const lastCol = next - 1;

    band(1, 1, 1, Math.max(lastCol, nInfo + 4), `${title}\nModule Wise Attendance\n${period}`, FILL_TITLE);
    mw.getRow(1).height = 56.25;
    // A little wider than Attendance: each header carries a filter dropdown.
    const widths = () => {
        mw.getColumn(col.sno).width = 9;
        mw.getColumn(col.name).width = 24;
        if (col.dept) mw.getColumn(col.dept).width = 14.5;
        mw.getColumn(col.batch).width = 20;
    };

    // Nothing to divide the days by: say why, rather than an empty table.
    if (!modules.length) {
        const why = schedule === null || schedule === undefined
            ? "The Program Calendar could not be loaded — download again to see attendance by module."
            : "No module of the Program Calendar falls in these dates. Save the calendar's start date, sessions and module hours to see attendance by module.";
        band(2, 1, 2, nInfo + 4, why, "FFFFFFFF", { size: 12 });
        mw.getRow(2).height = 40;
        widths();
        for (let c = nInfo + 1; c <= nInfo + 4; c++) mw.getColumn(c).width = 14;
        return;
    }

    // Row 2 — "Module" over the student columns, each module over its own.
    band(2, 1, 2, nInfo, "Module", FILL_MODULE);
    groups.forEach((g, i) => {
        const overall = g.key === ALL_GROUP;
        band(2, g.start, 2, g.start + g.dates.length + 3, g.text, overall ? FILL_SUMMARY : i % 2 ? FILL_COURSE_ALT : FILL_COURSE, { size: 12, color: overall ? "FFFFFFFF" : undefined });
    });
    mw.getRow(2).height = 48.75;
    // Row 3 — headers: the student columns, each module's dates, its counts.
    infoHeads.forEach((h, i) => {
        const cell = mw.getCell(3, i + 1);
        cell.value = h;
        style(cell, { bold: true, fill: FILL_HEAD, wrap: true });
    });
    groups.forEach((g) => {
        const overall = g.key === ALL_GROUP;
        g.dates.forEach((dk, k) => {
            const cell = mw.getCell(3, g.start + k);
            cell.value = keyToDate(dk);
            style(cell, { bold: true, fill: FILL_DATE_HEAD, fmt: "d-mmm-yy" });
        });
        ["Days", "Present", "Absent", "Percentage"].forEach((h, k) => {
            const cell = mw.getCell(3, g.start + g.dates.length + k);
            cell.value = h;
            style(cell, { bold: true, size: 11, fill: overall ? FILL_SUMMARY : FILL_HEAD, color: overall ? "FFFFFFFF" : undefined, wrap: true });
        });
    });
    mw.getRow(3).height = 36;

    // Students.
    const FIRST_ROW = 4;
    lines.forEach((l, i) => {
        const r = FIRST_ROW + i;
        mw.getRow(r).height = 17.1;
        const put = (c: number, value: import("exceljs").CellValue, opts: Parameters<StyleFn>[1] = {}) => {
            const cell = mw.getCell(r, c);
            cell.value = value;
            style(cell, opts);
        };
        put(col.sno, i + 1);
        put(col.name, l.name, { h: "left", wrap: true });
        if (col.dept) put(col.dept, (l.s.department || "").trim(), { bold: true, wrap: true });
        put(col.batch, l.batch.trainers.length ? `${batchCaption(l.batch)}\n${l.batch.trainers.join(" & ")}` : batchCaption(l.batch), { bold: true, wrap: true });

        const mine = marks.get(l.s._id);
        groups.forEach((g) => {
            // The student's own days of this group (their batch's calendar).
            const own = g.key === ALL_GROUP ? new Set(dayKeys)
                : g.key === OTHER_GROUP ? new Set(otherDates.filter((dk) => perLine[i].other.has(dk)))
                : perLine[i].byModule.get(g.key) || new Set<string>();
            g.dates.forEach((dk, k) => {
                if (!own.has(dk)) {
                    put(g.start + k, "-", { color: "FF808080" });
                    return;
                }
                const mark = mine?.get(dk)?.status;
                // A Saturday nobody marked: shown, not counted.
                const idle = !working.has(dk);
                put(g.start + k, mark || null, { bold: mark === "A", fill: mark === "A" ? FILL_ABSENT : idle ? FILL_IDLE : undefined });
            });
            const c1 = g.start + g.dates.length;
            const counted = [...own].filter((dk) => working.has(dk));
            if (!counted.length) {
                for (let k = 0; k < 4; k++) put(c1 + k, "-");
                return;
            }
            let p = 0, a = 0, h = 0;
            for (const dk of counted) {
                const mark = mine?.get(dk)?.status;
                if (mark === "P") p++;
                else if (mark === "A") a++;
                else if (mark === "H") h++;
            }
            put(c1, counted.length);
            put(c1 + 1, p + h * 0.5);
            put(c1 + 2, a + h * 0.5, { bold: a > 0, color: a > 0 ? "FFC00000" : undefined });
            put(c1 + 3, (p + h * 0.5) / counted.length, { bold: true, fmt: "0%" });
        });
    });
    // Batch & Trainers merges down its students, as on Attendance.
    for (const [start, len] of runs(lines, (l) => l.batch.id || l.batch.name)) {
        if (len > 1) mw.mergeCells(FIRST_ROW + start, col.batch, FIRST_ROW + start + len - 1, col.batch);
        if (len === 1 && lines[start].batch.trainers.length) mw.getRow(FIRST_ROW + start).height = 34;
    }
    // A filter dropdown on every header, as on the team's sheet.
    const lastRow = FIRST_ROW + Math.max(lines.length, 1) - 1;
    mw.autoFilter = `A3:${colName(lastCol)}${lastRow}`;

    // How the days were counted, under the table.
    const noteRow = lastRow + 2;
    mw.mergeCells(noteRow, 1, noteRow, Math.min(lastCol, nInfo + 12));
    const note = mw.getCell(noteRow, 1);
    note.value =
        "Dates = the days the Program Calendar teaches the module (holidays and Sundays have no class, so no column). " +
        "\"-\" = not that module's day for the student's batch; grey = a Saturday nobody marked, not counted, as on Attendance. " +
        "A day that teaches two modules counts in both. A half day counts ½ present and ½ absent.";
    note.font = { name: FONT, size: 10, italic: true, color: { argb: "FF555555" } };
    note.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    mw.getRow(noteRow).height = 30;

    widths();
    for (const g of groups) {
        g.dates.forEach((_, k) => { mw.getColumn(g.start + k).width = 13; });
        const c1 = g.start + g.dates.length;
        mw.getColumn(c1).width = 9;
        mw.getColumn(c1 + 1).width = 10;
        mw.getColumn(c1 + 2).width = 10;
        mw.getColumn(c1 + 3).width = 12.6;
    }
}
