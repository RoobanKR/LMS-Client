"use client";

// Mock Preview of an MCQ exercise: the student's own screen — the You Do test
// (YouDo/mcq.tsx) or the We Do / Practice one (mcq.tsx) — in its `preview`
// mode: no attempt is opened and no answer is saved.
import { useEffect, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import WeDoMcq from '../../coursesdetailedview/components/mcq';
import YouDoMcq from '../../coursesdetailedview/components/YouDo/mcq';

type Props = Omit<ComponentProps<typeof WeDoMcq>, 'preview' | 'onCloseExercise'> & { youDo: boolean; onClose: () => void };

export default function StudentMcqPreview({ youDo, onClose, ...props }: Props) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  const Screen = youDo ? YouDoMcq : WeDoMcq;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Student mock preview" style={{ position: 'fixed', inset: 0, zIndex: 10001, background: '#FBFAF7' }}>
      <Screen {...props} preview onCloseExercise={onClose} />
    </div>, document.body,
  );
}
