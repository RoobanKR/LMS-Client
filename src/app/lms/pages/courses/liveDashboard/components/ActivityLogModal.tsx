"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { History, Loader2, RefreshCw, Search, X } from "lucide-react";
import { getSocket } from "@/apiServices/socketClient";
import { fetchActivityLog, type ActivityEntry, type ActivitySystems } from "../api/activityLogApi";
import {
  activityFilters, describeActivity, insertByTime, passesFilters, questionIndex, systemNames, systemText, TONE_CLASSES,
  withLiveSystem, type ActivityFilter,
} from "../utils/activityLog";
import type { StudentProgress } from "../types/liveDashboard.types";
import SystemTag from "./SystemTag";
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink";

// ─── Activity log ───────────────────────────────────────────────────────────
// Everything the students did in this test, newest first: Start clicked,
// instructions ticked, started / reopened, questions opened and submitted,
// code run, tab switches and every security try, offline / online, the page
// closed, the test finished or handed in. Opened from the dashboard's top
// corner (all students) or a row's ⋮ (that student). New entries come in
// live ("dashboard:activity").
//
// A student who opened the test on more than one system: each entry is
// tagged with the IP address it came from (one colour per system), and with
// that student picked, a System list shows one system's entries alone. A
// student on one system gets no tag.

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the exercise document, as stored
type Loose = Record<string, any>;

export interface ActivityLogModalProps {
  open: boolean;
  onClose: () => void;
  assessmentId: string;
  assessmentName: string;
  exercise: Loose | null;
  students: StudentProgress[];
  /** Open on this student's entries alone (a row's ⋮ → Activity log). */
  studentId?: string | null;
}

const PAGE = 100;

const dayLabel = (d: Date) =>
  d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
const timeLabel = (d: Date) =>
  d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export default function ActivityLogModal({
  open, onClose, assessmentId, assessmentName, exercise, students, studentId: initialStudent = null,
}: ActivityLogModalProps) {
  const [studentId, setStudentId] = useState<string | null>(initialStudent);
  const [systemId, setSystemId] = useState<string | null>(null);
  const [systems, setSystems] = useState<ActivitySystems>({});
  const [active, setActive] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [events, setEvents] = useState<ActivityEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadId = useRef(0);

  // Each opening starts on the student it was opened for, every kind shown.
  useEffect(() => {
    if (!open) return;
    setStudentId(initialStudent);
    setActive(new Set());
    setSearch("");
  }, [open, initialStudent]);

  // Another student: their systems are not this one's.
  useEffect(() => { setSystemId(null); }, [studentId, open]);

  const filters = useMemo(() => activityFilters(exercise, students), [exercise, students]);
  const activeFilters = useMemo(() => filters.filter((f) => active.has(f.key)), [filters, active]);
  const questions = useMemo(() => questionIndex(exercise), [exercise]);
  const byId = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  // Only students with two or more systems are in here.
  const names = useMemo(() => systemNames(systems), [systems]);
  const systemFor = useCallback(
    (e: ActivityEntry) => (e.systemId ? names.get(e.studentId)?.get(e.systemId) : undefined),
    [names],
  );

  const query = useCallback((before: string | null) => {
    const pick = (k: keyof ActivityFilter) =>
      Array.from(new Set(activeFilters.flatMap((f) => (f[k] as string[] | undefined) || [])));
    return fetchActivityLog({
      assessmentId, studentId, systemId: studentId ? systemId : null, before, limit: PAGE,
      categories: pick("categories"), kinds: pick("kinds"), types: pick("types"),
    });
  }, [assessmentId, studentId, systemId, activeFilters]);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    setLoading(true);
    setError(null);
    try {
      const page = await query(null);
      if (id !== loadId.current) return;
      setEvents(page.events);
      setHasMore(page.hasMore);
      if (page.systems) setSystems(page.systems);
    } catch (e) {
      if (id !== loadId.current) return;
      setError(e instanceof Error ? e.message : "Could not load the activity log");
    } finally {
      if (id === loadId.current) setLoading(false);
    }
  }, [query]);

  const loadMore = async () => {
    const last = events[events.length - 1];
    if (!last || loading) return;
    const id = ++loadId.current;
    setLoading(true);
    try {
      const page = await query(last.id);
      if (id !== loadId.current) return;
      setEvents((prev) => {
        const have = new Set(prev.map((e) => e.id));
        return [...prev, ...page.events.filter((e) => !have.has(e.id))];
      });
      setHasMore(page.hasMore);
    } catch (e) {
      if (id === loadId.current) setError(e instanceof Error ? e.message : "Could not load more");
    } finally {
      if (id === loadId.current) setLoading(false);
    }
  };

  useEffect(() => { if (open) void load(); }, [open, load]);

  // New entries as they happen.
  useEffect(() => {
    if (!open) return;
    let socket: ReturnType<typeof getSocket> | null = null;
    try { socket = getSocket(); } catch { return; }
    const onEntry = (e: ActivityEntry) => {
      if (!e || !e.id) return;
      if (studentId && e.studentId !== studentId) return;
      // A system seen for the first time is numbered next.
      setSystems((prev) => withLiveSystem(prev, e));
      if (studentId && systemId && e.systemId !== systemId) return;
      if (!passesFilters(e, activeFilters)) return;
      setEvents((prev) => insertByTime(prev, e, hasMore));
    };
    socket.on("dashboard:activity", onEntry);
    return () => { socket?.off("dashboard:activity", onEntry); };
  }, [open, studentId, systemId, activeFilters, hasMore]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => (a.studentName || "").localeCompare(b.studentName || "")),
    [students],
  );

  // Search: a student's name / email, or the words of an entry.
  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return events;
    return events.filter((e) => {
      const s = byId.get(e.studentId);
      const v = describeActivity(e, questions);
      const sys = systemFor(e);
      return [s?.studentName, s?.email, v.label, v.detail, sys ? e.ip || sys.ip : "", sys?.label]
        .some((t) => (t || "").toLowerCase().includes(term));
    });
  }, [events, search, byId, questions, systemFor]);

  const groups = useMemo(() => {
    const out: { day: string; rows: ActivityEntry[] }[] = [];
    for (const e of shown) {
      const day = dayLabel(new Date(e.at));
      const last = out[out.length - 1];
      if (last && last.day === day) last.rows.push(e);
      else out.push({ day, rows: [e] });
    }
    return out;
  }, [shown]);

  if (!open) return null;

  const toggle = (key: string) => setActive((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const one = studentId ? byId.get(studentId) : undefined;
  const oneSystems = studentId ? systems[studentId] || [] : [];
  const oneNames = studentId ? names.get(studentId) : undefined;

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center p-3 sm:p-6"
      style={{ background: "rgba(15,23,42,0.45)" }}
      onMouseDown={blinkOutside}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Activity log"
        className="flex h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-[15px] font-bold text-gray-900">
              <History size={16} className="text-violet-600" aria-hidden="true" />
              Activity log
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" aria-hidden="true" />
                Live
              </span>
            </h2>
            <p className="mt-0.5 truncate text-[12px] text-gray-500">
              {assessmentName}{one ? ` · ${one.studentName}` : " · All students"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              title="Reload the log"
              aria-label="Reload the log"
              className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
            <button data-modal-close
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col gap-2.5 border-b border-gray-100 bg-gray-50/60 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={studentId || ""}
              onChange={(e) => setStudentId(e.target.value || null)}
              aria-label="Student"
              className="h-8 max-w-[260px] rounded-md border border-gray-200 bg-white px-2 text-[12px] text-gray-800 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
            >
              <option value="">All students</option>
              {sortedStudents.map((s) => (
                <option key={s.id} value={s.id}>{s.studentName || s.email || s.id}</option>
              ))}
            </select>
            {oneSystems.length > 1 && (
              <select
                value={systemId || ""}
                onChange={(e) => setSystemId(e.target.value || null)}
                aria-label="System"
                className="h-8 max-w-[260px] rounded-md border border-gray-200 bg-white px-2 text-[12px] text-gray-800 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
              >
                <option value="">All {oneSystems.length} systems</option>
                {oneSystems.map((s, i) => {
                  const n = oneNames?.get(s.id);
                  return (
                    <option key={s.id} value={s.id}>
                      {n ? systemText(n) : s.ip || `System ${i + 1}`}{s.label ? ` · ${s.label}` : ""}
                    </option>
                  );
                })}
              </select>
            )}
            <div className="relative min-w-[180px] flex-1">
              <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search a student or what they did"
                className="h-8 w-full rounded-md border border-gray-200 bg-white pl-8 pr-2.5 text-[12px] text-gray-800 outline-none placeholder:text-gray-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Show">
            <button
              type="button"
              onClick={() => setActive(new Set())}
              aria-pressed={active.size === 0}
              className={`h-7 rounded-full border px-3 text-[11px] font-medium transition-colors ${active.size === 0
                ? "border-violet-600 bg-violet-600 text-white"
                : "border-gray-200 bg-white text-gray-600 hover:border-violet-300 hover:text-violet-700"}`}
            >
              All
            </button>
            {filters.map((f, i) => {
              const on = active.has(f.key);
              const firstSecurity = f.key.startsWith("sec:") && !filters[i - 1]?.key.startsWith("sec:");
              return (
                <React.Fragment key={f.key}>
                  {firstSecurity && <span className="mx-1 h-4 w-px bg-gray-200" aria-hidden="true" />}
                  <button
                    type="button"
                    onClick={() => toggle(f.key)}
                    aria-pressed={on}
                    className={`h-7 rounded-full border px-3 text-[11px] font-medium transition-colors ${on
                      ? f.key === "offline" || f.key.startsWith("sec:")
                        ? "border-red-500 bg-red-500 text-white"
                        : f.key === "online" ? "border-emerald-600 bg-emerald-600 text-white" : "border-violet-600 bg-violet-600 text-white"
                      : "border-gray-200 bg-white text-gray-600 hover:border-violet-300 hover:text-violet-700"}`}
                  >
                    {f.label}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Entries */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {error && (
            <div className="m-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">{error}</div>
          )}
          {!error && !loading && shown.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-10 text-center">
              <History size={28} className="text-gray-300" aria-hidden="true" />
              <p className="text-[13px] font-medium text-gray-600">Nothing logged yet</p>
              <p className="max-w-sm text-[12px] text-gray-400">
                Starting the test, every submit, tab switch, security try and going offline shows here as it happens.
              </p>
            </div>
          )}
          {groups.map((g) => (
            <section key={g.day}>
              <h3 className="sticky top-0 z-10 border-b border-gray-100 bg-white/95 px-5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400 backdrop-blur">
                {g.day}
              </h3>
              <ul>
                {g.rows.map((e) => {
                  const v = describeActivity(e, questions);
                  const Icon = v.icon;
                  const s = byId.get(e.studentId);
                  const name = s?.studentName || s?.email || "Student";
                  const sys = systemFor(e);
                  return (
                    <li key={e.id} className="flex items-start gap-3 border-b border-gray-50 px-5 py-2.5 hover:bg-gray-50/70">
                      <time dateTime={e.at} className="w-[64px] shrink-0 pt-1 text-[11.5px] font-medium tabular-nums text-gray-500">
                        {timeLabel(new Date(e.at))}
                      </time>
                      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${TONE_CLASSES[v.tone]}`}>
                        <Icon size={14} strokeWidth={2.2} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] font-semibold text-gray-800">
                          {v.label}
                          {sys && <SystemTag system={sys} ip={e.ip} />}
                        </p>
                        {v.detail && <p className="mt-0.5 break-words text-[11.5px] text-gray-500">{v.detail}</p>}
                      </div>
                      {!studentId && (
                        <button
                          type="button"
                          onClick={() => setStudentId(e.studentId)}
                          title={`Show only ${name}`}
                          className="flex max-w-[220px] shrink-0 items-center gap-2 rounded-full py-0.5 pl-0.5 pr-2.5 text-left hover:bg-violet-50"
                        >
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 text-[10px] font-bold text-violet-700">
                            {initials(name)}
                          </span>
                          <span className="truncate text-[12px] font-medium text-gray-700">{name}</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {loading && (
            <div className="flex items-center justify-center gap-2 p-4 text-[12px] text-gray-400">
              <Loader2 size={14} className="animate-spin" /> Loading…
            </div>
          )}
          {!loading && hasMore && (
            <div className="flex justify-center p-4">
              <button
                type="button"
                onClick={() => void loadMore()}
                className="rounded-lg border border-gray-200 px-4 py-1.5 text-[12px] font-semibold text-gray-600 hover:bg-gray-50"
              >
                Load older entries
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-gray-100 px-5 py-2.5 text-[11.5px] text-gray-400">
          <span>{shown.length} {shown.length === 1 ? "entry" : "entries"}{hasMore ? " (older ones: Load older entries)" : ""}</span>
          <span>Times are this computer&apos;s</span>
        </div>
      </div>
    </div>
  );
}
