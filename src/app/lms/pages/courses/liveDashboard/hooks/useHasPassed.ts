"use client";

import { useEffect, useState } from "react";

// setTimeout fires immediately for delays past ~24.8 days, so a far-off time
// is re-checked at most hourly instead of waited for in one go.
const MAX_WAIT_MS = 60 * 60 * 1000;

/**
 * True once the clock is past `at` (epoch ms); false before, and for null.
 * Re-renders only at the moment it flips — no ticking — so a page left open
 * changes when the time comes, without a reload.
 */
export function useHasPassed(at: number | null): boolean {
  const [passed, setPassed] = useState(() => at != null && Date.now() > at);

  useEffect(() => {
    if (at == null) {
      setPassed(false);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const left = at - Date.now();
      if (left < 0) {
        setPassed(true);
        return;
      }
      setPassed(false);
      timer = setTimeout(check, Math.min(left + 250, MAX_WAIT_MS));
    };
    check();
    return () => clearTimeout(timer);
  }, [at]);

  return passed;
}
