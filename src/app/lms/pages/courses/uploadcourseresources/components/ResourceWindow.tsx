"use client"

// What the resource page's windows are made of ("Create folders", "Upload files",
// "Edit file", "Add URL", "Upload reference"): one look, the fields, and the small
// boxes that lie on top (a name, a question, a description). The list of files and
// folders is FileManagerWindow; SmallWindow is the shell of the short forms.
import React, { useEffect, useId, useRef, useState } from "react"
import { AlertCircle, ArrowDownToLine, CheckCircle2, ChevronRight, Pencil, Plus, X } from "lucide-react"
import TipTapEditor from "@/app/lms/component/tiptopEditor"
import { fmtLimit } from "./resourceFileFormats"
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink"

// ─── Look ──────────────────────────────────────────────────────────────────────
// Quiet neutrals; colour is kept for the pictures, for what is new, and for the one
// button that saves (the LMS orange, page.tsx T.orange).
const CSS = `
  .rw-root { position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center; padding: 24px; color: #1b1c1f; font-family: inherit; }
  .rw-root.rw-top { z-index: 120; }
  .rw-back { position: fixed; inset: 0; background: rgba(20,21,24,.42); }
  .rw-top > .rw-back { background: rgba(20,21,24,.3); }
  .rw-panel { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 920px; height: min(620px, calc(100dvh * var(--ui-scale-inv, 1) - 48px)); background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 24px 64px rgba(20,21,24,.28), 0 0 0 1px rgba(20,21,24,.05); animation: rw-pop .18s cubic-bezier(.2,.8,.2,1); }
  .rw-panel.rw-small { max-width: 500px; height: auto; max-height: calc(100dvh * var(--ui-scale-inv, 1) - 48px); }
  @keyframes rw-pop { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; } }
  @keyframes rw-fade { from { opacity: 0; } to { opacity: 1; } }

  .rw-head { display: flex; align-items: center; gap: 12px; padding: 14px 14px 12px 20px; flex-shrink: 0; }
  .rw-head h2 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: #1b1c1f; }
  .rw-titles { flex: 1; min-width: 0; }
  .rw-x { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex-shrink: 0; padding: 0; border: none; border-radius: 8px; background: transparent; color: #6b6f76; cursor: pointer; transition: background .12s, color .12s; }
  .rw-titles:has(.rw-path) + .rw-x { align-self: flex-start; margin-top: -4px; }
  .rw-x:hover:not(:disabled) { background: #f2f1ee; color: #1b1c1f; }
  .rw-x:disabled { opacity: .45; cursor: not-allowed; }
  /* The light ground each picture stands on, as in "Add a new resource". */
  .rw-tile { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; flex-shrink: 0; border-radius: 12px; background: #fdece6; }
  .rw-tile[data-kind="url"] { background: #e5f5ec; }
  .rw-tile[data-kind="reference"] { background: #f1edfc; }

  /* Where it is saved. On a phone: the last three steps. */
  .rw-path { display: flex; flex-wrap: wrap; gap: 0 3px; margin-top: 1px; font-size: 12.5px; line-height: 20px; color: #6b6f76; }
  .rw-path > span { display: flex; align-items: center; gap: 3px; min-width: 0; max-width: 100%; }
  .rw-path svg { flex-shrink: 0; color: #a3a6ac; }
  .rw-path i, .rw-path b { max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-style: normal; }
  .rw-path b { font-weight: 600; color: #1b1c1f; }
  .rw-small > .rw-head { padding: 18px 14px 0 20px; }
  .rw-small > .rw-path { flex-shrink: 0; margin: 10px 20px 14px; }

  .rw-body { position: relative; display: flex; flex-direction: column; gap: 16px; flex: 1; min-height: 0; padding: 4px 20px 2px; overflow: hidden auto; scrollbar-width: thin; scrollbar-color: #d6d3cc transparent; }

  /* Buttons. */
  .rw-tool { display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 12px 0 10px; flex-shrink: 0; border: 1px solid #e0ded8; border-radius: 8px; background: #fff; font: inherit; font-size: 13px; font-weight: 500; color: #2b2d31; white-space: nowrap; cursor: pointer; user-select: none; transition: background .12s, border-color .12s, color .12s; }
  .rw-tool svg { color: #5b5f66; transition: color .12s; }
  .rw-tool:hover:not(:disabled) { border-color: #cfccc4; background: #f5f4f1; }
  .rw-tool:disabled { opacity: .5; cursor: not-allowed; }
  .rw-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 16px; flex-shrink: 0; border: 1px solid #e0ded8; border-radius: 8px; background: #fff; font: inherit; font-size: 13.5px; font-weight: 500; color: #1b1c1f; white-space: nowrap; cursor: pointer; user-select: none; transition: background .12s, border-color .12s; }
  .rw-btn:hover:not(:disabled) { background: #f5f4f1; border-color: #cfccc4; }
  .rw-btn:disabled { opacity: .45; cursor: not-allowed; }
  .rw-btn.rw-primary { min-width: 84px; border-color: #e8640c; background: #e8640c; font-weight: 600; color: #fff; }
  .rw-btn.rw-primary:hover:not(:disabled) { border-color: #cf570a; background: #cf570a; }
  .rw-btn.rw-danger { margin-right: auto; color: #b42318; }
  .rw-btn.rw-danger:hover:not(:disabled) { border-color: rgba(180,35,24,.35); background: #fdeeec; }
  .rw-btn.rw-yes { min-width: 84px; border-color: #c4321f; background: #c4321f; font-weight: 600; color: #fff; }
  .rw-btn.rw-yes:hover:not(:disabled) { border-color: #a92817; background: #a92817; }
  .rw-btn.rw-yes:disabled { opacity: .75; }
  .rw-btn:focus-visible, .rw-tool:focus-visible, .rw-x:focus-visible, .rw-add:focus-visible, .rw-said:focus-visible, .rw-switch:focus-visible, button.rw-drop:focus-visible { outline: 2px solid #e8640c; outline-offset: 1px; }

  .rw-foot { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; padding: 14px 20px; flex-shrink: 0; }
  .rw-note { display: flex; align-items: center; gap: 8px; margin-right: auto; font-size: 13px; color: #5b5f66; }
  .rw-dot { width: 6px; height: 6px; flex-shrink: 0; border-radius: 50%; background: #e8640c; }
  .rw-pic { display: flex; align-items: center; justify-content: center; width: 28px; flex-shrink: 0; }
  .rw-new { display: inline-flex; align-items: center; flex-shrink: 0; height: 18px; padding: 0 7px; border-radius: 999px; background: #fff0e4; font-size: 11px; font-weight: 600; color: #b84d08; }

  /* Fields. */
  .rw-label { display: block; margin: 0 0 6px; font-size: 13px; line-height: 20px; font-weight: 600; color: #1b1c1f; }
  .rw-field { display: flex; align-items: center; gap: 10px; height: 40px; padding: 0 12px; border: 1px solid #d9d6cf; border-radius: 9px; background: #fff; transition: border-color .12s, box-shadow .12s; }
  .rw-field:focus-within { border-color: #e8640c; box-shadow: 0 0 0 3px rgba(232,100,12,.15); }
  .rw-field.rw-wrong { border-color: #d0463a; box-shadow: 0 0 0 3px rgba(208,70,58,.13); }
  .rw-field input { flex: 1; min-width: 0; height: 100%; padding: 0; border: none; outline: none; background: none; font: inherit; font-size: 14px; color: #1b1c1f; }
  .rw-field input::placeholder { color: #9b9ea5; }
  .rw-field > span { flex-shrink: 0; font-size: 14px; color: #8a8e95; }
  .rw-why { margin: 5px 0 0; font-size: 12.5px; line-height: 18px; color: #b42318; overflow-wrap: anywhere; }
  .rw-hint { margin: 5px 0 0; font-size: 12.5px; line-height: 18px; color: #6b6f76; }

  .rw-add { display: flex; align-items: center; align-self: flex-start; gap: 7px; height: 32px; margin-left: -8px; padding: 0 10px 0 8px; border: none; border-radius: 8px; background: none; font: inherit; font-size: 13px; font-weight: 500; color: #45484f; cursor: pointer; transition: background .12s, color .12s; }
  .rw-add:hover:not(:disabled) { background: #f2f1ee; color: #1b1c1f; }
  .rw-add:disabled { opacity: .5; cursor: not-allowed; }
  .rw-said { display: flex; align-items: flex-start; gap: 10px; width: 100%; padding: 9px 12px; border: 1px solid #e0ded8; border-radius: 9px; background: #fff; font: inherit; font-size: 13px; line-height: 19px; color: #45484f; text-align: left; cursor: pointer; transition: border-color .12s; }
  .rw-said:hover:not(:disabled) { border-color: #c9c5bc; }
  .rw-said span { display: -webkit-box; flex: 1; min-width: 0; overflow: hidden; overflow-wrap: anywhere; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
  .rw-said svg { flex-shrink: 0; margin-top: 3px; color: #8a8e95; }

  .rw-switch { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 34px; padding: 0; border: none; border-radius: 6px; background: none; font: inherit; font-size: 13.5px; color: #1b1c1f; text-align: left; cursor: pointer; }
  .rw-switch:disabled { opacity: .5; cursor: not-allowed; }
  .rw-track { position: relative; width: 36px; height: 20px; flex-shrink: 0; border-radius: 99px; background: #d3d0c9; transition: background .15s; }
  .rw-track i { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(20,21,24,.3); transition: transform .15s; }
  .rw-switch[aria-checked="true"] .rw-track { background: #e8640c; }
  .rw-switch[aria-checked="true"] .rw-track i { transform: translateX(16px); }

  /* The drop zone, and the sign that files can be let go anywhere on the window. */
  .rw-drop { display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; padding: 24px; border: 2px dashed #dcd9d2; border-radius: 10px; background: none; font: inherit; text-align: center; color: #1b1c1f; transition: border-color .12s, background .12s; }
  button.rw-drop { cursor: pointer; }
  button.rw-drop:hover { border-color: #c9c5bc; background: #fdfcfb; }
  .rw-arrow { display: flex; align-items: center; justify-content: center; width: 64px; height: 64px; margin-bottom: 14px; border: 2px solid #cfccc4; border-radius: 50%; color: #8a8e95; transition: transform .16s, border-color .16s, color .16s; }
  button.rw-drop:hover .rw-arrow { transform: translateY(3px); border-color: #e8640c; color: #e8640c; }
  .rw-drop strong { font-size: 15px; line-height: 22px; font-weight: 500; }
  .rw-drop small { margin-top: 4px; max-width: 520px; font-size: 12.5px; line-height: 19px; color: #6b6f76; text-wrap: balance; }
  /* Nothing can be dragged on a touch screen. */
  .rw-touch { display: none; }
  @media (hover: none) { .rw-mouse { display: none; } .rw-touch { display: inline; } }
  .rw-over { position: absolute; inset: 0; z-index: 4; display: flex; align-items: center; justify-content: center; gap: 10px; margin: 8px; border: 2px dashed #e8640c; border-radius: 10px; background: rgba(255,246,239,.94); font-size: 15px; font-weight: 500; color: #b84d08; pointer-events: none; animation: rw-fade .12s ease-out; }

  /* Files in a short form: one row each. */
  .rw-files { margin: 0; padding: 0; border: 1px solid #e4e2dd; border-radius: 12px; list-style: none; }
  .rw-files > li { display: flex; align-items: center; gap: 8px; min-height: 54px; padding: 6px 8px 6px 12px; }
  .rw-files > li + li { border-top: 1px solid #f0eeea; }
  .rw-files > li.rw-old > .rw-pic, .rw-files > li.rw-old .rw-what b { opacity: .5; }
  .rw-files > li.rw-old .rw-what b { text-decoration: line-through; }
  .rw-what { display: flex; flex-direction: column; flex: 1; min-width: 0; }
  .rw-what b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13.5px; line-height: 20px; font-weight: 500; }
  .rw-what small, .rw-size { font-size: 12.5px; line-height: 18px; color: #6b6f76; }
  .rw-size { flex-shrink: 0; }
  .rw-rowname { display: flex; align-items: center; flex: 1; min-width: 0; height: 34px; margin-left: -2px; padding: 0 8px; border: 1px solid transparent; border-radius: 8px; font-size: 13.5px; transition: border-color .12s, box-shadow .12s; }
  .rw-rowname:hover { border-color: #e0ded8; }
  .rw-rowname:focus-within { border-color: #e8640c; box-shadow: 0 0 0 3px rgba(232,100,12,.15); }
  .rw-rowname.rw-wrong { border-color: #d0463a; box-shadow: 0 0 0 3px rgba(208,70,58,.13); }
  .rw-rowname input { field-sizing: content; min-width: 24px; max-width: 100%; height: 100%; padding: 0; border: none; outline: none; background: none; font: inherit; font-weight: 500; color: #1b1c1f; text-overflow: ellipsis; }
  @supports not (field-sizing: content) { .rw-rowname input { flex: 1; } }
  .rw-rowname span { flex-shrink: 0; color: #8a8e95; }
  .rw-rowname svg { flex-shrink: 0; margin-left: 7px; color: #8a8e95; opacity: .6; transition: opacity .12s; }
  .rw-rowname:hover svg { opacity: 1; }
  .rw-rowname:focus-within svg { opacity: 0; }
  .rw-more { padding: 4px 8px !important; min-height: 0 !important; }
  .rw-more .rw-add { margin-left: 0; }

  /* The small boxes on top. */
  .rw-ask { position: relative; width: 100%; max-width: 400px; padding: 20px; border-radius: 14px; background: #fff; box-shadow: 0 24px 64px rgba(20,21,24,.3), 0 0 0 1px rgba(20,21,24,.05); animation: rw-pop .16s cubic-bezier(.2,.8,.2,1); }
  .rw-ask.rw-wide { max-width: 640px; }
  .rw-ask > h3, .rw-ask > label { display: block; margin: 0; font-size: 15px; line-height: 22px; font-weight: 600; color: #1b1c1f; overflow-wrap: anywhere; }
  .rw-ask > ul { margin: 10px 0 0; padding: 0; list-style: none; font-size: 13px; line-height: 20px; color: #6b6f76; }
  .rw-ask > ul > li { display: flex; align-items: center; gap: 9px; min-width: 0; padding: 3px 0; }
  .rw-ask > ul .rw-pic { width: 20px; }
  .rw-ask > ul b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; color: #1b1c1f; }
  .rw-ask > ul span:last-child { flex-shrink: 0; }
  .rw-ask > p { margin: 6px 0 0; font-size: 13.5px; line-height: 20px; color: #5b5f66; }
  .rw-ask > .rw-field { height: 42px; margin-top: 12px; }
  .rw-ask > .rw-why { min-height: 20px; margin-top: 5px; font-size: 12.5px; color: #b42318; }
  .rw-ask-foot { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 10px; }

  /* Saving. */
  .rw-busy { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 24px; background: rgba(255,255,255,.97); text-align: center; animation: rw-fade .14s ease-out; }
  .rw-busy > svg { margin-bottom: 8px; color: #e8640c; }
  .rw-busy > svg.rw-ok { color: #1d8a53; }
  .rw-busy h3 { margin: 0; font-size: 15px; font-weight: 600; color: #1b1c1f; overflow-wrap: anywhere; }
  .rw-busy p { margin: 0; font-size: 13px; color: #5b5f66; overflow-wrap: anywhere; }
  .rw-prog { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 460px; max-height: 280px; margin: 16px 0 0; padding: 0; overflow-y: auto; list-style: none; text-align: left; }
  .rw-prog-top { display: flex; justify-content: space-between; gap: 12px; font-size: 12.5px; color: #45484f; }
  .rw-prog-top span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rw-prog-top span:last-child { flex-shrink: 0; font-variant-numeric: tabular-nums; }
  .rw-meter { height: 5px; margin-top: 5px; border-radius: 99px; background: #f0eeea; overflow: hidden; }
  .rw-meter i { display: block; height: 100%; border-radius: 99px; background: #e8640c; transition: width .3s; }
  .rw-spin { animation: rw-spin .8s linear infinite; }
  @keyframes rw-spin { to { transform: rotate(360deg); } }

  /* What went wrong, said inside the window so it can be read in full. */
  .rw-toast { position: absolute; left: 50%; bottom: 76px; z-index: 6; display: flex; align-items: flex-start; gap: 9px; width: max-content; max-width: min(560px, calc(100% - 40px)); padding: 10px 8px 10px 14px; border-radius: 10px; background: #26272b; font-size: 13px; line-height: 19px; color: #fff; box-shadow: 0 10px 30px rgba(20,21,24,.28); transform: translateX(-50%); animation: rw-fade .14s ease-out; }
  .rw-toast > svg { flex-shrink: 0; margin-top: 1px; color: #ff9c8a; }
  .rw-toast > span { padding-right: 4px; overflow-wrap: anywhere; }
  .rw-toast button { display: inline-flex; flex-shrink: 0; margin: -2px 0; padding: 4px; border: none; border-radius: 6px; background: none; color: #b9bbc0; cursor: pointer; }
  .rw-toast button:hover { background: rgba(255,255,255,.12); color: #fff; }

  @media (max-width: 600px) {
    .rw-path .rw-far { display: none; }
    .rw-root { padding: 0; }
    .rw-root.rw-top { padding: 16px; }
    .rw-panel { height: 100dvh; max-width: none; border-radius: 0; }
    .rw-head { padding-left: 14px; }
    .rw-foot { padding: 12px; }
    .rw-note { flex-basis: 100%; }
    .rw-foot > .rw-btn { flex: 1; }
    .rw-toast { bottom: 108px; }
    /* A short form comes up from the bottom. */
    .rw-root:has(> .rw-small) { align-items: flex-end; }
    .rw-panel.rw-small { max-width: none; max-height: 92dvh; border-radius: 18px 18px 0 0; animation-name: rw-up; }
    .rw-small > .rw-head { padding-left: 14px; }
    .rw-small > .rw-path { margin-left: 14px; margin-right: 14px; }
    .rw-small .rw-body { padding-left: 14px; padding-right: 14px; }
  }
  @keyframes rw-up { from { transform: translateY(40px); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .rw-root *, .rw-menu { animation-duration: .01ms !important; transition-duration: .01ms !important; } .rw-spin { animation-duration: 1.6s !important; } }
`

export const WindowLook = () => <style>{CSS}</style>

export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className="rw-spin" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

// ─── Words ─────────────────────────────────────────────────────────────────────
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`
/** "800 KB", "2.2 MB" */
export const fmtSize = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${+(b / 1048576).toFixed(1)} MB`)
/** What a folder holds, in its Size. */
export const inside = (n?: number) => (n === undefined ? "" : n ? plural(n, "item") : "Empty")
/** "2 folders and 3 files", "1 file", "" */
export const workText = (t: { folders: number; files: number }) =>
  [t.folders ? plural(t.folders, "folder") : "", t.files ? plural(t.files, "file") : ""].filter(Boolean).join(" and ")

/** "PDF, PPTX up to 90 MB · Images up to 20 MB": types with the same limit share it. */
export function typesLine(types: { label: string; limit?: number }[]) {
  const groups: { limit?: number; labels: string[] }[] = []
  for (const t of types) {
    const g = groups.find(x => x.limit === t.limit)
    if (g) g.labels.push(t.label)
    else groups.push({ limit: t.limit, labels: [t.label] })
  }
  return groups.map(g => (g.limit ? `${g.labels.join(", ")} up to ${fmtLimit(g.limit)}` : g.labels.join(", "))).join(" · ")
}

/** A file's extension with its dot, as written (".PDF"), or "". */
export const extIn = (name: string) => name.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] ?? ""
/** `name` without `ext` at its end. "1.ModifiedBinarySearch" keeps its dot. */
export const withoutExt = (name: string, ext: string) =>
  ext && name.toLowerCase().endsWith(ext.toLowerCase()) ? name.slice(0, -ext.length) : name
/** The server joins a path with "/". */
export const badName = (name: string) => (/[\\/]/.test(name) ? "A name can’t have / or \\ in it." : "")
export const plainText = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim()

// ─── How every window behaves ──────────────────────────────────────────────────
/** The page under a window doesn't scroll while it is open. */
export function useScrollLock() {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => { document.body.style.overflow = prev }
  }, [])
}

/** One answer to Esc for a window and all that lies on it. */
export function useEsc(onEsc: (e: KeyboardEvent) => void) {
  const live = useRef(onEsc)
  live.current = onEsc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) live.current(e) }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])
}

/** When a box on top of a window closes, the focus goes back to what opened it. */
export function useFocusBack(boxOpen: boolean) {
  const opener = useRef<Element | null>(null)
  // Taken while drawing: once it is drawn, the box has the focus.
  if (boxOpen && !opener.current) opener.current = document.activeElement
  useEffect(() => {
    if (boxOpen) return
    if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true })
    opener.current = null
  }, [boxOpen])
}

/**
 * Files let go anywhere on a window are taken (`onFiles`; null: none now). A drop
 * outside a drop zone makes the browser open the file, and the work is gone.
 */
export function useFileDrop(onFiles: ((files: File[]) => void) | null) {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files")
  const on = {
    onDragEnter: (e: React.DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth.current += 1
      if (onFiles) setOver(true)
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!hasFiles(e)) return
      depth.current = Math.max(0, depth.current - 1)
      if (!depth.current) setOver(false)
    },
    onDragOver: (e: React.DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = onFiles ? "copy" : "none"
    },
    onDrop: (e: React.DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth.current = 0
      setOver(false)
      onFiles?.(Array.from(e.dataTransfer.files))
    },
  }
  return { over, on }
}
const noDrop = { onDragOver: (e: React.DragEvent) => e.preventDefault(), onDrop: (e: React.DragEvent) => e.preventDefault() }

/** Something to say inside the window. It stays long enough to be read. */
export function useNotice() {
  const [text, setText] = useState("")
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const say = (msg: string) => {
    window.clearTimeout(timer.current)
    setText(msg)
    if (msg) timer.current = window.setTimeout(() => setText(""), Math.max(6000, msg.length * 75))
  }
  const notice = text ? (
    <div className="rw-toast" role="alert">
      <AlertCircle size={17} />
      <span>{text}</span>
      <button type="button" aria-label="Dismiss" onClick={() => say("")}><X size={14} /></button>
    </div>
  ) : null
  return { notice, say }
}

// ─── Parts of a window ─────────────────────────────────────────────────────────
/** What an empty drop zone says. */
export const DropWords = () => (
  <strong><span className="rw-mouse">Drag and drop files here, or click to choose</span><span className="rw-touch">Tap to choose files</span></strong>
)

/** Course › module › … › folder: where it is saved. */
export function PlacePath({ place }: { place: string[] }) {
  if (!place.length) return null
  return (
    <nav className="rw-path" aria-label="Where it is saved">
      {place.map((label, i) => (
        <span key={i} className={i < place.length - 3 ? "rw-far" : undefined}>
          {i < place.length - 1
            ? <><i title={label}>{label}</i><ChevronRight size={13} aria-hidden="true" /></>
            : <b title={label} aria-current="location">{label}</b>}
        </span>
      ))}
    </nav>
  )
}

export function TextField({ label, value, onChange, tail = "", picture, error, hint, placeholder, inputRef, type = "text", disabled, autoFocus, onBlur, onEnter }: {
  label: string
  value: string
  onChange: (v: string) => void
  /** A file's extension: shown after the name, never changed. */
  tail?: string
  picture?: React.ReactNode
  error?: string
  hint?: string
  placeholder?: string
  inputRef?: React.Ref<HTMLInputElement>
  type?: "text" | "url"
  disabled?: boolean
  autoFocus?: boolean
  onBlur?: () => void
  onEnter?: () => void
}) {
  const id = useId()
  return (
    <div>
      <label className="rw-label" htmlFor={id}>{label}</label>
      <div className={`rw-field${error ? " rw-wrong" : ""}`}>
        {picture}
        <input
          id={id}
          ref={inputRef}
          type={type}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={type === "url" ? false : undefined}
          aria-invalid={!!error}
          aria-describedby={error || hint ? `${id}-why` : undefined}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
          onKeyDown={e => { if (e.key === "Enter" && onEnter) { e.preventDefault(); onEnter() } }}
        />
        {tail ? <span>{tail}</span> : null}
      </div>
      {error ? <p id={`${id}-why`} className="rw-why" role="alert">{error}</p> : hint ? <p id={`${id}-why`} className="rw-hint">{hint}</p> : null}
    </div>
  )
}

export function Switch({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="rw-switch" disabled={disabled} onClick={() => onChange(!checked)}>
      {label}
      <span className="rw-track" aria-hidden="true"><i /></span>
    </button>
  )
}

/** A description is written in a box of its own (DescriptionBox); this shows it, or offers one. */
export function Description({ value, onWrite, disabled }: { value: string; onWrite: () => void; disabled?: boolean }) {
  const text = plainText(value)
  const has = !!text || /<img/i.test(value)
  return (
    <div>
      {has && <span className="rw-label">Description</span>}
      <button type="button" className={has ? "rw-said" : "rw-add"} title={has ? "Edit the description" : undefined} disabled={disabled} onClick={onWrite}>
        {has ? <><span>{text || "An image"}</span><Pencil size={13} aria-label="Edit" /></> : <><Plus size={15} /> Add a description</>}
      </button>
    </div>
  )
}

// ─── The boxes on top ──────────────────────────────────────────────────────────
/** A name, asked in a small box of its own. */
export function NameBox({ title, action, start, tail = "", picture, problem, error = "", busy = false, onDone, onType, onCancel }: {
  title: string
  action: string
  start: string
  /** A file's extension (".pdf"): shown after the name, never changed. */
  tail?: string
  picture: React.ReactNode
  /** Why this name can't be used, or "". */
  problem: (name: string) => string
  /** Why the last try failed. */
  error?: string
  /** The name is being saved. */
  busy?: boolean
  onDone: (name: string) => void
  onType?: () => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(start)
  // An extension typed along ("notes.pdf" before ".pdf") isn't part of the name.
  const name = withoutExt(value.trim(), tail).trim()
  const why = name ? problem(name) : ""
  return (
    <div className="rw-root rw-top" {...noDrop}>
      {/* Closes from its Cancel, not an outside click: that blinks the box. */}
      <div className="rw-back" aria-hidden="true" onClick={blinkOutside} />
      <form
        className="rw-ask"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rw-name-label"
        aria-busy={busy || undefined}
        onSubmit={e => { e.preventDefault(); if (name && !why && !busy) onDone(name) }}
      >
        <label id="rw-name-label" htmlFor="rw-name">{title}</label>
        <div className={`rw-field${why || error ? " rw-wrong" : ""}`}>
          {picture}
          <input
            id="rw-name"
            autoFocus
            autoComplete="off"
            maxLength={120}
            value={value}
            readOnly={busy}
            aria-invalid={!!(why || error)}
            aria-describedby="rw-name-why"
            onFocus={e => e.currentTarget.select()}
            onChange={e => { setValue(e.target.value); onType?.() }}
          />
          {tail ? <span>{tail}</span> : null}
        </div>
        <p id="rw-name-why" className="rw-why" role="alert">{why || error}</p>
        <div className="rw-ask-foot">
          <button data-modal-dismiss type="button" className="rw-btn" disabled={busy} onClick={onCancel}>Cancel</button>
          <button type="submit" className="rw-btn rw-primary" disabled={!name || !!why || busy}>{busy ? <><Spinner /> Saving…</> : action}</button>
        </div>
      </form>
    </div>
  )
}

/** A question with its answers (`children`: the buttons). `list` stands under the title. */
export function AskBox({ title, text, list, error, busy, children }: {
  title: string
  text: string
  list?: React.ReactNode
  error?: string
  busy?: boolean
  children: React.ReactNode
}) {
  const id = useId()
  return (
    <div className="rw-root rw-top" {...noDrop}>
      <div className="rw-back" aria-hidden="true" />
      <div className="rw-ask" role="alertdialog" aria-modal="true" aria-labelledby={id} aria-describedby={`${id}-text`} aria-busy={busy || undefined}>
        <h3 id={id}>{title}</h3>
        {list}
        <p id={`${id}-text`}>{text}</p>
        {error && <p className="rw-why" role="alert">{error}</p>}
        <div className="rw-ask-foot" style={{ marginTop: 18 }}>{children}</div>
      </div>
    </div>
  )
}

/** ✕, Cancel or Esc with something not saved. */
export function DiscardBox({ title = "Discard what you added?", text, discard = "Discard", save, onDiscard, onKeep, onSave }: {
  title?: string
  text: string
  discard?: string
  save: string
  onDiscard: () => void
  onKeep: () => void
  onSave: () => void
}) {
  return (
    <AskBox title={title} text={text}>
      <button type="button" className="rw-btn rw-danger" onClick={onDiscard}>{discard}</button>
      <button type="button" className="rw-btn" autoFocus onClick={onKeep}>Keep editing</button>
      <button type="button" className="rw-btn rw-primary" onClick={onSave}>{save}</button>
    </AskBox>
  )
}

export function DescriptionBox({ value, onChange, onDone, onCancel }: {
  value: string
  onChange: (html: string) => void
  onDone: () => void
  /** Puts back what was there. */
  onCancel: () => void
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  // The editor is there a moment after the box: then the cursor goes to the end of its text.
  useEffect(() => {
    let tries = 0
    const timer = window.setInterval(() => {
      const editor = boxRef.current?.querySelector<HTMLElement>("[contenteditable=true]")
      if (editor) {
        editor.focus()
        const at = window.getSelection()
        at?.selectAllChildren(editor)
        at?.collapseToEnd()
      }
      tries += 1
      if (editor || tries > 60) window.clearInterval(timer)
    }, 30)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <div className="rw-root rw-top" {...noDrop}>
      <div className="rw-back" aria-hidden="true" />
      <div ref={boxRef} className="rw-ask rw-wide" role="dialog" aria-modal="true" aria-labelledby="rw-desc-title">
        <h3 id="rw-desc-title" style={{ marginBottom: 12 }}>Description</h3>
        <TipTapEditor value={value} onChange={onChange} placeholder="What is it about?" minHeight="150px" maxHeight="min(300px, 38dvh)" />
        <div className="rw-ask-foot" style={{ marginTop: 16 }}>
          <button data-modal-dismiss type="button" className="rw-btn" onClick={onCancel}>Cancel</button>
          <button type="button" className="rw-btn rw-primary" onClick={onDone}>Done</button>
        </div>
      </div>
    </div>
  )
}

/** The description's box with what it needs: `write` opens it, `box` draws it, `close` is Esc (keeps what was typed). */
export function useDescription(value: string, onChange: (html: string) => void) {
  const [before, setBefore] = useState<string | null>(null)
  const close = () => setBefore(null)
  return {
    open: before !== null,
    write: () => setBefore(value),
    close,
    box: before !== null
      ? <DescriptionBox value={value} onChange={onChange} onDone={close} onCancel={() => { onChange(before); close() }} />
      : null,
  }
}

// ─── Saving ────────────────────────────────────────────────────────────────────
/** Lies over the window while it saves: what is going on, and a bar for each step of it. */
export function SavingCover({ title, text = "Keep this window open until it finishes.", done, steps = [] }: {
  title: string
  text?: string
  done?: boolean
  steps?: { key: string; label: string; pct: number }[]
}) {
  return (
    <div className="rw-busy" role="status">
      {done ? <CheckCircle2 size={30} className="rw-ok" /> : <Spinner size={26} />}
      <h3>{title}</h3>
      <p>{text}</p>
      {steps.length > 0 && (
        <ul className="rw-prog">
          {steps.map(p => (
            <li key={p.key}>
              <div className="rw-prog-top"><span title={p.label}>{p.label}</span><span>{p.pct}%</span></div>
              <div className="rw-meter"><i style={{ width: `${p.pct}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ─── A short form ──────────────────────────────────────────────────────────────
/** Title, fields, buttons. On a phone it comes up from the bottom. */
export function SmallWindow({ title, place, kind, picture, busy = false, box, onFiles, onEsc, onClose, onSubmit, foot, over, children }: {
  title: string
  place: string[]
  /** The picture in front of the title, and the ground it stands on. */
  kind: "url" | "reference" | "file"
  picture: React.ReactNode
  /** It is saving: nothing can be changed or closed. */
  busy?: boolean
  /** A box lies on top. */
  box?: React.ReactNode
  /** Files let go anywhere on the window. */
  onFiles?: (files: File[]) => void
  onEsc: () => void
  onClose: () => void
  /** Enter in a field. */
  onSubmit?: () => void
  foot: React.ReactNode
  /** Over the whole window: the saving cover, a notice. */
  over?: React.ReactNode
  children: React.ReactNode
}) {
  const id = useId()
  const drop = useFileDrop(onFiles && !busy && !box ? onFiles : null)
  useFocusBack(!!box)
  useScrollLock()
  useEsc(e => { if (!busy) { e.preventDefault(); onEsc() } })
  return (
    <>
      <WindowLook />
      <div className="rw-root" {...drop.on}>
        <div className="rw-back" aria-hidden="true" />
        <form
          className="rw-panel rw-small"
          role="dialog"
          aria-modal="true"
          aria-labelledby={id}
          aria-busy={busy || undefined}
          inert={!!box}
          noValidate
          onSubmit={e => { e.preventDefault(); if (!busy) onSubmit?.() }}
        >
          <div className="rw-head">
            <span className="rw-tile" data-kind={kind} aria-hidden="true">{picture}</span>
            <h2 id={id} className="rw-titles">{title}</h2>
            <button data-modal-close type="button" className="rw-x" aria-label="Close" title="Close" disabled={busy} onClick={onClose}><X size={18} /></button>
          </div>
          <PlacePath place={place} />
          <div className="rw-body">{children}</div>
          <div className="rw-foot">{foot}</div>
          {drop.over && <div className="rw-over"><ArrowDownToLine size={20} /> Drop to add</div>}
          {over}
        </form>
      </div>
      {box}
    </>
  )
}
