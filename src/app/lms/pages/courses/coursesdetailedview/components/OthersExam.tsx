"use client";
import { getToken } from "@/lib/session";
import { count as queuedCount, enqueue, newClientEventId } from "./YouDo/attemptStorage";
import { useAttemptSession, type SavedAnswer } from "./YouDo/useAttemptSession";

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  AlertTriangle, ArrowUpDown, Award, Check, CheckCircle, ChevronRight, CloudUpload, Info, Paperclip,
  CloudCheck, CloudOff, Lock, PenLine, RefreshCw, Trash2, Upload, X, Loader2, CheckCircle2,
  AlertCircle, Download, FileText, Eye,
} from 'lucide-react';
import OthersNotionEditor, { PageData } from '../../reviewSubmission/components/OthersNotionEditor';
import ExerciseInfoModals from './ExerciseInfoModals';
import ProblemNavigator from './ProblemNavigator';
import { CountdownPill } from './multi-file/CountdownPill';
import { activityNoun, capitalizeNoun } from '@/lib/activityKind';
import toast from 'react-hot-toast';
import ConnectionStatusBanner from "./YouDo/ConnectionStatusBanner";
import { isConnectionLost } from "./YouDo/connectionPause";
import UploadedPdfPreview from "./UploadedPdfPreview";
import { API_ORIGIN } from '@/lib/apiBase'
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink";

// ─── Types ────────────────────────────────────────────────────────────────────

interface OthersAttachment { name: string; url: string; mimeType: string; }
type OthersImageEntry = string | { url: string; alt?: string; alignment?: string; sizePercent?: number };
interface OthersDescription { text?: string; html?: string; images?: OthersImageEntry[]; attachments?: OthersAttachment[]; }
interface FileUploadSettings { allowMultiple?: boolean; maxFiles?: number; maxFileSizeMB?: number; allowedTypes?: string[]; }
interface NotionSettings {
  allowBold?: boolean; allowItalic?: boolean; allowUnderline?: boolean;
  allowBulletList?: boolean; allowNumberedList?: boolean; allowHeadings?: boolean;
  allowTable?: boolean; allowImage?: boolean; allowCode?: boolean; allowLinks?: boolean;
}
interface OthersContentBlock {
  id: string; type: 'text' | 'image';
  value?: string; url?: string;
  alignment?: 'left' | 'center' | 'right'; sizePercent?: number;
}
interface OthersQuestionAttachment { name: string; url: string; mimeType: string; }
interface OthersQuestion {
  _id: string; questionType: string; othersQuestionType: 'notion' | 'file-upload';
  title: string; description?: string | OthersDescription; difficulty?: string;
  score?: number; isRequired?: boolean;
  questionContent?: OthersContentBlock[];        // content blocks (text + image)
  attachments?: OthersQuestionAttachment[];      // teacher paperclip attachments
  descriptionImageUrl?: string;                  // legacy
  descriptionImageAlignment?: 'left' | 'center' | 'right';
  descriptionImageSizePercent?: number;
  fileUploadSettings?: FileUploadSettings; notionSettings?: NotionSettings;
}
interface StudentFileAnswer { name: string; url: string; mimeType: string; }
interface StudentAnswer {
  type: 'notion' | 'file-upload';
  html?: string;
  notionPages?: PageData[];
  files?: StudentFileAnswer[];
}
// ─── Student "Other" exercise (file upload / written response) ───────────────
// Every answer is saved to the server as soon as it changes — a file the moment
// it is uploaded or removed, a written answer a moment after typing stops — and
// a copy is kept on this device. Opening the exercise again shows what was
// saved, so nothing is lost when a student leaves before Finish. Finish sends
// each answer once more as the final copy, then the final-submission flag.
interface OthersExamProps {
  exercise: any; courseId: string; courseName: string;
  nodeId: string; nodeName: string; nodeType: string;
  studentId: string; category: string; subcategory: string;
  hierarchy: string[]; onClose: () => void;
  /** Trainer's Mock Preview: this same screen inside a dialog. Nothing is
   *  saved, no attempt is opened, and a picked file stays in the browser. */
  preview?: boolean;
}

type SaveStatus = 'saving' | 'saved' | 'queued' | 'error';
interface SaveInfo { status: SaveStatus; at?: number }
type SendResult = 'saved' | 'queued' | 'locked' | 'error';

const NOTION_SAVE_DELAY_MS = 1200;

// The multi-file code editor's look (multi-file-code-editor.tsx), so an Other
// exercise and a coding exercise feel like one workspace.
const FONT = "'Poppins', -apple-system, BlinkMacSystemFont, sans-serif";
const UI = {
  page: '#FBFAF7', panel: '#FFFFFF', border: '#E7E5DF', hairline: '#EFEDE8', navy: '#101B3B', text: '#344054',
  muted: '#667085', teal: '#009F9A', tealDark: '#0F766E', tealBorder: '#7FD0C4', mint: '#E8F6F3', soft: '#F7F6F3',
} as const;
const DIFF_BADGE: Record<string, { bg: string; fg: string; label: string }> = {
  easy: { bg: '#E7F7EE', fg: '#157F3C', label: 'Easy' },
  medium: { bg: '#FFF4D6', fg: '#8A6100', label: 'Medium' },
  hard: { bg: '#FDECEC', fg: '#B42318', label: 'Hard' },
};
const toolBtn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', borderRadius: 6,
  border: `1px solid ${UI.border}`, background: UI.panel, color: UI.navy, fontSize: 12.5, fontWeight: 600,
  fontFamily: FONT, cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap',
};
const toolIconBtn = (active: boolean): React.CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 6,
  border: `1px solid ${active ? UI.tealBorder : UI.border}`, background: active ? UI.mint : UI.panel,
  color: active ? UI.tealDark : UI.text, cursor: 'pointer', flexShrink: 0,
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

const ALLOWED_TYPE_MAP: Record<string, string> = {
  pdf: '.pdf,application/pdf',
  docx: '.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: '.xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: '.ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation',
  image: '.jpg,.jpeg,.png,.gif,.webp,image/*',
  zip: '.zip,.rar,.7z', txt: '.txt,text/plain', csv: '.csv,text/csv', mp4: '.mp4,.mov,.avi,video/*',
};

function buildAcceptString(allowedTypes: string[] = []): string {
  if (!allowedTypes.length) return '*/*';
  return allowedTypes.flatMap(t => (ALLOWED_TYPE_MAP[t] || t).split(',')).join(',');
}

// Validate a file against allowed types setting
const MIME_TYPE_MAP: Record<string, string[]> = {
  pdf: ['application/pdf'],
  docx: ['application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  pptx: ['application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  image: ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
  zip: ['application/zip', 'application/x-zip-compressed', 'application/x-rar-compressed'],
  txt: ['text/plain'],
  csv: ['text/csv', 'application/csv'],
  mp4: ['video/mp4', 'video/quicktime', 'video/x-msvideo'],
};
const EXT_MAP: Record<string, string[]> = {
  pdf: ['.pdf'], docx: ['.doc', '.docx'], xlsx: ['.xls', '.xlsx'],
  pptx: ['.ppt', '.pptx'], image: ['.jpg', '.jpeg', '.png', '.gif', '.webp'],
  zip: ['.zip', '.rar', '.7z'], txt: ['.txt'], csv: ['.csv'], mp4: ['.mp4', '.mov', '.avi'],
};

function isFileTypeAllowed(file: File, allowedTypes: string[]): boolean {
  if (!allowedTypes.length) return true;
  const mime = file.type.toLowerCase();
  const ext = '.' + file.name.split('.').pop()!.toLowerCase();
  return allowedTypes.some(t => {
    const mimes = MIME_TYPE_MAP[t] || [];
    const exts = EXT_MAP[t] || [];
    return mimes.some(m => mime.includes(m)) || exts.includes(ext);
  });
}

function getTypeLabel(allowedTypes: string[]): string {
  return allowedTypes.map(t => t.toUpperCase()).join(', ');
}

function getFileIcon(mimeType: string): string {
  if (!mimeType) return '📎';
  if (mimeType.includes('pdf')) return '📄';
  if (mimeType.includes('word') || mimeType.includes('doc')) return '📝';
  if (mimeType.includes('excel') || mimeType.includes('sheet') || mimeType.includes('csv')) return '📊';
  if (mimeType.includes('powerpoint') || mimeType.includes('presentation')) return '📋';
  if (mimeType.startsWith('image/')) return '🖼️';
  if (mimeType.startsWith('video/')) return '🎥';
  if (mimeType.includes('zip') || mimeType.includes('rar')) return '🗜️';
  return '📎';
}

/** A file's kind as a small coloured tile: PDF, DOC, XLS … */
const FileTile: React.FC<{ name: string; mimeType?: string }> = ({ name, mimeType = '' }) => {
  const ext = (name.includes('.') ? name.split('.').pop() || '' : '').toLowerCase();
  const [bg, fg] = ext === 'pdf' || mimeType.includes('pdf') ? ['#FDECEC', '#B42318']
    : /^docx?$/.test(ext) ? ['#EAF2FF', '#1D4ED8']
      : /^(xlsx?|csv)$/.test(ext) ? ['#E7F7EE', '#157F3C']
        : /^pptx?$/.test(ext) ? ['#FFF1E6', '#C2410C']
          : mimeType.startsWith('image/') ? ['#F3EEFF', '#6D28D9']
            : ['#F2F4F7', '#475467'];
  return (
    <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 8, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: bg, color: fg, fontSize: 10, fontWeight: 700, letterSpacing: 0.2 }}>
      {ext && ext.length <= 4 ? ext.toUpperCase() : <Paperclip size={15} />}
    </span>
  );
};

function parseDescription(desc: string | OthersDescription | undefined): OthersDescription {
  if (!desc) return {};
  if (typeof desc === 'string') return { text: desc, html: desc };
  return desc;
}

// ─── Injected styles ──────────────────────────────────────────────────────────

const STYLES = `
  .oe-root { font-family: 'Poppins', -apple-system, BlinkMacSystemFont, sans-serif; }
  .oe-scroll::-webkit-scrollbar { width: 5px; }
  .oe-scroll::-webkit-scrollbar-track { background: transparent; }
  .oe-resizer:hover > .oe-resizer-line { border-color: #6366f1 !important; }
  .oe-resizer:hover > .oe-resizer-handle { background: #6366f1 !important; height: 48px !important; }
  .oe-scroll::-webkit-scrollbar-thumb { background: #d1d5db; border-radius: 4px; }
  .oe-scroll::-webkit-scrollbar-thumb:hover { background: #9ca3af; }
  .oe-editor:empty::before { content: attr(data-placeholder); color: #9ca3af; pointer-events: none; }
  .oe-editor:focus { outline: none; }
  .oe-fmt-btn { padding: 5px 9px; border: none; background: transparent; border-radius: 6px; cursor: pointer; font-size: 13px; font-weight: 700; color: #6b7280; transition: background 0.12s, color 0.12s; line-height: 1; }
  .oe-fmt-btn:hover { background: #f3f4f6; color: #111827; }
  .oe-fmt-btn.active { background: #fef3c7; color: #92400e; }
  .oe-upload-zone { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 220px; padding: 32px 20px; border-radius: 10px; cursor: pointer; border: 1.5px dashed #C9C6BD; background: #FFFFFF; text-align: center; transition: border-color 0.15s, background 0.15s; }
  .oe-upload-zone.compact { min-height: 0; padding: 18px 20px; }
  .oe-upload-zone:not(.off):hover, .oe-upload-zone.drag { border-color: #009F9A; background: #F3FBF9; }
  .oe-upload-zone:focus-visible { outline: 2px solid #009F9A; outline-offset: 2px; }
  .oe-att:hover { border-color: #7FD0C4 !important; background: #E8F6F3 !important; }
  .oe-att-chip { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 20px; background: #E8F6F3; border: 1px solid #7FD0C4; font-size: 11.5px; font-weight: 600; color: #0F766E; text-decoration: none; max-width: 220px; }
  /* Below lg the question stacks above the answer. */
  @media (max-width: 1023px) {
    .oe-body { flex-direction: column !important; }
    .oe-body > .oe-question { width: auto !important; max-height: 45%; border-right: none !important; border-bottom: 1px solid #E7E5DF; }
    .oe-body > .oe-resizer { display: none !important; }
    .oe-body > .oe-answer { min-height: 0; }
  }
`;

function injectStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('oe-styles')) return;
  const el = document.createElement('style');
  el.id = 'oe-styles';
  el.textContent = STYLES;
  document.head.appendChild(el);
}

// ─── Question Attachments (teacher paperclip files) ──────────────────────────

const QuestionAttachments: React.FC<{ attachments: OthersQuestionAttachment[] }> = ({ attachments }) => {
  const [previewAtt, setPreviewAtt] = useState<OthersQuestionAttachment | null>(null);
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h3 style={{ fontSize: 14.5, fontWeight: 700, color: UI.navy, margin: 0 }}>
          Attachments
        </h3>
        {attachments.map((att, idx) => (
          <button key={idx} type="button" className="oe-att"
            onClick={() => setPreviewAtt(att)}
            title={`Open ${att.name}`}
            style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 8, textAlign: 'left',
              background: UI.panel, border: `1px solid ${UI.border}`, cursor: 'pointer', width: '100%', fontFamily: 'inherit',
            }}
          >
            <FileTile name={att.name} mimeType={att.mimeType} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, color: UI.navy, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{att.name}</span>
            <Eye style={{ width: 15, height: 15, color: UI.muted, flexShrink: 0 }} />
          </button>
        ))}
      </div>
      {previewAtt && (
        <FilePreviewModal
          file={{ name: previewAtt.name, url: previewAtt.url, mimeType: previewAtt.mimeType }}
          onClose={() => setPreviewAtt(null)}
        />
      )}
    </>
  );
};

// ─── Description Block ────────────────────────────────────────────────────────

const DescriptionBlock: React.FC<{ description: string | OthersDescription | undefined }> = ({ description }) => {
  const desc = parseDescription(description);
  const hasContent = desc.html || desc.text || desc.images?.length || desc.attachments?.length;
  if (!hasContent) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 6 }}>
      {(desc.html || desc.text) && (
        <div
          style={{ fontSize: 14, color: '#4b5563', lineHeight: 1.75 }}
          dangerouslySetInnerHTML={{ __html: desc.html || desc.text || '' }}
        />
      )}
      {!!desc.images?.length && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {desc.images.map((entry, i) => {
            const imgUrl   = typeof entry === 'string' ? entry : entry.url;
            const imgSize  = typeof entry === 'object' && typeof entry.sizePercent === 'number' ? entry.sizePercent : 60;
            const imgAlign = typeof entry === 'object' ? (entry.alignment || 'center') : 'center';
            const justify  = imgAlign === 'left' ? 'flex-start' : imgAlign === 'right' ? 'flex-end' : 'center';
            return (
              <div key={i} style={{ display: 'flex', justifyContent: justify }}>
                <img src={imgUrl} alt=""
                  style={{ width: `${imgSize}%`, height: 'auto', objectFit: 'contain', borderRadius: 8, border: '1px solid #e5e7eb', display: 'block' }} />
              </div>
            );
          })}
        </div>
      )}
      {!!desc.attachments?.length && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {desc.attachments.map((att, i) => (
            <a key={i} href={att.url} target="_blank" rel="noopener noreferrer" className="oe-att-chip">
              <span>{getFileIcon(att.mimeType)}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{att.name}</span>
              <Download style={{ width: 10, height: 10, flexShrink: 0 }} />
            </a>
          ))}
        </div>
      )}
    </div>
  );
};

const uid = () => Math.random().toString(36).slice(2, 10);
const plainText = (html: string) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').trim();

/** True when the answer holds something the student made. */
function answerFilled(a?: StudentAnswer | null): boolean {
  if (!a) return false;
  if (a.type === 'file-upload') return (a.files?.length || 0) > 0;
  if (a.notionPages?.length) {
    // A page renamed by the student counts too ("Page 1" is the editor's own).
    return a.notionPages.some(p => !/^\s*(Page \d+|Untitled)?\s*$/i.test(plainText(p.title || '')) || (p.blocks || []).some((b: any) => {
      if (b?.type === 'image') return !!b.content;
      if (b?.type === 'table') return Array.isArray(b.metadata?.data) && b.metadata.data.some((r: any[]) => (r || []).some(c => String(c ?? '').trim()));
      return !!plainText(b?.content || '');
    }));
  }
  return !!plainText(a.html || '');
}

/** A saved server answer → the page's answer for that question (null = nothing saved). */
function answerFromSaved(q: OthersQuestion, s: SavedAnswer | undefined): StudentAnswer | null {
  if (!s) return null;
  if (q.othersQuestionType === 'file-upload') {
    const files = (Array.isArray(s.othersFiles) ? s.othersFiles : [])
      .filter((f: any) => f && typeof f.url === 'string' && f.url)
      .map((f: any) => ({
        name: String(f.name || decodeURIComponent(String(f.url).split('/').pop() || '') || 'File'),
        url: String(f.url),
        mimeType: String(f.mimeType || ''),
      }));
    return files.length ? { type: 'file-upload', files } : null;
  }
  if (Array.isArray(s.notionPages) && s.notionPages.length) return { type: 'notion', notionPages: s.notionPages as PageData[] };
  const code = typeof s.code === 'string' ? s.code : '';
  if (plainText(code) && !code.trim().startsWith('{')) {
    // An older written answer stored as HTML: shown as the first page.
    return { type: 'notion', notionPages: [{ id: uid(), title: 'Page 1', blocks: [{ _uid: uid(), type: 'text', content: code } as any] }] };
  }
  return null;
}

// ── This device's copy of the answers (fills the gap while a save is pending) ─
interface DraftEntry { answer: StudentAnswer | null; at: number; synced: boolean }
const draftKeyOf = (studentId: string, exerciseId: string) => `others_draft_${studentId || 'me'}_${exerciseId}`;
function readDrafts(key: string): Record<string, DraftEntry> {
  try {
    const raw = localStorage.getItem(key);
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
}
function writeDraft(key: string, qId: string, entry: DraftEntry) {
  try {
    const all = readDrafts(key);
    all[qId] = entry;
    localStorage.setItem(key, JSON.stringify(all));
  } catch { /* storage full / blocked — the server copy still counts */ }
}
function clearDrafts(key: string) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

const messageOf = (json: any): string => {
  const m = json?.message;
  if (typeof m === 'string') return m;
  if (Array.isArray(m) && m[0]?.value) return String(m[0].value);
  return '';
};

/** POST one file to question storage, reporting upload progress. */
function uploadQuestionFile(
  file: File, onProgress: (pct: number) => void,
): Promise<{ ok: true; url: string; name?: string; mimeType?: string } | { ok: false; message: string }> {
  return new Promise(resolve => {
    try {
      const token = getToken() || localStorage.getItem('token') || '';
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_ORIGIN}/upload/question-file`);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100))); };
      xhr.onload = () => {
        let json: any = {};
        try { json = JSON.parse(xhr.responseText || '{}'); } catch { /* not JSON */ }
        if (xhr.status >= 200 && xhr.status < 300 && json?.success && json?.url) {
          resolve({ ok: true, url: json.url, name: json.name, mimeType: json.mimeType });
        } else {
          resolve({ ok: false, message: messageOf(json) || (xhr.status === 413 ? 'the file is too large' : `upload failed (${xhr.status || 'network'})`) });
        }
      };
      xhr.onerror = () => resolve({ ok: false, message: 'network error — check your connection and try again' });
      const fd = new FormData();
      fd.append('file', file);
      xhr.send(fd);
    } catch (e: any) {
      resolve({ ok: false, message: e?.message || 'upload failed' });
    }
  });
}

/** One answer write to /courses/answers/submit (multipart, as the server expects). */
async function postAnswer(body: Record<string, any>): Promise<{ ok: boolean; status: number }> {
  try {
    const token = getToken() || localStorage.getItem('token') || '';
    const fd = new FormData();
    Object.entries(body).forEach(([k, v]) => { if (v !== undefined && v !== null) fd.append(k, String(v)); });
    const res = await fetch(`${API_ORIGIN}/courses/answers/submit`, {
      method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd,
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

/** The student's saved answers for this exercise in a category other than You Do
 *  (the attempt hook reads the You Do bucket). Needs the attempt the hook started. */
async function fetchSavedAnswers(p: { exerciseId: string; courseId: string; category: string; subcategory: string }): Promise<SavedAnswer[]> {
  try {
    const token = getToken() || localStorage.getItem('token') || '';
    const qs = new URLSearchParams({ exerciseId: p.exerciseId, courseId: p.courseId, category: p.category, subcategory: p.subcategory || '' });
    const res = await fetch(`${API_ORIGIN}/courses/attempt/state?${qs.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return [];
    const j = await res.json().catch(() => ({}));
    return Array.isArray(j?.savedAnswers) ? j.savedAnswers : [];
  } catch {
    return [];
  }
}


/** Saved / Saving… / Not saved, for the question on screen. */
const SaveState: React.FC<{ status: SaveStatus | 'readonly' | 'empty' | 'answered'; onRetry: () => void }> = ({ status, onRetry }) => {
  const base: React.CSSProperties = { marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' };
  if (status === 'readonly') return <span style={{ ...base, color: UI.text }}><Lock size={13} /> Submitted</span>;
  if (status === 'saving') return <span style={{ ...base, color: UI.muted }}><Loader2 size={13} className="animate-spin" /> Saving…</span>;
  if (status === 'saved') return <span style={{ ...base, color: '#157F3C' }}><CloudCheck size={14} /> Saved</span>;
  if (status === 'answered') return <span style={{ ...base, color: '#157F3C' }}><CheckCircle size={14} /> Answered</span>;
  if (status === 'queued') return <span style={{ ...base, color: '#B54708' }} title="Kept on this device. It is sent as soon as the connection is back."><CloudOff size={14} /> Waiting for connection</span>;
  if (status === 'error') return (
    <span style={{ ...base, color: '#B42318' }}><AlertCircle size={14} /> Not saved
      <button type="button" onClick={onRetry} style={{ ...toolBtn, height: 26, padding: '0 8px', fontSize: 12, marginLeft: 4 }}><RefreshCw size={12} /> Try again</button>
    </span>
  );
  return <span style={{ ...base, color: UI.muted }}>Not answered yet</span>;
};

// ─── File Upload Answer ───────────────────────────────────────────────────────

// ─── File Preview Modal ───────────────────────────────────────────────────────

/** Returns true if the file is a Word / Excel / PowerPoint document */
function isOfficeFile(mime: string, name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  const officeExts = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
  const officeMimes = [
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ];
  return officeExts.includes(ext) || officeMimes.some(m => mime.includes(m));
}

/** Microsoft Office Online viewer URL — file.url must be publicly reachable */
function officeViewerUrl(fileUrl: string): string {
  return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(fileUrl)}`;
}

const FilePreviewModal: React.FC<{
  file: StudentFileAnswer;
  onClose: () => void;
}> = ({ file, onClose }) => {
  const mime = file.mimeType || '';
  const nameLower = file.name.toLowerCase();
  const isPdf = mime.includes('pdf') || nameLower.endsWith('.pdf');
  const isImage = mime.startsWith('image/');
  const isVideo = mime.startsWith('video/');
  const isText = mime.includes('text/plain') || nameLower.endsWith('.txt') || nameLower.endsWith('.csv');
  const isOffice = !isPdf && !isImage && !isVideo && !isText && isOfficeFile(mime, file.name);

  const [textContent, setTextContent] = useState<string | null>(null);
  const [officeError, setOfficeError] = useState(false);

  useEffect(() => {
    if (isText) {
      fetch(file.url).then(r => r.text()).then(setTextContent).catch(() => setTextContent(null));
    }
  }, [file.url, isText]);

  // Decide padding for the content area
  const noPad = isPdf || isImage || isVideo || isOffice;

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
    }} onClick={blinkOutside}>
      <div style={{
        background: '#fff', borderRadius: 14, width: '100%', maxWidth: 920,
        maxHeight: '92vh', display: 'flex', flexDirection: 'column',
        boxShadow: '0 24px 64px rgba(0,0,0,0.3)', overflow: 'hidden',
      }}>
        {/* ── Header ── */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '14px 18px', borderBottom: '1px solid #f0f0f0',
          background: '#fafafa', flexShrink: 0,
        }}>
          <span style={{ fontSize: 22 }}>{getFileIcon(mime)}</span>
          <span style={{
            flex: 1, fontSize: 14, fontWeight: 700, color: '#111827',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            fontFamily: 'inherit',
          }}>{file.name}</span>
          <a href={file.url} target="_blank" rel="noopener noreferrer" download={file.name}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600,
              background: '#fff7ed', color: '#f97316', border: '1px solid #fed7aa',
              textDecoration: 'none', flexShrink: 0,
            }}>
            <Download style={{ width: 13, height: 13 }} /> Download
          </a>
          <button data-modal-close onClick={onClose} style={{
            background: 'none', border: 'none', cursor: 'pointer', padding: 6,
            borderRadius: 8, display: 'flex', color: '#6b7280', flexShrink: 0,
          }}>
            <X style={{ width: 18, height: 18 }} />
          </button>
        </div>

        {/* ── Content ── */}
        <div style={{ flex: 1, overflow: 'auto', padding: noPad ? 0 : 20 }}>

          {/* PDF */}
          {/* A storage PDF in an <iframe> is blocked by these pages' COEP: drawn with pdf.js */}
          {isPdf && <UploadedPdfPreview url={file.url} name={file.name} height="78vh" framed={false} />}

          {/* Image */}
          {isImage && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, minHeight: 300 }}>
              <img src={file.url} alt={file.name}
                style={{ maxWidth: '100%', maxHeight: '72vh', objectFit: 'contain', borderRadius: 8 }} />
            </div>
          )}

          {/* Video */}
          {isVideo && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
              <video src={file.url} controls style={{ maxWidth: '100%', maxHeight: '68vh', borderRadius: 8 }} />
            </div>
          )}

          {/* Plain text / CSV */}
          {isText && (
            textContent !== null
              ? <pre style={{
                fontSize: 13, color: '#374151', lineHeight: 1.8, whiteSpace: 'pre-wrap',
                wordBreak: 'break-word', fontFamily: 'ui-monospace, monospace', margin: 0,
              }}>{textContent}</pre>
              : <div style={{ padding: 32, textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>Loading…</div>
          )}

          {/* Office files — Word / Excel / PowerPoint via MS Office Online viewer */}
          {isOffice && !officeError && (
            <div style={{ position: 'relative', width: '100%', height: '78vh' }}>
              <iframe
                src={officeViewerUrl(file.url)}
                style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                title={file.name}
                // These pages send COEP: Microsoft's viewer loads only as a credentialless frame.
                {...{ credentialless: '' }}
                onError={() => setOfficeError(true)}
              />
              {/* Subtle note */}
              <div style={{
                position: 'absolute', bottom: 0, left: 0, right: 0,
                padding: '6px 14px', background: 'rgba(249,250,251,0.92)',
                borderTop: '1px solid #f0f0f0', fontSize: 11, color: '#9ca3af',
                textAlign: 'center',
              }}>
                Previewed via Microsoft Office Online · File must be publicly accessible
              </div>
            </div>
          )}

          {/* Office viewer failed OR unknown type */}
          {(!isPdf && !isImage && !isVideo && !isText && (!isOffice || officeError)) && (
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center',
              justifyContent: 'center', gap: 16, padding: 48, textAlign: 'center',
            }}>
              <span style={{ fontSize: 56 }}>{getFileIcon(mime)}</span>
              <p style={{ fontSize: 15, fontWeight: 600, color: '#374151', margin: 0 }}>
                {officeError ? 'Office preview unavailable' : 'Preview not available for this file type'}
              </p>
              <p style={{ fontSize: 13, color: '#6b7280', margin: 0, maxWidth: 340 }}>
                {officeError
                  ? 'The file could not be loaded by the Office viewer. This usually means the file URL is not publicly accessible.'
                  : 'Download the file to view its contents.'}
              </p>
              <a href={file.url} target="_blank" rel="noopener noreferrer" download={file.name}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '10px 20px', borderRadius: 8, fontSize: 13, fontWeight: 700,
                  background: '#f97316', color: '#fff', textDecoration: 'none',
                  boxShadow: '0 2px 8px rgba(249,115,22,0.3)',
                }}>
                <Download style={{ width: 15, height: 15 }} /> Download {file.name}
              </a>
            </div>
          )}

        </div>
      </div>
    </div>
  );
};

// ─── File Upload Answer Area ──────────────────────────────────────────────────
const FileUploadAnswerArea: React.FC<{
  settings: FileUploadSettings; files: StudentFileAnswer[];
  onFilesChange: (files: StudentFileAnswer[]) => void;
  /** Submitted: the files are only shown. */
  readOnly?: boolean;
  disabled?: boolean; questionId: string; preview?: boolean;
}> = ({ settings, files, onFilesChange, disabled, readOnly, preview }) => {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [previewFile, setPreviewFile] = useState<StudentFileAnswer | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const maxFiles = settings.allowMultiple ? (settings.maxFiles || 5) : 1;
  // The server takes at most 100 MB per file, whatever an older question says.
  const maxSizeMB = Math.min(settings.maxFileSizeMB || 10, 100);
  const allowedTypes = settings.allowedTypes || [];
  const atLimit = files.length >= maxFiles;

  // `kept` = the files so far: several files picked at once are added one by
  // one, and the `files` prop doesn't change until the screen is drawn again.
  const doUpload = async (file: File, kept: StudentFileAnswer[]): Promise<string | null> => {
    // ── Validate type ──────────────────────────────────────────────────────────
    if (allowedTypes.length && !isFileTypeAllowed(file, allowedTypes)) {
      return `"${file.name}" is not allowed. Accepted: ${getTypeLabel(allowedTypes)}.`;
    }
    // ── Validate size ──────────────────────────────────────────────────────────
    if (file.size > maxSizeMB * 1024 * 1024) {
      return `"${file.name}" exceeds the ${maxSizeMB} MB limit.`;
    }
    // ── Validate count ─────────────────────────────────────────────────────────
    if (kept.length >= maxFiles) {
      return `Maximum ${maxFiles} file${maxFiles > 1 ? 's' : ''} allowed.`;
    }
    // Mock Preview: the file stays in this browser.
    if (preview) {
      kept.push({ name: file.name, url: URL.createObjectURL(file), mimeType: file.type });
      onFilesChange([...kept]);
      return null;
    }
    // ── Upload ─────────────────────────────────────────────────────────────────
    setProgress(0);
    const r = await uploadQuestionFile(file, setProgress);
    if (!r.ok) return `"${file.name}": ${r.message}`;
    kept.push({ name: r.name || file.name, url: r.url, mimeType: r.mimeType || file.type });
    onFilesChange([...kept]);
    return null; // no error
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList?.length || disabled || atLimit || uploading) return;
    setErrors([]);
    setUploading(true);
    const picked = settings.allowMultiple ? Array.from(fileList) : [fileList[0]];
    const errs: string[] = [];
    const kept = [...files];
    for (const f of picked) {
      const err = await doUpload(f, kept);
      if (err) errs.push(err);
    }
    setErrors(errs);
    setUploading(false);
    // reset input so same file can be re-selected
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

      {/* ── Upload zone — gives way to the file list once the limit is reached ── */}
      {!atLimit && !readOnly && (
      <div
        className={`oe-upload-zone${dragging ? ' drag' : ''}${files.length ? ' compact' : ''}${disabled ? ' off' : ''}`}
        role="button" tabIndex={disabled ? -1 : 0} aria-label="Upload your answer file" aria-disabled={disabled}
        style={{ opacity: disabled ? 0.5 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}
        onDragOver={e => { e.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
        onClick={() => { if (!disabled && !uploading) inputRef.current?.click(); }}
        onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !disabled && !uploading) { e.preventDefault(); inputRef.current?.click(); } }}
      >
        {uploading ? (
          <>
            <Loader2 style={{ width: 26, height: 26, color: UI.teal }} className="animate-spin" />
            <span style={{ fontSize: 13.5, fontWeight: 600, color: UI.navy }}>Uploading…{progress > 0 ? ` ${progress}%` : ''}</span>
          </>
        ) : (
          <>
            {!files.length && (
              <span aria-hidden="true" style={{ width: 48, height: 48, borderRadius: 12, marginBottom: 6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: UI.mint, color: UI.tealDark }}>
                <CloudUpload size={24} />
              </span>
            )}
            <span style={{ fontSize: 14, fontWeight: 600, color: UI.navy }}>
              {files.length ? 'Add another file' : <>Drop your file here, or <span style={{ color: UI.tealDark, textDecoration: 'underline', textUnderlineOffset: 3 }}>choose a file</span></>}
            </span>
            <span style={{ fontSize: 12, color: UI.muted }}>
              {allowedTypes.length ? `${getTypeLabel(allowedTypes)} · ` : ''}up to {maxSizeMB} MB
              {maxFiles > 1 ? ` · ${files.length} of ${maxFiles} files` : ''}
            </span>
          </>
        )}
      </div>
      )}
      <input ref={inputRef} type="file"
        accept={buildAcceptString(allowedTypes)}
        multiple={!!(settings.allowMultiple)}
        style={{ display: 'none' }}
        onChange={e => handleFiles(e.target.files)} />

      {/* ── Uploaded files list ── */}
      {files.length > 0 && (
        <div style={{ order: -1, border: `1px solid ${UI.border}`, borderRadius: 10, background: UI.panel, overflow: 'hidden' }}>
          {files.map((f, idx) => (
            <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderTop: idx ? `1px solid ${UI.hairline}` : undefined }}>
              <FileTile name={f.name} mimeType={f.mimeType} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div title={f.name} style={{ fontSize: 13.5, fontWeight: 600, color: UI.navy, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#157F3C' }}><Check size={13} /> Added</div>
              </div>
              <button type="button" onClick={() => setPreviewFile(f)} style={toolBtn}><Eye size={14} /> View</button>
              {!disabled && !readOnly && (
                <button type="button" aria-label={`Remove ${f.name}`} title="Remove"
                  onClick={() => { onFilesChange(files.filter((_, i) => i !== idx)); setErrors([]); }}
                  style={{ ...toolIconBtn(false), color: '#B42318' }}>
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {readOnly && files.length === 0 && <div style={{ fontSize: 13, color: UI.muted }}>No file was uploaded for this question.</div>}

      {/* ── Validation errors ── */}
      {errors.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {errors.map((err, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 12, color: '#dc2626' }}>
              <AlertCircle style={{ width: 13, height: 13, flexShrink: 0, marginTop: 1 }} />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {/* ── File preview modal ── */}
      {previewFile && (
        <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
      )}
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

const OthersExam: React.FC<OthersExamProps> = ({
  exercise, courseId, nodeId, nodeName, nodeType,courseName,
  studentId, category, subcategory, hierarchy = [], onClose, preview = false,
}) => {
  useEffect(() => { injectStyles(); }, []);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, StudentAnswer>>({});
  const [saveInfo, setSaveInfo] = useState<Record<string, SaveInfo>>({});
  const [hydrated, setHydrated] = useState(preview);
  const [hydrateKey, setHydrateKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lockedByServer, setLockedByServer] = useState(false);
  // Finish asks first, listing what is still unanswered.
  const [showFinish, setShowFinish] = useState(false);
  const [showDescription, setShowDescription] = useState(true);
  const [zoomImg, setZoomImg] = useState<string | null>(null);

  // Exercise Info / Overview modals
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showOverviewModal, setShowOverviewModal] = useState(false);

  const questions: OthersQuestion[] = useMemo(
    () => (exercise?.questions || []).filter((q: any) => q?.questionType === 'others'),
    [exercise],
  );
  const exerciseInfo = exercise.exerciseInformation || exercise;
  const exerciseName = exerciseInfo.exerciseName || exercise.title || 'Exercise';
  const exerciseId = String(exercise._id || '');
  const currentQuestion = questions[currentIndex] ?? null;

  // Recovery & Resume — idempotent /start on mount, offline queue for the
  // answer writes. `enabled` false when we don't have the routing info yet.
  const attemptSession = useAttemptSession({
    exerciseId,
    courseId: courseId || "",
    nodeId: nodeId || "",
    nodeType: nodeType || "topics",
    subcategory: subcategory || "",
    category: "You_Do",
    totalQuestions: Array.isArray((exercise as any)?.questions) ? (exercise as any).questions.length : undefined,
    durationMinutesHint: (exercise as any)?.exerciseInformation?.totalDuration || (exercise as any)?.totalDuration || undefined,
    enabled: !preview && !!exerciseId && !!courseId,
  });
  const attemptRef = useRef(attemptSession);
  attemptRef.current = attemptSession;

  // A You Do attempt the server has closed takes no more answers (410): shown read-only.
  const attemptClosed = category === 'You_Do' && !!attemptSession.attempt && attemptSession.attempt.status !== 'active';
  const readOnly = attemptClosed || lockedByServer;

  // ── Saving ────────────────────────────────────────────────────────────────
  const draftKey = draftKeyOf(studentId, exerciseId);
  const latestRef = useRef<Record<string, StudentAnswer | undefined>>({});
  const runningRef = useRef<Record<string, Promise<SendResult> | undefined>>({});
  const dirtyRef = useRef<Record<string, boolean>>({});
  const timersRef = useRef<Record<string, number>>({});
  const touchedRef = useRef<Set<string>>(new Set());
  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  const questionsRef = useRef(questions);
  questionsRef.current = questions;

  const setInfo = useCallback((qId: string, info: SaveInfo) => {
    setSaveInfo(prev => ({ ...prev, [qId]: info }));
  }, []);

  const buildBody = useCallback((q: OthersQuestion, ans: StudentAnswer | undefined, status: string) => {
    const body: Record<string, any> = {
      courseId, exerciseId, questionId: q._id, category, subcategory, nodeId,
      nodeName: nodeName || exerciseName, score: '0', status,
    };
    if (q.othersQuestionType === 'notion') {
      body.nodeType = 'others_notion';
      body.language = 'html';
      const pages = ans?.type === 'notion' ? ans.notionPages : undefined;
      // Full multi-page Notion answer — stored as JSON
      body.code = pages?.length ? JSON.stringify({ type: 'notionPages', pages }) : (ans?.type === 'notion' ? ans.html || '' : '');
    } else {
      body.nodeType = 'others_file';
      body.language = 'json';
      body.code = '';
      body.othersFiles = JSON.stringify(ans?.type === 'file-upload' ? ans.files || [] : []);
    }
    return body;
  }, [courseId, exerciseId, category, subcategory, nodeId, nodeName, exerciseName]);

  /** One write of the question's latest answer. Network / server trouble keeps it
   *  in the attempt's offline queue (sent again later); 410 = attempt closed. */
  const sendOnce = useCallback(async (q: OthersQuestion, status: string): Promise<SendResult> => {
    const body = buildBody(q, latestRef.current[q._id], status);
    const attemptId = attemptRef.current.attempt?.id;
    // Kept in the attempt's queue, which goes out oldest first.
    const queueIt = async (): Promise<SendResult> => {
      await enqueue({
        clientEventId: newClientEventId(), attemptId: attemptId!, exerciseId, questionId: q._id,
        endpoint: '/courses/answers/submit', payload: body, createdAt: Date.now(),
      });
      return 'queued';
    };
    // An older answer still waiting is sent before this one, never after it:
    // sent later it would replace the newer answer.
    if (attemptId && await queuedCount(attemptId) > 0) {
      const sent = await attemptRef.current.flushPending();
      if (!sent.ok && await queuedCount(attemptId) > 0) return queueIt();
    }
    // One write at a time: the server rewrites the student's whole record on
    // each save, so two at once could lose one.
    const turn = chainRef.current.then(() => postAnswer(body));
    chainRef.current = turn.catch(() => undefined);
    const r = await turn;
    if (r.ok) return 'saved';
    if (r.status === 410) return 'locked';
    const retriable = r.status === 0 || r.status === 401 || r.status >= 500;
    if (retriable && attemptId) return queueIt();
    return 'error';
  }, [buildBody, exerciseId]);

  /** Autosave of one question — one request at a time per question, always its latest answer. */
  const saveQuestion = useCallback((q: OthersQuestion): Promise<SendResult> => {
    const id = q._id;
    const running = runningRef.current[id];
    if (running) { dirtyRef.current[id] = true; return running; }
    setInfo(id, { status: 'saving' });
    const p = (async () => {
      let result: SendResult = 'error';
      do {
        dirtyRef.current[id] = false;
        result = await sendOnce(q, 'attempted');
      } while (dirtyRef.current[id] && result !== 'locked');
      return result;
    })();
    runningRef.current[id] = p;
    void p.then(result => {
      runningRef.current[id] = undefined;
      const at = Date.now();
      if (result === 'saved') {
        setInfo(id, { status: 'saved', at });
        writeDraft(draftKey, id, { answer: latestRef.current[id] ?? null, at, synced: true });
      } else if (result === 'queued') {
        setInfo(id, { status: 'queued', at });
      } else if (result === 'locked') {
        setLockedByServer(true);
        setInfo(id, { status: 'error' });
      } else {
        setInfo(id, { status: 'error' });
      }
    });
    return p;
  }, [sendOnce, setInfo, draftKey]);

  const flushTimers = useCallback(() => {
    Object.keys(timersRef.current).forEach(id => {
      window.clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
      const q = questionsRef.current.find(x => x._id === id);
      if (q) void saveQuestion(q);
    });
  }, [saveQuestion]);

  const updateAnswer = useCallback((q: OthersQuestion, ans: StudentAnswer, mode: 'now' | 'debounce') => {
    if (readOnly) return;
    touchedRef.current.add(q._id);
    latestRef.current = { ...latestRef.current, [q._id]: ans };
    setAnswers(prev => ({ ...prev, [q._id]: ans }));
    if (preview) return;
    writeDraft(draftKey, q._id, { answer: ans, at: Date.now(), synced: false });
    const t = timersRef.current[q._id];
    if (t) window.clearTimeout(t);
    if (mode === 'now') {
      delete timersRef.current[q._id];
      void saveQuestion(q);
    } else {
      setInfo(q._id, { status: 'saving' });
      timersRef.current[q._id] = window.setTimeout(() => {
        delete timersRef.current[q._id];
        void saveQuestion(q);
      }, NOTION_SAVE_DELAY_MS);
    }
  }, [preview, readOnly, draftKey, saveQuestion, setInfo]);

  // Written answers waiting for their autosave go out when the page hides or closes.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushTimers(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { document.removeEventListener('visibilitychange', onHide); flushTimers(); };
  }, [flushTimers]);

  // Warn before closing the tab while an answer is still on its way.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const pending = Object.keys(timersRef.current).length > 0 || Object.values(runningRef.current).some(Boolean);
      if (!pending || submitted) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [submitted]);

  // Answers the offline queue delivered later count as saved.
  useEffect(() => {
    if (attemptSession.queueCount !== 0 || attemptSession.netStatus !== 'online') return;
    setSaveInfo(prev => {
      let changed = false;
      const next = { ...prev };
      Object.entries(prev).forEach(([id, v]) => {
        if (v.status === 'queued') {
          next[id] = { status: 'saved', at: Date.now() };
          writeDraft(draftKey, id, { answer: latestRef.current[id] ?? null, at: Date.now(), synced: true });
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [attemptSession.queueCount, attemptSession.netStatus, draftKey]);

  // ── Opening: what was saved before ────────────────────────────────────────
  // The server's saved answers (the attempt state), and this device's copy for
  // an answer that never reached the server. A question the student already
  // changed on this page is left as it is.
  const hydratedRef = useRef(false);
  const serverHydratedRef = useRef(false);
  const hydrate = useCallback((saved: SavedAnswer[]) => {
    const qs = questionsRef.current;
    const drafts = readDrafts(draftKey);
    const cur = latestRef.current;
    const nextAnswers: Record<string, StudentAnswer | undefined> = { ...cur };
    const nextInfo: Record<string, SaveInfo> = {};
    const resend: OthersQuestion[] = [];
    for (const q of qs) {
      if (touchedRef.current.has(q._id)) continue;
      if (hydratedRef.current && answerFilled(cur[q._id])) continue;
      const s = saved.find(a => String(a?.questionId) === String(q._id));
      const fromServer = answerFromSaved(q, s);
      const serverAt = s?.submittedAt ? Date.parse(String(s.submittedAt)) : NaN;
      const d = drafts[q._id];
      const draftIsNewer = !!d && !d.synced && (!s || Number.isNaN(serverAt) || d.at > serverAt);
      if (draftIsNewer && !readOnly && (answerFilled(d!.answer) || fromServer)) {
        if (d!.answer) nextAnswers[q._id] = d!.answer; else delete nextAnswers[q._id];
        resend.push(q);
      } else if (fromServer) {
        nextAnswers[q._id] = fromServer;
        nextInfo[q._id] = { status: 'saved', at: Number.isNaN(serverAt) ? undefined : serverAt };
      }
    }
    latestRef.current = nextAnswers;
    const clean: Record<string, StudentAnswer> = {};
    Object.entries(nextAnswers).forEach(([k, v]) => { if (v) clean[k] = v; });
    setAnswers(clean);
    setSaveInfo(prev => ({ ...nextInfo, ...prev }));
    hydratedRef.current = true;
    setHydrated(true);
    setHydrateKey(k => k + 1);
    resend.forEach(q => { void saveQuestion(q); });
  }, [draftKey, readOnly, saveQuestion]);

  const hookReady = !attemptSession.loading || !(exerciseId && courseId);
  useEffect(() => {
    if (preview || !hookReady || serverHydratedRef.current || questions.length === 0) return;
    let cancelled = false;
    (async () => {
      let saved: SavedAnswer[] = [];
      if (exerciseId && courseId) {
        saved = !category || category === 'You_Do'
          ? (attemptSession.savedAnswers || [])
          : (attemptSession.attempt ? await fetchSavedAnswers({ exerciseId, courseId, category, subcategory }) : []);
      }
      if (cancelled) return;
      serverHydratedRef.current = true;
      hydrate(saved);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the attempt has loaded
  }, [hookReady, questions.length]);
  // The attempt never answered: open with this device's copy (a later server
  // answer still fills the questions left empty).
  useEffect(() => {
    if (preview || questions.length === 0) return;
    const t = window.setTimeout(() => { if (!hydratedRef.current) hydrate([]); }, 15000);
    return () => window.clearTimeout(t);
  }, [preview, questions.length, hydrate]);

  // ── Timer ─────────────────────────────────────────────────────────────────
  const [timeLeft, setTimeLeft] = useState(0);
  const [totalDuration, setTotalDuration] = useState(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const info = exercise.exerciseInformation || exercise;
    const duration = info.totalDuration || 0;
    if (duration > 0) {
      setTotalDuration(duration);
      setTimeLeft(duration * 60); // Convert minutes to seconds
      timerRef.current = setInterval(() => {
        // Stands still while the connection is lost (connectionPause.ts).
        if (isConnectionLost()) return;
        setTimeLeft(prev => {
          if (prev <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            // Auto-submit when time is up (uses a ref so it always sees the
            // student's latest answers, not the mount-time snapshot)
            timeUpRef.current();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [exercise]);

  // ── Reopened attempt: the time that was left, at the same question ────────
  const resumeAppliedRef = useRef(false);
  useEffect(() => {
    if (resumeAppliedRef.current || attemptSession.loading || !attemptSession.attempt || questions.length === 0) return;
    resumeAppliedRef.current = true;
    const used = attemptSession.elapsedAtOpenSeconds;
    const minutes = Number(exerciseInfo?.totalDuration) || 0;
    if (used > 0 && minutes > 0) setTimeLeft(Math.max(1, Math.round(minutes * 60) - used));
    const want = attemptSession.resumeQuestionId;
    const idx = want ? questions.findIndex((q: any) => String(q?._id) === String(want)) : -1;
    if (idx > 0) setCurrentIndex(idx);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the attempt is known
  }, [attemptSession.loading, attemptSession.attempt, questions.length]);
  // The attempt keeps the question on screen for the next reopen.
  const shownQuestionId = currentQuestion?._id;
  const setAttemptQuestion = attemptSession.setCurrentQuestion;
  useEffect(() => {
    if (!shownQuestionId || !resumeAppliedRef.current) return;
    setAttemptQuestion(String(shownQuestionId));
  }, [shownQuestionId, setAttemptQuestion]);

  // ── Resizable split ───────────────────────────────────────────────────────
  const [leftPct, setLeftPct] = useState(42);
  const isDragging = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const handleResizerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isDragging.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const onMouseMove = (ev: MouseEvent) => {
      if (!isDragging.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setLeftPct(Math.min(65, Math.max(28, pct)));
    };
    const onMouseUp = () => {
      isDragging.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, []);

  // ── Counts ────────────────────────────────────────────────────────────────
  const isAnswered = (q: OthersQuestion) => answerFilled(answers[q._id]);
  const answeredCount = questions.filter(isAnswered).length;
  const solvedQuestions = new Set<number>(questions.map((q, i) => (isAnswered(q) ? i : -1)).filter(i => i >= 0));
  // Exercise object whose `questions` match the indices above, so the
  // ExerciseInfo / Overview modals compute totals & per-difficulty marks correctly.
  const infoExercise = { ...exercise, questions };
  const isGraded = (exercise as any)?.isGraded !== false;
  // ── Submit ────────────────────────────────────────────────────────────────
  const submittingRef = useRef(false);
  const handleSubmit = async (opts?: { auto?: boolean }) => {
    if (submitted || submittingRef.current || readOnly) return;
    if (preview) {
      setShowFinish(false);
      toast.success(opts?.auto ? "Time's up. In the real test the answers are submitted now." : 'Mock preview completed. No student submission saved.');
      return;
    }
    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError('');
    try {
      // Autosaves still on their way first, then every answer once more as the final copy.
      Object.keys(timersRef.current).forEach(id => { window.clearTimeout(timersRef.current[id]); delete timersRef.current[id]; });
      await Promise.all(Object.values(runningRef.current).filter(Boolean) as Promise<SendResult>[]);

      let offline = false;
      let closed = false;
      for (const q of questions) {
        const ans = latestRef.current[q._id];
        if (!ans || !answerFilled(ans)) continue;
        const r = await sendOnce(q, 'submitted');
        if (r === 'locked') { closed = true; break; }
        if (r === 'queued') { offline = true; setInfo(q._id, { status: 'queued', at: Date.now() }); }
        else if (r === 'error') { setInfo(q._id, { status: 'error' }); throw new Error('Some answers could not be saved. Please try again.'); }
        else setInfo(q._id, { status: 'saved', at: Date.now() });
      }
      if (offline) {
        throw new Error("You're offline. Your answers are kept on this device — press Finish again when the connection is back.");
      }

      // ── Final submission flag — increments testSubmissions on the backend
      // so the exercise list shows this exercise as "Submitted" (same as MCQ does)
      const lastQ = questions[questions.length - 1];
      if (lastQ && !closed) {
        const flag = await postAnswer({
          courseId, exerciseId, questionId: lastQ._id, category, subcategory, nodeId,
          nodeName: nodeName || exerciseName, nodeType: nodeType || 'others_notion',
          language: 'text', code: '', score: '0', status: 'submitted', isTestSubmission: 'true',
          submitType: opts?.auto ? 'AUTO' : 'USER',
        });
        // 410: the attempt was already closed by the server — nothing left to send.
        if (!flag.ok && flag.status !== 410) {
          throw new Error(flag.status
            ? `The submission did not go through (error ${flag.status}). Please try again.`
            : 'Network error — the submission did not go through. Please try again.');
        }
      }

      // Recovery hook: mark attempt terminal.
      try { await attemptSession.submit({ submitType: opts?.auto ? "AUTO" : "USER" }); } catch { /* the flag above is what counts */ }
      clearDrafts(draftKey);
      setSubmitted(true);
      // Hand the toast to the list page so it shows reliably after the redirect.
      try {
        sessionStorage.setItem('lms_submit_toast', opts?.auto
          ? `Time's up! "${exerciseName}" submitted successfully.`
          : `"${exerciseName}" submitted successfully`);
      } catch { /* ignore */ }
      setTimeout(() => onClose(), 900);
    } catch (e: any) {
      const msg = e?.message || 'Submission failed. Please try again.';
      setSubmitError(msg);
      toast.error(opts?.auto ? 'Auto-submit failed. Please submit manually.' : msg);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Keep the auto-submit handler fresh so the timer reads current answers.
  const timeUpRef = useRef<() => void>(() => { });
  useEffect(() => {
    timeUpRef.current = () => {
      if (submitted || submittingRef.current || readOnly) return;
      void handleSubmit({ auto: true });
    };
  });

  // ── Submitted ──────────────────────────────────────────────────────────────

  if (submitted) {
    return (
      <div className="oe-root" style={{ minHeight: 'calc(100vh * var(--ui-scale-inv, 1))', display: 'flex', alignItems: 'center', justifyContent: 'center', background: UI.page }}>
        <div style={{ textAlign: 'center', padding: 40 }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: UI.mint, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <CheckCircle2 style={{ width: 32, height: 32, color: UI.tealDark }} />
          </div>
          <h2 style={{ fontSize: 22, fontWeight: 800, color: '#111827', margin: '0 0 8px' }}>Submitted Successfully</h2>
          <p style={{ fontSize: 14, color: '#6b7280', margin: '0 0 4px' }}>Your responses have been saved.</p>
          <p style={{ fontSize: 13, color: '#9ca3af', margin: '0 0 20px' }}>
            {answeredCount} of {questions.length} question{questions.length !== 1 ? 's' : ''} answered
          </p>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#6b7280', fontSize: 13, fontWeight: 600 }}>
            <Loader2 style={{ width: 15, height: 15 }} className="animate-spin" />
            Returning to your exercises…
          </div>
        </div>
      </div>
    );
  }

  if (!currentQuestion) return null;

  const isLast = currentIndex === questions.length - 1;
  const currentAns = answers[currentQuestion._id];
  const diffBadge = DIFF_BADGE[currentQuestion.difficulty?.toLowerCase() || ''];
  const isWritten = currentQuestion.othersQuestionType === 'notion';
  const answered = isAnswered(currentQuestion);
  const saveStatus = saveInfo[currentQuestion._id]?.status;
  const answerState = readOnly ? 'readonly' as const
    : saveStatus && saveStatus !== 'saved' ? saveStatus
      : !answered ? 'empty' as const : preview ? 'answered' as const : 'saved' as const;
  const finishNoun = capitalizeNoun(activityNoun(category, subcategory));
  const badge: React.CSSProperties = { fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 6 };

  return (
    <div className="oe-root" style={{ height: preview ? '100%' : 'calc(100vh * var(--ui-scale-inv, 1))', display: 'flex', flexDirection: 'column', background: UI.page, color: UI.text, overflow: 'hidden' }}>
      {/* Recovery banner */}
      {!preview && <ConnectionStatusBanner netStatus={attemptSession.netStatus} queueCount={attemptSession.queueCount} />}

      {/* A question picture at full size: click anywhere or the × closes it. */}
      {zoomImg && (
        <div role="dialog" aria-modal="true" aria-label="Question image" onClick={() => setZoomImg(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(15,23,42,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, cursor: 'zoom-out' }}>
          <img src={zoomImg} alt="Question image" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', background: '#fff', borderRadius: 8 }} />
          <button type="button" aria-label="Close image" style={{ ...toolIconBtn(false), position: 'absolute', top: 14, right: 18 }}><X size={16} /></button>
        </div>
      )}

      {/* ── TOP TOOLBAR — name · Score / Info / time left; second row: Hide description, Questions ── */}
      <div className="flex items-center gap-x-3 gap-y-2 flex-wrap flex-shrink-0 max-sm:px-3! lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]" style={{ background: UI.panel, borderBottom: `1px solid ${UI.border}`, padding: '8px 16px', minHeight: 56 }}>
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span aria-hidden="true" className="max-sm:hidden!" style={{ width: 34, height: 34, borderRadius: 8, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: '#0F9D94', color: '#fff' }}>
            <FileText style={{ width: 18, height: 18 }} />
          </span>
          <span title={[courseName !== 'Course' ? courseName : '', ...hierarchy, exerciseName].filter(Boolean).join(' › ')}
            style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35, color: UI.navy, minWidth: 0, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word' }}>
            {exerciseName}
          </span>
        </div>
        <div className="flex items-center justify-center gap-2 flex-shrink-0">
          <button type="button" onClick={() => setShowOverviewModal(true)} aria-label={isGraded ? 'Score' : 'Overview'} title={isGraded ? 'Score' : 'Overview'} style={toolIconBtn(showOverviewModal)}>
            <Award size={15} />
          </button>
          <button type="button" onClick={() => setShowDetailsModal(true)} aria-label={`${finishNoun} info`} title={`${finishNoun} info`} style={toolIconBtn(showDetailsModal)}>
            <Info size={15} />
          </button>
          {totalDuration > 0 && !readOnly && <CountdownPill seconds={timeLeft} font={FONT} />}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 lg:justify-self-end">
          <span style={{ fontSize: 12.5, fontWeight: 600, color: UI.muted, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {answeredCount} of {questions.length} answered
          </span>
          {preview && (
            <button type="button" onClick={onClose} title="Close preview" aria-label="Close preview" style={toolIconBtn(false)}><X size={16} /></button>
          )}
        </div>
        <div className="lg:col-span-3" style={{ flexBasis: '100%', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setShowDescription(v => !v)} aria-pressed={showDescription}
            title={showDescription ? 'Hide the question' : 'Show the question'} style={toolBtn}>
            <FileText size={14} />{showDescription ? 'Hide description' : 'Show description'}
          </button>
          <ProblemNavigator
            title={exerciseName}
            problems={questions.map((q, i) => ({ id: q._id ?? i, title: q.title || `Question ${i + 1}`, difficulty: q.difficulty }))}
            currentIndex={currentIndex} solved={solvedQuestions} freeFlow
            onSelect={setCurrentIndex}
            onPrev={() => setCurrentIndex(i => Math.max(0, i - 1))}
            onNext={() => setCurrentIndex(i => Math.min(questions.length - 1, i + 1))}
            noun="question" doneWord="answered" doneTitle="Answered" notDoneTitle="Not answered" font={FONT}
          />
        </div>
      </div>

      {/* ── BODY — question | answer ── */}
      <div ref={containerRef} className="oe-body" style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>

        {/* LEFT — question panel */}
        {showDescription && (<>
        <div className="oe-scroll oe-question [&_img]:cursor-zoom-in" key={currentQuestion._id}
          onClick={e => { const t = e.target as HTMLElement; if (t.tagName === 'IMG' && (t as HTMLImageElement).src) setZoomImg((t as HTMLImageElement).src); }}
          style={{ width: `${leftPct}%`, flexShrink: 0, overflowY: 'auto', padding: '16px 20px 20px', background: UI.panel, display: 'flex', flexDirection: 'column', gap: 18 }}>

          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: UI.navy, marginBottom: 6 }}>Description</div>
            <h2 style={{ fontSize: 21, fontWeight: 700, color: UI.navy, margin: '0 0 10px', lineHeight: 1.3, overflowWrap: 'anywhere' }}>
              {currentQuestion.title}
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {diffBadge && <span style={{ ...badge, background: diffBadge.bg, color: diffBadge.fg }}>{diffBadge.label}</span>}
              {isGraded && currentQuestion.score != null && currentQuestion.score > 0 && (
                <span style={{ ...badge, background: '#E7F7EE', color: '#157F3C' }}>{currentQuestion.score} {currentQuestion.score === 1 ? 'mark' : 'marks'}</span>
              )}
              <span style={{ ...badge, background: '#F2F4F7', color: '#475467' }}>{isWritten ? 'Written answer' : 'File upload'}</span>
              {currentQuestion.isRequired && <span style={{ ...badge, background: '#FDECEC', color: '#B42318' }}>Required</span>}
            </div>
          </div>

          {/* ── Question content blocks (text + image) ── */}
          {currentQuestion.questionContent && currentQuestion.questionContent.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {currentQuestion.questionContent.map((cb, i) => {
                if (cb.type === 'text' && cb.value) {
                  // Spaces and line breaks kept as the teacher typed them
                  // (pre-wrap, like the question editor), so a pasted table or
                  // spaced-out text reads here as it did there.
                  return (
                    <div key={cb.id || i}
                      style={{ fontSize: 14, color: UI.text, lineHeight: 1.65, whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflowX: 'auto' }}
                      dangerouslySetInnerHTML={{ __html: cb.value }}
                    />
                  );
                }
                if (cb.type === 'image' && cb.url) {
                  const justify = cb.alignment === 'left' ? 'flex-start' : cb.alignment === 'right' ? 'flex-end' : 'center';
                  const sizePct = typeof cb.sizePercent === 'number' ? cb.sizePercent : 60;
                  return (
                    <div key={cb.id || i} style={{ display: 'flex', justifyContent: justify }}>
                      <img src={cb.url} alt=""
                        style={{
                          width: `${sizePct}%`, height: 'auto',
                          borderRadius: 8, border: '1.5px solid #e5e7eb', display: 'block',
                        }}
                      />
                    </div>
                  );
                }
                return null;
              })}
            </div>
          ) : (
            /* Fallback: legacy description + image fields */
            <>
              {currentQuestion.description && (
                <DescriptionBlock description={currentQuestion.description} />
              )}
              {currentQuestion.descriptionImageUrl && (
                <div style={{
                  display: 'flex',
                  justifyContent: currentQuestion.descriptionImageAlignment === 'left' ? 'flex-start'
                    : currentQuestion.descriptionImageAlignment === 'right' ? 'flex-end' : 'center',
                  marginTop: 12,
                }}>
                  <img src={currentQuestion.descriptionImageUrl} alt=""
                    style={{
                      width: `${currentQuestion.descriptionImageSizePercent || 60}%`,
                      height: 'auto', borderRadius: 8, border: '1.5px solid #e5e7eb', display: 'block',
                    }}
                  />
                </div>
              )}
            </>
          )}

          {/* ── Teacher attachments shown below image/content ── */}
          {(() => {
            const merged = [
              ...(currentQuestion.attachments || []),
              ...((currentQuestion as any).othersDescription?.attachments || []),
            ].filter((a, i, arr) => arr.findIndex(x => x.url === a.url) === i);
            return merged.length > 0 ? <QuestionAttachments attachments={merged} /> : null;
          })()}

        </div>

        {/* ── RESIZER — the editor's strip with a centred chip ── */}
        <div className="oe-resizer" role="separator" aria-orientation="vertical" aria-label="Resize the question" title="Drag to resize"
          onMouseDown={handleResizerMouseDown}
          style={{ width: 6, flexShrink: 0, cursor: 'col-resize', display: 'flex', alignItems: 'center', justifyContent: 'center', background: UI.page, borderLeft: `1px solid ${UI.border}`, borderRight: `1px solid ${UI.border}`, zIndex: 10 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 14, height: 34, borderRadius: 6, flexShrink: 0, background: UI.panel, border: `1px solid ${UI.border}`, color: UI.muted, pointerEvents: 'none' }}>
            <ArrowUpDown size={11} style={{ transform: 'rotate(90deg)' }} />
          </span>
        </div>
        </>)}

        {/* RIGHT — answer panel */}
        <div className="oe-answer" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: UI.page }}>
          <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, height: 40, padding: '0 16px', borderBottom: `1px solid ${UI.border}`, background: UI.panel }}>
            {isWritten ? <PenLine size={15} style={{ color: UI.tealDark }} /> : <Upload size={15} style={{ color: UI.tealDark }} />}
            <span style={{ fontSize: 13, fontWeight: 600, color: UI.navy }}>Your answer</span>
            {hydrated && <SaveState status={answerState} onRetry={() => { void saveQuestion(currentQuestion); }} />}
          </div>

          {readOnly && (
            <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8, padding: '9px 16px', background: UI.mint, borderBottom: `1px solid ${UI.border}`, fontSize: 12.5, color: UI.tealDark }}>
              <Lock size={14} style={{ flexShrink: 0 }} /> This {finishNoun.toLowerCase()} is submitted. Your answers can no longer be changed.
            </div>
          )}

          {!hydrated ? (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, fontSize: 13, fontWeight: 600, color: UI.muted }}>
              <Loader2 size={16} className="animate-spin" style={{ color: UI.teal }} /> Loading your saved answer…
            </div>
          ) : isWritten ? (
            /* key: each question has its own editor. Without it the next written
               question kept showing (and overwriting with) this one's text. */
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <OthersNotionEditor
                key={`${currentQuestion._id}-${hydrateKey}`}
                notionSettings={currentQuestion.notionSettings}
                initialPages={currentAns?.type === 'notion' && currentAns.notionPages?.length ? currentAns.notionPages : undefined}
                onChange={pages => updateAnswer(currentQuestion, { type: 'notion', notionPages: pages }, 'debounce')}
                disabled={isSubmitting || readOnly}
              />
            </div>
          ) : (
            <div className="oe-scroll" style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
              <div style={{ maxWidth: 760, margin: '0 auto' }}>
                <FileUploadAnswerArea
                  key={currentQuestion._id}
                  settings={currentQuestion.fileUploadSettings || {}}
                  files={currentAns?.type === 'file-upload' ? (currentAns.files || []) : []}
                  onFilesChange={files => updateAnswer(currentQuestion, { type: 'file-upload', files }, 'now')}
                  readOnly={readOnly}
                  disabled={isSubmitting}
                  questionId={currentQuestion._id}
                  preview={preview}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── BOTTOM BAR — Question N of M · Next / Finish ── */}
      <div className="flex items-center gap-x-4 gap-y-2 flex-wrap flex-shrink-0 max-sm:px-3!" style={{ background: UI.panel, borderTop: `1px solid ${UI.border}`, padding: '10px 20px', minHeight: 57 }}>
        <span style={{ fontSize: 13.5, fontWeight: 700, color: UI.navy, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
          Question {currentIndex + 1} of {questions.length}
        </span>
        {submitError && !showFinish && (
          <span role="alert" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#B42318' }}><AlertCircle size={14} /> {submitError}</span>
        )}
        <div className="ml-auto flex items-center gap-3">
          {!isLast && (
            <button type="button" onClick={() => setCurrentIndex(i => Math.min(questions.length - 1, i + 1))}
              style={{ ...toolBtn, height: 36, padding: '0 16px', fontSize: 13.5, border: `1px solid ${UI.teal}`, background: answered ? UI.teal : UI.panel, color: answered ? '#fff' : UI.tealDark }}>
              Next question <ChevronRight size={16} />
            </button>
          )}
          {readOnly ? (
            <button type="button" onClick={onClose} style={{ ...toolBtn, height: 36, padding: '0 16px', fontSize: 13.5, border: `1px solid ${UI.teal}`, background: UI.teal, color: '#fff' }}>Back to course</button>
          ) : (isLast || answeredCount === questions.length) && (
            <button type="button" onClick={() => { setSubmitError(''); setShowFinish(true); }} disabled={isSubmitting}
              style={{ ...toolBtn, height: 36, minWidth: 168, justifyContent: 'center', padding: '0 18px', border: '1px solid transparent', background: '#F97316', color: '#fff', fontSize: 13.5, fontWeight: 700, opacity: isSubmitting ? 0.6 : 1 }}>
              {isSubmitting && <Loader2 size={14} className="animate-spin" />}Finish {finishNoun}
            </button>
          )}
        </div>
      </div>

      {/* ── Finish? — the editor's dialog: how far along, and what is unanswered ── */}
      {showFinish && (() => {
        const left = questions.map((q, i) => ({ q, i })).filter(({ q }) => !isAnswered(q));
        const pct = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;
        return (
          <div onClick={blinkOutside} style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div role="dialog" aria-modal="true" aria-labelledby="oe-finish-title" style={{ background: '#fff', borderRadius: 14, width: '100%', maxWidth: 560, maxHeight: 'calc(100dvh - 40px)', overflowY: 'auto', boxShadow: '0 24px 60px rgba(15,23,42,0.24)', border: '1px solid #E4E7EC' }}>
              <div style={{ padding: '14px 20px 4px', display: 'flex', alignItems: 'center', gap: 12 }}>
                <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 999, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: '#FFF4EC', border: '1px solid #FFE0CC', color: '#FF641A' }}><CheckCircle size={17} /></span>
                <h2 id="oe-finish-title" style={{ fontSize: 17, fontWeight: 700, color: '#101828', margin: 0, flex: 1 }}>{isSubmitting ? 'Finishing…' : `Finish ${finishNoun}?`}</h2>
                <button type="button" onClick={() => setShowFinish(false)} disabled={isSubmitting} aria-label="Close" title="Close" style={{ ...toolIconBtn(false), opacity: isSubmitting ? 0.5 : 1 }}><X size={16} /></button>
              </div>
              <div style={{ padding: '4px 20px 0' }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#101828', wordBreak: 'break-word' }}>{exerciseName}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#667085', marginTop: 4 }}>
                  <span>{answeredCount} of {questions.length} questions answered</span><span>{pct}%</span>
                </div>
                <div style={{ marginTop: 4, height: 5, borderRadius: 999, background: '#F1F1F3', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${pct}%`, background: '#FF641A', transition: 'width .3s ease' }} />
                </div>
              </div>
              {left.length > 0 ? (
                <div style={{ padding: '14px 20px 0' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: '#B54708' }}><AlertTriangle size={14} /> Not answered ({left.length})</div>
                  <div style={{ maxHeight: 240, overflowY: 'auto', marginTop: 4 }}>
                    {left.map(({ q, i }) => (
                      <div key={q._id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid #F1F1F3' }}>
                        <span title={q.title} style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, color: '#101828', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Question {i + 1}{q.title ? ` · ${q.title}` : ''}</span>
                        <button type="button" disabled={isSubmitting} onClick={() => { setCurrentIndex(i); setShowFinish(false); }}
                          style={{ ...toolBtn, height: 30, padding: '0 10px', border: '1px solid #FFD2B8', color: '#C2410C' }}>Open <ChevronRight size={13} /></button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{ margin: '14px 20px 0', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#157F3C' }}><CheckCircle size={15} /> Every question is answered.</div>
              )}
              {submitError && <div role="alert" style={{ margin: '12px 20px 0', padding: '9px 12px', borderRadius: 8, background: '#FEF3F2', border: '1px solid #FECDCA', fontSize: 12.5, color: '#B42318' }}>{submitError}</div>}
              <div style={{ marginTop: 14, padding: '10px 16px 14px', borderTop: '1px solid #E4E7EC', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
                <span style={{ flex: 1, minWidth: 180, fontSize: 12, color: '#667085' }}>
                  {answeredCount === 0 ? 'Answer at least one question to finish.' : 'You can’t change your answers after this.'}
                </span>
                <button type="button" onClick={() => handleSubmit()} disabled={isSubmitting || answeredCount === 0}
                  style={{ ...toolBtn, height: 36, padding: '0 16px', borderRadius: 8, border: 'none', background: isSubmitting || answeredCount === 0 ? '#94A3B8' : '#FF641A', color: '#fff', fontWeight: 700, cursor: isSubmitting || answeredCount === 0 ? 'not-allowed' : 'pointer' }}>
                  {isSubmitting && <Loader2 size={13} className="animate-spin" />}{isSubmitting ? 'Finishing…' : `Finish ${finishNoun}`}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Exercise Info / Score Overview modals ── */}
      <ExerciseInfoModals
        exercise={infoExercise}
        showDetailsModal={showDetailsModal}
        setShowDetailsModal={setShowDetailsModal}
        showOverviewModal={showOverviewModal}
        setShowOverviewModal={setShowOverviewModal}
        solvedQuestions={solvedQuestions}
      />
    </div>
  );
};

export default OthersExam;
