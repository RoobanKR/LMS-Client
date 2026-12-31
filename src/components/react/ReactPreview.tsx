"use client";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, Trash2 } from 'lucide-react';
import { cleanPath, fileName, type ReactFile } from '@/lib/react/reactProject';
import { compileReactProject, loadReactRuntime, type ReactProblem } from '@/lib/react/reactCompile';
import { explainRuntime } from '@/lib/react/reactErrors';

// The running React app. Used by the student editors, the question form and the
// trainer's review, so everybody sees the same result.
//
// The app runs in a closed iframe (no allow-same-origin): a student's code can
// never read the LMS page, its login or its storage.

interface ConsoleLine { id: number; level: 'log' | 'info' | 'warn' | 'error'; text: string; times: number }

const SANDBOX = 'allow-scripts allow-forms';
const sandboxFor = (pageDialogs?: boolean) => (pageDialogs ? SANDBOX : `${SANDBOX} allow-modals`);
const COLORS = { log: '#101B3B', info: '#2563EB', warn: '#92580A', error: '#B42318' } as const;

export interface ReactPreviewProps {
  files: ReactFile[];
  /** Changes when Run / Refresh is pressed: the app starts again. */
  runKey?: number;
  /** Run by itself a moment after the files change (default). */
  auto?: boolean;
  /** Tests: show alert() inside the preview, because a browser alert closes the full screen. */
  pageDialogs?: boolean;
  /** Pressing "App.jsx, line 12" in an error. */
  onOpenFile?: (path: string, line?: number) => void;
  onProblem?: (problem: ReactProblem | null) => void;
  consoleOpen?: boolean;
}

export default function ReactPreview({ files, runKey = 0, auto = true, pageDialogs, onOpenFile, onProblem, consoleOpen = false }: ReactPreviewProps) {
  const [page, setPage] = useState<{ run: number; srcDoc: string } | null>(null);
  const [problem, setProblem] = useState<ReactProblem | null>(null);
  const [lines, setLines] = useState<ConsoleLine[]>([]);
  const [showConsole, setShowConsole] = useState(consoleOpen);
  const [busy, setBusy] = useState(true);
  const frame = useRef<HTMLIFrameElement>(null);
  const run = useRef(0);
  const lineId = useRef(0);
  const storage = useRef<Record<string, Record<string, string>>>({});
  const reactNames = useRef<string[]>([]);
  const latest = useRef(files);
  latest.current = files;
  const source = files.map((f) => `${f.path}\n${f.content}`).join('\n\u0000');

  const report = useRef(onProblem);
  report.current = onProblem;
  useEffect(() => { report.current?.(problem); }, [problem]);

  const start = useCallback(async (typing: boolean, isOld: () => boolean) => {
    let result;
    try {
      const runtime = await loadReactRuntime();
      if (isOld()) return;
      reactNames.current = runtime.packages.react;
      result = compileReactProject(runtime, latest.current, { run: run.current + 1, storage: storage.current, pageDialogs });
    } catch {
      if (isOld()) return;
      setBusy(false);
      setProblem({ title: 'React could not be loaded.', help: 'Check the internet connection, then press Refresh.' });
      return;
    }
    if (!result.ok) {
      // Half-written code is not a mistake yet: wait a little longer before saying so.
      if (typing) { await new Promise((r) => setTimeout(r, 900)); if (isOld()) return; }
      run.current += 1; // messages from the app behind no longer count
      setBusy(false);
      setLines([]);
      setProblem(result.problem);
      return;
    }
    run.current += 1;
    setBusy(false);
    setLines([]);
    setProblem(null);
    setPage({ run: run.current, srcDoc: result.srcDoc });
  }, [pageDialogs]);

  // First time and Run / Refresh: at once. While typing: after a short pause.
  const lastKey = useRef<number | null>(null);
  useEffect(() => {
    let old = false;
    const pressed = lastKey.current !== runKey;
    lastKey.current = runKey;
    if (!pressed && !auto) return;
    const timer = setTimeout(() => { start(!pressed, () => old); }, pressed ? 0 : 700);
    return () => { old = true; clearTimeout(timer); };
  }, [source, runKey, auto, start]);

  // Messages from the running app.
  useEffect(() => {
    let slow: ReturnType<typeof setTimeout> | undefined;
    const onMessage = (e: MessageEvent) => {
      const m = e.data;
      if (!m || m.source !== 'lms-react' || e.source !== frame.current?.contentWindow || m.run !== run.current) return;
      if (m.type === 'start') {
        clearTimeout(slow);
        slow = setTimeout(() => setProblem({ title: 'The app does not answer.', help: 'It may be in a loop that never ends. Correct the code, then press Refresh.' }), 12000);
      } else if (m.type === 'ready') clearTimeout(slow);
      else if (m.type === 'storage') storage.current = { ...storage.current, [String(m.name)]: m.values || {} };
      else if (m.type === 'clear') setLines([]);
      else if (m.type === 'console') {
        const level = (['log', 'info', 'warn', 'error'].includes(m.level) ? m.level : 'log') as ConsoleLine['level'];
        const text = String(m.text);
        setLines((all) => {
          const last = all[all.length - 1];
          if (last && last.level === level && last.text === text) return [...all.slice(0, -1), { ...last, times: last.times + 1 }];
          return [...all, { id: ++lineId.current, level, text, times: 1 }].slice(-300);
        });
      } else if (m.type === 'error') {
        clearTimeout(slow);
        const words = explainRuntime(String(m.name), String(m.message), reactNames.current);
        // The first error is the real one; React often reports more after it.
        setProblem((now) => now || { ...words, file: m.file, line: m.line, column: m.column });
      }
    };
    window.addEventListener('message', onMessage);
    return () => { window.removeEventListener('message', onMessage); clearTimeout(slow); };
  }, []);

  const errors = lines.filter((l) => l.level === 'error' || l.level === 'warn').length;
  const code = problem?.file && problem.line
    ? (files.find((f) => cleanPath(f.path) === problem.file)?.content.split('\n') || []) : [];
  const from = problem?.line ? Math.max(1, problem.line - 2) : 1;

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#fff', minHeight: 0 }}>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {page && (
          <iframe
            key={page.run}
            ref={frame}
            srcDoc={page.srcDoc}
            title="React preview"
            sandbox={sandboxFor(pageDialogs)}
            referrerPolicy="no-referrer"
            style={{ width: '100%', height: '100%', border: 0, display: 'block', background: '#fff' }}
          />
        )}
        {busy && !page && !problem && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: '#5B6478', fontSize: 13 }}>
            <Loader2 size={16} className="animate-spin" /> Starting React…
          </div>
        )}
        {problem && (
          <div role="alert" data-react-problem style={{ position: 'absolute', inset: 0, overflow: 'auto', background: '#fff', padding: 20 }}>
            <div style={{ border: '1px solid #FDA29B', borderRadius: 8, background: '#FFFBFA', padding: '14px 16px', maxWidth: 640 }}>
              <div style={{ color: '#B42318', fontWeight: 600, fontSize: 15, lineHeight: 1.45 }}>{problem.title}</div>
              {problem.help && <div style={{ color: '#101B3B', fontSize: 13.5, lineHeight: 1.6, marginTop: 6 }}>{problem.help}</div>}
              {problem.file && (
                onOpenFile ? (
                  <button type="button" onClick={() => onOpenFile(problem.file!, problem.line)} style={{ marginTop: 10, padding: 0, border: 0, background: 'none', color: '#1D4ED8', fontSize: 13, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' }}>
                    {fileName(problem.file)}{problem.line ? `, line ${problem.line}` : ''}
                  </button>
                ) : (
                  <div style={{ marginTop: 10, color: '#101B3B', fontSize: 13, fontWeight: 600 }}>{fileName(problem.file)}{problem.line ? `, line ${problem.line}` : ''}</div>
                )
              )}
              {code.length > 0 && (
                <pre style={{ margin: '8px 0 0', padding: '8px 0', background: '#fff', border: '1px solid #EAECF0', borderRadius: 6, overflowX: 'auto', fontSize: 12.5, lineHeight: 1.65, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', color: '#101B3B' }}>
                  {code.slice(from - 1, problem.line! + 1).map((text, i) => {
                    const n = from + i;
                    return (
                      <div key={n} style={{ padding: '0 12px', background: n === problem.line ? '#FEE4E2' : undefined, minWidth: 'max-content' }}>
                        <span style={{ display: 'inline-block', width: 32, color: '#667085' }}>{n}</span>{text || ' '}
                      </div>
                    );
                  })}
                </pre>
              )}
              {problem.detail && <div style={{ marginTop: 10, color: '#5B6478', fontSize: 12, lineHeight: 1.5, overflowWrap: 'anywhere' }}>{problem.detail}</div>}
            </div>
          </div>
        )}
      </div>

      {/* Console */}
      <div style={{ flexShrink: 0, borderTop: '1px solid #E7E5DF', background: '#FBFAF8' }}>
        <div style={{ display: 'flex', alignItems: 'center', height: 32 }}>
          <button
            type="button"
            aria-expanded={showConsole}
            onClick={() => setShowConsole((v) => !v)}
            style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px', border: 0, background: 'none', color: '#101B3B', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', textAlign: 'left' }}
          >
            {showConsole ? <ChevronDown size={14} /> : <ChevronUp size={14} />} Console
            {lines.length > 0 && (
              <span style={{ minWidth: 18, padding: '0 5px', borderRadius: 9, fontSize: 11, lineHeight: '18px', textAlign: 'center', color: '#fff', background: errors ? '#B42318' : '#5B6478' }}>{lines.length}</span>
            )}
          </button>
          {showConsole && lines.length > 0 && (
            <button type="button" aria-label="Clear the console" title="Clear" onClick={() => setLines([])} style={{ width: 32, height: 32, border: 0, background: 'none', color: '#5B6478', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <Trash2 size={13} />
            </button>
          )}
        </div>
        {showConsole && (
          <div data-react-console style={{ height: 140, overflowY: 'auto', borderTop: '1px solid #E7E5DF', background: '#fff', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 12.5, lineHeight: 1.55 }}>
            {lines.length === 0
              ? <div style={{ padding: '8px 12px', color: '#5B6478' }}>console.log messages show here.</div>
              : lines.map((l) => (
                <div key={l.id} style={{ display: 'flex', gap: 8, padding: '3px 12px', borderBottom: '1px solid #F4F3EF', color: COLORS[l.level], background: l.level === 'error' ? '#FFFBFA' : l.level === 'warn' ? '#FFFCF5' : undefined }}>
                  {l.times > 1 && <span style={{ flexShrink: 0, color: '#5B6478' }}>{l.times}×</span>}
                  <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{l.text}</span>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** The app alone in a new browser window; still closed off from the LMS. */
export async function openReactWindow(files: ReactFile[], title = 'React app'): Promise<string | null> {
  const win = window.open('', '_blank');
  if (!win) return 'The browser blocked the new window. Allow pop-ups for this site.';
  try {
    const result = compileReactProject(await loadReactRuntime(), files, { run: 1 });
    if (!result.ok) { win.close(); return result.problem.title; }
    win.document.title = title;
    win.document.body.style.margin = '0';
    const f = win.document.createElement('iframe');
    f.setAttribute('sandbox', sandboxFor());
    f.setAttribute('style', 'border:0;width:100vw;height:100vh;display:block');
    f.srcdoc = result.srcDoc;
    win.document.body.appendChild(f);
    return null;
  } catch {
    win.close();
    return 'React could not be loaded. Check the internet connection.';
  }
}
