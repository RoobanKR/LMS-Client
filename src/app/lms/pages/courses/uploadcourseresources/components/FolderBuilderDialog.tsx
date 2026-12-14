"use client"

// The "Create folders" window of the resource page (uploadcourseresources/page.tsx).
//
//   Create folders                                                                 ✕
//   (1) Add folders or files  (2) Open a folder to add files inside it  (3) Press Create
//   Saving in  Course › Module › Topic › I Do › Learning Resources › [Week 2]
//   ┌ FOLDERS ─────────────┬─────────────────────────────────────────────────────────┐
//   │ ▾ Learning Resources │ ← Back   [Week 2]  New                                  │
//   │   ▸ Week 1           │ ┌ Add a folder in Week 2 ──┐ ┌ Add files to Week 2 ─────┐ │
//   │   ▾ Week 2   New  ◀  │ │ [ name …    ] [Add folder]│ │ ⤒ Drop, or [Choose files] │ │
//   │       Day 1  New     │ └───────────────────────────┘ └──────────────────────────┘ │
//   │                      │ In Week 2 · 2 items                                       │
//   │                      │  [folder] Day 1      New  Empty            ✎ 🗑 [Open ›]  │
//   │                      │  [PDF]    notes.pdf  New  PDF · 2.3 MB     ✎ 🗑           │
//   └──────────────────────┴─────────────────────────────────────────────────────────┘
//   2 folders and 1 file added · not saved yet                [Cancel] [Create & upload]
//
// The tree on the left is the whole place — what is already there and what was
// added in here (New) — with the open folder highlighted, so nobody has to work
// out where they are; a click opens a folder. Orange marks only what matters:
// where you are, what is new, and the button that saves. ✕, Cancel and Esc ask
// "Discard what you added?" first when something was added; files dropped
// anywhere on the window go to the open folder. The page keeps all the state and
// does the saving; this only draws.
import React, { Fragment, useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, ChevronDown, ChevronRight, FileText, Folder, FolderOpen, FolderPlus, Layers, Pencil, Trash2, Upload, X } from "lucide-react"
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
  /** Folders directly in it. */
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
/** Something the server already has in the open folder. Read only; a folder opens. */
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
/** One folder of the window's tree: its top level, a group, a folder the server has, or one added here. */
export type FbTreeNode = {
  id: string
  name: string
  kind: "root" | "group" | "folder" | "new"
  children: FbTreeNode[]
  /** Makes it the open folder. */
  open: () => void
}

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
  /** Every folder there is, from the window's top level down. */
  tree: FbTreeNode
  /** The open folder's node in `tree`. */
  currentId: string
  newName: string
  onNewNameChange: (value: string) => void
  onAddFolder: () => void
  /** The file input's `accept`. */
  accept: string
  /** The file types this course takes, each with its size limit (MB). Empty: none. */
  types: { label: string; limit?: number }[]
  onAddFiles: (files: File[]) => void
  /** Added in the open folder. */
  folders: FbNewFolder[]
  files: FbNewFile[]
  folderActions: NameActions & { open: (id: string) => void }
  fileActions: NameActions
  /** What the server has in the open folder. */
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

// ─── Look ──────────────────────────────────────────────────────────────────────
// Kalvi's quiet neutrals (Inset tokens) with the LMS orange (page.tsx T.orange)
// kept for the few places that need it.
const CSS = `
  .fbd-root { position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center; padding: 24px; color: #17181b; font-family: inherit; }
  .fbd-root.fbd-top { z-index: 120; }
  .fbd-back { position: fixed; inset: 0; background: rgba(23,24,27,.38); backdrop-filter: blur(2px); }
  .fbd-panel { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 1140px; height: min(780px, calc(100dvh - 48px)); background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 24px 80px rgba(23,24,27,.32), 0 0 0 1px rgba(23,24,27,.06); animation: fbd-pop .16s ease-out; }
  .fbd-panel.fbd-small { max-width: 460px; height: auto; }
  @keyframes fbd-pop { from { opacity: 0; transform: translateY(-6px) scale(.985); } to { opacity: 1; transform: none; } }

  .fbd-head { display: flex; align-items: flex-start; gap: 16px; padding: 20px 24px 16px; flex-shrink: 0; }
  .fbd-head > div { flex: 1; min-width: 0; }
  .fbd-head h2 { margin: 0; font-size: 19px; line-height: 26px; font-weight: 600; letter-spacing: -.01em; color: #17181b; }
  .fbd-head p { margin: 4px 0 0; font-size: 14px; line-height: 21px; color: #45484f; }
  .fbd-head p b { font-weight: 600; color: #17181b; }
  .fbd-steps { display: flex; flex-wrap: wrap; gap: 6px 20px; margin: 9px 0 0; padding: 0; list-style: none; font-size: 13.5px; line-height: 20px; color: #45484f; }
  .fbd-steps li { display: flex; align-items: center; gap: 8px; }
  .fbd-steps i { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; flex-shrink: 0; border-radius: 50%; background: #f2f1ee; font-style: normal; font-size: 11.5px; font-weight: 600; color: #45484f; }
  .fbd-steps b { font-weight: 600; color: #17181b; }
  .fbd-x { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; flex-shrink: 0; margin: -4px -6px 0 0; border: none; border-radius: 9px; background: transparent; color: #6b6f76; cursor: pointer; transition: background .1s, color .1s; }
  .fbd-x:hover:not(:disabled) { background: #f2f1ee; color: #17181b; }
  .fbd-x:disabled { opacity: .45; cursor: not-allowed; }

  /* Where it is saved: the page's place, then the folders opened in here. */
  .fbd-where { display: flex; align-items: flex-start; gap: 12px; padding: 10px 24px; flex-shrink: 0; border-top: 1px solid #efeeea; border-bottom: 1px solid #efeeea; background: #fafaf8; }
  .fbd-where-label { flex-shrink: 0; font-size: 13px; line-height: 30px; font-weight: 500; color: #6b6f76; }
  .fbd-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 4px; flex: 1; min-width: 0; font-size: 14px; line-height: 30px; color: #45484f; }
  .fbd-crumbs > svg { flex-shrink: 0; color: #a3a6ac; }
  .fbd-crumbs > span { max-width: 100%; padding: 0 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fbd-crumbs > button { max-width: 280px; height: 30px; padding: 0 8px; border: none; border-radius: 7px; background: none; font: inherit; font-weight: 500; color: #17181b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; transition: background .1s; }
  .fbd-crumbs > button:hover:not(:disabled) { background: #efeeea; }
  .fbd-crumbs > b { display: inline-flex; align-items: center; gap: 6px; max-width: 320px; height: 30px; padding: 0 12px; border-radius: 999px; background: #fff3ea; font-weight: 600; color: #b84d08; }
  .fbd-crumbs > b svg { flex-shrink: 0; }
  .fbd-crumbs > b span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .fbd-main { display: flex; flex: 1; min-height: 0; }

  /* The tree. */
  .fbd-side { display: flex; flex-direction: column; width: 280px; flex-shrink: 0; border-right: 1px solid #efeeea; background: #fafaf8; }
  .fbd-side-head { padding: 16px 20px 8px; font-size: 11.5px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: #8a8e95; }
  .fbd-tree { flex: 1; min-height: 0; margin: 0; padding: 0 10px 14px; overflow: auto; list-style: none; scrollbar-width: thin; }
  .fbd-tree ul { margin: 0; padding: 0; list-style: none; }
  .fbd-node { display: flex; align-items: center; gap: 2px; height: 36px; margin: 1px 0; padding-right: 8px; border-radius: 8px; color: #2b2d31; transition: background .1s; }
  .fbd-node:hover { background: #f2f1ee; }
  .fbd-node.fbd-here { background: #fff3ea; color: #b84d08; box-shadow: inset 3px 0 0 #e8640c; }
  .fbd-caret { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; flex-shrink: 0; padding: 0; border: none; border-radius: 6px; background: none; color: #8a8e95; cursor: pointer; }
  .fbd-caret:hover { background: #e4e2dd; color: #17181b; }
  .fbd-caret.fbd-none { visibility: hidden; }
  .fbd-node-btn { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; height: 100%; padding: 0 4px; border: none; border-radius: 6px; background: none; font: inherit; font-size: 13.5px; color: inherit; text-align: left; cursor: pointer; }
  .fbd-node-btn:disabled { cursor: default; }
  .fbd-node-btn svg { flex-shrink: 0; color: #6b6f76; }
  .fbd-node.fbd-here .fbd-node-btn { font-weight: 600; }
  .fbd-node.fbd-here .fbd-node-btn svg { color: #e8640c; }
  .fbd-node-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .fbd-new { display: inline-flex; align-items: center; flex-shrink: 0; height: 19px; padding: 0 8px; border-radius: 999px; background: #fff3ea; font-size: 11px; font-weight: 600; letter-spacing: .02em; color: #b84d08; }
  .fbd-node.fbd-here .fbd-new { background: #fff; }

  /* The open folder. */
  .fbd-pane { display: flex; flex-direction: column; gap: 18px; flex: 1; min-width: 0; padding: 20px 24px 24px; overflow-y: auto; scrollbar-width: thin; }
  .fbd-title { display: flex; align-items: center; gap: 12px; min-height: 42px; }
  .fbd-title-icon { display: flex; align-items: center; justify-content: center; width: 42px; height: 42px; flex-shrink: 0; border-radius: 11px; background: #f2f1ee; color: #45484f; }
  .fbd-title-text { display: flex; flex-direction: column; min-width: 0; }
  .fbd-title-text h3 { display: flex; align-items: center; gap: 8px; min-width: 0; margin: 0; font-size: 18px; line-height: 24px; font-weight: 600; color: #17181b; }
  .fbd-title-text h3 > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fbd-title-text p { margin: 2px 0 0; font-size: 13px; color: #6b6f76; }

  .fbd-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 14px; }
  .fbd-card { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 14px 16px 16px; border: 1px solid #e4e2dd; border-radius: 12px; background: #fff; }
  .fbd-card-title { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 14px; line-height: 20px; font-weight: 500; color: #45484f; }
  .fbd-card-title > svg { flex-shrink: 0; color: #6b6f76; }
  .fbd-card-title > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fbd-card-title b { font-weight: 600; color: #17181b; }
  .fbd-add { display: flex; gap: 8px; }
  .fbd-card-hint { margin: 0; font-size: 12.5px; line-height: 18px; color: #6b6f76; }
  .fbd-input { height: 40px; width: 100%; min-width: 0; padding: 0 12px; border: 1px solid #e2e0db; border-radius: 8px; background: #fff; font: inherit; font-size: 14px; color: #17181b; outline: none; transition: border-color .1s, box-shadow .1s; }
  .fbd-input::placeholder { color: #8a8e95; }
  .fbd-input:focus { border-color: #e8640c; box-shadow: 0 0 0 3px rgba(232,100,12,.15); }
  .fbd-input:disabled { background: #fafaf8; color: #6b6f76; }

  .fbd-drop { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 80px; padding: 12px; border: 2px dashed #e2e0db; border-radius: 10px; text-align: center; cursor: pointer; transition: border-color .1s, background .1s; }
  .fbd-drop:hover { border-color: #d3d1cb; background: #fafaf8; }
  .fbd-drop.fbd-on { border-color: #e8640c; background: #fff7f0; }
  .fbd-drop.fbd-off { cursor: default; background: #fafaf8; }
  .fbd-drop-line { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px; font-size: 14px; color: #45484f; }
  .fbd-drop-line > svg { color: #6b6f76; }
  .fbd-drop.fbd-on .fbd-drop-line { color: #b84d08; font-weight: 500; }
  .fbd-drop.fbd-on .fbd-drop-line > svg { color: #e8640c; }
  .fbd-drop-hint { font-size: 12.5px; line-height: 18px; color: #6b6f76; }

  .fbd-list-head { display: flex; align-items: baseline; gap: 8px; min-width: 0; margin: 0 0 8px; }
  .fbd-list-head h4 { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 600; color: #17181b; }
  .fbd-list-head span { flex-shrink: 0; font-size: 13px; color: #8a8e95; }
  .fbd-list { margin: 0; padding: 0; list-style: none; border: 1px solid #e4e2dd; border-radius: 12px; overflow: hidden; }
  .fbd-row { display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 8px 10px 8px 14px; background: #fff; }
  .fbd-row + .fbd-row { border-top: 1px solid #efeeea; }
  .fbd-row.fbd-open { cursor: pointer; transition: background .1s; }
  .fbd-row.fbd-open:hover { background: #f7f6f4; }
  .fbd-tile { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; flex-shrink: 0; border-radius: 9px; background: #f2f1ee; color: #45484f; font-size: 10.5px; font-weight: 700; letter-spacing: .03em; }
  .fbd-info { display: flex; flex-direction: column; flex: 1; min-width: 0; }
  .fbd-name-line { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .fbd-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 21px; font-weight: 500; color: #17181b; }
  .fbd-name i { font-style: normal; font-weight: 400; color: #8a8e95; }
  .fbd-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; line-height: 18px; color: #6b6f76; }
  .fbd-acts { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
  .fbd-rename { display: flex; align-items: center; gap: 6px; }
  .fbd-rename .fbd-input { height: 34px; }
  .fbd-rename span { flex-shrink: 0; font-size: 14px; color: #8a8e95; }

  .fbd-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 30px 18px; border: 1px dashed #e4e2dd; border-radius: 12px; text-align: center; color: #8a8e95; }
  .fbd-empty h4 { margin: 0; font-size: 14.5px; font-weight: 600; color: #17181b; }
  .fbd-empty p { margin: 0; max-width: 440px; font-size: 13.5px; line-height: 20px; color: #6b6f76; }

  .fbd-foot { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 10px; padding: 14px 24px; flex-shrink: 0; border-top: 1px solid #efeeea; background: #fafaf8; }
  .fbd-note { margin-right: auto; font-size: 14px; color: #6b6f76; }
  .fbd-note b { font-weight: 600; color: #17181b; }
  .fbd-foot .fbd-left { margin-right: auto; }

  .fbd-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 14px; flex-shrink: 0; border: 1px solid #e2e0db; border-radius: 8px; background: #fff; font: inherit; font-size: 14px; font-weight: 500; color: #17181b; white-space: nowrap; cursor: pointer; user-select: none; transition: background .1s, border-color .1s, color .1s; }
  .fbd-btn:hover:not(:disabled) { background: #f7f6f4; border-color: #d3d1cb; }
  .fbd-btn:disabled { opacity: .45; cursor: not-allowed; }
  .fbd-btn:focus-visible, .fbd-x:focus-visible, .fbd-crumbs > button:focus-visible, .fbd-node-btn:focus-visible, .fbd-caret:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(232,100,12,.28); }
  .fbd-btn.fbd-tall { height: 40px; }
  .fbd-btn.fbd-lg { height: 40px; padding: 0 18px; }
  .fbd-btn.fbd-sm { height: 32px; padding: 0 10px; font-size: 13px; }
  .fbd-btn.fbd-primary { border-color: #e8640c; background: #e8640c; font-weight: 600; color: #fff; }
  .fbd-btn.fbd-primary:hover:not(:disabled) { border-color: #cf570a; background: #cf570a; }
  .fbd-btn.fbd-danger { color: #b42318; }
  .fbd-btn.fbd-danger:hover:not(:disabled) { background: #fdf0ee; border-color: rgba(180,35,24,.35); }
  .fbd-btn.fbd-icon { width: 32px; height: 32px; padding: 0; border-color: transparent; background: transparent; color: #6b6f76; }
  .fbd-btn.fbd-icon:hover:not(:disabled) { background: #f2f1ee; border-color: transparent; color: #17181b; }
  .fbd-btn.fbd-icon.fbd-bin:hover:not(:disabled) { background: #fdf0ee; color: #b42318; }

  .fbd-busy { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 24px; background: rgba(255,255,255,.96); text-align: center; }
  .fbd-busy > svg { color: #e8640c; }
  .fbd-busy h3 { margin: 8px 0 0; font-size: 15px; font-weight: 600; color: #17181b; }
  .fbd-busy p { margin: 0; font-size: 13.5px; color: #6b6f76; }
  .fbd-prog { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 480px; max-height: 280px; margin: 14px 0 0; padding: 0; overflow-y: auto; list-style: none; text-align: left; }
  .fbd-prog-top { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; color: #45484f; }
  .fbd-prog-top span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fbd-prog-top span:last-child { flex-shrink: 0; color: #6b6f76; font-variant-numeric: tabular-nums; }
  .fbd-bar { height: 5px; margin-top: 5px; border-radius: 99px; background: #f2f1ee; overflow: hidden; }
  .fbd-bar i { display: block; height: 100%; border-radius: 99px; background: #e8640c; transition: width .3s; }
  .fbd-spin { animation: fbd-spin .8s linear infinite; }
  @keyframes fbd-spin { to { transform: rotate(360deg); } }

  /* No room for the tree: the path above, Back and the list do the moving around. */
  @media (max-width: 860px) {
    .fbd-side { display: none; }
  }
  @media (max-width: 600px) {
    .fbd-root { padding: 0; }
    .fbd-panel:not(.fbd-small) { height: 100dvh; max-width: none; border-radius: 0; }
    .fbd-root.fbd-top { padding: 12px; }
    .fbd-head, .fbd-where, .fbd-pane, .fbd-foot { padding-left: 14px; padding-right: 14px; }
    .fbd-steps { gap: 4px 14px; font-size: 13px; }
    .fbd-crumbs > .fbd-far { display: none; }
    .fbd-add { flex-direction: column; }
    .fbd-note { flex-basis: 100%; }
  }
`

// A file's tile: its kind in plain letters (one quiet colour — orange is kept for
// where you are, what is new, and saving).
const KINDS: { exts: string[]; text: string }[] = [
  { exts: ["mp4", "mov", "avi", "mkv", "webm"], text: "MP4" },
  { exts: ["ppt", "pptx"], text: "PPT" },
  { exts: ["pdf"], text: "PDF" },
  { exts: ["png", "jpg", "jpeg", "gif", "webp", "svg"], text: "IMG" },
  { exts: ["zip", "rar", "7z", "tar", "gz"], text: "ZIP" },
  { exts: ["doc", "docx", "odt", "rtf", "txt"], text: "DOC" },
  { exts: ["xls", "xlsx", "csv"], text: "XLS" },
  { exts: ["mp3", "wav", "aac", "m4a", "ogg"], text: "MP3" },
]

function FileBadge({ ext }: { ext: string }) {
  const k = KINDS.find(x => x.exts.includes(ext))
  return <span className="fbd-tile">{k?.text ?? (ext ? ext.slice(0, 4).toUpperCase() : <FileText size={16} />)}</span>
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
    place, path, onGoTo, tree, currentId, newName, onNewNameChange, onAddFolder, accept, types, onAddFiles,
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
  const root = tree.name || place[place.length - 1] || "Top level"
  const here = path.length ? path[path.length - 1] : root
  const parent = path.length > 1 ? path[path.length - 2] : root
  const added = totals.folders + totals.files
  const busy = saving || confirm
  const count = folders.length + files.length + existing.length

  // The tree's folders from the top down to the open one.
  const chain = useMemo(() => {
    const walk = (n: FbTreeNode, acc: FbTreeNode[]): FbTreeNode[] | null => {
      const a = [...acc, n]
      if (n.id === currentId) return a
      for (const c of n.children) {
        const r = walk(c, a)
        if (r) return r
      }
      return null
    }
    return walk(tree, []) ?? [tree]
  }, [tree, currentId])
  const hereIsNew = chain[chain.length - 1]?.kind === "new"
  const chainKey = chain.map(n => n.id).join("\n")

  // Tree folders shown open. The way to the open folder (and the folder itself,
  // so what is added there shows at once) always is.
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(chain.map(n => n.id)))
  useEffect(() => {
    setOpenIds(prev => {
      const ids = chainKey.split("\n")
      if (ids.every(id => prev.has(id))) return prev
      const next = new Set(prev)
      ids.forEach(id => next.add(id))
      return next
    })
  }, [chainKey])
  const toggle = (id: string) =>
    setOpenIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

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
  }, [currentId])

  // Files dropped anywhere on the window go to the open folder. A drop outside
  // the drop zone used to make the browser open the file — and the work was gone.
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
  const saveWord = totals.files && !totals.folders ? "Upload" : "Create"

  const exFolders = existing.filter(x => x.kind === "group" || x.kind === "folder")
  const exFiles = existing.filter(x => x.kind === "file" || x.kind === "page")

  const renderNode = (n: FbTreeNode, level: number): React.ReactNode => {
    const isHere = n.id === currentId
    const hasKids = n.children.length > 0
    const expanded = hasKids && openIds.has(n.id)
    return (
      <li key={n.id} role="treeitem" aria-selected={isHere} aria-expanded={hasKids ? expanded : undefined}>
        <div className={`fbd-node${isHere ? " fbd-here" : ""}`} style={{ paddingLeft: 4 + level * 16 }}>
          <button
            type="button"
            tabIndex={-1}
            className={`fbd-caret${hasKids ? "" : " fbd-none"}`}
            aria-label={expanded ? `Fold ${n.name}` : `Unfold ${n.name}`}
            onClick={() => toggle(n.id)}
          >
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          <button type="button" className="fbd-node-btn" title={n.name} disabled={busy} onClick={n.open} aria-current={isHere ? "true" : undefined}>
            {n.kind === "group" ? <Layers size={15} /> : isHere ? <FolderOpen size={15} /> : <Folder size={15} />}
            <span className="fbd-node-name">{n.name}</span>
            {n.kind === "new" && <span className="fbd-new">New</span>}
          </button>
        </div>
        {expanded && <ul role="group">{n.children.map(c => renderNode(c, level + 1))}</ul>}
      </li>
    )
  }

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
              <ol className="fbd-steps" aria-label="How it works">
                <li><i>1</i>Add folders{takesFiles ? " or files" : ""}</li>
                {takesFiles && <li><i>2</i>Open a folder to add files inside it</li>}
                <li><i>{takesFiles ? 3 : 2}</i><span>Press <b>{saveWord}</b> at the bottom — nothing is saved before that</span></li>
              </ol>
            </div>
            <button type="button" className="fbd-x" aria-label="Close" title="Close" onClick={onClose} disabled={saving}>
              <X size={18} />
            </button>
          </div>

          {/* Where it all goes — the folders opened in here continue the page's place. */}
          <div className="fbd-where">
            <span className="fbd-where-label">Saving in</span>
            <nav className="fbd-crumbs" aria-label="Where it is saved">
              {place.slice(0, -1).map((p, i, all) => (
                <Fragment key={`p${i}`}>
                  {/* On a phone only the last step before the window's own folders shows. */}
                  <span title={p} className={i < all.length - 1 ? "fbd-far" : undefined}>{p}</span>
                  <ChevronRight size={14} aria-hidden="true" className={i < all.length - 1 ? "fbd-far" : undefined} />
                </Fragment>
              ))}
              {path.length ? (
                <button type="button" title={`Open ${root}`} disabled={busy} onClick={() => onGoTo(0)}>{root}</button>
              ) : (
                <b title={root} aria-current="location"><FolderOpen size={15} /><span>{root}</span></b>
              )}
              {path.map((p, i) => (
                <Fragment key={`f${i}`}>
                  <ChevronRight size={14} aria-hidden="true" />
                  {i < path.length - 1 ? (
                    <button type="button" title={`Open ${p}`} disabled={busy} onClick={() => onGoTo(i + 1)}>{p}</button>
                  ) : (
                    <b title={p} aria-current="location"><FolderOpen size={15} /><span>{p}</span></b>
                  )}
                </Fragment>
              ))}
            </nav>
          </div>

          <div className="fbd-main">
            {/* ── Every folder — click one to open it ─────────────────────── */}
            <aside className="fbd-side" aria-label="Folders">
              <div className="fbd-side-head">Folders</div>
              <ul className="fbd-tree" role="tree" aria-label="Folders">{renderNode(tree, 0)}</ul>
            </aside>

            {/* ── The open folder ─────────────────────────────────────────── */}
            <div className="fbd-pane">
              <div className="fbd-title">
                {path.length > 0 && (
                  <button type="button" className="fbd-btn" title={`Back to ${parent}`} disabled={busy} onClick={() => onGoTo(path.length - 1)}>
                    <ArrowLeft size={15} /> Back
                  </button>
                )}
                <span className="fbd-title-icon"><FolderOpen size={20} /></span>
                <div className="fbd-title-text">
                  <h3><span title={here}>{here}</span>{hereIsNew && <span className="fbd-new">New</span>}</h3>
                  <p>{count ? plural(count, "item") : "Empty"}{path.length ? ` · inside ${parent}` : ""}</p>
                </div>
              </div>

              <div className="fbd-cards">
                <div className="fbd-card">
                  <label className="fbd-card-title" htmlFor="fbd-new-folder">
                    <FolderPlus size={17} /><span>Add a folder in <b>{here}</b></span>
                  </label>
                  <div className="fbd-add">
                    <input
                      id="fbd-new-folder"
                      ref={nameRef}
                      className="fbd-input"
                      value={newName}
                      maxLength={120}
                      disabled={saving}
                      placeholder="Folder name, e.g. Week 1"
                      onChange={e => onNewNameChange(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter" && newName.trim()) { e.preventDefault(); onAddFolder() } }}
                    />
                    <button type="button" className="fbd-btn fbd-tall" disabled={!newName.trim() || saving} onClick={onAddFolder}>
                      <FolderPlus size={15} /> Add folder
                    </button>
                  </div>
                  <p className="fbd-card-hint">Press Enter to add it. Then open it{takesFiles ? " to put files inside" : ""}.</p>
                </div>

                <div className="fbd-card">
                  <span className="fbd-card-title">
                    <Upload size={17} /><span>Add files to <b>{here}</b></span>
                  </span>
                  <div
                    className={`fbd-drop${over ? " fbd-on" : ""}${takesFiles ? "" : " fbd-off"}`}
                    onClick={() => { if (takesFiles && !busy) pickRef.current?.click() }}
                  >
                    {takesFiles ? (
                      <>
                        <div className="fbd-drop-line">
                          <Upload size={18} aria-hidden="true" />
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
              </div>

              {count > 0 ? (
                <section>
                  <div className="fbd-list-head">
                    <h4>In {here}</h4>
                    <span>{plural(count, "item")}</span>
                  </div>
                  <ul className="fbd-list">
                    {/* Folders first — the new ones, then the ones already there. */}
                    {folders.map(f => (
                      <li
                        key={f.id}
                        className={`fbd-row${f.editing ? "" : " fbd-open"}`}
                        title={f.editing ? undefined : `Open ${f.name}`}
                        onClick={() => { if (!f.editing && !busy) folderActions.open(f.id) }}
                      >
                        <span className="fbd-tile"><Folder size={18} /></span>
                        <div className="fbd-info">
                          {f.editing ? (
                            <RenameBox
                              value={f.editValue}
                              onChange={v => folderActions.changeName(f.id, v)}
                              onCommit={() => folderActions.commitName(f.id)}
                              onCancel={() => folderActions.cancelName(f.id)}
                            />
                          ) : (
                            <>
                              <div className="fbd-name-line">
                                <span className="fbd-name">{f.name}</span>
                                <span className="fbd-new">New</span>
                              </div>
                              <span className="fbd-meta">
                                {f.files || f.subFolders
                                  ? [f.subFolders ? plural(f.subFolders, "folder") : "", f.files ? plural(f.files, "file") : ""].filter(Boolean).join(" · ")
                                  : "Empty"}
                              </span>
                            </>
                          )}
                        </div>
                        {!f.editing && (
                          <div className="fbd-acts" onClick={e => e.stopPropagation()}>
                            <button type="button" className="fbd-btn fbd-icon" aria-label={`Rename ${f.name}`} title="Rename" disabled={busy} onClick={() => folderActions.startRename(f.id)}>
                              <Pencil size={15} />
                            </button>
                            <button type="button" className="fbd-btn fbd-icon fbd-bin" aria-label={`Remove ${f.name}`} title="Remove" disabled={busy} onClick={() => folderActions.remove(f.id)}>
                              <Trash2 size={15} />
                            </button>
                            <button type="button" className="fbd-btn fbd-sm" disabled={busy} onClick={() => folderActions.open(f.id)}>
                              Open <ChevronRight size={14} />
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                    {exFolders.map(x => (
                      <li
                        key={x.key}
                        className={`fbd-row${x.onOpen ? " fbd-open" : ""}`}
                        title={x.onOpen ? `Open ${x.name}` : x.name}
                        onClick={() => { if (!busy) x.onOpen?.() }}
                      >
                        <span className="fbd-tile">{x.kind === "group" ? <Layers size={18} /> : <Folder size={18} />}</span>
                        <div className="fbd-info">
                          <span className="fbd-name">{x.name}</span>
                          <span className="fbd-meta">{x.kind === "group" ? "Folder group" : ["Folder", x.date].filter(Boolean).join(" · ")}</span>
                        </div>
                        {x.onOpen && (
                          <div className="fbd-acts" onClick={e => e.stopPropagation()}>
                            <button type="button" className="fbd-btn fbd-sm" disabled={busy} onClick={x.onOpen}>
                              Open <ChevronRight size={14} />
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                    {/* Then files — the new ones, then the ones already there. */}
                    {files.map(f => (
                      <li key={f.id} className="fbd-row">
                        <FileBadge ext={f.ext} />
                        <div className="fbd-info">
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
                              <div className="fbd-name-line">
                                <span className="fbd-name" title={`${f.name}${f.ext ? `.${f.ext}` : ""}`} onDoubleClick={() => fileActions.startRename(f.id)}>
                                  {f.name}{f.ext ? <i>.{f.ext}</i> : null}
                                </span>
                                <span className="fbd-new">New</span>
                              </div>
                              <span className="fbd-meta">{[f.ext.toUpperCase(), fmtSize(f.size)].filter(Boolean).join(" · ")}</span>
                            </>
                          )}
                        </div>
                        {!f.editing && (
                          <div className="fbd-acts">
                            <button type="button" className="fbd-btn fbd-icon" aria-label={`Rename ${f.name}`} title="Rename" disabled={busy} onClick={() => fileActions.startRename(f.id)}>
                              <Pencil size={15} />
                            </button>
                            <button type="button" className="fbd-btn fbd-icon fbd-bin" aria-label={`Remove ${f.name}`} title="Remove" disabled={busy} onClick={() => fileActions.remove(f.id)}>
                              <Trash2 size={15} />
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                    {exFiles.map(x => (
                      <li key={x.key} className="fbd-row" title={x.name}>
                        {x.kind === "page" ? <span className="fbd-tile"><FileText size={17} /></span> : <FileBadge ext={x.ext ?? ""} />}
                        <div className="fbd-info">
                          <span className="fbd-name">{x.name}</span>
                          <span className="fbd-meta">
                            {x.kind === "page"
                              ? ["Page", x.date].filter(Boolean).join(" · ")
                              : [x.ext ? x.ext.toUpperCase() : "File", x.size ? fmtSize(x.size) : "", x.date].filter(Boolean).join(" · ")}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : (
                <div className="fbd-empty">
                  <FolderOpen size={28} aria-hidden="true" />
                  <h4>{here} is empty</h4>
                  <p>
                    {takesFiles ? "Use the boxes above to add a folder or files." : "Use the box above to add a folder."} What you add
                    shows here, marked <span className="fbd-new">New</span>.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* ── Foot ─────────────────────────────────────────────────────── */}
          <div className="fbd-foot">
            <span className="fbd-note">{added ? <><b>{workText(totals)}</b> added · not saved yet</> : "Nothing added yet"}</span>
            <button type="button" className="fbd-btn fbd-lg" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="button" className="fbd-btn fbd-lg fbd-primary" onClick={onCreate} disabled={!added || saving}>
              {saving ? <Spinner size={15} /> : <Upload size={15} />} {createLabel}
            </button>
          </div>

          {/* ── Saving ───────────────────────────────────────────────────── */}
          {saving && (
            <div className="fbd-busy" role="status">
              <Spinner size={26} />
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
                <X size={18} />
              </button>
            </div>
            <div className="fbd-foot">
              <button type="button" className="fbd-btn fbd-danger fbd-left" onClick={onDiscard}>
                <Trash2 size={15} /> Discard
              </button>
              <button type="button" className="fbd-btn" autoFocus onClick={onKeepEditing}>Keep editing</button>
              <button type="button" className="fbd-btn fbd-primary" onClick={onCreateFromConfirm}>
                <Upload size={15} /> {totals.folders && totals.files ? "Create & upload" : totals.files ? "Upload now" : "Create now"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
