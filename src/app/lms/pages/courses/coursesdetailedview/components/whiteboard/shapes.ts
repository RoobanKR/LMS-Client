// ─── Whiteboard: how the things on a board look, and where they are ─────────
// Every shape is one path, made from its two corners (a line: from its two
// ends). The same path draws it on the board, shows it on its button in "More
// tools" (WhiteboardBar.tsx) and says whether a click or the eraser is on it.
import type { BoardItem, ItemType, ShapeType } from "./boardStore"

/** What the trainer can choose. A circle and a square are an oval and a rectangle with equal sides. */
export type ShapeTool = ShapeType | "circle" | "square"

export const SHAPES: { title: string; shapes: [ShapeTool, string][] }[] = [
  { title: "Basic shapes", shapes: [
    ["circle", "Circle"], ["oval", "Oval"], ["square", "Square"], ["rect", "Rectangle"],
    ["round", "Rounded rectangle"], ["tri", "Triangle"], ["diamond", "Diamond"], ["hex", "Hexagon"],
  ] },
  { title: "Lines & arrows", shapes: [
    ["line", "Straight line"], ["dash", "Dashed line"], ["arc", "Arc"], ["elbow", "Elbow connector"],
    ["larrow", "Left arrow"], ["arrow", "Right arrow"], ["arrow2", "Double-ended arrow"], ["carrow", "Curved arrow"],
  ] },
  { title: "Diagram shapes", shapes: [
    ["cyl", "Cylinder"], ["para", "Parallelogram"], ["trap", "Trapezoid"], ["doc", "Document"],
    ["bubble", "Speech bubble"], ["cloud", "Cloud"], ["star", "Star"], ["heart", "Heart"],
  ] },
]
const NAMES = new Map(SHAPES.flatMap(g => g.shapes))
/** "Rounded rectangle"; undefined = the tool draws no shape. */
export const shapeName = (tool: string) => NAMES.get(tool as ShapeTool)
export const typeOf = (tool: ShapeTool): ShapeType => (tool === "circle" ? "oval" : tool === "square" ? "rect" : tool)

const LINES = new Set<ItemType>(["line", "dash", "arc", "elbow", "larrow", "arrow", "arrow2", "carrow"])
/** Goes from one end to the other; anything else fills the box between its corners. */
export const isLine = (t: ItemType) => LINES.has(t)
/** Its corners say all: not drawn point by point, and no letters. */
const isBox = (t: ItemType) => !LINES.has(t) && t !== "pen" && t !== "hl" && t !== "text"

// In a box of 100 x 100
const UNIT: Partial<Record<ItemType, string>> = {
  tri: "M50 0L100 100L0 100Z",
  diamond: "M50 0L100 50L50 100L0 50Z",
  hex: "M25 0L75 0L100 50L75 100L25 100L0 50Z",
  para: "M25 0L100 0L75 100L0 100Z",
  trap: "M22 0L78 0L100 100L0 100Z",
  doc: "M0 0L100 0L100 86C78 68 62 78 50 87C36 98 18 106 0 92Z",
  star: "M50 0L63 36.5L100 38.2L71 62.5L80.9 100L50 78.5L19.1 100L29 62.5L0 38.2L37 36.5Z",
  heart: "M50 100C20 74 0 54 0 28C0 10 12 0 27 0C37 0 45 6 50 16C55 6 63 0 73 0C88 0 100 10 100 28C100 54 80 74 50 100Z",
  cloud: "M25 100C10 100 0 88 0 73C0 58 9 47 21 45C21 20 35 0 54 0C70 0 82 12 84 32C94 35 100 48 100 64C100 85 90 100 76 100Z",
}

const n2 = (n: number) => Math.round(n * 100) / 100
/** A path with its numbers put in. */
const d = (parts: TemplateStringsArray, ...n: number[]) => parts.reduce((all, part, i) => all + part + (i < n.length ? n2(n[i]) : ""), "")

/** From (ax, ay) to (bx, by); `head` is how long an arrow's tip is. */
export function pathOf(t: ItemType, ax: number, ay: number, bx: number, by: number, head: number): string {
  if (isLine(t)) {
    const dx = bx - ax, dy = by - ay
    // How far a curve swings out to the side: up, on the way to the right
    const out = t === "arc" ? 0.5 : t === "carrow" ? 0.4 : 0
    const [cx, cy] = [(ax + bx) / 2 + dy * out, (ay + by) / 2 - dx * out]
    const tip = (x: number, y: number, fromX: number, fromY: number) => {
      const a = Math.atan2(y - fromY, x - fromX), long = Math.min(head, Math.max(head / 3, Math.hypot(dx, dy) * 0.6))
      const side = (turn: number): [number, number] => [x - long * Math.cos(a + turn), y - long * Math.sin(a + turn)]
      const [l, r] = [side(0.5), side(-0.5)]
      return d`M${l[0]} ${l[1]}L${x} ${y}L${r[0]} ${r[1]}`
    }
    const way = t === "elbow" ? d`M${ax} ${ay}L${(ax + bx) / 2} ${ay}L${(ax + bx) / 2} ${by}L${bx} ${by}`
      : out ? d`M${ax} ${ay}Q${cx} ${cy} ${bx} ${by}` : d`M${ax} ${ay}L${bx} ${by}`
    return way + (t === "arrow" || t === "arrow2" || t === "carrow" ? tip(bx, by, cx, cy) : "") + (t === "larrow" || t === "arrow2" ? tip(ax, ay, cx, cy) : "")
  }
  const l = Math.min(ax, bx), t0 = Math.min(ay, by), w = Math.abs(bx - ax), h = Math.abs(by - ay), r = l + w, b = t0 + h
  const unit = UNIT[t]
  if (unit) return unit.replace(/([\d.]+) ([\d.]+)/g, (_, x, y) => d`${l + (x / 100) * w} ${t0 + (y / 100) * h}`)
  if (t === "oval") {
    const cx = l + w / 2, cy = t0 + h / 2, kx = (w / 2) * 0.5523, ky = (h / 2) * 0.5523
    return d`M${l} ${cy}C${l} ${cy - ky} ${cx - kx} ${t0} ${cx} ${t0}C${cx + kx} ${t0} ${r} ${cy - ky} ${r} ${cy}` +
      d`C${r} ${cy + ky} ${cx + kx} ${b} ${cx} ${b}C${cx - kx} ${b} ${l} ${cy + ky} ${l} ${cy}Z`
  }
  if (t === "cyl") {
    const lid = Math.min(h * 0.17, w * 0.3), full = (lid * 4) / 3, up = t0 + lid, low = b - lid
    return d`M${l} ${up}C${l} ${up - full} ${r} ${up - full} ${r} ${up}C${r} ${up + full} ${l} ${up + full} ${l} ${up}` +
      d`L${l} ${low}C${l} ${low + full} ${r} ${low + full} ${r} ${low}L${r} ${up}`
  }
  if (t === "round" || t === "bubble") {
    const low = t === "bubble" ? t0 + h * 0.78 : b, c = Math.min(w, low - t0) * 0.22
    const tail = t === "bubble" ? d`L${l + Math.max(c, w * 0.44)} ${low}L${l + w * 0.2} ${b}L${l + Math.max(c, w * 0.24)} ${low}` : ""
    return d`M${l + c} ${t0}L${r - c} ${t0}Q${r} ${t0} ${r} ${t0 + c}L${r} ${low - c}Q${r} ${low} ${r - c} ${low}` + tail +
      d`L${l + c} ${low}Q${l} ${low} ${l} ${low - c}L${l} ${t0 + c}Q${l} ${t0} ${l + c} ${t0}Z`
  }
  return d`M${l} ${t0}L${r} ${t0}L${r} ${b}L${l} ${b}Z`
}

export const itemPath = (it: BoardItem) => pathOf(it.t, it.p[0], it.p[1], it.p[2] ?? it.p[0], it.p[3] ?? it.p[1], 10 + it.w * 3)

/** A path as lines from point to point: x, y, x, y… */
export function linesIn(path: string): number[][] {
  const lines: number[][] = []
  let on: number[] = []
  for (const [, cmd, rest] of path.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) || []).map(Number)
    if (cmd === "M") lines.push((on = [n[0], n[1]]))
    else if (cmd === "L") on.push(n[0], n[1])
    else if (cmd === "Z") on.push(on[0], on[1])
    else {
      const p = [on[on.length - 2], on[on.length - 1], ...n]
      for (let i = 1; i <= 12; i++) {
        const u = i / 12, v = 1 - u
        const k = cmd === "Q" ? [v * v, 2 * v * u, u * u] : [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u]
        on.push(k.reduce((s, m, j) => s + m * p[j * 2], 0), k.reduce((s, m, j) => s + m * p[j * 2 + 1], 0))
      }
    }
  }
  return lines
}

/** Made once for an item: a changed one is another object. */
const once = <T,>(make: (it: BoardItem) => T) => {
  const known = new WeakMap<BoardItem, T>()
  return (it: BoardItem): T => {
    if (!known.has(it)) known.set(it, make(it))
    return known.get(it)!
  }
}
export const linesOf = once(it => (it.t === "pen" || it.t === "hl" ? [it.p] : linesIn(itemPath(it))))

export type Box = [left: number, top: number, right: number, bottom: number]

export const LINE_HEIGHT = 1.25

export const FONT = "'Poppins','Segoe UI',system-ui,sans-serif"
let measure: CanvasRenderingContext2D | null | undefined
/** A text's letters: how thick they are. */
export const weightOf = (f?: string) => (f?.includes("b") ? 700 : 500)
/** How wide these letters are at size w. */
export function textWidth(s: string, w: number, weight = 500): number {
  if (measure === undefined) measure = document.createElement("canvas").getContext("2d")
  if (!measure) return s.length * 0.6 * w
  measure.font = `${weight} 100px ${FONT}`
  return (measure.measureText(s).width * w) / 100
}

/** Its box, without the thickness of its line. */
export const boxOf = once((it): Box => {
  if (it.t === "text") {
    const lines = (it.s || "").split("\n"), wide = it.f?.includes("b") ? 0.61 : 0.56
    return [it.p[0], it.p[1], it.p[0] + Math.max(...lines.map(l => l.length)) * it.w * wide, it.p[1] + lines.length * it.w * LINE_HEIGHT]
  }
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of isLine(it.t) ? linesOf(it) : [it.p]) {
    for (let i = 0; i < p.length; i += 2) {
      box[0] = Math.min(box[0], p[i]); box[2] = Math.max(box[2], p[i])
      box[1] = Math.min(box[1], p[i + 1]); box[3] = Math.max(box[3], p[i + 1])
    }
  }
  return box
})
const edge = (it: BoardItem) => (it.t === "text" || it.t === "img" || it.t === "file" ? 0 : it.w / 2)

/** The box around all of these. */
export const boxAround = (items: BoardItem[]): Box =>
  items.map(boxOf).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity])

/** How far to the right and down a drawing goes. */
export function extentOf(items: BoardItem[]): [number, number] {
  let right = 0, bottom = 0
  for (const it of items) {
    const b = boxOf(it)
    right = Math.max(right, b[2] + edge(it))
    bottom = Math.max(bottom, b[3] + edge(it))
  }
  return [right, bottom]
}

/** How far x, y is from the line between two points. */
export const toSegment = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0
  return Math.hypot(x - ax - t * dx, y - ay - t * dy)
}

/** x, y is in this box, or no further than `reach` from it. */
export const within = ([l, t, r, b]: Box, x: number, y: number, reach = 0) => x >= l - reach && x <= r + reach && y >= t - reach && y <= b + reach

/** The place x, y is on this item's line (within `reach`), or on its text, photo or file. */
export function touches(it: BoardItem, x: number, y: number, reach: number): boolean {
  const near = reach + edge(it)
  if (!within(boxOf(it), x, y, near)) return false
  if (it.t === "text" || it.t === "img" || it.t === "file") return true
  return linesOf(it).some(p => {
    if (p.length === 2) return Math.hypot(x - p[0], y - p[1]) <= near
    for (let i = 2; i < p.length; i += 2) if (toSegment(x, y, p[i - 2], p[i - 1], p[i], p[i + 1]) <= near) return true
    return false
  })
}

/** What a click at x, y means: the topmost thing there, else the smallest shape around it. */
export function itemAt(items: BoardItem[], x: number, y: number, reach: number): BoardItem | undefined {
  for (let i = items.length - 1; i >= 0; i--) if (touches(items[i], x, y, reach)) return items[i]
  const size = ([l, t, r, b]: Box) => (r - l) * (b - t)
  return items.filter(it => isBox(it.t) && within(boxOf(it), x, y)).sort((a, b) => size(boxOf(a)) - size(boxOf(b)))[0]
}

const n1 = (n: number) => Math.round(n * 10) / 10

export const moved = (items: BoardItem[], dx: number, dy: number): BoardItem[] =>
  items.map(it => ({ ...it, p: it.p.map((n, i) => n1(n + (i % 2 ? dy : dx))) }))

/** The places to drag, to make it bigger or smaller: a line's two ends, else the corners from the top left on. */
export const handlesOf = (items: BoardItem[]): [number, number][] => {
  if (items.length === 1 && isLine(items[0].t)) return [[items[0].p[0], items[0].p[1]], [items[0].p[2], items[0].p[3]]]
  const [l, t, r, b] = boxAround(items)
  return [[l, t], [r, t], [r, b], [l, b]]
}

const LEAST = 14
// Their letters and pictures would be pulled out of shape
const KEEPS = new Set<ItemType>(["text", "img", "file"])

/** With handle k moved by dx, dy; `even`: width and height stay in proportion. */
export function resized(items: BoardItem[], k: number, dx: number, dy: number, even: boolean): BoardItem[] {
  if (items.length === 1 && isLine(items[0].t)) {
    return [{ ...items[0], p: items[0].p.map((n, i) => (i >> 1 === k ? n1(n + (i % 2 ? dy : dx)) : n)) }]
  }
  const [l, t, r, b] = boxAround(items)
  const w = r - l, h = b - t, right = k === 1 || k === 2, low = k >= 2
  let sx = w ? Math.max(Math.min(1, LEAST / w), 1 + (right ? dx : -dx) / w) : 1
  let sy = h ? Math.max(Math.min(1, LEAST / h), 1 + (low ? dy : -dy) / h) : 1
  if (even || items.some(i => KEEPS.has(i.t))) sx = sy = w && h ? Math.max(sx, sy) : w ? sx : sy
  const ax = right ? l : r, ay = low ? t : b // the corner that stays
  return items.map(it => ({
    ...it,
    ...(it.t === "text" || it.t === "file" ? { w: Math.max(6, Math.min(200, n1(it.w * sx))) } : {}),
    p: it.p.map((n, i) => n1(i % 2 ? ay + (n - ay) * sy : ax + (n - ax) * sx)),
  }))
}

/** SVG path of a pen stroke, rounded through the middles between its points. */
export function strokePath(p: number[]): string {
  if (p.length < 4) return `M${p[0]} ${p[1]}h.01`
  let path = `M${p[0]} ${p[1]}`
  for (let i = 2; i < p.length - 2; i += 2) path += `Q${p[i]} ${p[i + 1]} ${n1((p[i] + p[i + 2]) / 2)} ${n1((p[i + 1] + p[i + 3]) / 2)}`
  return `${path}L${p[p.length - 2]} ${p[p.length - 1]}`
}
