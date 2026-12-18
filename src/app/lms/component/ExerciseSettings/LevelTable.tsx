'use client';
// Questions and marks per difficulty level — one row for Easy, Medium and Hard.
// Programming and Other exercises keep their level data in different places; each
// passes its own handlers and gets the same table.
import React from 'react';
import { CircleAlert, Check, Minus } from 'lucide-react';
import ui from './SettingsScreen.module.css';
import { Callout, Hint, NumberBox, SelectBox, Stepper } from './FormControls';
import { SettingsHelp } from './SettingsHelp';

export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: Level[] = ['easy', 'medium', 'hard'];
export const LEVEL_LABEL: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

export const tidy = (n: number) => Number((n || 0).toFixed(2)).toLocaleString('en-IN');
export const questionsText = (n: number) => `${n} ${n === 1 ? 'question' : 'questions'}`;
export const marksText = (n: number) => `${tidy(n)} ${n === 1 ? 'mark' : 'marks'}`;

const DISTRIBUTION = [
  { value: 'level_specific', label: 'Same marks' },
  { value: 'question_specific', label: 'Individual' },
];

export interface LevelRow {
  level: Level;
  count: number;
  /** 'question_specific' holds one total for the level, shared out per question later. */
  distribution: 'level_specific' | 'question_specific';
  marks: number;
  countError?: string;
  marksError?: string;
  /** Questions but no marks yet: outlined, without a message until the form is saved. */
  marksMissing?: boolean;
  /** No questions here, so the marks cannot be edited by accident. */
  off?: boolean;
}

export function LevelTable({ rows, graded, onCount, onCountBlur, onDistribution, onMarks, onPick }: {
  rows: LevelRow[];
  graded: boolean;
  onCount: (level: Level, count: number) => void;
  onCountBlur?: () => void;
  onDistribution: (level: Level, value: 'level_specific' | 'question_specific') => void;
  onMarks: (level: Level, marks: number) => void;
  /** Selection level only: tick up to two levels. Levels without a tick are off. */
  onPick?: (level: Level, picked: boolean) => void;
}) {
  const totalOf = (row: LevelRow) => (row.count <= 0 ? 0 : row.distribution === 'question_specific' ? row.marks : row.count * row.marks);
  const questions = rows.reduce((sum, row) => sum + (row.count || 0), 0);
  const marks = rows.reduce((sum, row) => sum + totalOf(row), 0);
  return <div className={ui.levels} data-graded={graded} role="table" aria-label="Questions per difficulty level">
    <div role="rowgroup">
      <div role="row" className={ui.levelsHead}>
        <span role="columnheader">Difficulty</span>
        <span role="columnheader">Questions</span>
        {graded && <>
          <span role="columnheader">Distribution<SettingsHelp content="Same marks gives every question in the level the same value. Individual lets you set each question’s marks while creating it." /></span>
          <span role="columnheader">Marks / question</span>
          <span role="columnheader" data-end>Total</span>
        </>}
      </div>
    </div>
    <div role="rowgroup">
      {rows.map(row => {
        const name = LEVEL_LABEL[row.level];
        const empty = row.count <= 0;
        const individual = row.distribution === 'question_specific';
        return <div key={row.level} role="row" className={ui.levelRow}>
          <div role="rowheader" className={ui.levelName}>
            {onPick
              ? <label style={{ display: 'flex', alignItems: 'center', gap: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={!empty} onChange={event => onPick(row.level, event.target.checked)} />
                  <i className={ui.dot} data-level={row.level} aria-hidden="true" />{name}
                </label>
              : <><i className={ui.dot} data-level={row.level} aria-hidden="true" />{name}</>}
          </div>
          <div role="cell" className={ui.stepperCell} data-label="Questions">
            <Stepper value={row.count || 0} label={`${name} questions`} disabled={!!onPick && empty} waitForBlur={!!onPick} invalid={!!row.countError}
              onChange={count => onCount(row.level, count)} onBlur={onCountBlur} />
          </div>
          {graded && <>
            <div role="cell" data-label="Distribution" data-off={row.off || undefined} inert={row.off || undefined}>
              <SelectBox value={row.distribution} options={DISTRIBUTION} ariaLabel={`${name} mark distribution`}
                onChange={value => onDistribution(row.level, value as LevelRow['distribution'])} />
            </div>
            <div role="cell" data-label={individual ? 'Marks for the level' : 'Marks / question'} data-off={row.off || undefined} inert={row.off || undefined}>
              <NumberBox value={row.marks || 0} max={1000} invalid={!!row.marksError || row.marksMissing} placeholder="Marks" suffix={individual ? 'in all' : undefined}
                ariaLabel={individual ? `${name} marks for the level` : `${name} marks per question`}
                onChange={value => onMarks(row.level, value)} />
            </div>
            <div role="cell" className={ui.levelTotal} data-label="Total" data-zero={empty || undefined}>{empty ? '—' : tidy(totalOf(row))}</div>
          </>}
          {row.countError && <p className={ui.levelError} role="alert">{row.countError}</p>}
          {graded && row.marksError && <p className={ui.levelError} role="alert">{name}: {row.marksError}</p>}
        </div>;
      })}
    </div>
    <div role="rowgroup">
      <div role="row" className={ui.levelsFoot}>
        <span role="rowheader">Total</span>
        <span role="cell">{questionsText(questions)}</span>
        {graded && <span role="cell">{marksText(marks)}</span>}
      </div>
    </div>
  </div>;
}

/** The line under the table: what does not add up, or how the marks work. Levels
 *  without marks are already outlined in the table, so that message is left out. */
export function LevelNote({ rows, mismatch }: { rows: LevelRow[]; mismatch: string | null }) {
  if (mismatch && !mismatch.startsWith('Please enter marks for:')) return <div className={ui.callouts}><Callout tone="bad">{mismatch}</Callout></div>;
  return <Hint>{rows.some(row => row.count > 0 && row.distribution === 'question_specific')
    ? 'A level set to Individual holds a total here. You share it out per question while creating them.'
    : 'Same marks gives every question in a level the same value.'}</Hint>;
}

/** "50 of 50 marks allocated", with what is left or over when it does not add up. */
export function Allocated({ used, total }: { used: number; total: number }) {
  const gap = Math.round(((total || 0) - used) * 100) / 100;
  const state = gap === 0 && total > 0 ? 'done' : gap < 0 ? 'over' : 'left';
  return <span className={ui.allocated} data-state={state}>
    <i aria-hidden="true">{state === 'done' ? <Check size={16} strokeWidth={2.5} /> : state === 'over' ? <CircleAlert size={16} /> : <Minus size={16} strokeWidth={2.5} />}</i>
    <span>{tidy(used)} of {tidy(total)} marks allocated{gap !== 0 && <> · <b>{tidy(Math.abs(gap))} {gap > 0 ? 'left' : 'over'}</b></>}</span>
  </span>;
}
