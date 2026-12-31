"use client";
// The code editor is ahead of the page while the student types: the page still
// holds the text of a moment ago. Handing that text back to the editor would
// undo the newest letters and move the cursor to the end of the file, so while
// the page's text is one the student typed, the editor is left alone. Text from
// anywhere else (Reset, a saved answer, another file) is put in as usual.

import { useCallback, useRef } from 'react';

/** `value`, `defaultValue` and `onChange` for MonacoEditor. `file` names the open file. */
export function useEditorText(file: string, content: string, onChange: (text: string) => void) {
  const open = useRef(file);
  const typed = useRef<string[]>([]);   // what was typed and the page may not hold yet
  const given = useRef(content);        // the text last put into the editor
  const caughtUp = useRef(false);       // the page held a typed text at the last render
  if (open.current !== file) {
    open.current = file;
    typed.current = [];
    given.current = content;
    caughtUp.current = false;
  }
  const at = typed.current.lastIndexOf(content);
  if (at >= 0) {
    if (at > 0) typed.current.splice(0, at);
    caughtUp.current = true;
  } else {
    // Another text than the one before the typing: it comes from elsewhere.
    if (caughtUp.current || content !== given.current) typed.current = [];
    given.current = content;
    caughtUp.current = false;
  }

  const changed = useCallback((text?: string) => {
    typed.current.push(text ?? '');
    onChange(text ?? '');
  }, [onChange]);

  return { value: at >= 0 ? undefined : content, defaultValue: content, onChange: changed };
}
