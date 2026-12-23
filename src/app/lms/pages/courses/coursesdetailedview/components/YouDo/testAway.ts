"use client";

import { useSyncExternalStore } from "react";
import { isConnectionLost, onConnectionBack, onConnectionLost } from "./connectionPause";
import { isCapturePromptOpen } from "./mediaRegistry";

// ─── Away from the test: another tab, another app on top, out of fullscreen ─
// A hidden page (another tab, the browser minimised) was the only tab switch
// a test counted. An app opened over the fullscreen test (the Start menu,
// Notepad, a chat window) leaves the page visible, so it went uncounted
// (18 Dec 2026). Now both count, once each time the student goes away:
//
//   "tab"     the page is hidden;
//   "window"  the page is shown but has lost focus for AWAY_GRACE_MS to
//             something that is not part of it: not one of its own frames
//             (a preview), nor a file picker it opened (an upload);
//   "fullscreen"  the test runs in fullscreen and the student left it (Esc,
//             F11): testFullscreen.ts tells. One key that does two of these
//             (a new tab also ends fullscreen) is one time away.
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
// each at its own time. Once the network is back they have BACK_GRACE_MS to
// come back: still out after that, or in another tab of the browser by then,
// it is a tab switch like any other (19 Dec 2026).

export type AwayHow = "tab" | "window" | "fullscreen";
export interface TestAwayDetail {
  how: AwayHow;
  stamp: number;
  /** When they left (ms). */
  at: number;
  /** It began while the test was offline: not counted. */
  offline: boolean;
  /** Just after the offline cover's Wi-Fi button. */
  viaWifi: boolean;
  /** Went out while offline and stayed out once the network was back. */
  afterOffline?: boolean;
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
  /** `offline`, and the network is back: out past this moment (ms) counts. */
  graceUntil?: number;
  afterOffline?: boolean;
  /** how "fullscreen": why the cover asks to go into fullscreen. */
  why?: FullscreenWhy;
  /** The browser refused fullscreen just now: click again. */
  refused?: boolean;
  /** The tab switches counted so far, and the limit (noteAwayCount). No
   *  `max`: times out of fullscreen, where tab switches are not limited. */
  count?: number;
  max?: number;
}
/** left: the student left it; network: back online after the Wi-Fi button;
 *  needed: the page could not enter it (a reload, a browser dialog). */
export type FullscreenWhy = "left" | "network" | "needed";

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
/** The network is back: this long to come back to the test before it counts. */
export const BACK_GRACE_MS = 10 * 1000;
/** Out of fullscreen, then away within this long: the same key did both. */
const SAME_LEAVE_MS = 1500;

let away: TestAway | null = null;
let wifiAt = 0;
/** The test runs in fullscreen (useAssessmentSecurity): back means back into it. */
let wantsFullscreen = false;
export function setAwayWantsFullscreen(on: boolean) { wantsFullscreen = on; }
const listeners = new Set<() => void>();
const notify = () => { for (const fn of listeners) { try { fn(); } catch { /* its own problem */ } } };

/** The browser can show this page in fullscreen at all. */
const canFullscreen = () =>
  typeof document.documentElement.requestFullscreen === "function" && document.fullscreenEnabled !== false;

/** Into fullscreen. False when the browser refuses: it wants a click or a key
 *  press (not Esc) in the last few seconds. */
export async function enterFullscreen(): Promise<boolean> {
  if (document.fullscreenElement) return true;
  if (!canFullscreen()) return false;
  try { await document.documentElement.requestFullscreen(); } catch { return false; }
  return !!document.fullscreenElement;
}

// Fullscreen was left for the Wi-Fi list (openWifiSettings): it stays off
// until the network is back (testFullscreen.ts).
let outForWifi = false;
export const isOutForWifi = () => outForWifi;
export const clearOutForWifi = () => { outForWifi = false; };

const fullscreenCover = (why: FullscreenWhy, at: number, count?: number): TestAway => ({
  since: at, how: "fullscreen", fullscreen: true, back: true, offline: false, viaWifi: false, why, count,
});

/** The test needs fullscreen and is not in it: the cover whose click, or any
 *  key, goes into it. Not counted by this. */
export function coverForFullscreen(why: FullscreenWhy, count?: number) {
  if (away || !wantsFullscreen || document.fullscreenElement || !canFullscreen()) return;
  away = fullscreenCover(why, Date.now(), count);
  notify();
}

/** The student left fullscreen at `at` (ms): a tab switch, once with the tab
 *  or the app the same key opened. */
export function leftFullscreen(at: number) {
  if (away) return; // already away (counted), or under a cover
  if (document.hidden) { goAway("tab", at); return; }
  if (!document.hasFocus() && !(document.activeElement instanceof HTMLIFrameElement)) { goAway("window", at); return; }
  away = fullscreenCover("left", at);
  notify();
  const detail: TestAwayDetail = { how: "fullscreen", stamp: performance.now(), at, offline: false, viaWifi: false };
  window.dispatchEvent(new CustomEvent(TEST_AWAY_EVENT, { detail }));
  if (document.fullscreenElement) enteredFullscreen(); // in again already: counted, no cover
}

/** In fullscreen again: its cover goes. */
export function enteredFullscreen() {
  if (away?.how !== "fullscreen") return;
  away = null;
  notify();
}

function goAway(how: AwayHow, at = Date.now()) {
  if (away && !away.back) return; // one time away, however it went on
  if (away?.how === "fullscreen" && away.why === "left" && at - away.since < SAME_LEAVE_MS) {
    away = { ...away, how, back: false };
    notify();
    return;
  }
  const offline = isConnectionLost();
  const viaWifi = offline && Date.now() - wifiAt < WIFI_BUTTON_MS;
  away = {
    since: at, how, fullscreen: wantsFullscreen || !!document.fullscreenElement, back: false, offline, viaWifi,
  };
  notify();
  const detail: TestAwayDetail = { how, stamp: performance.now(), at, offline, viaWifi };
  window.dispatchEvent(new CustomEvent(TEST_AWAY_EVENT, { detail }));
}

/** Still out of the test after the network was back: counted from here on. */
function stayedOut(how: AwayHow) {
  if (!away) return;
  const at = Date.now();
  away = { ...away, since: at, how, offline: false, viaWifi: false, graceUntil: undefined, afterOffline: true };
  notify();
  const detail: TestAwayDetail = {
    how, stamp: performance.now(), at, offline: false, viaWifi: false, afterOffline: true,
  };
  window.dispatchEvent(new CustomEvent(TEST_AWAY_EVENT, { detail }));
}

function comeBack(at = Date.now()) {
  if (!away || away.back) return;
  const was = away;
  // Out only to fix the network: nothing to come back through, but a test in
  // fullscreen goes back into it. Still offline, the offline cover is up.
  if (was.offline) {
    const needsFullscreen = wantsFullscreen && !document.fullscreenElement && canFullscreen();
    away = needsFullscreen && !isConnectionLost() ? fullscreenCover("network", at) : null;
  } else away = { ...was, back: true };
  notify();
  const detail: TestBackDetail = {
    how: was.how, offline: was.offline, viaWifi: was.viaWifi,
    at, seconds: Math.max(0, Math.round((at - was.since) / 1000)),
  };
  window.dispatchEvent(new CustomEvent(TEST_BACK_EVENT, { detail }));
}

/** Windows' Wi-Fi list, for the offline cover's button. Opened from a frame
 *  of its own, so the test page sees no "leaving the page" (which would tell
 *  the server the student left once the connection is back). The test leaves
 *  fullscreen for it, and goes back in once the network is back. */
export function openWifiSettings() {
  wifiAt = Date.now();
  if (isConnectionLost() && document.fullscreenElement) {
    outForWifi = wantsFullscreen;
    void document.exitFullscreen().catch(() => { outForWifi = false; });
  }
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

/** The cover's click or key: back to the test, into fullscreen when the test
 *  runs in it (the cover stays until it is). */
export function dismissAway() {
  if (!away) return;
  if (!away.back) {
    if (!away.offline) return;
    comeBack(); // clicked before the browser told the page it has the focus
    if (!away) return;
  }
  const was = away;
  if (!wantsFullscreen || document.fullscreenElement || !canFullscreen()) {
    away = null;
    notify();
    if (was.fullscreen) void enterFullscreen();
    return;
  }
  void enterFullscreen().then((ok) => {
    if (away !== was) return; // in already, or away again
    away = ok ? null : { ...was, how: "fullscreen", why: was.why ?? "needed", refused: true };
    notify();
  });
}

let watchers = 0;
let stopWatch: (() => void) | null = null;

// An upload's file picker, opened by the page: not away while it is open.
let pickerUntil = 0;
export const isFilePickerOpen = () => Date.now() < pickerUntil;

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
  pickerUntil = 0;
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
    && Date.now() > pickerUntil
    && !isCapturePromptOpen();

  // Went out to fix the network and it is back now: past the grace, or gone
  // to another tab since, it is a tab switch after all.
  let hiddenAtBack = false;
  let graceEnd: number | null = null;
  const overdue = (how: AwayHow) => {
    if (!away?.offline || away.back || away.graceUntil == null || isConnectionLost()) return;
    if (Date.now() >= away.graceUntil || (how === "tab" && !hiddenAtBack)) stayedOut(how);
  };
  const stopBack = onConnectionBack(() => {
    if (!away?.offline || away.back) return;
    hiddenAtBack = document.hidden;
    away = { ...away, graceUntil: Date.now() + BACK_GRACE_MS };
    notify();
    if (graceEnd != null) window.clearTimeout(graceEnd);
    graceEnd = window.setTimeout(() => { graceEnd = null; check(); }, BACK_GRACE_MS + 50);
  });
  // Lost again meanwhile: fixing the network goes on.
  const stopLost = onConnectionLost(() => {
    if (away?.graceUntil == null) return;
    away = { ...away, graceUntil: undefined };
    notify();
  });

  // When focus went to something that is not the page, and whether it was
  // out of the page at all since the last look (a picker that has closed).
  let lostAt: number | null = null;
  let wasOut = false;

  const check = () => {
    if (document.hidden) { goAway("tab"); overdue("tab"); return; }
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
    if (Date.now() - lostAt >= AWAY_GRACE_MS) { goAway("window", lostAt); overdue("window"); }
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
    if (graceEnd != null) window.clearTimeout(graceEnd);
    stopBack();
    stopLost();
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
