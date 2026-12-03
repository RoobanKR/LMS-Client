"use client";

// Mock Preview of a Frontend (Web) exercise: the student's own frontend
// compiler (frontendCompiler.tsx), full screen, fed the way the student's
// /coursesdetailedview/frontend page feeds it. Editing, Run and the live
// preview work as for a student; Submit / Submit Exercise save nothing (the
// compiler's `preview` mode).
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import FrontendCompiler from '../../coursesdetailedview/components/frontendCompiler';

type Props = {
  exercise: any;
  courseId?: string;
  nodeId?: string;
  nodeType?: string;
  category?: string;
  subcategory?: string;
  /** Module › Topic … (the student's breadcrumb, before We Do › activity). */
  hierarchy?: string[];
  onClose: () => void;
};

export default function StudentFrontendPreview({ exercise, courseId = '', nodeId = '', nodeType = '', category = 'We_Do', subcategory = '', hierarchy = [], onClose }: Props) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  const info = exercise?.exerciseInformation || {};
  const settings = exercise?.programmingSettings || {};
  const behavior = exercise?.questionBehavior || {};
  const questions = Array.isArray(exercise?.questions) ? exercise.questions
    : Array.isArray(info?.questions) ? info.questions : [];
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Student mock preview" style={{ position: 'fixed', inset: 0, zIndex: 10001, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div className="flex shrink-0 items-center justify-between border-b border-hairline bg-surface px-4 py-1 text-xs text-subtle">
        <span>Mock Preview · Student view — Run and the live preview work; Submit saves nothing</span>
        <button type="button" onClick={onClose} className="font-medium text-heading">Close preview</button>
      </div>
      {/* The compiler is a full-page screen (h-screen); here it fills what is left under the strip. */}
      <div className="min-h-0 flex-1 overflow-hidden bg-[#1e1e1e] [&>div]:h-full!">
        <FrontendCompiler
          preview
          exerciseData={exercise}
          onBack={onClose}
          title={info.exerciseName || 'Frontend Lab'}
          questions={questions}
          selectedLanguages={settings.selectedLanguages}
          level={info.exerciseLevel || 'beginner'}
          attemptLimitEnabled={behavior.attemptLimitEnabled}
          maxAttempts={behavior.maxAttempts}
          entityId={nodeId || exercise?.nodeId || ''}
          entityType={nodeType || exercise?.nodeType || 'topics'}
          security={exercise?.securitySettings || {}}
          exerciseId={exercise?._id || ''}
          courseId={courseId}
          category={category}
          subcategory={subcategory}
          selectedProgrammingLanguage={settings.selectedModule}
          initialQuestionIndex={0}
          hierarchy={hierarchy}
        />
      </div>
    </div>, document.body,
  );
}
