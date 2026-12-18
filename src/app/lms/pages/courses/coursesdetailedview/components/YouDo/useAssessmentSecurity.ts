'use client';

import { useEffect, useRef, useCallback } from 'react';
import { isConnectionLost } from './connectionPause';
import {
  startAwayWatch, noteAwayCount, setAwayWantsFullscreen, TEST_AWAY_EVENT, type AwayHow, type TestAwayDetail,
} from './testAway';

// ─── Testing/dev kill-switch ──────────────────────────────────────────────────
// When NEXT_PUBLIC_DISABLE_ASSESSMENT_LOCK is 'true' (or '1'), proctoring
// violations (tab switch, face proctor, etc.) no longer TERMINATE / LOCK or
// auto-submit the assessment, and a previously-locked attempt won't show the
// "Access Terminated" screen — so an assessment can be run end-to-end while
// testing. Violations still surface a warning toast; everything else is
// unchanged. Leave this UNSET in production so proctoring behaves normally.
export const ASSESSMENT_LOCK_DISABLED =
  process.env.NEXT_PUBLIC_DISABLE_ASSESSMENT_LOCK === 'true' ||
  process.env.NEXT_PUBLIC_DISABLE_ASSESSMENT_LOCK === '1';

// ─── Canonical security config (matches backend securitySettings shape) ────────
/**
 * Fired on `window` each time the student leaves the test while Prevent Tab
 * Switching is on: the tab hidden, or another app on top of it (testAway.ts).
 * `detail` = { count, max, stamp, how }. useExamLiveEmitter sends it to the
 * trainer's live dashboard. `stamp` is the same for every listener, so one
 * switch is sent once even when a page runs this hook twice.
 */
export const ASSESSMENT_TAB_SWITCH_EVENT = "assessment:tab-switch";
export interface AssessmentTabSwitchDetail { count: number; max: number; stamp: number; how?: AwayHow }

// Keys that open the browser's own windows over the test: help, find, caret
// browsing (F7), the address bar, the menu, save / open / downloads / history
// / bookmarks. Blocked in every test. Only the browser's action is stopped:
// an editor on the page (Monaco's find, Ctrl+S) still gets the key.
const BROWSER_KEYS = new Set(['F1', 'F3', 'F6', 'F7', 'F10', 'ContextMenu']);
const BROWSER_CTRL_KEYS = new Set(['f', 'g', 'h', 'j', 'd', 'o', 's', 'e', 'k', 'l']);
const BROWSER_CTRL_SHIFT_KEYS = new Set(['delete', 'o', 'b', 'a', 'm']);
const isBrowserKey = (e: KeyboardEvent, ctrl: boolean) => {
  const k = e.key.toLowerCase();
  if (BROWSER_KEYS.has(e.key)) return true;
  if (e.altKey && !ctrl && (k === 'f' || k === 'e' || k === 'home' || k === 'd')) return true;
  if (ctrl && !e.altKey && !e.shiftKey && BROWSER_CTRL_KEYS.has(k)) return true;
  return ctrl && e.shiftKey && !e.altKey && BROWSER_CTRL_SHIFT_KEYS.has(k);
};

type KeyboardLock = { lock?: (codes?: string[]) => Promise<void>; unlock?: () => void };
/** The browser's Keyboard Lock (Chrome, Edge), or undefined: it only exists
 *  on HTTPS (and localhost), not on a plain http:// address. */
const keyboardLock = (): KeyboardLock | undefined =>
  typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;

/**
 * Fired on `window` each time the student tries something an enabled
 * security setting blocks, or a face check fails. useExamLiveEmitter sends it
 * to the trainer's live dashboard, which raises an alert and highlights the
 * row, as it does for a tab switch (that one keeps its own event, above).
 */
export const ASSESSMENT_VIOLATION_EVENT = "assessment:violation";
export type AssessmentViolationType =
  | "copyPaste"       // Prevent Copy & Paste
  | "devTools"        // Prevent Developer Tools: F12, Ctrl+Shift+I / J / C, Ctrl+U
  | "print"           // Prevent Printing: Ctrl+P
  | "refresh"         // Prevent Page Refresh: F5, Ctrl+R
  | "screenshot"      // Prevent Screenshot: the Print Screen key
  | "backNavigation"  // Prevent Back Navigation
  | "fullscreenExit"  // Require Fullscreen Mode
  | "multipleFaces"   // Multiple Face Detection
  | "noFace";         // Face Monitoring Detection
export interface AssessmentViolationDetail {
  type: AssessmentViolationType;
  /** The browser event's own time: the same for every listener of one event. */
  stamp: number;
  /** Face checks only: this warning's number, and the warnings allowed. */
  count?: number;
  limit?: number;
  /** Face checks only: past the limit, so the page ends the test. */
  ended?: boolean;
}
export function reportAssessmentViolation(detail: AssessmentViolationDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(ASSESSMENT_VIOLATION_EVENT, { detail }));
}

// The page leaves fullscreen itself when the test ends (submit, time up, a
// rule ending it). That is not the student leaving it, so it is not reported:
// while a test needs fullscreen, document.exitFullscreen notes when the page
// called it. One wrapper however many tests watch, put back when none do.
const PAGE_FS_EXIT_MS = 2000;
let pageFsExitAt = 0;
let fsWatchers = 0;
let restoreExitFullscreen: (() => void) | null = null;
function watchPageFullscreenExit(): () => void {
  if (fsWatchers++ === 0 && typeof document.exitFullscreen === "function") {
    const native = document.exitFullscreen;
    const hadOwn = Object.prototype.hasOwnProperty.call(document, "exitFullscreen");
    document.exitFullscreen = () => { pageFsExitAt = Date.now(); return native.call(document); };
    restoreExitFullscreen = () => {
      if (hadOwn) document.exitFullscreen = native;
      else Reflect.deleteProperty(document, "exitFullscreen");
    };
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--fsWatchers === 0 && restoreExitFullscreen) {
      restoreExitFullscreen();
      restoreExitFullscreen = null;
    }
  };
}

export interface AssessmentSecurityConfig {
  // Content protection
  preventCopyPaste?: boolean;
  /** Retired: always false (see normalizeSecurityConfig). */
  preventRightClick?: boolean;
  preventPrinting?: boolean;
  preventScreenshot?: boolean;
  preventScreenRecording?: boolean;

  // Navigation locks
  requireFullscreen?: boolean;
  preventTabSwitch?: boolean;
  /** Retired: always false (see normalizeSecurityConfig). */
  preventBrowserClose?: boolean;
  preventDevTools?: boolean;
  preventBackNavigation?: boolean;
  preventRefresh?: boolean;
  preventUrlChange?: boolean;

  // Tab-switch budget
  maxTabSwitches?: number;

  // Timer / auto-submit
  sessionTimeoutMinutes?: number;
  autoSubmitOnTimeout?: boolean;
  warnBeforeTimeout?: boolean;
  warningSeconds?: number;

  // Question behaviour (read-only — consumed by the component, not enforced here)
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  randomizeQuestionOrder?: boolean;
  preventQuestionBacktrack?: boolean;

  // Attempt limits (consumed by the component)
  maxAttempts?: number;
  graceAttempts?: number;
  cooldownMinutes?: number;

  // ── Proctoring / verification ──────────────────────────────────────────────
  enableFaceVerification?: boolean;
  captureIntervalSeconds?: number;
  // Face-detection proctoring: warn on no-face / multiple persons, then auto-submit
  multipleFaceDetection?: boolean;
  faceWarningLimit?: number;
  faceMonitoringDetection?: boolean;
  faceMonitoringWarningLimit?: number;
  // ── Legacy field names used by older code-editor / frontendCompiler ────────
  timerEnabled?: boolean;
  timerDuration?: number;            // minutes
  cameraMicEnabled?: boolean;
  fullScreenMode?: boolean;
  tabSwitchAllowed?: boolean;
  disableClipboard?: boolean;
  screenRecordingEnabled?: boolean;  // proctoring screen recording (NOT student-prevention)
}

/**
 * Normalise the raw backend `securitySettings` object into canonical form so
 * every component can rely on a single consistent interface regardless of
 * whether the data comes from the new field names or the older legacy aliases.
 */
export function normalizeSecurityConfig(raw: Record<string, any> = {}): AssessmentSecurityConfig {
  // ── Resolve proctoring screen recording independently of student-prevention ─
  // `screenRecordingEnabled` = system records the student's screen for proctoring.
  //   This is the "Record Student Screen" toggle, and the recording it produces
  //   is what reviewSubmission plays back.
  // `preventScreenRecording` = legacy no-op that claimed to block the STUDENT
  //   from recording. Nothing enforces it and it is no longer surfaced.
  // These are two distinct concerns; do NOT conflate them.
  //
  // Default OFF: a missing field means "the teacher didn't ask for proctor
  // recording" — NOT "assume it's on". A previous default of `true` made every
  // student test show the browser's screen-share prompt even with all security
  // flags off.
  const proctoringRecordingEnabled: boolean = Boolean(raw.screenRecordingEnabled);

  return {
    // ── Student-restriction flags ──────────────────────────────────────────
    preventCopyPaste:         raw.preventCopyPaste         ?? raw.disableClipboard        ?? false,
    // Retired: Prevent Right Click and Prevent Browser Close are no longer
    // offered, and a test saved with either on no longer applies it.
    preventRightClick:        false,
    preventPrinting:          raw.preventPrinting          ?? false,
    preventScreenshot:        raw.preventScreenshot        ?? false,
    preventScreenRecording:   raw.preventScreenRecording   ?? false,   // block student captures
    requireFullscreen:        raw.requireFullscreen        ?? raw.fullScreenMode           ?? false,
    preventTabSwitch:         raw.preventTabSwitch         ?? (raw.tabSwitchAllowed === false) ?? false,
    preventBrowserClose:      false,
    preventDevTools:          raw.preventDevTools          ?? false,
    preventBackNavigation:    raw.preventBackNavigation    ?? false,
    preventRefresh:           raw.preventRefresh           ?? false,
    preventUrlChange:         raw.preventUrlChange         ?? false,
    maxTabSwitches:           raw.maxTabSwitches           ?? 3,
    // ── Timer ──────────────────────────────────────────────────────────────
    sessionTimeoutMinutes:    raw.sessionTimeoutMinutes    ?? (raw.timerEnabled ? (raw.timerDuration ?? 30) : undefined),
    autoSubmitOnTimeout:      raw.autoSubmitOnTimeout      ?? true,
    warnBeforeTimeout:        raw.warnBeforeTimeout        ?? true,
    warningSeconds:           raw.warningSeconds           ?? 30,
    // ── Question behaviour ─────────────────────────────────────────────────
    shuffleQuestions:         raw.shuffleQuestions         ?? false,
    shuffleOptions:           raw.shuffleOptions           ?? false,
    randomizeQuestionOrder:   raw.randomizeQuestionOrder   ?? false,
    preventQuestionBacktrack: raw.preventQuestionBacktrack ?? false,
    // ── Attempt limits ─────────────────────────────────────────────────────
    maxAttempts:              raw.maxAttempts              ?? 1,
    graceAttempts:            raw.graceAttempts            ?? 0,
    cooldownMinutes:          raw.cooldownMinutes          ?? 30,
    // ── Proctoring / verification ──────────────────────────────────────────
    enableFaceVerification:   raw.enableFaceVerification   ?? false,
    captureIntervalSeconds:   raw.captureIntervalSeconds   ?? 60,
    multipleFaceDetection:    raw.multipleFaceDetection    ?? false,
    faceWarningLimit:         raw.faceWarningLimit         ?? 3,
    faceMonitoringDetection:  raw.faceMonitoringDetection  ?? false,
    faceMonitoringWarningLimit: raw.faceMonitoringWarningLimit ?? 3,
    // ── Legacy aliases (consumed by code-editor / frontendCompiler internals)
    timerEnabled:             !!(raw.sessionTimeoutMinutes ?? raw.timerEnabled),
    timerDuration:            raw.sessionTimeoutMinutes    ?? raw.timerDuration ?? 30,
    cameraMicEnabled:         raw.cameraMicEnabled         ?? raw.enableFaceVerification ?? false,
    fullScreenMode:           raw.requireFullscreen        ?? raw.fullScreenMode ?? false,
    tabSwitchAllowed:         !(raw.preventTabSwitch       ?? (raw.tabSwitchAllowed === false)),
    disableClipboard:         raw.preventCopyPaste         ?? raw.disableClipboard        ?? false,
    screenRecordingEnabled:   proctoringRecordingEnabled,  // proctoring ON by default
  };
}

interface UseAssessmentSecurityOptions {
  config: AssessmentSecurityConfig;
  /** Only enforce security when this is true (i.e. assessment has started). */
  isActive: boolean;
  /**
   * Minutes the test runs for, taken from the assessment's own duration. When
   * set, the hook owns the countdown and fires onTimeWarning then onTimeUp.
   * Leave unset on pages that already run a countdown of their own.
   */
  durationMinutes?: number;
  /**
   * With `durationMinutes`: seconds of the attempt already used — a test
   * closed and opened again counts down from what was left
   * (useAttemptSession.elapsedAtOpenSeconds).
   */
  secondsUsed?: number;
  /**
   * Seconds left on a countdown the PAGE owns. When provided the hook runs no
   * timer of its own and never calls onTimeUp — it only fires the warning, so
   * the page stays the single source of auto-submit and the two can't both
   * submit the same attempt.
   */
  externalSecondsLeft?: number | null;
  /**
   * Tab switches the attempt had already used before this page opened
   * (useAttemptSession.tabSwitchesAtOpen). The count goes on from here, so a
   * reload doesn't give a fresh allowance. May arrive after the hook is active.
   */
  initialTabSwitches?: number;
  /**
   * Called every time the tab-switch count increases. Also called once, with
   * no new switch, when `initialTabSwitches` is already at the limit, so the
   * page ends the test the way it ends one at the limit.
   */
  onTabSwitchViolation?: (count: number, max: number) => void;
  /** Called when the hook-owned timer expires. */
  onTimeUp?: () => void;
  /** Called once, warningSeconds before the countdown expires. */
  onTimeWarning?: (secondsLeft: number) => void;
}

/**
 * Applies DOM-level security enforcement during an active assessment.
 * All listeners are attached only when `isActive` is true and cleaned
 * up automatically when it becomes false or the component unmounts.
 *
 * Uses the "latest-ref" pattern for callbacks so that passing inline arrow
 * functions as props does NOT restart effects / timers on every render.
 */
export function useAssessmentSecurity({
  config,
  isActive,
  durationMinutes,
  secondsUsed,
  externalSecondsLeft,
  initialTabSwitches,
  onTabSwitchViolation,
  onTimeUp,
  onTimeWarning,
}: UseAssessmentSecurityOptions) {
  const tabCountRef  = useRef(0);
  const timerRef     = useRef<NodeJS.Timeout | null>(null);
  const warnedRef    = useRef(false);
  const usedUpFiredRef = useRef(false);
  const tabSeed = Math.max(0, Math.floor(Number(initialTabSwitches) || 0));

  // Latest-value refs for callbacks — keep deps stable so effects don't restart
  const onTabSwitchRef  = useRef(onTabSwitchViolation);
  const onTimeUpRef     = useRef(onTimeUp);
  const onTimeWarnRef   = useRef(onTimeWarning);
  useEffect(() => { onTabSwitchRef.current  = onTabSwitchViolation; }, [onTabSwitchViolation]);
  useEffect(() => { onTimeUpRef.current     = onTimeUp; },           [onTimeUp]);
  useEffect(() => { onTimeWarnRef.current   = onTimeWarning; },      [onTimeWarning]);

  // ── Copy / Cut / Paste ────────────────────────────────────────────────────
  useEffect(() => {
    if (!isActive || !config.preventCopyPaste) return;
    const block = (e: ClipboardEvent) => {
      e.preventDefault();
      reportAssessmentViolation({ type: 'copyPaste', stamp: e.timeStamp });
    };
    document.addEventListener('copy',  block);
    document.addEventListener('cut',   block);
    document.addEventListener('paste', block);
    return () => {
      document.removeEventListener('copy',  block);
      document.removeEventListener('cut',   block);
      document.removeEventListener('paste', block);
    };
  }, [isActive, config.preventCopyPaste]);

  // ── Keyboard guards (print / refresh / devtools / screenshot) ─────────────
  useEffect(() => {
    if (!isActive) return;
    const onKey = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      // A key held down repeats: it is one try.
      const report = (type: AssessmentViolationType) => {
        if (!e.repeat) reportAssessmentViolation({ type, stamp: e.timeStamp });
      };

      if (config.preventPrinting && ctrl && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        e.stopPropagation();
        report('print');
      }
      if (config.preventRefresh && (
        e.key === 'F5' ||
        (ctrl && (e.key === 'r' || e.key === 'R'))
      )) {
        e.preventDefault();
        e.stopPropagation();
        report('refresh');
      }
      if (config.preventDevTools && (
        e.key === 'F12' ||
        (ctrl && e.shiftKey && ['i','I','j','J','c','C'].includes(e.key)) ||
        (ctrl && (e.key === 'u' || e.key === 'U'))
      )) {
        e.preventDefault();
        e.stopPropagation();
        report('devTools');
      }
      if (config.preventScreenshot && e.key === 'PrintScreen') {
        e.preventDefault();
        report('screenshot');
      }
      if (isBrowserKey(e, ctrl)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true); // capture phase
    return () => window.removeEventListener('keydown', onKey, true);
  }, [
    isActive,
    config.preventPrinting,
    config.preventRefresh,
    config.preventDevTools,
    config.preventScreenshot,
  ]);

  // ── Back-navigation lock ──────────────────────────────────────────────────
  useEffect(() => {
    if (!isActive || !config.preventBackNavigation) return;
    window.history.pushState(null, '', window.location.href);
    const handler = (e: PopStateEvent) => {
      window.history.pushState(null, '', window.location.href);
      reportAssessmentViolation({ type: 'backNavigation', stamp: e.timeStamp });
    };
    window.addEventListener('popstate', handler);
    return () => window.removeEventListener('popstate', handler);
  }, [isActive, config.preventBackNavigation]);

  // ── Fullscreen enforcement ────────────────────────────────────────────────
  useEffect(() => {
    if (!isActive || !config.requireFullscreen) return;

    const requestFs = () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    };
    requestFs();
    setAwayWantsFullscreen(true);
    const stopWatching = watchPageFullscreenExit();
    // In fullscreen, Keyboard Lock gives the test the keys Windows would take:
    // the Windows key, Alt+Tab, Esc (held to leave). HTTPS only; Ctrl+Alt+Del
    // and Win+L stay with Windows. On http:// the away watch (testAway.ts)
    // still counts and covers whatever opens on top.
    const kb = keyboardLock();
    kb?.lock?.().catch(() => {});

    const onChange = (e: Event) => {
      if (!document.fullscreenElement) {
        // Offline, fixing the network (the Wi-Fi list, the settings): not
        // counted, as leaving the test isn't then (testAway.ts).
        if (Date.now() - pageFsExitAt > PAGE_FS_EXIT_MS && !isConnectionLost()) {
          reportAssessmentViolation({ type: 'fullscreenExit', stamp: e.timeStamp });
        }
        setTimeout(requestFs, 800);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      setAwayWantsFullscreen(false);
      stopWatching();
      try { kb?.unlock?.(); } catch { /* not locked */ }
      // Exit fullscreen when assessment ends
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [isActive, config.requireFullscreen]);

  // ── Tab-switch detection ──────────────────────────────────────────────────
  useEffect(() => {
    if (!isActive || !config.preventTabSwitch) return;
    const max = config.maxTabSwitches ?? 3;

    // Left the test: another tab, or another app on top of it (the Start
    // menu, Notepad, a Windows panel). testAway.ts tells, once each time.
    const stopAway = startAwayWatch();
    const handler = (e: Event) => {
      const away = (e as CustomEvent<TestAwayDetail>).detail;
      // Out to fix the network while the test is offline: not a switch (the
      // Activity log notes it, testActivityLog.ts).
      if (away?.offline) return;
      tabCountRef.current += 1;
      noteAwayCount(tabCountRef.current, max);
      onTabSwitchRef.current?.(tabCountRef.current, max);
      const detail: AssessmentTabSwitchDetail = {
        count: tabCountRef.current, max, stamp: away?.stamp ?? e.timeStamp, how: away?.how ?? 'tab',
      };
      window.dispatchEvent(new CustomEvent(ASSESSMENT_TAB_SWITCH_EVENT, { detail }));
    };
    window.addEventListener(TEST_AWAY_EVENT, handler);
    return () => {
      window.removeEventListener(TEST_AWAY_EVENT, handler);
      stopAway();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, config.preventTabSwitch, config.maxTabSwitches]);

  // ── Switches used before this page opened (a reload) ──────────────────────
  // Never lowers the count: switches made here since it opened stay counted.
  useEffect(() => {
    if (tabSeed > tabCountRef.current) tabCountRef.current = tabSeed;
  }, [tabSeed]);

  // Already at the limit when it opened: end the test the way the page ends
  // one at the limit — once, and without counting (or sending) a new switch.
  useEffect(() => {
    if (!isActive || !config.preventTabSwitch || usedUpFiredRef.current) return;
    const max = config.maxTabSwitches ?? 3;
    if (tabSeed <= 0 || tabSeed < max) return;
    usedUpFiredRef.current = true;
    onTabSwitchRef.current?.(Math.max(tabCountRef.current, tabSeed), max);
  }, [isActive, config.preventTabSwitch, config.maxTabSwitches, tabSeed]);

  // ── Countdown, mode A: the hook owns it ───────────────────────────────────
  // Only for pages with no timer of their own (currently the SQL/DB editor).
  // The duration is the assessment's own duration — there is no separate
  // security timeout that could drift out of sync with it.
  useEffect(() => {
    if (!isActive) return;
    if (externalSecondsLeft !== undefined) return;      // page owns the countdown
    if (!durationMinutes || durationMinutes <= 0) return;

    // A reopened attempt goes on with the time it had left (at least a tick,
    // so a used-up one still ends through onTimeUp).
    let secs = Math.max(1, durationMinutes * 60 - Math.max(0, Math.floor(Number(secondsUsed) || 0)));
    warnedRef.current = false;

    timerRef.current = setInterval(() => {
      if (isConnectionLost()) return; // stands still while offline (connectionPause.ts)
      secs -= 1;
      if (
        config.warnBeforeTimeout &&
        !warnedRef.current &&
        secs > 0 &&
        secs <= (config.warningSeconds ?? 30)
      ) {
        warnedRef.current = true;
        onTimeWarnRef.current?.(secs);
      }
      if (secs <= 0) {
        clearInterval(timerRef.current!);
        if (config.autoSubmitOnTimeout !== false) {
          onTimeUpRef.current?.();
        }
      }
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isActive,
    durationMinutes,
    secondsUsed,
    externalSecondsLeft === undefined,
    config.autoSubmitOnTimeout,
    config.warnBeforeTimeout,
    config.warningSeconds,
  ]);

  // ── Countdown, mode B: the page owns it ───────────────────────────────────
  // MCQ / coding / frontend / section tests already run their own countdown and
  // their own auto-submit. Here we only fire the warning, once, so "Warning
  // Before Timeout" behaves identically on every test type without ever
  // producing a second submit.
  useEffect(() => {
    if (!isActive) return;
    if (externalSecondsLeft === undefined || externalSecondsLeft === null) return;
    if (!config.warnBeforeTimeout || warnedRef.current) return;
    if (externalSecondsLeft > 0 && externalSecondsLeft <= (config.warningSeconds ?? 30)) {
      warnedRef.current = true;
      onTimeWarnRef.current?.(externalSecondsLeft);
    }
  }, [isActive, externalSecondsLeft, config.warnBeforeTimeout, config.warningSeconds]);

  // Re-arm the one-shot warning whenever enforcement stops (next attempt, or a
  // section test moving to a fresh section with its own countdown).
  useEffect(() => {
    if (!isActive) warnedRef.current = false;
  }, [isActive]);

  return { tabSwitchCount: tabCountRef };
}
