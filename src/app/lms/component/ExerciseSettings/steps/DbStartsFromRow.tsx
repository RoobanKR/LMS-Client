'use client';
// "Database starts from" — Exercise Details row for Database exercises.
// Picks an earlier database exercise of the course; this exercise's questions
// then start on the database that exercise leaves (its own start, then the
// trainer's answer query for each of its questions — server services/dbChain.js),
// so exercise 2, 3, 4 … can each continue where the previous one ends.
import React, { useEffect, useMemo, useState } from 'react';
import styles from '../AssignmentSettings.module.css';
import { SettingsHelp } from '../SettingsHelp';
import {
  fetchDbExercises, type DbExerciseOption, type DbStartsFrom,
} from '@/app/lms/pages/courses/coursesdetailedview/components/dbCompiler';

const ENGINE_NAME: Record<string, string> = { postgresql: 'PostgreSQL', mysql: 'MySQL', mongodb: 'MongoDB' };

export function DbStartsFromRow({ nodeId, exerciseId, value, onChange, disabled }: {
  /** The node being edited — the server finds its course from it. */
  nodeId: string;
  /** This exercise's _id when it is saved (it is left out of the list). */
  exerciseId?: string | null;
  value: DbStartsFrom | null;
  onChange: (value: DbStartsFrom | null) => void;
  disabled?: boolean;
}) {
  const [list, setList] = useState<DbExerciseOption[] | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    if (!nodeId) return;
    let live = true;
    setList(null);
    setFailed('');
    fetchDbExercises(nodeId).then(r => {
      if (!live) return;
      if (r.ok) setList(r.exercises);
      else setFailed(r.error || "Couldn't load this course's database exercises.");
    });
    return () => { live = false; };
  }, [nodeId]);

  // Not itself, and not one that already starts from this exercise (a loop).
  const choices = useMemo(() => (list || []).filter(e =>
    e.exerciseId !== exerciseId && !(exerciseId && e.startsFrom?.exerciseId === exerciseId)), [list, exerciseId]);
  const groups = useMemo(() => {
    const byNode = new Map<string, DbExerciseOption[]>();
    for (const e of choices) {
      const key = e.nodeTitle || 'Other';
      if (!byNode.has(key)) byNode.set(key, []);
      byNode.get(key)!.push(e);
    }
    return [...byNode.entries()];
  }, [choices]);
  const picked = value ? (list || []).find(e => e.exerciseId === value.exerciseId) || null : null;
  const labelOf = (e: DbExerciseOption) =>
    `${e.code ? `${e.code} · ` : ''}${e.name || 'Untitled exercise'} (${e.questions} q${e.engines.length ? ` · ${e.engines.map(x => ENGINE_NAME[x] || x).join('/')}` : ''})`;
  const noAnswer = picked ? picked.questions - picked.withSolution : 0;

  return <div className={styles.fieldRow}>
    <div className={styles.fieldLabel}>
      <label htmlFor="exercise-db-starts-from">Database starts from</label>
      <SettingsHelp content="Empty database: every question starts with nothing (or its own setup script). Pick an earlier exercise to start where it ends: its answer queries run first, then the student's query. Every student gets the same data, so the auto-check stays fair. Exercise 3 can start from exercise 2, which starts from exercise 1, and so on." />
    </div>
    <div className={styles.fieldControl}>
      <span className={styles.selectControl} style={{ width: 440 }}>
        <select id="exercise-db-starts-from" value={value?.exerciseId || ''} disabled={disabled || (list === null && !failed)}
          onChange={event => {
            const id = event.target.value;
            if (!id) return onChange(null);
            const e = (list || []).find(x => x.exerciseId === id);
            if (e) onChange({ exerciseId: e.exerciseId, nodeId: e.nodeId, nodeType: e.nodeType, exerciseName: e.name });
          }}>
          <option value="">Empty database (default)</option>
          {value && list && !picked && <option value={value.exerciseId}>{value.exerciseName || 'An exercise no longer in this course'}</option>}
          {groups.map(([title, items]) => <optgroup key={title} label={title}>
            {items.map(e => <option key={e.exerciseId} value={e.exerciseId}>{labelOf(e)}</option>)}
          </optgroup>)}
        </select>
        <span className={styles.selectArrows} aria-hidden="true" />
      </span>
      {list === null && !failed && <p className={styles.fieldNote}>Loading this course&apos;s database exercises…</p>}
      {failed && <p className={styles.fieldNote}>{failed}</p>}
      {list && !choices.length && <p className={styles.fieldNote}>No other database exercise in this course yet.</p>}
      {value && list && !picked && <p className={styles.fieldError} role="alert">That exercise is no longer in this course. Pick another one or Empty database.</p>}
      {picked && <p className={styles.fieldNote}>
        Questions here start on the database &ldquo;{picked.name}&rdquo; leaves: its answer queries run first, then the student&apos;s query. Every student gets the same data.
      </p>}
      {picked && noAnswer > 0 && <p className={styles.fieldError} role="alert">
        {noAnswer} of its {picked.questions} questions {noAnswer === 1 ? 'has' : 'have'} no answer query, so {noAnswer === 1 ? 'its' : 'their'} changes are not in that database. Add the answer queries in that exercise.
      </p>}
    </div>
  </div>;
}
