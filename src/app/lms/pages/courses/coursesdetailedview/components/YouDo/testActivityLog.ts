"use client";

import { API_BASE_URL } from "@/lib/http";
import { getToken } from "@/lib/session";
import { getDeviceId } from "@/lib/deviceId";
import { onConnectionBack } from "./connectionPause";
import { FACE_CHECK_OFF_EVENT } from "./useFaceProctor";
import { TEST_AWAY_EVENT, TEST_BACK_EVENT, type TestAwayDetail, type TestBackDetail } from "./testAway";

// ─── Test activity → the Live Dashboard's Activity log ─────────────────────
// What only the test page knows: Start clicked, the network going off and
// back on, back in the test tab or in fullscreen, the page closed. The server
// records the rest itself (test started or reopened, instructions ticked,
// question submitted, finished, tab switches, security tries, lost
// connection — Server utils/assessmentActivityLog.js).
//
// Entries wait in this browser's storage until the server has them: one made
// while offline is sent once the network is back, with the time it happened.
// Each carries this browser's system id (lib/deviceId), so a student on two
// or three systems shows as System 1, 2, 3 in the log.
// Logging never throws and never holds up the test.

export type TestActivityType =
  | "start_clicked" | "start_confirmed" | "run_code" | "page_closed"
  | "tab_returned" | "fullscreen_entered"
  // The camera face check is on for this test but not running (useFaceProctor).
  | "face_check_off"
  | "offline" | "online"
  // Out of the test while it was offline, to fix the network: not a tab
  // switch. Two entries: going out (no `seconds`), and back (`seconds` away).
  | "left_offline";

export interface TestActivity {
  type: TestActivityType;
  kind?: string;
  detail?: string;
  questionId?: string;
  count?: number;
  seconds?: number;
  /** When it happened (ms), when that was not just now. */
  at?: number;
}

type Queued = TestActivity & { id: string; at: number; assessmentId: string; courseId?: string; deviceId?: string };

const KEY = "lms:test-activity:v1";
const MAX_QUEUED = 300;
const BATCH = 50;
const ENDPOINT = "/api/assessment/activity-log";

const newId = () =>
  typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

function readQueue(): Queued[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((e) => e && e.id && e.type && e.assessmentId) : [];
  } catch {
    return [];
  }
}
function writeQueue(list: Queued[]) {
  try {
    if (list.length) window.localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_QUEUED)));
    else window.localStorage.removeItem(KEY);
  } catch { /* full or private mode: the entries are lost, the test goes on */ }
}

let flushing = false;
let flushAgain = false;
let flushTimer: number | null = null;
// After a send that did not get through: try again, 2 s, 4 s … up to 30 s,
// until the entries are in. Without it an entry made as the network came
// back waited for the next one (a tab switch) to go. 18 Dec 2026.
const RETRY_FIRST_MS = 2000;
const RETRY_MAX_MS = 30000;
let retryMs = RETRY_FIRST_MS;

/** Send what is waiting (at most 50 an assessment a call). */
async function flush(keepalive = false): Promise<void> {
  if (typeof window === "undefined") return;
  // Asked while a send is under way: send again once it is done.
  if (flushing) { flushAgain = true; return; }
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const token = getToken();
  if (!token) return;
  const queue = readQueue();
  if (!queue.length) return;
  flushing = true;
  let more = false;
  let failed = false;
  try {
    const groups = new Map<string, Queued[]>();
    for (const e of queue) {
      const k = `${e.assessmentId}|${e.courseId || ""}`;
      const g = groups.get(k) || [];
      if (g.length < BATCH) g.push(e);
      groups.set(k, g);
    }
    const sent = new Set<string>();
    for (const g of groups.values()) {
      try {
        const res = await fetch(`${API_BASE_URL}${ENDPOINT}`, {
          method: "POST",
          keepalive,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            assessmentId: g[0].assessmentId,
            courseId: g[0].courseId,
            sentAt: Date.now(),
            events: g.map((e) => ({
              id: e.id, at: e.at, type: e.type, kind: e.kind, detail: e.detail,
              questionId: e.questionId, count: e.count, seconds: e.seconds, deviceId: e.deviceId,
            })),
          }),
        });
        // Refused for good (a bad entry): drop it rather than resend forever.
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 429)) {
          g.forEach((e) => sent.add(e.id));
        } else failed = true;
      } catch { failed = true; /* offline or server down: tried again soon */ }
    }
    if (sent.size) writeQueue(readQueue().filter((e) => !sent.has(e.id)));
    more = sent.size > 0 && readQueue().length > 0;
  } finally {
    flushing = false;
  }
  if (keepalive) return;
  if (flushAgain) { flushAgain = false; scheduleFlush(50); return; }
  // More waiting after a full batch went: carry on soon.
  if (more) { retryMs = RETRY_FIRST_MS; scheduleFlush(2000); return; }
  if (failed && readQueue().length) {
    scheduleFlush(retryMs);
    retryMs = Math.min(RETRY_MAX_MS, retryMs * 2);
  } else retryMs = RETRY_FIRST_MS;
}

function scheduleFlush(ms = 400) {
  if (typeof window === "undefined") return;
  if (flushTimer != null) window.clearTimeout(flushTimer);
  flushTimer = window.setTimeout(() => { flushTimer = null; void flush(); }, ms);
}

/**
 * Note something the student did in test `assessmentId`. `now`: send at once
 * with keepalive (the page is going away).
 */
export function logTestActivity(
  assessmentId: string | null | undefined,
  entry: TestActivity,
  opts: { courseId?: string | null; now?: boolean } = {},
): void {
  if (typeof window === "undefined" || !assessmentId) return;
  try {
    const q = readQueue();
    q.push({
      ...entry,
      ...(entry.detail ? { detail: String(entry.detail).slice(0, 300) } : {}),
      id: newId(),
      at: entry.at ?? Date.now(),
      assessmentId: String(assessmentId),
      ...(opts.courseId ? { courseId: String(opts.courseId) } : {}),
      deviceId: getDeviceId() || undefined,
    });
    writeQueue(q);
    if (opts.now) void flush(true);
    else scheduleFlush();
  } catch { /* never in the test's way */ }
}

// ── The test page's own watch ───────────────────────────────────────────────
// Network off / on, back in the tab after a counted switch, back in
// fullscreen, the page closed. Once per assessment however many components
// of the page ask (useExamLiveEmitter mounts it).
const watching = new Map<string, { n: number; stop: () => void }>();

/** Mark that a counted tab switch just happened (the page left the tab). */
const leftAt = new Map<string, number>();
export function noteTabLeft(assessmentId: string) {
  leftAt.set(assessmentId, Date.now());
}

export function watchTestPage(assessmentId: string | null | undefined): () => void {
  if (typeof window === "undefined" || !assessmentId) return () => {};
  const id = String(assessmentId);
  const have = watching.get(id);
  if (have) {
    have.n += 1;
    return () => release(id);
  }

  // "Network back" says how long it was off.
  let offAt: number | null = null;
  const onOffline = () => { offAt ??= Date.now(); logTestActivity(id, { type: "offline" }); };
  const onOnline = () => {
    const seconds = offAt != null ? Math.round((Date.now() - offAt) / 1000) : undefined;
    offAt = null;
    logTestActivity(id, { type: "online", seconds });
    void flush();
  };
  // Back in the test: the tab shown and the page in front again (testAway.ts
  // also tells when an app that was on top of it is gone).
  const onVisible = () => {
    if (document.hidden || !document.hasFocus()) return;
    const at = leftAt.get(id);
    if (at == null) return;
    leftAt.delete(id);
    logTestActivity(id, { type: "tab_returned", kind: "tabSwitch", seconds: Math.round((Date.now() - at) / 1000) });
  };
  // Out to fix the network while the test was offline (not counted), and
  // back: an entry each, at the time it happened. One entry on the return
  // read as if they had left after the network was back (19 Dec 2026).
  const WIFI = "From the Wi-Fi button";
  const onAwayOffline = (e: Event) => {
    const a = (e as CustomEvent<TestAwayDetail>).detail;
    if (a?.offline) logTestActivity(id, { type: "left_offline", at: a.at, detail: a.viaWifi ? WIFI : "" });
  };
  const onBackOffline = (e: Event) => {
    const b = (e as CustomEvent<TestBackDetail>).detail;
    if (b?.offline) logTestActivity(id, { type: "left_offline", at: b.at, seconds: b.seconds, detail: b.viaWifi ? WIFI : "" });
  };
  const onFullscreen = () => {
    if (document.fullscreenElement) logTestActivity(id, { type: "fullscreen_entered", kind: "fullscreenExit" });
  };
  const onFaceOff = (e: Event) => logTestActivity(id, { type: "face_check_off", detail: (e as CustomEvent<string>).detail });
  const onHide = (e: PageTransitionEvent) => {
    if (e.persisted) return; // into the back-forward cache, not closed
    logTestActivity(id, { type: "page_closed" }, { now: true });
  };

  // The test's heartbeat got through again (connectionPause): send now.
  const stopBack = onConnectionBack(() => { retryMs = RETRY_FIRST_MS; void flush(); });
  window.addEventListener("offline", onOffline);
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener(TEST_BACK_EVENT, onVisible);
  window.addEventListener(TEST_AWAY_EVENT, onAwayOffline);
  window.addEventListener(TEST_BACK_EVENT, onBackOffline);
  document.addEventListener("fullscreenchange", onFullscreen);
  window.addEventListener("pagehide", onHide);
  window.addEventListener(FACE_CHECK_OFF_EVENT, onFaceOff);
  // Anything left from before (a page closed while offline).
  scheduleFlush(1000);

  watching.set(id, {
    n: 1,
    stop: () => {
      stopBack();
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(TEST_BACK_EVENT, onVisible);
      window.removeEventListener(TEST_AWAY_EVENT, onAwayOffline);
      window.removeEventListener(TEST_BACK_EVENT, onBackOffline);
      document.removeEventListener("fullscreenchange", onFullscreen);
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener(FACE_CHECK_OFF_EVENT, onFaceOff);
    },
  });
  return () => release(id);
}

function release(id: string) {
  const w = watching.get(id);
  if (!w) return;
  w.n -= 1;
  if (w.n > 0) return;
  w.stop();
  watching.delete(id);
  leftAt.delete(id);
}
