"use client";

// Mock Preview of an Other exercise (file upload / written answers): the
// student's own screen (OthersExam.tsx), full screen. Files stay in the
// browser and Finish saves nothing (the screen's `preview` mode).
import { useEffect, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import OthersExam from '../../coursesdetailedview/components/OthersExam';

type Props = Omit<ComponentProps<typeof OthersExam>, 'preview' | 'studentId'>;

export default function StudentOthersPreview(props: Props) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Student mock preview" style={{ position: 'fixed', inset: 0, zIndex: 10001, background: '#FBFAF7' }}>
      <OthersExam {...props} studentId="" preview />
    </div>, document.body,
  );
}
