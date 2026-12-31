"use client";
// A React question has files of its own (App.jsx, main.jsx …), so each one gets
// its own workspace in the student editors. HTML / CSS / JS questions keep
// sharing one workspace, as they always did (key "web").
//
// This hook swaps the workspace when the question changes, looks for the
// student's earlier work once per question, keeps a draft on this computer
// (tests) and knows which work has not been sent to the server yet.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isReactQuestion } from './reactProject';
import { startingWorkspace, submittedWorkspace, workHash } from './reactWorkspace';

export const WEB_KEY = 'web';
const EARLIER_WORK_WAIT = 8000;

export interface Kept { files: any[]; folders: any[]; activeFileId: string; openFiles: string[] }
export interface Work { questionId: string; files: any[]; folders: any[] }

interface Options {
  question: any;
  /** The question's own key (its id). */
  questionKey: string;
  languages: unknown;
  /** What the editor holds now. */
  current: Kept;
  /** Puts a workspace into the editor. */
  load: (work: Kept) => void;
  /** The files an HTML / CSS / JS question starts with. */
  webStart: (question: any) => Kept;
  /** False while the student has not started the test. */
  ready?: boolean;
  /** The student's last submitted files for a question; leave out where nothing is stored. */
  submitted?: (questionId: string) => Promise<{ files?: any[]; folders?: any[]; at?: string | null } | null>;
  /** Keep a draft on this computer under this name; `attempt` = the attempt it belongs to. */
  draft?: { name: string; attempt: string } | null;
  /** Every question of the exercise: after a refresh, drafts of questions that are not open count too. */
  questions?: { key: string; question: any }[];
}

const ofWorkspace = (w: { files: any[]; folders: any[]; activeFileId: string }): Kept => ({ ...w, openFiles: [w.activeFileId] });
const draftName = (name: string, key: string) => `react_draft_${name}_${key}`;
/** The draft of a question, when it belongs to this attempt. */
const readDraft = (d: Options['draft'], key: string): any => {
  if (!d) return null;
  try {
    const draft = JSON.parse(localStorage.getItem(draftName(d.name, key)) || 'null');
    return draft && Array.isArray(draft.files) && draft.files.length && (draft.attempt || '') === d.attempt ? draft : null;
  } catch { return null; }
};
const ofDraft = (draft: any): Kept => {
  const open = draft.activeFileId || draft.files[0].id;
  return { files: draft.files, folders: draft.folders || [], activeFileId: open, openFiles: [open] };
};

export function useReactWorkspace(options: Options) {
  const o = useRef(options);
  o.current = options;
  const { ready = true } = options;
  const reactQuestion = isReactQuestion(options.question, options.languages);
  const key = reactQuestion ? options.questionKey : WEB_KEY;

  const kept = useRef(new Map<string, Kept>());
  const shown = useRef(key);                               // whose files the editor holds
  const looked = useRef(new Map<string, number>());        // earlier work asked for (or not needed)
  const started = useRef(new Map<string, string>());       // each question's files as it began
  const sent = useRef(new Map<string, string>());          // … as last stored on the server
  const [loadingKey, setLoadingKey] = useState<string | null>(null);

  if (reactQuestion && !started.current.has(key)) {
    const w = startingWorkspace(options.question);
    started.current.set(key, workHash(w.files, w.folders));
  }

  const put = useCallback((k: string, work: Kept) => {
    kept.current.set(k, work);
    if (shown.current === k) o.current.load(work);
  }, []);

  // Another question: keep this one's files, bring the other one's.
  useLayoutEffect(() => {
    const from = shown.current;
    if (from === key) return;
    kept.current.set(from, o.current.current);
    shown.current = key;
    const next = kept.current.get(key)
      || (key === WEB_KEY ? o.current.webStart(o.current.question) : ofWorkspace(startingWorkspace(o.current.question)));
    o.current.load(next);
  }, [key]);

  // The first time a React question is open: the student's earlier work, from
  // this computer's draft or the last submission, whichever is newer.
  useEffect(() => {
    if (!reactQuestion || !ready || looked.current.has(key)) return;
    const turn = Date.now();
    looked.current.set(key, turn);
    const draft = readDraft(o.current.draft, key);
    const use = (answer: { files?: any[]; folders?: any[]; at?: string | null } | null) => {
      if (looked.current.get(key) !== turn) return;
      const before = submittedWorkspace(answer?.files, answer?.folders);
      if (before) sent.current.set(key, workHash(before.files, before.folders));
      const newer = !!draft && (!before || !answer?.at || new Date(draft.at).getTime() >= new Date(answer.at).getTime());
      if (newer) put(key, ofDraft(draft));
      else if (before) put(key, ofWorkspace(before));
    };
    const ask = o.current.submitted;
    if (!ask || key.startsWith('question-')) { use(null); return; }
    setLoadingKey(key);
    let timer: ReturnType<typeof setTimeout>;
    Promise.race([ask(key), new Promise<null>((done) => { timer = setTimeout(() => done(null), EARLIER_WORK_WAIT); })])
      .catch(() => null)
      .then((answer) => { clearTimeout(timer); use(answer); })
      .finally(() => setLoadingKey((k) => (k === key ? null : k)));
  }, [key, reactQuestion, ready, put]);

  // After a refresh the other questions may have drafts that never reached the
  // server. They count as unsent work even if the student does not open them.
  useEffect(() => {
    if (!ready || !o.current.draft) return;
    (o.current.questions || []).forEach(({ key: k, question }) => {
      if (k === shown.current || looked.current.has(k) || !isReactQuestion(question, o.current.languages)) return;
      const draft = readDraft(o.current.draft, k);
      if (!draft) return;
      Promise.resolve(o.current.submitted?.(k) ?? null).catch(() => null).then((answer) => {
        if (looked.current.has(k)) return; // opened meanwhile: looked up there
        if (answer?.at && new Date(answer.at).getTime() > new Date(draft.at).getTime()) return;
        const begin = startingWorkspace(question);
        const before = submittedWorkspace(answer?.files, answer?.folders);
        started.current.set(k, workHash(begin.files, begin.folders));
        if (before) sent.current.set(k, workHash(before.files, before.folders));
        kept.current.set(k, ofDraft(draft));
      });
    });
  }, [ready]);

  // Tests: a draft on this computer, so a refresh does not lose the code.
  const { files, folders, activeFileId } = options.current;
  useEffect(() => {
    const d = o.current.draft;
    if (!d || !reactQuestion || !ready || shown.current !== key || loadingKey === key) return;
    if (workHash(files, folders) === started.current.get(key)) return;
    const write = () => {
      try {
        localStorage.setItem(draftName(d.name, key), JSON.stringify({ at: new Date().toISOString(), attempt: d.attempt, files, folders, activeFileId }));
      } catch { /* no room: the server copy still has it */ }
    };
    const timer = setTimeout(write, 600);
    window.addEventListener('pagehide', write);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', write); };
  }, [files, folders, activeFileId, key, reactQuestion, ready, loadingKey]);

  /** Every React question's workspace, the open one included. */
  const all = useCallback((): Record<string, Kept> => {
    const out: Record<string, Kept> = {};
    kept.current.forEach((work, k) => { out[k] = work; });
    out[shown.current] = o.current.current;
    return out;
  }, []);

  /** Saved workspaces come back: they win over the starting files and the last submission. */
  const restore = useCallback((saved: Record<string, Kept>, openKey: string, question: any) => {
    Object.entries(saved).forEach(([k, work]) => { kept.current.set(k, work); if (k !== WEB_KEY) looked.current.set(k, -1); });
    setLoadingKey(null);
    shown.current = openKey;
    o.current.load(saved[openKey] || (openKey === WEB_KEY ? o.current.webStart(question) : ofWorkspace(startingWorkspace(question))));
  }, []);

  const markSent = useCallback((questionId: string, work: { files: any[]; folders: any[] } | null) => {
    if (work) sent.current.set(questionId, workHash(work.files, work.folders)); else sent.current.delete(questionId);
  }, []);

  /** React questions the student has changed since they were last sent. */
  const unsent = useCallback((withOpenOne: boolean): Work[] => {
    const out: Work[] = [];
    Object.entries(all()).forEach(([k, work]) => {
      if (k === WEB_KEY || (!withOpenOne && k === shown.current) || !started.current.has(k)) return;
      const h = workHash(work.files, work.folders);
      if (h !== started.current.get(k) && h !== sent.current.get(k)) out.push({ questionId: k, files: work.files, folders: work.folders });
    });
    return out;
  }, [all]);

  /** The test is handed in: its drafts are not needed any more. */
  const dropDrafts = useCallback(() => {
    const d = o.current.draft;
    if (!d) return;
    try { started.current.forEach((_, k) => localStorage.removeItem(draftName(d.name, k))); } catch { /* nothing to remove */ }
  }, []);

  // Loading from the first moment, so that the editor does not come up, go away
  // for the message and come up again (letters typed meanwhile would be lost).
  const aboutToAsk = reactQuestion && ready && !!options.submitted && !key.startsWith('question-') && !looked.current.has(key);

  return { reactQuestion, workKey: key, loading: loadingKey === key || aboutToAsk, all, restore, unsent, markSent, dropDrafts };
}

/** Which workspace a question uses. */
export const workspaceKeyOf = (question: any, questionKey: string, languages: unknown) => (isReactQuestion(question, languages) ? questionKey : WEB_KEY);
