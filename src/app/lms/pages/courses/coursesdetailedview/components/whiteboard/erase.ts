// ─── Whiteboard: the eraser ──────────────────────────────────────────────────
// It takes away only what it is rubbed over, like on a real board: a line is cut
// there and the rest of it stays, of a typed text the letters under it go. What
// stays are things of their own from then on (Whiteboard.tsx puts them in place).
import type { BoardItem } from "./boardStore"
import { boxOf, LINE_HEIGHT, linesIn, linesOf, strokePath, textWidth, toSegment, weightOf } from "./shapes"

/** What is left of an item: another kind of item at times (a part of a circle is a pen's line). */
export type Rest = Partial<BoardItem> & { p: number[] }

const n1 = (n: number) => Math.round(n * 10) / 10
// How closely a cut is placed, and how far a line may be from what it was
const STEP = 1.5, OFF = 0.12
/** Numbers in one line, well under what the server takes (utils/whiteboard.js). */
const LONGEST = 7000

/** Without the points a straight line between their neighbours goes through anyway. */
function fewer(p: number[]): number[] {
  const keep = new Set([0, p.length - 2]), todo: [number, number][] = [[0, p.length - 2]]
  while (todo.length) {
    const [a, b] = todo.pop()!
    let far = OFF, at = -1
    for (let i = a + 2; i < b; i += 2) {
      const off = toSegment(p[i], p[i + 1], p[a], p[a + 1], p[b], p[b + 1])
      if (off > far) [far, at] = [off, i]
    }
    if (at >= 0) { keep.add(at); todo.push([a, at], [at, b]) }
  }
  return [...keep].sort((a, b) => a - b).flatMap(i => [p[i], p[i + 1]])
}

/** The parts of a line that are nowhere `inside`; null = all of it. */
function cut(p: number[], inside: (x: number, y: number) => boolean): number[][] | null {
  const parts: number[][] = []
  let on: number[] | null = null, touched = false
  const at = (x: number, y: number, corner: boolean, before: [number, number]) => {
    if (inside(x, y)) {
      touched = true
      if (on) on.push(...before) // up to the eraser
      on = null
    } else if (!on) parts.push((on = [x, y]))
    else if (corner) on.push(x, y)
  }
  at(p[0], p[1], true, [p[0], p[1]])
  for (let i = 2; i < p.length; i += 2) {
    const [ax, ay, bx, by] = [p[i - 2], p[i - 1], p[i], p[i + 1]], steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / STEP))
    let was: [number, number] = [ax, ay]
    for (let k = 1; k <= steps; k++) {
      const x = ax + ((bx - ax) * k) / steps, y = ay + ((by - ay) * k) / steps
      at(x, y, k === steps, was)
      was = [x, y]
    }
  }
  if (!touched) return null
  // A speck between two cuts goes too
  return parts.filter(q => { const b = boxOf({ p: q, t: "pen" } as BoardItem); return Math.hypot(b[2] - b[0], b[3] - b[1]) > 1 })
}

/** As a pen's points: each corner twice, so that strokePath doesn't round it off. */
function asPen(line: number[]): number[][] {
  const p = fewer(line).map(n1), all: number[] = [p[0], p[1]]
  for (let i = 2; i < p.length - 2; i += 2) all.push(p[i], p[i + 1], p[i], p[i + 1])
  all.push(p[p.length - 2], p[p.length - 1])
  const parts: number[][] = []
  for (let i = 0; i < all.length - 2; i += LONGEST - 2) parts.push(all.slice(i, i + LONGEST))
  return parts
}

/** A typed text without the letters under the eraser: what is left of each line stays where it was. */
function letters(it: BoardItem, near: (x: number, top: number, bottom: number) => boolean): Rest[] | null {
  const rest: Rest[] = [], thick = weightOf(it.f), [x, y] = it.p, high = it.w * LINE_HEIGHT
  let whole: string[] = [], from = 0, touched = false
  const flush = () => { if (whole.some(l => l.trim())) rest.push({ p: [x, n1(y + from * high)], s: whole.join("\n") }); whole = [] }
  ;(it.s || "").split("\n").forEach((line, row) => {
    const signs = Array.from(line), start = signs.map((_, i) => textWidth(signs.slice(0, i).join(""), it.w, thick)), top = y + row * high
    const gone = signs.map((c, i) => c.trim() !== "" && near(x + start[i] + textWidth(c, it.w, thick) / 2, top + it.w * 0.35, top + it.w))
    if (!gone.includes(true)) {
      if (!whole.length) from = row
      return void whole.push(line)
    }
    touched = true
    flush()
    for (let i = 0; i < signs.length; i++) {
      if (gone[i] || !signs[i].trim()) continue
      let end = i
      while (end + 1 < signs.length && !gone[end + 1]) end++
      rest.push({ p: [n1(x + start[i]), n1(top)], s: signs.slice(i, end + 1).join("").trimEnd() })
      i = end
    }
  })
  flush()
  return touched ? rest : null
}

/**
 * What is left of this when the eraser goes from (fx, fy) to (x, y), `reach` wide to each side: nothing = [].
 * null = it doesn't come near. A photo or an attached file stays under the eraser.
 */
export function rubbed(it: BoardItem, [fx, fy, x, y]: [number, number, number, number], reach: number): Rest[] | null {
  if (it.t === "img" || it.t === "file") return null
  if (it.t === "text") return letters(it, (cx, top, bottom) => [top, (top + bottom) / 2, bottom].some(cy => toSegment(cx, cy, fx, fy, x, y) <= reach))
  const near = reach + it.w / 2, b = boxOf(it) // the ends that stay are round: they come up to the eraser
  if (Math.max(fx, x) < b[0] - near || Math.min(fx, x) > b[2] + near || Math.max(fy, y) < b[1] - near || Math.min(fy, y) > b[3] + near) return null
  const lines = it.t === "pen" || it.t === "hl" ? linesIn(strokePath(it.p)) : linesOf(it)
  const parts = lines.map(p => cut(p, (px, py) => toSegment(px, py, fx, fy, x, y) <= near))
  if (!parts.some(Boolean)) return null
  return parts.flatMap((left, i) => left ?? [lines[i]]).flatMap((p): Rest[] => (
    it.t === "line" || it.t === "dash" ? [{ p: [p[0], p[1], p[p.length - 2], p[p.length - 1]].map(n1) }]
      : asPen(p).map(q => ({ t: it.t === "hl" ? "hl" : "pen", p: q }))
  ))
}
