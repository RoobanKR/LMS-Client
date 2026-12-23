"use client";

// Manage Users — proctor view for a single You_Do assessment.
//
// The LOOK is a mirror of User Management (/lms/pages/usermanagement):
// PageHeader-style title with the test-wide actions on the right (Reports ·
// Message All · Live Screens), the segmented tab strip, the shared
// OverviewTiles count tiles (Total / Not started / In progress / Completed —
// each tile is the Status filter), the compact `h-8` search toolbar with a
// Batch dropdown, the same table metrics (h-9 header on bg-canvas, sticky
// header, hover fill), StatusPill for status, and the shared TableFooter. Nothing about the underlying flow changed —
// this remains the retest / live-controls surface it was: Reports, Message
// All, Live Screens, per-row Check Answer / Send Message / Unlock, and a
// second "Request List" tab for retest requests.
//
// The bespoke look this file used to carry (its own `T` token table with
// indigo `#6366f1` renamed as "blue", per-row hex badges, custom spinner
// rings, per-row custom button pills, no pagination) is gone. Ordinary hover
// buttons no longer carry a colour prop; only genuinely-semantic entries
// (Unlock = destructive-adjacent = danger red) keep one.

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSectionHref } from "@/lib/sectionRoute";
import ReactDOM from "react-dom";
import { toast } from "react-hot-toast";
import { motion } from "framer-motion";
import {
  ArrowLeft, Users, ClipboardList, MoreVertical, Lock, X, AlertTriangle,
  Search, RefreshCw, Send, MonitorPlay, ClipboardCheck,
  MessageSquare, Info, Loader2, FileText, RotateCcw, SearchX,
  ChevronDown, Layers, CircleCheck, CircleDashed, Timer, CalendarClock,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuLabel,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { OverviewTiles, type OverviewTile } from "@/app/lms/shared/listing/OverviewTiles";
import { retestApi, type RetestRequestRecord, type EnrolledStudent } from "@/app/lms/pages/courses/coursesdetailedview/api/retest";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { exerciseApi } from "@/app/lms/pages/courses/api/exercise";
import { getSocket } from "@/apiServices/socketClient";
import { EmptyState, StatusPill, pageEnter } from "@/app/lms/shared/ui";
import type { StatusPillTone } from "@/app/lms/shared/ui/StatusPill";
import TableFooter from "@/app/lms/shared/listing/TableFooter";
import { UserAvatar } from "@/app/lms/pages/usermanagement/components/UserAvatar";
import { Loading } from "@/components/loading-ui/loading";
import { useHasPassed } from "@/app/lms/pages/courses/liveDashboard/hooks/useHasPassed";
import {
  applyLiveEvent, closedByTime, nextFlip, rowStatus,
  type LiveEvent, type RowStatus,
} from "./attemptStatus";
import {
  BODY_CELL, HEAD_CELL, RetestRequestsTable, UnlockModal, type UnlockTarget,
} from "./RetestControls";
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink";

// ─── Helpers ──────────────────────────────────────────────────────────────────
// Row status (./attemptStatus) → StatusPill tone + label.
const STATUS_PILL: Record<RowStatus, { tone: StatusPillTone; label: string }> = {
  completed:   { tone: "success", label: "Completed" },
  in_progress: { tone: "info",    label: "In Progress" },
  not_started: { tone: "neutral", label: "Not Started" },
};

// The count tiles above the list — the same OverviewTiles Client Management,
// Feedback and Attendance carry. Each tile is the Status filter.
const STATUS_TILES: Omit<OverviewTile<"all" | RowStatus>, "value">[] = [
  { key: "all",         label: "Total students", icon: Users,        chip: "bg-brand-wash text-brand-strong",  tint: "#fff4e9", tintOn: "#ffe7d2", ring: "#c2540f" },
  { key: "not_started", label: "Not started",    icon: CircleDashed, chip: "bg-ink-100 text-subtle",           tint: "#f3f4f6", tintOn: "#e5e7eb", ring: "#6b7280" },
  { key: "in_progress", label: "In progress",    icon: Timer,        chip: "bg-blue-50 text-blue-600",         tint: "#edf5ff", tintOn: "#dbeafe", ring: "#2563eb" },
  { key: "completed",   label: "Completed",      icon: CircleCheck,  chip: "bg-emerald-50 text-emerald-600",   tint: "#e6f7f0", tintOn: "#d0efe2", ring: "#059669" },
];

// "11 Dec, 02:30 pm" — the unlock-window note under a row's status.
const formatShort = (d?: string | null): string => {
  if (!d) return "";
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return "";
  return t.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true });
};

// ─── Row actions menu ─────────────────────────────────────────────────────────
// Kebab menu opened from a row. Portal so it isn't clipped by the table's
// overflow container. Reads as a plain neutral menu — every item inherits
// text-body / text-heading on hover; only Unlock keeps a red tint because
// it clears the student's saved answers.
interface UsersRowMenuProps {
  canCheck: boolean;
  onCheckAnswer: () => void;
  onSendMessage: () => void;
  onUnlock: () => void;
}
const UsersRowMenu: React.FC<UsersRowMenuProps> = ({ canCheck, onCheckAnswer, onSendMessage, onUnlock }) => {
  const [open, setOpen] = useState(false);
  const btnRef = React.useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const el = btnRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setPos({ top: r.bottom + 6, right: window.innerWidth - r.right });
    };
    update();
    const close = (e: MouseEvent) => {
      const t = e.target as Element;
      if (btnRef.current && !btnRef.current.contains(t) && !t.closest?.(".users-row-menu")) setOpen(false);
    };
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    document.addEventListener("mousedown", close);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      document.removeEventListener("mousedown", close);
    };
  }, [open]);

  const itemCls = "flex items-center gap-2 w-full px-2.5 py-2 text-sm font-medium rounded-chip transition-colors duration-150 text-body hover:bg-row-hover hover:text-heading";
  const dangerCls = "flex items-center gap-2 w-full px-2.5 py-2 text-sm font-medium rounded-chip transition-colors duration-150 text-danger-700 hover:bg-danger-50";

  return (
    <>
      <button
        ref={btnRef}
        onClick={() => setOpen(o => !o)}
        aria-label="Row actions"
        className={`inline-flex items-center justify-center size-7 rounded-control text-subtle hover:bg-row-hover hover:text-heading transition-colors duration-150 ${open ? "bg-row-hover text-heading" : ""}`}
      >
        <MoreVertical size={15} />
      </button>
      {open && pos && typeof document !== "undefined" && ReactDOM.createPortal(
        <div
          className="users-row-menu bg-surface border border-hairline-strong rounded-tile shadow-lg p-1.5"
          style={{ position: "fixed", top: pos.top, right: pos.right, zIndex: 100000, minWidth: 200 }}
        >
          {canCheck && (
            <button onClick={() => { setOpen(false); onCheckAnswer(); }} className={itemCls}>
              <ClipboardCheck size={14} className="text-subtle" /> Check Answer
            </button>
          )}
          <button onClick={() => { setOpen(false); onSendMessage(); }} className={itemCls}>
            <MessageSquare size={14} className="text-subtle" /> Send Message
          </button>
          {canCheck && <div className="my-1 h-px bg-hairline" />}
          <button onClick={() => { setOpen(false); onUnlock(); }} className={dangerCls}>
            <Lock size={14} /> Unlock Assessment
          </button>
        </div>,
        document.body
      )}
    </>
  );
};

// ─── Socket helper — mirrors liveDashboard's emitWithAck exactly ──────────────
function emitWithAck(event: string, payload: Record<string, any>) {
  return new Promise<{ ok: boolean; error?: string }>((resolve) => {
    let settled = false;
    const done = (r: { ok: boolean; error?: string }) => {
      if (!settled) { settled = true; resolve(r); }
    };
    try {
      getSocket().emit(event, payload, (resp: any) =>
        done(resp?.ok ? { ok: true } : { ok: false, error: resp?.error || "Failed to send" }),
      );
    } catch {
      done({ ok: false, error: "Connection error" });
    }
    setTimeout(() => done({ ok: false, error: "Timed out — check your connection." }), 10000);
  });
}

// ─── Status filter options ────────────────────────────────────────────────────
// The same three statuses the table shows (./attemptStatus).
// Set from the count tiles above the list.
type StatusFilterValue = "all" | RowStatus;

// Batch filter value for students who are on no batch of the course.
const NO_BATCH = "__no_batch__";

// Toolbar controls — the h-8 / text-xs metrics of User Management's toolbar.
const TOOL_BTN =
  "inline-flex items-center gap-1.5 h-8 px-2.5 rounded-control border border-hairline-strong bg-surface text-xs font-medium text-body hover:bg-row-hover hover:text-heading transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25";
// A control with a filter set reads as on, like User Management's Filter.
const TOOL_BTN_ON =
  "inline-flex items-center gap-1.5 h-8 px-2.5 rounded-control border border-brand bg-brand-wash text-xs font-medium text-brand-strong transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25";
// Header actions — PageHeader's h-9 buttons.
const HEAD_BTN =
  "inline-flex items-center gap-1.5 h-9 px-3 rounded-control border border-hairline-strong bg-surface text-sm font-medium text-body shadow-xs hover:bg-row-hover hover:text-heading transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25";

// The Live Dashboard's socket events that can move a row (see the effect in
// ManageUsersInner). `dashboard:student_reset` comes from Unlock.
type StudentUpdateEvent = LiveEvent & { studentId?: string };
type StudentJoinedEvent = LiveEvent & { id?: string };

// One empty list for "not loaded yet", so memos keyed on it stay put.
const NO_STUDENTS: EnrolledStudent[] = [];
const NO_REQUESTS: RetestRequestRecord[] = [];

// setTimeout fires at once past ~24.8 days; a far-off flip is re-checked hourly.
const MAX_WAIT_MS = 60 * 60 * 1000;

// Fixed page size — matches User Management + the student Feedback list, so
// every listing surface in the app paginates at the same rhythm.
const PAGE_SIZE = 10;

// ─── Shared column widths (Users List table) ─────────────────────────────────
// `table-layout: fixed`, percentages sum to 100. Same shape as User
// Management's UsersTable: checkbox column dropped (no bulk actions here),
// Actions column matches the same 8% kebab slot. Status sits left, next to
// the student, so a row reads in one sweep.
const USERS_COL = {
  user:    "w-[30%] pl-4 sm:pl-5 pr-3 text-left",
  email:   "w-[28%] px-3 text-left",
  batch:   "w-[16%] px-3 text-left",
  status:  "w-[18%] px-3 text-left whitespace-nowrap",
  actions: "w-[8%]  pl-2 pr-4 sm:pr-5 text-right",
};

// ─── Main inner component ─────────────────────────────────────────────────────
function ManageUsersInner() {
  const router = useRouter();
  // Reports / Check Answer stay in whichever section the user came in through
  // (Courses or Course Structure) — both mount this same component.
  const sectionHref = useSectionHref();
  const sp = useSearchParams();
  const courseId = sp.get("courseId") || "";
  const exerciseId = sp.get("exerciseId") || "";
  const assessmentName = sp.get("assessmentName") || "Assessment";
  const subcategory = sp.get("subcategory") || "";
  // Context params — populated by the Assessment card's Manage Users nav so
  // the header buttons (Live Screens) and per-row Check Answer button can
  // deep-link into liveScreens / reviewSubmission with the right breadcrumb
  // trail.
  const nodeId = sp.get("nodeId") || "";
  const nodeType = sp.get("nodeType") || "";
  const moduleName = sp.get("moduleName") || "";
  const submoduleName = sp.get("submoduleName") || "";
  const topicName = sp.get("topicName") || "";
  const subtopicName = sp.get("subtopicName") || "";
  const tabType = sp.get("tabType") || "You_Do";
  // liveDashboard treats `assessmentId` and `exerciseId` as interchangeable;
  // we do the same, preferring an explicit assessmentId when supplied.
  const assessmentId = sp.get("assessmentId") || exerciseId;

  const [tab, setTab] = useState<"users" | "requests">(
    sp.get("tab") === "requests" ? "requests" : "users"
  );
  // Students + requests live in React Query so their cache survives an
  // unmount / remount (navigating away and back used to blank both lists
  // and re-fetch, per the admin-routes loading-issue pass). Same
  // (courseId, exerciseId) → same cache key → instant paint on revisit.
  const queryClient = useQueryClient();
  const studentsKey = ["manageUsers", "students", courseId || "", exerciseId || ""] as const;
  const requestsKey = ["manageUsers", "requests", courseId || "", exerciseId || ""] as const;
  const studentsQuery = useQuery<EnrolledStudent[], Error>({
    queryKey: studentsKey,
    queryFn: async () => {
      const res = await retestApi.getEnrolledStudents(courseId!, exerciseId!);
      return (res?.data?.students || res?.students || res?.data || []) as EnrolledStudent[];
    },
    enabled: !!(courseId && exerciseId),
    // Background revisits paint from cache instantly; a stale-fetch runs
    // silently after 60s. 10 min gcTime keeps the cache alive through
    // brief detours (Dashboard, Reports, etc.).
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const requestsQuery = useQuery<RetestRequestRecord[], Error>({
    queryKey: requestsKey,
    queryFn: async () => {
      const res = await retestApi.getRequests(courseId!, exerciseId!);
      return (res?.data || []) as RetestRequestRecord[];
    },
    enabled: !!(courseId && exerciseId),
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const students = studentsQuery.data ?? NO_STUDENTS;
  const requests = requestsQuery.data ?? NO_REQUESTS;
  // Only show the loader on the FIRST fetch (no data yet). Background
  // refetches keep the previous rows on screen — no spinner flicker.
  const loadingStudents = studentsQuery.isPending;
  const loadingRequests = requestsQuery.isPending;
  const error = studentsQuery.error?.message ?? null;

  // Toolbar state — search plus the always-shown Status and Batch dropdowns
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>("all");
  // "all", a batch name, or NO_BATCH for students on no batch of the course.
  const [batchFilter, setBatchFilter] = useState<string>("all");
  const [currentPage, setCurrentPage] = useState(1);

  // Message-a-student modal target (null = closed). Broadcast modal open flag.
  const [messageStudent, setMessageStudent] = useState<EnrolledStudent | null>(null);
  const [broadcastOpen, setBroadcastOpen] = useState(false);

  const [unlockTarget, setUnlockTarget] = useState<UnlockTarget | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  // Whether the assessment is still within its own schedule. If it has ended,
  // the coordinator sets a per-student retest window on unlock; if still open,
  // unlocking is a plain reset (student retakes within the current window).
  // `endMs` undefined = not read yet, null = no end date (always open). The
  // flag flips at the end time on an open page, not only on load.
  const [endMs, setEndMs] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    if (!exerciseId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await exerciseApi.getExerciseById(exerciseId);
        const ex = res?.data?.exercise || res?.exercise || res?.data;
        const t = ex?.availabilityPeriod?.endDate ? new Date(ex.availabilityPeriod.endDate).getTime() : NaN;
        if (!cancelled) setEndMs(Number.isFinite(t) ? t : null);
      } catch {
        if (!cancelled) setEndMs(undefined);
      }
    })();
    return () => { cancelled = true; };
  }, [exerciseId]);
  const assessmentEnded = useHasPassed(endMs ?? null);
  const assessmentActive: boolean | null = endMs === undefined ? null : !assessmentEnded;

  // ── Live: the Live Dashboard's socket room for this test ──────────────────
  // Start, answers, submit, leaving and the timer all broadcast there; Unlock
  // and new retest requests too. Each event patches the row at once; the ones
  // that change more than presence (Start, submit, unlock) also re-read the
  // list a moment later so marks and answers catch up.
  const roomId = assessmentId || exerciseId;
  useEffect(() => {
    if (!roomId || !courseId || !exerciseId) return;
    const socket = getSocket();
    const key = ["manageUsers", "students", courseId, exerciseId];
    const reqKey = ["manageUsers", "requests", courseId, exerciseId];
    let studentsTimer: ReturnType<typeof setTimeout> | undefined;
    let requestsTimer: ReturnType<typeof setTimeout> | undefined;
    const reloadStudents = () => {
      clearTimeout(studentsTimer);
      studentsTimer = setTimeout(() => queryClient.invalidateQueries({ queryKey: key }), 1500);
    };
    const reloadRequests = () => {
      clearTimeout(requestsTimer);
      requestsTimer = setTimeout(() => queryClient.invalidateQueries({ queryKey: reqKey }), 800);
    };
    const patch = (studentId: string | undefined, p: LiveEvent, joined: boolean) => {
      if (!studentId) return;
      queryClient.setQueryData<EnrolledStudent[]>(key, (old) => old?.map((s) =>
        String(s._id) === String(studentId) && s.attempt
          ? { ...s, attempt: applyLiveEvent(s.attempt, p, joined) }
          : s));
    };
    const onUpdate = (p: StudentUpdateEvent) => {
      patch(p?.studentId, p || {}, false);
      if (p?.submitted || p?.attemptStatus === "submitted" || p?.attemptStatus === "terminated") reloadStudents();
    };
    const onJoined = (p: StudentJoinedEvent) => {
      patch(p?.id, p || {}, true);
      reloadStudents();
    };
    const onReset = () => { reloadStudents(); reloadRequests(); };
    const join = () => socket.emit("teacher:join_dashboard", { assessmentId: roomId });
    // After a reconnect, catch up on anything missed while offline.
    const rejoin = () => { join(); reloadStudents(); reloadRequests(); };

    join();
    socket.on("connect", rejoin);
    socket.on("dashboard:student_update", onUpdate);
    socket.on("dashboard:student_joined", onJoined);
    socket.on("dashboard:student_reset", onReset);
    socket.on("dashboard:retest_request", reloadRequests);
    return () => {
      clearTimeout(studentsTimer);
      clearTimeout(requestsTimer);
      socket.emit("teacher:leave_dashboard", { assessmentId: roomId });
      socket.off("connect", rejoin);
      socket.off("dashboard:student_update", onUpdate);
      socket.off("dashboard:student_joined", onJoined);
      socket.off("dashboard:student_reset", onReset);
      socket.off("dashboard:retest_request", reloadRequests);
    };
  }, [roomId, courseId, exerciseId, queryClient]);

  // ── Clock: re-render when the next started attempt's window closes ────────
  const [tick, setTick] = useState(() => Date.now());
  const flipAt = useMemo(() => nextFlip(students, tick), [students, tick]);
  useEffect(() => {
    if (flipAt == null) return;
    const wait = Math.min(Math.max(flipAt - Date.now() + 250, 0), MAX_WAIT_MS);
    const t = setTimeout(() => setTick(Date.now()), wait);
    return () => clearTimeout(t);
  }, [flipAt, tick]);
  // Each row's status, read with the time of this render.
  const statusOf = useMemo(() => {
    const now = Math.max(tick, Date.now());
    const map = new Map<string, { status: RowStatus; closed: boolean }>();
    for (const s of students) map.set(s._id, { status: rowStatus(s, now), closed: closedByTime(s, now) });
    return map;
  }, [students, tick]);

  // Explicit refresh — used by the toolbar Refresh button and after
  // Unlock. Invalidates the two RQ caches so any concurrent viewer of
  // the same (courseId, exerciseId) also re-syncs, then re-fires the
  // fetch. `refetchStudents` / `refetchRequests` names are kept so the
  // existing call sites (toolbar Refresh, error retry, post-Unlock)
  // read the same way — only the mechanism changed.
  const fetchStudents = useCallback(async () => {
    if (!courseId || !exerciseId) return;
    await studentsQuery.refetch();
  }, [courseId, exerciseId, studentsQuery]);

  const fetchRequests = useCallback(async () => {
    if (!courseId || !exerciseId) return;
    try {
      await requestsQuery.refetch();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to load requests");
    }
  }, [courseId, exerciseId, requestsQuery]);

  const handleUnlock = async (startISO?: string, endISO?: string) => {
    if (!unlockTarget) return;
    setUnlocking(true);
    try {
      await retestApi.unlock({
        targetUserId: unlockTarget.studentId,
        courseId,
        exerciseId: unlockTarget.exerciseId || exerciseId,
        subcategory: unlockTarget.subcategory || subcategory,
        category: "You_Do",
        exerciseName: unlockTarget.exerciseName || assessmentName,
        retestStart: startISO || undefined,
        retestEnd: endISO || undefined,
        requestId: unlockTarget.requestId,
        nodeId: nodeId || undefined,
      });
      toast.success(`Assessment unlocked for ${unlockTarget.name}`);
      setUnlockTarget(null);
      await Promise.all([fetchStudents(), fetchRequests()]);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to unlock assessment");
    } finally {
      setUnlocking(false);
    }
  };

  // Batch + search first: the count tiles count this set, so they always
  // say how the picked batch is doing. Then the Status tile narrows it.
  const scopedStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = students;
    if (batchFilter !== "all") {
      rows = rows.filter(s => batchFilter === NO_BATCH
        ? !(s.batches || []).length
        : (s.batches || []).includes(batchFilter));
    }
    if (q) {
      rows = rows.filter(s =>
        (s.name || "").toLowerCase().includes(q) || (s.email || "").toLowerCase().includes(q)
      );
    }
    return rows;
  }, [students, search, batchFilter]);

  const statusCounts = useMemo(() => {
    const c: Record<StatusFilterValue, number> = { all: scopedStudents.length, not_started: 0, in_progress: 0, completed: 0 };
    for (const s of scopedStudents) {
      const st = statusOf.get(s._id)?.status;
      if (st) c[st] += 1;
    }
    return c;
  }, [scopedStudents, statusOf]);

  const filteredStudents = useMemo(
    () => statusFilter === "all"
      ? scopedStudents
      : scopedStudents.filter(s => statusOf.get(s._id)?.status === statusFilter),
    [scopedStudents, statusFilter, statusOf],
  );

  // The Request List's search box filters it too (name, email or message).
  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter(r =>
      [r.studentName, r.studentEmail, r.message].some(v => String(v || "").toLowerCase().includes(q))
    );
  }, [requests, search]);

  // ── Pagination (client-side; enrolment lists are small) ──
  const totalFiltered = filteredStudents.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const rangeStart = totalFiltered === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, totalFiltered);
  const pageStudents = useMemo(
    () => filteredStudents.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredStudents, safePage],
  );
  useEffect(() => { setCurrentPage(1); }, [search, statusFilter, batchFilter, tab]);
  useEffect(() => { setCurrentPage(p => Math.min(p, totalPages)); }, [totalPages]);

  const pendingCount = useMemo(() => requests.filter(r => r.status === "Pending").length, [requests]);

  // The batches on this list (a trainer's list holds only their own), A→Z
  // with numbers in order ("Batch 2" before "Batch 10"), plus "No batch"
  // when some students are on none.
  const batchOptions = useMemo(() => {
    const names = new Set<string>();
    let unbatched = false;
    for (const s of students) {
      if (!(s.batches || []).length) unbatched = true;
      for (const b of s.batches || []) names.add(b);
    }
    const list = [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
    const opts = list.map(b => ({ value: b, label: b }));
    if (list.length && unbatched) opts.push({ value: NO_BATCH, label: "No batch" });
    return opts;
  }, [students]);
  // A batch that has left the list (e.g. after a refetch) falls back to all.
  useEffect(() => {
    if (batchFilter !== "all" && !batchOptions.some(o => o.value === batchFilter)) setBatchFilter("all");
  }, [batchFilter, batchOptions]);

  const activeFilterCount = (statusFilter === "all" ? 0 : 1) + (batchFilter === "all" ? 0 : 1);
  const hasActiveFilters = activeFilterCount > 0 || !!search.trim();
  const resetFilters = () => { setStatusFilter("all"); setBatchFilter("all"); };
  const clearAllFilters = () => { resetFilters(); setSearch(""); };

  // ─── Header actions (Message All / Live Screens / Reports) + Check Answer ──
  const buildDashboardParams = useCallback(() => {
    const q = new URLSearchParams();
    if (assessmentId) { q.set("assessmentId", assessmentId); q.set("exerciseId", assessmentId); }
    if (courseId) q.set("courseId", courseId);
    if (nodeId) q.set("nodeId", nodeId);
    if (nodeType) q.set("nodeType", nodeType);
    if (moduleName) q.set("moduleName", moduleName);
    if (submoduleName) q.set("submoduleName", submoduleName);
    if (topicName) q.set("topicName", topicName);
    if (subtopicName) q.set("subtopicName", subtopicName);
    if (tabType) q.set("tabType", tabType);
    if (subcategory) q.set("subcategory", subcategory);
    return q;
  }, [
    assessmentId, courseId, nodeId, nodeType, moduleName, submoduleName,
    topicName, subtopicName, tabType, subcategory,
  ]);

  const openLiveScreens = useCallback(() => {
    const q = buildDashboardParams();
    router.push(`/lms/pages/courses/liveScreens?${q.toString()}`);
  }, [buildDashboardParams, router]);

  const openReports = useCallback(() => {
    const q = buildDashboardParams();
    router.push(`${sectionHref("manageUsers/reports")}?${q.toString()}`);
  }, [buildDashboardParams, router, sectionHref]);

  const handleCheckAnswers = useCallback((studentId: string) => {
    if (!assessmentId || !studentId) return;
    const q = buildDashboardParams();
    q.set("studentId", studentId);
    q.set("returnTo", "manageUsers");
    router.push(`${sectionHref("reviewSubmission")}?${q.toString()}`);
  }, [assessmentId, buildDashboardParams, router, sectionHref]);

  const sendIndividual = useCallback(
    (text: string) => emitWithAck("proctor:send_message", {
      assessmentId, studentId: messageStudent?._id, message: text,
    }),
    [assessmentId, messageStudent],
  );
  const sendBroadcast = useCallback(
    (text: string) => emitWithAck("proctor:broadcast_message", { assessmentId, message: text }),
    [assessmentId],
  );

  // ── Empty state — same three-way (error / filtered / no data) that User
  //    Management's UsersTable emptyState uses. ────────────────────────────
  const usersEmpty =
    error ? (
      <EmptyState
        icon={AlertTriangle}
        title="Couldn't load students"
        message={error}
        secondaryAction={
          <button
            type="button"
            onClick={fetchStudents}
            className="h-9 px-3.5 rounded-control border border-hairline-strong bg-surface text-sm font-medium text-body hover:bg-row-hover hover:text-heading transition-colors duration-150"
          >
            Try again
          </button>
        }
      />
    ) : hasActiveFilters ? (
      <EmptyState
        icon={SearchX}
        title="No students match your filters"
        message="Try a different search, or clear the filters to see everyone."
        secondaryAction={
          <button
            type="button"
            onClick={clearAllFilters}
            className="h-9 px-3.5 rounded-control border border-hairline-strong bg-surface text-sm font-medium text-body hover:bg-row-hover hover:text-heading transition-colors duration-150"
          >
            Clear filters
          </button>
        }
      />
    ) : (
      <EmptyState
        icon={Users}
        title="No enrolled students yet"
        message="Students enrolled in this course will appear here once they're added."
      />
    );

  return (
    <motion.div
      variants={pageEnter}
      initial="hidden"
      animate="visible"
      className="min-h-screen bg-surface-sunken"
    >
      <div className="px-4 sm:px-6 md:px-8 pt-3 pb-6">

        {/* Header — PageHeader's layout: back link as the eyebrow, title and
            the test's name on the left, the test-wide actions on the right. */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => router.back()}
              className="inline-flex items-center gap-1.5 text-2xs font-medium uppercase tracking-wider text-faint hover:text-heading transition-colors duration-150"
            >
              <ArrowLeft size={12} /> Assessments
            </button>
            <h1 className="mt-1.5 text-xl sm:text-2xl font-semibold text-heading tracking-[-0.01em]">
              Manage Users
            </h1>
            <div className="mt-0.5 flex items-center gap-2 flex-wrap min-w-0">
              <p className="text-sm text-subtle truncate max-w-full" title={assessmentName}>{assessmentName}</p>
              {endMs != null && (
                <StatusPill tone={assessmentEnded ? "neutral" : "success"} dot={!assessmentEnded} className="h-[22px] px-2 text-[11px]">
                  <CalendarClock size={11} className="shrink-0" />
                  <span className="truncate">
                    {assessmentEnded ? `Ended ${formatShort(new Date(endMs).toISOString())}` : `Open until ${formatShort(new Date(endMs).toISOString())}`}
                  </span>
                </StatusPill>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap max-w-full">
            <button type="button" onClick={openReports} className={HEAD_BTN}>
              <FileText size={15} />
              <span className="hidden sm:inline">Reports</span>
            </button>
            <button type="button" onClick={() => setBroadcastOpen(true)} className={HEAD_BTN}>
              <Send size={15} />
              <span className="hidden sm:inline">Message All</span>
            </button>
            <span className="hidden sm:inline-block h-6 w-px bg-hairline-strong mx-0.5" aria-hidden />
            <motion.button
              type="button"
              onClick={openLiveScreens}
              whileTap={{ scale: 0.98 }}
              className="inline-flex items-center gap-2 h-9 px-3.5 rounded-control bg-brand-strong text-white text-sm font-semibold shadow-xs hover:bg-brand-800 transition-colors duration-150 ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:ring-offset-2"
            >
              <MonitorPlay size={15} />
              <span className="hidden sm:inline">Live Screens</span>
            </motion.button>
          </div>
        </div>

        {/* Tabs — User Management's segmented strip. */}
        <div
          role="tablist"
          aria-label="Manage Users sections"
          className="mt-4 inline-flex h-9 w-fit max-w-full items-center gap-1 rounded-tile bg-ink-100 p-[3px] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {([
            { key: "users",    label: "Users List",   icon: <Users size={15} className="shrink-0" /> },
            { key: "requests", label: "Request List", icon: <ClipboardList size={15} className="shrink-0" /> },
          ] as const).map(t => {
            const active = tab === t.key;
            const count = t.key === "users" ? (loadingStudents ? null : students.length) : (pendingCount || null);
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.key)}
                className={`inline-flex h-full items-center gap-2 whitespace-nowrap rounded-chip px-3.5 text-sm font-bold tracking-tight transition-[color,background,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 ${
                  active
                    ? "bg-brand-wash text-brand-strong shadow-xs"
                    : "text-subtle hover:bg-row-hover hover:text-heading"
                }`}
              >
                {t.icon}{t.label}
                {count != null && (
                  <span
                    className={`inline-flex items-center justify-center min-w-[20px] h-[18px] px-1.5 rounded-full text-2xs font-semibold tabular-nums ${
                      t.key === "requests"
                        ? "bg-warn-50 text-warn-700 ring-1 ring-inset ring-warn-500/25"
                        : active ? "bg-white/80 text-brand-strong" : "bg-surface text-subtle"
                    }`}
                    title={t.key === "requests" ? `${count} pending` : undefined}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Count tiles — each one is the Status filter for the list below. */}
        {tab === "users" && (
          <div className="mt-4">
            <OverviewTiles<StatusFilterValue>
              ariaLabel="Students by status"
              allKey="all"
              active={statusFilter}
              onSelect={setStatusFilter}
              tiles={STATUS_TILES.map(t => ({ ...t, value: loadingStudents ? undefined : statusCounts[t.key] }))}
            />
          </div>
        )}

        {/* Toolbar — User Management's: search grows left, filters and
            Refresh on the right. */}
        <div className="mt-3 flex items-center gap-2 flex-wrap min-w-0">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-faint pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === "users" ? "Search by name or email…" : "Search requests by name, email or message…"}
              className="w-full h-8 pl-8 pr-7 rounded-control border border-hairline-strong bg-surface text-[13px] text-body placeholder:text-faint focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 transition-colors duration-150"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch("")}
                className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-5 items-center justify-center rounded-chip text-faint hover:bg-ink-100 hover:text-heading transition-colors duration-150"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="ml-auto flex items-center gap-1.5 flex-wrap">
            {tab === "users" && batchOptions.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Filter by batch"
                    className={`${batchFilter !== "all" ? TOOL_BTN_ON : TOOL_BTN} max-w-[220px]`}
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {batchFilter === "all"
                        ? "All batches"
                        : batchOptions.find(o => o.value === batchFilter)?.label || "Batch"}
                    </span>
                    <ChevronDown className="w-3 h-3 opacity-70 shrink-0" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={6} className="w-52 max-h-80 overflow-y-auto">
                  <DropdownMenuLabel className="text-2xs font-semibold uppercase tracking-wider text-subtle">
                    Batch
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuRadioGroup value={batchFilter} onValueChange={setBatchFilter}>
                    <DropdownMenuRadioItem value="all" className="cursor-pointer">All batches</DropdownMenuRadioItem>
                    {batchOptions.map(o => (
                      <DropdownMenuRadioItem key={o.value} value={o.value} className="cursor-pointer">
                        <span className="truncate">{o.label}</span>
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {tab === "users" && activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 h-8 px-2 rounded-control text-xs font-medium text-subtle hover:text-heading hover:bg-row-hover transition-colors duration-150"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear filters
              </button>
            )}

            <button
              type="button"
              onClick={() => { fetchStudents(); fetchRequests(); }}
              aria-label="Refresh"
              title="Refresh"
              className={`${TOOL_BTN} w-8 justify-center px-0`}
            >
              <RefreshCw size={14} className={studentsQuery.isFetching || requestsQuery.isFetching ? "animate-spin" : ""} />
            </button>
          </div>
        </div>

        {/* ── Users List body ── */}
        {tab === "users" && (
          <div className="mt-3 flex flex-col rounded-xl border border-hairline bg-surface shadow-xs overflow-hidden">
            <div className="overflow-y-auto overflow-x-auto lg:overflow-x-hidden">
              <table className="w-full min-w-[720px] lg:min-w-0 border-collapse" style={{ tableLayout: "fixed" }}>
                <thead className="sticky top-0 z-sticky">
                  <tr>
                    <th className={`${HEAD_CELL} ${USERS_COL.user}`}>Student</th>
                    <th className={`${HEAD_CELL} ${USERS_COL.email}`}>Email</th>
                    <th className={`${HEAD_CELL} ${USERS_COL.batch}`}>Batch</th>
                    <th className={`${HEAD_CELL} ${USERS_COL.status}`}>Status</th>
                    <th className={`${HEAD_CELL} ${USERS_COL.actions}`}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingStudents ? (
                    <tr>
                      <td colSpan={5} className="py-16">
                        <Loading label="Loading students…" size="size-10" />
                      </td>
                    </tr>
                  ) : pageStudents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12">
                        {usersEmpty}
                      </td>
                    </tr>
                  ) : (
                    pageStudents.map(s => {
                      const row = statusOf.get(s._id) || { status: rowStatus(s, Date.now()), closed: false };
                      const pill = STATUS_PILL[row.status];
                      // Check Answer needs saved answers, whatever the status.
                      const hasAnswerInDb = (s.exerciseProgress?.questionsAttempted || 0) > 0
                        || !["", "not_started"].includes((s.exerciseProgress?.status || "").toLowerCase());
                      // The student's own window from an Unlock, shown under the status.
                      const retest = s.attempt?.retestEnd
                        ? `Retest ${s.attempt.retestStart ? `${formatShort(s.attempt.retestStart)} – ` : "until "}${formatShort(s.attempt.retestEnd)}`
                        : "";
                      return (
                        <tr
                          key={s._id}
                          className="group border-b border-hairline last:border-0 hover:bg-row-hover transition-colors duration-150"
                        >
                          <td className={`${USERS_COL.user} ${BODY_CELL} text-sm font-medium text-heading`}>
                            <div className="flex items-center gap-2.5 min-w-0">
                              <UserAvatar name={s.name} size="sm" />
                              <span className="truncate" title={s.name || undefined}>{s.name || "—"}</span>
                              {s.isTrial && (
                                <span
                                  className="inline-flex shrink-0 items-center h-[18px] px-1.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-warn-50 text-warn-700 ring-1 ring-inset ring-warn-500/25"
                                  title="Trial participant — left out of reports and attendance"
                                >
                                  Trial
                                </span>
                              )}
                            </div>
                          </td>
                          <td className={`${USERS_COL.email} ${BODY_CELL}`}>
                            <span className="text-sm text-subtle truncate block" title={s.email || undefined}>
                              {s.email || "—"}
                            </span>
                          </td>
                          <td className={`${USERS_COL.batch} ${BODY_CELL}`}>
                            {(s.batches || []).length ? (
                              <div className="flex items-center gap-1 min-w-0" title={(s.batches || []).join(", ")}>
                                <span className="inline-flex min-w-0 items-center h-[22px] px-2 rounded-chip border border-hairline bg-canvas text-[11px] font-medium text-body">
                                  <span className="truncate">{s.batches![0]}</span>
                                </span>
                                {s.batches!.length > 1 && (
                                  <span className="shrink-0 text-[11px] font-medium text-subtle tabular-nums">+{s.batches!.length - 1}</span>
                                )}
                              </div>
                            ) : (
                              <span className="text-sm text-faint">—</span>
                            )}
                          </td>
                          <td className={`${USERS_COL.status} ${BODY_CELL}`}>
                            <div className="flex flex-col items-start gap-0.5 min-w-0">
                              <span
                                className="max-w-full"
                                title={row.closed ? "Not submitted — closed when the window ended" : undefined}
                              >
                                <StatusPill tone={pill.tone} dot className="max-w-full">
                                  <span className="truncate">{pill.label}</span>
                                </StatusPill>
                              </span>
                              {retest && (
                                <span className="text-2xs text-faint truncate max-w-full" title={retest}>
                                  {retest}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className={`${USERS_COL.actions} ${BODY_CELL}`}>
                            <div className="flex justify-end">
                              <UsersRowMenu
                                canCheck={hasAnswerInDb}
                                onCheckAnswer={() => handleCheckAnswers(s._id)}
                                onSendMessage={() => setMessageStudent(s)}
                                onUnlock={() => setUnlockTarget({ studentId: s._id, name: s.name })}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {!loadingStudents && totalFiltered > 0 && (
              <TableFooter
                from={rangeStart}
                to={rangeEnd}
                total={totalFiltered}
                pageSize={PAGE_SIZE}
                onPageSize={() => { /* fixed page size, matches User Management */ }}
                currentPage={safePage}
                totalPages={totalPages}
                onPage={setCurrentPage}
              />
            )}
          </div>
        )}

        {/* ── Request List body ── */}
        {tab === "requests" && (
          <div className="mt-3 flex flex-col rounded-xl border border-hairline bg-surface overflow-hidden">
            <RetestRequestsTable requests={filteredRequests} loading={loadingRequests} onUnlock={setUnlockTarget} />
          </div>
        )}
      </div>

      {unlockTarget && (
        <UnlockModal
          name={unlockTarget.name}
          requireSchedule={assessmentActive !== true}
          loading={unlocking}
          onClose={() => { if (!unlocking) setUnlockTarget(null); }}
          onConfirm={handleUnlock}
        />
      )}

      {messageStudent && (
        <SendMessageModal
          name={messageStudent.name}
          email={messageStudent.email}
          onClose={() => setMessageStudent(null)}
          onSend={sendIndividual}
        />
      )}

      <BroadcastMessageModal
        open={broadcastOpen}
        onClose={() => setBroadcastOpen(false)}
        onSend={sendBroadcast}
      />
    </motion.div>
  );
}

// ─── Per-student message modal ────────────────────────────────────────────────
// Same behaviour as before (proctor:send_message socket, 500-char cap), tokens
// swapped to the shared design system so it reads like the app's other confirm
// dialogs.
interface SendMessageModalProps {
  name: string;
  email?: string;
  onClose: () => void;
  onSend: (text: string) => Promise<{ ok: boolean; error?: string }>;
}
const MAX_MESSAGE = 500;
const SendMessageModal: React.FC<SendMessageModalProps> = ({ name, email, onClose, onSend }) => {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sending && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, sending]);

  const trimmed = text.trim();
  const handleSend = async () => {
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    const res = await onSend(trimmed);
    if (res.ok) { toast.success(`Message sent to ${name}`); onClose(); }
    else { setSending(false); setError(res.error || "Failed to send message."); }
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/50"
      onMouseDown={blinkOutside}
    >
      <div className="w-full max-w-md max-h-[90dvh] rounded-2xl bg-surface shadow-xl border border-hairline overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
          <h2 className="text-md font-semibold text-heading">Send Message to Student</h2>
          <button data-modal-close
            onClick={() => !sending && onClose()}
            aria-label="Close"
            className="inline-flex size-8 items-center justify-center rounded-control text-faint hover:bg-row-hover hover:text-heading transition-colors duration-150 disabled:opacity-50"
            disabled={sending}
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5 text-subtle">Student</label>
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-control border border-hairline bg-canvas text-sm text-body">
              <Users size={14} className="text-faint" />
              <span className="truncate">
                {name}{email ? <span className="text-faint"> ({email})</span> : null}
              </span>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5 text-subtle">Message</label>
            <textarea
              value={text}
              maxLength={MAX_MESSAGE}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type your message here…"
              rows={4}
              autoFocus
              className="w-full resize-none rounded-control border border-hairline-strong bg-surface px-3 py-2.5 text-sm text-body outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 transition-colors duration-150"
            />
            <div className="flex items-center justify-between mt-1">
              {error ? <span className="text-xs text-danger-700">{error}</span> : <span />}
              <span className="text-2xs text-faint">{text.length}/{MAX_MESSAGE}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-hairline">
          <button data-modal-dismiss
            onClick={() => !sending && onClose()}
            className="h-9 px-3.5 rounded-control border border-hairline-strong bg-surface text-sm font-medium text-body hover:bg-row-hover hover:text-heading disabled:opacity-50 transition-colors duration-150"
            disabled={sending}
          >
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={!trimmed || sending}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-control bg-brand-strong text-white text-sm font-semibold shadow-xs hover:bg-brand-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-150"
          >
            {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            Send Message
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Broadcast (message all) modal ────────────────────────────────────────────
// Same 500-char cap + `proctor:broadcast_message` socket event; tokens
// retuned to the shared palette. Kept inlined here so the page has no
// runtime dependency on the (now-optional) liveDashboard folder.
interface BroadcastModalProps {
  open: boolean;
  onClose: () => void;
  onSend: (text: string) => Promise<{ ok: boolean; error?: string; recipients?: number }>;
}
const BroadcastMessageModal: React.FC<BroadcastModalProps> = ({ open, onClose, onSend }) => {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const taRef = React.useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      setText(""); setError(null); setSending(false);
      requestAnimationFrame(() => { setShow(true); taRef.current?.focus(); });
    } else {
      setShow(false);
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sending && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, sending]);

  if (!open) return null;

  const trimmed = text.trim();
  const handleSend = async () => {
    if (!trimmed || sending) return;
    setSending(true); setError(null);
    const res = await onSend(trimmed);
    if (res.ok) onClose();
    else { setSending(false); setError(res.error || "Failed to send message. Please try again."); }
  };

  return (
    <div
      className={`fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/50 transition-opacity duration-150 ${show ? "opacity-100" : "opacity-0"}`}
      onMouseDown={blinkOutside}
    >
      <div
        className={`w-full max-w-md max-h-[90dvh] rounded-2xl bg-surface shadow-xl border border-hairline overflow-y-auto transition-all duration-150 ${show ? "scale-100 translate-y-0 opacity-100" : "scale-95 translate-y-2 opacity-0"}`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
          <h2 className="text-md font-semibold text-heading">Send Message to All Students</h2>
          <button data-modal-close
            onClick={() => !sending && onClose()}
            aria-label="Close"
            className="inline-flex size-8 items-center justify-center rounded-control text-faint hover:bg-row-hover hover:text-heading transition-colors duration-150 disabled:opacity-50"
            disabled={sending}
          >
            <X size={16} />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <div className="flex items-start gap-2.5 rounded-control bg-brand-wash border border-brand-500/30 px-3.5 py-3">
            <Info size={16} className="text-brand-strong flex-shrink-0 mt-0.5" />
            <p className="text-sm leading-relaxed text-brand-strong">
              This message will be sent to all students who are currently in live session.
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5 text-subtle">Message</label>
            <textarea
              ref={taRef}
              value={text}
              maxLength={MAX_MESSAGE}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type your message here…"
              rows={4}
              className="w-full resize-none rounded-control border border-hairline-strong bg-surface px-3 py-2.5 text-sm text-body outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 transition-colors duration-150"
            />
            <div className="flex items-center justify-between mt-1">
              {error ? <span className="text-xs text-danger-700">{error}</span> : <span />}
              <span className="text-2xs text-faint">{text.length}/{MAX_MESSAGE}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-hairline">
          <button data-modal-dismiss
            onClick={() => !sending && onClose()}
            className="h-9 px-3.5 rounded-control border border-hairline-strong bg-surface text-sm font-medium text-body hover:bg-row-hover hover:text-heading disabled:opacity-50 transition-colors duration-150"
            disabled={sending}
          >
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={!trimmed || sending}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-control bg-brand-strong text-white text-sm font-semibold shadow-xs hover:bg-brand-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-150"
          >
            {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            Send to All
          </button>
        </div>
      </div>
    </div>
  );
};

export default function ManageUsersPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-surface-sunken">
        <Loading label="Loading…" size="size-10" />
      </div>
    }>
      <ManageUsersInner />
    </Suspense>
  );
}
