// Reads a student's Excel / CSV file away from the page: a file made to hang or
// harm the reader only reaches this worker, which the viewer can stop.

import * as XLSX from "xlsx"

export type SheetData = { name: string; rows: string[][]; cut: boolean }
export type SheetRequest = { bytes?: ArrayBuffer; text?: string }
export type SheetReply = { sheets?: SheetData[]; error?: "password" | "unreadable" }

const MAX_ROWS = 500
const MAX_COLS = 60
const MAX_SHEETS = 40

self.onmessage = (e: MessageEvent<SheetRequest>) => {
  const reply = (r: SheetReply) => (self as unknown as Worker).postMessage(r)
  try {
    const { bytes, text } = e.data
    const opts = { sheetRows: MAX_ROWS + 1, cellFormula: false, cellHTML: false }
    // CSV text is shown as typed: no turning "1-2" into a date
    const book = text !== undefined
      ? XLSX.read(text, { ...opts, type: "string", raw: true })
      : XLSX.read(new Uint8Array(bytes!), { ...opts, type: "array" })

    reply({
      sheets: book.SheetNames.slice(0, MAX_SHEETS).map((name) => {
        const sheet = book.Sheets[name]
        const ref = sheet?.["!ref"]
        if (!ref) return { name, rows: [], cut: false }
        const full = XLSX.utils.decode_range((sheet as any)["!fullref"] || ref)
        const range = XLSX.utils.decode_range(ref)
        range.s = { r: 0, c: 0 }
        range.e = { r: Math.min(range.e.r, MAX_ROWS - 1), c: Math.min(range.e.c, MAX_COLS - 1) }
        const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "", blankrows: true, range })
        return {
          name,
          rows: rows.map((row) => Array.from({ length: range.e.c + 1 }, (_, i) => String(row[i] ?? "").slice(0, 2000))),
          cut: full.e.r > range.e.r || full.e.c > range.e.c,
        }
      }),
    })
  } catch (err: any) {
    reply({ error: /password|encrypt/i.test(err?.message || "") ? "password" : "unreadable" })
  }
}
