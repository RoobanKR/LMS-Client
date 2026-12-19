"use client"

// The "Create folders" window of the resource page (uploadcourseresources/page.tsx):
// a small file manager, laid out like Moodle's.
//
//   Create folders                                                           ✕
//   ┌─────────────────────────────────────────────────────────────────────┐
//   │ [New folder] [Add files]  | [Remove 2]               [grid|list|tree]│
//   │ ← Learning Resources › Week 1                                       │
//   ├─────────────────────────────────────────────────────────────────────┤
//   │ ☐ Name                   Last modified          Size      Type      │
//   │ ☐ [folder] Day 1 › New   20 Dec 2026, 12:06 am  2 items   Folder   ⋮│
//   │   [PDF] notes.pdf        8 Dec 2026, 4:12 pm    2.3 MB    PDF       │
//   └─────────────────────────────────────────────────────────────────────┘
//   2 folders and 1 file not saved yet                       [Cancel] [Save]
//
// An empty folder is one big drop zone. A folder's name is asked in a small box
// of its own (new and rename). Only what was added in here can be picked, renamed
// or removed; what the server already has only opens. ✕, Cancel and Esc ask
// "Discard what you added?" first when something was added; files dropped
// anywhere on the window go to the open folder. The page keeps the folders and
// files and does the saving; this only draws.
import React, { Fragment, useEffect, useMemo, useRef, useState } from "react"
import { ArrowDownToLine, ArrowLeft, ChevronDown, ChevronRight, FilePlus2, FolderPlus, LayoutGrid, List, ListTree, MoreVertical, Pencil, Trash2, X } from "lucide-react"
import { pageZoom } from "@/lib/pageZoom"
import { fmtLimit } from "./resourceFileFormats"

// ─── Types ─────────────────────────────────────────────────────────────────────
/** A folder added in this window, not saved yet. */
export type FbNewFolder = {
  id: string
  name: string
  /** When it was added, already formatted. */
  date?: string
  /** Files and folders directly in it. */
  items: number
}
/** A file added in this window, not uploaded yet. */
export type FbNewFile = {
  id: string
  /** The name it gets, without its extension (the extension is kept). */
  name: string
  ext: string
  size: number
  date?: string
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
  /** What is directly in it (folders, groups). */
  items?: number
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
  /** The file input's `accept`. */
  accept: string
  /** The file types this course takes, each with its size limit (MB). Empty: none. */
  types: { label: string; limit?: number }[]
  onAddFolder: (name: string) => void
  onAddFiles: (files: File[]) => void
  /** Added in the open folder. */
  folders: FbNewFolder[]
  files: FbNewFile[]
  onOpenFolder: (id: string) => void
  onRenameFolder: (id: string, name: string) => void
  /** `name` without the extension. */
  onRenameFile: (id: string, name: string) => void
  onRemove: (folderIds: string[], fileIds: string[]) => void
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
// Quiet neutrals; colour is kept for the folders and file types, for what is new,
// and for the one button that saves (the LMS orange, page.tsx T.orange).
const CSS = `
  .fbd-root { position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center; padding: 24px; color: #1b1c1f; font-family: inherit; }
  .fbd-root.fbd-top { z-index: 120; }
  .fbd-back { position: fixed; inset: 0; background: rgba(20,21,24,.42); }
  .fbd-top > .fbd-back { background: rgba(20,21,24,.3); }
  .fbd-panel { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 920px; height: min(620px, calc(100dvh * var(--ui-scale-inv, 1) - 48px)); background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 24px 64px rgba(20,21,24,.28), 0 0 0 1px rgba(20,21,24,.05); animation: fbd-pop .18s cubic-bezier(.2,.8,.2,1); }
  @keyframes fbd-pop { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; } }

  .fbd-head { display: flex; align-items: center; gap: 12px; padding: 14px 14px 12px 20px; flex-shrink: 0; }
  .fbd-head h2 { flex: 1; min-width: 0; margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: #1b1c1f; }
  .fbd-x { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex-shrink: 0; padding: 0; border: none; border-radius: 8px; background: transparent; color: #6b6f76; cursor: pointer; transition: background .12s, color .12s; }
  .fbd-x:hover:not(:disabled) { background: #f2f1ee; color: #1b1c1f; }
  .fbd-x:disabled { opacity: .45; cursor: not-allowed; }

  /* The file manager: tools, where you are, and what is in the open folder. */
  .fbd-box { position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; margin: 0 20px; border: 1px solid #e4e2dd; border-radius: 12px; overflow: hidden; }
  .fbd-bar { display: flex; align-items: center; gap: 8px; padding: 10px 10px 8px; flex-shrink: 0; background: #faf9f7; }
  .fbd-tool { display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 12px 0 10px; flex-shrink: 0; border: 1px solid #e0ded8; border-radius: 8px; background: #fff; font: inherit; font-size: 13px; font-weight: 500; color: #2b2d31; white-space: nowrap; cursor: pointer; user-select: none; transition: background .12s, border-color .12s, color .12s; }
  .fbd-tool svg { color: #5b5f66; transition: color .12s; }
  .fbd-tool:hover:not(:disabled) { border-color: #cfccc4; background: #f5f4f1; }
  .fbd-tool:disabled { opacity: .5; cursor: not-allowed; }
  .fbd-tool.fbd-bin { border-color: transparent; background: transparent; color: #b42318; animation: fbd-fade .14s ease-out; }
  .fbd-tool.fbd-bin svg { color: inherit; }
  .fbd-tool.fbd-bin:hover:not(:disabled) { border-color: transparent; background: #fdeeec; }
  .fbd-split { width: 1px; height: 20px; flex-shrink: 0; background: #e0ded8; }
  .fbd-views { display: flex; gap: 2px; margin-left: auto; padding: 2px; border-radius: 9px; background: #eeece7; }
  .fbd-views button { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 28px; padding: 0; border: none; border-radius: 7px; background: transparent; color: #6b6f76; cursor: pointer; transition: background .12s, color .12s; }
  .fbd-views button:hover { color: #1b1c1f; }
  .fbd-views button[aria-pressed="true"] { background: #fff; color: #1b1c1f; box-shadow: 0 1px 2px rgba(20,21,24,.14); }

  .fbd-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 0 2px; padding: 0 10px 8px; flex-shrink: 0; border-bottom: 1px solid #e9e7e2; background: #faf9f7; font-size: 13.5px; line-height: 28px; }
  .fbd-crumbs > svg:not(.fbd-glyph) { flex-shrink: 0; color: #a3a6ac; }
  .fbd-crumbs > .fbd-glyph { margin: 0 4px 0 6px; }
  .fbd-crumbs > button, .fbd-crumbs > b { max-width: 260px; height: 28px; padding: 0 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fbd-crumbs > button { border: none; border-radius: 6px; background: none; font: inherit; font-weight: 500; color: #5b5f66; cursor: pointer; transition: background .12s, color .12s; }
  .fbd-crumbs > button:hover:not(:disabled) { background: #eeece7; color: #1b1c1f; }
  .fbd-crumbs > b { font-weight: 600; color: #1b1c1f; }
  .fbd-crumbs > .fbd-up { display: inline-flex; align-items: center; justify-content: center; width: 28px; padding: 0; color: #2b2d31; }

  .fbd-main { display: flex; flex: 1; min-height: 0; }
  .fbd-pane { position: relative; flex: 1; min-width: 0; container-type: inline-size; overflow: hidden auto; scrollbar-width: thin; scrollbar-color: #d6d3cc transparent; }
  .fbd-in { min-height: 100%; animation: fbd-in .18s ease-out; }
  .fbd-in.fbd-out { animation-name: fbd-out; }
  @keyframes fbd-in { from { opacity: 0; transform: translateX(14px); } to { opacity: 1; transform: none; } }
  @keyframes fbd-out { from { opacity: 0; transform: translateX(-14px); } to { opacity: 1; transform: none; } }
  @keyframes fbd-fade { from { opacity: 0; } to { opacity: 1; } }

  /* List. */
  .fbd-table { width: 100%; border-collapse: separate; border-spacing: 0; table-layout: fixed; font-size: 13px; color: #6b6f76; }
  .fbd-table th { position: sticky; top: 0; z-index: 1; height: 36px; padding: 0 10px; border-bottom: 1px solid #efeeea; background: #fff; font-size: 12px; font-weight: 500; text-align: left; color: #6b6f76; }
  .fbd-table td { height: 48px; padding: 0 10px; border-bottom: 1px solid #f4f3f0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: background .12s; }
  .fbd-table .fbd-c-pick { width: 40px; padding: 0 0 0 14px; }
  .fbd-table .fbd-c-date { width: 182px; }
  .fbd-table .fbd-c-size { width: 92px; }
  .fbd-table .fbd-c-type { width: 108px; }
  .fbd-table .fbd-c-menu { width: 46px; padding: 0 8px 0 0; text-align: right; }
  .fbd-table th.fbd-c-name:first-child, .fbd-table td.fbd-c-name:first-child { padding-left: 16px; }
  .fbd-row:hover td { background: #faf9f7; }
  .fbd-row.fbd-picked td { background: #fff6ef; }
  .fbd-row.fbd-fresh td { animation: fbd-fresh 1.6s ease-out; }
  @keyframes fbd-fresh { 0%, 35% { background: #ffe9d6; } }
  .fbd-acts-on { cursor: pointer; }
  .fbd-cell { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .fbd-pic { display: flex; align-items: center; justify-content: center; width: 28px; flex-shrink: 0; }
  .fbd-name { min-width: 0; padding: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: none; background: none; font: inherit; font-size: 13.5px; font-weight: 500; text-align: left; color: #1b1c1f; }
  .fbd-name i { font-style: normal; font-weight: 400; color: #8a8e95; }
  button.fbd-name { cursor: pointer; }
  .fbd-go { flex-shrink: 0; margin-left: -6px; color: #b4b6bb; transition: transform .16s, color .16s; }
  .fbd-acts-on:hover button.fbd-name { color: #b84d08; }
  .fbd-acts-on:hover .fbd-go { color: #e8640c; transform: translateX(3px); }
  .fbd-new { display: inline-flex; align-items: center; flex-shrink: 0; height: 18px; padding: 0 7px; border-radius: 999px; background: #fff0e4; font-size: 11px; font-weight: 600; color: #b84d08; }

  /* A folder opens a little under the pointer, and the sheet in it comes up. */
  .fbd-glyph { display: block; flex-shrink: 0; overflow: visible; }
  .fbd-flap { transform-box: fill-box; transform-origin: 50% 100%; transition: transform .18s ease-out; }
  .fbd-sheet { transition: transform .18s ease-out; }
  .fbd-acts-on:hover .fbd-flap { transform: skewX(-13deg) scaleY(.82); }
  .fbd-acts-on:hover .fbd-sheet { transform: translateY(-2.5px); }

  .fbd-check { width: 16px; height: 16px; margin: 0; vertical-align: middle; accent-color: #e8640c; cursor: pointer; }
  .fbd-dots { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0; border: none; border-radius: 8px; background: transparent; color: #6b6f76; cursor: pointer; vertical-align: middle; transition: background .12s, color .12s; }
  .fbd-dots:hover, .fbd-dots[aria-expanded="true"] { background: #eeece7; color: #1b1c1f; }

  /* Grid. */
  .fbd-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(124px, 1fr)); gap: 6px; margin: 0; padding: 12px; list-style: none; }
  .fbd-tile { position: relative; display: flex; flex-direction: column; align-items: center; min-width: 0; padding: 20px 8px 12px; border: 1px solid transparent; border-radius: 10px; text-align: center; transition: background .12s, border-color .12s; }
  .fbd-tile:hover { background: #faf9f7; }
  .fbd-tile.fbd-picked { border-color: #f6cfae; background: #fff6ef; }
  .fbd-tile.fbd-fresh { animation: fbd-fresh 1.6s ease-out; }
  .fbd-tile .fbd-pic { width: auto; height: 54px; margin-bottom: 10px; }
  .fbd-tile .fbd-name { display: -webkit-box; max-width: 100%; white-space: normal; overflow-wrap: anywhere; -webkit-line-clamp: 2; -webkit-box-orient: vertical; font-size: 13px; line-height: 18px; text-align: center; }
  .fbd-meta { margin-top: 2px; font-size: 12px; line-height: 17px; color: #6b6f76; }
  .fbd-meta b { font-weight: 600; color: #b84d08; }
  .fbd-tile > .fbd-check { position: absolute; top: 9px; left: 9px; opacity: 0; transition: opacity .12s; }
  .fbd-tile > .fbd-dots { position: absolute; top: 3px; right: 3px; opacity: 0; transition: opacity .12s; }
  .fbd-tile:hover > .fbd-check, .fbd-tile:hover > .fbd-dots, .fbd-tile > .fbd-check:checked, .fbd-tile > .fbd-check:focus-visible, .fbd-tile > .fbd-dots:focus-visible, .fbd-tile > .fbd-dots[aria-expanded="true"] { opacity: 1; }
  @media (hover: none) { .fbd-tile > .fbd-check, .fbd-tile > .fbd-dots { opacity: 1; } }

  /* Tree: every folder on the left of the list. */
  .fbd-side { width: 226px; flex-shrink: 0; padding: 8px; overflow: auto; border-right: 1px solid #efeeea; background: #fdfdfc; scrollbar-width: thin; scrollbar-color: #d6d3cc transparent; }
  .fbd-side ul { margin: 0; padding: 0; list-style: none; }
  .fbd-node { display: flex; align-items: center; height: 32px; padding-right: 8px; border-radius: 7px; color: #2b2d31; transition: background .12s; }
  .fbd-node:hover { background: #f4f3f0; }
  .fbd-node.fbd-here { background: #fff0e4; color: #b84d08; }
  .fbd-caret { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; flex-shrink: 0; padding: 0; border: none; border-radius: 5px; background: none; color: #8a8e95; cursor: pointer; }
  .fbd-caret:hover { background: #e6e4de; color: #1b1c1f; }
  .fbd-caret.fbd-none { visibility: hidden; }
  .fbd-node-btn { display: flex; align-items: center; gap: 7px; flex: 1; min-width: 0; height: 100%; padding: 0 2px; border: none; border-radius: 6px; background: none; font: inherit; font-size: 13px; color: inherit; text-align: left; cursor: pointer; }
  .fbd-node-btn span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fbd-node.fbd-here .fbd-node-btn { font-weight: 600; }
  .fbd-dot { width: 6px; height: 6px; flex-shrink: 0; border-radius: 50%; background: #e8640c; }

  /* Nothing in it yet: the whole folder is the drop zone. */
  .fbd-drop { display: flex; flex-direction: column; align-items: center; justify-content: center; box-sizing: border-box; width: calc(100% - 24px); min-height: calc(100% - 24px); margin: 12px; padding: 24px; border: 2px dashed #dcd9d2; border-radius: 10px; background: none; font: inherit; text-align: center; color: #1b1c1f; transition: border-color .12s, background .12s; }
  button.fbd-drop { cursor: pointer; }
  button.fbd-drop:hover { border-color: #c9c5bc; background: #fdfcfb; }
  .fbd-fill { display: flex; min-height: 100%; }
  .fbd-arrow { display: flex; align-items: center; justify-content: center; width: 64px; height: 64px; margin-bottom: 14px; border: 2px solid #cfccc4; border-radius: 50%; color: #8a8e95; transition: transform .16s, border-color .16s, color .16s; }
  button.fbd-drop:hover .fbd-arrow { transform: translateY(3px); border-color: #e8640c; color: #e8640c; }
  .fbd-drop strong { font-size: 15px; line-height: 22px; font-weight: 500; }
  .fbd-drop small { margin-top: 4px; max-width: 460px; font-size: 12.5px; line-height: 19px; color: #6b6f76; }
  .fbd-over { position: absolute; inset: 0; z-index: 4; display: flex; align-items: center; justify-content: center; gap: 10px; margin: 8px; border: 2px dashed #e8640c; border-radius: 10px; background: rgba(255,246,239,.94); font-size: 15px; font-weight: 500; color: #b84d08; pointer-events: none; animation: fbd-fade .12s ease-out; }

  .fbd-foot { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; padding: 14px 20px; flex-shrink: 0; }
  .fbd-note { display: flex; align-items: center; gap: 8px; margin-right: auto; font-size: 13px; color: #5b5f66; }

  .fbd-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 16px; flex-shrink: 0; border: 1px solid #e0ded8; border-radius: 8px; background: #fff; font: inherit; font-size: 13.5px; font-weight: 500; color: #1b1c1f; white-space: nowrap; cursor: pointer; user-select: none; transition: background .12s, border-color .12s; }
  .fbd-btn:hover:not(:disabled) { background: #f5f4f1; border-color: #cfccc4; }
  .fbd-btn:disabled { opacity: .45; cursor: not-allowed; }
  .fbd-btn.fbd-primary { min-width: 84px; border-color: #e8640c; background: #e8640c; font-weight: 600; color: #fff; }
  .fbd-btn.fbd-primary:hover:not(:disabled) { border-color: #cf570a; background: #cf570a; }
  .fbd-btn.fbd-danger { margin-right: auto; color: #b42318; }
  .fbd-btn.fbd-danger:hover:not(:disabled) { border-color: rgba(180,35,24,.35); background: #fdeeec; }
  .fbd-btn:focus-visible, .fbd-tool:focus-visible, .fbd-x:focus-visible, .fbd-views button:focus-visible, .fbd-crumbs > button:focus-visible, .fbd-dots:focus-visible, .fbd-node-btn:focus-visible, .fbd-caret:focus-visible, .fbd-menu button:focus-visible, button.fbd-name:focus-visible, button.fbd-drop:focus-visible, .fbd-check:focus-visible { outline: 2px solid #e8640c; outline-offset: 1px; }

  /* The ⋮ menu. */
  .fbd-menu { position: fixed; z-index: 110; width: 148px; padding: 5px; border-radius: 10px; background: #fff; box-shadow: 0 10px 30px rgba(20,21,24,.18), 0 0 0 1px rgba(20,21,24,.07); animation: fbd-fade .1s ease-out; }
  .fbd-menu button { display: flex; align-items: center; gap: 9px; width: 100%; height: 34px; padding: 0 9px; border: none; border-radius: 6px; background: none; font: inherit; font-size: 13px; color: #1b1c1f; text-align: left; cursor: pointer; }
  .fbd-menu button svg { color: #6b6f76; }
  .fbd-menu button:hover { background: #f2f1ee; }
  .fbd-menu button.fbd-bad, .fbd-menu button.fbd-bad svg { color: #b42318; }
  .fbd-menu button.fbd-bad:hover { background: #fdeeec; }

  /* The small boxes on top: a name, "Discard what you added?". */
  .fbd-ask { position: relative; width: 100%; max-width: 400px; padding: 20px; border-radius: 14px; background: #fff; box-shadow: 0 24px 64px rgba(20,21,24,.3), 0 0 0 1px rgba(20,21,24,.05); animation: fbd-pop .16s cubic-bezier(.2,.8,.2,1); }
  .fbd-ask h3, .fbd-ask label { display: block; margin: 0; font-size: 15px; line-height: 22px; font-weight: 600; color: #1b1c1f; }
  .fbd-ask p { margin: 6px 0 0; font-size: 13.5px; line-height: 20px; color: #5b5f66; }
  .fbd-field { display: flex; align-items: center; gap: 10px; height: 42px; margin-top: 12px; padding: 0 12px; border: 1px solid #d9d6cf; border-radius: 9px; transition: border-color .12s, box-shadow .12s; }
  .fbd-field:focus-within { border-color: #e8640c; box-shadow: 0 0 0 3px rgba(232,100,12,.15); }
  .fbd-field.fbd-wrong { border-color: #d0463a; box-shadow: 0 0 0 3px rgba(208,70,58,.13); }
  .fbd-field input { flex: 1; min-width: 0; height: 100%; padding: 0; border: none; outline: none; background: none; font: inherit; font-size: 14px; color: #1b1c1f; }
  .fbd-field span { flex-shrink: 0; font-size: 14px; color: #8a8e95; }
  .fbd-ask .fbd-why { min-height: 20px; margin-top: 5px; font-size: 12.5px; color: #b42318; }
  .fbd-ask-foot { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 10px; }

  .fbd-busy { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 24px; background: rgba(255,255,255,.97); text-align: center; animation: fbd-fade .14s ease-out; }
  .fbd-busy > svg { margin-bottom: 8px; color: #e8640c; }
  .fbd-busy h3 { margin: 0; font-size: 15px; font-weight: 600; color: #1b1c1f; }
  .fbd-busy p { margin: 0; font-size: 13px; color: #5b5f66; }
  .fbd-prog { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 460px; max-height: 280px; margin: 16px 0 0; padding: 0; overflow-y: auto; list-style: none; text-align: left; }
  .fbd-prog-top { display: flex; justify-content: space-between; gap: 12px; font-size: 12.5px; color: #45484f; }
  .fbd-prog-top span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fbd-prog-top span:last-child { flex-shrink: 0; font-variant-numeric: tabular-nums; }
  .fbd-meter { height: 5px; margin-top: 5px; border-radius: 99px; background: #f0eeea; overflow: hidden; }
  .fbd-meter i { display: block; height: 100%; border-radius: 99px; background: #e8640c; transition: width .3s; }
  .fbd-spin { animation: fbd-spin .8s linear infinite; }
  @keyframes fbd-spin { to { transform: rotate(360deg); } }

  /* Less room (a phone, or the tree beside the list): the name matters most. */
  @container (max-width: 700px) { .fbd-table .fbd-c-type { display: none; } }
  @container (max-width: 520px) {
    .fbd-table .fbd-c-date { display: none; }
    .fbd-table .fbd-name { display: -webkit-box; white-space: normal; overflow-wrap: anywhere; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 18px; }
    .fbd-table td { padding-top: 5px; padding-bottom: 5px; }
  }
  @media (max-width: 760px) {
    .fbd-side, .fbd-views .fbd-v-tree { display: none; }
    .fbd-views[data-view="tree"] .fbd-v-list { background: #fff; color: #1b1c1f; box-shadow: 0 1px 2px rgba(20,21,24,.14); }
  }
  @media (max-width: 600px) {
    .fbd-root { padding: 0; }
    .fbd-root.fbd-top { padding: 16px; }
    .fbd-panel { height: 100dvh; max-width: none; border-radius: 0; }
    .fbd-head { padding-left: 14px; }
    .fbd-box { margin: 0 12px; }
    .fbd-foot { padding: 12px; }
    .fbd-note { flex-basis: 100%; }
    .fbd-foot > .fbd-btn { flex: 1; }
  }
  @media (max-width: 430px) { .fbd-bar .fbd-bin span { display: none; } .fbd-table .fbd-c-size { width: 76px; } }
  @media (prefers-reduced-motion: reduce) { .fbd-root *, .fbd-menu { animation-duration: .01ms !important; transition-duration: .01ms !important; } .fbd-spin { animation-duration: 1.6s !important; } }
`

// ─── Pictures ──────────────────────────────────────────────────────────────────
// The file kinds: what the Type column says, the sheet's colour and what is on it.
const KINDS: { exts: string[]; type: string; color: string; text?: string; art?: "play" | "photo" | "note" }[] = [
  { exts: ["pdf"], type: "PDF", color: "#e0312d", text: "PDF" },
  { exts: ["ppt", "pptx"], type: "PowerPoint", color: "#d9572b", text: "PPT" },
  { exts: ["doc", "docx", "odt", "rtf", "txt"], type: "Word", color: "#2a68c8", text: "DOC" },
  { exts: ["xls", "xlsx", "csv"], type: "Excel", color: "#1d8a53", text: "XLS" },
  { exts: ["mp4", "mov", "avi", "mkv", "webm"], type: "Video", color: "#6b54d3", art: "play" },
  { exts: ["png", "jpg", "jpeg", "gif", "webp", "svg"], type: "Image", color: "#0f9090", art: "photo" },
  { exts: ["mp3", "wav", "aac", "m4a", "ogg"], type: "Audio", color: "#c2418b", art: "note" },
  { exts: ["zip", "rar", "7z", "tar", "gz"], type: "ZIP", color: "#8d6b2e", text: "ZIP" },
]
const kindOf = (ext = "") => KINDS.find(k => k.exts.includes(ext))

/** `full`: something is in it, so a sheet looks out of the top. */
function FolderGlyph({ width = 28, group, full }: { width?: number; group?: boolean; full?: boolean }) {
  return (
    <svg className="fbd-glyph" viewBox="0 0 32 26" width={width} height={(width * 26) / 32} aria-hidden="true">
      <path d="M1.5 4.5a3 3 0 0 1 3-3h6.4c.9 0 1.7.4 2.3 1.1l1.6 1.9h12.7a3 3 0 0 1 3 3v12h-29z" fill={group ? "#5f7fb8" : "#eda21b"} />
      {full && <path className="fbd-sheet" d="M5.5 5.4h21a1 1 0 0 1 1 1V20h-23V6.4a1 1 0 0 1 1-1z" fill="#fff" />}
      <path className="fbd-flap" d="M1.5 8h29v13.5a3 3 0 0 1-3 3h-23a3 3 0 0 1-3-3z" fill={group ? "#93b0e0" : "#ffc94d"} />
    </svg>
  )
}

function FileGlyph({ ext, page, width = 23 }: { ext?: string; page?: boolean; width?: number }) {
  const k = kindOf(ext)
  return (
    <svg className="fbd-glyph" viewBox="0 0 28 34" width={width} height={(width * 34) / 28} aria-hidden="true">
      <path d="M4 0h13.5L28 10.5V30a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill={page ? "#56657c" : k?.color ?? "#7d828b"} />
      <path d="M17.5 0 28 10.5h-7.5a3 3 0 0 1-3-3z" fill="#fff" fillOpacity=".42" />
      {k?.art === "play" ? <path d="M10.5 15.6v10.8a.8.8 0 0 0 1.2.7l8.6-5.4a.8.8 0 0 0 0-1.4l-8.6-5.4a.8.8 0 0 0-1.2.7z" fill="#fff" />
        : k?.art === "photo" ? <path d="M5 27.5l5.6-8 4 5.2 2.4-3 6 5.8zM19.4 15.2a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2z" fill="#fff" />
          : k?.art === "note" ? <path d="M11.2 26.2a2.5 2.5 0 1 1-1.6-2.3v-8.6l9.4-1.9v10.7a2.5 2.5 0 1 1-1.6-2.3v-5.4l-6.2 1.3z" fill="#fff" />
            : page ? <path d="M6 15.5h16M6 20.5h16M6 25.5h10" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
              : <text x="14" y="25.5" textAnchor="middle" fontSize="10" fontWeight="700" letterSpacing="-.2" fill="#fff">{k?.text ?? (ext || "FILE").slice(0, 4).toUpperCase()}</text>}
    </svg>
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

// ─── Words ─────────────────────────────────────────────────────────────────────
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`
const fmtSize = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`)
const inside = (n?: number) => (n === undefined ? "" : n ? plural(n, "item") : "Empty")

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

// ─── A name, asked in a small box of its own ───────────────────────────────────
function NameBox({ title, action, start, ext, problem, onDone, onCancel }: {
  title: string
  action: string
  start: string
  /** A file's extension: shown after the name, never changed. */
  ext?: string
  /** Why this name can't be used, or "". */
  problem: (name: string) => string
  onDone: (name: string) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(start)
  const name = value.trim()
  const why = name ? problem(name) : ""
  return (
    <div className="fbd-root fbd-top" onDragOver={e => e.preventDefault()} onDrop={e => e.preventDefault()}>
      <div className="fbd-back" aria-hidden="true" onMouseDown={onCancel} />
      <form
        className="fbd-ask"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fbd-name-label"
        onSubmit={e => { e.preventDefault(); if (name && !why) onDone(name) }}
      >
        <label id="fbd-name-label" htmlFor="fbd-name">{title}</label>
        <div className={`fbd-field${why ? " fbd-wrong" : ""}`}>
          {ext === undefined ? <FolderGlyph width={22} /> : <FileGlyph ext={ext} width={18} />}
          <input
            id="fbd-name"
            autoFocus
            autoComplete="off"
            maxLength={120}
            value={value}
            aria-invalid={!!why}
            aria-describedby="fbd-name-why"
            onFocus={e => e.currentTarget.select()}
            onChange={e => setValue(e.target.value)}
          />
          {ext ? <span>.{ext}</span> : null}
        </div>
        <p id="fbd-name-why" className="fbd-why" role="alert">{why}</p>
        <div className="fbd-ask-foot">
          <button type="button" className="fbd-btn" onClick={onCancel}>Cancel</button>
          <button type="submit" className="fbd-btn fbd-primary" disabled={!name || !!why}>{action}</button>
        </div>
      </form>
    </div>
  )
}

// ─── The window ────────────────────────────────────────────────────────────────
type View = "grid" | "list" | "tree"
const VIEWS: { key: View; label: string; icon: React.ReactNode }[] = [
  { key: "grid", label: "Icons", icon: <LayoutGrid size={16} /> },
  { key: "list", label: "List", icon: <List size={16} /> },
  { key: "tree", label: "Folder tree", icon: <ListTree size={16} /> },
]
const VIEW_KEY = "lms_create_folders_view"

/** One row or tile. `mine`: added in here, so it can be picked, renamed and removed. */
type Item = {
  key: string
  mine?: string
  kind: FbExistingItem["kind"]
  name: string
  ext?: string
  date?: string
  size: string
  /** A folder with something in it. */
  full?: boolean
  open?: () => void
}

export default function FolderBuilderDialog(props: FolderBuilderDialogProps) {
  const {
    place, path, onGoTo, tree, currentId, accept, types, onAddFolder, onAddFiles, folders, files,
    onOpenFolder, onRenameFolder, onRenameFile, onRemove, existing, totals, saving, progress,
    onClose, onCreate, confirm, onKeepEditing, onDiscard, onCreateFromConfirm,
  } = props

  const pickRef = useRef<HTMLInputElement>(null)
  const newRef = useRef<HTMLButtonElement>(null)
  const paneRef = useRef<HTMLDivElement>(null)
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  const [naming, setNaming] = useState<{ what: "new" | "folder" | "file"; id?: string } | null>(null)
  const [menu, setMenu] = useState<{ id: string; left: number; top: number } | null>(null)
  const [picked, setPicked] = useState<Set<string>>(() => new Set())
  const [view, setView] = useState<View>(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY)
      return VIEWS.some(x => x.key === v) ? (v as View) : "list"
    } catch { return "list" }
  })
  const chooseView = (v: View) => {
    setView(v)
    try { localStorage.setItem(VIEW_KEY, v) } catch { /* not remembered, then */ }
  }

  const takesFiles = types.length > 0
  const root = tree.name || place[place.length - 1] || "Top level"
  const here = path.length ? path[path.length - 1] : root
  const added = totals.folders + totals.files
  const busy = saving || confirm

  // Folders first, then files; in both, what was added comes before what is there.
  const items: Item[] = [
    ...folders.map((f): Item => ({ key: f.id, mine: f.id, kind: "folder", name: f.name, date: f.date, size: inside(f.items), full: !!f.items, open: () => onOpenFolder(f.id) })),
    ...existing.filter(x => x.kind === "group" || x.kind === "folder").map((x): Item => ({ key: x.key, kind: x.kind, name: x.name, date: x.date, size: inside(x.items), full: !!x.items, open: x.onOpen })),
    ...files.map((f): Item => ({ key: f.id, mine: f.id, kind: "file", name: f.name, ext: f.ext, date: f.date, size: fmtSize(f.size) })),
    ...existing.filter(x => x.kind === "file" || x.kind === "page").map((x): Item => ({ key: x.key, kind: x.kind, name: x.name, ext: x.ext, date: x.date, size: x.size ? fmtSize(x.size) : "" })),
  ]
  const mine = items.flatMap(x => (x.mine ? [x.mine] : []))
  const chosen = mine.filter(id => picked.has(id))

  const live = useRef({ props, naming, menu })
  live.current = { props, naming, menu }
  const rowOf = (id: string) => Array.from(paneRef.current?.querySelectorAll("[data-id]") ?? []).find(el => el.getAttribute("data-id") === id)

  // ── Moving between folders ──────────────────────────────────────────────────
  // What is in the folder slides in from the side it lies on: right when going
  // into one, left when coming back.
  const was = useRef({ id: currentId, depth: path.length, back: false })
  if (was.current.id !== currentId) was.current = { id: currentId, depth: path.length, back: path.length < was.current.depth }

  // What has just been added lights up for a moment, and is scrolled to.
  const seen = useRef({ id: currentId, ids: new Set(mine) })
  const [fresh, setFresh] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    if (!fresh.size) return
    const t = window.setTimeout(() => setFresh(new Set()), 1700)
    return () => window.clearTimeout(t)
  }, [fresh])
  const mineKey = mine.join("\n")
  useEffect(() => {
    const ids = mineKey ? mineKey.split("\n") : []
    const added = seen.current.id === currentId ? ids.filter(id => !seen.current.ids.has(id)) : []
    const moved = seen.current.id !== currentId
    seen.current = { id: currentId, ids: new Set(ids) }
    setPicked(prev => {
      const next = moved ? [] : [...prev].filter(id => ids.includes(id))
      return next.length === prev.size ? prev : new Set(next)
    })
    if (moved) setFresh(prev => (prev.size ? new Set() : prev))
    if (!added.length) return
    setFresh(new Set(added))
    const last = added[added.length - 1]
    rowOf(last)?.scrollIntoView({ block: "nearest" })
  }, [mineKey, currentId])

  // ── The tree ────────────────────────────────────────────────────────────────
  // The way to the open folder (and the folder itself) always shows open.
  const chainKey = useMemo(() => {
    const walk = (n: FbTreeNode, acc: string[]): string[] | null => {
      const a = [...acc, n.id]
      if (n.id === currentId) return a
      for (const c of n.children) {
        const r = walk(c, a)
        if (r) return r
      }
      return null
    }
    return (walk(tree, []) ?? [tree.id]).join("\n")
  }, [tree, currentId])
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
  // Esc closes what is on top: the menu, the name box, the question, the window.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      const { props: p, naming: n, menu: m } = live.current
      if (p.saving) return
      e.preventDefault()
      if (m) {
        setMenu(null)
        rowOf(m.id)?.querySelector<HTMLElement>(".fbd-dots")?.focus()
      } else if (n) setNaming(null)
      else if (p.confirm) p.onKeepEditing()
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

  // "New folder" has the focus on opening, whenever a box on top closes, and in
  // the next folder (what opened it is gone), so Enter, a name, Enter makes one.
  const boxOpen = !!naming || confirm
  useEffect(() => { if (!boxOpen) newRef.current?.focus({ preventScroll: true }) }, [boxOpen])
  useEffect(() => { if (document.activeElement === document.body) newRef.current?.focus({ preventScroll: true }) }, [currentId])

  // The menu goes away with a click elsewhere, and when what it hangs on moves.
  const menuOpen = !!menu
  useEffect(() => {
    if (!menuOpen) return
    const off = (e: Event) => { if (!(e.target instanceof Element && e.target.closest(".fbd-menu, .fbd-dots"))) setMenu(null) }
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

  // ── Dropping files ──────────────────────────────────────────────────────────
  // Files dropped anywhere on the window go to the open folder. A drop outside
  // a drop zone makes the browser open the file — and the work is gone.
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
  const chooseFiles = () => pickRef.current?.click()

  // ── Names, picking and removing ─────────────────────────────────────────────
  // The server keeps one folder per name in a place, and joins a path with "/".
  const folderNames = [...folders.map(f => ({ id: f.id, name: f.name })), ...existing.filter(x => x.kind === "folder").map(x => ({ id: "", name: x.name }))]
  const slash = (name: string) => (/[\\/]/.test(name) ? "A name can’t have / or \\ in it." : "")
  const folderProblem = (name: string, self?: string) =>
    slash(name) || (folderNames.some(f => f.name.trim() === name && f.id !== self) ? `There is already a “${name}” here.` : "")
  const freeName = () => {
    let n = 1
    while (folderNames.some(f => f.name.trim() === (n > 1 ? `New folder ${n}` : "New folder"))) n += 1
    return n > 1 ? `New folder ${n}` : "New folder"
  }
  const remove = (ids: string[]) => {
    onRemove(folders.filter(f => ids.includes(f.id)).map(f => f.id), files.filter(f => ids.includes(f.id)).map(f => f.id))
    newRef.current?.focus({ preventScroll: true })
  }
  const openMenu = (e: React.MouseEvent<HTMLButtonElement>, id: string) => {
    if (menu?.id === id) { setMenu(null); return }
    // Measured pixels are on-screen ones; the styles below are scaled by the page's zoom.
    const z = pageZoom()
    const r = e.currentTarget.getBoundingClientRect()
    const height = folders.some(f => f.id === id) ? 112 : 78
    const below = r.bottom / z + 4
    setMenu({ id, left: Math.max(8, r.right / z - 148), top: below + height + 8 > window.innerHeight / z ? r.top / z - height - 4 : below })
  }
  const menuFolder = menu ? folders.find(f => f.id === menu.id) : undefined
  const named = naming?.id ? folders.find(f => f.id === naming.id) ?? files.find(f => f.id === naming.id) : undefined

  // ── Drawing ─────────────────────────────────────────────────────────────────
  const typeOf = (x: Item) =>
    x.kind === "folder" ? "Folder" : x.kind === "group" ? "Group" : x.kind === "page" ? "Page" : kindOf(x.ext)?.type ?? (x.ext ? x.ext.toUpperCase() : "File")
  const picture = (x: Item, big?: boolean) => (
    <span className="fbd-pic">
      {x.kind === "folder" || x.kind === "group"
        ? <FolderGlyph group={x.kind === "group"} full={x.full} width={big ? 60 : 28} />
        : <FileGlyph ext={x.ext} page={x.kind === "page"} width={big ? 42 : 22} />}
    </span>
  )
  const label = (x: Item) => {
    // A new file's name comes without its extension, a saved one's with it.
    const full = x.mine && x.ext ? `${x.name}.${x.ext}` : x.name
    const cut = x.kind === "file" && x.ext ? full.length - x.ext.length - 1 : 0
    const text = cut > 0 ? <>{full.slice(0, cut)}<i>{full.slice(cut)}</i></> : full
    return x.open
      ? <button type="button" className="fbd-name" title={`Open ${full}`} disabled={busy}>{text}</button>
      : <span className="fbd-name" title={full}>{text}</span>
  }
  const check = (x: Item) => x.mine && (
    <input
      type="checkbox"
      className="fbd-check"
      aria-label={`Select ${x.name}`}
      checked={picked.has(x.mine)}
      disabled={busy}
      onClick={e => e.stopPropagation()}
      onChange={() => toggle(setPicked, x.mine!)}
    />
  )
  const dots = (x: Item) => x.mine && (
    <button
      type="button"
      className="fbd-dots"
      aria-label={`More for ${x.name}`}
      aria-haspopup="menu"
      aria-expanded={menu?.id === x.mine}
      disabled={busy}
      onClick={e => { e.stopPropagation(); openMenu(e, x.mine!) }}
    >
      <MoreVertical size={16} />
    </button>
  )
  // A folder opens with a click anywhere on it; a new file is picked with one.
  const act = (x: Item) => () => {
    if (busy) return
    if (x.open) x.open()
    else if (x.mine) toggle(setPicked, x.mine)
  }
  const cls = (x: Item, base: string) =>
    `${base}${x.open ? " fbd-acts-on" : ""}${x.mine && picked.has(x.mine) ? " fbd-picked" : ""}${x.mine && fresh.has(x.mine) ? " fbd-fresh" : ""}`

  const list = () => (
    <table className="fbd-table">
      <thead>
        <tr>
          {mine.length > 0 && (
            <th className="fbd-c-pick">
              <input
                type="checkbox"
                className="fbd-check"
                aria-label="Select all new items"
                title="Select all new items"
                checked={chosen.length === mine.length}
                ref={el => { if (el) el.indeterminate = chosen.length > 0 && chosen.length < mine.length }}
                disabled={busy}
                onChange={() => setPicked(chosen.length === mine.length ? new Set() : new Set(mine))}
              />
            </th>
          )}
          <th className="fbd-c-name">Name</th>
          <th className="fbd-c-date">Last modified</th>
          <th className="fbd-c-size">Size</th>
          <th className="fbd-c-type">Type</th>
          {mine.length > 0 && <th className="fbd-c-menu" aria-label="More" />}
        </tr>
      </thead>
      <tbody>
        {items.map(x => (
          <tr key={x.key} data-id={x.mine} className={cls(x, "fbd-row")} onClick={act(x)}>
            {mine.length > 0 && <td className="fbd-c-pick" onClick={e => { e.stopPropagation(); if (x.mine && !busy) toggle(setPicked, x.mine) }}>{check(x)}</td>}
            <td className="fbd-c-name">
              <div className="fbd-cell">
                {picture(x)}
                {label(x)}
                {x.open && <ChevronRight className="fbd-go" size={16} aria-hidden="true" />}
                {x.mine && <span className="fbd-new" title="Not saved yet">New</span>}
              </div>
            </td>
            <td className="fbd-c-date">{x.date}</td>
            <td className="fbd-c-size">{x.size}</td>
            <td className="fbd-c-type">{typeOf(x)}</td>
            {mine.length > 0 && <td className="fbd-c-menu" onClick={e => e.stopPropagation()}>{dots(x)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )

  const grid = () => (
    <ul className="fbd-grid">
      {items.map(x => (
        <li key={x.key} data-id={x.mine} className={cls(x, "fbd-tile")} onClick={act(x)}>
          {check(x)}
          {dots(x)}
          {picture(x, true)}
          {label(x)}
          <span className="fbd-meta">{x.mine && <b title="Not saved yet">New</b>}{x.mine && x.size ? " · " : ""}{x.size || (x.mine ? "" : typeOf(x))}</span>
        </li>
      ))}
    </ul>
  )

  const empty = () => (
    <div className="fbd-fill">
      {takesFiles ? (
        <button type="button" className="fbd-drop" disabled={busy} onClick={chooseFiles}>
          <span className="fbd-arrow"><ArrowDownToLine size={28} /></span>
          <strong>Drag and drop files here, or click to choose</strong>
          <small>{typesLine(types)}</small>
        </button>
      ) : (
        <div className="fbd-drop">
          <FolderGlyph width={60} />
          <strong style={{ marginTop: 14 }}>No folders here yet</strong>
          <small>Press New folder to add one. This course doesn’t take files: a type can be turned on in Course Setup › Resource Type.</small>
        </div>
      )}
    </div>
  )

  const node = (n: FbTreeNode, level: number): React.ReactNode => {
    const isHere = n.id === currentId
    const expanded = n.children.length > 0 && openIds.has(n.id)
    return (
      <li key={n.id} role="treeitem" aria-selected={isHere} aria-expanded={n.children.length ? expanded : undefined}>
        <div className={`fbd-node${isHere ? " fbd-here" : ""}`} style={{ paddingLeft: 2 + level * 14 }}>
          <button type="button" tabIndex={-1} className={`fbd-caret${n.children.length ? "" : " fbd-none"}`} aria-label={expanded ? `Fold ${n.name}` : `Unfold ${n.name}`} onClick={() => toggle(setOpenIds, n.id)}>
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          <button type="button" className="fbd-node-btn" title={n.name} disabled={busy} onClick={n.open}>
            <FolderGlyph width={18} group={n.kind === "group"} />
            <span>{n.name}</span>
            {n.kind === "new" && <i className="fbd-dot" title="Not saved yet" />}
          </button>
        </div>
        {expanded && <ul role="group">{n.children.map(c => node(c, level + 1))}</ul>}
      </li>
    )
  }

  return (
    <>
      <style>{CSS}</style>
      <div className="fbd-root" onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={onDragOver} onDrop={onDrop}>
        <div className="fbd-back" aria-hidden="true" />
        <div className="fbd-panel" role="dialog" aria-modal="true" aria-labelledby="fbd-title" aria-busy={saving || undefined} inert={boxOpen}>
          <div className="fbd-head">
            <h2 id="fbd-title">Create folders</h2>
            <button type="button" className="fbd-x" aria-label="Close" title="Close" onClick={onClose} disabled={saving}><X size={18} /></button>
          </div>

          <div className="fbd-box">
            {/* ── Tools ──────────────────────────────────────────────────── */}
            <div className="fbd-bar">
              <button ref={newRef} type="button" className="fbd-tool" disabled={busy} onClick={() => setNaming({ what: "new" })}>
                <FolderPlus size={17} /> New folder
              </button>
              {takesFiles && (
                <button type="button" className="fbd-tool" title={typesLine(types)} disabled={busy} onClick={chooseFiles}>
                  <FilePlus2 size={17} /> Add files
                </button>
              )}
              {chosen.length > 0 && (
                <>
                  <i className="fbd-split" aria-hidden="true" />
                  <button type="button" className="fbd-tool fbd-bin" aria-label={`Remove ${plural(chosen.length, "item")}`} disabled={busy} onClick={() => remove(chosen)}>
                    <Trash2 size={16} /> <span>Remove</span> {chosen.length}
                  </button>
                </>
              )}
              <div className="fbd-views" role="group" aria-label="View" data-view={view}>
                {VIEWS.map(v => (
                  <button key={v.key} type="button" className={`fbd-v-${v.key}`} aria-label={v.label} title={v.label} aria-pressed={view === v.key} onClick={() => chooseView(v.key)}>{v.icon}</button>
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
            <nav className="fbd-crumbs" aria-label="Where you are">
              {path.length > 0
                ? <button type="button" className="fbd-up" aria-label="Back" title={`Back to ${path.length > 1 ? path[path.length - 2] : root}`} disabled={busy} onClick={() => onGoTo(path.length - 1)}><ArrowLeft size={16} /></button>
                : <FolderGlyph width={18} />}
              {[root, ...path].map((p, i, all) => (
                <Fragment key={i}>
                  {i > 0 && <ChevronRight size={14} aria-hidden="true" />}
                  {i < all.length - 1
                    ? <button type="button" title={i ? p : place.join(" › ")} disabled={busy} onClick={() => onGoTo(i)}>{p}</button>
                    : <b title={i ? p : place.join(" › ")} aria-current="location">{p}</b>}
                </Fragment>
              ))}
            </nav>

            {/* ── What is in it ──────────────────────────────────────────── */}
            <div className="fbd-main">
              {view === "tree" && <aside className="fbd-side" aria-label="Folders"><ul role="tree" aria-label="Folders">{node(tree, 0)}</ul></aside>}
              <div className="fbd-pane" ref={paneRef}>
                <div key={currentId} className={`fbd-in${was.current.back ? " fbd-out" : ""}`} style={items.length ? undefined : { height: "100%" }}>
                  {!items.length ? empty() : view === "grid" ? grid() : list()}
                </div>
              </div>
            </div>
            {over && <div className="fbd-over"><ArrowDownToLine size={20} /> Drop to add to {here}</div>}
          </div>

          <div className="fbd-foot">
            {added > 0 && <span className="fbd-note"><i className="fbd-dot" /> {workText(totals)} not saved yet</span>}
            <button type="button" className="fbd-btn" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="button" className="fbd-btn fbd-primary" onClick={onCreate} disabled={!added || saving}>Save</button>
          </div>

          {/* ── Saving ───────────────────────────────────────────────────── */}
          {saving && (
            <div className="fbd-busy" role="status">
              <Spinner size={26} />
              <h3>Saving {workText(totals)}…</h3>
              <p>Keep this window open until it finishes.</p>
              {progress.length > 0 && (
                <ul className="fbd-prog">
                  {progress.map(p => (
                    <li key={p.key}>
                      <div className="fbd-prog-top"><span title={p.label}>{p.label}</span><span>{p.pct}%</span></div>
                      <div className="fbd-meter"><i style={{ width: `${p.pct}%` }} /></div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── ⋮ ─────────────────────────────────────────────────────────────── */}
      {menu && (
        <div className="fbd-menu" role="menu" style={{ left: menu.left, top: menu.top }}>
          {menuFolder && (
            <button type="button" role="menuitem" autoFocus onClick={() => { setMenu(null); onOpenFolder(menu.id) }}><ChevronRight size={15} /> Open</button>
          )}
          <button type="button" role="menuitem" autoFocus={!menuFolder} onClick={() => { setMenu(null); setNaming({ what: menuFolder ? "folder" : "file", id: menu.id }) }}><Pencil size={15} /> Rename</button>
          <button type="button" role="menuitem" className="fbd-bad" onClick={() => { setMenu(null); remove([menu.id]) }}><Trash2 size={15} /> Remove</button>
        </div>
      )}

      {/* ── A name ────────────────────────────────────────────────────────── */}
      {naming && (naming.what === "new" ? (
        <NameBox title="New folder name" action="Create folder" start={freeName()} problem={n => folderProblem(n)} onCancel={() => setNaming(null)} onDone={n => { setNaming(null); onAddFolder(n) }} />
      ) : named && (
        <NameBox
          title={naming.what === "folder" ? "Folder name" : "File name"}
          action="Rename"
          start={named.name}
          ext={naming.what === "file" ? (named as FbNewFile).ext : undefined}
          problem={n => (naming.what === "folder" ? folderProblem(n, named.id) : slash(n))}
          onCancel={() => setNaming(null)}
          onDone={n => { setNaming(null); if (naming.what === "folder") onRenameFolder(named.id, n); else onRenameFile(named.id, n) }}
        />
      ))}

      {/* ── "Discard what you added?" ─────────────────────────────────────── */}
      {confirm && (
        <div className="fbd-root fbd-top" onDragOver={e => e.preventDefault()} onDrop={e => e.preventDefault()}>
          <div className="fbd-back" aria-hidden="true" />
          <div className="fbd-ask" role="alertdialog" aria-modal="true" aria-labelledby="fbd-confirm-title" aria-describedby="fbd-confirm-text">
            <h3 id="fbd-confirm-title">Discard what you added?</h3>
            <p id="fbd-confirm-text">{workText(totals)} {added === 1 ? "isn’t" : "aren’t"} saved yet.</p>
            <div className="fbd-ask-foot" style={{ marginTop: 18 }}>
              <button type="button" className="fbd-btn fbd-danger" onClick={onDiscard}>Discard</button>
              <button type="button" className="fbd-btn" autoFocus onClick={onKeepEditing}>Keep editing</button>
              <button type="button" className="fbd-btn fbd-primary" onClick={onCreateFromConfirm}>Save</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
