"use client";

// The "Upload files" window of the resource page (uploadcourseresources/page.tsx).
// The same window edits a file, a folder or a group.
//
//   Upload files                                                                  ✕
//   (1) Add files  (2) Name them and choose who can see them  (3) Press Upload
//   Saving in  Course › Module › Topic › I Do › Theory › [Week 1]
//   ┌─────────────────────────────────────────────────┬────────────────────────────┐
//   │ ← Back  [Week 1]  2 items added                 │ How should these show?     │
//   │ ┌ ⤒ Drop more files here, or [Choose files] ──┐ │ (•) Together, as one group │
//   │ └─────────────────────────────────────────────┘ │ ( ) Separately, in Theory  │
//   │ In Week 1 · 2 items                [New folder] │ Group name *               │
//   │  [PDF] notes.pdf        PDF · 2.3 MB      ✎ 🗑   │ Description (optional)     │
//   │  [PPT] lab.pptx         PPTX · 793 KB     ✎ 🗑   │ For students: Show, Download│
//   └─────────────────────────────────────────────────┴────────────────────────────┘
//   2 files as one group, Week 1 notes                       [Cancel] [Upload 2 files]
//
// Several files (or any folder) no longer turn into a group by themselves. The
// window asks whether they go together as one group or each on its own, and
// Upload waits for that answer. Orange marks only where you are, the chosen
// answer and the button that uploads.
import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle, ArrowLeft, Check, CheckCircle2, ChevronRight, Download, Eye, FileText,
  Files, Folder, FolderOpen, FolderPlus, Layers, Pencil, Plus, Trash2, Upload, X,
} from "lucide-react";
import type { HierarchyInfo } from "./Pagecreationmodal";
import { getUploadErrorMessage } from "./uploadError";
import TipTapEditor from "@/app/lms/component/tiptopEditor";
import {
  buildAllowedRules, getFileExt, partitionFiles, leaveOutCutShort, fmtLimit,
  LEGACY_ALLOWED_TYPES, type MaxSizeByType,
} from "./resourceFileFormats";

/* ─── Types ───────────────────────────────────────────────────────────────── */
// `isExisting` flags folders that were seeded from the server (edit mode).
// These must NOT be recreated on submit — the server already has them and
// would return 400 "already exists".
interface SessionFolder { name: string; children: SessionFolder[]; isExisting?: boolean }

interface AssignedFile {
  id: string;
  file: File;
  targetPath: string[];
  displayName: string;
  isEditingName: boolean;
  editNameValue: string;
  isExisting?: boolean;
}

interface ModalToast { msg: string; ok: boolean }

/** How several new things are added: together as one group, or each on its own. */
type Arrange = "group" | "separate";

/* ─── Helpers ─────────────────────────────────────────────────────────────── */
function fmtSize(bytes: number) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "2 folders and 3 files", "1 file", "" */
const countText = (folders: number, files: number) =>
  [folders ? plural(folders, "folder") : "", files ? plural(files, "file") : ""].filter(Boolean).join(" and ");

/** The real extension with its dot and case (".PDF"), or "". */
function realExt(name: string) {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i) : "";
}

/** `name` without `ext` at its end (any case). "1.ModifiedBinarySearch" keeps its dot. */
function withoutExt(name: string, ext: string) {
  return ext && name.toLowerCase().endsWith(ext.toLowerCase()) ? name.slice(0, -ext.length) : name;
}

function collectAllFolderPaths(folders: SessionFolder[], prefix: string[]): string[][] {
  const r: string[][] = [];
  for (const f of folders) {
    const p = [...prefix, f.name];
    // Skip server-existing folders — they don't need to be created. We still
    // recurse so a newly-created subfolder inside an existing folder is
    // captured with its full path.
    if (!f.isExisting) r.push(p);
    if (f.children.length) r.push(...collectAllFolderPaths(f.children, p));
  }
  return r;
}

function getFoldersAtPath(folders: SessionFolder[], path: string[]): SessionFolder[] {
  if (!path.length) return folders;
  const node = folders.find(f => f.name === path[0]);
  if (!node) return [];
  return getFoldersAtPath(node.children, path.slice(1));
}

/** "PDF, PPTX up to 90 MB · Images up to 20 MB" — types with the same limit share it. */
function typesLine(types: { label: string; limit?: number }[]) {
  const groups: { limit?: number; labels: string[] }[] = [];
  for (const t of types) {
    const g = groups.find(x => x.limit === t.limit);
    if (g) g.labels.push(t.label);
    else groups.push({ limit: t.limit, labels: [t.label] });
  }
  return groups.map(g => (g.limit ? `${g.labels.join(", ")} up to ${fmtLimit(g.limit)}` : g.labels.join(", "))).join(" · ");
}

// A file's tile: its kind in plain letters, in one quiet colour.
const KINDS: { exts: string[]; text: string }[] = [
  { exts: ["mp4", "mov", "avi", "mkv", "webm"], text: "MP4" },
  { exts: ["ppt", "pptx"], text: "PPT" },
  { exts: ["pdf"], text: "PDF" },
  { exts: ["png", "jpg", "jpeg", "gif", "webp", "svg"], text: "IMG" },
  { exts: ["zip", "rar", "7z", "tar", "gz"], text: "ZIP" },
  { exts: ["doc", "docx", "odt", "rtf", "txt"], text: "DOC" },
  { exts: ["xls", "xlsx", "csv"], text: "XLS" },
  { exts: ["mp3", "wav", "aac", "m4a", "ogg"], text: "MP3" },
];

function FileBadge({ ext }: { ext: string }) {
  const k = KINDS.find(x => x.exts.includes(ext));
  return <span className="fum-tile">{k?.text ?? (ext ? ext.slice(0, 4).toUpperCase() : <FileText size={16} />)}</span>;
}

function Spinner({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className="fum-spin" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/** An on/off row: what it does in plain words, then the switch. */
function Switch({ checked, onChange, label, hint, icon, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; hint: string; icon: React.ReactNode; disabled?: boolean;
}) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} disabled={disabled}
      className={`fum-switch${checked ? " fum-on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="fum-switch-icon" aria-hidden="true">{icon}</span>
      <span className="fum-switch-text"><b>{label}</b><span>{hint}</span></span>
      <span className="fum-track" aria-hidden="true"><i /></span>
    </button>
  );
}

/* ─── Look ────────────────────────────────────────────────────────────────── */
// Kalvi's quiet neutrals with the LMS orange kept for the few places that need
// it — the same look as the "Create folders" window (FolderBuilderDialog).
const CSS = `
  .fum-root { position: fixed; inset: 0; z-index: 70; display: flex; align-items: center; justify-content: center; padding: 24px; color: #17181b; font-family: inherit; }
  .fum-root.fum-top { z-index: 202; }
  .fum-root *, .fum-root *::before, .fum-root *::after { box-sizing: border-box; }
  .fum-back { position: fixed; inset: 0; background: rgba(23,24,27,.38); backdrop-filter: blur(2px); }
  .fum-panel { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 1140px; height: min(780px, calc(100dvh - 48px)); background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 24px 80px rgba(23,24,27,.32), 0 0 0 1px rgba(23,24,27,.06); animation: fum-pop .16s ease-out; }
  .fum-panel.fum-small { max-width: 520px; height: auto; }
  @keyframes fum-pop { from { opacity: 0; transform: translateY(-6px) scale(.985); } to { opacity: 1; transform: none; } }

  .fum-head { display: flex; align-items: flex-start; gap: 16px; padding: 20px 24px 16px; flex-shrink: 0; }
  .fum-head > div { flex: 1; min-width: 0; }
  .fum-head h2 { margin: 0; font-size: 19px; line-height: 26px; font-weight: 600; letter-spacing: -.01em; color: #17181b; overflow-wrap: anywhere; }
  .fum-head p { margin: 4px 0 0; font-size: 14px; line-height: 21px; color: #45484f; }
  .fum-head p b { font-weight: 600; color: #17181b; }
  .fum-steps { display: flex; flex-wrap: wrap; gap: 6px 20px; margin: 9px 0 0; padding: 0; list-style: none; font-size: 13.5px; line-height: 20px; color: #45484f; }
  .fum-steps li { display: flex; align-items: center; gap: 8px; }
  .fum-steps i { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; flex-shrink: 0; border-radius: 50%; background: #f2f1ee; font-style: normal; font-size: 11.5px; font-weight: 600; color: #45484f; }
  .fum-steps b { font-weight: 600; color: #17181b; }
  .fum-x { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; flex-shrink: 0; margin: -4px -6px 0 0; border: none; border-radius: 9px; background: transparent; color: #6b6f76; cursor: pointer; transition: background .1s, color .1s; }
  .fum-x:hover:not(:disabled) { background: #f2f1ee; color: #17181b; }
  .fum-x:disabled { opacity: .45; cursor: not-allowed; }

  /* Where it is saved: the page's place, then the folders opened in here. */
  .fum-where { display: flex; align-items: flex-start; gap: 12px; padding: 10px 24px; flex-shrink: 0; border-top: 1px solid #efeeea; border-bottom: 1px solid #efeeea; background: #fafaf8; }
  .fum-where-label { flex-shrink: 0; font-size: 13px; line-height: 30px; font-weight: 500; color: #6b6f76; }
  .fum-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 4px; flex: 1; min-width: 0; font-size: 14px; line-height: 30px; color: #45484f; }
  .fum-crumbs > svg { flex-shrink: 0; color: #a3a6ac; }
  .fum-crumbs > span { display: inline-block; max-width: 100%; padding: 0 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fum-crumbs > span svg { margin-right: 5px; vertical-align: -2px; color: #6b6f76; }
  .fum-crumbs > button { max-width: 280px; height: 30px; padding: 0 8px; border: none; border-radius: 7px; background: none; font: inherit; font-weight: 500; color: #17181b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; transition: background .1s; }
  .fum-crumbs > button:hover:not(:disabled) { background: #efeeea; }
  .fum-crumbs > b { display: inline-flex; align-items: center; gap: 6px; max-width: 320px; height: 30px; padding: 0 12px; border-radius: 999px; background: #fff3ea; font-weight: 600; color: #b84d08; }
  .fum-crumbs > b svg { flex-shrink: 0; }
  .fum-crumbs > b span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .fum-main { display: flex; flex: 1; min-height: 0; }

  /* Left: the files. */
  .fum-pane { display: flex; flex-direction: column; gap: 16px; flex: 1; min-width: 0; padding: 20px 24px 24px; overflow-y: auto; scrollbar-width: thin; }
  .fum-title { display: flex; align-items: center; gap: 12px; min-height: 42px; }
  .fum-title-icon { display: flex; align-items: center; justify-content: center; width: 42px; height: 42px; flex-shrink: 0; border-radius: 11px; background: #f2f1ee; color: #45484f; }
  .fum-title-text { display: flex; flex-direction: column; min-width: 0; }
  .fum-title-text h3 { display: flex; align-items: center; gap: 8px; min-width: 0; margin: 0; font-size: 18px; line-height: 24px; font-weight: 600; color: #17181b; }
  .fum-title-text h3 > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .fum-title-text p { margin: 2px 0 0; font-size: 13px; color: #6b6f76; }

  .fum-drop { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 84px; padding: 14px; border: 2px dashed #e2e0db; border-radius: 12px; text-align: center; cursor: pointer; transition: border-color .1s, background .1s; }
  .fum-drop:hover { border-color: #d3d1cb; background: #fafaf8; }
  .fum-drop.fum-big { min-height: 240px; gap: 10px; padding: 28px 20px; }
  .fum-drop.fum-on { border-color: #e8640c; background: #fff7f0; }
  .fum-drop.fum-off { cursor: default; background: #fafaf8; }
  .fum-drop-icon { display: flex; align-items: center; justify-content: center; width: 54px; height: 54px; border-radius: 50%; background: #f2f1ee; color: #45484f; }
  .fum-drop.fum-on .fum-drop-icon { background: #ffe4d0; color: #e8640c; }
  .fum-drop h4 { margin: 0; font-size: 16px; line-height: 22px; font-weight: 600; color: #17181b; }
  .fum-drop.fum-on h4 { color: #b84d08; }
  .fum-drop-line { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px; font-size: 14px; color: #45484f; }
  .fum-drop-line > svg { color: #6b6f76; }
  .fum-drop.fum-on .fum-drop-line { color: #b84d08; font-weight: 500; }
  .fum-drop.fum-on .fum-drop-line > svg { color: #e8640c; }
  .fum-drop-hint { font-size: 12.5px; line-height: 18px; color: #6b6f76; }
  .fum-drop-where { font-size: 13px; color: #6b6f76; }
  .fum-drop-where b { font-weight: 600; color: #17181b; }

  .fum-cta { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; font-size: 13.5px; color: #6b6f76; }
  .fum-newfolder { display: flex; align-items: center; gap: 8px; padding: 10px; border: 1px solid #e4e2dd; border-radius: 12px; background: #fff; }
  .fum-newfolder .fum-tile { width: 36px; height: 36px; }

  .fum-list-head { display: flex; align-items: center; gap: 8px; min-width: 0; margin: 0 0 8px; }
  .fum-list-head h4 { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 600; color: #17181b; }
  .fum-list-head > span { flex-shrink: 0; font-size: 13px; color: #8a8e95; }
  .fum-list-head .fum-btn { margin-left: auto; }
  .fum-list { margin: 0; padding: 0; list-style: none; border: 1px solid #e4e2dd; border-radius: 12px; overflow: hidden; }
  .fum-row { display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 8px 10px 8px 14px; background: #fff; }
  .fum-row + .fum-row { border-top: 1px solid #efeeea; }
  .fum-row.fum-open { cursor: pointer; transition: background .1s; }
  .fum-row.fum-open:hover { background: #f7f6f4; }
  .fum-tile { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; flex-shrink: 0; border-radius: 9px; background: #f2f1ee; color: #45484f; font-size: 10.5px; font-weight: 700; letter-spacing: .03em; }
  .fum-info { display: flex; flex-direction: column; flex: 1; min-width: 0; }
  .fum-name-line { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .fum-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 21px; font-weight: 500; color: #17181b; }
  .fum-name i { font-style: normal; font-weight: 400; color: #8a8e95; }
  .fum-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; line-height: 18px; color: #6b6f76; }
  .fum-acts { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
  .fum-rename { display: flex; align-items: center; gap: 6px; }
  .fum-rename .fum-input { height: 34px; }
  .fum-rename span { flex-shrink: 0; font-size: 14px; color: #8a8e95; }
  .fum-new { display: inline-flex; align-items: center; flex-shrink: 0; height: 19px; padding: 0 8px; border-radius: 999px; background: #fff3ea; font-size: 11px; font-weight: 600; letter-spacing: .02em; color: #b84d08; }
  .fum-new.fum-old { background: #f2f1ee; color: #6b6f76; }

  /* Right: the details. */
  .fum-side { display: flex; flex-direction: column; width: 380px; flex-shrink: 0; border-left: 1px solid #efeeea; background: #fafaf8; overflow-y: auto; scrollbar-width: thin; }
  .fum-sec { display: flex; flex-direction: column; gap: 8px; padding: 18px 20px; }
  .fum-sec + .fum-sec { border-top: 1px solid #efeeea; }
  .fum-sec h4, .fum-label { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; color: #17181b; }
  .fum-label span { font-weight: 400; color: #8a8e95; }
  .fum-label em { font-style: normal; color: #b42318; }
  .fum-hint { margin: 0; font-size: 12.5px; line-height: 18px; color: #6b6f76; }
  .fum-error { margin: 0; font-size: 12.5px; line-height: 18px; font-weight: 500; color: #b42318; }
  .fum-wait p { margin: 0; font-size: 13.5px; line-height: 20px; color: #6b6f76; }

  .fum-options { display: flex; flex-direction: column; gap: 8px; }
  .fum-opt { display: flex; align-items: flex-start; gap: 12px; width: 100%; padding: 12px 14px; border: 1px solid #e2e0db; border-radius: 12px; background: #fff; font: inherit; color: #17181b; text-align: left; cursor: pointer; transition: border-color .1s, box-shadow .1s; }
  .fum-opt:hover:not(:disabled) { border-color: #c9c7c1; }
  .fum-opt.fum-on { border-color: #e8640c; box-shadow: 0 0 0 3px rgba(232,100,12,.12); }
  .fum-opt:disabled { opacity: .5; cursor: not-allowed; }
  .fum-choice.fum-ask .fum-opt:not(.fum-on) { border-color: #e9a27a; }
  .fum-radio { display: flex; align-items: center; justify-content: center; width: 18px; height: 18px; margin-top: 8px; flex-shrink: 0; border: 1.5px solid #c9c7c1; border-radius: 50%; background: #fff; }
  .fum-opt.fum-on .fum-radio { border-color: #e8640c; }
  .fum-radio i { width: 8px; height: 8px; border-radius: 50%; background: #e8640c; }
  .fum-opt-icon { display: flex; align-items: center; justify-content: center; width: 34px; height: 34px; flex-shrink: 0; border-radius: 9px; background: #f2f1ee; color: #45484f; }
  .fum-opt-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .fum-opt-text b { font-size: 14px; line-height: 20px; font-weight: 600; overflow-wrap: anywhere; }
  .fum-opt-text span { font-size: 12.5px; line-height: 18px; color: #6b6f76; }

  .fum-note { display: flex; gap: 10px; padding: 10px 12px; border: 1px solid #e4e2dd; border-radius: 10px; background: #fff; font-size: 13px; line-height: 19px; color: #45484f; }
  .fum-note > svg { flex-shrink: 0; margin-top: 2px; color: #6b6f76; }
  .fum-note span svg, .fum-crumbs > span svg { display: inline-block; vertical-align: -2px; }
  .fum-more { display: inline-flex; align-items: center; gap: 8px; align-self: flex-start; height: 34px; padding: 0 10px; margin-left: -10px; border: none; border-radius: 8px; background: none; font: inherit; font-size: 14px; font-weight: 500; color: #17181b; white-space: nowrap; cursor: pointer; }
  .fum-more:hover:not(:disabled) { background: #efeeea; }
  .fum-more:disabled { opacity: .45; cursor: not-allowed; }
  .fum-more span { font-weight: 400; color: #8a8e95; }
  .fum-more:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(232,100,12,.28); }

  .fum-input { height: 40px; width: 100%; min-width: 0; padding: 0 12px; border: 1px solid #e2e0db; border-radius: 8px; background: #fff; font: inherit; font-size: 14px; color: #17181b; outline: none; transition: border-color .1s, box-shadow .1s; }
  .fum-input::placeholder { color: #8a8e95; }
  .fum-input:focus { border-color: #e8640c; box-shadow: 0 0 0 3px rgba(232,100,12,.15); }
  .fum-input:disabled { background: #fafaf8; color: #6b6f76; }
  .fum-input.fum-bad { border-color: #b42318; }
  .fum-input.fum-bad:focus { box-shadow: 0 0 0 3px rgba(180,35,24,.14); }
  .fum-editor { border: 1px solid #e2e0db; border-radius: 8px; background: #fff; overflow: hidden; transition: border-color .1s, box-shadow .1s; }
  .fum-editor:focus-within { border-color: #e8640c; box-shadow: 0 0 0 3px rgba(232,100,12,.15); }

  .fum-switch { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 12px; border: 1px solid #e4e2dd; border-radius: 10px; background: #fff; font: inherit; color: #17181b; text-align: left; cursor: pointer; transition: border-color .1s; }
  .fum-switch:hover:not(:disabled) { border-color: #c9c7c1; }
  .fum-switch:disabled { opacity: .5; cursor: not-allowed; }
  .fum-switch-icon { display: flex; flex-shrink: 0; color: #6b6f76; }
  .fum-switch-text { display: flex; flex-direction: column; flex: 1; min-width: 0; }
  .fum-switch-text b { font-size: 14px; line-height: 20px; font-weight: 500; }
  .fum-switch-text span { font-size: 12.5px; line-height: 18px; color: #6b6f76; }
  .fum-track { position: relative; width: 36px; height: 20px; flex-shrink: 0; border-radius: 99px; background: #d6d4ce; transition: background .15s; }
  .fum-track i { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform .15s; }
  .fum-switch.fum-on .fum-track { background: #e8640c; }
  .fum-switch.fum-on .fum-track i { transform: translateX(16px); }

  .fum-foot { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 10px; padding: 14px 24px; flex-shrink: 0; border-top: 1px solid #efeeea; background: #fafaf8; }
  .fum-sum { margin-right: auto; min-width: 0; font-size: 14px; color: #6b6f76; overflow-wrap: anywhere; }
  .fum-sum b { font-weight: 600; color: #17181b; }
  .fum-foot .fum-left { margin-right: auto; }

  .fum-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 14px; flex-shrink: 0; border: 1px solid #e2e0db; border-radius: 8px; background: #fff; font: inherit; font-size: 14px; font-weight: 500; color: #17181b; white-space: nowrap; cursor: pointer; user-select: none; transition: background .1s, border-color .1s, color .1s; }
  .fum-btn:hover:not(:disabled) { background: #f7f6f4; border-color: #d3d1cb; }
  .fum-btn:disabled { opacity: .45; cursor: not-allowed; }
  .fum-btn:focus-visible, .fum-x:focus-visible, .fum-crumbs > button:focus-visible, .fum-opt:focus-visible, .fum-switch:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(232,100,12,.28); }
  .fum-btn.fum-tall { height: 40px; }
  .fum-btn.fum-lg { height: 40px; padding: 0 18px; }
  .fum-btn.fum-sm { height: 32px; padding: 0 10px; font-size: 13px; }
  .fum-btn.fum-primary { border-color: #e8640c; background: #e8640c; font-weight: 600; color: #fff; }
  .fum-btn.fum-primary:hover:not(:disabled) { border-color: #cf570a; background: #cf570a; }
  .fum-btn.fum-danger { color: #b42318; }
  .fum-btn.fum-danger:hover:not(:disabled) { background: #fdf0ee; border-color: rgba(180,35,24,.35); }
  .fum-btn.fum-danger-solid { border-color: #b42318; background: #b42318; font-weight: 600; color: #fff; }
  .fum-btn.fum-danger-solid:hover:not(:disabled) { border-color: #96190f; background: #96190f; }
  .fum-btn.fum-icon { width: 32px; height: 32px; padding: 0; border-color: transparent; background: transparent; color: #6b6f76; }
  .fum-btn.fum-icon:hover:not(:disabled) { background: #f2f1ee; border-color: transparent; color: #17181b; }
  .fum-btn.fum-icon.fum-bin:hover:not(:disabled) { background: #fdf0ee; color: #b42318; }

  .fum-busy { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 24px; background: rgba(255,255,255,.96); text-align: center; }
  .fum-busy > svg { color: #e8640c; }
  .fum-busy > svg.fum-ok { color: #15803d; }
  .fum-busy h3 { margin: 8px 0 0; font-size: 15px; font-weight: 600; color: #17181b; overflow-wrap: anywhere; }
  .fum-busy p { margin: 0; font-size: 13.5px; color: #6b6f76; }
  .fum-prog { width: 100%; max-width: 420px; margin-top: 14px; text-align: left; }
  .fum-prog-top { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; color: #45484f; }
  .fum-prog-top span:last-child { color: #6b6f76; font-variant-numeric: tabular-nums; }
  .fum-bar { height: 6px; margin-top: 6px; border-radius: 99px; background: #f2f1ee; overflow: hidden; }
  .fum-bar i { display: block; height: 100%; border-radius: 99px; background: #e8640c; transition: width .3s; }
  .fum-bar.fum-done i { background: #15803d; }
  .fum-spin { animation: fum-spin .8s linear infinite; }
  @keyframes fum-spin { to { transform: rotate(360deg); } }

  .fum-toast { position: absolute; left: 50%; bottom: 84px; z-index: 6; display: flex; align-items: center; gap: 9px; width: max-content; max-width: calc(100% - 32px); padding: 10px 14px; border-radius: 10px; background: #17181b; font-size: 13.5px; line-height: 19px; color: #fff; box-shadow: 0 10px 30px rgba(23,24,27,.25); transform: translateX(-50%); animation: fum-pop .16s ease-out; }
  .fum-toast svg { flex-shrink: 0; color: #4ade80; }
  .fum-toast.fum-bad svg { color: #fca5a5; }

  /* No room for two columns: the details follow the files. */
  @media (max-width: 900px) {
    .fum-main { flex-direction: column; overflow-y: auto; }
    .fum-pane { flex: none; overflow: visible; }
    .fum-side { width: auto; border-left: none; border-top: 1px solid #efeeea; overflow: visible; }
  }
  @media (max-width: 600px) {
    .fum-root { padding: 0; }
    .fum-panel:not(.fum-small) { height: 100dvh; max-width: none; border-radius: 0; }
    .fum-root.fum-top { padding: 12px; }
    .fum-head, .fum-where, .fum-pane, .fum-foot, .fum-sec { padding-left: 14px; padding-right: 14px; }
    .fum-steps { gap: 4px 14px; font-size: 13px; }
    .fum-crumbs > .fum-far { display: none; }
    .fum-sum { flex-basis: 100%; }
    .fum-toast { bottom: 128px; }
    .fum-list-head { flex-wrap: wrap; }
  }
`;

/* ─── Props ───────────────────────────────────────────────────────────────── */
export interface UploadOptions {
  showToStudent: boolean;
  allowDownload: boolean;
  createdAt: string;
  parentGroupId?: string;
  groupName?: string;
  groupDescription?: string;
  outerGroupId?: string;
}

export interface FileUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (files: File[], groupName: string, description: string, targetPath: string[], onProgress: (pct: number) => void, options?: UploadOptions) => Promise<void>;
  onCreateFolder: (name: string, parentPath: string[], options?: { createdAt: string; parentGroupId?: string; groupName?: string; groupDescription?: string }) => Promise<void>;
  currentFolderPath?: string[];
  parentGroupId?: string;
  onSuccess?: () => void;

  // When the modal is opened via "Add files to this group", parentGroupName
  // carries the existing group's display name so the path line can show the
  // group, and so newly-uploaded files can be stamped with the SAME groupName
  // as the rest of the group.
  parentGroupName?: string;
  isLoading?: boolean;
  hierarchyInfo?: HierarchyInfo;
  onNavigateTo?: (nodeId: string) => void;
  editMode?: boolean;
  initialFileName?: string;
  initialDescription?: string;
  initialShowToStudent?: boolean;
  initialAllowDownload?: boolean;
  // ── Existing-content seeding for edit mode ───────────────────────────────
  // initialFiles: flat list of files that already exist on the server.
  //   `path` is the parent folder path (relative to the modal root); omit for root.
  // initialFolders: flat list of folders that already exist on the server,
  //   reconstructed into a nested tree on open.
  // onDeleteFile: fired when the user removes an existing file row.
  initialFiles?: Array<{ name: string; size?: string | number; path?: string[] }>;
  initialFolders?: Array<{ name: string; path: string[] }>;
  onDeleteFile?: (name: string, path: string[]) => void;
  // Mirrors onDeleteFile but for existing folders. The parent queues the
  // deletion and processes it on Save Changes — the server-side deleteFolder
  // call cascades to all files/subfolders inside it.
  onDeleteFolder?: (name: string, path: string[]) => void;
  /**
   * Course Setup config keys this course enabled — e.g. `["ppt", "pdf"]`.
   * Drives the accepted types, the browse dialog's filter and the drag & drop
   * validation, so a type the course didn't enable cannot be added by any
   * route. Omitted (legacy course with no saved config) → LEGACY_ALLOWED_TYPES.
   */
  allowedTypes?: string[];
  /**
   * Per-type "Max file size" from Course Setup, in MB — e.g. `{ ppt: 2, pdf: 3 }`.
   * A file over its own type's ceiling is rejected before it can be queued, so
   * the limit holds for drag & drop the same as for browsing. Types absent from
   * the map are unlimited.
   */
  maxSizeByType?: MaxSizeByType;
  /**
   * Where the window saves, before any folder: course › module › … › tab ›
   * element. A target group and the page's folders (currentFolderPath) follow
   * it in the "Saving in" line.
   */
  placeTrail?: string[];
  /** What an edit is of: sets the window's title and the name's label. */
  editKind?: "file" | "folder" | "group";
}

/* ═══════════════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════════════ */
export const FileUploadModal: React.FC<FileUploadModalProps> = ({
  isOpen, onClose, onSubmit, onCreateFolder,
  currentFolderPath = [], parentGroupId, parentGroupName,
  isLoading = false,
  editMode = false,
  initialFileName, initialDescription,
  initialShowToStudent, initialAllowDownload,
  initialFiles, initialFolders, onDeleteFile, onDeleteFolder, onSuccess,
  allowedTypes, maxSizeByType,
  placeTrail, editKind,
}) => {

  // The single gate every entry route checks: the <input accept>, the browse
  // dialog and the drop handler all read from this, so there's no way in for a
  // type the course didn't enable.
  // Presence, not length: an empty array means "this course enabled no file
  // types", which must accept nothing. Only an omitted prop is a legacy caller
  // with no config to go on.
  const allowedRules = useMemo(
    () => buildAllowedRules(allowedTypes ?? LEGACY_ALLOWED_TYPES, maxSizeByType),
    [allowedTypes, maxSizeByType]
  );

  const [fileName, setFileName] = useState("");
  const [fileDescription, setFileDescription] = useState("");
  const [nameError, setNameError] = useState("");
  const [isDragOver, setIsDragOver] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [sessionFolders, setSessionFolders] = useState<SessionFolder[]>([]);
  const [selectedFolderPath, setSelectedFolderPath] = useState<string[]>([]);
  const [showFolderInput, setShowFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderError, setFolderError] = useState("");
  const [renamingFolder, setRenamingFolder] = useState<{ name: string; value: string } | null>(null);
  const [assignedFiles, setAssignedFiles] = useState<AssignedFile[]>([]);
  const [showCloseWarning, setShowCloseWarning] = useState(false);
  const [modalToast, setModalToast] = useState<ModalToast | null>(null);
  const [showToStudent, setShowToStudent] = useState(true);
  const [allowDownload, setAllowDownload] = useState(false);
  const [progressStep, setProgressStep] = useState("");
  const [creationDone, setCreationDone] = useState(false);
  // Several new things at once: together as one group, or each on its own.
  // Nothing is picked for the trainer — Upload waits until they answer.
  const [arrange, setArrange] = useState<Arrange | null>(null);
  const [arrangeError, setArrangeError] = useState(false);
  // The description's editor (with its big toolbar) opens on request.
  const [descOpen, setDescOpen] = useState(false);
  // Saved items removed in this edit (deleted on Save changes).
  const [removedSaved, setRemovedSaved] = useState(0);
  // Pending remove awaiting Yes/No confirmation. Captures everything needed
  // to perform the removal on Yes — id for files, path+name for folders, plus
  // an isExisting flag so the parent is only notified for server-side items.
  const [confirmRemove, setConfirmRemove] = useState<
    | { kind: "file"; id: string; name: string; path: string[]; isExisting: boolean }
    | { kind: "folder"; name: string; path: string[]; isExisting: boolean }
    | null
  >(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const arrangeRef = useRef<HTMLDivElement>(null);
  const dragDepth = useRef(0);
  // The name the window filled in from the first file; it follows the first
  // file until the trainer types a name of their own.
  const autoNameRef = useRef("");
  const escRef = useRef<() => void>(() => { });

  const showModalToast = useCallback((msg: string, ok: boolean) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setModalToast({ msg, ok });
    // A problem stays long enough to be read
    toastTimer.current = setTimeout(() => setModalToast(null), ok ? 3200 : Math.max(5000, msg.length * 75));
  }, []);

  const hasWork = editMode ? !!fileName.trim() : (assignedFiles.length > 0 || sessionFolders.length > 0);
  const hasFolders = sessionFolders.length > 0;
  const busy = isSubmitting || isLoading;
  const newFileCount = assignedFiles.filter(af => !af.isExisting).length;
  const newFolderCount = collectAllFolderPaths(sessionFolders, []).length;

  // What an edit can really save. A folder or a group keeps only its name (the
  // server stores no description for them); their description and settings
  // used to be shown and then quietly dropped. In both, the student settings
  // go with the files added now. Editing one file, a file added is its new
  // version.
  const singleFileEdit = editMode && editKind === "file";
  const holderEdit = editMode && (editKind === "folder" || editKind === "group");
  // Several new things at once → the trainer says how they show.
  const several = !editMode && (hasFolders || assignedFiles.length > 1);
  const separate = several && arrange === "separate";

  const lvFolders = getFoldersAtPath(sessionFolders, selectedFolderPath);
  const lvFiles = assignedFiles.filter(af => af.targetPath.join("/") === selectedFolderPath.join("/"));
  const isEmpty = lvFolders.length === 0 && lvFiles.length === 0;

  /* Esc: closes what is on top — a question first, then the window. */
  useEffect(() => {
    if (!isOpen) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") escRef.current(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [isOpen]);

  /* The page behind does not scroll while the window is open. */
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [isOpen]);

  /* Reset / seed */
  useEffect(() => {
    if (!isOpen) {
      setFileName(""); setFileDescription(""); setNameError("");
      setIsDragOver(false); setIsSubmitting(false); setUploadProgress(0);
      setSessionFolders([]); setSelectedFolderPath([]);
      setShowFolderInput(false); setNewFolderName(""); setFolderError(""); setRenamingFolder(null);
      setAssignedFiles([]); setShowCloseWarning(false); setModalToast(null);
      setShowToStudent(true); setAllowDownload(false);
      setProgressStep(""); setCreationDone(false);
      setConfirmRemove(null);
      setArrange(null); setArrangeError(false); setRemovedSaved(0); setDescOpen(false);
      dragDepth.current = 0;
      autoNameRef.current = "";
      if (toastTimer.current) clearTimeout(toastTimer.current);
    } else if (editMode) {
      if (initialFileName !== undefined) setFileName(initialFileName);
      if (initialDescription !== undefined) setFileDescription(initialDescription);
      if (initialShowToStudent !== undefined) setShowToStudent(initialShowToStudent);
      if (initialAllowDownload !== undefined) setAllowDownload(initialAllowDownload);

      // ── Always pre-populate the explorer with existing data ─────────────────
      // The explorer mirrors what the user would see after a fresh upload —
      // folder rows for every existing folder, file rows for every existing file,
      // regardless of whether the resource is a single file or a group.

      // Rebuild SessionFolder tree from the flat [{name,path}] list.
      // Sort by path depth ascending so each parent exists before its child.
      // Every seeded folder is flagged `isExisting:true` so the submit loop
      // doesn't try to recreate it on the server.
      if (initialFolders && initialFolders.length) {
        const sorted = [...initialFolders].sort((a, b) => a.path.length - b.path.length);
        const insert = (nodes: SessionFolder[], pl: string[], name: string): SessionFolder[] => {
          if (!pl.length) {
            if (nodes.find(n => n.name === name)) return nodes;
            return [...nodes, { name, children: [], isExisting: true }];
          }
          return nodes.map(n =>
            n.name === pl[0] ? { ...n, children: insert(n.children, pl.slice(1), name) } : n
          );
        };
        let tree: SessionFolder[] = [];
        for (const f of sorted) tree = insert(tree, f.path, f.name);
        setSessionFolders(tree);
      }

      // Seed assignedFiles from initialFiles with isExisting=true.
      // We construct a placeholder File (no bytes) and override `size` so the
      // row's size display still works.
      if (initialFiles && initialFiles.length) {
        const seeded: AssignedFile[] = initialFiles.map((f, i) => {
          const placeholder = new File([], f.name);
          const numericSize =
            f.size === undefined
              ? 0
              : typeof f.size === "string"
                ? parseInt(f.size, 10) || 0
                : f.size;
          if (numericSize > 0) {
            try { Object.defineProperty(placeholder, "size", { value: numericSize, configurable: true }); } catch { }
          }
          return {
            id: `existing-${i}-${Date.now()}-${Math.random()}`,
            file: placeholder,
            targetPath: f.path ?? [],
            displayName: f.name,
            isEditingName: false,
            editNameValue: f.name,
            isExisting: true,
          };
        });
        setAssignedFiles(seeded);
      }
    }
  }, [isOpen]);

  /* The name, filled in from the first file. An edit keeps its own name (and
     takes the first file's only when it has none, as before); a new upload's
     name follows the first file until the trainer types one of their own, so
     removing that file does not leave its name behind. */
  useEffect(() => {
    const first = assignedFiles[0]?.file.name ?? "";
    const base = first.includes(".") ? first.slice(0, first.lastIndexOf(".")) : first;
    if (editMode) {
      if (assignedFiles.length >= 1 && !hasFolders && !fileName) setFileName(base);
      return;
    }
    if (hasFolders) return;
    if (fileName === "" || fileName === autoNameRef.current) {
      autoNameRef.current = base;
      if (fileName !== base) setFileName(base);
    }
  }, [assignedFiles, hasFolders, editMode]);

  /* Focus the new folder's name box */
  useEffect(() => {
    if (showFolderInput) setTimeout(() => folderInputRef.current?.focus(), 60);
  }, [showFolderInput]);

  /* Folder management */
  const addFolderToSession = useCallback((name: string, atPath: string[]) => {
    setSessionFolders(prev => {
      const insert = (nodes: SessionFolder[], pl: string[]): SessionFolder[] => {
        if (!pl.length) {
          if (nodes.find(n => n.name === name)) return nodes;
          return [...nodes, { name, children: [] }];
        }
        return nodes.map(n => n.name === pl[0] ? { ...n, children: insert(n.children, pl.slice(1)) } : n);
      };
      return insert(prev, atPath);
    });
  }, []);

  const renameFolderAtPath = useCallback((atPath: string[], oldName: string, newName: string) => {
    setSessionFolders(prev => {
      const rename = (nodes: SessionFolder[], pl: string[]): SessionFolder[] => {
        if (!pl.length) return nodes.map(n => n.name === oldName ? { ...n, name: newName } : n);
        return nodes.map(n => n.name === pl[0] ? { ...n, children: rename(n.children, pl.slice(1)) } : n);
      };
      return rename(prev, atPath);
    });
    // The files inside move with their folder. (They used to keep the old
    // name in their path, dropped out of sight, and their upload failed with
    // "Folder not found".)
    const from = [...atPath, oldName].join("/");
    setAssignedFiles(prev => prev.map(af => {
      const p = af.targetPath.join("/");
      if (p !== from && !p.startsWith(from + "/")) return af;
      const tp = [...af.targetPath];
      tp[atPath.length] = newName;
      return { ...af, targetPath: tp };
    }));
  }, []);

  const deleteFolderAtPath = useCallback((atPath: string[], name: string) => {
    setSessionFolders(prev => {
      const del = (nodes: SessionFolder[], pl: string[]): SessionFolder[] => {
        if (!pl.length) return nodes.filter(n => n.name !== name);
        return nodes.map(n => n.name === pl[0] ? { ...n, children: del(n.children, pl.slice(1)) } : n);
      };
      return del(prev, atPath);
    });
    const fp = [...atPath, name].join("/");
    setAssignedFiles(prev => prev.filter(af => {
      const p = af.targetPath.join("/");
      return p !== fp && !p.startsWith(fp + "/");
    }));
  }, []);

  const addFiles = useCallback(async (incoming: File[]) => {
    const snap = [...selectedFolderPath];
    const { allowed: rightKind, blockedMessage } = partitionFiles(incoming, allowedRules);
    const { whole: allowed, message: cutShort } = await leaveOutCutShort(rightKind);
    const left = [blockedMessage, cutShort].filter(Boolean).join(" · ");
    if (left) showModalToast(left, false);
    if (!allowed.length) return;
    // Editing one file: only one new version — a second pick takes the place of
    // the first. (The page used only the first of several and dropped the rest.)
    if (singleFileEdit) {
      const f = allowed[0];
      setAssignedFiles(prev => [...prev.filter(af => af.isExisting), {
        id: `af-${Date.now()}-${Math.random()}`,
        file: f, targetPath: snap,
        displayName: f.name, isEditingName: false, editNameValue: f.name,
      }]);
      if (allowed.length > 1) showModalToast("Only one file can be the new version, so the first one was kept.", false);
      return;
    }
    setAssignedFiles(prev => {
      const existing = new Set(prev.map(af => af.targetPath.join("/") + "::" + af.file.name + af.file.size));
      return [...prev, ...allowed
        .filter(f => !existing.has(snap.join("/") + "::" + f.name + f.size))
        .map(f => ({
          id: `af-${Date.now()}-${Math.random()}`,
          file: f, targetPath: snap,
          displayName: f.name, isEditingName: false, editNameValue: f.name,
        }))];
    });
  }, [selectedFolderPath, showModalToast, allowedRules, singleFileEdit]);

  // A file's name is edited without its extension, which stays as it is.
  const startEdit = (id: string) => setAssignedFiles(prev => prev.map(af => af.id === id
    ? { ...af, isEditingName: true, editNameValue: withoutExt(af.displayName, realExt(af.file.name)) }
    : af));
  const updateEdit = (id: string, v: string) => setAssignedFiles(prev => prev.map(af => af.id === id ? { ...af, editNameValue: v } : af));
  const commitEdit = (id: string) => setAssignedFiles(prev => prev.map(af => {
    if (af.id !== id || !af.isEditingName) return af;
    const ext = realExt(af.file.name);
    const base = withoutExt(af.editNameValue.trim(), ext).trim();
    return { ...af, isEditingName: false, displayName: base ? base + ext : af.displayName };
  }));
  const cancelEdit = (id: string) => setAssignedFiles(prev => prev.map(af => af.id === id ? { ...af, isEditingName: false } : af));
  const removeFile = (id: string) => setAssignedFiles(prev => prev.filter(af => af.id !== id));

  // A new file goes at once (it is only in this window). Saved items, and new
  // folders with something in them, ask first.
  const askRemoveFile = (af: AssignedFile) => {
    if (busy) return;
    if (!af.isExisting) { removeFile(af.id); return; }
    setConfirmRemove({ kind: "file", id: af.id, name: af.displayName, path: af.targetPath, isExisting: true });
  };
  const filesUnder = (path: string[]) => {
    const p = path.join("/");
    return assignedFiles.filter(af => { const t = af.targetPath.join("/"); return t === p || t.startsWith(p + "/"); }).length;
  };
  const askRemoveFolder = (folder: SessionFolder) => {
    if (busy) return;
    if (!folder.isExisting && folder.children.length === 0 && filesUnder([...selectedFolderPath, folder.name]) === 0) {
      deleteFolderAtPath(selectedFolderPath, folder.name);
      return;
    }
    setConfirmRemove({ kind: "folder", name: folder.name, path: selectedFolderPath, isExisting: !!folder.isExisting });
  };

  // Runs the actual removal after the user confirms. For files: updates
  // assignedFiles + notifies parent for existing ones. For folders:
  // cascade-removes the SessionFolder subtree + nested files from local state,
  // then notifies parent for existing ones. Parent queues the deletion and
  // only persists it when Save Changes is clicked.
  const performConfirmedRemoval = () => {
    if (!confirmRemove) return;
    if (confirmRemove.kind === "file") {
      removeFile(confirmRemove.id);
      if (confirmRemove.isExisting && onDeleteFile) {
        onDeleteFile(confirmRemove.name, confirmRemove.path);
      }
    } else {
      deleteFolderAtPath(confirmRemove.path, confirmRemove.name);
      if (confirmRemove.isExisting && onDeleteFolder) {
        onDeleteFolder(confirmRemove.name, confirmRemove.path);
      }
      showModalToast(`"${confirmRemove.name}" removed`, true);
    }
    if (confirmRemove.isExisting) setRemovedSaved(n => n + 1);
    setConfirmRemove(null);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(e.target.files || []));
    e.target.value = "";
  };

  /* Files dropped anywhere on the window go to the open folder. */
  const noTypes = allowedRules.chips.length === 0;
  const isFileDrag = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
  const onDragEnter = (e: React.DragEvent) => {
    if (!isFileDrag(e) || busy) return;
    e.preventDefault();
    dragDepth.current += 1;
    setIsDragOver(true);
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!isFileDrag(e) || busy) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = noTypes ? "none" : "copy";
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (!isFileDrag(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setIsDragOver(false);
  };
  const onDrop = (e: React.DragEvent) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setIsDragOver(false);
    if (busy || noTypes) return;
    addFiles(Array.from(e.dataTransfer.files));
  };

  const closeFolderInput = () => { setShowFolderInput(false); setNewFolderName(""); setFolderError(""); };

  const badFolderName = (name: string, except?: string) => {
    if (/[\\/]/.test(name)) return "A folder name can't have / or \\ in it.";
    if (lvFolders.some(f => f.name !== except && f.name.toLowerCase() === name.toLowerCase())) return `There is already a folder named "${name}" here.`;
    return "";
  };

  const handleCreateFolder = () => {
    const name = newFolderName.trim();
    if (!name) return;
    const bad = badFolderName(name);
    if (bad) { setFolderError(bad); return; }
    addFolderToSession(name, selectedFolderPath);
    closeFolderInput();
    showModalToast(`Folder "${name}" added — open it to put files inside`, true);
  };

  const commitFolderRename = () => {
    if (!renamingFolder) return;
    const { name, value } = renamingFolder;
    const next = value.trim();
    setRenamingFolder(null);
    if (!next || next === name) return;
    const bad = badFolderName(next, name);
    if (bad) { showModalToast(bad, false); return; }
    renameFolderAtPath(selectedFolderPath, name, next);
  };

  const navigateInto = (name: string) => {
    closeFolderInput(); setRenamingFolder(null);
    setSelectedFolderPath(prev => [...prev, name]);
  };
  const navigateTo = (i: number) => {
    closeFolderInput(); setRenamingFolder(null);
    setSelectedFolderPath(prev => i < 0 ? [] : prev.slice(0, i + 1));
  };

  const pickArrange = (value: Arrange) => {
    setArrange(value);
    setArrangeError(false);
    // A group needs a name: put the cursor there, ready to type over.
    if (value === "group") setTimeout(() => { nameInputRef.current?.focus(); nameInputRef.current?.select(); }, 30);
  };

  // An edit asks before closing only when something changed.
  const plainText = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
  const editChanged = editMode && (
    newFileCount > 0 || newFolderCount > 0 || removedSaved > 0
    || fileName.trim() !== (initialFileName ?? "").trim()
    || (!holderEdit && (
      plainText(fileDescription) !== plainText(initialDescription ?? "")
      || showToStudent !== (initialShowToStudent ?? true)
      || allowDownload !== (initialAllowDownload ?? false)
    ))
  );

  const handleClose = () => {
    if (isSubmitting) return;
    const hasPending = editMode ? editChanged : (assignedFiles.length > 0 || sessionFolders.length > 0);
    hasPending ? setShowCloseWarning(true) : onClose();
  };
  const handleForceClose = () => { setShowCloseWarning(false); onClose(); };

  const handleSubmit = async () => {
    if (busy) return;
    if (!editMode && !assignedFiles.length && !hasFolders) return;

    // Several new things: Upload waits until the trainer says how they show.
    if (several && !arrange) {
      setArrangeError(true);
      arrangeRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      showModalToast("First choose how these show to students", false);
      return;
    }

    // Separate files keep their own names; everything else needs one.
    if (!separate && !fileName.trim()) {
      const msg = editMode ? "Name is required." : (several ? "Group name required." : "File name required.");
      setNameError(msg);
      // The name sits in the details column, which may be scrolled away —
      // bring it back, put the cursor in it, and say why.
      nameInputRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      nameInputRef.current?.focus({ preventScroll: true });
      showModalToast(several ? "Enter a group name for these files to upload them" : msg, false);
      return;
    }

    setNameError("");
    setArrangeError(false);
    setIsSubmitting(true);
    setUploadProgress(0);
    setProgressStep("Starting…");
    setCreationDone(false);

    try {
    // Metadata-only / pure-deletion / pure-rename path for edit mode.
    // Trigger when there's nothing NEW to upload (seeded existing entries don't
    // count). This still calls onSubmit so the parent can process pending
    // deletions and persist metadata changes (name/description/visibility).
    const hasNewFiles = assignedFiles.some(af => !af.isExisting);
    const hasNewFolders = collectAllFolderPaths(sessionFolders, []).length > 0;
    if (editMode && !hasNewFiles && !hasNewFolders) {
      setProgressStep("Saving…");
      const metaOpts: UploadOptions = { showToStudent, allowDownload, createdAt: new Date().toISOString() };
      await onSubmit([], fileName.trim(), fileDescription.trim(), [...currentFolderPath], () => { }, metaOpts);
      setUploadProgress(100); setProgressStep("All done!"); setCreationDone(true);
      setTimeout(() => { setIsSubmitting(false); if (onSuccess) onSuccess(); else onClose(); }, 500);
      return;
    }

    // "Separately": no group name goes out, so the page neither groups nor
    // renames the files — each keeps the name shown in its row.
    const capturedGroupName = separate ? "" : fileName.trim();
    // A folder or group edit shows no description, so none goes with its new files.
    const capturedDescription = holderEdit ? "" : fileDescription.trim();
    const capturedBasePath = [...currentFolderPath];
    const capturedFolderPaths = collectAllFolderPaths(sessionFolders, []);

    const pathGroupMap = new Map<string, { path: string[]; files: File[] }>();
    // Only NEW files are uploaded. Existing (seeded) rows are placeholder File
    // objects with no real bytes — they represent server-side files that are
    // already saved and must not be re-uploaded.
    assignedFiles.filter(af => !af.isExisting).forEach(af => {
      const key = af.targetPath.join("/") || "__root__";
      if (!pathGroupMap.has(key)) pathGroupMap.set(key, { path: af.targetPath, files: [] });
      const rawName = af.displayName.trim() || af.file.name;
      const origExt = af.file.name.includes(".") ? "." + af.file.name.split(".").pop() : "";
      // A dot inside the name ("1.ModifiedBinarySearch") is not an extension —
      // only skip appending when the name already ends with the real one.
      const finalName = origExt && !rawName.toLowerCase().endsWith(origExt.toLowerCase()) ? rawName + origExt : rawName;
      const outFile = finalName !== af.file.name ? new window.File([af.file], finalName, { type: af.file.type }) : af.file;
      pathGroupMap.get(key)!.files.push(outFile);
    });
    const capturedFileGroups = Array.from(pathGroupMap.values());

    const validParentGroupId = typeof parentGroupId === "string" && parentGroupId.length > 0 ? parentGroupId : undefined;
    const isAddingToExisting = !!validParentGroupId;
    // Grouped only when the trainer chose "Together". An edit adds its new files
    // where it is — into the folder being edited, or straight into the group
    // being edited — never into a new group. (It used to wrap them in a new
    // group named after the folder or group, because the saved files counted.)
    const isGroupScenario = !editMode && !separate && (hasFolders || assignedFiles.length > 1);
    // When multiple files/folders are added to an existing group as a group, they
    // become a NEW sub-group instead of going straight into the parent group.
    const isSubGroupScenario = isAddingToExisting && isGroupScenario && !!capturedGroupName;
    const effectiveGroupId = isSubGroupScenario
      ? crypto.randomUUID()
      : (validParentGroupId ?? (isGroupScenario && capturedGroupName ? crypto.randomUUID() : undefined));

    // groupName resolution:
    //   - isSubGroupScenario: the user-typed name becomes the sub-group name.
    //   - isAddingToExisting (one file, or "Straight into" the group): stamp the
    //     EXISTING group's name so the new files share the group's groupName.
    //   - new group scenario: use the user-typed name as the new group's name.
    //   - standalone (one file, or "Separately"): no groupName.
    const uploadOptions: UploadOptions = {
      showToStudent, allowDownload,
      createdAt: new Date().toISOString(),
      parentGroupId: effectiveGroupId,
      groupName: isSubGroupScenario
        ? capturedGroupName
        : (isAddingToExisting
          ? (parentGroupName || undefined)
          : (isGroupScenario ? (capturedGroupName || undefined) : undefined)),
      groupDescription: isSubGroupScenario
        ? (capturedDescription || undefined)
        : (isAddingToExisting || !isGroupScenario ? undefined : capturedDescription || undefined),
      outerGroupId: isSubGroupScenario ? validParentGroupId : undefined,
    };

    // The name the page gets with each upload. A folder edit sends the folder's
    // OLD name while things go up — the page renames the folder with this name,
    // and renaming first left the uploads aiming at a folder that was gone — and
    // the new name follows in one last call below. Other edits send their name.
    const nameChanged = fileName.trim() !== (initialFileName ?? "").trim();
    // A new version of another type takes the name without the old type:
    // "notes.pdf" replaced by a .pptx becomes "notes.pptx", not "notes.pdf.pptx".
    const extOf = (n: string) => n.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] ?? "";
    const oldExt = extOf((initialFileName ?? "").trim());
    const newVersion = singleFileEdit ? capturedFileGroups[0]?.files[0] : undefined;
    const typedName = fileName.trim();
    const fileEditName = newVersion && oldExt && extOf(newVersion.name).toLowerCase() !== oldExt.toLowerCase()
      && typedName.toLowerCase().endsWith(oldExt.toLowerCase())
      ? typedName.slice(0, -oldExt.length) : typedName;
    const editName = editKind === "file" ? fileEditName : editKind ? typedName : (hasFolders ? "" : capturedGroupName);
    const uploadNameArg = editMode
      ? (editKind === "folder" ? (initialFileName ?? fileName).trim() : editName)
      : (hasFolders ? "" : capturedGroupName);

    const totalTasks = capturedFolderPaths.length + capturedFileGroups.length;
    let completedTasks = 0;
    const finishTask = (label: string) => {
      completedTasks++;
      setUploadProgress(totalTasks > 0 ? Math.min(Math.round((completedTasks / totalTasks) * 100), 99) : 99);
      setProgressStep(label);
    };

    for (const relPath of capturedFolderPaths) {
      const fn = relPath[relPath.length - 1];
      setProgressStep(`Creating "${fn}"…`);
      const isTop = relPath.length === 1;
      await onCreateFolder(fn, [...capturedBasePath, ...relPath.slice(0, -1)], {
        createdAt: uploadOptions.createdAt,
        parentGroupId: isTop ? effectiveGroupId : undefined,
        groupName: isTop ? uploadOptions.groupName : undefined,
        groupDescription: isTop ? uploadOptions.groupDescription : undefined,
      });
      finishTask(`"${fn}" created`);
    }

    for (const { path, files } of capturedFileGroups) {
      const label = files.length === 1 ? `Uploading "${files[0].name}"…` : `Uploading ${files.length} files…`;
      setProgressStep(label);
      const filesAtRoot = path.length === 0;
      const perFileOpts: UploadOptions = {
        ...uploadOptions,
        parentGroupId: filesAtRoot ? uploadOptions.parentGroupId : undefined,
        groupName: filesAtRoot ? uploadOptions.groupName : undefined,
        groupDescription: filesAtRoot ? uploadOptions.groupDescription : undefined,
      };
      // The bar moves while the bytes go up, not only after each request.
      const before = completedTasks;
      const onRequestProgress = (pct: number) => setUploadProgress(
        Math.min(99, Math.round(((before + Math.max(0, Math.min(100, pct)) / 100) / Math.max(1, totalTasks)) * 100))
      );
      await onSubmit(files, uploadNameArg, capturedDescription,
        [...capturedBasePath, ...path], onRequestProgress, perFileOpts);
      finishTask(files.length === 1 ? `"${files[0].name}" uploaded` : `${files.length} files uploaded`);
    }

    // ── EDIT MODE: flush pending deletions even with no new files ────────────
    // The file-group loop above invokes the parent's onSubmit per uploaded
    // group, and the parent processes its pending-deletion queue on the FIRST
    // such call. When the user only adds new folders + deletes existing items
    // (no new files), capturedFileGroups is empty, so onSubmit would never run
    // and the deletion queue would be silently dropped on Save Changes.
    //
    // The metadata-only branch above doesn't catch this case either — it only
    // fires when BOTH new files and new folders are absent. Adding a new
    // folder makes hasNewFolders=true and skips that branch.
    //
    // So: in edit mode, if we reached this point without ever calling
    // onSubmit, fire it once with an empty file array. The parent's deletion
    // queue gets flushed; nothing new is uploaded.
    // A renamed folder or group gets its new name here too, after its uploads.
    if (editMode && (capturedFileGroups.length === 0 || (holderEdit && nameChanged))) {
      setProgressStep("Saving changes…");
      await onSubmit(
        [],
        editName,
        capturedDescription,
        [...capturedBasePath],
        () => { },
        uploadOptions,
      );
    }

    setUploadProgress(100); setProgressStep("All done!"); setCreationDone(true);
    setTimeout(() => { setIsSubmitting(false); if (onSuccess) onSuccess(); else onClose(); }, 500);
    } catch (error) {
      setIsSubmitting(false);
      setCreationDone(false);
      setUploadProgress(0);
      setProgressStep("Upload failed");
      showModalToast(getUploadErrorMessage(error), false);
    }
  };

  escRef.current = () => {
    if (isSubmitting) return;
    if (confirmRemove) { setConfirmRemove(null); return; }
    if (showCloseWarning) { setShowCloseWarning(false); return; }
    handleClose();
  };

  if (!isOpen) return null;

  /* ── Words for where things go ─────────────────────────────────────────── */
  const inGroup = typeof parentGroupId === "string" && parentGroupId.length > 0;
  const groupLabel = parentGroupName || "this group";
  // Course › … › element, then the target group, then the page's folders.
  // The last part is the window's own top level.
  type Crumb = { label: string; group?: boolean };
  const base: Crumb[] = [
    ...(placeTrail ?? []).filter(Boolean).map(label => ({ label })),
    ...(parentGroupName || inGroup ? [{ label: groupLabel, group: true }] : []),
    ...currentFolderPath.filter(Boolean).map(label => ({ label })),
  ];
  if (!base.length) base.push({ label: "Top level" });
  const far = base.slice(0, -1);
  const top = base[base.length - 1];
  const rootLabel = top.label;
  const depth = selectedFolderPath.length;
  const hereLabel = depth ? selectedFolderPath[depth - 1] : rootLabel;
  const parentLabel = depth > 1 ? selectedFolderPath[depth - 2] : rootLabel;
  const hereFolder = depth ? getFoldersAtPath(sessionFolders, selectedFolderPath.slice(0, -1)).find(f => f.name === hereLabel) : undefined;
  const levelCount = lvFolders.length + lvFiles.length;
  const hereMeta = depth
    ? `${levelCount ? plural(levelCount, "item") : "Empty"} · inside ${parentLabel}`
    : levelCount
      ? (editMode ? plural(levelCount, "item") : `${plural(levelCount, "item")} added`)
      : (editMode ? "Empty" : "Nothing added yet");

  const work = countText(newFolderCount, newFileCount);
  const isSingleFileEdit = editKind === "file";
  const title = editMode
    ? (editKind === "file" ? "Edit file" : editKind === "folder" ? "Edit folder" : editKind === "group" ? "Edit group" : "Edit")
    : inGroup ? `Add files to ${groupLabel}` : "Upload files";
  const stepWord = newFolderCount > 0 ? "Create & upload" : "Upload";
  const uploadLabel = editMode
    ? (busy ? "Saving…" : "Save changes")
    : busy ? "Uploading…"
      : newFolderCount > 0 && newFileCount > 0 ? "Create & upload"
        : newFolderCount > 0 ? `Create ${plural(newFolderCount, "folder")}`
          : newFileCount > 1 ? `Upload ${newFileCount} files` : "Upload";

  const showName = editMode || (hasWork && (!several || arrange === "group"));
  const hasDesc = !!plainText(fileDescription) || /<img/i.test(fileDescription);
  const showDesc = editMode ? !holderEdit : (hasWork && (!several || arrange !== null));
  const nameLabel = editMode
    ? (editKind === "file" ? "File name" : editKind === "folder" ? "Folder name" : editKind === "group" ? "Group name" : "Name")
    : several ? "Group name" : "File name";
  // A new version of another type changes the file's type (see fileEditName).
  const extOfName = (n: string) => n.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] ?? "";
  const versionExt = singleFileEdit ? extOfName(assignedFiles.find(af => !af.isExisting)?.file.name ?? "") : "";
  const typeChanges = !!versionExt && versionExt.toLowerCase() !== extOfName((initialFileName ?? "").trim()).toLowerCase();
  const nameHint = editMode
    ? (editKind === "file"
      ? (typeChanges
        ? `Students see this name. It becomes a ${versionExt.slice(1).toUpperCase()} file, like the new version.`
        : "Students see this name. The file type stays as it is.")
      : "Students see this name.")
    : several ? "Students see the group under this name." : "Students see this name. The file type stays as it is.";

  let summary: React.ReactNode;
  if (editMode) {
    summary = editChanged
      ? <><b>Not saved yet</b>{newFileCount ? (singleFileEdit ? " · new version added" : ` · ${plural(newFileCount, "new file")}`) : ""}{removedSaved && !(singleFileEdit && newFileCount) ? ` · ${removedSaved} to delete` : ""}</>
      : "No changes yet";
  } else if (!hasWork) {
    summary = "Nothing added yet";
  } else if (!several) {
    summary = <><b>{work}</b> · not uploaded yet</>;
  } else if (!arrange) {
    summary = <><b>{work}</b> · choose how they show to students</>;
  } else if (arrange === "group") {
    summary = <><b>{work}</b> as one group{fileName.trim() ? <>, <b>{fileName.trim()}</b></> : ""}{inGroup ? <> inside <b>{groupLabel}</b></> : ""}</>;
  } else {
    summary = <><b>{work}</b>, each on its own, in <b>{rootLabel}</b></>;
  }

  // The two answers to "How should these show to students?"
  const optionText = (value: Arrange) => {
    if (value === "group") {
      return {
        icon: <Layers size={18} />,
        title: inGroup ? `As a new group inside ${groupLabel}` : "Together, as one group",
        text: inGroup
          ? "They show as one item inside the group, under the name you give it."
          : hasFolders
            ? "Students see one item. It opens to show your folders and files."
            : `Students see one item. It opens to show these ${newFileCount} files.`,
      };
    }
    return {
      icon: <Files size={18} />,
      title: inGroup ? `Straight into ${groupLabel}` : `Separately, in ${rootLabel}`,
      text: inGroup
        ? "Each file shows on its own inside the group."
        : hasFolders
          ? "Your folders and files show on their own, just as you arranged them here."
          : `Each of the ${newFileCount} files shows on its own, under its own name.`,
    };
  };
  const renderOption = (value: Arrange) => {
    const o = optionText(value);
    const on = arrange === value;
    return (
      <button
        key={value} type="button" role="radio" aria-checked={on} disabled={busy}
        className={`fum-opt${on ? " fum-on" : ""}`} onClick={() => pickArrange(value)}
      >
        <span className="fum-radio" aria-hidden="true">{on && <i />}</span>
        <span className="fum-opt-icon" aria-hidden="true">{o.icon}</span>
        <span className="fum-opt-text"><b>{o.title}</b><span>{o.text}</span></span>
      </button>
    );
  };

  const folderMeta = (folder: SessionFolder) => {
    const p = [...selectedFolderPath, folder.name].join("/");
    const direct = assignedFiles.filter(af => af.targetPath.join("/") === p).length;
    const parts = [folder.children.length ? plural(folder.children.length, "folder") : "", direct ? plural(direct, "file") : ""].filter(Boolean);
    return parts.length ? parts.join(" · ") : "Empty";
  };

  // The remove question's words.
  let removeTitle = "";
  let removeText = "";
  if (confirmRemove) {
    if (confirmRemove.isExisting) {
      removeTitle = `Delete "${confirmRemove.name}"?`;
      removeText = confirmRemove.kind === "folder"
        ? "The folder and everything in it are deleted when you press Save changes."
        : "It is deleted when you press Save changes. Until then you can still close without saving.";
    } else {
      const n = filesUnder([...confirmRemove.path, confirmRemove.name]);
      removeTitle = `Remove "${confirmRemove.name}"?`;
      removeText = n
        ? `It is taken out of this upload, with the ${plural(n, "file")} in it.`
        : "It is taken out of this upload, with the folders in it.";
    }
  }

  return (
    <>
      <style>{CSS}</style>

      <div className="fum-root" role="dialog" aria-modal="true" aria-labelledby="fum-title">
        <div className="fum-back" onClick={isSubmitting ? undefined : handleClose} />
        <div
          className="fum-panel"
          onDragEnter={onDragEnter} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}
        >
          {/* ── Head ── */}
          <div className="fum-head">
            <div>
              <h2 id="fum-title">{title}</h2>
              {editMode ? (
                <p>
                  {editKind === "folder"
                    ? <>Rename the folder, add files to it or remove what you don&apos;t need. </>
                    : editKind === "group"
                      ? <>Rename the group, add files to it or remove what you don&apos;t need. </>
                      : <>Change the name, the description or who can see it, or put in a new version. </>}
                  Nothing changes until you press <b>Save changes</b>.
                </p>
              ) : (
                <ol className="fum-steps" aria-label="How it works">
                  <li><i>1</i>Add files</li>
                  <li><i>2</i>Name them and choose who can see them</li>
                  <li><i>3</i><span>Press <b>{stepWord}</b> — nothing is uploaded before that</span></li>
                </ol>
              )}
            </div>
            <button type="button" className="fum-x" onClick={handleClose} disabled={isSubmitting} aria-label="Close" title="Close">
              <X size={18} />
            </button>
          </div>

          {/* ── Saving in ── */}
          <div className="fum-where">
            <span className="fum-where-label">Saving in</span>
            <nav className="fum-crumbs" aria-label="Where it is saved">
              {far.map((c, i) => (
                <Fragment key={`f${i}`}>
                  {/* On a phone only the last step before the window's top level shows. */}
                  <span title={c.label} className={i < far.length - 1 ? "fum-far" : undefined}>
                    {c.group && <Layers size={13} aria-label="Group" />}{c.label}
                  </span>
                  <ChevronRight size={14} aria-hidden="true" className={i < far.length - 1 ? "fum-far" : undefined} />
                </Fragment>
              ))}
              {depth === 0 ? (
                <b aria-current="location" title={top.label}>
                  {top.group ? <Layers size={14} /> : <FolderOpen size={14} />}<span>{top.label}</span>
                </b>
              ) : (
                <button type="button" onClick={() => navigateTo(-1)} disabled={busy} title={`Go to ${top.label}`}>{top.label}</button>
              )}
              {selectedFolderPath.map((seg, i) => (
                <Fragment key={`s${i}`}>
                  <ChevronRight size={14} aria-hidden="true" />
                  {i === depth - 1 ? (
                    <b aria-current="location" title={seg}><FolderOpen size={14} /><span>{seg}</span></b>
                  ) : (
                    <button type="button" onClick={() => navigateTo(i)} disabled={busy} title={`Go to ${seg}`}>{seg}</button>
                  )}
                </Fragment>
              ))}
            </nav>
          </div>

          <div className="fum-main">
            {/* ── Files ── */}
            <section className="fum-pane" aria-label="Files">
              <div className="fum-title">
                {depth > 0 && (
                  <button type="button" className="fum-btn fum-tall" onClick={() => navigateTo(depth - 2)} disabled={busy}>
                    <ArrowLeft size={16} /> Back
                  </button>
                )}
                <span className="fum-title-icon" aria-hidden="true">
                  {depth ? <FolderOpen size={20} /> : inGroup ? <Layers size={20} /> : <Upload size={20} />}
                </span>
                <div className="fum-title-text">
                  <h3>
                    <span title={hereLabel}>{hereLabel}</span>
                    {editMode && hereFolder && !hereFolder.isExisting && <span className="fum-new">New</span>}
                  </h3>
                  <p>{hereMeta}</p>
                </div>
              </div>

              <input ref={fileInputRef} type="file" multiple={!singleFileEdit} accept={allowedRules.accept} hidden onChange={handleFileInput} />

              <div
                className={`fum-drop${isEmpty ? " fum-big" : ""}${isDragOver && !noTypes ? " fum-on" : ""}${noTypes ? " fum-off" : ""}`}
                onClick={() => { if (!noTypes && !busy) fileInputRef.current?.click(); }}
              >
                {noTypes ? (
                  <>
                    <h4>No file types are turned on for this course</h4>
                    <span className="fum-drop-hint">Turn one on in Course Setup › Resource Type to upload files here.</span>
                  </>
                ) : isDragOver ? (
                  <>
                    {isEmpty && <span className="fum-drop-icon"><Upload size={24} /></span>}
                    <div className="fum-drop-line"><Upload size={18} /><span>Let go to add them to <b>{hereLabel}</b></span></div>
                  </>
                ) : isEmpty ? (
                  <>
                    <span className="fum-drop-icon" aria-hidden="true"><Upload size={24} /></span>
                    <h4>Drop files here</h4>
                    <div className="fum-drop-line">
                      <span>or</span>
                      <button type="button" className="fum-btn fum-sm" disabled={busy} onClick={e => { e.stopPropagation(); fileInputRef.current?.click(); }}>Choose files</button>
                      <span>from your computer</span>
                    </div>
                    <span className="fum-drop-hint">{typesLine(allowedRules.chips)}</span>
                    <span className="fum-drop-where">They go into <b>{hereLabel}</b></span>
                  </>
                ) : (
                  <>
                    <div className="fum-drop-line">
                      <Upload size={16} />
                      <span>{singleFileEdit ? "Drop a new version here, or" : "Drop more files here, or"}</span>
                      <button type="button" className="fum-btn fum-sm" disabled={busy} onClick={e => { e.stopPropagation(); fileInputRef.current?.click(); }}>{singleFileEdit ? "Choose a file" : "Choose files"}</button>
                    </div>
                    <span className="fum-drop-hint">{typesLine(allowedRules.chips)}</span>
                  </>
                )}
              </div>

              {showFolderInput ? (
                <div>
                  <div className="fum-newfolder">
                    <span className="fum-tile" aria-hidden="true"><FolderPlus size={17} /></span>
                    <input
                      ref={folderInputRef} className={`fum-input${folderError ? " fum-bad" : ""}`} type="text"
                      value={newFolderName} placeholder="Folder name, e.g. Week 1" aria-label="New folder name"
                      onChange={e => { setNewFolderName(e.target.value); if (folderError) setFolderError(""); }}
                      onKeyDown={e => {
                        if (e.key === "Enter") { e.preventDefault(); handleCreateFolder(); }
                        if (e.key === "Escape") { e.stopPropagation(); closeFolderInput(); }
                      }}
                    />
                    <button type="button" className="fum-btn fum-tall" onClick={handleCreateFolder} disabled={!newFolderName.trim()}>
                      <FolderPlus size={15} /> Add
                    </button>
                    <button type="button" className="fum-btn fum-icon" onClick={closeFolderInput} aria-label="Cancel new folder" title="Cancel">
                      <X size={16} />
                    </button>
                  </div>
                  {folderError && <p className="fum-error" style={{ marginTop: 6 }}>{folderError}</p>}
                </div>
              ) : isEmpty && !noTypes && !singleFileEdit ? (
                <div className="fum-cta">
                  <span>Want to sort the files into folders?</span>
                  <button type="button" className="fum-btn fum-sm" onClick={() => setShowFolderInput(true)} disabled={busy}>
                    <FolderPlus size={15} /> New folder
                  </button>
                </div>
              ) : null}

              {!isEmpty && (
                <div>
                  <div className="fum-list-head">
                    <h4 title={hereLabel}>In {hereLabel}</h4>
                    <span>{plural(levelCount, "item")}</span>
                    {!showFolderInput && !singleFileEdit && (
                      <button type="button" className="fum-btn fum-sm" onClick={() => setShowFolderInput(true)} disabled={busy}>
                        <FolderPlus size={15} /> New folder
                      </button>
                    )}
                  </div>
                  <ul className="fum-list">
                    {lvFolders.map(folder => {
                      const renaming = renamingFolder?.name === folder.name ? renamingFolder : null;
                      return (
                        <li
                          key={`d-${folder.name}`}
                          className={`fum-row${renaming ? "" : " fum-open"}`}
                          onClick={() => { if (!renaming && !busy) navigateInto(folder.name); }}
                        >
                          <span className="fum-tile" aria-hidden="true"><Folder size={18} /></span>
                          <div className="fum-info">
                            {renaming ? (
                              <div className="fum-rename" onClick={e => e.stopPropagation()}>
                                <input
                                  className="fum-input" type="text" autoFocus value={renaming.value} aria-label={`New name for ${folder.name}`}
                                  onChange={e => setRenamingFolder({ name: folder.name, value: e.target.value })}
                                  onBlur={commitFolderRename}
                                  onKeyDown={e => {
                                    if (e.key === "Enter") { e.preventDefault(); commitFolderRename(); }
                                    if (e.key === "Escape") { e.stopPropagation(); setRenamingFolder(null); }
                                  }}
                                />
                              </div>
                            ) : (
                              <div className="fum-name-line">
                                <span className="fum-name" title={folder.name}>{folder.name}</span>
                                {editMode && !folder.isExisting && <span className="fum-new">New</span>}
                              </div>
                            )}
                            <span className="fum-meta">{folderMeta(folder)}</span>
                          </div>
                          {!renaming && (
                            <div className="fum-acts" onClick={e => e.stopPropagation()}>
                              {/* A saved folder is renamed from the page; here only new ones. */}
                              {!folder.isExisting && (
                                <button type="button" className="fum-btn fum-icon" disabled={busy} title="Rename" aria-label={`Rename ${folder.name}`}
                                  onClick={() => setRenamingFolder({ name: folder.name, value: folder.name })}>
                                  <Pencil size={15} />
                                </button>
                              )}
                              <button type="button" className="fum-btn fum-icon fum-bin" disabled={busy} title="Remove" aria-label={`Remove ${folder.name}`}
                                onClick={() => askRemoveFolder(folder)}>
                                <Trash2 size={15} />
                              </button>
                              <button type="button" className="fum-btn fum-sm" disabled={busy} onClick={() => navigateInto(folder.name)}>
                                Open <ChevronRight size={14} />
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                    {lvFiles.map(af => {
                      const ext = realExt(af.file.name);
                      const kind = getFileExt(af.file.name);
                      const meta = [kind ? kind.toUpperCase() : "File", fmtSize(af.file.size)].filter(Boolean).join(" · ");
                      return (
                        <li key={af.id} className="fum-row">
                          <FileBadge ext={kind} />
                          <div className="fum-info">
                            {af.isEditingName && !af.isExisting ? (
                              <div className="fum-rename">
                                <input
                                  className="fum-input" type="text" autoFocus value={af.editNameValue} aria-label="File name"
                                  onChange={e => updateEdit(af.id, e.target.value)}
                                  onBlur={() => commitEdit(af.id)}
                                  onKeyDown={e => {
                                    if (e.key === "Enter") { e.preventDefault(); commitEdit(af.id); }
                                    if (e.key === "Escape") { e.stopPropagation(); cancelEdit(af.id); }
                                  }}
                                />
                                {ext && <span>{ext}</span>}
                              </div>
                            ) : (
                              <div className="fum-name-line">
                                <span className="fum-name" title={af.displayName}>
                                  {withoutExt(af.displayName, ext)}<i>{ext && af.displayName.toLowerCase().endsWith(ext.toLowerCase()) ? af.displayName.slice(-ext.length) : ""}</i>
                                </span>
                                {editMode && !af.isExisting && <span className="fum-new">{singleFileEdit ? "New version" : "New"}</span>}
                                {singleFileEdit && af.isExisting && newFileCount > 0 && <span className="fum-new fum-old">Replaced on save</span>}
                              </div>
                            )}
                            <span className="fum-meta">{meta}</span>
                          </div>
                          <div className="fum-acts">
                            {!af.isExisting && !af.isEditingName && !singleFileEdit && (
                              <button type="button" className="fum-btn fum-icon" disabled={busy} title="Rename" aria-label={`Rename ${af.displayName}`}
                                onClick={() => startEdit(af.id)}>
                                <Pencil size={15} />
                              </button>
                            )}
                            <button type="button" className="fum-btn fum-icon fum-bin" disabled={busy}
                              title={af.isExisting ? "Delete" : "Remove"} aria-label={`${af.isExisting ? "Delete" : "Remove"} ${af.displayName}`}
                              onClick={() => askRemoveFile(af)}>
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>

            {/* ── Details ── */}
            <aside className="fum-side" aria-label="Details">
              {!editMode && !hasWork && (
                <div className="fum-sec fum-wait">
                  <h4>Details</h4>
                  <p>Add files first. Then name them here and choose who can see them.</p>
                </div>
              )}

              {several && (
                <div ref={arrangeRef} className={`fum-sec fum-choice${arrangeError ? " fum-ask" : ""}`}>
                  <h4 id="fum-arrange">How should these show to students?</h4>
                  {arrangeError
                    ? <p className="fum-error" role="alert">Pick one of these to upload.</p>
                    : <p className="fum-hint">You are adding {work}.</p>}
                  <div className="fum-options" role="radiogroup" aria-labelledby="fum-arrange">
                    {renderOption("group")}
                    {renderOption("separate")}
                  </div>
                </div>
              )}

              {showName && (
                <div className="fum-sec">
                  <label className="fum-label" htmlFor="fum-name">{nameLabel} <em aria-hidden="true">*</em></label>
                  <input
                    id="fum-name" ref={nameInputRef}
                    className={`fum-input${nameError ? " fum-bad" : ""}`}
                    type="text" value={fileName} disabled={busy}
                    placeholder={several ? "e.g. Week 1 notes" : nameLabel}
                    aria-invalid={!!nameError}
                    onChange={e => { setFileName(e.target.value); if (nameError) setNameError(""); }}
                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleSubmit(); } }}
                  />
                  {nameError ? <p className="fum-error" role="alert">{nameError}</p> : <p className="fum-hint">{nameHint}</p>}
                  {isSingleFileEdit && (
                    <p className="fum-hint">For a new version, add the new file to the list. It takes this file&apos;s place when you press Save changes.</p>
                  )}
                </div>
              )}

              {separate && (
                <div className="fum-sec">
                  <div className="fum-note">
                    <Check size={16} />
                    <span>Each file keeps its own name. To change one, use <Pencil size={13} aria-label="Rename" /> next to it.</span>
                  </div>
                </div>
              )}

              {showDesc && (
                <div className="fum-sec">
                  {descOpen || hasDesc ? (
                    <>
                      <span className="fum-label">Description <span>· optional{separate ? ", added to each file" : ""}</span></span>
                      <div className="fum-editor">
                        <TipTapEditor
                          value={fileDescription}
                          onChange={(html: string) => setFileDescription(html)}
                          placeholder="What is this about? (optional)"
                          minHeight="84px" maxHeight="180px"
                          showToolbar={!busy} editable={!busy}
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <button type="button" className="fum-more" onClick={() => setDescOpen(true)} disabled={busy}>
                        <Plus size={16} /> Add a description <span>· optional</span>
                      </button>
                      {separate && <p className="fum-hint">It is added to each file.</p>}
                    </>
                  )}
                </div>
              )}

              {(!holderEdit || newFileCount > 0) && (
              <div className="fum-sec">
                <h4>{holderEdit ? "For the new files" : "For students"}</h4>
                {holderEdit && <p className="fum-hint">Files already saved keep their own settings.</p>}
                <Switch
                  checked={showToStudent} onChange={setShowToStudent} disabled={busy}
                  icon={<Eye size={17} />} label="Show to students"
                  hint={showToStudent ? "Students can see and open it." : "Hidden — only trainers can see it."}
                />
                <Switch
                  checked={allowDownload} onChange={setAllowDownload} disabled={busy}
                  icon={<Download size={17} />} label="Allow download"
                  hint={allowDownload ? "Students can save a copy." : "Students can only view it here."}
                />
              </div>
              )}
            </aside>
          </div>

          {/* ── Foot ── */}
          <div className="fum-foot">
            <span className="fum-sum" aria-live="polite">{summary}</span>
            <button type="button" className="fum-btn fum-lg" onClick={handleClose} disabled={busy}>Cancel</button>
            <button type="button" className="fum-btn fum-lg fum-primary" onClick={handleSubmit} disabled={!hasWork || busy}>
              {busy ? <Spinner size={15} /> : <Upload size={16} />}
              {uploadLabel}
            </button>
          </div>

          {modalToast && (
            <div className={`fum-toast${modalToast.ok ? "" : " fum-bad"}`} role="status">
              {modalToast.ok ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
              <span>{modalToast.msg}</span>
            </div>
          )}

          {isSubmitting && (
            <div className="fum-busy" role="status" aria-live="polite">
              {creationDone ? <CheckCircle2 size={34} className="fum-ok" /> : <Spinner size={34} />}
              <h3>{progressStep || "Uploading…"}</h3>
              <p>{creationDone ? "Done — closing…" : "Please keep this window open until it finishes."}</p>
              <div className="fum-prog">
                <div className="fum-prog-top"><span>{creationDone ? "Finished" : "Progress"}</span><span>{uploadProgress}%</span></div>
                <div className={`fum-bar${creationDone ? " fum-done" : ""}`}><i style={{ width: `${uploadProgress}%` }} /></div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Remove — saved items, and new folders with something in them. */}
      {confirmRemove && (
        <div className="fum-root fum-top" role="alertdialog" aria-modal="true" aria-labelledby="fum-rm-title" aria-describedby="fum-rm-text">
          <div className="fum-back" onClick={() => setConfirmRemove(null)} />
          <div className="fum-panel fum-small">
            <div className="fum-head">
              <div>
                <h2 id="fum-rm-title">{removeTitle}</h2>
                <p id="fum-rm-text">{removeText}</p>
              </div>
            </div>
            <div className="fum-foot">
              <button type="button" className="fum-btn fum-lg" autoFocus onClick={() => setConfirmRemove(null)}>Keep it</button>
              <button type="button" className="fum-btn fum-lg fum-danger-solid" onClick={performConfirmedRemoval}>
                <Trash2 size={16} /> {confirmRemove.isExisting ? "Delete" : "Remove"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Close with unsaved work */}
      {showCloseWarning && (
        <div className="fum-root fum-top" role="alertdialog" aria-modal="true" aria-labelledby="fum-cw-title" aria-describedby="fum-cw-text">
          <div className="fum-back" onClick={() => setShowCloseWarning(false)} />
          <div className="fum-panel fum-small">
            <div className="fum-head">
              <div>
                <h2 id="fum-cw-title">{editMode ? "Close without saving?" : "Discard what you added?"}</h2>
                <p id="fum-cw-text">
                  {editMode
                    ? "Your changes aren't saved yet. Closing throws them away."
                    : <><b>{work || "What you added"}</b> {newFolderCount + newFileCount === 1 ? "isn't" : "aren't"} uploaded yet. Closing throws {newFolderCount + newFileCount === 1 ? "it" : "them"} away.</>}
                </p>
              </div>
            </div>
            <div className="fum-foot">
              <button type="button" className="fum-btn fum-lg fum-danger fum-left" onClick={handleForceClose}>
                <Trash2 size={16} /> {editMode ? "Don't save" : "Discard"}
              </button>
              <button type="button" className="fum-btn fum-lg" autoFocus onClick={() => setShowCloseWarning(false)}>Keep editing</button>
              <button type="button" className="fum-btn fum-lg fum-primary" onClick={() => { setShowCloseWarning(false); handleSubmit(); }}>
                {editMode ? "Save changes" : uploadLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
