"use client";

// A React question inside the We Do combined exercise: the question, the
// project (explorer, code, live preview) and the page's own Submit button.
import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { FileText, Loader2 } from 'lucide-react';
import { getToken } from '@/lib/session';
import { API_ORIGIN } from '@/lib/apiBase';
import ReactProjectEditor, { PROJECT_EDITOR_CSS } from '@/components/react/ReactProjectEditor';
import { foldersOf, looksLikeReactFiles, normalizeReactProject, type ReactProject } from '@/lib/react/reactProject';
import { toWorkspace } from '@/lib/react/reactWorkspace';
import { QuestionPanel, WorkspaceStyles } from '../components/FrontendWorkspaceUI';

interface Props {
  question: any;
  courseId: string;
  exerciseId: string;
  category: string;
  subcategory: string;
  nodeId: string;
  nodeName: string;
  questionNumber: number;
  totalQuestions: number;
  isGraded: boolean;
  onComplete: () => void;
  onNext: () => void;
  registerSubmit?: (fn: () => void | Promise<void>) => void;
}

// Going to another question and back keeps the code.
const drafts = new Map<string, ReactProject>();

export default function ReactQuestion({
  question, courseId, exerciseId, category, subcategory, nodeId, nodeName, questionNumber, totalQuestions, isGraded, onComplete, onNext, registerSubmit,
}: Props) {
  const key = `${exerciseId}:${question?._id}`;
  const [project, setProject] = useState<ReactProject>(() => drafts.get(key) || normalizeReactProject(question?.starterCode));
  const [loading, setLoading] = useState(() => !drafts.has(key));
  const [editor, setEditor] = useState(0);
  const [showQuestion, setShowQuestion] = useState(true);
  const sending = useRef(false);
  const change = (p: ReactProject) => { drafts.set(key, p); setProject(p); };

  // The last submitted files, when there are any.
  useEffect(() => {
    if (drafts.has(key)) return;
    let gone = false;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 8000);
    const qs = new URLSearchParams({ courseId, exerciseId, questionId: String(question?._id || ''), category });
    fetch(`${API_ORIGIN}/courses/answers/previous-submission?${qs.toString()}`, { headers: { Authorization: `Bearer ${getToken() || ''}` }, signal: stop.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (gone || !looksLikeReactFiles(d?.data?.files)) return;
        const files = d.data.files.map((f: any) => ({ path: f.path || f.filename, content: f.content === '\n' ? '' : f.content }));
        setProject(normalizeReactProject({ files, folders: d.data.folders }));
        setEditor((n) => n + 1);
      })
      .catch(() => { /* the starting files stay */ })
      .finally(() => { clearTimeout(timer); if (!gone) setLoading(false); });
    return () => { gone = true; clearTimeout(timer); stop.abort(); };
    // Once for this question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const submit = async () => {
    if (sending.current || loading) return;
    sending.current = true;
    try {
      const work = toWorkspace({ files: project.files, folders: foldersOf(project) });
      const r = await fetch(`${API_ORIGIN}/courses/answers/submit-multiple-files`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken() || ''}` },
        body: JSON.stringify({
          courseId, exerciseId, questionId: question._id, questionTitle: question.title || 'React question',
          exerciseName: question.exerciseName || nodeName, category, subcategory,
          selectedProgrammingLanguage: 'html/css/javascript', nodeId, nodeName, nodeType: 'frontend',
          files: work.files.map(({ id, filename, content, language, path, folderPath, isEntryPoint }) => ({ id, filename, content, language, path, folderPath, isEntryPoint: !!isEntryPoint })),
          folders: work.folders.map(({ id, name, path, parentPath, depth }) => ({ id, name, path, parentPath, depth })),
          status: 'submitted', score: 0, attemptCount: 1,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.success === false) throw new Error(typeof d.message === 'string' ? d.message : 'Submission failed');
      toast.success('Answer submitted.');
      onComplete();
      setTimeout(onNext, 1500);
    } catch (e: any) {
      toast.error(e?.message || 'Submission failed. Please try again.');
    } finally {
      sending.current = false;
    }
  };
  useEffect(() => { registerSubmit?.(submit); });

  return (
    <div className="fw-root" style={{ display: 'flex', height: '100%', minHeight: 0, background: '#fff' }}>
      <WorkspaceStyles />
      <style>{PROJECT_EDITOR_CSS}</style>
      {showQuestion
        ? <QuestionPanel question={question} index={questionNumber - 1} total={totalQuestions} showMarks={isGraded} onClose={() => setShowQuestion(false)} />
        : (
          <div style={{ width: 44, flexShrink: 0, padding: 8, borderRight: '1px solid #E7E5DF' }}>
            <button type="button" className="fw-icon-sm" aria-label="Show question" title="Show question" onClick={() => setShowQuestion(true)}><FileText size={16} /></button>
          </div>
        )}
      <div className="rcs rcs-fill" style={{ flex: 1, minWidth: 0 }}>
        {loading
          ? <div className="rcs-empty"><Loader2 className="animate-spin" size={22} />Opening your files…</div>
          : <ReactProjectEditor key={`${key}${editor}`} id={`comb-${question?._id}-${editor}`} project={project} onChange={change} pageDialogs />}
      </div>
    </div>
  );
}
