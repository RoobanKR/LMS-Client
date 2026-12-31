"use client";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import ReactProjectEditor, { PROJECT_EDITOR_CSS } from '@/components/react/ReactProjectEditor';
import { defaultReactFiles, isReactCode, normalizeReactProject, toReactCode, type ReactProject } from '@/lib/react/reactProject';

/**
 * The code part of a React question: the files students start with, and the
 * trainer's own solution, each a small project with a live preview.
 */

type Which = 'starter' | 'solution';

export default function ReactCodeSetup({ starter, solution, onStarterChange, onSolutionChange, disabled }: {
  starter: any;
  /** Not a React code yet = the trainer has not written a solution. */
  solution: any;
  onStarterChange: (code: any) => void;
  onSolutionChange: (code: any) => void;
  disabled?: boolean;
}) {
  const [which, setWhich] = useState<Which>('starter');
  const [full, setFull] = useState(false);
  const id = useRef(`rq${Math.random().toString(36).slice(2, 9)}`).current;
  const [version, setVersion] = useState(0);              // after a reset the editor starts fresh
  const code = which === 'starter' ? starter : solution;
  const project = useMemo(() => (isReactCode(code) ? normalizeReactProject(code) : null), [code]);
  const change = which === 'starter' ? onStarterChange : onSolutionChange;

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as HTMLElement)?.closest?.('.monaco-editor, .rcs-in')) setFull(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full]);

  const replace = (p: ReactProject, ask: string) => {
    if (project && !window.confirm(ask)) return;
    change(toReactCode(p));
    setVersion((v) => v + 1);
  };
  const copyStarter = () => replace(normalizeReactProject(starter), 'Replace your solution with the starting files?');

  return (
    <div className={`rcs${full ? ' full' : ''}`} style={full ? undefined : { display: 'flex', flexDirection: 'column', gap: 10 }}>
      <style>{PROJECT_EDITOR_CSS}</style>
      <div className="rcs-head">
        <div className="rcs-seg" role="tablist" aria-label="Project files">
          <button type="button" role="tab" aria-selected={which === 'starter'} onClick={() => setWhich('starter')}>Starting files</button>
          <button type="button" role="tab" aria-selected={which === 'solution'} onClick={() => setWhich('solution')}>Solution</button>
        </div>
        <span className="rcs-note">{which === 'starter' ? 'Students begin with these files.' : 'Optional. Only trainers see it.'}</span>
        <span style={{ flex: 1 }} />
        {!disabled && which === 'starter' && (
          <button type="button" className="rcs-act" onClick={() => replace({ files: defaultReactFiles(), folders: [] }, 'Put back the default files? Your changes in the starting files are removed.')}>Default files</button>
        )}
        {!disabled && which === 'solution' && project && (
          <>
            <button type="button" className="rcs-act" onClick={copyStarter}>Copy starting files</button>
            <button type="button" className="rcs-act" onClick={() => { if (window.confirm('Remove the solution?')) onSolutionChange(null); }}>Remove</button>
          </>
        )}
        <button type="button" className="rcs-act" onClick={() => setFull((v) => !v)}>
          {full ? <><Minimize2 size={13} /> Exit full screen</> : <><Maximize2 size={13} /> Full screen</>}
        </button>
      </div>
      {project
        ? <ReactProjectEditor key={`${which}${version}`} id={`${id}-${which}-${version}`} project={project} onChange={(p) => change(toReactCode(p))} disabled={disabled} />
        : (
          <div className="rcs-box" style={{ display: 'flex', height: 220 }}>
            <div className="rcs-empty">
              No solution yet. You can add the finished app here to compare with the students&apos; work.
              {!disabled && <button type="button" className="rcs-act" onClick={copyStarter}>Start from the starting files</button>}
            </div>
          </div>
        )}
    </div>
  );
}
