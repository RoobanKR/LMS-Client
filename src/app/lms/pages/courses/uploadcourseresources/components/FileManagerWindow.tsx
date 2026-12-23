"use client"

// A window that is a small file manager, laid out like Moodle's: "Create folders"
// (FolderBuilderDialog) and "Upload files" (FileUploadModal) are drawn by it.
//
//   Create folders                                                           ✕
//   ┌─────────────────────────────────────────────────────────────────────┐
//   │ [New folder] [Add files]  | [Delete 2]               [grid|list|tree]│
//   │ ← Learning Resources › Week 1                                       │
//   ├──────────────────────────────────────────────────────┬──────────────┤
//   │ ☐ Name                 Last modified   Size   Type   │  details, if │
//   │ ☐ [folder] Day 1 › New  20 Dec 2026    2 items Folder⋮│  the window  │
//   │ ☐ [PDF] notes.pdf        8 Dec 2026    2.3 MB PDF   ⋮│  has any     │
//   └──────────────────────────────────────────────────────┴──────────────┘
//   2 folders and 1 file not saved yet                       [Cancel] [Save]
//
// An empty folder is one big drop zone. A name is asked in a small box of its own
// (new and rename), and a delete asks Yes / No first. Files dropped anywhere on the
// window go to the open folder. Who uses it keeps the folders and files and does the
// saving; this draws them, and asks.
import React, { Fragment, useEffect, useId, useMemo, useRef, useState } from "react"
import { ArrowDownToLine, ArrowLeft, ChevronDown, ChevronRight, FilePlus2, FolderPlus, LayoutGrid, List, ListTree, MoreVertical, Pencil, Trash2, X } from "lucide-react"
import { pageZoom } from "@/lib/pageZoom"
import { FileGlyph, FolderGlyph, kindOf, LinkGlyph } from "./ResourcePictures"
import { AskBox, badName, DropWords, NameBox, PlacePath, plural, Spinner, typesLine, useEsc, useFileDrop, useFocusBack, useScrollLock, WindowLook } from "./ResourceWindow"

// ─── Types ─────────────────────────────────────────────────────────────────────
/** One row or tile. */
export type WindowItem = {
  key: string
  kind: "group" | "folder" | "file" | "page"
  /** The part of the name that can be changed, and a file's extension after it (".pdf"). */
  name: string
  tail: string
  ext?: string
  /** A link, not a file. */
  link?: boolean
  /** Already formatted, like `size`: "2.3 MB", "2 items", "Empty". */
  date?: string
  size: string
  /** Everything in it, all levels (folders, groups). */
  deep: number
  open?: () => void
  /** Added in this window, not saved yet. */
  mine: boolean
  /** "New": said of it where saved things are listed too. */
  tag?: string
  /** Its name can't be changed here. */
  fixed?: boolean
}
/** One folder of the window's tree. */
export type WindowFolder = {
  id: string
  name: string
  kind: "root" | "group" | "folder" | "new"
  children: WindowFolder[]
  /** Makes it the open folder. */
  open: () => void
}
type View = "grid" | "list" | "tree"

export interface FileManagerWindowProps {
  title: string
  /** Where it is saved, under the title. */
  place?: string[]
  /** What is in the open folder, in the order it is listed. */
  items: WindowItem[]
  /** The open folder: another one's content slides in. */
  folder: string
  /** The window's top level first, the open folder last. */
  crumbs: { name: string; title?: string }[]
  /** 0 = the top level, 1 = the first folder in it, … */
  onGoTo: (level: number) => void
  /** Every folder there is: adds the tree view. */
  tree?: WindowFolder
  /** Where this browser keeps the chosen view. */
  viewKey: string
  /** Which of the two tools comes first. */
  first: "folder" | "files"
  /** The file input's `accept`, and the types taken with their size limits (MB). Empty: no files. */
  accept: string
  types: { label: string; limit?: number }[]
  onAddFiles: (files: File[]) => void
  onAddFolder: (name: string) => void
  /** Why it couldn't be renamed, or "". */
  onRename: (item: WindowItem, name: string) => string | Promise<string>
  /** Deletes them; `onStep` after each saved one. What couldn't be deleted, or "". */
  onDelete: (items: WindowItem[], onStep: (done: number) => void) => string | Promise<string>
  /** The delete question's words: what goes along, whether it can be undone. */
  deleteText: (items: WindowItem[]) => string
  /** Over the words of an empty folder, in place of the arrow. */
  emptyPicture?: React.ReactNode
  /** The column on the right of the list. */
  details?: React.ReactNode
  foot: React.ReactNode
  /** It is saving: nothing can be changed. */
  saving: boolean
  /** Over the whole window: the saving cover, a notice. */
  over?: React.ReactNode
  /** A box of the window's own lies on top (a question, a description). */
  box?: React.ReactNode
  /** Esc with nothing of the list's own open. */
  onEsc: () => void
  onClose: () => void
}

// ─── Look ──────────────────────────────────────────────────────────────────────
const CSS = `
  /* The file manager: tools, where you are, and what is in the open folder. */
  .rw-box { position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; margin: 0 20px; border: 1px solid #e4e2dd; border-radius: 12px; overflow: hidden; }
  .rw-bar { display: flex; align-items: center; gap: 8px; padding: 10px 10px 8px; flex-shrink: 0; background: #faf9f7; }
  .rw-bar.rw-alone { padding-bottom: 10px; border-bottom: 1px solid #e9e7e2; }
  .rw-tool.rw-bin { border-color: transparent; background: transparent; color: #b42318; animation: rw-fade .14s ease-out; }
  .rw-tool.rw-bin svg { color: inherit; }
  .rw-tool.rw-bin:hover:not(:disabled) { border-color: transparent; background: #fdeeec; }
  .rw-split { width: 1px; height: 20px; flex-shrink: 0; background: #e0ded8; }
  .rw-views { display: flex; gap: 2px; margin-left: auto; padding: 2px; border-radius: 9px; background: #eeece7; }
  .rw-views button { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 28px; padding: 0; border: none; border-radius: 7px; background: transparent; color: #6b6f76; cursor: pointer; transition: background .12s, color .12s; }
  .rw-views button:hover { color: #1b1c1f; }
  .rw-views button[aria-pressed="true"] { background: #fff; color: #1b1c1f; box-shadow: 0 1px 2px rgba(20,21,24,.14); }

  .rw-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 0 2px; padding: 0 10px 8px; flex-shrink: 0; border-bottom: 1px solid #e9e7e2; background: #faf9f7; font-size: 13.5px; line-height: 28px; }
  .rw-crumbs > svg:not(.rp-glyph) { flex-shrink: 0; color: #a3a6ac; }
  .rw-crumbs > .rp-glyph { margin: 0 4px 0 6px; }
  .rw-crumbs > button, .rw-crumbs > b { max-width: 260px; height: 28px; padding: 0 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rw-crumbs > button { border: none; border-radius: 6px; background: none; font: inherit; font-weight: 500; color: #5b5f66; cursor: pointer; transition: background .12s, color .12s; }
  .rw-crumbs > button:hover:not(:disabled) { background: #eeece7; color: #1b1c1f; }
  .rw-crumbs > b { font-weight: 600; color: #1b1c1f; }
  .rw-crumbs > .rw-up { display: inline-flex; align-items: center; justify-content: center; width: 28px; padding: 0; color: #2b2d31; }

  .rw-main { display: flex; flex: 1; min-height: 0; }
  .rw-pane { position: relative; flex: 1; min-width: 0; container-type: inline-size; overflow: hidden auto; scrollbar-width: thin; scrollbar-color: #d6d3cc transparent; }
  .rw-in { min-height: 100%; animation: rw-in .18s ease-out; }
  .rw-in.rw-out { animation-name: rw-out; }
  @keyframes rw-in { from { opacity: 0; transform: translateX(14px); } to { opacity: 1; transform: none; } }
  @keyframes rw-out { from { opacity: 0; transform: translateX(-14px); } to { opacity: 1; transform: none; } }

  /* List. */
  .rw-table { width: 100%; border-collapse: separate; border-spacing: 0; table-layout: fixed; font-size: 13px; color: #6b6f76; }
  .rw-table th { position: sticky; top: 0; z-index: 1; height: 36px; padding: 0 10px; border-bottom: 1px solid #efeeea; background: #fff; font-size: 12px; font-weight: 500; text-align: left; color: #6b6f76; }
  .rw-table td { height: 48px; padding: 0 10px; border-bottom: 1px solid #f4f3f0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: background .12s; }
  .rw-table .rw-c-pick { width: 40px; padding: 0 0 0 14px; }
  .rw-table .rw-c-date { width: 182px; }
  .rw-table .rw-c-size { width: 92px; }
  .rw-table .rw-c-type { width: 108px; }
  .rw-table .rw-c-menu { width: 46px; padding: 0 8px 0 0; text-align: right; }
  .rw-row:hover td { background: #faf9f7; }
  .rw-row.rw-picked td { background: #fff6ef; }
  .rw-row.rw-fresh td { animation: rw-fresh 1.6s ease-out; }
  @keyframes rw-fresh { 0%, 35% { background: #ffe9d6; } }
  .rw-acts-on { cursor: pointer; }
  .rw-cell { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .rw-name { min-width: 0; padding: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: none; background: none; font: inherit; font-size: 13.5px; font-weight: 500; text-align: left; color: #1b1c1f; }
  .rw-name i { font-style: normal; font-weight: 400; color: #8a8e95; }
  button.rw-name { cursor: pointer; }
  .rw-go { flex-shrink: 0; margin-left: -6px; color: #b4b6bb; transition: transform .16s, color .16s; }
  .rw-acts-on:hover button.rw-name { color: #b84d08; }
  .rw-acts-on:hover .rw-go { color: #e8640c; transform: translateX(3px); }

  /* A folder opens a little under the pointer, and the sheet in it comes up. */
  .rp-flap { transform-box: fill-box; transform-origin: 50% 100%; transition: transform .18s ease-out; }
  .rp-sheet { transition: transform .18s ease-out; }
  .rw-acts-on:hover .rp-flap { transform: skewX(-13deg) scaleY(.82); }
  .rw-acts-on:hover .rp-sheet { transform: translateY(-2.5px); }

  .rw-check { width: 16px; height: 16px; margin: 0; vertical-align: middle; accent-color: #e8640c; cursor: pointer; }
  .rw-dots { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0; border: none; border-radius: 8px; background: transparent; color: #6b6f76; cursor: pointer; vertical-align: middle; transition: background .12s, color .12s; }
  .rw-dots:hover, .rw-dots[aria-expanded="true"] { background: #eeece7; color: #1b1c1f; }

  /* Grid. */
  .rw-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(124px, 1fr)); gap: 6px; margin: 0; padding: 12px; list-style: none; }
  .rw-card { position: relative; display: flex; flex-direction: column; align-items: center; min-width: 0; padding: 20px 8px 12px; border: 1px solid transparent; border-radius: 10px; text-align: center; transition: background .12s, border-color .12s; }
  .rw-card:hover { background: #faf9f7; }
  .rw-card.rw-picked { border-color: #f6cfae; background: #fff6ef; }
  .rw-card.rw-fresh { animation: rw-fresh 1.6s ease-out; }
  .rw-card .rw-pic { width: auto; height: 54px; margin-bottom: 10px; }
  .rw-card .rw-name { display: -webkit-box; max-width: 100%; white-space: normal; overflow-wrap: anywhere; -webkit-line-clamp: 2; -webkit-box-orient: vertical; font-size: 13px; line-height: 18px; text-align: center; }
  .rw-meta { margin-top: 2px; font-size: 12px; line-height: 17px; color: #6b6f76; }
  .rw-meta b { font-weight: 600; color: #b84d08; }
  .rw-card > .rw-check { position: absolute; top: 9px; left: 9px; opacity: 0; transition: opacity .12s; }
  .rw-card:hover > .rw-check, .rw-card > .rw-check:checked, .rw-card > .rw-check:focus-visible { opacity: 1; }
  @media (hover: none) { .rw-card > .rw-check { opacity: 1; } }
  .rw-card > .rw-dots { position: absolute; top: 3px; right: 3px; }

  /* Tree: every folder on the left of the list. */
  .rw-side { width: 226px; flex-shrink: 0; padding: 8px; overflow: auto; border-right: 1px solid #efeeea; background: #fdfdfc; scrollbar-width: thin; scrollbar-color: #d6d3cc transparent; }
  .rw-side ul { margin: 0; padding: 0; list-style: none; }
  .rw-node { display: flex; align-items: center; height: 32px; padding-right: 8px; border-radius: 7px; color: #2b2d31; transition: background .12s; }
  .rw-node:hover { background: #f4f3f0; }
  .rw-node.rw-here { background: #fff0e4; color: #b84d08; }
  .rw-caret { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; flex-shrink: 0; padding: 0; border: none; border-radius: 5px; background: none; color: #8a8e95; cursor: pointer; }
  .rw-caret:hover { background: #e6e4de; color: #1b1c1f; }
  .rw-caret.rw-none { visibility: hidden; }
  .rw-node-btn { display: flex; align-items: center; gap: 7px; flex: 1; min-width: 0; height: 100%; padding: 0 2px; border: none; border-radius: 6px; background: none; font: inherit; font-size: 13px; color: inherit; text-align: left; cursor: pointer; }
  .rw-node-btn span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rw-node.rw-here .rw-node-btn { font-weight: 600; }

  /* Nothing in it yet: the whole folder is the drop zone. */
  .rw-fill { display: flex; min-height: 100%; }
  .rw-fill > .rw-drop { width: calc(100% - 24px); min-height: calc(100% - 24px); margin: 12px; }

  /* The details on the right of the list. */
  .rw-details { display: flex; flex-direction: column; gap: 16px; width: 290px; flex-shrink: 0; padding: 16px; overflow: hidden auto; border-left: 1px solid #efeeea; background: #fdfdfc; scrollbar-width: thin; scrollbar-color: #d6d3cc transparent; animation: rw-in .2s ease-out; }
  .rw-rule { height: 1px; flex-shrink: 0; margin: 0 -16px; border: none; background: #efeeea; }

  .rw-views button:focus-visible, .rw-crumbs > button:focus-visible, .rw-dots:focus-visible, .rw-node-btn:focus-visible, .rw-caret:focus-visible, .rw-menu button:focus-visible, button.rw-name:focus-visible, .rw-check:focus-visible { outline: 2px solid #e8640c; outline-offset: 1px; }

  /* The ⋮ menu. */
  .rw-menu { position: fixed; z-index: 110; width: 148px; padding: 5px; border-radius: 10px; background: #fff; box-shadow: 0 10px 30px rgba(20,21,24,.18), 0 0 0 1px rgba(20,21,24,.07); animation: rw-fade .1s ease-out; }
  .rw-menu button { display: flex; align-items: center; gap: 9px; width: 100%; height: 34px; padding: 0 9px; border: none; border-radius: 6px; background: none; font: inherit; font-size: 13px; color: #1b1c1f; text-align: left; cursor: pointer; }
  .rw-menu button svg { color: #6b6f76; }
  .rw-menu button:hover { background: #f2f1ee; }
  .rw-menu button.rw-bad, .rw-menu button.rw-bad svg { color: #b42318; }
  .rw-menu button.rw-bad:hover { background: #fdeeec; }

  /* Less room (a phone, the tree or the details beside the list): the name matters most. */
  @container (max-width: 700px) { .rw-table:has(.rw-c-date) .rw-c-type { display: none; } }
  @container (max-width: 520px) {
    .rw-table .rw-c-date, .rw-table .rw-c-type { display: none; }
    .rw-table .rw-name { display: -webkit-box; white-space: normal; overflow-wrap: anywhere; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 18px; }
    .rw-table td { padding-top: 5px; padding-bottom: 5px; }
  }
  @media (max-width: 760px) {
    .rw-side, .rw-views .rw-v-tree { display: none; }
    .rw-views[data-view="tree"] .rw-v-list { background: #fff; color: #1b1c1f; box-shadow: 0 1px 2px rgba(20,21,24,.14); }
    /* The details follow the list. */
    .rw-main:has(> .rw-details) { flex-direction: column; overflow: hidden auto; }
    .rw-main:has(> .rw-details) > .rw-pane { flex: none; overflow: visible; }
    .rw-main > .rw-details { width: auto; border-left: none; border-top: 1px solid #e9e7e2; overflow: visible; }
  }
  @media (max-width: 600px) { .rw-box { margin: 0 12px; } }
  @media (max-width: 430px) { .rw-bar .rw-bin span, .rw-bin ~ .rw-views { display: none; } .rw-table .rw-c-size { width: 76px; } }
`

// ─── The window ────────────────────────────────────────────────────────────────
const VIEWS: { key: View; label: string; icon: React.ReactNode }[] = [
  { key: "grid", label: "Icons", icon: <LayoutGrid size={16} /> },
  { key: "list", label: "List", icon: <List size={16} /> },
  { key: "tree", label: "Folder tree", icon: <ListTree size={16} /> },
]
const KIND_WORD: Record<WindowItem["kind"], string> = { folder: "Folder", group: "Group", file: "File", page: "Page" }
const fullName = (x: WindowItem) => x.name + x.tail
export const isFolder = (x: { kind: WindowItem["kind"] }) => x.kind === "folder" || x.kind === "group"
/** What deleting one folder takes along, said before the rest of the question. */
export const alsoDeleted = (xs: WindowItem[]) => {
  const deep = xs.length === 1 ? xs[0].deep : 0
  return !deep ? "" : deep === 1 ? "The item in it is deleted too. " : `The ${deep} items in it are deleted too. `
}

export default function FileManagerWindow({
  title, place = [], items, folder, crumbs, onGoTo, tree, viewKey, first, accept, types, onAddFiles, onAddFolder, onRename, onDelete, deleteText,
  emptyPicture, details, foot, saving, over, box, onEsc, onClose,
}: FileManagerWindowProps) {
  const titleId = useId()
  const pickRef = useRef<HTMLInputElement>(null)
  const firstRef = useRef<HTMLButtonElement>(null)
  const paneRef = useRef<HTMLDivElement>(null)
  /** The name box is open: for a new folder, or for the item `id`. */
  const [naming, setNaming] = useState<{ id?: string; error?: string } | null>(null)
  /** "Delete …?" is open, about these. */
  const [asking, setAsking] = useState<{ items: WindowItem[]; error?: string } | null>(null)
  /** The server is renaming or deleting. */
  const [working, setWorking] = useState<{ done: number; of: number } | null>(null)
  const [menu, setMenu] = useState<{ id: string; left: number; top: number } | null>(null)
  const [picked, setPicked] = useState<Set<string>>(() => new Set())
  const views = VIEWS.filter(v => v.key !== "tree" || tree)
  const [view, setView] = useState<View>(() => {
    try {
      const v = localStorage.getItem(viewKey)
      return views.some(x => x.key === v) ? (v as View) : "list"
    } catch { return "list" }
  })
  const chooseView = (v: View) => {
    setView(v)
    try { localStorage.setItem(viewKey, v) } catch { /* not remembered, then */ }
  }

  const takesFiles = types.length > 0
  const depth = crumbs.length - 1
  const here = crumbs[depth]?.name ?? ""
  const busy = saving || !!box

  const chosen = items.filter(x => picked.has(x.key))
  const menuItem = menu ? items.find(x => x.key === menu.id) : undefined
  const named = naming?.id ? items.find(x => x.key === naming.id) : undefined
  // A delete that failed half way asks again about what is still there.
  const asked = !asking ? [] : working ? asking.items : asking.items.filter(a => items.some(x => x.key === a.key))
  const nameOpen = !!naming && (!naming.id || !!named)
  const askOpen = asked.length > 0
  const rowOf = (id: string) => Array.from(paneRef.current?.querySelectorAll("[data-id]") ?? []).find(el => el.getAttribute("data-id") === id)

  // ── Moving between folders ──────────────────────────────────────────────────
  // What is in the folder slides in from the side it lies on: right when going
  // into one, left when coming back.
  const was = useRef({ id: folder, depth, back: false })
  if (was.current.id !== folder) was.current = { id: folder, depth, back: depth < was.current.depth }

  // What has just been added lights up for a moment, and is scrolled to.
  const mineKey = items.filter(x => x.mine).map(x => x.key).join("\n")
  const allKey = items.map(x => x.key).join("\n")
  const seen = useRef({ id: folder, ids: new Set(mineKey.split("\n")) })
  const [fresh, setFresh] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    if (!fresh.size) return
    const t = window.setTimeout(() => setFresh(new Set()), 1700)
    return () => window.clearTimeout(t)
  }, [fresh])
  useEffect(() => {
    const ids = mineKey ? mineKey.split("\n") : []
    const added = seen.current.id === folder ? ids.filter(id => !seen.current.ids.has(id)) : []
    const moved = seen.current.id !== folder
    seen.current = { id: folder, ids: new Set(ids) }
    if (moved) setFresh(prev => (prev.size ? new Set() : prev))
    if (!added.length) return
    setFresh(new Set(added))
    const last = added[added.length - 1]
    rowOf(last)?.scrollIntoView({ block: "nearest" })
    // Only up or down: a list that is still sliding in hangs over the side.
    for (const el of [paneRef.current, paneRef.current?.parentElement]) if (el) el.scrollLeft = 0
  }, [mineKey, folder])
  // What has gone, or lies in another folder, isn't picked any more.
  useEffect(() => {
    const ids = allKey.split("\n")
    setPicked(prev => {
      const next = [...prev].filter(id => ids.includes(id))
      return next.length === prev.size ? prev : new Set(next)
    })
  }, [allKey])

  // ── The tree ────────────────────────────────────────────────────────────────
  // The way to the open folder (and the folder itself) always shows open.
  const chainKey = useMemo(() => {
    if (!tree) return ""
    const walk = (n: WindowFolder, acc: string[]): string[] | null => {
      const a = [...acc, n.id]
      if (n.id === folder) return a
      for (const c of n.children) {
        const r = walk(c, a)
        if (r) return r
      }
      return null
    }
    return (walk(tree, []) ?? [tree.id]).join("\n")
  }, [tree, folder])
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(chainKey.split("\n")))
  useEffect(() => {
    setOpenIds(prev => {
      const ids = chainKey.split("\n")
      return ids.every(id => prev.has(id)) ? prev : new Set([...prev, ...ids])
    })
  }, [chainKey])
  const toggle = (set: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) =>
    set(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  // ── Keys ────────────────────────────────────────────────────────────────────
  // Esc closes what is on top: the menu, the name box, a question, the window.
  useScrollLock()
  useEsc(e => {
    if (saving || working) return
    e.preventDefault()
    if (menu) {
      setMenu(null)
      rowOf(menu.id)?.querySelector<HTMLElement>(".rw-dots")?.focus()
    } else if (nameOpen) setNaming(null)
    else if (askOpen) setAsking(null)
    else onEsc()
  })

  // The first tool has the focus on opening, whenever a box of the list closes, and
  // in the next folder (what opened it is gone), so Enter, a name, Enter makes one.
  const boxOpen = nameOpen || askOpen || !!box
  useEffect(() => { if (!boxOpen) firstRef.current?.focus({ preventScroll: true }) }, [boxOpen])
  useFocusBack(!!box)
  useEffect(() => { if (document.activeElement === document.body) firstRef.current?.focus({ preventScroll: true }) }, [folder])

  // The menu goes away with a click elsewhere, and when what it hangs on moves.
  const menuOpen = !!menu
  useEffect(() => {
    if (!menuOpen) return
    const off = (e: Event) => { if (!(e.target instanceof Element && e.target.closest(".rw-menu, .rw-dots"))) setMenu(null) }
    const gone = () => setMenu(null)
    document.addEventListener("pointerdown", off)
    window.addEventListener("resize", gone)
    document.addEventListener("scroll", gone, true)
    return () => {
      document.removeEventListener("pointerdown", off)
      window.removeEventListener("resize", gone)
      document.removeEventListener("scroll", gone, true)
    }
  }, [menuOpen])

  const drop = useFileDrop(!busy && takesFiles ? onAddFiles : null)
  const chooseFiles = () => pickRef.current?.click()

  // ── Names, picking and deleting ─────────────────────────────────────────────
  // The server keeps one folder per name in a place.
  const problemWith = (kind: WindowItem["kind"], name: string, self?: string) => {
    const bad = kind === "folder" || kind === "file" ? badName(name) : ""
    if (bad) return bad
    const taken = isFolder({ kind }) && items.some(x => x.kind === kind && x.key !== self && x.name.trim() === name)
    return taken ? `There is already a ${kind === "group" ? "group " : ""}“${name}” here.` : ""
  }
  const freeName = () => {
    let n = 1
    while (problemWith("folder", n > 1 ? `New folder ${n}` : "New folder")) n += 1
    return n > 1 ? `New folder ${n}` : "New folder"
  }
  const rename = async (x: WindowItem, name: string) => {
    if (name === x.name) { setNaming(null); return }
    if (!x.mine) setWorking({ done: 0, of: 1 })
    const answer = onRename(x, name)
    const error = typeof answer === "string" ? answer : await answer
    setWorking(null)
    setNaming(error ? { id: x.key, error } : null)
  }
  const deleteAsked = async () => {
    if (working) return
    const saved = asked.filter(x => !x.mine)
    if (saved.length) {
      setAsking({ items: asked })
      setWorking({ done: 0, of: saved.length })
    }
    const answer = onDelete(asked, done => setWorking({ done, of: saved.length }))
    const error = typeof answer === "string" ? answer : await answer
    setWorking(null)
    setAsking(error ? { items: saved, error } : null)
  }
  const menuHeight = (x: WindowItem) => 10 + 34 * (1 + (x.open ? 1 : 0) + (x.fixed ? 0 : 1))
  const openMenu = (e: React.MouseEvent<HTMLButtonElement>, x: WindowItem) => {
    if (menu?.id === x.key) { setMenu(null); return }
    // Measured pixels are on-screen ones; the styles below are scaled by the page's zoom.
    const z = pageZoom()
    const r = e.currentTarget.getBoundingClientRect()
    const height = menuHeight(x)
    const below = r.bottom / z + 4
    setMenu({ id: x.key, left: Math.max(8, r.right / z - 148), top: below + height + 8 > window.innerHeight / z ? r.top / z - height - 4 : below })
  }

  // ── Drawing ─────────────────────────────────────────────────────────────────
  const typeOf = (x: WindowItem) => (x.link ? "Link" : x.kind === "file" ? kindOf(x.ext)?.type ?? (x.ext ? x.ext.toUpperCase() : "File") : KIND_WORD[x.kind])
  /** `size`: a folder's width; a file's sheet is drawn to match. */
  const glyph = (x: WindowItem, size: number) => isFolder(x)
    ? <FolderGlyph group={x.kind === "group"} full={x.deep > 0} width={size} />
    : x.link ? <LinkGlyph width={Math.round(size * .9)} />
      : <FileGlyph ext={x.ext} page={x.kind === "page"} width={Math.round(size * .8)} />
  const picture = (x: WindowItem, big?: boolean) => <span className="rw-pic">{glyph(x, !big ? 28 : isFolder(x) ? 60 : 52)}</span>
  const label = (x: WindowItem) => {
    const text = <>{x.name}{x.tail && <i>{x.tail}</i>}</>
    return x.open
      ? <button type="button" className="rw-name" title={`Open ${fullName(x)}`} disabled={busy}>{text}</button>
      : <span className="rw-name" title={fullName(x)}>{text}</span>
  }
  const check = (x: WindowItem) => (
    <input
      type="checkbox"
      className="rw-check"
      aria-label={`Select ${fullName(x)}`}
      checked={picked.has(x.key)}
      disabled={busy}
      onClick={e => e.stopPropagation()}
      onChange={() => toggle(setPicked, x.key)}
    />
  )
  const dots = (x: WindowItem) => (
    <button
      type="button"
      className="rw-dots"
      aria-label={`More for ${fullName(x)}`}
      aria-haspopup="menu"
      aria-expanded={menu?.id === x.key}
      disabled={busy}
      onClick={e => { e.stopPropagation(); openMenu(e, x) }}
    >
      <MoreVertical size={16} />
    </button>
  )
  // A folder opens with a click anywhere on it; a file is picked with one.
  const act = (x: WindowItem) => () => {
    if (busy) return
    if (x.open) x.open()
    else toggle(setPicked, x.key)
  }
  const cls = (x: WindowItem, base: string) =>
    `${base}${x.open ? " rw-acts-on" : ""}${picked.has(x.key) ? " rw-picked" : ""}${fresh.has(x.key) ? " rw-fresh" : ""}`

  const dated = items.some(x => x.date)
  const list = () => (
    <table className="rw-table">
      <thead>
        <tr>
          <th className="rw-c-pick">
            <input
              type="checkbox"
              className="rw-check"
              aria-label="Select all"
              title="Select all"
              checked={chosen.length === items.length}
              ref={el => { if (el) el.indeterminate = chosen.length > 0 && chosen.length < items.length }}
              disabled={busy}
              onChange={() => setPicked(new Set(chosen.length === items.length ? [] : items.map(x => x.key)))}
            />
          </th>
          <th className="rw-c-name">Name</th>
          {dated && <th className="rw-c-date">Last modified</th>}
          <th className="rw-c-size">Size</th>
          <th className="rw-c-type">Type</th>
          <th className="rw-c-menu" aria-label="More" />
        </tr>
      </thead>
      <tbody>
        {items.map(x => (
          <tr key={x.key} data-id={x.key} className={cls(x, "rw-row")} onClick={act(x)}>
            <td className="rw-c-pick" onClick={e => { e.stopPropagation(); if (!busy) toggle(setPicked, x.key) }}>{check(x)}</td>
            <td className="rw-c-name">
              <div className="rw-cell">
                {picture(x)}
                {label(x)}
                {x.open && <ChevronRight className="rw-go" size={16} aria-hidden="true" />}
                {x.tag && <span className="rw-new" title="Not saved yet">{x.tag}</span>}
              </div>
            </td>
            {dated && <td className="rw-c-date">{x.date}</td>}
            <td className="rw-c-size">{x.size}</td>
            <td className="rw-c-type">{typeOf(x)}</td>
            <td className="rw-c-menu" onClick={e => e.stopPropagation()}>{dots(x)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  const grid = () => (
    <ul className="rw-grid">
      {items.map(x => (
        <li key={x.key} data-id={x.key} className={cls(x, "rw-card")} onClick={act(x)}>
          {check(x)}
          {dots(x)}
          {picture(x, true)}
          {label(x)}
          <span className="rw-meta">{x.tag && <b title="Not saved yet">{x.tag}</b>}{x.tag && x.size ? " · " : ""}{x.size || (x.tag ? "" : typeOf(x))}</span>
        </li>
      ))}
    </ul>
  )

  const empty = () => (
    <div className="rw-fill">
      {takesFiles ? (
        <button type="button" className="rw-drop" disabled={busy} onClick={chooseFiles}>
          {emptyPicture ?? <span className="rw-arrow"><ArrowDownToLine size={28} /></span>}
          <DropWords />
          <small>{typesLine(types)}</small>
        </button>
      ) : (
        <div className="rw-drop">
          <FolderGlyph width={60} />
          <strong style={{ marginTop: 14 }}>No folders here yet</strong>
          <small>Press New folder to add one. This course doesn’t take files: a type can be turned on in Course Setup › Resource Type.</small>
        </div>
      )}
    </div>
  )

  const node = (n: WindowFolder, level: number): React.ReactNode => {
    const isHere = n.id === folder
    const expanded = n.children.length > 0 && openIds.has(n.id)
    return (
      <li key={n.id} role="treeitem" aria-selected={isHere} aria-expanded={n.children.length ? expanded : undefined}>
        <div className={`rw-node${isHere ? " rw-here" : ""}`} style={{ paddingLeft: 2 + level * 14 }}>
          <button type="button" tabIndex={-1} className={`rw-caret${n.children.length ? "" : " rw-none"}`} aria-label={expanded ? `Fold ${n.name}` : `Unfold ${n.name}`} onClick={() => toggle(setOpenIds, n.id)}>
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          <button type="button" className="rw-node-btn" title={n.name} disabled={busy} onClick={n.open}>
            <FolderGlyph width={18} group={n.kind === "group"} />
            <span>{n.name}</span>
            {n.kind === "new" && <i className="rw-dot" title="Not saved yet" />}
          </button>
        </div>
        {expanded && <ul role="group">{n.children.map(c => node(c, level + 1))}</ul>}
      </li>
    )
  }

  // With the path under the title, the top level needs no line of its own.
  const showCrumbs = depth > 0 || !place.length
  const newFolder = (
    <button key="folder" ref={first === "folder" ? firstRef : undefined} type="button" className="rw-tool" disabled={busy} onClick={() => setNaming({})}>
      <FolderPlus size={17} /> New folder
    </button>
  )
  const addFiles = takesFiles && (
    <button key="files" ref={first === "files" ? firstRef : undefined} type="button" className="rw-tool" title={typesLine(types)} disabled={busy} onClick={chooseFiles}>
      <FilePlus2 size={17} /> Add files
    </button>
  )

  return (
    <>
      <WindowLook />
      <style>{CSS}</style>
      <div className="rw-root" {...drop.on}>
        <div className="rw-back" aria-hidden="true" />
        <div className="rw-panel" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-busy={saving || undefined} inert={boxOpen}>
          <div className="rw-head">
            <div className="rw-titles">
              <h2 id={titleId}>{title}</h2>
              <PlacePath place={place} />
            </div>
            <button data-modal-close type="button" className="rw-x" aria-label="Close" title="Close" onClick={onClose} disabled={saving}><X size={18} /></button>
          </div>

          <div className="rw-box">
            {/* ── Tools ──────────────────────────────────────────────────── */}
            <div className={`rw-bar${showCrumbs ? "" : " rw-alone"}`}>
              {first === "folder" ? [newFolder, addFiles] : [addFiles, newFolder]}
              {chosen.length > 0 && (
                <>
                  <i className="rw-split" aria-hidden="true" />
                  <button type="button" className="rw-tool rw-bin" aria-label={`Delete ${plural(chosen.length, "item")}`} disabled={busy} onClick={() => setAsking({ items: chosen })}>
                    <Trash2 size={16} /> <span>Delete</span> {chosen.length}
                  </button>
                </>
              )}
              <div className="rw-views" role="group" aria-label="View" data-view={view}>
                {views.map(v => (
                  <button key={v.key} type="button" className={`rw-v-${v.key}`} aria-label={v.label} title={v.label} aria-pressed={view === v.key} onClick={() => chooseView(v.key)}>{v.icon}</button>
                ))}
              </div>
              <input
                ref={pickRef}
                type="file"
                multiple
                hidden
                accept={accept}
                onChange={e => { onAddFiles(Array.from(e.target.files || [])); e.target.value = "" }}
              />
            </div>

            {/* ── Where you are ──────────────────────────────────────────── */}
            {showCrumbs && (
              <nav className="rw-crumbs" aria-label="Where you are">
                {depth > 0
                  ? <button type="button" className="rw-up" aria-label="Back" title={`Back to ${crumbs[depth - 1].name}`} disabled={busy} onClick={() => onGoTo(depth - 1)}><ArrowLeft size={16} /></button>
                  : <FolderGlyph width={18} />}
                {crumbs.map((c, i) => (
                  <Fragment key={i}>
                    {i > 0 && <ChevronRight size={14} aria-hidden="true" />}
                    {i < depth
                      ? <button type="button" title={c.title ?? c.name} disabled={busy} onClick={() => onGoTo(i)}>{c.name}</button>
                      : <b title={c.title ?? c.name} aria-current="location">{c.name}</b>}
                  </Fragment>
                ))}
              </nav>
            )}

            {/* ── What is in it ──────────────────────────────────────────── */}
            <div className="rw-main">
              {view === "tree" && tree && <aside className="rw-side" aria-label="Folders"><ul role="tree" aria-label="Folders">{node(tree, 0)}</ul></aside>}
              <div className="rw-pane" ref={paneRef}>
                <div key={folder} className={`rw-in${was.current.back ? " rw-out" : ""}`} style={items.length ? undefined : { height: "100%" }}>
                  {!items.length ? empty() : view === "grid" ? grid() : list()}
                </div>
              </div>
              {details && <aside className="rw-details" aria-label="Details">{details}</aside>}
            </div>
            {drop.over && <div className="rw-over"><ArrowDownToLine size={20} /> Drop to add to {here}</div>}
          </div>

          <div className="rw-foot">{foot}</div>
          {over}
        </div>
      </div>

      {/* ── ⋮ ─────────────────────────────────────────────────────────────── */}
      {menu && menuItem && (
        <div className="rw-menu" role="menu" style={{ left: menu.left, top: menu.top }}>
          {menuItem.open && (
            <button type="button" role="menuitem" autoFocus onClick={() => { setMenu(null); menuItem.open?.() }}><ChevronRight size={15} /> Open</button>
          )}
          {!menuItem.fixed && (
            <button type="button" role="menuitem" autoFocus={!menuItem.open} onClick={() => { setMenu(null); setNaming({ id: menuItem.key }) }}><Pencil size={15} /> Rename</button>
          )}
          <button type="button" role="menuitem" className="rw-bad" autoFocus={!menuItem.open && menuItem.fixed} onClick={() => { setMenu(null); setAsking({ items: [menuItem] }) }}><Trash2 size={15} /> Delete</button>
        </div>
      )}

      {/* ── A name ────────────────────────────────────────────────────────── */}
      {naming && (!naming.id ? (
        <NameBox title="New folder name" action="Create folder" start={freeName()} picture={<FolderGlyph width={22} />} problem={n => problemWith("folder", n)} onCancel={() => setNaming(null)} onDone={n => { setNaming(null); onAddFolder(n) }} />
      ) : named && (
        <NameBox
          title={`${KIND_WORD[named.kind]} name`}
          action="Rename"
          start={named.name}
          tail={named.tail}
          picture={glyph(named, 22)}
          problem={n => problemWith(named.kind, n, named.key)}
          error={naming.error}
          busy={!!working}
          onType={() => { if (naming.error) setNaming({ id: naming.id }) }}
          onCancel={() => setNaming(null)}
          onDone={n => { void rename(named, n) }}
        />
      ))}

      {/* ── "Delete …?" ───────────────────────────────────────────────────── */}
      {askOpen && (
        <AskBox
          title={`Delete ${asked.length === 1 ? `“${fullName(asked[0])}”` : `these ${asked.length} items`}?`}
          text={deleteText(asked)}
          error={asking?.error && `Not deleted: ${asking.error}`}
          busy={!!working}
          list={asked.length > 1 && (
            <ul>
              {asked.slice(0, asked.length > 5 ? 4 : 5).map(x => (
                <li key={x.key}><span className="rw-pic">{glyph(x, 18)}</span><b title={fullName(x)}>{fullName(x)}</b>{x.deep > 0 && <span>with {plural(x.deep, "item")}</span>}</li>
              ))}
              {asked.length > 5 && <li><span className="rw-pic" /><span>and {asked.length - 4} more</span></li>}
            </ul>
          )}
        >
          <button type="button" className="rw-btn" style={{ minWidth: 84 }} autoFocus disabled={!!working} onClick={() => setAsking(null)}>No</button>
          <button type="button" className="rw-btn rw-yes" disabled={!!working} onClick={() => { void deleteAsked() }}>
            {working ? <><Spinner /> {working.of > 1 ? `Deleting ${Math.min(working.done + 1, working.of)} of ${working.of}…` : "Deleting…"}</> : "Yes"}
          </button>
        </AskBox>
      )}

      {/* ── The window's own box ──────────────────────────────────────────── */}
      {box}
    </>
  )
}
