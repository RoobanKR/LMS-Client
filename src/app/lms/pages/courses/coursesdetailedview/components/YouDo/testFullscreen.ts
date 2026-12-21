"use client";

import { isConnectionLost, onConnectionBack, onConnectionLost } from "./connectionPause";
import { isCapturePromptOpen } from "./mediaRegistry";
import {
  clearOutForWifi, coverForFullscreen, enteredFullscreen, enterFullscreen, isFilePickerOpen, isOutForWifi,
  leftFullscreen, setAwayWantsFullscreen, type FullscreenWhy,
} from "./testAway";

// ─── A test that runs in fullscreen stays in it ─────────────────────────────
// (Security › Require Fullscreen Mode; useAssessmentSecurity starts this while
// the test runs.)
//
//  • The student leaves fullscreen (Esc, F11): counted once, and the test goes
//    back in by itself a second later. A browser only allows that within a few
//    seconds of a click or key press, so when it refuses, a cover asks for
//    one: any click or key goes back in (testAway.ts, ConnectionStatusBanner).
//    With Prevent Tab Switching on it uses that setting's allowance, and the
//    test ends at the limit as it does for tab switches; otherwise it is only
//    reported (`onExit`).
//  • The Windows key, Alt+Tab and Esc are the test's own while it is online
//    (Keyboard Lock), and Windows' again only while the network is off. The
//    lock exists in Chrome and Edge on HTTPS (and localhost), not on a plain
//    http:// address; Ctrl+Alt+Del and Win+L always stay with Windows.
//  • Offline, the Wi-Fi button leaves fullscreen so the network list can be
//    used; the network back, the test goes back in.
//  • Not the student's doing, so never counted: the page leaving fullscreen
//    itself (the test ended), a browser dialog the page opened (confirm, a
//    file picker, the camera / screen prompt), and anything while offline.
// 19 Dec 2026.

type KeyboardLock = { lock?: (codes?: string[]) => Promise<void>; unlock?: () => void };
const keyboardLock = (): KeyboardLock | undefined =>
  typeof navigator === "undefined" ? undefined : (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;

/** The page did it: within this long of its own call or dialog. */
const PAGE_DID_IT_MS = 2000;
/** Wait to see what else the same key did (a new tab, another app). */
const SETTLE_MS = 300;
/** Back into fullscreen by itself, this long after leaving it. */
const RETURN_MS = 1000;
/** Not in fullscreen this long: the cover asks for it. */
const COVER_MS = 1500;

// The page leaves fullscreen itself when the test ends (submit, time up, a
// rule ending it), and its confirm() / alert() make the browser drop it. While
// a test needs fullscreen both are noted. One wrapper however many tests
// watch, put back when none do.
let pageExitAt = 0;
let pageDialogAt = 0;
let watchers = 0;
let restore: (() => void) | null = null;
function watchPageCalls(): () => void {
  if (watchers++ === 0) {
    const undo: (() => void)[] = [];
    const wrap = (target: object, name: string, before: () => void, after: () => void) => {
      const bag = target as Record<string, unknown>;
      const native = bag[name];
      if (typeof native !== "function") return;
      const own = Object.prototype.hasOwnProperty.call(target, name);
      const call = (...args: unknown[]) => {
        before();
        try { return native.apply(target, args); } finally { after(); }
      };
      bag[name] = call;
      undo.push(() => {
        if (bag[name] !== call) return;
        if (own) bag[name] = native; else delete bag[name];
      });
    };
    const nothing = () => {};
    wrap(document, "exitFullscreen", () => { pageExitAt = Date.now(); }, nothing);
    for (const name of ["alert", "confirm", "prompt"]) wrap(window, name, nothing, () => { pageDialogAt = Date.now(); });
    restore = () => undo.forEach((fn) => fn());
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--watchers === 0 && restore) { restore(); restore = null; }
  };
}

export interface FullscreenGuardOptions {
  /** Prevent Tab Switching is on: leaving fullscreen uses its allowance. */
  countsAsSwitch: boolean;
  /** It is off: the student left fullscreen (the event's own time). */
  onExit: (stamp: number) => void;
}

/** Keep the test in fullscreen while it runs. Returns the stop. */
export function startFullscreenGuard({ countsAsSwitch, onExit }: FullscreenGuardOptions): () => void {
  if (typeof window === "undefined") return () => {};
  let stopped = false;
  let exits = 0;
  let why: FullscreenWhy = "needed";
  // The page left fullscreen itself: the test is ending, so leave it at that.
  let standDown = false;
  let outSince: number | null = document.fullscreenElement ? null : Date.now();
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => { timers.delete(id); if (!stopped) fn(); }, ms);
    timers.add(id);
  };
  let returnTimer: number | null = null;
  const cancelReturn = () => { if (returnTimer != null) { window.clearTimeout(returnTimer); returnTimer = null; } };

  setAwayWantsFullscreen(true);
  const stopPageCalls = watchPageCalls();

  const kb = keyboardLock();
  const lockKeys = () => { if (!isConnectionLost()) kb?.lock?.().catch(() => { /* refused */ }); };
  const unlockKeys = () => { try { kb?.unlock?.(); } catch { /* not locked */ } };

  const goBack = () => {
    if (stopped || standDown || document.fullscreenElement || document.hidden) return;
    if (isOutForWifi() || isCapturePromptOpen()) return;
    void enterFullscreen();
  };
  const look = () => {
    if (document.fullscreenElement) { outSince = null; return; }
    outSince ??= Date.now();
    if (standDown || isConnectionLost() || isOutForWifi() || isCapturePromptOpen() || isFilePickerOpen()) return;
    if (document.hidden || !document.hasFocus() || Date.now() - outSince < COVER_MS) return;
    coverForFullscreen(why, why === "left" && !countsAsSwitch ? exits : undefined);
  };

  const onChange = (e: Event) => {
    cancelReturn();
    if (document.fullscreenElement) {
      outSince = null;
      standDown = false;
      why = "needed";
      clearOutForWifi();
      enteredFullscreen();
      lockKeys();
      return;
    }
    const at = Date.now();
    outSince = at;
    if (isOutForWifi()) return;
    if (at - pageExitAt <= PAGE_DID_IT_MS) { standDown = true; return; }
    const pageDialog = at - pageDialogAt <= PAGE_DID_IT_MS || isCapturePromptOpen() || isFilePickerOpen();
    const stamp = e.timeStamp;
    if (pageDialog || isConnectionLost()) why = "needed";
    else {
      why = "left";
      later(() => {
        if (countsAsSwitch) { leftFullscreen(at); return; }
        exits += 1;
        onExit(stamp);
        coverForFullscreen("left", exits);
      }, SETTLE_MS);
    }
    returnTimer = window.setTimeout(() => { returnTimer = null; goBack(); }, RETURN_MS);
  };

  const stopLost = onConnectionLost(unlockKeys);
  const stopBack = onConnectionBack(() => {
    if (isOutForWifi()) why = "network";
    clearOutForWifi();
    lockKeys();
    outSince = document.fullscreenElement ? null : Date.now();
    goBack();
  });

  lockKeys();
  goBack();
  const poll = window.setInterval(look, 500);
  document.addEventListener("fullscreenchange", onChange);
  return () => {
    if (stopped) return;
    stopped = true;
    timers.forEach((id) => window.clearTimeout(id));
    cancelReturn();
    window.clearInterval(poll);
    document.removeEventListener("fullscreenchange", onChange);
    stopLost();
    stopBack();
    setAwayWantsFullscreen(false);
    clearOutForWifi();
    enteredFullscreen(); // no cover left behind
    stopPageCalls();
    unlockKeys();
    // The test is over: out of fullscreen, unless the guard starts again at
    // once (its settings changed), which is no exit at all.
    window.setTimeout(() => {
      if (watchers === 0 && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }, 0);
  };
}
