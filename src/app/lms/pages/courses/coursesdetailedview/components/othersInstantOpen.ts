import { useEffect, useLayoutEffect } from 'react';

// Other exercises open at once from the copy the launcher just stored.
//
// The course page (handleExerciseSelect) and the We Do / You Do start pages put the
// exercise they already hold into localStorage ("currentOthersExercise") right before
// they route to the Other exercise page. That page used to ignore it and wait for
// GET /exercise/:id behind a full-screen "Loading exercise..." — slow on big topic
// documents. Now it opens from the stored copy and fetches the server copy quietly,
// the way the programming page already does with "currentProgrammingExercise".

export const OTHERS_STASH_KEY = 'currentOthersExercise';

/** Layout effect in the browser (applies the stored copy before the first paint), plain effect on the server. */
export const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/** The stored copy, only when it is this exercise and carries its Other questions. */
export function readStashedOthersExercise(exerciseId: string | null): any | null {
  if (typeof window === 'undefined' || !exerciseId) return null;
  try {
    const raw = localStorage.getItem(OTHERS_STASH_KEY);
    if (!raw) return null;
    const ex = JSON.parse(raw);
    if (!ex || String(ex._id || '') !== String(exerciseId)) return null;
    const qs = Array.isArray(ex.questions) ? ex.questions : [];
    if (!qs.some((q: any) => q && q.questionType === 'others')) return null;
    return ex;
  } catch {
    return null;
  }
}

const stable = (v: any): any =>
  Array.isArray(v) ? v.map(stable)
    : v && typeof v === 'object'
      ? Object.keys(v).sort().reduce((o: any, k) => { o[k] = stable(v[k]); return o; }, {})
      : v;

/** Everything OthersExam shows: id, title, exercise information and the Other questions. */
export function othersExamSignature(ex: any): string {
  if (!ex) return '';
  const qs = (Array.isArray(ex.questions) ? ex.questions : []).filter((q: any) => q && q.questionType === 'others');
  try {
    return JSON.stringify(stable({ id: ex._id, title: ex.title, info: ex.exerciseInformation, qs }));
  } catch {
    return `unserialisable-${Date.now()}`;
  }
}

/** An error the server meant (no token, 401 / 403 / 404): it replaces an open exam with the error screen. */
export const othersRefusal = (message: string) => Object.assign(new Error(message), { refused: true });
