"use client";

// Mock Preview of a Database (SQL / PostgreSQL / MongoDB) exercise: the
// student's own DB compiler screen (db-queryEditor.tsx), full screen. Run
// works for real; Submit checks the script against the answer query in
// place and saves nothing (the editor's `preview` mode).
import { useEffect, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from 'next-themes';
import DBQueryEditor from '../../coursesdetailedview/components/db-queryEditor';

type Props = Omit<ComponentProps<typeof DBQueryEditor>, 'preview' | 'theme' | 'onBack' | 'onCloseExercise' | 'onClosePreview'> & { onClose: () => void };

export default function StudentDbPreview({ onClose, ...props }: Props) {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Student mock preview" style={{ position: 'fixed', inset: 0, zIndex: 10001, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* The editor is a full-page screen (h-screen); here it fills the dialog.
          The X at its top bar's far right closes the preview. */}
      <div className="min-h-0 flex-1 [&>div]:h-full!">
        <DBQueryEditor {...props} preview theme={resolvedTheme === 'dark' ? 'dark' : 'light'} onBack={onClose} onCloseExercise={onClose} onClosePreview={onClose} />
      </div>
    </div>, document.body,
  );
}
