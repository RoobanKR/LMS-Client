"use client";

// The chrome of the web (HTML / CSS / JS) coding workspace, shared by We Do
// (frontendCompiler.tsx) and You Do (YouDo/frontendCompiler.tsx):
//
//   ←  Course › Topic › We Do › Practical            [▤] [☰]  2 / 3  [‹] [›]           [▶ Run] [➤ Submit]
//      Hands-on 1 – E-Commerce Shopping Application ⓘ
//   ┌ Question ┐┊┌ Explorer ┐┊┌ index.html  styles.css ┐┊┌ Preview · index.html ┐
//   │          │┊│          │┊│ Monaco                │┊│ rendered page         │
//   └──────────┘┊└──────────┘┊└───────────────────────┘┊└──────────────────────┘
//                                                    (last question only) [Submit Exercise]
//
// Run runs the code, Submit saves this question, Submit Exercise (only on the
// last question, after a confirmation) finishes the whole exercise. The
// Problem List opens as a drawer on the right; the question's description
// docks on the left and can be hidden. Light theme only, like the rest of the
// course pages: white panels, hairline borders, blue (#007acc) for the active
// thing, teal for Submit, green for Submit Exercise.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import DOMPurify from 'dompurify';
import {
  ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Circle, CircleDot, FileText, Info,
  ListOrdered, Loader2, MoreHorizontal, Play, Save, Send, X,
} from 'lucide-react';
import { blinkOutside } from '@/app/lms/shared/ui/useModalBlink';
import { isReactQuestion } from '@/lib/react/reactProject';

export const FONT = "var(--font-poppins), 'Poppins', -apple-system, BlinkMacSystemFont, sans-serif";
export const UI = {
  page: '#FBFAF7', panel: '#FFFFFF', rail: '#FAFAF8', border: '#E7E5DF', hairline: '#EFEDE8',
  navy: '#101B3B', text: '#344054', muted: '#667085', faint: '#98A2B3', soft: '#F7F6F3', hover: '#F4F3EF',
  blue: '#007acc', blueSoft: '#EAF3FB', blueBorder: '#B9D8F1', blueText: '#005A9E',
  teal: '#009F9A', green: '#16a34a',
} as const;

// ─── Question helpers ─────────────────────────────────────────────────────────
// The id the compilers already key a question by (getQuestionId).
export const questionKey = (q: any, i: number) =>
  String(q?._id || q?.id || q?.questionId || q?.question_id || q?.questionID || `question-${i}`);

const DIFFICULTY: Record<string, { fg: string; label: string }> = {
  easy: { fg: '#15803D', label: 'Easy' },
  medium: { fg: '#B45309', label: 'Medium' },
  hard: { fg: '#B42318', label: 'Hard' },
};
export const difficultyOf = (d?: string) => DIFFICULTY[String(d || '').toLowerCase()] || null;

const escapeHtml = (s: string) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const imageHtml = (url: string, align?: string, sizePercent?: number) => {
  const justify = align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start';
  return `<div style="display:flex;justify-content:${justify};margin:8px 0"><img src="${escapeHtml(url)}" alt="Question image" style="max-width:${Number(sizePercent) || 100}%" /></div>`;
};
const blocksToHtml = (blocks: any[]) =>
  blocks.map((b: any) => {
    if (!b) return '';
    if (b.type === 'code') return `<pre><code>${escapeHtml(b.value || '')}</code></pre>`;
    if (b.type === 'image') return b.url ? imageHtml(b.url, b.alignment, b.sizePercent) : '';
    return String(b.value || '');
  }).join('');

// A question's description as safe HTML, whichever shape it was saved in: a
// plain string, { text: string } (+ an image), or rich blocks ({ text: [...] }
// / { contentBlocks: [...] }) of text (HTML), code and images.
export const questionHtml = (q: any): string => {
  if (typeof window === 'undefined') return '';
  const d = q?.description;
  if (!d) return '';
  let html = '';
  if (typeof d === 'string') html = d;
  else if (Array.isArray(d.contentBlocks)) html = blocksToHtml(d.contentBlocks);
  else if (Array.isArray(d.text)) html = blocksToHtml(d.text);
  else if (typeof d.text === 'string') html = d.text + (d.imageUrl ? imageHtml(d.imageUrl, d.imageAlignment, d.imageSizePercent) : '');
  return html.trim() ? DOMPurify.sanitize(html) : '';
};

export type QuestionStatus = 'submitted' | 'in-progress' | 'not-submitted';
const STATUS: Record<QuestionStatus, { label: string; color: string; Icon: React.ComponentType<any> }> = {
  'submitted': { label: 'Submitted', color: '#15803D', Icon: CheckCircle2 },
  'in-progress': { label: 'In progress', color: '#B45309', Icon: CircleDot },
  'not-submitted': { label: 'Not submitted', color: UI.faint, Icon: Circle },
};

// ─── Styles ───────────────────────────────────────────────────────────────────
const CSS = `
.fw-root { font-family: ${FONT}; color: ${UI.text}; }
.fw-root button { font-family: inherit; }

/* Top bar: exercise on the left, question navigation centred, Run / Submit on the right. */
.fw-top { display: grid; grid-template-columns: minmax(0,1fr) auto minmax(0,1fr); align-items: center; column-gap: 16px; row-gap: 8px;
  min-height: 52px; padding: 8px 16px; background: #fff; border-bottom: 1px solid ${UI.border}; flex-shrink: 0; position: relative; z-index: 20; }
.fw-top-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
.fw-titles { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
/* Where the exercise sits: one small row under the top bar. */
.fw-trail { display: flex; align-items: center; gap: 4px; min-width: 0; height: 26px; padding: 0 16px; overflow: hidden; white-space: nowrap;
  font-size: 11.5px; line-height: 16px; color: ${UI.muted}; background: ${UI.soft}; border-bottom: 1px solid ${UI.border}; flex-shrink: 0; }
.fw-trail > span { overflow: hidden; text-overflow: ellipsis; min-width: 2ch; flex-shrink: 1; }
.fw-trail > span:last-child { color: ${UI.text}; font-weight: 500; }
.fw-trail > svg { flex-shrink: 0; color: ${UI.faint}; }
.fw-title-row { display: flex; align-items: center; gap: 2px; min-width: 0; }
.fw-title { margin: 0; min-width: 0; font-size: 15.5px; line-height: 22px; font-weight: 600; color: ${UI.navy}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fw-top-mid { display: flex; align-items: center; justify-content: center; gap: 6px; }
.fw-count { min-width: 50px; text-align: center; font-size: 13px; font-weight: 600; color: ${UI.navy}; font-variant-numeric: tabular-nums; white-space: nowrap; }
.fw-top-right { display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap; min-width: 0; }
@media (max-width: 1000px) {
  .fw-top { display: flex; flex-wrap: wrap; }
  .fw-top-left { flex: 1 1 100%; }
  .fw-top-right { margin-left: auto; }
}

/* Buttons */
.fw-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 34px; padding: 0 16px; border-radius: 6px;
  border: 1px solid transparent; font-size: 13px; font-weight: 600; line-height: 1; white-space: nowrap; cursor: pointer; flex-shrink: 0;
  transition: background-color .12s ease, border-color .12s ease, box-shadow .12s ease; }
.fw-btn:disabled { opacity: .55; cursor: not-allowed; }
.fw-run { background: ${UI.blue}; color: #fff; }
.fw-run:hover:not(:disabled) { background: #0066ad; }
.fw-submit { background: ${UI.teal}; color: #fff; }
.fw-submit:hover:not(:disabled) { background: #0F766E; }
.fw-finish { background: ${UI.green}; color: #fff; }
.fw-finish:hover:not(:disabled) { background: #15803d; }
.fw-ghost { background: #fff; color: ${UI.navy}; border-color: ${UI.border}; }
.fw-ghost:hover:not(:disabled) { background: ${UI.soft}; border-color: #D9D6CE; }
.fw-ghost.is-saved { color: ${UI.green}; background: #F0FDF4; border-color: #BBF7D0; }
.fw-icon { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 6px; flex-shrink: 0;
  border: 1px solid ${UI.border}; background: #fff; color: ${UI.text}; cursor: pointer;
  transition: background-color .12s ease, border-color .12s ease, color .12s ease; }
.fw-icon:hover:not(:disabled) { background: ${UI.soft}; border-color: #D9D6CE; color: ${UI.navy}; }
.fw-icon.is-on { background: ${UI.blueSoft}; border-color: ${UI.blueBorder}; color: ${UI.blueText}; }
.fw-icon:disabled { opacity: .4; cursor: not-allowed; }
.fw-icon-sm { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 6px; flex-shrink: 0;
  border: none; background: transparent; color: ${UI.muted}; cursor: pointer; transition: background-color .12s ease, color .12s ease; }
.fw-icon-sm:hover:not(:disabled), .fw-icon-sm.is-on { background: #EFEEEA; color: ${UI.navy}; }
.fw-icon-sm:disabled { opacity: .4; cursor: not-allowed; }
.fw-btn:focus-visible, .fw-icon:focus-visible, .fw-icon-sm:focus-visible, .fw-prob:focus-visible, .fw-menu-item:focus-visible,
.fw-tab:focus-visible, .fw-tab-x:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(0,122,204,.28); }

/* Tooltips for icon-only actions: data-tip="…" */
.fw-tip { position: relative; }
.fw-tip::after { content: attr(data-tip); position: absolute; top: calc(100% + 6px); left: 50%; transform: translateX(-50%); z-index: 90;
  padding: 4px 8px; border-radius: 6px; background: ${UI.navy}; color: #fff; font-size: 11.5px; font-weight: 500; line-height: 1.3;
  white-space: nowrap; pointer-events: none; opacity: 0; transition: opacity .1s ease; }
.fw-tip:hover::after, .fw-tip:focus-visible::after { opacity: 1; transition-delay: .3s; }
.fw-tip.fw-tip-end::after { left: auto; right: 0; transform: none; }
.fw-tip.fw-tip-start::after { left: 0; transform: none; }
.fw-tip[aria-expanded="true"]::after { display: none; }

/* Panels and the dividers between them */
.fw-pane-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 40px; padding: 0 6px 0 12px; flex-shrink: 0;
  background: #fff; border-bottom: 1px solid ${UI.border}; }
.fw-pane-title { display: inline-flex; align-items: center; gap: 7px; min-width: 0; font-size: 12.5px; font-weight: 600; color: ${UI.navy};
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fw-pane-title > svg { color: ${UI.muted}; flex-shrink: 0; }
.fw-pane-note { font-size: 12px; font-weight: 400; color: ${UI.muted}; overflow: hidden; text-overflow: ellipsis; }
.fw-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 5px; border: 1px solid #D9CCEB; color: #6741A8;
  font-size: 11px; font-weight: 600; white-space: nowrap; flex-shrink: 0; }
.fw-divider { position: relative; flex-shrink: 0; width: 7px; margin: 0 -3px; z-index: 5; cursor: col-resize; touch-action: none; }
.fw-divider::before { content: ''; position: absolute; top: 0; bottom: 0; left: 3px; width: 1px; background: ${UI.border}; transition: background-color .12s ease; }
.fw-divider:hover::before, .fw-divider.is-active::before { left: 2px; width: 3px; background: ${UI.blue}; }

/* Explorer tree */
.fw-tree-row { display: flex; align-items: center; gap: 6px; min-height: 28px; padding: 0 8px; border-radius: 6px; font-size: 13px; color: ${UI.text};
  cursor: pointer; user-select: none; }
.fw-tree-row:hover { background: ${UI.hover}; }
.fw-tree-row.is-sel { background: ${UI.blueSoft}; }
.fw-tree-row.is-sel .fw-tree-name { color: ${UI.blueText}; font-weight: 500; }
.fw-tree-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fw-tree-actions { display: flex; align-items: center; gap: 2px; opacity: 0; transition: opacity .12s ease; }
.fw-tree-row:hover .fw-tree-actions, .fw-tree-row:focus-within .fw-tree-actions { opacity: 1; }
.fw-tree-act { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 4px; border: none;
  background: transparent; color: ${UI.muted}; cursor: pointer; }
.fw-tree-act:hover { background: #E7E5DF; color: ${UI.navy}; }
.fw-tree-act.is-danger:hover { background: #FDECEC; color: #B42318; }
.fw-tree-input { flex: 1; min-width: 0; height: 24px; padding: 0 6px; border-radius: 5px; border: 1px solid ${UI.blue}; background: #fff; color: ${UI.navy};
  font-size: 13px; outline: none; box-shadow: 0 0 0 3px rgba(0,122,204,.15); }
.fw-search { display: flex; align-items: center; gap: 6px; height: 30px; margin: 8px 8px 2px; padding: 0 8px; border-radius: 6px; border: 1px solid ${UI.border};
  background: #fff; color: ${UI.faint}; }
.fw-search:focus-within { border-color: ${UI.blue}; box-shadow: 0 0 0 3px rgba(0,122,204,.12); }
.fw-search input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; font-size: 12.5px; color: ${UI.navy}; }

/* Editor tabs */
.fw-tabs { display: flex; align-items: stretch; height: 40px; flex-shrink: 0; background: ${UI.rail}; border-bottom: 1px solid ${UI.border}; }
.fw-tabs-scroll { display: flex; align-items: stretch; flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.fw-tabs-scroll::-webkit-scrollbar { display: none; }
.fw-tab { position: relative; display: inline-flex; align-items: center; gap: 7px; max-width: 210px; padding: 0 6px 0 12px; flex-shrink: 0;
  border: none; border-right: 1px solid ${UI.hairline}; background: transparent; font-size: 12.5px; color: ${UI.muted}; cursor: pointer; white-space: nowrap;
  transition: background-color .12s ease, color .12s ease; }
.fw-tab:hover { background: ${UI.hover}; color: ${UI.text}; }
.fw-tab.is-active { background: #fff; color: ${UI.navy}; font-weight: 500; }
.fw-tab.is-active::after { content: ''; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: ${UI.blue}; }
.fw-tab-name { overflow: hidden; text-overflow: ellipsis; }
.fw-tab-dot { width: 6px; height: 6px; border-radius: 999px; background: ${UI.blue}; flex-shrink: 0; }
.fw-tab-x { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 4px; border: none; flex-shrink: 0;
  background: transparent; color: ${UI.faint}; cursor: pointer; opacity: 0; }
.fw-tab:hover .fw-tab-x, .fw-tab.is-active .fw-tab-x, .fw-tab-x:focus-visible { opacity: 1; }
.fw-tab-x:hover { background: #E7E5DF; color: ${UI.navy}; }
.fw-tabs-tools { display: flex; align-items: center; gap: 2px; padding: 0 6px; flex-shrink: 0; }

/* Overflow menu */
.fw-menu-wrap { position: relative; }
.fw-menu { position: absolute; top: calc(100% + 4px); right: 0; z-index: 70; min-width: 190px; padding: 4px; border-radius: 8px;
  background: #fff; border: 1px solid ${UI.border}; box-shadow: 0 8px 24px rgba(16,27,59,.12); }
.fw-menu-item { display: flex; align-items: center; gap: 8px; width: 100%; height: 32px; padding: 0 10px; border: none; border-radius: 6px;
  background: transparent; color: ${UI.text}; font-size: 13px; text-align: left; cursor: pointer; }
.fw-menu-item:hover:not(:disabled) { background: ${UI.soft}; color: ${UI.navy}; }
.fw-menu-item:disabled { opacity: .45; cursor: not-allowed; }
.fw-menu-item > svg { color: ${UI.muted}; flex-shrink: 0; }
.fw-menu-note { margin-left: auto; font-size: 12px; color: ${UI.muted}; font-variant-numeric: tabular-nums; }

/* Question panel */
.fw-qpanel { display: flex; flex-direction: column; flex-shrink: 0; min-width: 0; background: #fff; }
.fw-qbody { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px 24px; }
.fw-qtitle { margin: 0 0 6px; font-size: 17px; line-height: 1.35; font-weight: 700; color: ${UI.navy}; overflow-wrap: anywhere; }
.fw-qmeta { display: flex; align-items: center; gap: 6px; margin-bottom: 14px; font-size: 12.5px; font-weight: 600; color: ${UI.muted}; }
.fw-prose { font-size: 13.5px; line-height: 1.65; color: ${UI.text}; overflow-wrap: anywhere; }
.fw-prose p { margin: 0 0 10px; }
.fw-prose ul, .fw-prose ol { margin: 0 0 10px; padding-left: 22px; }
.fw-prose ul { list-style: disc; } .fw-prose ol { list-style: decimal; }
.fw-prose ul ul { list-style: circle; }
.fw-prose li { margin: 3px 0; }
.fw-prose strong, .fw-prose b { color: ${UI.navy}; font-weight: 600; }
.fw-prose h1, .fw-prose h2, .fw-prose h3, .fw-prose h4 { margin: 14px 0 8px; color: ${UI.navy}; font-weight: 700; line-height: 1.35; }
.fw-prose h1 { font-size: 17px; } .fw-prose h2 { font-size: 16px; } .fw-prose h3, .fw-prose h4 { font-size: 14.5px; }
.fw-prose a { color: ${UI.blue}; text-decoration: underline; }
.fw-prose code { padding: 1px 5px; border-radius: 4px; background: ${UI.soft}; font-family: var(--font-mono, ui-monospace, Menlo, Consolas, monospace); font-size: 12.5px; }
.fw-prose pre { margin: 8px 0 12px; padding: 10px 12px; border-radius: 6px; background: ${UI.soft}; border: 1px solid ${UI.hairline}; overflow-x: auto; }
.fw-prose pre code { padding: 0; background: transparent; }
.fw-prose img { max-width: 100%; border-radius: 6px; border: 1px solid ${UI.hairline}; cursor: zoom-in; }
.fw-prose table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; font-size: 12.5px; }
.fw-prose th, .fw-prose td { border: 1px solid ${UI.border}; padding: 6px 8px; text-align: left; vertical-align: top; }
.fw-prose th { background: ${UI.soft}; color: ${UI.navy}; }
.fw-qsection { margin-top: 18px; }
.fw-qsection h3 { margin: 0 0 8px; font-size: 13.5px; font-weight: 700; color: ${UI.navy}; }
.fw-qbox { border: 1px solid ${UI.border}; border-radius: 6px; overflow: hidden; }
.fw-qbox + .fw-qbox { margin-top: 8px; }
.fw-qbox-row { padding: 8px 12px; }
.fw-qbox-row + .fw-qbox-row { border-top: 1px solid ${UI.hairline}; }
.fw-qbox-label { margin-bottom: 3px; font-size: 11.5px; font-weight: 600; color: ${UI.muted}; }
.fw-qbox pre { margin: 0; font-family: var(--font-mono, ui-monospace, Menlo, Consolas, monospace); font-size: 12.5px; color: ${UI.navy}; white-space: pre-wrap; overflow-wrap: anywhere; }
.fw-hint { padding: 8px 10px; border-radius: 6px; background: #FFF8EB; border: 1px solid #F8E3C0; color: #7A4A0B; font-size: 12.5px; line-height: 1.55; }
.fw-hint + .fw-hint { margin-top: 6px; }

/* Bottom bar (last question only) */
.fw-foot { display: flex; align-items: center; justify-content: flex-end; gap: 12px; min-height: 52px; padding: 8px 16px; flex-shrink: 0;
  background: #fff; border-top: 1px solid ${UI.border}; }

/* Problem list drawer */
.fw-scrim { position: fixed; inset: 0; z-index: 9000; background: rgba(16,27,59,.08); opacity: 0; transition: opacity .2s ease; }
.fw-drawer { position: fixed; top: 0; right: 0; bottom: 0; z-index: 9001; display: flex; flex-direction: column; width: 400px; max-width: 92vw;
  background: #fff; border-left: 1px solid ${UI.border}; box-shadow: -12px 0 32px rgba(16,27,59,.10);
  transform: translateX(100%); transition: transform .22s ease; font-family: ${FONT}; color: ${UI.text}; }
.fw-drawer-root.is-open .fw-scrim { opacity: 1; }
.fw-drawer-root.is-open .fw-drawer { transform: translateX(0); }
.fw-drawer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 16px 12px 12px 20px; }
.fw-drawer-title { margin: 0; font-size: 16px; font-weight: 700; color: ${UI.navy}; }
.fw-drawer-sub { margin-top: 2px; font-size: 12.5px; color: ${UI.muted}; }
.fw-progress { height: 4px; margin: 0 20px 12px; border-radius: 999px; background: ${UI.hairline}; overflow: hidden; }
.fw-progress > span { display: block; height: 100%; border-radius: 999px; background: ${UI.green}; transition: width .25s ease; }
.fw-drawer-list { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 10px 16px; border-top: 1px solid ${UI.hairline}; }
.fw-prob { display: flex; align-items: flex-start; gap: 12px; width: 100%; margin-top: 4px; padding: 10px 12px; border: 1px solid transparent; border-radius: 8px;
  background: transparent; text-align: left; cursor: pointer; transition: background-color .12s ease, border-color .12s ease; }
.fw-prob:hover { background: ${UI.soft}; }
.fw-prob.is-current { background: ${UI.blueSoft}; border-color: ${UI.blueBorder}; }
.fw-prob-num { min-width: 22px; padding-top: 1px; font-size: 12.5px; font-weight: 600; color: ${UI.muted}; font-variant-numeric: tabular-nums; }
.fw-prob.is-current .fw-prob-num { color: ${UI.blueText}; }
.fw-prob-body { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.fw-prob-title { font-size: 13.5px; font-weight: 600; line-height: 1.4; color: ${UI.navy}; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.fw-prob-meta { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: ${UI.muted}; }
.fw-prob-meta > span { display: inline-flex; align-items: center; gap: 4px; }

/* Dialog + image zoom */
.fw-overlay { position: fixed; inset: 0; z-index: 9500; display: flex; align-items: center; justify-content: center; padding: 16px;
  background: rgba(16,27,59,.32); font-family: ${FONT}; }
.fw-dialog { width: 420px; max-width: 100%; border-radius: 10px; background: #fff; border: 1px solid ${UI.border}; box-shadow: 0 20px 48px rgba(16,27,59,.18); }
.fw-dialog-body { padding: 20px 20px 8px; }
.fw-dialog-title { margin: 0 0 8px; font-size: 16px; font-weight: 700; color: ${UI.navy}; }
.fw-dialog-text { margin: 0; font-size: 13.5px; line-height: 1.6; color: ${UI.text}; }
.fw-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; padding: 16px 20px 20px; }
.fw-zoom { position: relative; max-width: min(1100px, 94vw); max-height: 88vh; border-radius: 8px; background: #fff; padding: 8px; }
.fw-zoom img { display: block; max-width: 100%; max-height: calc(88vh - 16px); object-fit: contain; border-radius: 4px; }
.fw-zoom .fw-icon { position: absolute; top: -14px; right: -14px; border-radius: 999px; box-shadow: 0 2px 8px rgba(16,27,59,.18); }
`;

export function WorkspaceStyles() {
  return <style>{CSS}</style>;
}

// ─── Top bar ──────────────────────────────────────────────────────────────────
type TopBarProps = {
  onBack: () => void;
  trail: string[];
  title: string;
  onInfo: () => void;
  total: number;
  index: number;
  questionOpen: boolean;
  onToggleQuestion: () => void;
  listOpen: boolean;
  onOpenList: () => void;
  onPrev: () => void;
  onNext: () => void;
  prevDisabled: boolean;
  nextDisabled: boolean;
  prevLabel?: string;
  nextLabel?: string;
  onRun: () => void;
  onSubmit?: () => void;
  submitting?: boolean;
  submitDisabled?: boolean;
  submitTitle?: string;
  /** This question's submitted code is unchanged: Submit reads "Submitted". */
  submitted?: boolean;
  /** Save keeps the code on this computer (nothing is submitted); `saved`
   *  while the code is unchanged since the last Save. */
  onSave?: () => void;
  saved?: boolean;
  /** Mock Preview: an X at the far right closes it. */
  onClose?: () => void;
  // Timer / proctoring / messages (You Do) — sits before Run.
  extra?: React.ReactNode;
};

export function WorkspaceTopBar(p: TopBarProps) {
  const trail = p.trail.filter(Boolean);
  return (
    <>
    <header className="fw-top">
      <div className="fw-top-left">
        <button type="button" className="fw-icon fw-tip fw-tip-start" data-tip="Back" aria-label="Back" onClick={p.onBack}>
          <ArrowLeft size={17} />
        </button>
        <div className="fw-titles">
          <div className="fw-title-row">
            <h1 className="fw-title" title={p.title}>{p.title}</h1>
            <button type="button" className="fw-icon-sm fw-tip" data-tip="Exercise info" aria-label="Exercise info" onClick={p.onInfo}>
              <Info size={16} />
            </button>
          </div>
        </div>
      </div>

      <div className="fw-top-mid" role="group" aria-label="Question navigation">
        <button
          type="button"
          className={`fw-icon fw-tip${p.questionOpen ? ' is-on' : ''}`}
          data-tip={p.questionOpen ? 'Hide question' : 'Show question'}
          aria-label={p.questionOpen ? 'Hide question' : 'Show question'}
          aria-pressed={p.questionOpen}
          onClick={p.onToggleQuestion}
        >
          <FileText size={16} />
        </button>
        <button
          type="button"
          className={`fw-icon fw-tip${p.listOpen ? ' is-on' : ''}`}
          data-tip="Problem list"
          aria-label="Problem list"
          aria-haspopup="dialog"
          onClick={p.onOpenList}
        >
          <ListOrdered size={16} />
        </button>
        <span className="fw-count" aria-label={`Question ${p.index + 1} of ${p.total}`}>
          {p.total > 0 ? `${p.index + 1} / ${p.total}` : '0 / 0'}
        </span>
        <button type="button" className="fw-icon fw-tip" data-tip={p.prevLabel || 'Previous question'} aria-label={p.prevLabel || 'Previous question'} onClick={p.onPrev} disabled={p.prevDisabled}>
          <ChevronLeft size={17} />
        </button>
        <button type="button" className="fw-icon fw-tip" data-tip={p.nextLabel || 'Next question'} aria-label={p.nextLabel || 'Next question'} onClick={p.onNext} disabled={p.nextDisabled}>
          <ChevronRight size={17} />
        </button>
      </div>

      <div className="fw-top-right">
        {p.extra}
        <button type="button" className="fw-btn fw-run" onClick={p.onRun} title="Run your code and refresh the preview">
          <Play size={14} fill="currentColor" /> Run
        </button>
        {p.onSave && (
          <button
            type="button"
            className={`fw-btn fw-ghost${p.saved ? ' is-saved' : ''}`}
            onClick={p.onSave}
            title={p.saved ? 'Saved on this computer. Your code is here when you come back.' : 'Save your code. Nothing is submitted; it is here when you come back.'}
          >
            {p.saved ? <CheckCircle2 size={14} /> : <Save size={14} />}
            {p.saved ? 'Saved' : 'Save'}
          </button>
        )}
        {p.onSubmit && (
          <button type="button" className="fw-btn fw-submit" onClick={p.onSubmit} disabled={p.submitting || p.submitDisabled} title={p.submitTitle || 'Submit this question'}>
            {p.submitting ? <Loader2 size={15} className="animate-spin" /> : p.submitted ? <CheckCircle2 size={14} /> : <Send size={14} />}
            {p.submitting ? 'Submitting…' : p.submitted ? 'Submitted' : 'Submit'}
          </button>
        )}
        {p.onClose && (
          <button type="button" className="fw-icon fw-tip fw-tip-end" data-tip="Close preview" aria-label="Close preview" onClick={p.onClose}>
            <X size={17} />
          </button>
        )}
      </div>
    </header>
    {trail.length > 0 && (
      <nav className="fw-trail" aria-label="Breadcrumb" title={trail.join(' › ')}>
        {trail.map((t, i) => (
          <React.Fragment key={`${i}-${t}`}>
            {i > 0 && <ChevronRight size={11} aria-hidden="true" />}
            <span>{t}</span>
          </React.Fragment>
        ))}
      </nav>
    )}
    </>
  );
}

// ─── Problem list drawer ──────────────────────────────────────────────────────
export function ProblemListDrawer({ open, onClose, questions, currentIndex, statusOf, onSelect }: {
  open: boolean;
  onClose: () => void;
  questions: any[];
  currentIndex: number;
  statusOf: (index: number) => QuestionStatus;
  onSelect: (index: number) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [present, setPresent] = useState(open); // stays in the DOM while it slides out
  const [shown, setShown] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (open) {
      setPresent(true);
      const t = setTimeout(() => setShown(true), 20); // after the closed frame paints, so it slides in
      return () => clearTimeout(t);
    }
    setShown(false);
    const t = setTimeout(() => setPresent(false), 230);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  useEffect(() => {
    if (shown) listRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus({ preventScroll: false });
  }, [shown]);

  if (!mounted || !present) return null;
  const total = questions.length;
  const done = questions.reduce((n: number, _q: any, i: number) => n + (statusOf(i) === 'submitted' ? 1 : 0), 0);
  return createPortal(
    <div className={`fw-drawer-root${shown ? ' is-open' : ''}`}>
      <div className="fw-scrim" onClick={blinkOutside} aria-hidden="true" />
      <aside className="fw-drawer" role="dialog" aria-modal="true" aria-labelledby="fw-problem-list-title">
        <div className="fw-drawer-head">
          <div>
            <h2 className="fw-drawer-title" id="fw-problem-list-title">Problem List</h2>
            <div className="fw-drawer-sub">
              {total} {total === 1 ? 'question' : 'questions'} · {done} of {total} submitted
            </div>
          </div>
          <button data-modal-close type="button" className="fw-icon-sm fw-tip fw-tip-end" data-tip="Close" aria-label="Close problem list" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="fw-progress" aria-hidden="true">
          <span style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
        </div>
        <div className="fw-drawer-list" ref={listRef}>
          {questions.map((q: any, i: number) => {
            const st = STATUS[statusOf(i)];
            const d = difficultyOf(q?.difficulty);
            const current = i === currentIndex;
            return (
              <button
                key={questionKey(q, i)}
                type="button"
                className={`fw-prob${current ? ' is-current' : ''}`}
                aria-current={current ? 'true' : undefined}
                onClick={() => { onSelect(i); onClose(); }}
              >
                <span className="fw-prob-num">{String(i + 1).padStart(2, '0')}</span>
                <span className="fw-prob-body">
                  <span className="fw-prob-title">{q?.title || `Question ${i + 1}`}</span>
                  <span className="fw-prob-meta">
                    {d && <span style={{ color: d.fg, fontWeight: 600 }}>{d.label}</span>}
                    {d && <span aria-hidden="true">·</span>}
                    <span style={{ color: st.color }}>
                      <st.Icon size={13} aria-hidden="true" />
                      <span style={{ color: UI.muted }}>{st.label}</span>
                    </span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </aside>
    </div>,
    document.body,
  );
}

// ─── Question panel (docked left) ─────────────────────────────────────────────
export function QuestionPanel({ question, index, total, showMarks, onClose }: {
  question: any;
  index: number;
  total: number;
  showMarks: boolean;
  onClose: () => void;
}) {
  const [width, setWidth] = useState(360);
  const [dragging, setDragging] = useState(false);
  const drag = useRef({ x: 0, w: 360 });
  const [zoom, setZoom] = useState<string | null>(null);
  useEffect(() => {
    if (!dragging) return;
    const move = (e: MouseEvent) => {
      const max = Math.max(320, Math.round(window.innerWidth * 0.45));
      setWidth(Math.min(Math.max(280, drag.current.w + e.clientX - drag.current.x), max));
    };
    const up = () => setDragging(false);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    return () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [dragging]);

  const html = useMemo(() => questionHtml(question), [question]);
  const d = difficultyOf(question?.difficulty);
  const marks = showMarks ? Number(question?.score ?? question?.points ?? 0) || 0 : 0;
  const sampleIn = String(question?.sampleInput || '');
  const sampleOut = String(question?.sampleOutput || '');
  const examples = (Array.isArray(question?.testCases) ? question.testCases : [])
    .filter((t: any) => t && t.isHidden !== true)
    .map((t: any) => ({ input: String(t.input ?? ''), output: String(t.expectedOutput ?? t.output ?? '') }))
    .filter((t: any) => t.input || t.output)
    .slice(0, 3);
  const constraints: string[] = (Array.isArray(question?.constraints) ? question.constraints : []).filter(Boolean);
  const hints: string[] = (Array.isArray(question?.hints) ? question.hints : [])
    .map((h: any) => (h && typeof h === 'object' ? (h.isPublic === false ? '' : String(h.hintText || '')) : String(h || '')))
    .filter(Boolean);

  return (
    <>
      <section className="fw-qpanel" style={{ width }} aria-label="Question">
        <div className="fw-pane-head">
          <span className="fw-pane-title"><FileText size={15} /> Question {index + 1}{total > 1 ? ` of ${total}` : ''}</span>
          <button type="button" className="fw-icon-sm fw-tip fw-tip-end" data-tip="Hide question" aria-label="Hide question" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div
          className="fw-qbody"
          onClick={(e) => {
            const el = e.target as HTMLElement;
            if (el.tagName === 'IMG') setZoom((el as HTMLImageElement).src);
          }}
        >
          <h2 className="fw-qtitle">{question?.title || `Question ${index + 1}`}</h2>
          {(d || marks > 0) && (
            <div className="fw-qmeta">
              {d && <span style={{ color: d.fg }}>{d.label}</span>}
              {d && marks > 0 && <span aria-hidden="true">·</span>}
              {marks > 0 && <span>{marks} {marks === 1 ? 'mark' : 'marks'}</span>}
            </div>
          )}
          {html
            ? <div className="fw-prose" dangerouslySetInnerHTML={{ __html: html }} />
            : <p className="fw-prose" style={{ color: UI.muted }}>No description for this question.</p>}

          {(sampleIn || sampleOut) && (
            <div className="fw-qsection">
              <h3>Sample input &amp; output</h3>
              <div className="fw-qbox">
                {sampleIn && <div className="fw-qbox-row"><div className="fw-qbox-label">Input</div><pre>{sampleIn}</pre></div>}
                {sampleOut && <div className="fw-qbox-row"><div className="fw-qbox-label">Output</div><pre>{sampleOut}</pre></div>}
              </div>
            </div>
          )}

          {examples.length > 0 && (
            <div className="fw-qsection">
              <h3>Examples</h3>
              {examples.map((ex: { input: string; output: string }, i: number) => (
                <div className="fw-qbox" key={i}>
                  <div className="fw-qbox-row"><div className="fw-qbox-label">Input</div><pre>{ex.input || '(empty)'}</pre></div>
                  <div className="fw-qbox-row"><div className="fw-qbox-label">Expected output</div><pre>{ex.output || '(empty)'}</pre></div>
                </div>
              ))}
            </div>
          )}

          {constraints.length > 0 && (
            <div className="fw-qsection">
              <h3>{isReactQuestion(question) ? 'Requirements' : 'Constraints'}</h3>
              <ul className="fw-prose" style={{ listStyle: 'disc', paddingLeft: 20, margin: 0 }}>
                {constraints.map((c, i) => <li key={i}>{c}</li>)}
              </ul>
            </div>
          )}

          {hints.length > 0 && (
            <div className="fw-qsection">
              <h3>Hints</h3>
              {hints.map((h, i) => <div className="fw-hint" key={i}>{h}</div>)}
            </div>
          )}
        </div>
      </section>
      <div
        className={`fw-divider${dragging ? ' is-active' : ''}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the question panel"
        title="Drag to resize"
        onMouseDown={(e) => { e.preventDefault(); drag.current = { x: e.clientX, w: width }; setDragging(true); }}
      />
      {zoom && <ImageZoom src={zoom} onClose={() => setZoom(null)} />}
    </>
  );
}

export function ImageZoom({ src, onClose }: { src: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fw-overlay" onClick={blinkOutside}>
      <div className="fw-zoom" onClick={(e) => e.stopPropagation()}>
        <img src={src} alt="Question image, enlarged" />
        <button data-modal-close type="button" className="fw-icon" aria-label="Close image" onClick={onClose}><X size={16} /></button>
      </div>
    </div>,
    document.body,
  );
}

// ─── Bottom bar + confirmation ────────────────────────────────────────────────
export function SubmitExerciseBar({ label, onClick, busy, done }: {
  label: string;
  onClick: () => void;
  busy?: boolean;
  done?: boolean;
}) {
  return (
    <footer className="fw-foot">
      <button type="button" className="fw-btn fw-finish" onClick={onClick} disabled={busy || done}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
        {done ? 'Submitted' : label}
      </button>
    </footer>
  );
}

export function ConfirmDialog({ open, title, children, confirmLabel, busy, onConfirm, onCancel }: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fw-overlay" onClick={blinkOutside}>
      <div className="fw-dialog" role="alertdialog" aria-modal="true" aria-labelledby="fw-confirm-title" onClick={(e) => e.stopPropagation()}>
        <div className="fw-dialog-body">
          <h2 className="fw-dialog-title" id="fw-confirm-title">{title}</h2>
          <div className="fw-dialog-text">{children}</div>
        </div>
        <div className="fw-dialog-actions">
          <button type="button" className="fw-btn fw-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="fw-btn fw-finish" onClick={onConfirm} disabled={busy} ref={confirmRef}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ─── Overflow menu (pane headers) ─────────────────────────────────────────────
export type MenuItem = { label: string; icon?: React.ReactNode; note?: string; onClick: () => void; disabled?: boolean };

export function OverflowMenu({ items, label = 'More actions' }: { items: MenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="fw-menu-wrap" ref={ref}>
      <button
        type="button"
        className={`fw-icon-sm fw-tip fw-tip-end${open ? ' is-on' : ''}`}
        data-tip={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div className="fw-menu" role="menu">
          {items.map((it, i) => (
            <button
              key={i}
              type="button"
              role="menuitem"
              className="fw-menu-item"
              disabled={it.disabled}
              onClick={() => { setOpen(false); it.onClick(); }}
            >
              {it.icon}
              <span>{it.label}</span>
              {it.note && <span className="fw-menu-note">{it.note}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Breadcrumb trail ─────────────────────────────────────────────────────────
// Course › Topic … › We Do › Practical, from the page's hierarchy.
export const workspaceTrail = (hierarchy: string[] | undefined, category?: string, subcategory?: string): string[] => {
  const method = ({ We_Do: 'We Do', You_Do: 'You Do', I_Do: 'I Do' } as Record<string, string>)[String(category || '')] || '';
  const activity = String(subcategory || '').replace(/[_-]+/g, ' ').trim();
  const nice = activity ? activity.charAt(0).toUpperCase() + activity.slice(1) : '';
  return [...(hierarchy || []), method, nice].map((s) => String(s || '').trim()).filter(Boolean);
};
