// The drawings a trainer chose to Save when closing the whiteboard: kept in this
// browser only (localStorage), never on the server, one per user and file. Every
// night at 8 they are cleared, so the next day starts with an empty whiteboard.
import { getUserId, WHITEBOARD_PREFIX } from "@/lib/session"
import type { BoardItem } from "./boardStore"

const CLEAR_HOUR = 20

export interface SavedBoard { at: number; boards: number; pages: Record<string, BoardItem[]> }
interface FileRef { courseId: string; fileId: string }

/** The first 8 in the evening after `t`: what was drawn at `t` is cleared then. */
export function clearsAt(t: number): number {
  const d = new Date(t)
  d.setHours(CLEAR_HOUR, 0, 0, 0)
  if (d.getTime() <= t) d.setDate(d.getDate() + 1)
  return d.getTime()
}

const keyOf = (f: FileRef) => `${WHITEBOARD_PREFIX}${getUserId() || ""}:${f.courseId}:${f.fileId}`

const open = (key: string): SavedBoard | null => {
  try {
    const b = JSON.parse(localStorage.getItem(key) || "null")
    return b && typeof b.at === "number" && b.pages ? b : null
  } catch { return null }
}

/** Takes away every saved drawing whose night has come (and any that can't be read). */
export function clearOldBoards(now = Date.now()): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
    for (const key of keys) {
      if (!key?.startsWith(WHITEBOARD_PREFIX)) continue
      const b = open(key)
      if (!b || clearsAt(b.at) <= now) localStorage.removeItem(key)
    }
  } catch { /* storage is blocked: nothing is saved either */ }
}

export function readBoard(f: FileRef): SavedBoard | null {
  clearOldBoards()
  return open(keyOf(f))
}

/** False: the browser has no room for it, or storage is blocked. */
export function writeBoard(f: FileRef, board: SavedBoard): boolean {
  try {
    if (Object.keys(board.pages).length) localStorage.setItem(keyOf(f), JSON.stringify(board))
    else localStorage.removeItem(keyOf(f)) // everything was wiped
    return true
  } catch { return false }
}
