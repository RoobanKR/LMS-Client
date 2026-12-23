import { getToken } from "@/lib/session";
import { useCallback, useEffect, useRef, useState } from "react";
import { getSocket } from "@/apiServices/socketClient";
import type {
  LiveDashboardResponse,
  StudentProgress,
  DashboardStudentUpdate,
  DashboardStudentJoined,
  DashboardStudentTabSwitch,
  DashboardStudentSecurityViolation,
  SecurityAlert,
} from "../types/liveDashboard.types";
import type { ActivityEntry } from "../api/activityLogApi";

/** An Activity log entry older than this is not an alert (sent late). */
const ALERT_FRESH_MS = 60 * 1000;

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://lmsserver-yeve.onrender.com";

interface UseLiveDashboardArgs {
  assessmentId: string;
  courseId?: string;
  nodeId?: string;
  nodeType?: string;
  /** Pedagogy section — "You_Do" for a proctored assessment, "We_Do" for an
   *  assignment. The server needs it to know which `pedagogy.<tab>` holds the
   *  exercise and which `answers.<tab>` holds the submissions; omitting it
   *  makes it search both, which is what older callers relied on. */
  tabType?: string;
}

interface UseLiveDashboardResult {
  students: StudentProgress[];
  totalStudents: number;
  assessmentName: string;
  courseName: string;
  /** `availabilityPeriod.startDate` / `.endDate` off the exercise — the
   *  endpoint has always returned both (see `getLiveDashboard`); they were
   *  simply dropped here. The assessment report header reads them for its
   *  "Started date" line and its Live / Scheduled / Completed pill. */
  startDate: string | null;
  endDate: string | null;
  isLoading: boolean;
  error: string | null;
  /** The list is a trainer's own batches only (see getLiveDashboard). */
  batchScoped: boolean;
  /** Security alerts just now — a tab switch, or another security setting —
   *  newest first, one per learner and kind. */
  securityAlerts: SecurityAlert[];
  dismissSecurityAlert: (key: string) => void;
}

export function useLiveDashboard({
  assessmentId,
  courseId,
  nodeId,
  nodeType,
  tabType,
}: UseLiveDashboardArgs): UseLiveDashboardResult {
  const [students, setStudents] = useState<StudentProgress[]>([]);
  const [totalStudents, setTotalStudents] = useState(0);
  const [assessmentName, setAssessmentName] = useState("");
  const [courseName, setCourseName] = useState("");
  const [startDate, setStartDate] = useState<string | null>(null);
  const [endDate, setEndDate] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [batchScoped, setBatchScoped] = useState(false);
  // Read by the socket handler, which is registered once.
  const batchScopedRef = useRef(false);
  // Trial participants the server left out of the list: their live events are
  // ignored so starting the test does not add them back (utils/trialUsers).
  // This page asks for them (withTrial=1), so the set is empty here; the
  // server names them in `trialIds` instead, and a trial learner who starts
  // the test is added with their Trial tag.
  const excludedRef = useRef<Set<string>>(new Set());
  const trialRef = useRef<Set<string>>(new Set());
  // Bumped to re-read the list quietly (after an Unlock, or a reconnect that
  // may have missed events); the spinner shows only on a page's first load.
  const [reloadTick, setReloadTick] = useState(0);
  const loadedKeyRef = useRef("");

  // ── Refs hold the latest handlers so the (once-registered) socket
  //    listeners never read stale closures. ──────────────────────────────────
  const onUpdateRef = useRef<(p: DashboardStudentUpdate) => void>(() => {});
  const onJoinedRef = useRef<(p: DashboardStudentJoined) => void>(() => {});
  const onTabSwitchRef = useRef<(p: DashboardStudentTabSwitch) => void>(() => {});
  const onViolationRef = useRef<(p: DashboardStudentSecurityViolation) => void>(() => {});
  const onActivityRef = useRef<(e: ActivityEntry) => void>(() => {});
  const studentsRef = useRef<StudentProgress[]>([]);
  useEffect(() => { studentsRef.current = students; }, [students]);
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlert[]>([]);
  // One card per learner and kind, the newest on top, six at most.
  const pushAlert = useCallback((a: SecurityAlert) => {
    setSecurityAlerts(prev => [a, ...prev.filter(x => x.key !== a.key)].slice(0, 6));
  }, []);

  // Update ONLY the matching row (functional update keeps other rows' refs).
  const handleStudentUpdate = useCallback((p: DashboardStudentUpdate) => {
    setStudents(prev => {
      const idx = prev.findIndex(s => s.id === p.studentId);
      if (idx === -1) return prev;
      const patch: Partial<StudentProgress> = stripStudentId(p);
      // A timer reading (attempt started / resumed / ended) counts down from now.
      if ("remainingSeconds" in patch || "clockRunning" in patch) patch.timerAt = Date.now();
      // An open assignment editor repeats its presence every 25 s — skip the
      // re-render when the patch changes nothing.
      const row = prev[idx] as unknown as Record<string, unknown>;
      if (Object.entries(patch).every(([k, v]) => row[k] === v)) return prev;
      const next = prev.slice();
      next[idx] = { ...next[idx], ...patch };
      // A new attempt is under way: how the last one ended is over.
      if (patch.attemptStatus === "active") {
        next[idx].misuseEnd = null;
        next[idx].awaitingRetake = false;
      }
      return next;
    });
    // Online again, or the attempt ended: its Offline alert has gone stale.
    if (p.isOnline === true || (p.attemptStatus && p.attemptStatus !== "active")) {
      setSecurityAlerts(prev => prev.some(a => a.key === `${p.studentId}:net` && a.kind === "offline")
        ? prev.filter(a => !(a.key === `${p.studentId}:net` && a.kind === "offline"))
        : prev);
    }
  }, []);

  const handleStudentJoined = useCallback((p: DashboardStudentJoined) => {
    if (excludedRef.current.has(String(p.id))) return;
    setStudents(prev => {
      if (prev.some(s => s.id === p.id)) {
        // already present → merge instead of duplicating
        return prev.map(s => (s.id === p.id ? { ...s, ...p } : s));
      }
      // A trainer's list holds their batches only — a learner from another
      // batch starting the test must not appear in it.
      if (batchScopedRef.current) return prev;
      const isTrial = trialRef.current.has(String(p.id));
      if (!isTrial) setTotalStudents(t => t + 1);
      return [...prev, isTrial ? { ...p, isTrial: true } : p];
    });
  }, []);

  // A learner left the test tab: count it on their row (which flashes) and
  // raise an alert.
  const handleTabSwitch = useCallback((p: DashboardStudentTabSwitch) => {
    const row = studentsRef.current.find(s => s.id === p.studentId);
    // Not on this list (another trainer's batch, or left out): nothing to show.
    if (!row) return;
    setStudents(prev => {
      const idx = prev.findIndex(s => s.id === p.studentId);
      if (idx === -1) return prev;
      const next = prev.slice();
      next[idx] = {
        ...next[idx],
        tabSwitchCount: p.tabSwitchCount,
        tabSwitchLimit: p.tabSwitchLimit,
        lastTabSwitchAt: p.lastTabSwitchAt,
      };
      return next;
    });
    const limit = p.tabSwitchLimit;
    pushAlert({
      key: `${p.studentId}:tabSwitch`,
      studentId: p.studentId,
      studentName: row.studentName || "A learner",
      kind: "tabSwitch",
      how: p.away === "window" || p.away === "fullscreen" ? p.away : "tab",
      afterOffline: !!p.afterOffline,
      count: p.tabSwitchCount,
      limit,
      limitReached: limit != null && limit > 0 && p.tabSwitchCount >= limit,
      at: Date.now(),
    });
  }, [pushAlert]);

  // A learner tried what another security setting blocks, or failed a face
  // check: the same — their row's counts, and an alert.
  const handleViolation = useCallback((p: DashboardStudentSecurityViolation) => {
    const row = studentsRef.current.find(s => s.id === p.studentId);
    if (!row) return;
    setStudents(prev => {
      const idx = prev.findIndex(s => s.id === p.studentId);
      if (idx === -1) return prev;
      const next = prev.slice();
      next[idx] = {
        ...next[idx],
        securityViolations: p.securityViolations,
        lastViolationAt: p.lastViolationAt,
        lastViolationType: p.type,
      };
      return next;
    });
    pushAlert({
      key: `${p.studentId}:${p.type}`,
      studentId: p.studentId,
      studentName: row.studentName || "A learner",
      kind: p.type,
      count: p.count,
      limit: p.limit,
      limitReached: !!p.ended,
      at: Date.now(),
    });
  }, [pushAlert]);

  // The Activity log as it is written: a learner's test page went offline or
  // came back, or the test was opened on a second system. Tab switches and
  // the other security tries have their own events (above). Only what just
  // happened: entries sent late by a page that was offline are not alerts.
  const handleActivity = useCallback((e: ActivityEntry) => {
    if (!e || !e.studentId) return;
    const row = studentsRef.current.find(s => s.id === e.studentId);
    if (!row) return;
    const happenedAt = Date.parse(e.at);
    if (!Number.isFinite(happenedAt) || Date.now() - happenedAt > ALERT_FRESH_MS) return;
    const base = {
      studentId: e.studentId, studentName: row.studentName || "A learner",
      count: 1, limit: null, limitReached: false, at: Date.now(), happenedAt, ip: e.ip || undefined,
    };
    if (e.type === "connection_lost") {
      pushAlert({ ...base, key: `${e.studentId}:net`, kind: "offline" });
    } else if (e.type === "connection_back") {
      pushAlert({ ...base, key: `${e.studentId}:net`, kind: "online", seconds: e.seconds });
    } else if (e.type === "attempt_resumed") {
      // Reopened the test after it went offline (a reload, the system back
      // on): the Offline card turns into Back online.
      setSecurityAlerts(prev => prev.some(a => a.key === `${e.studentId}:net` && a.kind === "offline")
        ? [{ ...base, key: `${e.studentId}:net`, kind: "online" as const, seconds: e.seconds }, ...prev.filter(a => a.key !== `${e.studentId}:net`)]
        : prev);
    } else if (e.type === "blocked_other_system") {
      pushAlert({ ...base, key: `${e.studentId}:otherSystem`, kind: "otherSystem" });
    }
  }, [pushAlert]);

  const dismissSecurityAlert = useCallback((key: string) => {
    setSecurityAlerts(prev => prev.filter(a => a.key !== key));
  }, []);

  useEffect(() => { onUpdateRef.current = handleStudentUpdate; }, [handleStudentUpdate]);
  useEffect(() => { onJoinedRef.current = handleStudentJoined; }, [handleStudentJoined]);
  useEffect(() => { onTabSwitchRef.current = handleTabSwitch; }, [handleTabSwitch]);
  useEffect(() => { onViolationRef.current = handleViolation; }, [handleViolation]);
  useEffect(() => { onActivityRef.current = handleActivity; }, [handleActivity]);

  // ── Timer + Present refresh ───────────────────────────────────────────────
  // Every student's clock reading and "I've read the instructions" tick, read
  // again every 20 s and shortly after a learner opens or closes the test, so
  // a paused / resumed clock and a new tick show without a reload. A server
  // without the endpoint (older deploy) just leaves the rows as they are.
  const refreshTimers = useCallback(async () => {
    if (!assessmentId) return;
    try {
      const token =
        (typeof window !== "undefined" &&
          (getToken() || localStorage.getItem("token"))) || "";
      const qs = new URLSearchParams({ assessmentId });
      if (nodeId) qs.set("nodeId", nodeId);
      if (nodeType) qs.set("nodeType", nodeType);
      if (tabType) qs.set("category", tabType);
      const res = await fetch(`${API_URL}/api/assessment/live-dashboard/timers?${qs.toString()}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      });
      if (!res.ok) return;
      const data = await res.json();
      const at = Date.now();
      const byId = new Map<string, any>(
        (Array.isArray(data?.students) ? data.students : []).map((r: any) => [String(r.studentId), r]),
      );
      setStudents(prev => prev.map(s => {
        const r = byId.get(s.id);
        return {
          ...s,
          acknowledgedAt: r?.acknowledgedAt ?? null,
          startedAt: r?.startedAt ?? null,
          timeLimitSeconds: r?.timeLimitSeconds ?? null,
          remainingSeconds: r?.remainingSeconds ?? null,
          elapsedSeconds: r?.elapsedSeconds ?? null,
          clockRunning: !!r?.clockRunning,
          endedAt: r?.endedAt ?? null,
          timerAt: at,
        };
      }));
    } catch { /* next round */ }
  }, [assessmentId, nodeId, nodeType, tabType]);
  const refreshTimersRef = useRef(refreshTimers);
  useEffect(() => { refreshTimersRef.current = refreshTimers; }, [refreshTimers]);

  const timerRefreshPending = useRef<number | null>(null);
  const scheduleTimerRefresh = useCallback(() => {
    if (typeof window === "undefined" || timerRefreshPending.current) return;
    timerRefreshPending.current = window.setTimeout(() => {
      timerRefreshPending.current = null;
      void refreshTimersRef.current();
    }, 1500);
  }, []);
  useEffect(() => () => {
    if (timerRefreshPending.current) window.clearTimeout(timerRefreshPending.current);
  }, []);

  useEffect(() => {
    if (!assessmentId || isLoading) return;
    const id = window.setInterval(() => { void refreshTimersRef.current(); }, 20000);
    return () => window.clearInterval(id);
  }, [assessmentId, isLoading]);

  // ── Initial fetch (seeded from persisted answers on the server) ───────────
  useEffect(() => {
    if (!assessmentId) return;
    let cancelled = false;

    const loadKey = [assessmentId, courseId, nodeId, nodeType, tabType].join("|");
    const quiet = loadedKeyRef.current === loadKey;
    (async () => {
      if (!quiet) setIsLoading(true);
      setError(null);
      try {
        const token =
          (typeof window !== "undefined" &&
            (getToken() || localStorage.getItem("token"))) || "";
        const qs = new URLSearchParams({ assessmentId });
        if (courseId) qs.set("courseId", courseId);
        if (nodeId) qs.set("nodeId", nodeId);
        if (nodeType) qs.set("nodeType", nodeType);
        if (tabType) qs.set("category", tabType);
        // Trial participants listed too, marked `isTrial` (see SessionDetail).
        qs.set("withTrial", "1");

        const res = await fetch(`${API_URL}/api/assessment/live-dashboard?${qs.toString()}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        });
        if (!res.ok) throw new Error(`Failed to load dashboard (${res.status})`);
        const data: LiveDashboardResponse = await res.json();
        if (cancelled) return;
        batchScopedRef.current = !!data.batchScoped;
        excludedRef.current = new Set((data.excludedIds || []).map(String));
        trialRef.current = new Set((data.trialIds || []).map(String));
        setBatchScoped(!!data.batchScoped);
        // The timer fields were read just now — the countdown runs from here.
        const receivedAt = Date.now();
        setStudents((data.students || []).map(s => ({ ...s, timerAt: receivedAt })));
        setTotalStudents(data.totalStudents ?? (data.students?.length || 0));
        setAssessmentName(data.assessmentName || "");
        setCourseName(data.courseName || "");
        setStartDate(data.startDate || null);
        setEndDate(data.endDate || null);
        loadedKeyRef.current = loadKey;
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? "Failed to load dashboard");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [assessmentId, courseId, nodeId, nodeType, tabType, reloadTick]);

  // ── Socket: join room, register listeners once, leave + cleanup on unmount ─
  useEffect(() => {
    if (!assessmentId) return;
    const socket = getSocket();

    // A learner opening or leaving the test → read the clocks again soon.
    const updateListener = (p: DashboardStudentUpdate) => {
      onUpdateRef.current(p);
      // Just terminated: the row turns at once, and the re-read adds how
      // (tab, other app, fullscreen), which only the server's log knows.
      if (p.misuseEnd) reload();
      const q = p as unknown as Record<string, unknown>;
      if (q.inProgress === false || q.isOnline === false) scheduleTimerRefresh();
    };
    const joinedListener = (p: DashboardStudentJoined) => {
      onJoinedRef.current(p);
      scheduleTimerRefresh();
    };
    const tabSwitchListener = (p: DashboardStudentTabSwitch) => onTabSwitchRef.current(p);
    const violationListener = (p: DashboardStudentSecurityViolation) => onViolationRef.current(p);

    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    const reload = () => {
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => setReloadTick(t => t + 1), 800);
    };
    // Back after a drop: events sent meanwhile were missed, so re-read.
    let dropped = false;
    const onDisconnect = () => { dropped = true; };
    const join = () => {
      socket.emit("teacher:join_dashboard", { assessmentId });
      if (dropped) { dropped = false; reload(); }
    };

    // join now (and again after any reconnect)
    join();
    socket.on("connect", join);
    socket.on("disconnect", onDisconnect);
    socket.on("dashboard:student_update", updateListener);
    socket.on("dashboard:student_joined", joinedListener);
    socket.on("dashboard:student_tab_switch", tabSwitchListener);
    socket.on("dashboard:student_security_violation", violationListener);
    const activityListener = (e: ActivityEntry) => onActivityRef.current(e);
    socket.on("dashboard:activity", activityListener);
    // A trainer unlocked a student (retest.js): their row starts over.
    socket.on("dashboard:student_reset", reload);

    return () => {
      clearTimeout(reloadTimer);
      socket.emit("teacher:leave_dashboard", { assessmentId });
      socket.off("connect", join);
      socket.off("disconnect", onDisconnect);
      socket.off("dashboard:student_update", updateListener);
      socket.off("dashboard:student_joined", joinedListener);
      socket.off("dashboard:student_tab_switch", tabSwitchListener);
      socket.off("dashboard:student_security_violation", violationListener);
      socket.off("dashboard:activity", activityListener);
      socket.off("dashboard:student_reset", reload);
    };
  }, [assessmentId, scheduleTimerRefresh]);

  return {
    students, totalStudents, assessmentName, courseName, startDate, endDate, isLoading, error, batchScoped,
    securityAlerts, dismissSecurityAlert,
  };
}

function stripStudentId(p: DashboardStudentUpdate): Partial<StudentProgress> {
  const { studentId, ...rest } = p;
  return rest;
}
