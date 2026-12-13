"use client"

// The "Create folders" window of the resource page (uploadcourseresources/page.tsx),
// laid out like Kalvi's dialogs (Kalvi11.11.26 client/src/components/ui/Dialog.tsx
// and components/lms/Resources.tsx UploadDialog):
//
//   Create folders                                                              ✕
//   Make folders here and put files in them. Nothing is saved until you press Create.
//   ┌ Saving in  Fluid Mechanics › Fluid Properties › I Do › theory › Week 1  ↑ Up ┐
//   Add a folder   [ Folder name                                ] [ + Add folder ]
//   Add files      ┌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┐
//                  ╎  ⤒ Drop files here, or [Choose files]                    ╎
//                  ╎  PDF, PPTX up to 90 MB · Images up to 20 MB · …          ╎
//                  └╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┘
//   NOT SAVED YET · 2            a folder opens on a click; ✎ renames, 🗑 removes
//   ALREADY IN WEEK 1 · 1        what the server has here (folders open)
//   ───────────────────────────────────────────────────────────────────────────
//   1 folder and 1 file not saved yet                  [Cancel] [Create & upload]
//
// It used to have two bars saying where things go ("Location:" and "Folder will
// be saved in: Root"), an "Upload Files Here" button beside a drop zone that did
// the same, colour chips for every file type, and a "Create" button that didn't
// say it uploads too. Now one bar says where, the drop zone is the one way to
// add files (dropping anywhere on the window works too, and can no longer make
// the browser open the file and lose the work), and the button names what it
// does. ✕, Cancel and Esc ask "Discard what you added?" first when something
// was added. The page keeps all the state and does the saving; this only draws.
import React, { Fragment, useEffect, useRef, useState } from "react"
import { ArrowUp, ChevronRight, FileText, Folder, FolderPlus, Pencil, Trash2, Upload, X } from "lucide-react"
import { fmtLimit } from "./resourceFileFormats"

// ─── Types ─────────────────────────────────────────────────────────────────────
/** A folder added in this window, not saved yet. */
export type FbNewFolder = {
  id: string
  name: string
  editing: boolean
  editValue: string
  /** Files directly in it. */
  files: number
  /** Folders anywhere under it. */
  subFolders: number
}
/** A file added in this window, not uploaded yet. */
export type FbNewFile = {
  id: string
  /** The name it gets, without its extension (the extension is kept). */
  name: string
  ext: string
  size: number
  editing: boolean
  editValue: string
}
/** Something the server already has at this level. Read only; a folder opens. */
export type FbExistingItem = {
  key: string
  kind: "group" | "folder" | "file" | "page"
  name: string
  /** Already formatted. */
  date?: string
  size?: number
  ext?: string
  onOpen?: () => void
}
export type FbProgress = { key: string; label: string; pct: number }

type NameActions = {
  startRename: (id: string) => void
  changeName: (id: string, value: string) => void
  commitName: (id: string) => void
  cancelName: (id: string) => void
  remove: (id: string) => void
}

export interface FolderBuilderDialogProps {
  /** Where the window's top level is on the page: course › module › … › tab › element › the page's folder. */
  place: string[]
  /** Folders opened inside the window, from its top level down. */
  path: string[]
  /** 0 = the top level, 1 = the first folder in `path`, … */
  onGoTo: (level: number) => void
  newName: string
  onNewNameChange: (value: string) => void
  onAddFolder: () => void
  /** The file input's `accept`. */
  accept: string
  /** The file types this course takes, each with its size limit (MB). Empty: none. */
  types: { label: string; limit?: number }[]
  onAddFiles: (files: File[]) => void
  folders: FbNewFolder[]
  files: FbNewFile[]
  folderActions: NameActions & { open: (id: string) => void }
  fileActions: NameActions
  existing: FbExistingItem[]
  /** Everything added, all levels. */
  totals: { folders: number; files: number }
  saving: boolean
  progress: FbProgress[]
  /** ✕, Cancel, Esc. The page asks first (`confirm`) when something was added. */
  onClose: () => void
  onCreate: () => void
  /** "Discard what you added?" is open. */
  confirm: boolean
  onKeepEditing: () => void
  onDiscard: () => void
  onCreateFromConfirm: () => void
}

// ─── Look (Kalvi's Inset tokens) ───────────────────────────────────────────────
const CSS = `
  .fbd-root { position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center; padding: 16px; color: #17181b; font-family: inherit; }
  .fbd-root.fbd-top { z-index: 120; }
  .fbd-back { position: fixed; inset: 0; background: rgba(23,24,27,.32); backdrop-filter: blur(1.5px); }
  .fbd-panel { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 760px; max-height: calc(100dvh - 32px); background: #fff; border-radius: 14px; overflow: hidden; box-shadow: 0 24px 80px rgba(23,24,27,.32), 0 0 0 1px rgba(23,24,27,.06); animation: fbd-pop .16s ease-out; }
  .fbd-panel.fbd-small { max-width: 440px; }
  @keyframes fbd-pop { from { opacity: 0; transform: translateY(-6px) scale(.985); } to { opacity: 1; transform: none; } }

  .fbd-head { display: flex; align-items: flex-start; gap: 12px; padding: 16px 20px 8px; flex-shrink: 0; }
  .fbd-head > div { flex: 1; min-width: 0; }
  .fbd-head h2 { margin: 0; font-size: 16px; line-height: 22px; font-weight: 600; letter-spacing: -.01em; color: #17181b; }
  .fbd-head p { margin: 3px 0 0; font-size: 13px; line-height: 19px; color: #6b6f76; }
  .fbd-head p b { color: #17181b; font-weight: 600; }
  .fbd-x { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; flex-shrink: 0; margin-right: -4px; border: none; border-radius: 7px; background: #fdf0ee; color: #b42318; cursor: pointer; transition: background .1s, color .1s; }
  .fbd-x:hover:not(:disabled) { background: #b42318; color: #fff; }
  .fbd-x:disabled { opacity: .45; cursor: not-allowed; }

  .fbd-body { flex: 1; min-height: 0; overflow-y: auto; padding: 10px 20px 18px; display: flex; flex-direction: column; gap: 16px; scrollbar-width: thin; }

  .fbd-where { display: flex; align-items: center; gap: 10px; min-height: 38px; padding: 4px 5px 4px 12px; border: 1px solid #e4e2dd; border-radius: 9px; background: #fafaf8; }
  .fbd-where-label { flex-shrink: 0; font-size: 12px; color: #6b6f76; }
  .fbd-trail { display: flex; align-items: center; gap: 5px; flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; font-size: 13px; color: #6b6f76; }
  .fbd-trail > span, .fbd-trail > button, .fbd-trail > b { min-width: 3ch; flex-shrink: 1; overflow: hidden; text-overflow: ellipsis; }
  /* The page's own place gives way first; the folders opened in here stay readable. */
  .fbd-trail > span { flex-shrink: 60; max-width: 170px; }
  /* Barely: even a fraction of a pixel taken from "theory" turned it into "theo…". */
  .fbd-trail > button { flex-shrink: .01; max-width: 180px; }
  .fbd-trail > svg { flex-shrink: 0; color: #a3a6ac; }
  .fbd-trail > button { padding: 0; border: none; background: none; font: inherit; color: #17181b; cursor: pointer; text-decoration: underline; text-decoration-color: transparent; text-underline-offset: 2px; transition: text-decoration-color .1s; }
  .fbd-trail > button:hover { text-decoration-color: currentColor; }
  .fbd-trail > b { flex-shrink: 0; max-width: 180px; font-weight: 600; color: #17181b; }
  .fbd-trail > em { flex-shrink: 0; font-style: normal; color: #8a8e95; }

  .fbd-field { display: flex; flex-direction: column; gap: 6px; }
  .fbd-label { font-size: 12.5px; font-weight: 500; color: #2b2d31; }
  .fbd-add { display: flex; gap: 8px; }
  .fbd-input { height: 36px; width: 100%; min-width: 0; padding: 0 10px; border: 1px solid #e2e0db; border-radius: 7px; background: #fff; font: inherit; font-size: 13.5px; color: #17181b; outline: none; transition: border-color .1s, box-shadow .1s; }
  .fbd-input::placeholder { color: #8a8e95; }
  .fbd-input:focus { border-color: #1d5d52; box-shadow: 0 0 0 3px rgba(29,93,82,.16); }
  .fbd-input:disabled { background: #fafaf8; color: #6b6f76; }

  .fbd-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; flex-shrink: 0; border: 1px solid #e2e0db; border-radius: 7px; background: #fff; font: inherit; font-size: 13px; font-weight: 500; color: #17181b; white-space: nowrap; cursor: pointer; user-select: none; transition: background .1s, border-color .1s, color .1s; }
  .fbd-btn:hover:not(:disabled) { background: #f7f6f4; border-color: #d3d1cb; }
  .fbd-btn:disabled { opacity: .45; cursor: not-allowed; }
  .fbd-btn:focus-visible, .fbd-x:focus-visible, .fbd-trail > button:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(29,93,82,.22); }
  .fbd-btn.fbd-tall { height: 36px; }
  .fbd-btn.fbd-sm { height: 28px; padding: 0 10px; font-size: 12.5px; }
  .fbd-btn.fbd-primary { background: #17181b; border-color: #17181b; color: #fff; }
  .fbd-btn.fbd-primary:hover:not(:disabled) { background: #2a2b30; border-color: #2a2b30; }
  .fbd-btn.fbd-danger { color: #b42318; }
  .fbd-btn.fbd-danger:hover:not(:disabled) { background: #fdf0ee; border-color: rgba(180,35,24,.4); }
  .fbd-btn.fbd-icon { width: 28px; height: 28px; padding: 0; border-color: transparent; background: transparent; color: #6b6f76; }
  .fbd-btn.fbd-icon:hover:not(:disabled) { background: #f2f1ee; border-color: transparent; color: #17181b; }
  .fbd-btn.fbd-icon.fbd-bin:hover:not(:disabled) { background: #fdf0ee; color: #b42318; }

  .fbd-drop { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 16px; border: 2px dashed #e2e0db; border-radius: 10px; text-align: center; cursor: pointer; transition: border-color .1s, background .1s; }
  .fbd-drop:hover { border-color: #d3d1cb; background: #fafaf8; }
  .fbd-drop.fbd-on { border-color: #17181b; background: #fafaf8; }
  .fbd-drop.fbd-off { cursor: default; background: #fafaf8; }
  .fbd-drop-line { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px; font-size: 13px; color: #45484f; }
  .fbd-drop-line > svg { color: #6b6f76; }
  .fbd-drop-hint { font-size: 12px; line-height: 17px; color: #6b6f76; }

  .fbd-sec { margin: 0 0 6px; font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: #8a8e95; }
  .fbd-list { margin: 0; padding: 0; list-style: none; border: 1px solid #e4e2dd; border-radius: 10px; overflow: hidden; }
  .fbd-row { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 8px 8px 8px 12px; background: #fff; }
  .fbd-row + .fbd-row { border-top: 1px solid #efeeea; }
  .fbd-row.fbd-open { cursor: pointer; transition: background .1s; }
  .fbd-row.fbd-open:hover { background: #f7f6f4; }
  .fbd-tile { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex-shrink: 0; border-radius: 8px; font-size: 10.5px; font-weight: 700; letter-spacing: .02em; }
  .fbd-main { display: flex; flex-direction: column; flex: 1; min-width: 0; }
  .fbd-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 19px; font-weight: 500; color: #17181b; }
  .fbd-name i { font-style: normal; font-weight: 400; color: #8a8e95; }
  .fbd-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 17px; color: #6b6f76; }
  .fbd-acts { display: flex; align-items: center; gap: 2px; flex-shrink: 0; }
  .fbd-chev { flex-shrink: 0; color: #a3a6ac; }
  .fbd-rename { display: flex; align-items: center; gap: 6px; }
  .fbd-rename .fbd-input { height: 30px; font-size: 13px; }
  .fbd-rename span { flex-shrink: 0; font-size: 13px; color: #8a8e95; }

  .fbd-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 14px 16px 4px; text-align: center; }
  .fbd-bars { display: flex; gap: 4px; margin-bottom: 4px; }
  .fbd-bars span { height: 10px; border-radius: 3px; background: #e4e2dd; }
  .fbd-bars span:last-child { background: #1d5d52; }
  .fbd-empty h3 { margin: 0; font-size: 14px; font-weight: 600; color: #17181b; }
  .fbd-empty p { margin: 0; max-width: 380px; font-size: 13px; color: #6b6f76; }

  .fbd-foot { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; padding: 12px 20px; flex-shrink: 0; border-top: 1px solid #efeeea; background: #fafaf8; }
  .fbd-note { margin-right: auto; font-size: 12.5px; color: #6b6f76; }
  .fbd-note b { font-weight: 600; color: #17181b; }
  .fbd-foot .fbd-danger.fbd-left { margin-right: auto; }

  .fbd-busy { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 24px; background: rgba(255,255,255,.96); text-align: center; }
  .fbd-busy h3 { margin: 6px 0 0; font-size: 14px; font-weight: 600; color: #17181b; }
  .fbd-busy p { margin: 0; font-size: 12.5px; color: #6b6f76; }
  .fbd-prog { display: flex; flex-direction: column; gap: 10px; width: 100%; max-width: 420px; max-height: 220px; margin: 12px 0 0; padding: 0; overflow-y: auto; list-style: none; text-align: left; }
  .fbd-prog-top { display: flex; justify-content: space-between; gap: 12px; font-size: 12.5px; color: #45484f; }
  .fbd-prog-top span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fbd-prog-top span:last-child { flex-shrink: 0; color: #6b6f76; font-variant-numeric: tabular-nums; }
  .fbd-bar { height: 4px; margin-top: 4px; border-radius: 99px; background: #f2f1ee; overflow: hidden; }
  .fbd-bar i { display: block; height: 100%; border-radius: 99px; background: #17181b; transition: width .3s; }
  .fbd-spin { animation: fbd-spin .8s linear infinite; }
  @keyframes fbd-spin { to { transform: rotate(360deg); } }

  @media (max-width: 600px) {
    .fbd-root { padding: 8px; }
    .fbd-panel { max-height: calc(100dvh - 16px); }
    .fbd-head, .fbd-body, .fbd-foot { padding-left: 14px; padding-right: 14px; }
    .fbd-add { flex-direction: column; }
    /* Only the folders of this window: the page's place doesn't fit beside them. */
    .fbd-trail > span, .fbd-trail > span + svg { display: none; }
    .fbd-note { flex-basis: 100%; }
  }
`

// Kalvi's file badges (components/lms/Resources.tsx KIND_BADGE).
const KINDS: { exts: string[]; text: string; bg: string; fg: string }[] = [
  { exts: ["mp4", "mov", "avi", "mkv", "webm"], text: "MP4", bg: "#f3eefa", fg: "#5b3f8c" },
  { exts: ["ppt", "pptx"], text: "PPT", bg: "#fff1e2", fg: "#b4610f" },
  { exts: ["pdf"], text: "PDF", bg: "#fde9e7", fg: "#b3362b" },
  { exts: ["png", "jpg", "jpeg", "gif", "webp", "svg"], text: "IMG", bg: "#e6f3ff", fg: "#1f6cb0" },
  { exts: ["zip", "rar", "7z", "tar", "gz"], text: "ZIP", bg: "#f2f1ee", fg: "#45484f" },
  { exts: ["doc", "docx", "odt", "rtf", "txt", "xls", "xlsx", "csv"], text: "DOC", bg: "#f1f6f4", fg: "#154a41" },
  { exts: ["mp3", "wav", "aac", "m4a", "ogg"], text: "MP3", bg: "#f3eefa", fg: "#5b3f8c" },
]
const FOLDER_TONE = { background: "#fff6d8", color: "#9a7400" }
const PAGE_TONE = { background: "#f1f6f4", color: "#154a41" }

function FileBadge({ ext }: { ext: string }) {
  const k = KINDS.find(x => x.exts.includes(ext))
  return (
    <span className="fbd-tile" style={{ background: k?.bg ?? "#f2f1ee", color: k?.fg ?? "#6b6f76" }}>
      {k?.text ?? (ext ? ext.slice(0, 4).toUpperCase() : <FileText size={15} />)}
    </span>
  )
}

function Spinner({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className="fbd-spin" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`
const fmtSize = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`)

/** "PDF, PPTX up to 90 MB · Images up to 20 MB" — types with the same limit share it. */
function typesLine(types: { label: string; limit?: number }[]) {
  const groups: { limit?: number; labels: string[] }[] = []
  for (const t of types) {
    const g = groups.find(x => x.limit === t.limit)
    if (g) g.labels.push(t.label)
    else groups.push({ limit: t.limit, labels: [t.label] })
  }
  return groups.map(g => (g.limit ? `${g.labels.join(", ")} up to ${fmtLimit(g.limit)}` : g.labels.join(", "))).join(" · ")
}

/** "2 folders and 3 files", "1 file", "" */
function workText(t: { folders: number; files: number }) {
  return [t.folders ? plural(t.folders, "folder") : "", t.files ? plural(t.files, "file") : ""].filter(Boolean).join(" and ")
}

function RenameBox({ value, suffix, onChange, onCommit, onCancel }: { value: string; suffix?: string; onChange: (v: string) => void; onCommit: () => void; onCancel: () => void }) {
  // Enter / Esc already decided: the blur that follows must not save again
  // (after Esc it would keep the name that was just cancelled).
  const done = useRef(false)
  return (
    <div className="fbd-rename" onClick={e => e.stopPropagation()}>
      <input
        className="fbd-input"
        autoFocus
        value={value}
        aria-label="New name"
        onChange={e => onChange(e.target.value)}
        onBlur={() => { if (!done.current) onCommit() }}
        onFocus={e => e.currentTarget.select()}
        onKeyDown={e => {
          if (e.key === "Enter") { e.preventDefault(); done.current = true; onCommit() }
          // Esc here only stops the renaming — not the whole window.
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done.current = true; onCancel() }
        }}
      />
      {suffix ? <span>{suffix}</span> : null}
    </div>
  )
}

// ─── The window ────────────────────────────────────────────────────────────────
export default function FolderBuilderDialog(props: FolderBuilderDialogProps) {
  const {
    place, path, onGoTo, newName, onNewNameChange, onAddFolder, accept, types, onAddFiles,
    folders, files, folderActions, fileActions, existing, totals, saving, progress,
    onClose, onCreate, confirm, onKeepEditing, onDiscard, onCreateFromConfirm,
  } = props

  const nameRef = useRef<HTMLInputElement>(null)
  const pickRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  const live = useRef(props)
  live.current = props

  const takesFiles = types.length > 0
  const root = place[place.length - 1] || "Top level"
  const here = path.length ? path[path.length - 1] : root
  const added = totals.folders + totals.files
  const busy = saving || confirm

  // Esc: the open question first, else the window (asking first when something was added).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      const p = live.current
      if (p.saving) return
      e.preventDefault()
      if (p.confirm) p.onKeepEditing()
      else p.onClose()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  // The page under it doesn't scroll while it is open.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => { document.body.style.overflow = prev }
  }, [])

  // Ready to type a folder name — on opening and after moving to another folder.
  useEffect(() => {
    if (!live.current.saving && !live.current.confirm) nameRef.current?.focus({ preventScroll: true })
  }, [path.length])

  // Files dropped anywhere on the window are added here. A drop outside the drop
  // zone used to make the browser open the file — and every folder added was gone.
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files")
  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    depth.current += 1
    if (!busy && takesFiles) setOver(true)
  }
  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    depth.current = Math.max(0, depth.current - 1)
    if (!depth.current) setOver(false)
  }
  const onDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = !busy && takesFiles ? "copy" : "none"
  }
  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    depth.current = 0
    setOver(false)
    if (!busy && takesFiles) onAddFiles(Array.from(e.dataTransfer.files))
  }

  const createLabel = saving
    ? "Creating…"
    : totals.folders && totals.files
      ? "Create & upload"
      : totals.files
        ? `Upload ${plural(totals.files, "file")}`
        : totals.folders
          ? `Create ${plural(totals.folders, "folder")}`
          : "Create"

  const empty = !folders.length && !files.length && !existing.length

  return (
    <>
      <style>{CSS}</style>
      <div className="fbd-root" onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={onDragOver} onDrop={onDrop}>
        <div className="fbd-back" aria-hidden="true" />
        <div className="fbd-panel" role="dialog" aria-modal="true" aria-labelledby="fbd-title" aria-busy={saving || undefined}>
          {/* ── Head ─────────────────────────────────────────────────────── */}
          <div className="fbd-head">
            <div>
              <h2 id="fbd-title">Create folders</h2>
              <p>Make folders here and put files in them. Nothing is saved until you press <b>{createLabel === "Creating…" ? "Create" : createLabel}</b>.</p>
            </div>
            <button type="button" className="fbd-x" aria-label="Close" title="Close" onClick={onClose} disabled={saving}>
              <X size={15} />
            </button>
          </div>

          {/* ── Body ─────────────────────────────────────────────────────── */}
          <div className="fbd-body">
            {/* Where it all goes — the folders opened in here continue the page's place. */}
            <div className="fbd-where">
              <span className="fbd-where-label">Saving in</span>
              <div className="fbd-trail">
                {place.slice(0, -1).map((p, i) => (
                  <Fragment key={`p${i}`}>
                    <span title={p}>{p}</span>
                    <ChevronRight size={12} aria-hidden="true" />
                  </Fragment>
                ))}
                {path.length ? (
                  <button type="button" title={`Back to ${root}`} onClick={() => onGoTo(0)}>{root}</button>
                ) : (
                  <b title={root}>{root}</b>
                )}
                {path.length > 3 && (
                  <>
                    <ChevronRight size={12} aria-hidden="true" />
                    <em title={path.slice(0, -2).join(" › ")}>…</em>
                  </>
                )}
                {path.map((p, i) => {
                  // More than three deep: all but the last two fold into "…" (Up still walks back).
                  if (path.length > 3 && i < path.length - 2) return null
                  return (
                    <Fragment key={`f${i}`}>
                      <ChevronRight size={12} aria-hidden="true" />
                      {i < path.length - 1 ? (
                        <button type="button" title={`Back to ${p}`} onClick={() => onGoTo(i + 1)}>{p}</button>
                      ) : (
                        <b title={p}>{p}</b>
                      )}
                    </Fragment>
                  )
                })}
              </div>
              {path.length > 0 && (
                <button type="button" className="fbd-btn fbd-sm" onClick={() => onGoTo(path.length - 1)} title={`Up to ${path.length > 1 ? path[path.length - 2] : root}`}>
                  <ArrowUp size={13} /> Up
                </button>
              )}
            </div>

            <div className="fbd-field">
              <label className="fbd-label" htmlFor="fbd-new-folder">Add a folder</label>
              <div className="fbd-add">
                <input
                  id="fbd-new-folder"
                  ref={nameRef}
                  className="fbd-input"
                  value={newName}
                  maxLength={120}
                  disabled={saving}
                  placeholder={path.length ? `Folder name — it goes inside ${here}` : "Folder name, e.g. Week 1"}
                  onChange={e => onNewNameChange(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" && newName.trim()) { e.preventDefault(); onAddFolder() } }}
                />
                <button type="button" className="fbd-btn fbd-tall" disabled={!newName.trim() || saving} onClick={onAddFolder}>
                  <FolderPlus size={14} /> Add folder
                </button>
              </div>
            </div>

            <div className="fbd-field">
              <span className="fbd-label">Add files</span>
              <div
                className={`fbd-drop${over ? " fbd-on" : ""}${takesFiles ? "" : " fbd-off"}`}
                onClick={() => { if (takesFiles && !busy) pickRef.current?.click() }}
              >
                {takesFiles ? (
                  <>
                    <div className="fbd-drop-line">
                      <Upload size={17} aria-hidden="true" />
                      {over ? (
                        <span>Drop to add them to <b>{here}</b></span>
                      ) : (
                        <>
                          <span>Drop files here, or</span>
                          <button type="button" className="fbd-btn fbd-sm" disabled={busy} onClick={e => { e.stopPropagation(); pickRef.current?.click() }}>
                            Choose files
                          </button>
                        </>
                      )}
                    </div>
                    <div className="fbd-drop-hint">{typesLine(types)}</div>
                  </>
                ) : (
                  <>
                    <div className="fbd-drop-line">This course doesn’t take files yet</div>
                    <div className="fbd-drop-hint">Turn a type on in Course Setup › Resource Type to add files here.</div>
                  </>
                )}
                <input
                  ref={pickRef}
                  type="file"
                  multiple
                  hidden
                  accept={accept}
                  onChange={e => { onAddFiles(Array.from(e.target.files || [])); e.target.value = "" }}
                />
              </div>
            </div>

            {/* What was added at this level — not on the server yet. */}
            {(folders.length > 0 || files.length > 0) && (
              <section>
                <h3 className="fbd-sec">Not saved yet · {folders.length + files.length}</h3>
                <ul className="fbd-list">
                  {folders.map(f => (
                    <li
                      key={f.id}
                      className={`fbd-row${f.editing ? "" : " fbd-open"}`}
                      title={f.editing ? undefined : `Open ${f.name}`}
                      onClick={() => { if (!f.editing) folderActions.open(f.id) }}
                    >
                      <span className="fbd-tile" style={FOLDER_TONE}><Folder size={16} /></span>
                      <div className="fbd-main">
                        {f.editing ? (
                          <RenameBox
                            value={f.editValue}
                            onChange={v => folderActions.changeName(f.id, v)}
                            onCommit={() => folderActions.commitName(f.id)}
                            onCancel={() => folderActions.cancelName(f.id)}
                          />
                        ) : (
                          <>
                            <span className="fbd-name">{f.name}</span>
                            <span className="fbd-meta">
                              {f.files || f.subFolders
                                ? [f.files ? plural(f.files, "file") : "", f.subFolders ? plural(f.subFolders, "folder") : ""].filter(Boolean).join(" · ")
                                : "Empty · open it to add files inside"}
                            </span>
                          </>
                        )}
                      </div>
                      {!f.editing && (
                        <div className="fbd-acts" onClick={e => e.stopPropagation()}>
                          <button type="button" className="fbd-btn fbd-icon" aria-label={`Rename ${f.name}`} title="Rename" disabled={saving} onClick={() => folderActions.startRename(f.id)}>
                            <Pencil size={13} />
                          </button>
                          <button type="button" className="fbd-btn fbd-icon fbd-bin" aria-label={`Remove ${f.name}`} title="Remove" disabled={saving} onClick={() => folderActions.remove(f.id)}>
                            <Trash2 size={13} />
                          </button>
                          <ChevronRight size={16} className="fbd-chev" aria-hidden="true" />
                        </div>
                      )}
                    </li>
                  ))}
                  {files.map(f => (
                    <li key={f.id} className="fbd-row">
                      <FileBadge ext={f.ext} />
                      <div className="fbd-main">
                        {f.editing ? (
                          <RenameBox
                            value={f.editValue}
                            suffix={f.ext ? `.${f.ext}` : undefined}
                            onChange={v => fileActions.changeName(f.id, v)}
                            onCommit={() => fileActions.commitName(f.id)}
                            onCancel={() => fileActions.cancelName(f.id)}
                          />
                        ) : (
                          <>
                            <span className="fbd-name" title={`${f.name}${f.ext ? `.${f.ext}` : ""}`} onDoubleClick={() => fileActions.startRename(f.id)}>
                              {f.name}{f.ext ? <i>.{f.ext}</i> : null}
                            </span>
                            <span className="fbd-meta">{[f.ext.toUpperCase(), fmtSize(f.size)].filter(Boolean).join(" · ")}</span>
                          </>
                        )}
                      </div>
                      {!f.editing && (
                        <div className="fbd-acts">
                          <button type="button" className="fbd-btn fbd-icon" aria-label={`Rename ${f.name}`} title="Rename" disabled={saving} onClick={() => fileActions.startRename(f.id)}>
                            <Pencil size={13} />
                          </button>
                          <button type="button" className="fbd-btn fbd-icon fbd-bin" aria-label={`Remove ${f.name}`} title="Remove" disabled={saving} onClick={() => fileActions.remove(f.id)}>
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* What the server already has at this level. */}
            {existing.length > 0 && (
              <section>
                <h3 className="fbd-sec">Already in {here} · {existing.length}</h3>
                <ul className="fbd-list">
                  {existing.map(x => {
                    const meta =
                      x.kind === "group" ? "Folder group"
                        : x.kind === "folder" ? ["Folder", x.date].filter(Boolean).join(" · ")
                          : x.kind === "page" ? ["Page", x.date].filter(Boolean).join(" · ")
                            : [x.ext ? x.ext.toUpperCase() : "File", x.size ? fmtSize(x.size) : "", x.date].filter(Boolean).join(" · ")
                    return (
                      <li
                        key={x.key}
                        className={`fbd-row${x.onOpen ? " fbd-open" : ""}`}
                        title={x.onOpen ? `Open ${x.name}` : x.name}
                        onClick={x.onOpen}
                      >
                        {x.kind === "group" || x.kind === "folder" ? (
                          <span className="fbd-tile" style={FOLDER_TONE}><Folder size={16} /></span>
                        ) : x.kind === "page" ? (
                          <span className="fbd-tile" style={PAGE_TONE}><FileText size={15} /></span>
                        ) : (
                          <FileBadge ext={x.ext ?? ""} />
                        )}
                        <div className="fbd-main">
                          <span className="fbd-name">{x.name}</span>
                          <span className="fbd-meta">{meta}</span>
                        </div>
                        {x.onOpen && <ChevronRight size={16} className="fbd-chev" aria-hidden="true" />}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            {empty && (
              <div className="fbd-empty">
                <div className="fbd-bars" aria-hidden="true"><span style={{ width: 34 }} /><span style={{ width: 52 }} /><span style={{ width: 34 }} /></div>
                <h3>{path.length ? `${here} is empty` : "Nothing here yet"}</h3>
                <p>{`Add a folder ${path.length ? "inside it" : "above"}${takesFiles ? ", or drop files to put them here" : ""}.`}</p>
              </div>
            )}
          </div>

          {/* ── Foot ─────────────────────────────────────────────────────── */}
          <div className="fbd-foot">
            <span className="fbd-note">{added ? <><b>{workText(totals)}</b> not saved yet</> : "Nothing added yet"}</span>
            <button type="button" className="fbd-btn" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="button" className="fbd-btn fbd-primary" onClick={onCreate} disabled={!added || saving}>
              {saving ? <Spinner /> : <Upload size={14} />} {createLabel}
            </button>
          </div>

          {/* ── Saving ───────────────────────────────────────────────────── */}
          {saving && (
            <div className="fbd-busy" role="status">
              <Spinner size={24} />
              <h3>Creating folders and uploading files…</h3>
              <p>Keep this window open until it finishes.</p>
              {progress.length > 0 && (
                <ul className="fbd-prog">
                  {progress.map(p => (
                    <li key={p.key}>
                      <div className="fbd-prog-top"><span title={p.label}>{p.label}</span><span>{p.pct}%</span></div>
                      <div className="fbd-bar"><i style={{ width: `${p.pct}%` }} /></div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── "Discard what you added?" ─────────────────────────────────────── */}
      {confirm && (
        <div className="fbd-root fbd-top" onDragOver={e => e.preventDefault()} onDrop={e => e.preventDefault()}>
          <div className="fbd-back" aria-hidden="true" />
          <div className="fbd-panel fbd-small" role="alertdialog" aria-modal="true" aria-labelledby="fbd-confirm-title" aria-describedby="fbd-confirm-text">
            <div className="fbd-head">
              <div>
                <h2 id="fbd-confirm-title">Discard what you added?</h2>
                <p id="fbd-confirm-text"><b>{workText(totals) || "Nothing"}</b> {added === 1 ? "isn’t" : "aren’t"} saved yet. Closing throws {added === 1 ? "it" : "them"} away.</p>
              </div>
              <button type="button" className="fbd-x" aria-label="Keep editing" title="Keep editing" onClick={onKeepEditing}>
                <X size={15} />
              </button>
            </div>
            <div className="fbd-foot">
              <button type="button" className="fbd-btn fbd-danger fbd-left" onClick={onDiscard}>
                <Trash2 size={14} /> Discard
              </button>
              <button type="button" className="fbd-btn" autoFocus onClick={onKeepEditing}>Keep editing</button>
              <button type="button" className="fbd-btn fbd-primary" onClick={onCreateFromConfirm}>
                <Upload size={14} /> {totals.folders && totals.files ? "Create & upload" : totals.files ? "Upload now" : "Create now"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
