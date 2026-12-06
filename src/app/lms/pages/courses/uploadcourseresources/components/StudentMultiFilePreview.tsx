"use client";

import { useEffect, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from 'next-themes';
import MultiFileCodeEditor from '../../coursesdetailedview/components/multi-file-code-editor';

type Props = Omit<ComponentProps<typeof MultiFileCodeEditor>, 'preview' | 'theme' | 'onClosePreview'> & { onClose: () => void };

export default function StudentMultiFilePreview({ onClose, ...props }: Props) {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Student mock preview" style={{ position: 'fixed', inset: 0, zIndex: 10001, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* The X at the editor's top bar's far right closes the preview. */}
      <div className="min-h-0 flex-1"><MultiFileCodeEditor {...props} preview theme={resolvedTheme === 'dark' ? 'dark' : 'light'} onBack={onClose} onCloseExercise={onClose} onNavigateToBreadcrumb={onClose} onClosePreview={onClose} /></div>
    </div>, document.body,
  );
}
