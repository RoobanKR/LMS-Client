"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ChevronDown, ChevronRight, Edit2, FileCode, FileJson, FilePlus, FileText, Folder, FolderPlus, Lock, Palette, RefreshCw, Trash2 } from 'lucide-react';
import { useEditorText } from '@/lib/react/useEditorText';
import ReactPreview from './ReactPreview';
import {
  checkReactFileName, cleanPath, fileName, folderOf, foldersOf, isLockedFile, isLockedFolder,
  languageOf, LOCKED_MESSAGE, newReactFile, REACT_APP, type ReactProject,
} from '@/lib/react/reactProject';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), { ssr: false });

type Naming = { kind: 'file' | 'folder'; folder: string; rename?: string; value: string } | null;

export const PROJECT_EDITOR_CSS = `
.rcs { --o:#F27757; --od:#C2502F; --n:#101B3B; --m:#5B6478; --b:#E4E4ED; font-family:var(--lms-font); color:var(--n); }
.rcs button { font-family:inherit; }
.rcs button:focus-visible, .rcs input:focus-visible { outline:2px solid #2563EB; outline-offset:1px; }
.rcs-head { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.rcs-seg { display:inline-flex; padding:3px; gap:3px; border:1px solid var(--b); border-radius:8px; background:#F7F7FA; }
.rcs-seg button { height:30px; padding:0 12px; border:0; border-radius:6px; background:none; color:var(--m); font-size:12.5px; font-weight:600; cursor:pointer; }
.rcs-seg button[aria-selected=true] { background:#fff; color:var(--od); box-shadow:0 1px 3px rgba(16,27,59,.14); }
.rcs-note { font-size:12px; color:var(--m); }
.rcs-act { height:30px; padding:0 10px; display:inline-flex; align-items:center; gap:6px; border:1px solid var(--b); border-radius:7px; background:#fff; color:var(--n); font-size:12px; font-weight:600; cursor:pointer; }
.rcs-act:hover { border-color:var(--o); color:var(--od); }
.rcs-wrap { container-type:inline-size; min-width:0; }
.rcs-box { display:grid; grid-template-columns:190px minmax(0,1.15fr) minmax(0,1fr); height:470px; border:1px solid var(--b); border-radius:10px; overflow:hidden; background:#fff; }
.rcs-pane { display:flex; flex-direction:column; min-width:0; min-height:0; border-right:1px solid var(--b); }
.rcs-pane:last-child { border-right:0; }
.rcs-bar { height:36px; flex-shrink:0; display:flex; align-items:center; justify-content:space-between; gap:6px; padding:0 6px 0 12px; border-bottom:1px solid var(--b); background:#FBFBFD; font-size:12px; font-weight:600; }
.rcs-ic { width:26px; height:26px; flex-shrink:0; display:inline-flex; align-items:center; justify-content:center; border:0; border-radius:6px; background:none; color:var(--m); cursor:pointer; }
.rcs-ic:hover { background:#EFEFF4; color:var(--n); }
.rcs-tree { flex:1; overflow-y:auto; padding:6px; background:#FBFBFD; }
.rcs-row { position:relative; display:flex; align-items:center; border-radius:6px; }
.rcs-row:hover { background:#F1F1F6; }
.rcs-row.in { background:#F1F1F6; }
.rcs-row.on { background:#FDEBE5; }
.rcs-name { flex:1; min-width:0; height:28px; display:flex; align-items:center; gap:6px; padding:0 6px; border:0; background:none; color:var(--n); font-size:12.5px; text-align:left; cursor:pointer; }
.rcs-row.on .rcs-name { font-weight:600; }
.rcs-name span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.rcs-tools { position:absolute; right:2px; top:1px; display:flex; border-radius:6px; background:#F1F1F6; opacity:0; }
.rcs-row.on .rcs-tools { background:#FDEBE5; }
.rcs-row:hover .rcs-tools, .rcs-row:focus-within .rcs-tools { opacity:1; }
.rcs-lock { width:22px; height:22px; margin-right:4px; display:inline-flex; align-items:center; justify-content:center; color:var(--m); }
.rcs-in { width:100%; height:26px; padding:0 6px; border:1px solid var(--o); border-radius:5px; background:#fff; color:var(--n); font:12.5px var(--lms-font); outline:none; }
.rcs-bad { padding:2px 6px 4px; font-size:11px; line-height:1.4; color:#B42318; }
.rcs-empty { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; padding:24px; text-align:center; font-size:13px; color:var(--m); line-height:1.6; }
.rcs.full { position:fixed; inset:0; z-index:10050; background:#fff; padding:12px 16px; display:flex; flex-direction:column; gap:10px; }
.rcs.full .rcs-wrap, .rcs-fill .rcs-wrap { flex:1; min-height:0; }
.rcs.full .rcs-box, .rcs-fill .rcs-box { height:100%; }
.rcs-fill { display:flex; flex-direction:column; min-height:0; }
.rcs-fill .rcs-box { border:0; border-radius:0; }
@container (max-width:900px) { .rcs-box { grid-template-columns:170px minmax(0,1fr); grid-template-rows:minmax(220px,1fr) minmax(200px,1fr); height:640px; } .rcs-pane:last-child { grid-column:1 / -1; border-top:1px solid var(--b); } }
@container (max-width:560px) { .rcs-box { grid-template-columns:1fr; grid-template-rows:180px minmax(240px,1fr) minmax(240px,1fr); height:760px; } .rcs-pane { border-right:0; border-bottom:1px solid var(--b); } }
`;

const FileIcon = ({ name }: { name: string }) => {
  const lang = languageOf(name);
  if (/\.jsx$/.test(name)) return <FileCode size={14} color="#0E7490" style={{ flexShrink: 0 }} />;
  if (lang === 'html') return <FileCode size={14} color="#C2410C" style={{ flexShrink: 0 }} />;
  if (lang === 'css') return <Palette size={14} color="#1D4ED8" style={{ flexShrink: 0 }} />;
  if (lang === 'javascript') return <FileCode size={14} color="#A16207" style={{ flexShrink: 0 }} />;
  if (lang === 'json') return <FileJson size={14} color="#0F766E" style={{ flexShrink: 0 }} />;
  return <FileText size={14} color="#5B6478" style={{ flexShrink: 0 }} />;
};

/** The files of a React project: explorer with the main files locked, code, live preview. */
export default function ReactProjectEditor({ id, project, onChange, disabled, runKey: runFromOutside = 0, pageDialogs }: {
  /** Different for every project shown, also after a reset: each file keeps its own undo under it. */
  id: string;
  project: ReactProject;
  onChange: (p: ReactProject) => void;
  disabled?: boolean;
  /** Counted up by a Run button outside. */
  runKey?: number;
  pageDialogs?: boolean;
}) {
  const [active, setActive] = useState(REACT_APP);
  const [folder, setFolder] = useState('/src');           // where a new file goes
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [naming, setNaming] = useState<Naming>(null);
  const [bad, setBad] = useState('');
  const [runKey, setRunKey] = useState(0);
  const editor = useRef<any>(null);
  const monaco = useRef<any>(null);
  const goTo = useRef<number | null>(null);

  const folders = useMemo(() => foldersOf(project), [project]);
  const file = project.files.find((f) => f.path === active) || project.files.find((f) => f.path === REACT_APP) || project.files[0];
  const editorText = useEditorText(`${id}${file.path}`, file.content, (text) => onChange({ ...project, files: project.files.map((f) => (f.path === file.path ? { ...f, content: text } : f)) }));
  const where = folder === '/' || folders.includes(folder) ? folder : '/';

  // Each file has its own editor memory (undo, cursor); it goes when the form closes.
  useEffect(() => () => {
    monaco.current?.editor.getModels().forEach((m: any) => { if (m.uri.path.includes(`/${id}/`)) m.dispose(); });
  }, [id]);
  const reveal = useCallback(() => {
    if (goTo.current === null || !editor.current) return;
    const line = goTo.current;
    goTo.current = null;
    editor.current.revealLineInCenter(line);
    editor.current.setPosition({ lineNumber: line, column: 1 });
    editor.current.focus();
  }, []);
  const openFile = (path: string, line?: number) => {
    if (!project.files.some((f) => f.path === path)) return;
    goTo.current = line ?? null;
    setActive(path);
    setTimeout(reveal, 60);
  };

  const start = (n: Naming) => { setBad(''); setNaming(n); };
  const finish = (keepOpenOnError: boolean) => {
    if (!naming) return;
    const name = naming.value.trim();
    const cancel = () => { setNaming(null); setBad(''); };
    if (!name || (naming.rename && name === fileName(naming.rename))) return cancel();
    const path = cleanPath(`${naming.folder}/${name}`);
    const wrong = naming.kind === 'file' ? checkReactFileName(name) : /[\\/:*?"<>|]/.test(name) ? 'A folder name cannot have / \\ : * ? " < > | in it.' : null;
    const taken = [...project.files.map((f) => f.path), ...folders].some((p) => p.toLowerCase() === path.toLowerCase() && p !== naming.rename);
    const problem = wrong || (taken ? `"${name}" is already here.` : null);
    if (problem) { if (keepOpenOnError) setBad(problem); else cancel(); return; }
    if (naming.rename) {
      const old = naming.rename;
      const moved = (p: string) => (p === old ? path : p.startsWith(`${old}/`) ? path + p.slice(old.length) : p);
      onChange({ files: project.files.map((f) => ({ ...f, path: moved(f.path) })), folders: project.folders.map(moved) });
      setActive(moved(active));
      setFolder(moved(folder));
    } else if (naming.kind === 'file') {
      onChange({ ...project, files: [...project.files, { path, content: newReactFile(name) }] });
      setActive(path);
    } else {
      onChange({ ...project, folders: [...project.folders, path] });
      setFolder(path);
    }
    if (naming.folder !== '/') setClosed((c) => { const n = new Set(c); n.delete(naming.folder); return n; });
    cancel();
  };
  const remove = (path: string, isFolder: boolean) => {
    const inside = (p: string) => p === path || p.startsWith(`${path}/`);
    const count = project.files.filter((f) => inside(f.path)).length;
    if (!window.confirm(isFolder && count ? `Delete the folder "${fileName(path)}" and its ${count} file${count > 1 ? 's' : ''}?` : `Delete "${fileName(path)}"?`)) return;
    onChange({ files: project.files.filter((f) => !inside(f.path)), folders: project.folders.filter((f) => !inside(f)) });
    if (inside(active)) setActive(REACT_APP);
  };

  const input = (pad: number) => (
    <div style={{ paddingLeft: pad }}>
      <input
        className="rcs-in" autoFocus aria-label={naming?.kind === 'folder' ? 'Folder name' : 'File name'}
        placeholder={naming?.kind === 'folder' ? 'components' : 'Header.jsx'} value={naming?.value || ''}
        onChange={(e) => { setBad(''); setNaming((n) => n && { ...n, value: e.target.value }); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); finish(true); }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setNaming(null); setBad(''); }
        }}
        onBlur={() => finish(false)}
      />
      {bad && <div className="rcs-bad" role="alert">{bad}</div>}
    </div>
  );

  const rows = (parent: string, depth: number): React.ReactNode => {
    const pad = depth * 14;
    return (
      <>
        {folders.filter((f) => folderOf(f) === parent).map((f) => {
          if (naming?.rename === f) return <React.Fragment key={f}>{input(pad)}</React.Fragment>;
          const open = !closed.has(f);
          return (
            <div key={f}>
              <div className={`rcs-row${where === f ? ' in' : ''}`} style={{ paddingLeft: pad }}>
                <button type="button" className="rcs-name" aria-expanded={open} onClick={() => { setFolder(f); setClosed((c) => { const n = new Set(c); if (open && where === f) n.add(f); else n.delete(f); return n; }); }}>
                  {open ? <ChevronDown size={13} style={{ flexShrink: 0 }} /> : <ChevronRight size={13} style={{ flexShrink: 0 }} />}
                  <Folder size={14} color="#0F766E" style={{ flexShrink: 0 }} /><span>{fileName(f)}</span>
                </button>
                {!disabled && !isLockedFolder(f) && (
                  <div className="rcs-tools">
                    <button type="button" className="rcs-ic" aria-label={`Rename ${fileName(f)}`} title="Rename" onClick={() => start({ kind: 'folder', folder: parent, rename: f, value: fileName(f) })}><Edit2 size={12} /></button>
                    <button type="button" className="rcs-ic" aria-label={`Delete ${fileName(f)}`} title="Delete" onClick={() => remove(f, true)}><Trash2 size={12} /></button>
                  </div>
                )}
              </div>
              {open && rows(f, depth + 1)}
            </div>
          );
        })}
        {project.files.filter((f) => folderOf(f.path) === parent).map((f) => {
          const name = fileName(f.path);
          if (naming?.rename === f.path) return <React.Fragment key={f.path}>{input(pad)}</React.Fragment>;
          return (
            <div key={f.path} className={`rcs-row${file.path === f.path ? ' on' : ''}`} style={{ paddingLeft: pad }}>
              <button type="button" className="rcs-name" aria-current={file.path === f.path || undefined} onClick={() => { setActive(f.path); setFolder(parent); }}>
                <FileIcon name={name} /><span>{name}</span>
              </button>
              {isLockedFile(f.path)
                ? <span className="rcs-lock" title={LOCKED_MESSAGE} aria-label="Main file"><Lock size={12} /></span>
                : !disabled && (
                  <div className="rcs-tools">
                    <button type="button" className="rcs-ic" aria-label={`Rename ${name}`} title="Rename" onClick={() => start({ kind: 'file', folder: parent, rename: f.path, value: name })}><Edit2 size={12} /></button>
                    <button type="button" className="rcs-ic" aria-label={`Delete ${name}`} title="Delete" onClick={() => remove(f.path, false)}><Trash2 size={12} /></button>
                  </div>
                )}
            </div>
          );
        })}
        {naming && !naming.rename && naming.folder === parent && input(pad)}
      </>
    );
  };

  const add = (kind: 'file' | 'folder') => {
    if (where !== '/') setClosed((c) => { const n = new Set(c); let p = where; while (p !== '/') { n.delete(p); p = folderOf(p); } return n; });
    start({ kind, folder: where, value: '' });
  };

  return (
    <div className="rcs-wrap">
    <div className="rcs-box">
      <div className="rcs-pane">
        <div className="rcs-bar">
          Files
          {!disabled && (
            <span style={{ display: 'flex' }}>
              <button type="button" className="rcs-ic" aria-label="New file" title={`New file in ${where === '/' ? 'the project' : fileName(where)}`} onClick={() => add('file')}><FilePlus size={14} /></button>
              <button type="button" className="rcs-ic" aria-label="New folder" title={`New folder in ${where === '/' ? 'the project' : fileName(where)}`} onClick={() => add('folder')}><FolderPlus size={14} /></button>
            </span>
          )}
        </div>
        <div className="rcs-tree" onClick={(e) => { if (e.target === e.currentTarget) setFolder('/'); }}>{rows('/', 0)}</div>
      </div>
      <div className="rcs-pane">
        <div className="rcs-bar" style={{ fontWeight: 500 }}><span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}><FileIcon name={file.path} />{file.path.slice(1)}</span></div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <MonacoEditor
            path={`/${id}/${file.path.slice(1)}`}
            language={languageOf(file.path) === 'text' ? 'plaintext' : languageOf(file.path)}
            {...editorText}
            onMount={(e, m) => { editor.current = e; monaco.current = m; e.onDidChangeModel(() => reveal()); reveal(); }}
            options={{ readOnly: disabled, fontSize: 13, minimap: { enabled: false }, wordWrap: 'on', automaticLayout: true, scrollBeyondLastLine: false, tabSize: 2, padding: { top: 10 }, lineNumbersMinChars: 3, fixedOverflowWidgets: true, overviewRulerBorder: false }}
          />
        </div>
      </div>
      <div className="rcs-pane">
        <div className="rcs-bar">
          Preview
          <button type="button" className="rcs-ic" aria-label="Refresh preview" title="Refresh" onClick={() => setRunKey((k) => k + 1)}><RefreshCw size={13} /></button>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}><ReactPreview files={project.files} runKey={runKey + runFromOutside} onOpenFile={openFile} pageDialogs={pageDialogs} /></div>
      </div>
    </div>
    </div>
  );
}
