// Where the words of a word cloud go (wordCloud.tsx): the one most people sent in
// the middle, the others around it, none over another, as large as the box allows.
// While a class is sending, a word stays where it is: one that grows only pushes
// its neighbours a little, a new one goes where there is room.

export interface CloudWord {
  key: string
  text: string
  /** How many people sent it */
  n: number
  /** The how-manieth word it was: its colour */
  i: number
}

export interface CloudSpot extends CloudWord {
  /** The middle of the word, in px from the middle of the box */
  x: number
  y: number
  /** Letter size in px */
  size: number
  /** The same place in the layout's own measure: the next layout starts from there */
  at: [number, number]
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

// Of a word's own box, in letter sizes (wordCloud.tsx draws it so)
export const LINE = 1.36
export const SIDES = 0.8
const GAP = 0.16

const SPREADS = [3.4, 2.4, 1.8] // the largest word is at most this many times the smallest
const FEW = 8 // as many are always shown
const LOOSE = 0.42 // less of the cloud than this is words: laid out anew

const sizesOf = (words: CloudWord[], spread: number) => {
  const most = Math.max(...words.map(w => w.n))
  const least = Math.min(...words.map(w => w.n))
  const top = Math.min(spread, 1 + 0.6 * Math.log2(most / least))
  return words.map(w => (most === least ? 1 : 1 + (top - 1) * ((w.n - least) / (most - least)) ** 0.8))
}

const apart = (a: Box, b: Box) => Math.abs(a.x - b.x) >= (a.w + b.w) / 2 + GAP || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 + GAP

// Walks a spiral from [x, y] to the first place where `b` is free of all `others`.
function settle(b: Box, others: Box[], [x, y]: [number, number], step: number, stretch = 1) {
  let angle = 0
  let hit = 0 // what was in the way last is looked at first
  const free = () => {
    if (hit < others.length && !apart(b, others[hit])) return false
    const k = others.findIndex(o => !apart(b, o))
    if (k >= 0) hit = k
    return k < 0
  }
  b.x = x
  b.y = y
  const out = Math.atan2(y, x) // away from the middle first
  while (!free()) {
    angle += step / Math.max(step, (step * angle) / (2 * Math.PI))
    const r = (step * angle) / (2 * Math.PI)
    b.x = x + r * Math.cos(out + angle) * stretch
    b.y = y + (r * Math.sin(out + angle)) / stretch
  }
}

function place(widths: number[], sizes: number[], stretch: number, old: (CloudSpot | undefined)[]) {
  const boxes: Box[] = []
  sizes.forEach((size, i) => {
    const b = { x: 0, y: 0, w: (widths[i] + SIDES) * size, h: LINE * size }
    const was = old[i]
    if (i > 0 && was) settle(b, boxes, was.at, 0.25)
    else settle(b, boxes, [0, 0], 0.55, stretch)
    boxes.push(b)
  })
  // Closer together where that left room, the inner ones first
  if (old.some(Boolean)) {
    const inner = boxes.slice(1).sort((a, b) => Math.hypot(a.x / stretch, a.y * stretch) - Math.hypot(b.x / stretch, b.y * stretch))
    for (const b of inner) {
      const others = boxes.filter(o => o !== b)
      for (let k = 0; k < 40; k++) {
        const { x, y } = b
        const far = Math.hypot(x, y)
        if (far < 0.3) break
        const dx = (x / far) * 0.25, dy = (y / far) * 0.25
        const next = [[x - dx, y - dy], [x, y - dy], [x - dx, y]].find(([nx, ny]) => {
          b.x = nx
          b.y = ny
          return others.every(o => apart(b, o))
        })
        if (!next) { b.x = x; b.y = y; break }
      }
    }
  }
  return boxes
}

/**
 * `words`: the ones most people sent first. `widthOf`: a text's width in letter
 * sizes. `before`: the layout on screen. When it gets full the words come closer
 * in size, and then the ones sent least stay out: none is smaller than `smallest`.
 */
export function layCloud(words: CloudWord[], width: number, height: number, widthOf: (text: string) => number, smallest = 15, before: CloudSpot[] = []): CloudSpot[] {
  if (!words.length || !(width > 40) || !(height > 40)) return []
  // The one in the middle stays there until another one has more
  const middle = words.findIndex(w => w.key === before[0]?.key && w.n === words[0].n)
  const all = middle > 0 ? [words[middle], ...words.filter((_, i) => i !== middle)] : words
  const was = new Map(before.map(s => [s.key, s]))
  const widths = all.map(w => widthOf(w.text))
  const largest = Math.max(40, Math.min(88, width * 0.1))
  const stretch = Math.max(0.8, Math.min(1.7, Math.sqrt(width / height)))

  const attempt = (list: CloudWord[], sizes: number[], area: number, keep: boolean) => {
    const boxes = place(widths, sizes, stretch, keep ? list.map(w => was.get(w.key)) : [])
    const left = Math.min(...boxes.map(b => b.x - b.w / 2)), right = Math.max(...boxes.map(b => b.x + b.w / 2))
    const top = Math.min(...boxes.map(b => b.y - b.h / 2)), bottom = Math.max(...boxes.map(b => b.y + b.h / 2))
    const unit = Math.min(width / (right - left), height / (bottom - top), largest / sizes[0])
    const spots = list.map((w, i): CloudSpot => {
      const { x, y } = boxes[i]
      return { ...w, x: (x - (left + right) / 2) * unit, y: (y - (top + bottom) / 2) * unit, size: sizes[i] * unit, at: [x, y] }
    })
    return { spots, unit, full: area / ((right - left) * (bottom - top)) }
  }

  let count = all.length
  let s = 0
  for (;;) {
    const list = all.slice(0, count)
    const sizes = sizesOf(list, SPREADS[s])
    const last = s === SPREADS.length - 1 && count <= FEW
    const area = sizes.reduce((a, size, i) => a + ((widths[i] + SIDES) * size + GAP) * (LINE * size + GAP), 0)
    if (last || Math.sqrt((0.7 * width * height) / area) >= smallest) {
      let best = attempt(list, sizes, area, before.length > 0)
      if (before.length && (best.full < LOOSE || best.unit < smallest)) {
        const anew = attempt(list, sizes, area, false)
        if (anew.unit > best.unit * 1.12) best = anew
      }
      if (last || best.unit >= smallest) return best.spots
    }
    if (s < SPREADS.length - 1) s += 1
    else count = Math.max(FEW, Math.floor(count * 0.85))
  }
}
