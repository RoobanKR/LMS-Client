'use client';

// The student MCQ screens' bars, in the multi-file code editor's look
// (multi-file-code-editor.tsx): used by mcq.tsx (We Do / Practice) and
// YouDo/mcq.tsx (tests), so the two always match. Only the look lives here;
// answers, the clock, security and submitting stay in those files.
import React from 'react';
import { AlertCircle, Award, CheckCircle, ChevronLeft, ChevronRight, Flag, Info, ListChecks, Loader2, X } from 'lucide-react';
import { CountdownPill } from './multi-file/CountdownPill';

const FONT = "'Poppins', -apple-system, BlinkMacSystemFont, sans-serif";
const UI = {
  panel: '#FFFFFF', border: '#E7E5DF', navy: '#101B3B', text: '#344054', muted: '#667085',
  teal: '#009F9A', tealDark: '#0F766E', tealBorder: '#7FD0C4', mint: '#E8F6F3',
} as const;

const toolBtn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, height: 36, padding: '0 16px', borderRadius: 6,
  border: `1px solid ${UI.border}`, background: UI.panel, color: UI.navy, fontSize: 13.5, fontWeight: 600,
  fontFamily: FONT, cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap',
};
const iconBtn = (active = false): React.CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 6, padding: 0,
  border: `1px solid ${active ? UI.tealBorder : UI.border}`, background: active ? UI.mint : UI.panel,
  color: active ? UI.tealDark : UI.text, cursor: 'pointer', flexShrink: 0,
});

/** Name on the left, Score / Info / time left in the middle, progress on the right. */
export const McqTopBar: React.FC<{
  title: string; trail?: string; isGraded: boolean; answered: number; total: number;
  /** null = the test has no time limit. */
  timeLeft: number | null;
  detailsOpen: boolean; overviewOpen: boolean; onDetails: () => void; onOverview: () => void;
  onClosePreview?: () => void; children?: React.ReactNode;
}> = ({ title, trail, isGraded, answered, total, timeLeft, detailsOpen, overviewOpen, onDetails, onOverview, onClosePreview, children }) => (
  <div style={{ flexShrink: 0, background: UI.panel, zIndex: 50 }}>
    <div className="flex items-center gap-x-3 gap-y-2 flex-wrap max-sm:px-3! lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]" style={{ padding: '8px 16px', minHeight: 56 }}>
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <span aria-hidden="true" className="max-sm:hidden!" style={{ width: 34, height: 34, borderRadius: 8, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: '#0F9D94', color: '#fff' }}>
          <ListChecks size={18} />
        </span>
        <span title={trail || title} style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35, color: UI.navy, minWidth: 0, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'break-word' }}>{title}</span>
      </div>
      <div className="flex items-center justify-center gap-2 flex-shrink-0">
        <button type="button" onClick={onOverview} title={isGraded ? 'Score' : 'Overview'} aria-label={isGraded ? 'Score' : 'Overview'} style={iconBtn(overviewOpen)}><Award size={15} /></button>
        <button type="button" onClick={onDetails} title="Exercise info" aria-label="Exercise info" style={iconBtn(detailsOpen)}><Info size={15} /></button>
        {timeLeft !== null && <CountdownPill seconds={timeLeft} font={FONT} />}
      </div>
      <div className="flex items-center gap-2 flex-wrap lg:justify-self-end lg:justify-end">
        <span style={{ fontSize: 12.5, fontWeight: 600, color: UI.muted, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{answered} of {total} answered</span>
        {children}
        {onClosePreview && (
          <button type="button" onClick={onClosePreview} title="Close preview" aria-label="Close preview" style={iconBtn()}><X size={16} /></button>
        )}
      </div>
    </div>
    <div style={{ height: 2, background: UI.border }}>
      <div style={{ height: '100%', width: `${Math.round((answered / Math.max(1, total)) * 100)}%`, background: UI.teal, transition: 'width 0.5s ease' }} />
    </div>
  </div>
);

const DIFF: Record<string, [string, string, string]> = {
  easy: ['#E7F7EE', '#157F3C', 'Easy'], medium: ['#FFF4D6', '#8A6100', 'Medium'], hard: ['#FDECEC', '#B42318', 'Hard'],
};
const Badge: React.FC<{ bg: string; fg: string; children: React.ReactNode }> = ({ bg, fg, children }) => (
  <span style={{ fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 6, background: bg, color: fg, whiteSpace: 'nowrap', flexShrink: 0 }}>{children}</span>
);

/** Question n · difficulty · type · marks, and the Flag button. */
export const McqQuestionMeta: React.FC<{
  number: number; total: number; difficulty?: string; typeLabel?: string; marks?: number | null; required?: boolean;
  flagged: boolean; onFlag: () => void;
}> = ({ number, total, difficulty, typeLabel, marks, required, flagged, onFlag }) => {
  const d = DIFF[String(difficulty || '').toLowerCase()];
  return (
    <div className="max-sm:px-3!" style={{ flexShrink: 0, minHeight: 48, background: UI.panel, borderBottom: `1px solid ${UI.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 20px', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
        <span style={{ fontSize: 15, fontWeight: 700, color: UI.navy, marginRight: 6, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
          Question {number} <span style={{ fontWeight: 500, color: UI.muted }}>of {total}</span>
        </span>
        {d && <Badge bg={d[0]} fg={d[1]}>{d[2]}</Badge>}
        {typeLabel && <Badge bg="#F2F4F7" fg="#475467">{typeLabel}</Badge>}
        {marks ? <Badge bg="#E7F7EE" fg="#157F3C">{marks} {Number(marks) === 1 ? 'mark' : 'marks'}</Badge> : null}
        {required && <Badge bg="#FDECEC" fg="#B42318">Required</Badge>}
      </div>
      <button type="button" onClick={onFlag} aria-pressed={flagged} title={flagged ? 'Remove the flag' : 'Flag this question to come back to it'}
        style={{ ...toolBtn, height: 32, padding: '0 12px', fontSize: 12.5, border: `1px solid ${flagged ? '#F6C768' : UI.border}`, background: flagged ? '#FFF8E6' : UI.panel, color: flagged ? '#8A6100' : UI.navy }}>
        <Flag size={14} fill={flagged ? '#F59E0B' : 'none'} color={flagged ? '#F59E0B' : 'currentColor'} />{flagged ? 'Flagged' : 'Flag'}
      </button>
    </div>
  );
};

/** Previous on the left; Next, or Submit on the last question, on the right. */
export const McqBottomBar: React.FC<{
  prevDisabled: boolean; onPrev: () => void;
  /** The Next button's text; null on the last question. */
  nextLabel: string | null; onNext: () => void;
  /** Absent in section tests, whose parent submits. */
  submit?: { onClick: () => void; busy: boolean; blocked: boolean };
  /** Section tests: save this answer without moving. */
  onSaveAnswer?: () => void;
}> = ({ prevDisabled, onPrev, nextLabel, onNext, submit, onSaveAnswer }) => (
  <div className="max-sm:px-3!" style={{ flexShrink: 0, minHeight: 57, background: UI.panel, borderTop: `1px solid ${UI.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', padding: '10px 20px', gap: 12, zIndex: 50 }}>
    <button type="button" onClick={onPrev} disabled={prevDisabled} style={{ ...toolBtn, opacity: prevDisabled ? 0.45 : 1, cursor: prevDisabled ? 'not-allowed' : 'pointer' }}>
      <ChevronLeft size={16} /> Previous
    </button>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      {onSaveAnswer && (
        <button type="button" onClick={onSaveAnswer} style={{ ...toolBtn, border: `1px solid ${UI.teal}`, color: UI.tealDark }}><CheckCircle size={15} /> Submit Answer</button>
      )}
      {nextLabel !== null ? (
        <button type="button" onClick={onNext} style={{ ...toolBtn, border: `1px solid ${UI.teal}`, background: UI.teal, color: '#fff' }}>{nextLabel} <ChevronRight size={16} /></button>
      ) : submit ? (
        <button type="button" onClick={submit.onClick} disabled={submit.busy || submit.blocked}
          style={{ ...toolBtn, minWidth: 130, border: '1px solid transparent', fontWeight: 700, background: submit.blocked ? '#F2F4F7' : '#F97316', color: submit.blocked ? UI.muted : '#fff', opacity: submit.busy ? 0.6 : 1, cursor: submit.busy || submit.blocked ? 'not-allowed' : 'pointer' }}>
          {submit.busy ? <><Loader2 size={14} className="animate-spin" /> Submitting…</> : submit.blocked ? <><AlertCircle size={14} /> Answer required</> : <><CheckCircle size={14} /> Submit</>}
        </button>
      ) : null}
    </div>
  </div>
);
