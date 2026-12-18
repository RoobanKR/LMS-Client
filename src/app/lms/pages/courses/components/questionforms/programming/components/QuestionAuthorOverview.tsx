import React, { useId, useState } from 'react';
import { BarChart3, ChevronDown, ChevronRight, ChevronUp, Clock3, FileText, Gauge } from 'lucide-react';
import styles from '../QuestionAuthor.module.css';

// Card header that opens / closes its own body (Exercise details, Overall
// questions overview). A real button, so Enter / Space and focus work.
function CollapsibleHeader({ icon, title, sub, open, onToggle, controls }: {
  icon: React.ReactNode; title: string; sub?: React.ReactNode; open: boolean; onToggle: () => void; controls: string;
}) {
  return (
    <button type="button" className={styles.cardHead} aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      <span className={styles.cardIcon} aria-hidden="true">{icon}</span>
      <span className={styles.cardText}><span className={styles.cardTitle}>{title}</span>{sub && <span className={styles.cardSub}>{sub}</span>}</span>
      <span className={styles.cardChevron} aria-hidden="true">
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </span>
    </button>
  );
}

export function QuestionAuthorOverview({
  exercise, difficulty, levelTotal, levelAdded, total, added,
  levelMarks, levelUsedMarks, totalMarks, usedMarks, marksPerQuestion, fixed,
  isGeneral, perLevel = [],
}: {
  exercise: any; difficulty: string; levelTotal: number; levelAdded: number; total: number; added: number;
  levelMarks: number; levelUsedMarks: number; totalMarks: number; usedMarks: number; marksPerQuestion: number;
  fixed: boolean; isGeneral: boolean;
  perLevel?: { level: string; total: number; added: number; perQuestion: number; fixed: boolean }[];
  // Accept and ignore old props from earlier render sites so callers do not
  // have to be updated in lock-step; keeps the interface backwards-compatible.
  sources?: { name: string; remaining: number }[];
  activeTab?: string; hasTitle?: boolean; hasDescription?: boolean; testCaseCount?: number; errors?: string[];
}) {
  const levelName = isGeneral ? 'Assignment' : difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
  const fmt = (n: number) => Number(n.toFixed(2));
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  // Narrow screens only (CSS hides the toggle on desktop): the cards fold
  // into one bar under the editor so the action bar stays on screen.
  const [mobileOpen, setMobileOpen] = useState(false);
  const graded = exercise.isGraded !== false;
  const uid = useId();
  const detailsId = `${uid}-details`, overviewId = `${uid}-overview`, panelId = `${uid}-panel`;
  const summaryText = isGeneral ? `${added} / ${total} created` : `${levelName} · ${levelAdded} / ${levelTotal} created`;

  return <aside id={panelId} className={styles.overview} aria-label="Question overview" data-open={mobileOpen ? 'true' : 'false'}
    onKeyDown={e => { if (e.key === 'Escape' && mobileOpen) { e.stopPropagation(); setMobileOpen(false); } }}>
    <button type="button" className={styles.overviewToggle} aria-expanded={mobileOpen} aria-controls={panelId}
      onClick={() => setMobileOpen(v => !v)}>
      <span>Question overview</span>
      <span>{summaryText}</span>
      {mobileOpen ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronUp size={16} aria-hidden="true" />}
    </button>

    {/* 1. Exercise details — collapsible, closed by default. */}
    <section className={styles.overviewCard}>
      <CollapsibleHeader icon={<FileText size={20} />} title="Exercise details"
        sub="ID, type, duration and totals" controls={detailsId}
        open={detailsOpen} onToggle={() => setDetailsOpen(v => !v)} />
      {detailsOpen && (
        <dl id={detailsId} className={`${styles.summary} ${styles.cardBody}`}>
          <div><dt>Exercise ID</dt><dd>{exercise.exerciseInformation?.exerciseId || '—'}</dd></div>
          <div><dt>Name</dt><dd>{exercise.exerciseInformation?.exerciseName || 'Untitled'}</dd></div>
          <div><dt>Type</dt><dd>{exercise.exerciseType || 'Programming'}</dd></div>
          <div><dt>Assessment</dt><dd>{graded ? 'Graded' : 'Non-graded'}</dd></div>
          <div><dt>Configuration</dt><dd>{isGeneral ? 'General' : 'Level based'}</dd></div>
          <div><dt>Duration</dt><dd><Clock3 size={12} aria-hidden="true" /> {exercise.exerciseInformation?.totalDuration || '—'} minutes</dd></div>
          {graded && <div><dt>Total marks</dt><dd>{fmt(totalMarks)}</dd></div>}
          <div><dt>Total questions</dt><dd>{total}</dd></div>
        </dl>
      )}
    </section>

    {/* 2. Overall questions overview — collapsible per-level breakdown. */}
    <section className={styles.overviewCard}>
      <CollapsibleHeader icon={<BarChart3 size={20} />} title="Overall questions overview"
        sub="Per-difficulty questions and marks" controls={overviewId}
        open={overviewOpen} onToggle={() => setOverviewOpen(v => !v)} />
      {overviewOpen && (
        isGeneral || perLevel.length === 0 ? (
          <dl id={overviewId} className={`${styles.summary} ${styles.cardBody}`}>
            <div><dt>Total questions</dt><dd>{added} / {total}</dd></div>
            {graded && <>
              <div><dt>Total marks</dt><dd>{fmt(totalMarks)}</dd></div>
              <div><dt>Used marks</dt><dd>{fmt(usedMarks)}</dd></div>
              <div><dt>Remaining marks</dt><dd>{fmt(Math.max(0, totalMarks - usedMarks))}</dd></div>
            </>}
          </dl>
        ) : (
          <div id={overviewId} className={`${styles.levelList} ${styles.cardBody}`}>
            {perLevel.map(row => {
              const rowMarks = row.total * row.perQuestion;
              return (
                <div key={row.level} className={styles.levelBlock}>
                  <div className={styles.levelBlockHead}>
                    <span className={styles.difficultyText} data-level={row.level}>{row.level}</span>
                    <span>{row.added} / {row.total} created</span>
                  </div>
                  <div className={styles.levelBlockBody}>
                    <span>Total questions: <b>{row.total}</b></span>
                    {graded && (
                      row.fixed
                        ? <span>Marks: <b>{fmt(rowMarks)}</b> total · <b>{fmt(row.perQuestion)}</b> per question (fixed)</span>
                        : <span>Marks: individual per question</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}
    </section>

    {/* 3. Current difficulty — always open: progress first, numbers below. */}
    {!isGeneral && (() => {
      const pct = levelTotal > 0 ? Math.min(100, Math.round((levelAdded / levelTotal) * 100)) : 0;
      const barColor = pct >= 100 ? 'var(--lms-success, #16A34A)' : pct > 0 ? 'var(--lms-orange, #F27757)' : '#CBD5E1';
      return (
        <section className={styles.overviewCard}>
          <div className={styles.cardHead}>
            <span className={styles.cardIcon} aria-hidden="true"><Gauge size={20} /></span>
            <div className={styles.cardText}>
              <h3 className={styles.cardTitle}>Current difficulty</h3>
              <p className={`${styles.cardSub} ${styles.difficultyText} ${styles.levelName}`} data-level={difficulty}>{levelName}</p>
            </div>
          </div>
          <div className={styles.progressHead}>
            <span>Progress</span>
            <strong>{pct}%</strong>
          </div>
          <div className={styles.progressTrack} role="progressbar" aria-valuemin={0} aria-valuemax={levelTotal} aria-valuenow={levelAdded}
            aria-label={`${levelAdded} of ${levelTotal} questions added at ${levelName} difficulty`}>
            <div className={styles.progressFill} style={{ width: `${pct}%`, background: barColor }} />
          </div>
          <dl className={styles.summary}>
            <div><dt>Total questions</dt><dd>{levelTotal}</dd></div>
            <div><dt>Created</dt><dd>{levelAdded} / {levelTotal}</dd></div>
            {graded && <>
              <div><dt>Total marks</dt><dd>{fmt(levelMarks)}</dd></div>
              <div><dt>Per question</dt><dd>{fixed ? `${fmt(marksPerQuestion)} (fixed)` : 'Individual'}</dd></div>
            </>}
          </dl>
        </section>
      );
    })()}
  </aside>;
}
