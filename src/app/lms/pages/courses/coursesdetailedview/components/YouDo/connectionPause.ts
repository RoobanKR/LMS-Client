"use client";

import { useSyncExternalStore } from "react";

// ─── The test's connection, for the timer pause ─────────────────────────────
// Lost: the browser says it is offline, or a heartbeat could not reach the
// server (useAttemptSession drives it while an attempt is open). While lost,
// every timer on the test page stands still (the tickers check
// isConnectionLost) and ConnectionStatusBanner covers the page. The server
// stops the attempt's clock as well once it has no signal from the page
// (Server utils/liveDashboardSocket.js), so the test carries on with the time
// it had when the connection is back. 18 Dec 2026.

let lostSince: number | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) {
    try { fn(); } catch { /* a listener's problem stays its own */ }
  }
}

/** Lost (true) or back (false). Keeps the first moment it went. */
export function setConnectionLost(lost: boolean): void {
  const next = lost ? (lostSince ?? Date.now()) : null;
  if (next === lostSince) return;
  lostSince = next;
  notify();
}

/** For the timers' tickers: true while the connection is lost. */
export const isConnectionLost = (): boolean => lostSince != null;

/** When the connection went (ms), or null while it is up. */
export const connectionLostSince = (): number | null => lostSince;

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Calls `fn` each time a lost connection is back. Returns the unsubscribe. */
export function onConnectionBack(fn: () => void): () => void {
  let was = lostSince != null;
  return subscribe(() => {
    const now = lostSince != null;
    if (was && !now) fn();
    was = now;
  });
}

/** Calls `fn` each time the connection is lost. Returns the unsubscribe. */
export function onConnectionLost(fn: () => void): () => void {
  let was = lostSince != null;
  return subscribe(() => {
    const now = lostSince != null;
    if (!was && now) fn();
    was = now;
  });
}

/** When the connection went (ms), or null while it is up; re-renders on change. */
export function useConnectionLostSince(): number | null {
  return useSyncExternalStore(subscribe, connectionLostSince, () => null);
}
