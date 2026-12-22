// DocQuestionPicker — selection step between "parse an uploaded document" and
// "inject into the question form". Lists every parsed question with a
// checkbox; ticking is clamped to the remaining quota (overall count for
// general configs, per-difficulty caps for levelBased/selectionLevel — the
// same SelectionQuota contract the Question Bank picker uses). A question
// already in the exercise (same title or same description — e.g. the same
// document uploaded again) is listed as "Already added" and cannot be ticked,
// so a second upload offers only the questions not yet taken. A row shows its
// difficulty only on a level-based exercise and only when the document states
// one (otherwise it is just the level being added, or medium). The confirmed
// subset flows into the form's review-then-save funnel exactly like bank
// picks, so the trainer still reviews each question (Save & Next).
import React, { useMemo, useState } from 'react';
import { X, FileText, CheckSquare, Square, FlaskConical, EyeOff, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import type { SelectionQuota } from './mcq/QuestionBankSelector';
import { blinkOutside } from '@/app/lms/shared/ui/useModalBlink';

const JKT: React.CSSProperties = {
  fontFamily: "'Poppins', -apple-system, BlinkMacSystemFont, sans-serif",
};

type Diff = 'easy' | 'medium' | 'hard';
const diffOf = (d: any): Diff => {
  const s = String(d ?? '').toLowerCase();
  return s === 'easy' || s === 'hard' ? s : 'medium';
};
const DIFF_STYLE: Record<Diff, { color: string; bg: string }> = {
  easy: { color: '#059669', bg: 'rgba(5,150,105,0.09)' },
  medium: { color: '#d97706', bg: 'rgba(217,119,6,0.09)' },
  hard: { color: '#dc2626', bg: 'rgba(220,38,38,0.09)' },
};

/** Plain text of a title / description in any stored shape: string, content blocks, {text}. */
function plainText(v: any): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) {
    return v.map(b => (typeof b === 'string' ? b : (!b?.type || b.type === 'text') ? (b?.value ?? b?.text ?? '') : '')).join(' ');
  }
  if (typeof v === 'object') return plainText(v.contentBlocks?.length ? v.contentBlocks : (v.text ?? v.value ?? ''));
  return String(v);
}

/** Comparison key for a title / description: lower-case words, no markup, bullets or closing punctuation. */
export function questionMatchKey(v: any): string {
  return plainText(v)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[•●▪◦…]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s.:;,!?]+$/, '');
}

// A description this short ("Solve it.") says too little to call two questions the same.
const MIN_DESC_KEY = 12;

interface DocQuestionPickerProps {
  /** Parsed questions; each must carry a stable `_previewId`. */
  questions: any[];
  /** Remaining slot caps. Omitted → no cap (legacy exercises). */
  selectionQuota?: SelectionQuota;
  /** Questions already in the exercise or the open form; a parsed question
   *  with the same title or description is shown as "Already added". */
  existingQuestions?: any[];
  /** The quota's name in messages ("Manual" → "open Manual slots"); '' for plain slots. */
  slotWord?: string;
  /** The exercise's question count and how many questions it holds, to say
   *  why only some of the document fits (general exercises). */
  limitInfo?: { configured: number; used: number };
  onConfirm: (selected: any[]) => void;
  onClose: () => void;
}

const DocQuestionPicker: React.FC<DocQuestionPickerProps> = ({
  questions, selectionQuota, existingQuestions, slotWord = 'Manual', limitInfo, onConfirm, onClose,
}) => {
  const slots = slotWord ? `${slotWord} slot` : 'slot';

  // Parsed questions that are already in the exercise / form.
  const addedIds = useMemo(() => {
    const titles = new Set<string>();
    const descs = new Set<string>();
    for (const q of existingQuestions || []) {
      if (!q || q.isActive === false) continue;
      const t = questionMatchKey(q.title ?? q.mcqQuestionTitle);
      if (t) titles.add(t);
      const d = questionMatchKey(q.description);
      if (d.length >= MIN_DESC_KEY) descs.add(d);
    }
    const out = new Set<string>();
    for (const q of questions) {
      const t = questionMatchKey(q.title);
      const d = questionMatchKey(q.description);
      if ((t && titles.has(t)) || (d.length >= MIN_DESC_KEY && descs.has(d))) out.add(q._previewId);
    }
    return out;
  }, [questions, existingQuestions]);
  const selectable = questions.filter(q => !addedIds.has(q._previewId));

  const capFor = (d: Diff): number | null => {
    if (!selectionQuota) return null;
    if (selectionQuota.mode === 'general') return null; // total cap handled separately
    return Math.max(0, selectionQuota.remainingByDifficulty[d] ?? 0);
  };
  const totalCap = selectionQuota?.mode === 'general' ? Math.max(0, selectionQuota.remainingTotal) : null;
  // Difficulty means something only on a level-based exercise, and only when
  // the document gave it.
  const showLevel = (q: any) => selectionQuota?.mode === 'difficulty' && !!q.difficultyDeclared;

  /** As many of the not-yet-added questions as the open slots allow, in document order. */
  const fillSlots = (): Set<string> => {
    const sel = new Set<string>();
    const counts: Record<Diff, number> = { easy: 0, medium: 0, hard: 0 };
    for (const q of selectable) {
      if (totalCap !== null && sel.size >= totalCap) break;
      if (selectionQuota?.mode === 'difficulty') {
        const d = diffOf(q.difficulty);
        if (counts[d] >= (capFor(d) ?? 0)) continue;
        counts[d]++;
      }
      sel.add(q._previewId);
    }
    return sel;
  };

  // Pre-tick as many as the open slots allow — mirrors the assessment-side picker.
  const [selected, setSelected] = useState<Set<string>>(fillSlots);

  // When the document holds more new questions than the exercise can take,
  // say so — and why — instead of silently pre-ticking only the first few.
  const fitCount = fillSlots().size;
  const overflow = selectable.length - fitCount;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const overflowNote = (() => {
    if (!selectionQuota || overflow <= 0) return '';
    const lead = fitCount
      ? `Only ${fitCount} of the ${plural(selectable.length, 'new question')} can be added`
      : `None of the ${plural(selectable.length, 'new question')} can be added`;
    if (selectionQuota.mode === 'difficulty') {
      const open = (['easy', 'medium', 'hard'] as Diff[]).map(d => `${capFor(d) ?? 0} ${d}`).join(', ');
      return `${lead}: open slots are ${open}, and each question goes to its own level (the level being added, when the document gives none). To add the rest, raise the counts in Edit Exercise, then upload again.`;
    }
    const why = limitInfo && limitInfo.configured > 0
      ? `this exercise is set to ${plural(limitInfo.configured, 'question')} and already has ${limitInfo.used}`
      : `no more open ${slots}s`;
    return `${lead}: ${why}. To add the rest, raise the question count in Edit Exercise, then upload again.`;
  })();

  const selectedByDiff = useMemo(() => {
    const counts: Record<Diff, number> = { easy: 0, medium: 0, hard: 0 };
    questions.forEach(q => { if (selected.has(q._previewId)) counts[diffOf(q.difficulty)]++; });
    return counts;
  }, [questions, selected]);

  const toggle = (q: any) => {
    const id = q._previewId;
    if (addedIds.has(id)) {
      toast('Already in this exercise — it is not added again.', { icon: 'ℹ️', id: 'doc-cap' });
      return;
    }
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); return next; }

      if (totalCap !== null && next.size >= totalCap) {
        toast(totalCap
          ? `Only ${totalCap} open ${slots}${totalCap === 1 ? '' : 's'} — deselect one to swap.`
          : `All ${slots}s are already used.`, { icon: 'ℹ️', id: 'doc-cap' });
        return prev;
      }
      if (selectionQuota?.mode === 'difficulty') {
        const d = diffOf(q.difficulty);
        const cap = capFor(d) ?? 0;
        if (cap === 0) {
          const open = (['easy', 'medium', 'hard'] as Diff[])
            .filter(k => (capFor(k) ?? 0) > 0)
            .map(k => `${k} (${capFor(k)})`);
          toast(
            open.length
              ? `This exercise has no open ${d} slots. Open: ${open.join(', ')}.`
              : `All ${slots}s are already used.`,
            { icon: 'ℹ️', id: 'doc-cap' },
          );
          return prev;
        }
        // Count from `prev`, not the render-time tally, so quick clicks can't overshoot.
        const inLevel = questions.filter(x => next.has(x._previewId) && diffOf(x.difficulty) === d).length;
        if (inLevel >= cap) {
          toast(`All ${cap} ${d} slot${cap === 1 ? '' : 's'} ticked — deselect a ${d} question to swap.`, { icon: 'ℹ️', id: 'doc-cap' });
          return prev;
        }
      }
      next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    const next = fillSlots();
    if (next.size < selectable.length) {
      toast(`Selected ${next.size} of ${selectable.length} — the rest exceed the open ${slots}s.`, { icon: 'ℹ️', id: 'doc-cap' });
    }
    setSelected(next);
  };

  const quotaChip = () => {
    if (!selectionQuota) return `${selected.size} selected`;
    if (selectionQuota.mode === 'general') return `${selected.size} / ${totalCap} open slots`;
    const parts = (['easy', 'medium', 'hard'] as Diff[])
      .filter(d => (capFor(d) ?? 0) > 0 || selectedByDiff[d] > 0)
      .map(d => `${d[0].toUpperCase()}${d.slice(1)} ${selectedByDiff[d]}/${capFor(d)}`);
    return parts.length ? parts.join(' · ') : 'No open slots';
  };

  return (
    <>
      <div className="fixed inset-0 z-[120]" style={{ background: 'rgba(26,26,46,0.45)', backdropFilter: 'blur(3px)' }} onClick={blinkOutside} />
      <div className="fixed inset-0 z-[121] flex items-center justify-center p-3 sm:p-4" style={{ pointerEvents: 'none' }}>
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col"
          style={{ ...JKT, border: '1px solid #e4e4ed', maxHeight: '84dvh', pointerEvents: 'auto' }}>

          {/* Header */}
          <div className="flex items-start justify-between gap-3 px-4 py-3" style={{ borderBottom: '1px solid #e4e4ed' }}>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(8,145,178,0.1)' }}>
                <FileText size={14} style={{ color: '#0891b2' }} />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-bold" style={{ color: '#1a1a2e' }}>Select questions to import</div>
                <div className="text-[10.5px]" style={{ color: '#8b8b9e' }}>
                  {questions.length} found in the document
                  {addedIds.size > 0 && ` · ${addedIds.size} already added`}
                  {slotWord && ` — imports use the ${slotWord} quota`}
                </div>
              </div>
            </div>
            <button data-modal-close onClick={onClose} className="max-sm:!p-2" style={{ cursor: 'pointer', color: '#bcbccc', lineHeight: 0, padding: 4 }}
              onMouseEnter={e => (e.currentTarget.style.color = '#6b6b7e')}
              onMouseLeave={e => (e.currentTarget.style.color = '#bcbccc')}>
              <X size={15} />
            </button>
          </div>

          {overflowNote && (
            <div role="note" className="px-4 py-2 text-[11px] leading-snug"
              style={{ background: '#fff8eb', borderBottom: '1px solid #fde7c2', color: '#92400e' }}>
              {overflowNote}
            </div>
          )}

          {/* Rows */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5" style={{ scrollbarWidth: 'thin' }}>
            {questions.map(q => {
              const isAdded = addedIds.has(q._previewId);
              const isSel = !isAdded && selected.has(q._previewId);
              const d = diffOf(q.difficulty);
              const ds = DIFF_STYLE[d];
              const tcs = Array.isArray(q.testCases) ? q.testCases : [];
              const hidden = tcs.filter((t: any) => t?.isHidden).length;
              return (
                <button key={q._previewId} onClick={() => toggle(q)} aria-disabled={isAdded}
                  title={isAdded ? 'Already in this exercise' : undefined}
                  className="w-full text-left rounded-lg px-2.5 py-2 flex items-center gap-2.5 transition-all"
                  style={{
                    border: `1px solid ${isSel ? '#F27757' : '#ecedf1'}`,
                    background: isAdded ? '#f7f7fa' : isSel ? 'rgba(242,119,87,0.04)' : '#fff',
                    cursor: isAdded ? 'not-allowed' : 'pointer',
                    opacity: isAdded ? 0.6 : 1,
                  }}>
                  {isAdded
                    ? <CheckCircle2 size={15} className="flex-shrink-0" style={{ color: '#9ca3af' }} />
                    : isSel
                      ? <CheckSquare size={15} className="flex-shrink-0" style={{ color: '#F27757' }} />
                      : <Square size={15} className="flex-shrink-0" style={{ color: '#cfcfda' }} />}
                  <div className="flex-1 min-w-0">
                    <div className="text-[12px] font-semibold truncate" style={{ color: '#1a1a2e' }}>
                      {q.docLabel && <span style={{ color: '#8b8b9e', fontWeight: 600, marginRight: 6 }}>{q.docLabel}</span>}
                      {q.title || 'Untitled question'}
                    </div>
                    {(tcs.length > 0 || typeof q.marks === 'number') && (
                      <div className="flex items-center gap-2 mt-0.5 text-[10px]" style={{ color: '#8b8b9e' }}>
                        {tcs.length > 0 && <span className="inline-flex items-center gap-1"><FlaskConical size={9} />{tcs.length} test case{tcs.length === 1 ? '' : 's'}</span>}
                        {hidden > 0 && <span className="inline-flex items-center gap-1"><EyeOff size={9} />{hidden} hidden</span>}
                        {/* Marks read off the paper's header line — informational; the
                            exercise's own scoring config still decides the saved score. */}
                        {typeof q.marks === 'number' && <span>{q.marks} mark{q.marks === 1 ? '' : 's'} on paper</span>}
                      </div>
                    )}
                  </div>
                  {isAdded ? (
                    <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0"
                      style={{ color: '#6b7280', background: '#eceef2' }}>
                      Already added
                    </span>
                  ) : showLevel(q) && (
                    <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0 capitalize"
                      style={{ color: ds.color, background: ds.bg }}>
                      {d}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Footer */}
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-end gap-2 px-4 py-3" style={{ borderTop: '1px solid #e4e4ed', background: '#fafafa' }}>
            <span className="text-[10.5px] font-semibold flex-1 basis-full sm:basis-0 min-w-0 truncate" style={{ color: '#6b6b7e' }}>{quotaChip()}</span>
            <button onClick={selectAll}
              className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg transition-all"
              style={{ border: '1px solid #e4e4ed', color: '#6b6b7e', background: '#fff', cursor: 'pointer' }}>
              Select all
            </button>
            <button data-modal-dismiss onClick={onClose}
              className="text-[11px] font-semibold px-2.5 py-1.5 rounded-lg transition-all"
              style={{ border: '1px solid #e4e4ed', color: '#6b6b7e', background: '#fff', cursor: 'pointer' }}>
              Cancel
            </button>
            <button
              onClick={() => {
                if (selected.size === 0) {
                  toast(selectable.length ? 'Tick at least one question.' : 'Every question in this document is already in the exercise.', { icon: 'ℹ️', id: 'doc-cap' });
                  return;
                }
                onConfirm(questions.filter(q => selected.has(q._previewId) && !addedIds.has(q._previewId)));
              }}
              className="text-[11px] font-bold px-3 py-1.5 rounded-lg text-white transition-all"
              style={{ background: selected.size ? '#F27757' : '#f3c1b2', cursor: selected.size ? 'pointer' : 'not-allowed', border: 'none' }}>
              Use {selected.size} selected
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default DocQuestionPicker;
