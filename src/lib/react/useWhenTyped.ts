"use client";
// Save and Submit read the files from the page, which gets the last typed
// letters a moment after the editor does (about 50 ms, longer on a slow
// computer). This waits until both hold the same text, for a second at most.

import { useCallback, useRef } from 'react';

const LONGEST_WAIT = 1000;
const plain = (text: string) => text.replace(/\r\n/g, '\n');

export function useWhenTyped<T extends Record<string, () => void>>(actions: T, inPage: string | undefined, inEditor: () => string | undefined) {
  const now = useRef({ actions, inPage, inEditor });
  now.current = { actions, inPage, inEditor };
  return useCallback((name: keyof T) => {
    const from = Date.now();
    const go = () => {
      const typed = now.current.inEditor();
      const same = typed === undefined || plain(typed) === plain(now.current.inPage || '');
      if (same || Date.now() - from > LONGEST_WAIT) now.current.actions[name]();
      else setTimeout(go, 20);
    };
    go();
  }, []);
}
