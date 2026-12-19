"use client";

import { useSyncExternalStore } from "react";
import { isConnectionLost } from "./connectionPause";

// ─── Away from the test: another tab, or another app on top ─────────────────
// A hidden page (another tab, the browser minimised) was the only tab switch
// a test counted. An app opened over the fullscreen test (the Start menu,
// Notepad, a chat window) leaves the page visible, so it went uncounted
// (18 Dec 2026). Now both count, once each time the student goes away:
//
//   "tab"     the page is hidden;
//   "window"  the page is shown but has lost focus for AWAY_GRACE_MS to
//             something that is not part of it: not one of its own frames
//             (a preview), nor a file picker it opened (an upload).
//
// useAssessmentSecurity counts it as a tab switch (TEST_AWAY_EVENT), the
// Activity log notes the return (TEST_BACK_EVENT), and ConnectionStatusBanner
// covers the test while away. A web page cannot stop Windows opening an app;
// it can notice, cover the test and count it.
//
// While the test is offline (the "You are offline" cover, connectionPause)
// the student may go out to fix the network: the Wi-Fi button on that cover
// (openWifiSettings), Win+A, the settings. Such a time away is `offline`:
// not a tab switch, but the Activity log notes going out and coming back,
// each at its own time.

export type AwayHow = "tab" | "window";
export interface TestAwayDetail {
  how: AwayHow;
  stamp: number;
  /** When they left (ms). */
  at: number;
  /** It began while the test was offline: not counted. */
  offline: boolean;
  /** Just after the offline cover's Wi-Fi button. */
  viaWifi: boolean;
}
/** TEST_BACK_EVENT's detail. */
export interface TestBackDetail {
  how: AwayHow;
  offline: boolean;
  viaWifi: boolean;
  /** When they were back (ms), and how long they were away. */
  at: number;
  seconds: number;
}

/** One time away. `back`: they are in the test again, and the cover waits
 *  for its button (dismissAway), so a click that brings the window back
 *  can't land on the test underneath. */
export interface TestAway {
  since: number;
  how: AwayHow;
  /** The test was in fullscreen when they left: the button goes back into it. */
  fullscreen: boolean;
  back: boolean;
  /** Began while the test was offline (to fix the network): not counted. */
  offline: boolean;
  viaWifi: boolean;
  /** The tab switches counted so far, and the limit (noteAwayCount). */
  count?: number;
  max?: number;
}

/** Fired on `window` each time the student goes away from the test. */
export const TEST_AWAY_EVENT = "lms:test-away";
/** Fired on `window` when they are back in the test. */
export const TEST_BACK_EVENT = "lms:test-back";

const AWAY_GRACE_MS = 1000;
/** Away within this long of the Wi-Fi button is "from the Wi-Fi button". */
const WIFI_BUTTON_MS = 5000;
/** Windows' own list of Wi-Fi networks (the taskbar's network panel). */
const WIFI_LIST_URI = "ms-availablenetworks:";
/** A file picker the page opened: its window is not "away" for this long. */
const PICKER_MS = 3 * 60 * 1000;

let away: TestAway | null = null;
let wifiAt = 0;
/** The test runs in fullscreen (useAssessmentSecurity): back means back into it. */
let wantsFullscreen = false;
export function setAwayWantsFullscreen(on: boolean) { wantsFullscreen = on; }
const listeners = new Set<() => void>();
const notify = () => { for (const fn of listeners) { try { fn(); } catch { /* its own problem */ } } };

function goAway(how: AwayHow, at = Date.now()) {
  if (away && !away.back) return; // one time away, however it went on
  const offline = isConnectionLost();
  const viaWifi = offline && Date.now() - wifiAt < WIFI_BUTTON_MS;
  away = {
    since: at, how, fullscreen: wantsFullscreen || !!document.fullscreenElement, back: false, offline, viaWifi,
  };
  notify();
  const detail: TestAwayDetail = { how, stamp: performance.now(), at, offline, viaWifi };
  window.dispatchEvent(new CustomEvent(TEST_AWAY_EVENT, { detail }));
}

function comeBack(at = Date.now()) {
  if (!away || away.back) return;
  const was = away;
  // Out only to fix the network, and still in fullscreen (or none needed):
  // nothing to come back through.
  const plain = was.offline && (!was.fullscreen || !!document.fullscreenElement);
  away = plain ? null : { ...was, back: true };
  notify();
  const detail: TestBackDetail = {
    how: was.how, offline: was.offline, viaWifi: was.viaWifi,
    at, seconds: Math.max(0, Math.round((at - was.since) / 1000)),
  };
  window.dispatchEvent(new CustomEvent(TEST_BACK_EVENT, { detail }));
}

/** Windows' Wi-Fi list, for the offline cover's button. Opened from a frame
 *  of its own, so the test page sees no "leaving the page" (which would tell
 *  the server the student left once the connection is back). */
export function openWifiSettings() {
  wifiAt = Date.now();
  const frame = document.createElement("iframe");
  frame.style.display = "none";
  frame.setAttribute("aria-hidden", "true");
  document.body.appendChild(frame);
  try { frame.src = WIFI_LIST_URI; } catch { /* the browser refused */ }
  window.setTimeout(() => frame.remove(), 3000);
}

/** The Wi-Fi button is for Windows (the list is Windows' own). */
export const canOpenWifiList = () => typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent);

/** The tab-switch count this time away came to (useAssessmentSecurity). */
export function noteAwayCount(count: number, max: number) {
  if (!away) return;
  away = { ...away, count, max };
  notify();
}

/** The cover's button: back to the test (into fullscreen again if it was). */
export function dismissAway() {
  const was = away;
  if (!was || !was.back) return;
  away = null;
  notify();
  if ((was.fullscreen || wantsFullscreen) && !document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  }
}

let watchers = 0;
let stopWatch: (() => void) | null = null;

/** Watch while a test with Prevent Tab Switching is open. Returns the stop. */
export function startAwayWatch(): () => void {
  if (typeof window === "undefined") return () => {};
  watchers += 1;
  if (watchers === 1) stopWatch = attach();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    watchers -= 1;
    if (watchers === 0 && stopWatch) { stopWatch(); stopWatch = null; away = null; notify(); }
  };
}

function attach(): () => void {
  let pickerUntil = 0;
  let hadFocus = document.hasFocus();
  let graceTimer: number | null = null;
  let focusTimer: number | null = null;
  // The browser can say "focus" a moment before hasFocus() agrees: the return
  // is then noticed by a later look, but happened here.
  let focusedAt: number | null = null;

  // Focus went somewhere that is not this page (and not its own parts).
  const elsewhere = () =>
    !document.hidden
    && !document.hasFocus()
    && !(document.activeElement instanceof HTMLIFrameElement)
    && Date.now() > pickerUntil;

  // When focus went to something that is not the page, and whether it was
  // out of the page at all since the last look (a picker that has closed).
  let lostAt: number | null = null;
  let wasOut = false;

  const check = () => {
    if (document.hidden) { goAway("tab"); return; }
    if (document.hasFocus()) {
      hadFocus = true;
      lostAt = null;
      if (wasOut) { wasOut = false; pickerUntil = 0; }
      comeBack(focusedAt ?? undefined);
      return;
    }
    wasOut = true;
    // Only once the page has had focus: a test opened in the background is not away.
    if (!hadFocus || !elsewhere()) { lostAt = null; return; }
    // A moment's grace: focus moving into a preview frame, a picker opening.
    lostAt ??= Date.now();
    if (Date.now() - lostAt >= AWAY_GRACE_MS) goAway("window", lostAt);
  };

  const onVisibility = () => check();
  const onBlur = () => {
    focusedAt = null;
    check();
    if (graceTimer != null) window.clearTimeout(graceTimer);
    graceTimer = window.setTimeout(() => { graceTimer = null; check(); }, AWAY_GRACE_MS + 50);
  };
  const onFocus = () => {
    focusedAt = Date.now();
    check();
    if (focusTimer != null) window.clearTimeout(focusTimer);
    focusTimer = window.setTimeout(() => { focusTimer = null; check(); }, 100);
  };
  // An upload's file picker: opened by the page, not away while it is open.
  const onClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && t instanceof HTMLInputElement && t.type === "file") pickerUntil = Date.now() + PICKER_MS;
  };
  const onPicked = (e: Event) => {
    const t = e.target as HTMLElement | null;
    if (t && t instanceof HTMLInputElement && t.type === "file") pickerUntil = 0;
  };
  // Blur can be missed (focus never in the page at the time): look every second.
  const poll = window.setInterval(check, 1000);

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("blur", onBlur);
  window.addEventListener("focus", onFocus);
  document.addEventListener("click", onClick, true);
  document.addEventListener("change", onPicked, true);
  document.addEventListener("cancel", onPicked, true);
  return () => {
    if (graceTimer != null) window.clearTimeout(graceTimer);
    if (focusTimer != null) window.clearTimeout(focusTimer);
    window.clearInterval(poll);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("change", onPicked, true);
    document.removeEventListener("cancel", onPicked, true);
  };
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
const snapshot = () => away;

/** Away from the test (or back, the cover not closed yet), or null. */
export function useTestAway(): TestAway | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}
