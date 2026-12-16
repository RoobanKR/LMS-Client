// An ExcelJS workbook as plain grids — what the Print Preview's Excel View
// draws and prints. Each sheet keeps Excel's column widths and row heights,
// its merged cells, fills, fonts, alignment, borders and frozen panes, so the
// view shows the very sheet the Excel download writes.

import type { Border, Cell, CellValue, Workbook, Worksheet } from "exceljs";

export interface GridEdge {
  width: number;
  color: string;
}

export interface GridCell {
  /** 1-based, as in Excel. */
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  text: string;
  /** A number: right-aligned unless the cell sets its own alignment. */
  numeric: boolean;
  fill?: string;
  color?: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** In points. */
  size: number;
  font: string;
  align?: "left" | "center" | "right";
  valign: "top" | "middle" | "bottom";
  wrap: boolean;
  top?: GridEdge;
  left?: GridEdge;
  /** The line on the cell's right / bottom: its own, else its neighbour's. */
  right?: GridEdge;
  bottom?: GridEdge;
  /** A header of the sheet's filter range: Excel draws a dropdown on it. */
  filter?: boolean;
}

export interface SheetGrid {
  name: string;
  /** Pixels, one per column. */
  widths: number[];
  /** Pixels, one per row. */
  heights: number[];
  /** Each row's cells; a merged range is its top-left cell alone. */
  rows: GridCell[][];
  frozenRows: number;
  frozenCols: number;
}

/** Excel's column width (characters) and row height (points) in pixels. */
export const columnPx = (width?: number) => Math.round((width || 8.43) * 7 + 5);
export const rowPx = (height?: number) => Math.round((height || 15) * (4 / 3));

const colour = (c?: { argb?: string }) =>
  c?.argb && /^[0-9a-f]{8}$/i.test(c.argb) ? `#${c.argb.slice(2)}` : undefined;

const edge = (b?: Partial<Border>): GridEdge | undefined => {
  if (!b?.style) return undefined;
  const width = b.style === "thick" ? 3 : b.style === "medium" || b.style === "mediumDashed" ? 2 : 1;
  return { width, color: colour(b.color) || "#000000" };
};

/** A percent format ("0%", "0.0%") as Excel shows it — 0.875 → "88%"; null
 *  for any other format, which keeps the plain number. */
const percentText = (n: number, numFmt?: string): string | null => {
  const m = /^0(?:\.(0+))?%$/.exec(String(numFmt || "").trim());
  if (!m) return null;
  return `${Number((n * 100).toPrecision(12)).toFixed(m[1]?.length || 0)}%`;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A date format ("d-mmm-yy" → 7-Dec-26, "dd/mm/yyyy") as Excel shows it —
 *  the stored instant's UTC day, as Excel reads it; null for any other format. */
const dateText = (d: Date, numFmt?: string): string | null => {
  const f = String(numFmt || "").trim();
  if (!f || Number.isNaN(d.getTime()) || !/^(?:yyyy|yy|mmm|mm|dd|d|[-/ .])+$/i.test(f)) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return f.replace(/yyyy|yy|mmm|mm|dd|d/gi, (t) => {
    switch (t.toLowerCase()) {
      case "yyyy": return String(d.getUTCFullYear());
      case "yy": return pad(d.getUTCFullYear() % 100);
      case "mmm": return MONTHS[d.getUTCMonth()];
      case "mm": return pad(d.getUTCMonth() + 1);
      case "dd": return pad(d.getUTCDate());
      default: return String(d.getUTCDate());
    }
  });
};

function textOf(value: CellValue, numFmt?: string): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return percentText(value, numFmt) ?? String(Math.round(value * 1e6) / 1e6);
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) return dateText(value, numFmt) ?? value.toLocaleDateString();
  if ("richText" in value) return value.richText.map((r) => r.text).join("");
  if ("formula" in value || "sharedFormula" in value) return textOf((value as { result?: CellValue }).result ?? null, numFmt);
  if ("hyperlink" in value) return String(value.text ?? value.hyperlink);
  if ("error" in value) return String(value.error);
  return "";
}

const decode = (address: string) => {
  const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(address.toUpperCase());
  if (!m) return { row: 0, col: 0 };
  let col = 0;
  for (const ch of m[1]) col = col * 26 + ch.charCodeAt(0) - 64;
  return { row: Number(m[2]), col };
};

/** "A", "B" … "Z", "AA" — the column's letters. */
export function columnLetters(col: number): string {
  let out = "";
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
  return out;
}

/** The header row and columns of the sheet's filter range, if it has one. */
function filterHead(ws: Worksheet): { row: number; c1: number; c2: number } | null {
  const af = ws.autoFilter as unknown;
  const pos = (v: unknown) =>
    typeof v === "string" ? decode(v)
      : v && typeof v === "object" && "row" in v ? { row: Number((v as { row: number }).row), col: Number((v as { column?: number }).column) }
      : null;
  let from: { row: number; col: number } | null = null;
  let to: { row: number; col: number } | null = null;
  if (typeof af === "string") [from, to] = af.split(":").map(decode);
  else if (af && typeof af === "object") {
    from = pos((af as { from?: unknown }).from);
    to = pos((af as { to?: unknown }).to);
  }
  if (!from?.row || !from.col) return null;
  return { row: from.row, c1: from.col, c2: to?.col || from.col };
}

export function sheetGrid(ws: Worksheet): SheetGrid {
  const filter = filterHead(ws);
  // Merged ranges: the top-left cell's span, and every cell they cover.
  const spans = new Map<string, { rowSpan: number; colSpan: number }>();
  const covered = new Set<string>();
  let lastCol = ws.columnCount;
  let lastRow = ws.rowCount;
  for (const range of ws.model.merges || []) {
    const [a, b] = String(range).split(":").map(decode);
    if (!a.row || !b?.row) continue;
    spans.set(`${a.row},${a.col}`, { rowSpan: b.row - a.row + 1, colSpan: b.col - a.col + 1 });
    for (let r = a.row; r <= b.row; r++) {
      for (let c = a.col; c <= b.col; c++) if (r !== a.row || c !== a.col) covered.add(`${r},${c}`);
    }
    lastCol = Math.max(lastCol, b.col);
    lastRow = Math.max(lastRow, b.row);
  }

  const raw = new Map<string, { cell: Cell; rowSpan: number; colSpan: number }>();
  const masterAt = new Map<string, string>();
  for (let r = 1; r <= lastRow; r++) {
    for (let c = 1; c <= lastCol; c++) {
      const key = `${r},${c}`;
      if (covered.has(key)) continue;
      const span = spans.get(key) || { rowSpan: 1, colSpan: 1 };
      raw.set(key, { cell: ws.getCell(r, c), ...span });
      for (let rr = r; rr < r + span.rowSpan; rr++) {
        for (let cc = c; cc < c + span.colSpan; cc++) masterAt.set(`${rr},${cc}`, key);
      }
    }
  }
  const borderOf = (key: string | undefined) => (key ? raw.get(key)?.cell.border : undefined);

  const rows: GridCell[][] = [];
  for (let r = 1; r <= lastRow; r++) {
    const line: GridCell[] = [];
    for (let c = 1; c <= lastCol; c++) {
      const key = `${r},${c}`;
      const entry = raw.get(key);
      if (!entry) continue;
      const { cell, rowSpan, colSpan } = entry;
      const font = cell.font || {};
      const fill = cell.fill && cell.fill.type === "pattern" && cell.fill.pattern !== "none" ? colour(cell.fill.fgColor) : undefined;
      const al = cell.alignment || {};
      const own = cell.border || {};
      const horizontal = al.horizontal === "left" || al.horizontal === "center" || al.horizontal === "right"
        ? al.horizontal
        : al.horizontal === "centerContinuous" ? "center" : undefined;
      line.push({
        row: r, col: c, rowSpan, colSpan,
        text: textOf(cell.value, cell.numFmt),
        numeric: typeof cell.value === "number",
        fill,
        color: colour(font.color),
        bold: Boolean(font.bold),
        italic: Boolean(font.italic),
        underline: Boolean(font.underline),
        size: font.size || 11,
        font: font.name || "Calibri",
        align: horizontal,
        valign: al.vertical === "top" ? "top" : al.vertical === "middle" ? "middle" : "bottom",
        wrap: Boolean(al.wrapText),
        top: r === 1 ? edge(own.top) : undefined,
        left: c === 1 ? edge(own.left) : undefined,
        right: edge(own.right) || edge(borderOf(masterAt.get(`${r},${c + colSpan}`))?.left),
        bottom: edge(own.bottom) || edge(borderOf(masterAt.get(`${r + rowSpan},${c}`))?.top),
        ...(filter && r === filter.row && c >= filter.c1 && c <= filter.c2 ? { filter: true } : {}),
      });
    }
    rows.push(line);
  }

  const view = (ws.views || [])[0] as { state?: string; xSplit?: number; ySplit?: number } | undefined;
  const frozen = view?.state === "frozen";
  return {
    name: ws.name,
    widths: Array.from({ length: lastCol }, (_, i) => columnPx(ws.getColumn(i + 1).width)),
    heights: Array.from({ length: lastRow }, (_, i) => rowPx(ws.getRow(i + 1).height)),
    rows,
    frozenRows: frozen ? Math.min(view?.ySplit || 0, lastRow) : 0,
    frozenCols: frozen ? Math.min(view?.xSplit || 0, lastCol) : 0,
  };
}

/** Every visible sheet of the workbook, in tab order. */
export function workbookGrids(wb: Workbook): SheetGrid[] {
  return wb.worksheets.filter((ws) => ws.state !== "hidden" && ws.state !== "veryHidden").map(sheetGrid);
}

// ── Cell look, shared by the view and the printout ─────────────────────────
const GRIDLINE = "#d4d4d8";
const line = (e: GridEdge | undefined, grid: boolean) =>
  e ? `${e.width}px solid ${e.color}` : grid ? `1px solid ${GRIDLINE}` : "none";

/** The cell's CSS, as property → value. `grid`: draw Excel's light gridlines
 *  where the cell has no border of its own (the screen does, paper does not). */
export function cellCss(cell: GridCell, grid: boolean): Record<string, string> {
  const css: Record<string, string> = {
    "font-family": `${cell.font}, Arial, sans-serif`,
    "font-size": `${cell.size}pt`,
    "font-weight": cell.bold ? "700" : "400",
    "text-align": cell.align || (cell.numeric ? "right" : "left"),
    "vertical-align": cell.valign,
    "white-space": cell.wrap ? "pre-wrap" : "pre",
    "overflow-wrap": cell.wrap ? "anywhere" : "normal",
    overflow: "hidden",
    padding: "1px 3px",
    "line-height": "1.15",
    background: cell.fill || "#ffffff",
    color: cell.color || "#000000",
    "border-right": line(cell.right, grid),
    "border-bottom": line(cell.bottom, grid),
  };
  if (cell.italic) css["font-style"] = "italic";
  if (cell.underline) css["text-decoration"] = "underline";
  if (cell.top) css["border-top"] = line(cell.top, false);
  if (cell.left) css["border-left"] = line(cell.left, false);
  return css;
}

/** The same CSS for a React `style`. */
export const cellStyle = (cell: GridCell, grid: boolean): Record<string, string> =>
  Object.fromEntries(Object.entries(cellCss(cell, grid)).map(([k, v]) => [k.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase()), v]));

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The frozen rows repeat at the top of every printed page — when no merged
 *  cell runs from them into the rows below. */
const repeatableHead = (grid: SheetGrid) =>
  grid.frozenRows > 0
  && grid.rows.slice(0, grid.frozenRows).every((cells) => cells.every((c) => c.row + c.rowSpan - 1 <= grid.frozenRows));

/** Landscape A4 less 8 mm margins, in CSS pixels. */
const PRINT_WIDTH_PX = Math.floor(((297 - 16) / 25.4) * 96);
/** Fitting every column on the page's width is kept down to this size. */
const MIN_FIT = 0.7;
/** Past it, the sheet prints across pages at this size instead. */
const ACROSS_SCALE = 0.8;

export interface PrintSlice {
  /** The columns on these pages, 1-based: the frozen ones, then a run. */
  cols: number[];
  scale: number;
}

/** How a sheet goes on paper. A sheet that fits the page's width at 70 % or
 *  more is printed that way (Excel's "Fit All Columns on One Page"). A wider
 *  one is printed across pages at 80 %, a run of columns at a time, each run
 *  with the frozen columns before it (Excel's print titles). A run ends at
 *  the edge the fewest merged cells cross — between days when it can, else
 *  between two exercises of a day, never inside an exercise's columns while
 *  there is another edge. */
export function printSlices(grid: SheetGrid): PrintSlice[] {
  const n = grid.widths.length;
  const all = Array.from({ length: n }, (_, i) => i + 1);
  const total = grid.widths.reduce((a, b) => a + b, 0);
  const fit = PRINT_WIDTH_PX / Math.max(1, total);
  const lead = all.slice(0, grid.frozenCols);
  const leadWidth = lead.reduce((w, c) => w + grid.widths[c - 1], 0);
  const room = PRINT_WIDTH_PX / ACROSS_SCALE - leadWidth;
  if (fit >= MIN_FIT || n <= grid.frozenCols || room <= 0) return [{ cols: all, scale: Math.min(1, fit) }];

  // How many merged cells run across the edge after each column — a band
  // over the whole sheet (its title) aside: that one is cut on every page.
  const crossed = new Map<number, number>();
  for (const cells of grid.rows) {
    for (const cell of cells) {
      const end = cell.col + cell.colSpan - 1;
      if (cell.colSpan < 2 || (cell.col <= grid.frozenCols + 1 && end >= n)) continue;
      for (let c = cell.col; c < end; c++) crossed.set(c, (crossed.get(c) ?? 0) + 1);
    }
  }
  const runs: number[][] = [];
  let run: number[] = [];
  const widthOf = (cols: number[]) => cols.reduce((w, c) => w + grid.widths[c - 1], 0);
  for (let c = grid.frozenCols + 1; c <= n; c++) {
    if (run.length && widthOf(run) + grid.widths[c - 1] > room) {
      // Back to the edge the fewest cells cross (the latest of equals).
      let cut = run.length;
      let least = crossed.get(run[run.length - 1]) ?? 0;
      for (let i = run.length - 2; i >= 0 && least > 0; i--) {
        const here = crossed.get(run[i]) ?? 0;
        if (here < least) { least = here; cut = i + 1; }
      }
      runs.push(run.slice(0, cut));
      run = run.slice(cut);
    }
    run.push(c);
  }
  if (run.length) runs.push(run);
  return runs.map((r) => ({ cols: [...lead, ...r], scale: ACROSS_SCALE }));
}

/** One run of a sheet's columns, as a printed table. A merged cell partly in
 *  the run keeps the part that is. */
function sliceHtml(grid: SheetGrid, slice: PrintSlice): string {
  const shown = new Set(slice.cols);
  const cols = slice.cols.map((c) => `<col style="width:${grid.widths[c - 1]}px">`).join("");
  const width = slice.cols.reduce((w, c) => w + grid.widths[c - 1], 0);
  const rowHtml = (cells: GridCell[], i: number) => `<tr style="height:${grid.heights[i]}px">${cells.map((cell) => {
    let span = 0;
    for (let c = cell.col; c < cell.col + cell.colSpan; c++) if (shown.has(c)) span++;
    if (!span) return "";
    const css = Object.entries(cellCss(cell, false)).map(([k, v]) => `${k}:${v}`).join(";");
    const spans = `${cell.rowSpan > 1 ? ` rowspan="${cell.rowSpan}"` : ""}${span > 1 ? ` colspan="${span}"` : ""}`;
    return `<td${spans} style="${css}">${escapeHtml(cell.text)}</td>`;
  }).join("")}</tr>`;
  const head = repeatableHead(grid) ? grid.frozenRows : 0;
  return `<section class="sheet" style="zoom:${slice.scale.toFixed(4)}">
    <table style="width:${width}px"><colgroup>${cols}</colgroup>
      ${head ? `<thead>${grid.rows.slice(0, head).map(rowHtml).join("")}</thead>` : ""}
      <tbody>${grid.rows.slice(head).map((cells, i) => rowHtml(cells, i + head)).join("")}</tbody>
    </table>
  </section>`;
}

const sheetHtml = (grid: SheetGrid) => printSlices(grid).map((slice) => sliceHtml(grid, slice)).join("");

/** Prints the sheets as the Excel View shows them: landscape, the frozen
 *  header rows on every page, a wide sheet across pages (see printSlices),
 *  each sheet from a new page. */
export function printSheets(sheets: SheetGrid[], title: string) {
  const popup = window.open("", "_blank", "width=1100,height=800");
  if (!popup) throw new Error("Allow pop-ups to open the print preview.");
  popup.opener = null;
  popup.document.open();
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title || "Report")}</title>
  <style>
    @page { size: A4 landscape; margin: 8mm; }
    html, body { margin: 0; padding: 0; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
    .sheet { break-after: page; page-break-after: always; }
    .sheet:last-child { break-after: auto; page-break-after: auto; }
    table { border-collapse: separate; border-spacing: 0; table-layout: fixed; }
    tr { break-inside: avoid; page-break-inside: avoid; }
  </style></head><body>${sheets.map(sheetHtml).join("")}</body></html>`);
  popup.document.close();
  popup.addEventListener("afterprint", () => popup.close(), { once: true });
  setTimeout(() => { if (!popup.closed) { popup.focus(); popup.print(); } }, 300);
}
