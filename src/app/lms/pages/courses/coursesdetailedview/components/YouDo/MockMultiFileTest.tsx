"use client";

// ─── You Do · programming test (Mock and Final) ─────────────────────────────
// Every You Do programming test runs in the practice multi-file editor — file
// explorer, tabs, terminal, Run, Run Testcase, console, expected output; no
// visualizer — wrapped in the same exam layer every proctored You Do test has:
//
//   • the attempt session (server-held timer that runs while the test is
//     open, reopening at the same question, offline queue) — useAttemptSession
//   • every Security setting — fullscreen, tab-switch budget, copy / paste,
//     right-click, print, refresh, devtools, back / close protection
//     (useAssessmentSecurity), camera + screen recording (useScreenRecording),
//     face verification and face proctoring (FaceVerificationGate,
//     useFaceProctor), live screen monitoring (ScreenShareGuard)
//   • the Live Dashboard feed and the trainer-message bell
//
// Violations and time-up auto-submit with the reason recorded, as the MCQ
// test does. The test is covered and frozen the moment that happens (no more
// typing, no more counted switches) while the answer is handed in. A hand-in
// that does not reach the server (offline, login ran out) keeps the cover up,
// says so and tries again — every 15 s, when the connection is back, after a
// fresh login, or from "Try again now" — and the test only ends once the
// server has it or turns it down for good. Each question's code is also kept
// in this browser while it is typed (the editor's exam.localBackupKey), so
// code typed offline survives a closed page. A Final
// test is over once handed in, and one ended by a proctoring limit is also
// terminated and locked, as the You Do code editor did (POST /exercise/lock).
// A Mock test (`mock`) never locks: the student takes it again from Retest on
// the assessment list (POST /courses/attempt/restart-mock). The multi-file
// editor itself is unchanged for I Do / We Do — only this page passes it the
// `exam` hooks.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, Clock, Loader2, Lock, Monitor, ShieldCheck } from "lucide-react";
import { getToken } from "@/lib/session";
import { API_ORIGIN } from "@/lib/apiBase";
import MultiFileCodeEditor, { type FinalSubmitOutcome, type MultiFileExamHooks } from "../multi-file-code-editor";
import { AUTH_LOST_EVENT } from "@/lib/tokenKeeper";
import { useAttemptSession, serverEndMessage } from "./useAttemptSession";
import { useAssessmentSecurity, normalizeSecurityConfig, ASSESSMENT_LOCK_DISABLED, reportAssessmentViolation } from "./useAssessmentSecurity";
import { useScreenRecording } from "./useScreenRecording";
import { useFaceProctor } from "./useFaceProctor";
import { useExamLiveEmitter } from "../useExamLiveEmitter";
import { captureSharedScreen, getSharedScreenStream } from "./screenStreamStore";
import { stopAllAssessmentMedia } from "./mediaRegistry";
import FaceVerificationGate from "./FaceVerificationGate";
import LiveCameraPreview from "./LiveCameraPreview";
import ScreenShareGuard from "./ScreenShareGuard";
import ResumeGate from "./ResumeGate";
import TestMessageBell from "./TestMessageBell";
import ConnectionStatusBanner from "./ConnectionStatusBanner";
import type { MockExercise } from "./mockTest";
import { logTestActivity } from "./testActivityLog";

const FONT = "'Poppins', -apple-system, BlinkMacSystemFont, sans-serif";
const TIME_UP = "Time limit reached";
const TAB_LIMIT = "Tab switch limit reached";

type Phase = "checking" | "blocked" | "gate" | "face" | "running" | "ended";

export interface MockMultiFileTestProps {
  exercise: MockExercise;
  courseId: string;
  courseName?: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  subcategory: string;
  hierarchy?: string[];
  /** The instructions page showed the rules and took the Start click
   *  (fullscreen + screen share already granted). */
  securityAck: boolean;
  /** A Mock / Practice test (retaken with Retest) rather than a Final one. */
  mock?: boolean;
  /** Back to the assessment list. `submitted` — the attempt was handed in. */
  onExit: (opts: { submitted: boolean }) => void;
}

const fmtClock = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const mm = String(m).padStart(2, "0"), ss = String(sec).padStart(2, "0");
  return h > 0 ? `${String(h).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
};

export default function MockMultiFileTest({
  exercise, courseId, courseName, nodeId, nodeName, nodeType, subcategory, hierarchy = [],
  securityAck, mock = true, onExit,
}: MockMultiFileTestProps) {
  const exerciseId = String(exercise?._id || "");
  const testName = exercise?.exerciseInformation?.exerciseName || (mock ? "Mock test" : "Test");
  const questions: unknown[] = Array.isArray(exercise?.questions) ? exercise.questions : [];
  const sec = useMemo(() => normalizeSecurityConfig(exercise?.securitySettings || {}), [exercise]);
  const cameraOn = !!(sec.enableFaceVerification || sec.cameraMicEnabled);
  const screenOn = !!sec.screenRecordingEnabled;
  const maxTabs = sec.maxTabSwitches ?? 3;

  const [phase, setPhase] = useState<Phase>("checking");
  const [blockedText, setBlockedText] = useState("");
  const [gateError, setGateError] = useState("");
  const [tabSwitches, setTabSwitches] = useState(0);
  // Set the moment the test ends on its own (time-up, a proctoring limit):
  // the editor is covered and frozen at once and violations stop counting,
  // while the answer is handed in behind the cover.
  const [ending, setEnding] = useState<string | null>(null);
  // Fullscreen is required and the page is out of it (a held Esc, Firefox, an
  // http address): the "Fullscreen required" box covers the test until it is
  // back in.
  const [fsLost, setFsLost] = useState(false);
  const autoReasonRef = useRef<string | null>(null);
  const endingRef = useRef(false);
  const finishedRef = useRef(false);
  const finalSubmitRef = useRef<((reason: string) => Promise<FinalSubmitOutcome>) | null>(null);
  // The hand-in behind the cover: "sending", or why the last try did not
  // reach the server ("retry" — offline / server trouble, "auth" — login ran out).
  const [handIn, setHandIn] = useState<"sending" | "retry" | "auth">("sending");
  // The code is stored (or there is nothing more to store): only the attempt
  // close is left.
  const codeDoneRef = useRef(false);
  const closingRef = useRef(false);
  const handInBusyRef = useRef(false);

  // ── Attempt session (server-held clock, resume gate, offline queue) ──────
  const attempt = useAttemptSession({
    exerciseId,
    courseId,
    nodeId,
    nodeType: nodeType || "topics",
    subcategory,
    category: "You_Do",
    totalQuestions: questions.length || undefined,
    durationMinutesHint: exercise?.exerciseInformation?.totalDuration || undefined,
    enabled: !!exerciseId && !!courseId,
  });

  // Tab switches used in THIS attempt, kept across a reload so reloading the
  // page never resets the budget (a Mock retest is a new attempt: fresh count).
  const tabKey = attempt.attempt?.id ? `yd_tabs_${exerciseId}_${attempt.attempt.id}` : "";

  // This browser's copy of the code, per attempt and question (the editor
  // writes it). Copies from this test's earlier attempts are dropped.
  const codeKeyBase = `yd_code_${exerciseId}_`;
  const codeKey = attempt.attempt?.id ? `${codeKeyBase}${attempt.attempt.id}` : "";
  const dropCodeCopies = useCallback((keep: string) => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(codeKeyBase) && !(keep && k.startsWith(`${keep}_`))) localStorage.removeItem(k);
      }
    } catch { /* ignore */ }
  }, [codeKeyBase]);
  useEffect(() => { if (codeKey) dropCodeCopies(codeKey); }, [codeKey, dropCodeCopies]);

  const live = useExamLiveEmitter(exerciseId, questions.length);
  const { startRecording, stopRecording } = useScreenRecording();

  // ── Entry check — already handed in or terminated → back to the list ─────
  useEffect(() => {
    if (!exerciseId || !courseId) { setBlockedText("This test could not be opened."); setPhase("blocked"); return; }
    let cancelled = false;
    (async () => {
      try {
        const token = getToken() || localStorage.getItem("token") || "";
        const res = await fetch(
          `${API_ORIGIN}/exercise/status?courseId=${courseId}&exerciseId=${exerciseId}&category=You_Do&subcategory=${encodeURIComponent(subcategory)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        const body = res.ok ? await res.json() : null;
        const st = body?.success ? body.data || {} : {};
        if (cancelled) return;
        if (st.status === "completed") {
          setBlockedText(mock
            ? "You have already submitted this mock test. Take it again with Retest on the assessment list."
            : "You have already submitted this test.");
          setPhase("blocked");
          return;
        }
        if ((st.isLocked || st.status === "terminated") && !ASSESSMENT_LOCK_DISABLED) {
          setBlockedText(mock
            ? "This attempt has ended. Take the mock test again with Retest on the assessment list."
            : "This test has ended for you.");
          setPhase("blocked");
          return;
        }
      } catch { /* the server enforces the attempt anyway — let the student in */ }
      if (cancelled) return;
      // Fullscreen and screen sharing need a click. The instructions page's
      // Start click grants both; after a reload they are gone, so ask again.
      const needsFullscreen = !!sec.requireFullscreen && typeof document !== "undefined" && !document.fullscreenElement;
      const needsScreen = screenOn && !getSharedScreenStream();
      if (!securityAck || needsFullscreen || needsScreen) setPhase("gate");
      else setPhase(sec.enableFaceVerification ? "face" : "running");
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per test
  }, [exerciseId, courseId]);

  // ── Recording starts when the test does ──────────────────────────────────
  const recordingStartedRef = useRef(false);
  useEffect(() => {
    if (phase !== "running" || recordingStartedRef.current) return;
    recordingStartedRef.current = true;
    const studentId = localStorage.getItem("smartcliff_userId") || localStorage.getItem("userId") || "student";
    const base = { courseId, exerciseId, studentId, category: "You_Do", subcategory };
    if (screenOn) {
      startRecording({ ...base, withCamera: cameraOn, screenStream: getSharedScreenStream() })
        .catch((e) => console.warn("Screen recording start failed:", e));
    } else if (cameraOn) {
      startRecording({ ...base, cameraOnly: true })
        .catch((e) => console.warn("Camera recording start failed:", e));
    }
  }, [phase, screenOn, cameraOn, courseId, exerciseId, subcategory, startRecording]);

  // ── Leaving the test ─────────────────────────────────────────────────────
  const teardown = useCallback(() => {
    try { stopRecording(); } catch { /* ignore */ }
    if (typeof document !== "undefined" && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    // Give the recorder a moment to flush its last chunk, then release every
    // camera / screen stream so no capture light stays on.
    setTimeout(() => { try { stopAllAssessmentMedia(); } catch { /* ignore */ } }, 1500);
  }, [stopRecording]);

  // A Final test ended by a proctoring limit is terminated and locked, as the
  // You Do code editor always did — it cannot be opened again. The answers
  // already handed in stay. Never throws; gives up after 15 s.
  const lockTerminated = useCallback(async (reason: string) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const token = getToken() || localStorage.getItem("token") || "";
      await fetch(`${API_ORIGIN}/exercise/lock`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId, exerciseId, category: "You_Do", subcategory,
          status: "terminated", isLocked: true, submitType: "AUTO", autoSubmitReason: reason, reason,
        }),
        signal: ctl.signal,
      });
    } catch (e) {
      console.warn("Locking the test failed:", e);
    } finally {
      clearTimeout(timer);
    }
  }, [courseId, exerciseId, subcategory]);

  // Handed in — by Finish, or by an auto-submit, once the code is stored.
  // Closes the attempt, stops recording and returns to the list. A close that
  // does not reach the server keeps the test covered and is tried again
  // (handIn) — the page never says "submitted" before the server has it.
  const finish = useCallback(async () => {
    if (finishedRef.current || closingRef.current) return;
    closingRef.current = true;
    codeDoneRef.current = true;
    // The test is over: security and the clock stop watching it.
    setPhase("ended");
    try {
      const reason = autoReasonRef.current;
      let closed: Awaited<ReturnType<typeof attempt.submit>> = { ok: false, reason: "error" };
      try {
        closed = await attempt.submit(reason ? { submitType: "AUTO", autoSubmitReason: reason } : { submitType: "USER" });
      } catch (e) { console.warn("attempt.submit failed:", e); }
      // The server answered "nothing to close" (4xx): final, nothing to wait for.
      const st = closed.status;
      const gone = !closed.ok && st != null && st >= 400 && st < 500 && st !== 401 && st !== 408 && st !== 425 && st !== 429;
      if (!closed.ok && !gone) {
        endingRef.current = true;
        setEnding((e) => e || "You finished the test");
        setHandIn(closed.reason === "auth" ? "auth" : "retry");
        return;
      }
      finishedRef.current = true;
      // Time-up is an ordinary auto-submit; Mock tests never lock, nor does
      // anything in test mode.
      if (reason && reason !== TIME_UP && !mock && !ASSESSMENT_LOCK_DISABLED) await lockTerminated(reason);
      if (tabKey) { try { localStorage.removeItem(tabKey); } catch { /* ignore */ } }
      dropCodeCopies("");
      try { live.submitted(); } catch { /* ignore */ }
      teardown();
      onExit({ submitted: true });
    } finally {
      closingRef.current = false;
    }
  }, [attempt, live, teardown, onExit, mock, lockTerminated, tabKey, dropCodeCopies]);

  // Left without handing in — the attempt stays open and resumes from Start.
  const leave = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setPhase("ended");
    teardown();
    onExit({ submitted: false });
  }, [teardown, onExit]);

  // One hand-in try behind the cover: store the code (the editor's final
  // submit), then close the attempt (finish). One at a time — the first try,
  // the 15 s retry, the connection coming back, a fresh login, the button.
  const handInOnce = useCallback(async () => {
    if (finishedRef.current || handInBusyRef.current) return;
    handInBusyRef.current = true;
    try {
      if (codeDoneRef.current) { await finish(); return; }
      const reason = autoReasonRef.current || TIME_UP;
      // A request that never answers must not hold the try: stop waiting
      // after 75 s (nginx cuts a request at 60 s anyway); the next try waits
      // while it is still in flight ("busy").
      const outcome: FinalSubmitOutcome = finalSubmitRef.current
        ? await Promise.race([
            finalSubmitRef.current(reason),
            new Promise<FinalSubmitOutcome>((r) => setTimeout(() => r("retry"), 75000)),
          ])
        : "refused";
      // stored  — finish() runs through onCloseExercise.
      // busy    — the student's own Finish (or an earlier try) is in flight and
      //           ends the test; if it fails, the next try submits again.
      // refused — the server turned it down for good: close the attempt here.
      if (outcome === "stored" || outcome === "busy" || finishedRef.current) return;
      if (outcome === "refused") { codeDoneRef.current = true; await finish(); return; }
      if (outcome === "auth") {
        // The login ran out: the test asks the student to log in again.
        try { window.dispatchEvent(new Event(AUTH_LOST_EVENT)); } catch { /* ignore */ }
      }
      setHandIn(outcome === "auth" ? "auth" : "retry");
    } finally {
      handInBusyRef.current = false;
    }
  }, [finish]);
  const handInOnceRef = useRef(handInOnce);
  handInOnceRef.current = handInOnce;

  // Time-up or a proctoring limit: submit what the student has, with the reason.
  // Test mode (NEXT_PUBLIC_DISABLE_ASSESSMENT_LOCK) only warns on the other
  // limits (face checks); the tab-switch limit hands the code in there too
  // (18 Dec 2026: staging runs in test mode and the test went on at 5/3),
  // without the lock below.
  const autoSubmit = useCallback(async (reason: string) => {
    if (endingRef.current || finishedRef.current || codeDoneRef.current) return;
    if (ASSESSMENT_LOCK_DISABLED && reason !== TIME_UP && reason !== TAB_LIMIT) {
      // One toast, replaced in place — never a growing stack.
      toast(`${reason} — ignored (test mode).`, { icon: "⚠️", id: "mock-test-mode", duration: 4000 });
      return;
    }
    endingRef.current = true;
    autoReasonRef.current = reason;
    // The test is over from this moment: cover and freeze the editor (the
    // judge can take a while), stop counting violations.
    setEnding(reason);
    try { (document.activeElement as HTMLElement | null)?.blur?.(); } catch { /* ignore */ }
    toast.error(`${reason} — submitting your test.`, { id: "mock-auto-submit" });
    await handInOnceRef.current();
  }, []);

  // ── Security settings ────────────────────────────────────────────────────
  // Enforced while the test runs; off the moment it is ending.
  const running = phase === "running" && !ending;
  const { tabSwitchCount } = useAssessmentSecurity({
    config: sec,
    isActive: running,
    // The attempt session owns the clock; the hook only fires the warning.
    externalSecondsLeft: attempt.timeLeftSeconds,
    onTabSwitchViolation: (count, max) => {
      setTabSwitches(count);
      if (tabKey) { try { localStorage.setItem(tabKey, String(count)); } catch { /* ignore */ } }
      if (count >= max) { void autoSubmit(TAB_LIMIT); return; }
      toast(`Tab switch ${count}/${max}. Continued switching will submit your test.`, { icon: "⚠️", id: "mock-tab" });
    },
    onTimeWarning: (secs) => {
      toast(`Only ${secs} seconds left — your test will be submitted automatically.`, { icon: "⏰", id: "mock-time-warn", duration: 8000 });
    },
  });

  // After a reload: carry on from the switches already used in this attempt
  // (the server's count covers another device or a cleared browser).
  const serverTabSwitches = attempt.tabSwitchesAtOpen;
  useEffect(() => {
    if (!tabKey) return;
    let saved = 0;
    try { saved = Number(localStorage.getItem(tabKey) || 0) || 0; } catch { /* ignore */ }
    saved = Math.max(saved, serverTabSwitches);
    if (saved > tabSwitchCount.current) {
      tabSwitchCount.current = saved;
      setTabSwitches(saved);
    }
  }, [tabKey, tabSwitchCount, serverTabSwitches]);

  // The budget is used up (also right after a reload at the limit) → end it.
  // Called through a ref: autoSubmit is a new function on every render (the
  // clock ticks each second), and depending on it re-ran this every render.
  const autoSubmitRef = useRef(autoSubmit);
  autoSubmitRef.current = autoSubmit;
  useEffect(() => {
    if (running && sec.preventTabSwitch && tabSwitches > 0 && tabSwitches >= maxTabs) void autoSubmitRef.current(TAB_LIMIT);
  }, [running, sec.preventTabSwitch, tabSwitches, maxTabs]);

  // Fullscreen required: the test stays in fullscreen until it is handed in.
  //  • Esc belongs to the page (Keyboard Lock), so pressing it does not leave
  //    fullscreen. Chrome / Edge on https only: the browser itself still lets
  //    the student out by holding Esc for 2 seconds, and Firefox and http
  //    addresses have no lock at all.
  //  • Out of fullscreen anyway, the "Fullscreen required" box covers the
  //    test and the editor takes no input. Its button, or any real key, takes
  //    the test back into fullscreen (a browser enters fullscreen only from a
  //    click or a key press).
  useEffect(() => {
    if (!running || !sec.requireFullscreen) { setFsLost(false); return; }
    const check = () => setFsLost(!document.fullscreenElement);
    check();
    document.addEventListener("fullscreenchange", check);
    return () => document.removeEventListener("fullscreenchange", check);
  }, [running, sec.requireFullscreen]);
  useEffect(() => {
    if (!running || !sec.requireFullscreen) return;
    const kb = (navigator as Navigator & { keyboard?: { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void } }).keyboard;
    if (!kb?.lock) return;
    // The lock acts only in fullscreen: take it again each time the page is back in.
    const lock = () => { if (document.fullscreenElement) kb.lock?.(["Escape"]).catch(() => { /* not https / refused */ }); };
    lock();
    document.addEventListener("fullscreenchange", lock);
    return () => {
      document.removeEventListener("fullscreenchange", lock);
      try { kb.unlock?.(); } catch { /* ignore */ }
    };
  }, [running, sec.requireFullscreen]);
  const fsBack = running && fsLost;
  const backToFullscreen = (fromClick: boolean) => {
    if (document.fullscreenElement) return;
    document.documentElement.requestFullscreen().catch(() => {
      if (fromClick) toast.error("Allow fullscreen to continue the test.", { id: "mock-fs" });
    });
  };
  const backToFullscreenRef = useRef(backToFullscreen);
  backToFullscreenRef.current = backToFullscreen;
  useEffect(() => {
    if (!fsBack) return;
    // Keys: swallowed, and any real key (not Esc, a modifier or a held key)
    // goes back into fullscreen. Clicks go to the box's button below.
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || e.key === "Escape" || ["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock"].includes(e.key)) return;
      backToFullscreenRef.current(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [fsBack]);

  useFaceProctor({
    isActive: running && cameraOn,
    multiFaceEnabled: !!sec.multipleFaceDetection,
    multiFaceLimit: sec.faceWarningLimit ?? 3,
    noFaceEnabled: !!sec.faceMonitoringDetection,
    noFaceLimit: sec.faceMonitoringWarningLimit ?? 3,
    intervalSeconds: 10,
    onWarning: ({ reason, count, limit }) => {
      toast(`${reason} (${count}/${limit}). Continued warnings will submit your test.`, { icon: "⚠️", id: `mock-face-${count}` });
    },
    onLimitReached: (reason) => { void autoSubmit(reason); },
  });

  // Copy / paste / right-click inside Monaco. The shared hook listens on the
  // document's bubble phase, which runs after Monaco has already handled the
  // event — so block in the CAPTURE phase too, before the editor sees it.
  useEffect(() => {
    if (!running) return;
    const blockClipboard = !!sec.preventCopyPaste;
    const blockMenu = !!sec.preventRightClick || blockClipboard;
    if (!blockClipboard && !blockMenu) return;
    // The try also goes to the trainer's live dashboard.
    const notify = (e: Event) => {
      toast.error("Copy and paste are disabled in this test.", { id: "mock-clipboard" });
      reportAssessmentViolation({ type: "copyPaste", stamp: e.timeStamp });
    };
    const onClip = (e: Event) => { e.preventDefault(); e.stopPropagation(); notify(e); };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ["c", "v", "x"].includes(e.key.toLowerCase())) {
        e.preventDefault(); e.stopPropagation(); notify(e);
      }
    };
    const onMenu = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
    if (blockClipboard) {
      ["copy", "cut", "paste", "drop"].forEach((t) => window.addEventListener(t, onClip, true));
      window.addEventListener("keydown", onKey, true);
    }
    if (blockMenu) window.addEventListener("contextmenu", onMenu, true);
    return () => {
      ["copy", "cut", "paste", "drop"].forEach((t) => window.removeEventListener(t, onClip, true));
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("contextmenu", onMenu, true);
    };
  }, [running, sec.preventCopyPaste, sec.preventRightClick]);

  // ── Time-up (server-held clock) ──────────────────────────────────────────
  useEffect(() => {
    if (!running || !attempt.hasTimer || attempt.timeLeftSeconds == null) return;
    if (attempt.timeLeftSeconds <= 0 && sec.autoSubmitOnTimeout !== false) void autoSubmit(TIME_UP);
  }, [running, attempt.hasTimer, attempt.timeLeftSeconds, sec.autoSubmitOnTimeout, autoSubmit]);

  // The attempt as it was when this page opened it: true active, false
  // already handed in or ended (on this or another system). Read once.
  const attemptStatus = attempt.attempt?.status;
  const [openedActive, setOpenedActive] = useState<boolean | null>(null);
  if (attemptStatus && openedActive === null) setOpenedActive(attemptStatus === "active");
  const closedAtOpen = openedActive === false;

  // The server closed the attempt while it was open here (its expiry sweep,
  // or a security limit this page's own count missed) → end here too, with
  // the server's reason. An attempt that was already closed when the page
  // opened is never handed in a second time: the page says it is over.
  const serverEndText = attempt.attempt?.terminationReason === "timer" ? TIME_UP : serverEndMessage(attempt.attempt);
  useEffect(() => {
    if (!running || openedActive !== true || !attemptStatus || attemptStatus === "active") return;
    void autoSubmit(attemptStatus === "terminated" ? serverEndText : TIME_UP);
  }, [running, openedActive, attemptStatus, serverEndText, autoSubmit]);

  // A hand-in that has not reached the server tries again by itself: every
  // 15 s, as soon as the connection is back, and right after the student logs
  // in again (the "log in again" dialog is up while the login is missing).
  const loginMissing = attempt.netStatus === "unauthorized";
  useEffect(() => {
    if (!ending || loginMissing) return;
    const retry = () => { void handInOnceRef.current(); };
    const first = window.setTimeout(retry, 1500);
    const id = window.setInterval(retry, 15000);
    window.addEventListener("online", retry);
    return () => { window.clearTimeout(first); window.clearInterval(id); window.removeEventListener("online", retry); };
  }, [ending, loginMissing]);

  // ── The gate's Start: a real click, so fullscreen + screen share can be asked ──
  const startFromGate = async () => {
    setGateError("");
    if (sec.requireFullscreen && !document.fullscreenElement) {
      try { await document.documentElement.requestFullscreen(); } catch { /* reported below */ }
      if (!document.fullscreenElement) { setGateError("This test runs in fullscreen. Allow fullscreen and click Start again."); return; }
    }
    if (screenOn && !getSharedScreenStream()) {
      // Audio only with the mic setting — same as the instructions page.
      const stream = await captureSharedScreen(!!sec.cameraMicEnabled);
      if (!stream) {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        setGateError("Screen sharing is required for this test. Click Start again and choose “Entire Screen”.");
        return;
      }
    }
    setPhase(sec.enableFaceVerification ? "face" : "running");
  };

  // ── Exam hooks for the editor ────────────────────────────────────────────
  const timeLeft = attempt.hasTimer ? attempt.timeLeftSeconds : null;
  const headerSlot = (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto", marginRight: 8, flexShrink: 0, fontFamily: FONT }}>
      {mock && (
        <span title="A mock test can be taken again with Retest" style={{
          fontSize: 11, fontWeight: 600, color: "#9A3412", background: "#FFF7ED",
          border: "1px solid #FED7AA", borderRadius: 6, padding: "3px 9px",
        }}>Mock test</span>
      )}
      {sec.preventTabSwitch && (
        <span title="Tab switches used" style={{
          display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600,
          color: tabSwitches > 0 ? "#B45309" : "#475467", background: tabSwitches > 0 ? "#FFFBEB" : "#F2F4F7",
          border: `1px solid ${tabSwitches > 0 ? "#FDE68A" : "#E4E7EC"}`, borderRadius: 6, padding: "4px 8px",
        }}>
          <AlertTriangle size={13} /> {tabSwitches}/{maxTabs}
        </span>
      )}
      {timeLeft != null && (() => {
        const danger = timeLeft < 60, warn = !danger && timeLeft < 300;
        const fg = danger ? "#B42318" : warn ? "#B54708" : "#175CD3";
        const bg = danger ? "#FEF3F2" : warn ? "#FFFAEB" : "#EFF8FF";
        const bd = danger ? "#FECDCA" : warn ? "#FEDF89" : "#B2DDFF";
        return (
          <span title="Time left" style={{
            display: "inline-flex", alignItems: "center", gap: 5, fontSize: 13, fontWeight: 700,
            fontVariantNumeric: "tabular-nums", color: fg, background: bg, border: `1px solid ${bd}`,
            borderRadius: 6, padding: "4px 10px",
          }}>
            <Clock size={14} /> {fmtClock(timeLeft)}
          </span>
        );
      })()}
      <TestMessageBell assessmentId={exerciseId} />
    </div>
  );

  // Stable callbacks: the header re-renders every second with the clock, the
  // hooks the editor subscribes to must not.
  const liveRef = useRef(live);
  liveRef.current = live;
  const registerFinalSubmit = useCallback((submit: (reason: string) => Promise<FinalSubmitOutcome>) => {
    finalSubmitRef.current = submit;
  }, []);
  // The attempt keeps the question too, so a reopened test opens there.
  const setAttemptQuestionRef = useRef(attempt.setCurrentQuestion);
  setAttemptQuestionRef.current = attempt.setCurrentQuestion;
  const onQuestionChange = useCallback((from: string | null, to: string | null) => {
    try { liveRef.current.questionChanged(from, to); } catch { /* ignore */ }
    if (to) setAttemptQuestionRef.current(to);
  }, []);
  const onAnswerSaved = useCallback((qid: string) => {
    try { liveRef.current.answerSaved(qid); } catch { /* ignore */ }
  }, []);
  // Run code / Run tests: the Live Dashboard's Activity log.
  const onRun = useCallback((what: "code" | "tests", qid: string | null) => {
    logTestActivity(exerciseId, {
      type: "run_code", detail: what === "tests" ? "Ran the tests" : "Ran the code", ...(qid ? { questionId: qid } : {}),
    }, { courseId });
  }, [exerciseId, courseId]);
  const examHooks: MultiFileExamHooks = {
    headerSlot, registerFinalSubmit, onQuestionChange, onAnswerSaved, onRun,
    initialQuestionId: attempt.resumeQuestionId,
    localBackupKey: codeKey || undefined,
  };

  // ── Render ───────────────────────────────────────────────────────────────
  const screen = (children: ReactNode) => (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F8FAFC", fontFamily: FONT, padding: 16 }}>
      <div style={{ background: "#fff", border: "1px solid #E4E7EC", borderRadius: 14, padding: "26px 28px", maxWidth: 460, width: "100%", textAlign: "center", boxShadow: "0 10px 30px rgba(16,24,40,0.08)" }}>
        {children}
      </div>
    </div>
  );

  if (phase === "checking" || (attempt.loading && phase !== "blocked")) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#fff" }}>
        <Loader2 className="animate-spin" size={34} style={{ color: "#F97316" }} />
      </div>
    );
  }

  if (phase === "blocked" || (closedAtOpen && phase !== "ended")) {
    const ended = attemptStatus === "terminated" && attempt.attempt?.terminationReason === "security";
    const text = phase === "blocked" ? blockedText
      : ended
        ? (mock ? "This attempt has ended. Take the mock test again with Retest on the assessment list." : "This test has ended for you.")
        : (mock ? "You have already submitted this mock test. Take it again with Retest on the assessment list." : "You have already submitted this test.");
    return screen(
      <>
        <Lock size={30} style={{ color: "#F97316", margin: "0 auto 12px" }} />
        <h3 style={{ fontSize: 16, fontWeight: 700, color: "#101828", margin: 0 }}>{testName}</h3>
        <p style={{ fontSize: 13, color: "#475467", marginTop: 8, lineHeight: 1.6 }}>{text}</p>
        <button type="button" onClick={() => onExit({ submitted: false })} style={{ marginTop: 16, padding: "10px 18px", borderRadius: 6, border: "none", background: "#F97316", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
          Back to assessments
        </button>
      </>,
    );
  }

  // Closing and reopening continues the attempt (same question, the time that
  // was left). Only an attempt the trainer refused to resume stays shut.
  if (attempt.requiresApproval && phase !== "ended") {
    return (
      <ResumeGate
        attempt={attempt.attempt}
        assessmentName={exercise?.exerciseInformation?.exerciseName}
        onRequest={attempt.requestResume}
        onEnter={async () => { await attempt.refresh(); }}
        onExit={() => onExit({ submitted: false })}
      />
    );
  }

  if (phase === "gate") {
    const rules = [
      sec.requireFullscreen && "The test runs in fullscreen.",
      screenOn && "Your screen is shared and recorded.",
      cameraOn && "Your camera is on for proctoring.",
      sec.preventTabSwitch && `Leaving the tab ${maxTabs} time${maxTabs === 1 ? "" : "s"} submits the test.`,
      sec.preventCopyPaste && "Copy and paste are disabled.",
      timeLeft != null && `Time left: ${fmtClock(timeLeft)}.`,
    ].filter(Boolean) as string[];
    return screen(
      <>
        {screenOn ? <Monitor size={30} style={{ color: "#F97316", margin: "0 auto 12px" }} /> : <ShieldCheck size={30} style={{ color: "#F97316", margin: "0 auto 12px" }} />}
        <h3 style={{ fontSize: 16, fontWeight: 700, color: "#101828", margin: 0 }}>{testName}</h3>
        {rules.length > 0 && (
          <ul style={{ textAlign: "left", fontSize: 13, color: "#475467", margin: "14px 0 0", paddingLeft: 18, lineHeight: 1.7 }}>
            {rules.map((r) => <li key={r}>{r}</li>)}
          </ul>
        )}
        {gateError && <p style={{ fontSize: 12.5, color: "#B42318", marginTop: 12, lineHeight: 1.5 }}>{gateError}</p>}
        <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
          <button type="button" onClick={() => onExit({ submitted: false })} style={{ flex: 1, padding: "10px 14px", borderRadius: 6, border: "1px solid #E0E5EF", background: "#F1F5F9", color: "#334155", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
            Back
          </button>
          <button type="button" onClick={() => void startFromGate()} style={{ flex: 1, padding: "10px 14px", borderRadius: 6, border: "none", background: "#F97316", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
            {screenOn ? "Share screen & start" : "Start"}
          </button>
        </div>
      </>,
    );
  }

  if (phase === "face") {
    return (
      <FaceVerificationGate
        isOpen
        onVerified={() => setPhase("running")}
        onCancel={() => onExit({ submitted: false })}
      />
    );
  }

  // The editor stays mounted under a cover (its submit still has to run) but
  // takes no clicks or keys while the test is ending or out of fullscreen.
  const cover = (children: ReactNode) => (
    <div role="alertdialog" aria-modal="true" style={{
      position: "fixed", inset: 0, zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center",
      background: "rgba(15,23,42,0.72)", backdropFilter: "blur(3px)", fontFamily: FONT, padding: 16,
    }}>
      <div style={{ background: "#fff", borderRadius: 14, padding: "26px 28px", maxWidth: 420, width: "100%", textAlign: "center", boxShadow: "0 20px 50px rgba(16,24,40,0.25)" }}>
        {children}
      </div>
    </div>
  );

  return (
    <div className="w-full h-screen overflow-hidden" style={{ position: "relative" }}>
      <ConnectionStatusBanner netStatus={attempt.netStatus} queueCount={attempt.queueCount} offlineOnly />
      <LiveCameraPreview isActive={running && cameraOn} />
      <ScreenShareGuard
        assessmentId={exerciseId}
        active={running && screenOn}
        courseId={courseId}
        waitForSharedStream={screenOn}
      />
      <div className="w-full h-full" inert={!!ending || fsBack}>
        <MultiFileCodeEditor
          exercise={exercise}
          courseId={courseId}
          courseName={courseName}
          nodeId={nodeId}
          nodeName={nodeName}
          nodeType={nodeType}
          subcategory={subcategory}
          category="You_Do"
          hierarchy={hierarchy}
          exam={examHooks}
          onBack={leave}
          onNavigateToBreadcrumb={() => leave()}
          onCloseExercise={() => { void finish(); }}
        />
      </div>
      {ending && cover(
        <>
          <Lock size={30} style={{ color: "#DC2626", margin: "0 auto 12px" }} />
          <h3 style={{ fontSize: 16, fontWeight: 700, color: "#101828", margin: 0 }}>{mock ? "Mock test ended" : "Test ended"}</h3>
          <p style={{ fontSize: 13, color: "#B42318", fontWeight: 600, marginTop: 8 }}>
            {ending}{ending === TAB_LIMIT ? ` (${maxTabs}/${maxTabs})` : ""}
          </p>
          {handIn === "sending" ? (
            <p style={{ fontSize: 13, color: "#475467", marginTop: 6, lineHeight: 1.6, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <Loader2 className="animate-spin" size={16} style={{ color: "#F97316" }} /> Submitting your answers…
            </p>
          ) : (
            <>
              <p style={{ fontSize: 12.5, color: "#B42318", fontWeight: 600, marginTop: 10, lineHeight: 1.6 }}>
                {handIn === "auth"
                  ? "Your login has expired. Log in again to finish submitting — your code is kept."
                  : "Your answers have not reached the server yet. Keep this page open — it keeps trying. Check your internet connection."}
              </p>
              {handIn === "retry" && (
                <button type="button" onClick={() => { void handInOnceRef.current(); }} style={{ marginTop: 12, padding: "9px 16px", borderRadius: 6, border: "none", background: "#F97316", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                  Try again now
                </button>
              )}
            </>
          )}
        </>,
      )}
      {/* Out of fullscreen: the "Fullscreen required" box. */}
      {fsBack && cover(
        <>
          <Monitor size={30} style={{ color: "#F97316", margin: "0 auto 12px" }} />
          <h3 style={{ fontSize: 16, fontWeight: 700, color: "#101828", margin: 0 }}>Fullscreen required</h3>
          <p style={{ fontSize: 13, color: "#475467", marginTop: 8, lineHeight: 1.6 }}>
            This test runs in fullscreen. Go back to fullscreen to continue.
          </p>
          <button type="button" onClick={() => backToFullscreen(true)} style={{ marginTop: 16, padding: "10px 18px", borderRadius: 6, border: "none", background: "#F97316", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
            Return to fullscreen
          </button>
        </>,
      )}
    </div>
  );
}
