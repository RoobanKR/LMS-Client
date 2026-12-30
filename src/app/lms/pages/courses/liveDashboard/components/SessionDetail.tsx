"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  Search,
  Check,
  FileBarChart2,
  Zap,
  FlaskConical,
  ClipboardList,
  Loader2,
  History,
  ShieldAlert,
} from "lucide-react";
import { toast } from "react-hot-toast";
import { useSectionHref } from "@/lib/sectionRoute";
import { courseDataApi } from "@/app/lms/pages/courses/api/coursesData";
import { retestApi, type RetestRequestRecord } from "@/app/lms/pages/courses/coursesdetailedview/api/retest";
import { UnlockModal, type UnlockTarget } from "@/app/lms/pages/courses/manageUsers/RetestControls";
import { BULK_BAR_BTN, BULK_BAR_BTN_DANGER } from "@/app/lms/pages/usermanagement/components/userManagement.constants";

import AssessmentReportHeader from "./AssessmentReportHeader";
import ActivityLogModal from "./ActivityLogModal";
import StudentsResultTable from "./StudentsResultTable";
import TrustReportModal from "./TrustReportModal";
import MessageStudentModal from "./MessageStudentModal";
import LearnerDetailModal from "./LearnerDetailModal";
import ReportGenerateModal from "./ReportGenerateModal";
import RequestListModal from "./RequestListModal";
import TerminatedListModal from "./TerminatedListModal";
import SecurityAlerts from "./SecurityAlerts";
import { useLiveDashboard } from "../hooks/useLiveDashboard";
import { getSocket } from "@/apiServices/socketClient";
import { getToken } from "@/lib/session";
import { withoutTrial, searchesTrial } from "@/lib/trialParticipants";
import { useHasPassed } from "../hooks/useHasPassed";
import {
  findExercise, deriveAssessmentMeta, deriveAssessmentDetails, windowCloseTime,
} from "../utils/assessmentHeader";
import { computeStudentMarks } from "../utils/computeStudentMarks";
import type { StudentProgress } from "../types/liveDashboard.types";
import { aggregateExercise } from "../utils/questionAggregate";
import { closeUnfinishedAttempts, deriveTestStatus } from "../utils/deriveTestStatus";
import { attendanceOf } from "../utils/attendance";
import { findExerciseLocation } from "../utils/exerciseLocation";
import { isAssignmentStyle } from "@/lib/activityKind";
import { RerunDialog } from "@/app/lms/pages/courses/reviewSubmission/components/rerun/RerunDialog";
import { RerunConfirmDialog } from "@/app/lms/pages/courses/reviewSubmission/components/rerun/RerunConfirmDialog";

// ── Session detail — the Live Dashboard's report page ───────────────────────
//
//   [top nav]  Back  Programming                       Share  ⋮
//   [header]   title + chips + counts            Started · thumb
//   [toolbar]  search · Test Status filter           (no tabs — Overview only)
//   [table]    dense learner list (Student · Test Status · Marks · % · Scale)
//              + pagination

type UiStatus = "all" | "not-started" | "started" | "submitted" | "terminated";

const STATUS_OPTIONS: { value: UiStatus; label: string }[] = [
  { value: "all", label: "All statuses" },
  // Order mirrors the metric strip above: Started → Not Started → Completed
  // so the trainer's eye doesn't have to re-map between the counts and the
  // filter. "Started" (was "In Progress") also matches the row pill label.
  { value: "started", label: "Started" },
  { value: "not-started", label: "Not Started" },
  { value: "submitted", label: "Completed" },
  { value: "terminated", label: "Terminated" },
];

// Retest requests and the students list, under Manage Users' own cache keys
// (manageUsers/page.tsx), so an Unlock on either page shows on the other.
const requestsKeyOf = (courseId: string, exerciseId: string) =>
  ["manageUsers", "requests", courseId, exerciseId] as const;
const manageStudentsKeyOf = (courseId: string, exerciseId: string) =>
  ["manageUsers", "students", courseId, exerciseId] as const;
const NO_REQUESTS: RetestRequestRecord[] = [];

// A few at a time, so a whole class doesn't hit the server at once.
async function mapInChunks<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return out;
}
// "Arya, Bala, Chitra +2 more" — who a bulk action missed.
const nameList = (list: StudentProgress[]) =>
  list.slice(0, 3).map((s) => s.studentName).join(", ") + (list.length > 3 ? ` +${list.length - 3} more` : "");
const learners = (n: number) => `${n} learner${n === 1 ? "" : "s"}`;

// Present = ticked "I've read the instructions" on the test day, or started.
type AttendanceFilter = "all" | "present" | "absent";
const ATTENDANCE_OPTIONS: { value: AttendanceFilter; label: string }[] = [
  { value: "all", label: "All attendance" },
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
];

// The trust report's risk (utils/trustRisk.ts).
type RiskFilter = "all" | "high" | "medium" | "low";
const RISK_OPTIONS: { value: RiskFilter; label: string }[] = [
  { value: "all", label: "All risk levels" },
  { value: "high", label: "High risk" },
  { value: "medium", label: "Medium risk" },
  { value: "low", label: "Low risk" },
];

// Modern compact dropdown — a real popover, not a native `<select>`, so the
// option list carries the same rounded-card / hover-tint / active-check the
// rest of the redesign uses. Keyboard-navigable (Esc closes, click-outside
// closes) and it announces the active option to screen readers via aria.
function StatusSelect<T extends string>({
  label, value, onChange, options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Notched-outline floating label. The label sits on the top edge of the
  // button's border with a small white slab behind it so the border reads as
  // "notched" around the text (same pattern as Material 3 outlined selects).
  // Focus/open state carries the indigo tint over to both border and label so
  // the two components stay visually linked.
  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`relative flex h-8 min-w-[132px] items-center gap-2 rounded-md border bg-white px-2.5 text-left transition-colors ${open
          ? "border-violet-500 ring-2 ring-violet-100"
          : "border-indigo-100 hover:border-indigo-200"
          }`}
      >
        <span className="text-[12px] font-medium text-gray-800 truncate">
          {current?.label ?? "—"}
        </span>
        <ChevronDown
          size={13}
          aria-hidden="true"
          className={`ml-auto flex-shrink-0 text-gray-500 transition-transform ${open ? "rotate-180 text-indigo-500" : ""}`}
        />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label={label}
          className="absolute right-0 z-40 mt-1 w-56 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
        >
          {options.map((o) => {
            const active = o.value === value;
            return (
              <li key={o.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => { onChange(o.value); setOpen(false); }}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12.5px] transition-colors ${active
                    ? "bg-indigo-50 text-indigo-700 font-medium"
                    : "text-gray-700 hover:bg-gray-50"
                    }`}
                >
                  <span>{o.label}</span>
                  {active && <Check size={13} className="text-indigo-600" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}


export default function SessionDetail() {
  const router = useRouter();
  const sectionHref = useSectionHref();
  const params = useSearchParams();
  const queryClient = useQueryClient();

  const assessmentId = params.get("assessmentId") || params.get("exerciseId") || "";
  const courseId = params.get("courseId") || "";
  const nodeId = params.get("nodeId") || "";
  const nodeType = params.get("nodeType") || "";
  const subcategory = params.get("subcategory") || "";
  const moduleName = params.get("moduleName") || "";
  const submoduleName = params.get("submoduleName") || "";
  const topicName = params.get("topicName") || "";
  const subtopicName = params.get("subtopicName") || "";
  const tabType = params.get("tabType") || "";
  const returnTo = params.get("returnTo") || "";
  const returnTab = params.get("tab") || "";
  // The launcher (Assessment.tsx / ProblemSolving.tsx Review button) pushes
  // the exact name it displayed on the row into the URL as `assessmentName`.
  // We prefer that value over the API's derived name because the server
  // falls back to the literal string "Assessment" when it can't locate the
  // exercise doc (for example a We_Do assignment where the resolver misses)
  // — which is what caused an assignment titled "Assignment Ex1" to render
  // as "Assessment" up in the header.
  const assessmentNameParam = params.get("assessmentName") || "";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<UiStatus>("all");
  const [attendanceFilter, setAttendanceFilter] = useState<AttendanceFilter>("all");
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("all");
  const [trustId, setTrustId] = useState<string | null>(null);
  // Batch tab next to "Students" — "all" or one batch's name.
  const [batchTab, setBatchTab] = useState("all");
  // The Trial checkbox after the batch tabs: ticked, the list holds only the
  // trial participants; unticked, only the real learners.
  const [trialOnly, setTrialOnly] = useState(false);
  // Currently-open "Send Message" modal — `null` when closed, a
  // StudentProgress when the kebab item was clicked. Owned here (not in the
  // table) so the modal renders once and is unaffected by row re-renders
  // during the live-dashboard poll.
  const [messageStudent, setMessageStudent] = useState<StudentProgress | null>(null);
  // The same modal for the selection bar's Send Message: every learner in it.
  const [messageGroup, setMessageGroup] = useState<StudentProgress[] | null>(null);
  // Ticked rows (the table's checkboxes) — the selection bar acts on them.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  // Currently-open learner detail overlay — a full programming report for
  // one learner. Same ownership rule as the message modal above.
  const [detailStudent, setDetailStudent] = useState<StudentProgress | null>(null);

  // Report modal — replaces the old Export dropdown. Owned at page level
  // so opening it doesn't disturb the underlying dashboard state and the
  // trainer can close it back to the exact same filters/pagination.
  const [reportOpen, setReportOpen] = useState(false);

  // ── Rerun ────────────────────────────────────────────────────────────────
  // Rerun moved here from the (now removed) Repository Review page. Two entry
  // points, one pipeline:
  //   • toolbar "Rerun"      → target = null   → every student
  //   • row ⋮ ▸ "Rerun"      → target = that learner (Completed rows only)
  //
  // Both go through a Yes/No confirm FIRST (`rerunAsk`) and only then open the
  // real rerun panel (`rerunRun`), because a rerun overwrites stored scores.
  // `undefined` = closed, `null` = all students, a StudentProgress = one.
  // A list = the selection bar's Rerun: those learners only.
  type RerunTarget = StudentProgress | StudentProgress[] | null;
  const [rerunAsk, setRerunAsk] = useState<RerunTarget | undefined>(undefined);
  const [rerunRun, setRerunRun] = useState<RerunTarget | undefined>(undefined);
  const rerunName = (t: RerunTarget | undefined) =>
    Array.isArray(t) ? `${t.length} selected student${t.length === 1 ? "" : "s"}` : t?.studentName;
  const rerunUserIds = useMemo(
    () => (Array.isArray(rerunRun) ? rerunRun.map((s) => s.id) : undefined),
    [rerunRun],
  );

  // ── Unlock + Request List — as on Manage Users ───────────────────────────
  // Row ⋮ ▸ Unlock Assessment, or a Pending request's Unlock in the Request
  // List, opens the same Unlock dialog (manageUsers/RetestControls).
  const [requestsOpen, setRequestsOpen] = useState(false);
  // The Activity log: every student (top corner) or one (row ⋮, warning sign).
  const [activityLog, setActivityLog] = useState<{ studentId: string | null } | null>(null);
  // The Terminated list: students whose test a security rule ended.
  const [terminatedOpen, setTerminatedOpen] = useState(false);
  const [unlockTarget, setUnlockTarget] = useState<UnlockTarget | null>(null);
  // The selection bar's Unlock: every learner in it, one retest window.
  const [unlockGroup, setUnlockGroup] = useState<StudentProgress[] | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const {
    students, assessmentName: apiAssessmentName, startDate, endDate,
    isLoading: liveLoading, error: liveError, batchScoped,
    securityAlerts, dismissSecurityAlert,
  } = useLiveDashboard({ assessmentId, courseId, nodeId, nodeType, tabType });

  // URL param wins over the API's derived name. Falls back to the API name
  // only when the launcher didn't pass one — that still preserves the old
  // behaviour on hand-typed deep links. The literal "Assessment" the server
  // returns as a last-resort default is treated as "no name" so it never
  // takes precedence over a real name from either source.
  const assessmentName = assessmentNameParam
    || (apiAssessmentName && apiAssessmentName !== 'Assessment' ? apiAssessmentName : '')
    || apiAssessmentName;

  const { data: courseDataResponse, isLoading: courseLoading } = useQuery({
    ...courseDataApi.getById(courseId || ""),
    enabled: !!courseId && !!assessmentId,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  // Marks, percentage and scale are read off the course data above, which is
  // kept for 5 minutes. When a learner submits (or the timer ends them, or a
  // trainer unlocks them) re-read it, so their row's result shows without a
  // refresh. Debounced: a class finishing together costs one read, not 50.
  useEffect(() => {
    if (!courseId || !assessmentId) return;
    const socket = getSocket();
    const key = courseDataApi.getById(courseId).queryKey;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refreshMarks = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { void queryClient.invalidateQueries({ queryKey: key }); }, 2000);
    };
    const onUpdate = (p: { submitted?: boolean; attemptStatus?: string } | undefined) => {
      if (p?.submitted || p?.attemptStatus === "submitted" || p?.attemptStatus === "terminated") refreshMarks();
    };
    // A new retest request, or an Unlock (here, on Manage Users or another
    // trainer's screen), re-reads the Request List.
    let requestsTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshRequests = () => {
      clearTimeout(requestsTimer);
      requestsTimer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: requestsKeyOf(courseId, assessmentId) });
      }, 800);
    };
    const onReset = () => { refreshMarks(); refreshRequests(); };
    socket.on("dashboard:student_update", onUpdate);
    socket.on("dashboard:student_reset", onReset);
    socket.on("dashboard:retest_request", refreshRequests);
    return () => {
      clearTimeout(timer);
      clearTimeout(requestsTimer);
      socket.off("dashboard:student_update", onUpdate);
      socket.off("dashboard:student_reset", onReset);
      socket.off("dashboard:retest_request", refreshRequests);
    };
  }, [courseId, assessmentId, queryClient]);

  // Trial participants (lib/trialParticipants) are listed — the server sends
  // them marked `isTrial` — and their row reads their own marks, batch and
  // Detailed View off `roster`, the course as it is. They are left out of
  // what this page reports: the header counts, the learners count, the
  // question analysis and Export report all read `courseData` (the course
  // without them) and `reportStudents`.
  const courseDataFull = useMemo(
    () => (courseDataResponse as any)?.data ?? null,
    [courseDataResponse],
  );
  // A trainer's list is their batches only (server-side). The course payload
  // still carries every batch, so narrow it to the same learners — otherwise
  // the header counts, question analysis and reports would count everyone.
  const visibleIdsKey = useMemo(
    () => (batchScoped ? students.map((s) => s.id).sort().join(",") : ""),
    [batchScoped, students],
  );
  const roster = useMemo(() => {
    if (!courseDataFull || !batchScoped) return courseDataFull;
    const visible = new Set(visibleIdsKey.split(",").filter(Boolean));
    return {
      ...courseDataFull,
      batchAndParticipants: (courseDataFull.batchAndParticipants || [])
        .map((b: any) => ({
          ...b,
          users: (b?.users || []).filter((p: any) => visible.has(String(p?.user?._id || p?.user || p?._id || ""))),
        }))
        .filter((b: any) => b.users.length > 0),
    };
  }, [courseDataFull, batchScoped, visibleIdsKey]);
  const courseData = useMemo(() => withoutTrial(roster), [roster]);

  const exercise = useMemo(() => findExercise(courseData, assessmentId), [courseData, assessmentId]);
  // Rerun needs the pedagogy CATEGORY + the subcategory MAP KEY, not the
  // human label the URL carries (`subcategory` here is "Assesment", the map
  // key is "assesment"). Reading it off the course-data payload is what the
  // reviewSubmission list used to do via `_category` / `_subcategory`, so the
  // two callers send the server identical parameters.
  const rerunLocation = useMemo(
    () => findExerciseLocation(courseData, assessmentId),
    [courseData, assessmentId],
  );

  // When this assessment is over: its end time, the moment the header's date
  // card turns Completed. We Do / Practice assignments keep taking work after
  // their dates, so they are never closed here — null.
  const assignmentStyle = isAssignmentStyle(
    rerunLocation?.category || tabType,
    rerunLocation?.subcategory || subcategory,
  );
  const closesAt = useMemo(
    () => (assignmentStyle
      ? null
      : windowCloseTime(endDate || (exercise as any)?.availabilityPeriod?.endDate)),
    [assignmentStyle, endDate, exercise],
  );
  const windowClosed = useHasPassed(closesAt);

  // Unlock is a You Do assessment's (Manage Users is too); a We Do / Practice
  // assignment keeps taking work, so there is nothing to unlock.
  const unlockCategory = rerunLocation?.category || (/^you[\s_-]?do$/i.test(tabType) ? "You_Do" : "");
  // The same tests are the ones the security settings watch: the trust report.
  const watched = unlockCategory === "You_Do" && !assignmentStyle;
  const canUnlock = !!(courseId && assessmentId) && unlockCategory === "You_Do" && !assignmentStyle;
  // Same rule as Manage Users: past the end time (or not known yet) the
  // Unlock asks for this student's own retest window.
  const scheduleKnown = !!(endDate || exercise);
  const unlockNeedsWindow = !scheduleKnown || windowClosed;
  const requestsQuery = useQuery<RetestRequestRecord[], Error>({
    queryKey: requestsKeyOf(courseId, assessmentId),
    queryFn: async () => {
      const res = await retestApi.getRequests(courseId, assessmentId);
      return (res?.data || []) as RetestRequestRecord[];
    },
    enabled: canUnlock,
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const requests = requestsQuery.data ?? NO_REQUESTS;
  const pendingRequests = useMemo(() => requests.filter((r) => r.status === "Pending").length, [requests]);

  const unlockOne = (t: UnlockTarget, startISO?: string, endISO?: string) => retestApi.unlock({
    targetUserId: t.studentId,
    courseId,
    exerciseId: t.exerciseId || assessmentId,
    subcategory: t.subcategory || rerunLocation?.subcategory || subcategory,
    category: "You_Do",
    exerciseName: t.exerciseName || assessmentName,
    retestStart: startISO || undefined,
    retestEnd: endISO || undefined,
    requestId: t.requestId,
    nodeId: nodeId || undefined,
  });
  const handleUnlock = async (startISO?: string, endISO?: string) => {
    const group = unlockGroup;
    if (!group && !unlockTarget) return;
    setUnlocking(true);
    try {
      if (group) {
        const ok = await mapInChunks(group, 4, (st) =>
          unlockOne({ studentId: st.id, name: st.studentName }, startISO, endISO).then(() => true, () => false));
        const failed = group.filter((_, i) => !ok[i]);
        const done = group.length - failed.length;
        if (failed.length) toast.error(`Could not unlock ${learners(failed.length)}: ${nameList(failed)}`);
        if (done) {
          toast.success(`Assessment unlocked for ${learners(done)}`);
          setUnlockGroup(null);
          setSelectedIds(new Set());
        }
      } else if (unlockTarget) {
        await unlockOne(unlockTarget, startISO, endISO);
        toast.success(`Assessment unlocked for ${unlockTarget.name}`);
        setUnlockTarget(null);
      }
      // The row goes back to Not Started (the live list reloads on the
      // server's student_reset); marks, requests and Manage Users re-read.
      void queryClient.invalidateQueries({ queryKey: requestsKeyOf(courseId, assessmentId) });
      void queryClient.invalidateQueries({ queryKey: manageStudentsKeyOf(courseId, assessmentId) });
      void queryClient.invalidateQueries({ queryKey: courseDataApi.getById(courseId).queryKey });
    } catch (err) {
      const e = err as { message?: string; response?: { data?: { message?: string } } };
      toast.error(e?.response?.data?.message || e?.message || "Failed to unlock assessment");
    } finally {
      setUnlocking(false);
    }
  };

  const studentsMarked: StudentProgress[] = useMemo(() => {
    if (!roster || !assessmentId) return students;
    const participants = (roster.batchAndParticipants || []).flatMap((b: any) => b?.users || []);
    return students.map((s) => {
      const participant = participants.find((p: any) => p?.user?._id === s.id || p?._id === s.id);
      if (!participant) return s;
      const marks = computeStudentMarks({ courseData: roster, courseId, exerciseId: assessmentId, participant });
      return {
        ...s,
        totalMarks: marks.totalMarks,
        totalQuestions: marks.totalQuestions,
        // The course payload is read once (5 min stale time); the server's
        // count keeps arriving over the socket — e.g. when a learner leaves
        // the assignment editor. Whichever has seen more answers is current.
        completed: Math.max(marks.completedQuestions, s.completed || 0),
        scoredMarks: marks.hasSubmitted ? marks.scoredMarks : undefined,
        submitted: s.submitted || marks.parentSubmitted,
        parentSubmitted: marks.parentSubmitted,
      };
    });
  }, [students, roster, courseId, assessmentId]);

  // After the end time, a started-but-unsubmitted attempt reads as Completed
  // (unless the learner is writing right now); never-started stays Not Started. Every view below — table,
  // header counts, status filter, Generate Report, Export — reads this list.
  const studentsWithMarks: StudentProgress[] = useMemo(
    () => (windowClosed ? closeUnfinishedAttempts(studentsMarked) : studentsMarked),
    [windowClosed, studentsMarked],
  );


  // Each learner's batch(es), read off the course roster (already narrowed to
  // a trainer's own batches above), and the batches that hold any of them —
  // in course order.
  const { batchNames, batchesOf } = useMemo(() => {
    const ids = new Set(studentsWithMarks.map((s) => s.id));
    const map = new Map<string, string[]>();
    const names: string[] = [];
    for (const b of roster?.batchAndParticipants || []) {
      const name = String(b?.batchName || "").trim();
      if (!name) continue;
      for (const p of b?.users || []) {
        const id = String(p?.user?._id || p?.user || p?._id || "");
        if (!ids.has(id)) continue;
        const list = map.get(id) || [];
        if (!list.includes(name)) list.push(name);
        map.set(id, list);
        if (!names.includes(name)) names.push(name);
      }
    }
    return { batchNames: names, batchesOf: map };
  }, [roster, studentsWithMarks]);
  // Tabs only when the list spans more than one batch; a tab whose batch has
  // gone falls back to All.
  const showBatchTabs = batchNames.length > 1;
  const activeBatch = showBatchTabs && batchNames.includes(batchTab) ? batchTab : "all";
  // A trainer sees their own batch, so the column would repeat one name.
  const showBatchColumn = !batchScoped && batchNames.length > 0;
  const visibleStudents = useMemo(
    () => (activeBatch === "all"
      ? studentsWithMarks
      : studentsWithMarks.filter((s) => batchesOf.get(s.id)?.includes(activeBatch))),
    [studentsWithMarks, batchesOf, activeBatch],
  );

  // What this page reports on: the list less its trial participants.
  const reportStudents = useMemo(
    () => visibleStudents.filter((s) => !s.isTrial),
    [visibleStudents],
  );
  const trialCount = visibleStudents.length - reportStudents.length;
  const showTrial = trialOnly && trialCount > 0;
  // The table: the real learners, or with the Trial box ticked the trial
  // participants alone. Searching "trial" finds them either way.
  const tableStudents = useMemo(
    () => (showTrial
      ? visibleStudents.filter((s) => s.isTrial)
      : searchesTrial(search) ? visibleStudents : reportStudents),
    [showTrial, visibleStudents, reportStudents, search],
  );
  const total = reportStudents.length;
  // Learner-status counts — single pass so the strip + banners + filter
  // headline all agree.
  const learnerStats = useMemo(() => {
    let notStarted = 0;
    let inProgress = 0;
    let completed = 0;
    let terminated = 0;
    let present = 0;
    for (const s of reportStudents) {
      const st = deriveTestStatus(s);
      if (st === "submitted") completed++;
      else if (st === "terminated") terminated++;
      else if (st === "not-started") notStarted++;
      else inProgress++;
      if (attendanceOf(s) === "present") present++;
    }
    return { notStarted, inProgress, completed, terminated, present, absent: reportStudents.length - present };
  }, [reportStudents]);

  // Every terminated student the trainer can see, whatever batch tab is open
  // and trial participants included (they need the Unlock too), latest first.
  const terminatedStudents = useMemo(() => {
    const at = (s: StudentProgress) => new Date(s.misuseEnd?.at || s.endedAt || 0).getTime() || 0;
    return studentsWithMarks
      .filter((s) => deriveTestStatus(s) === "terminated")
      .sort((a, b) => at(b) - at(a));
  }, [studentsWithMarks]);

  // A non-graded assignment / assessment has no marks to show — the table,
  // Detailed View and report leave out Marks, Percentage and Scale. Unknown
  // (exercise not resolved yet, or older records without the flag) = graded.
  const graded = (exercise as any)?.isGraded !== false;

  const canRerun = !!(rerunLocation && courseId && assessmentId && nodeId);
  const meta = useMemo(() => deriveAssessmentMeta(exercise, subcategory), [exercise, subcategory]);
  // Rich details behind the (i) icon. Same input source as `meta` above, but
  // returns the full configuration shape the two-column popover needs
  // (structure / grading / difficulty / programming / MCQ / security).
  const assessmentDetails = useMemo(
    () => deriveAssessmentDetails(exercise, subcategory),
    [exercise, subcategory],
  );
  const headerStartDate = startDate || meta.startDate;
  const headerEndDate = endDate || meta.endDate;

  const aggregate = useMemo(
    () => aggregateExercise({ courseData, courseId, exerciseId: assessmentId }),
    [courseData, courseId, assessmentId],
  );

  const reviewNeeded = useMemo(() => {
    if (!aggregate) return 0;
    return aggregate.questions.reduce((n, q) => n + q.reviewCount, 0);
  }, [aggregate]);

  const goBack = useCallback(() => {
    if (returnTo === "dashboard") {
      router.push("/lms/pages/dashboard");
      return;
    }
    if (returnTo === "manageUsers") {
      const qs = new URLSearchParams();
      if (assessmentId) { qs.set("assessmentId", assessmentId); qs.set("exerciseId", assessmentId); }
      if (courseId) qs.set("courseId", courseId);
      if (nodeId) qs.set("nodeId", nodeId);
      if (nodeType) qs.set("nodeType", nodeType);
      if (subcategory) qs.set("subcategory", subcategory);
      if (moduleName) qs.set("moduleName", moduleName);
      if (submoduleName) qs.set("submoduleName", submoduleName);
      if (topicName) qs.set("topicName", topicName);
      if (subtopicName) qs.set("subtopicName", subtopicName);
      if (tabType) qs.set("tabType", tabType);
      router.push(`${sectionHref("manageUsers")}?${qs.toString()}`);
      return;
    }
    // Back to the course-structure page, landing on the exact tab /
    // subcategory / node the trainer opened Review from.
    //
    // These params are not decoration. The upload page's auto-select effect
    // skips itself ONLY when `fromAnalytics` or `nodeId` is in the URL —
    // otherwise it fires first and slams the tab to I Do, which is what a
    // trainer coming back from a We Do assignment would have hit. It used to
    // be reviewSubmission's Back handler that set these; Review no longer
    // goes through that page, so the dashboard has to.
    //
    // `courseId` first and always: the upload page reads the course from the
    // URL alone, and without it renders "No course ID provided" instead of
    // the course the trainer came from.
    const qs = new URLSearchParams();
    if (courseId) qs.set("courseId", courseId);
    if (returnTab) qs.set("tab", returnTab);
    qs.set("fromAnalytics", "true");
    if (nodeId) qs.set("nodeId", nodeId);
    if (tabType) qs.set("activeTab", tabType);
    // The page matches on the pedagogy MAP KEY; the URL carries the human
    // label ("Assesment"). Same normalisation the keys themselves use.
    if (subcategory) {
      qs.set("activeSubcategory", subcategory.trim().toLowerCase().replace(/\s+/g, "_"));
    }
    router.push(`${sectionHref("uploadcourseresources")}?${qs.toString()}`);
  }, [
    router, sectionHref, returnTo, returnTab, assessmentId, courseId, nodeId,
    nodeType, subcategory, moduleName, submoduleName, topicName, subtopicName, tabType,
  ]);

  const openReviewSubmission = useCallback((studentId: string) => {
    if (!studentId || !assessmentId) return;
    const qs = new URLSearchParams();
    qs.set("assessmentId", assessmentId);
    qs.set("exerciseId", assessmentId);
    if (courseId) qs.set("courseId", courseId);
    if (nodeId) qs.set("nodeId", nodeId);
    if (nodeType) qs.set("nodeType", nodeType);
    if (subcategory) qs.set("subcategory", subcategory);
    if (moduleName) qs.set("moduleName", moduleName);
    if (submoduleName) qs.set("submoduleName", submoduleName);
    if (topicName) qs.set("topicName", topicName);
    if (subtopicName) qs.set("subtopicName", subtopicName);
    if (tabType) qs.set("tabType", tabType);
    qs.set("studentId", studentId);
    qs.set("returnTo", "liveDashboard");

    // Open the grading console in a NEW TAB and leave this dashboard standing.
    //
    // A live dashboard is a monitoring surface — trainers keep it open while an
    // assessment runs — and grading a submission is a side errand off it, often
    // repeated for several learners. Navigating away tore down the dashboard
    // (and its polling) every time, then rebuilt it from `returnTo` + the
    // context params on the way back. Those params are still set: the console's
    // Back still routes here, which is what a trainer who lands there from
    // somewhere else expects.
    const url = `${sectionHref("reviewSubmission")}?${qs.toString()}`;
    // `noopener` also drops window.opener, so the console cannot reach back
    // into this tab.
    window.open(url, "_blank", "noopener,noreferrer");
  }, [
    sectionHref, assessmentId, courseId, nodeId, nodeType, subcategory,
    moduleName, submoduleName, topicName, subtopicName, tabType,
  ]);

  // ── Kebab actions ──────────────────────────────────────────────────────
  // Detailed View — opens the LearnerDetailModal for this student. This is
  // the compact one-learner programming report; Review Submission (the
  // primary Action button in the same row) is still the deeper IDE-grade
  // flow that opens in a new tab.
  const openDetailedView = useCallback((studentId: string) => {
    const s = studentsWithMarks.find((row) => row.id === studentId);
    if (s) setDetailStudent(s);
  }, [studentsWithMarks]);

  // Request retest — writes a short "trainer requested a retest" note so
  // the student receives it as a notification. Uses the same messages
  // endpoint as the send-message flow below; the leading tag lets the
  // notification renderer style it differently if it wants.
  // Resolves whether it was sent (the selection bar counts them).
  const requestRetest = useCallback(async (studentId: string): Promise<boolean> => {
    if (typeof window === "undefined") return false;
    try {
      const base = (process.env.NEXT_PUBLIC_API_URL || "https://lmsserver-yeve.onrender.com").replace(/\/$/, "");
      const token = getToken() || "";
      const res = await fetch(`${base}/api/assessment/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          assessmentId, studentId,
          text: "Your trainer has requested a retest for this assessment.",
          kind: "retest-request",
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return true;
    } catch (err) {
      console.error("[liveDashboard] retest request failed:", err);
      return false;
    }
  }, [assessmentId]);

  // Video assessment — opens the stored recording in a new tab. The
  // presence of `videoRecordingUrl` on the row is what makes the menu
  // item visible in the first place, so we can trust it here.
  const openVideoAssessment = useCallback((student: StudentProgress) => {
    if (!student.videoRecordingUrl || typeof window === "undefined") return;
    window.open(student.videoRecordingUrl, "_blank", "noopener,noreferrer");
  }, []);

  // Send message — the actual POST happens from the modal's onSend prop,
  // handled below; the kebab item only opens the modal.
  const openSendMessage = useCallback((student: StudentProgress) => {
    setMessageStudent(student);
  }, []);

  // Modal's onSend contract: return { ok, error? }. The modal handles its
  // own UI state (spinner, error text, close-on-success).
  const sendOne = useCallback(async (studentId: string, text: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const base = (process.env.NEXT_PUBLIC_API_URL || "https://lmsserver-yeve.onrender.com").replace(/\/$/, "");
      const token = getToken() || "";
      const res = await fetch(`${base}/api/assessment/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          assessmentId,
          studentId,
          text,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null) as { message?: string } | null;
        return { ok: false, error: body?.message || `Server error ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error)?.message || "Network error." };
    }
  }, [assessmentId]);
  const sendMessage = useCallback(async (text: string) => {
    if (messageGroup?.length) {
      const res = await mapInChunks(messageGroup, 6, (st) => sendOne(st.id, text));
      const failed = messageGroup.filter((_, i) => !res[i].ok);
      const done = messageGroup.length - failed.length;
      if (!done) return { ok: false, error: res[0]?.error || "Failed to send message." };
      if (failed.length) toast.error(`Not sent to ${learners(failed.length)}: ${nameList(failed)}`);
      toast.success(`Message sent to ${learners(done)}`);
      setSelectedIds(new Set());
      return { ok: true };
    }
    if (!messageStudent) return { ok: false, error: "No recipient selected." };
    const res = await sendOne(messageStudent.id, text);
    if (res.ok) toast.success(`Message sent to ${messageStudent.studentName}`);
    return res;
  }, [messageGroup, messageStudent, sendOne]);

  // ── Selection bar ─────────────────────────────────────────────────────
  // The row ⋮ actions for every ticked learner, Detailed View aside (one
  // learner's report) and Video Assessment (one recording per tab). Each
  // acts on the learners its row item is offered for — Retest / Rerun the
  // Completed ones, Send Message the ones who started, Unlock all — and
  // says how many when that is fewer than the selection.
  const bulkRequestRetest = async (list: StudentProgress[]) => {
    if (!list.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      const ok = await mapInChunks(list, 6, (st) => requestRetest(st.id));
      const failed = list.filter((_, i) => !ok[i]);
      const done = list.length - failed.length;
      if (failed.length) toast.error(`Could not request a retest for ${learners(failed.length)}: ${nameList(failed)}`);
      if (done) {
        toast.success(`Retest requested for ${learners(done)}`);
        setSelectedIds(new Set());
      }
    } finally {
      setBulkBusy(false);
    }
  };
  const renderBulkActions = (sel: StudentProgress[]) => {
    const finished = sel.filter((s) => {
      const st = deriveTestStatus(s);
      return st === "submitted" || st === "terminated";
    });
    const begun = sel.filter((s) => deriveTestStatus(s) !== "not-started");
    const label = (text: string, list: StudentProgress[]) =>
      (list.length && list.length < sel.length ? `${text} (${list.length})` : text);
    const why = (list: StudentProgress[], rule: string) =>
      (list.length === sel.length ? undefined : `${rule} — ${list.length} of ${sel.length} selected`);
    return (
      <>
        <button
          type="button"
          onClick={() => { void bulkRequestRetest(finished); }}
          disabled={!finished.length || bulkBusy}
          className={BULK_BAR_BTN}
          title={why(finished, "Completed learners only")}
        >
          {label("Request for Retest", finished)}
        </button>
        {canRerun && (
          <button
            type="button"
            onClick={() => setRerunAsk(finished)}
            disabled={!finished.length || bulkBusy}
            className={BULK_BAR_BTN}
            title={why(finished, "Completed learners only")}
          >
            {label("Rerun", finished)}
          </button>
        )}
        <button
          type="button"
          onClick={() => setMessageGroup(begun)}
          disabled={!begun.length || bulkBusy}
          className={BULK_BAR_BTN}
          title={why(begun, "Learners who have started")}
        >
          {label("Send Message", begun)}
        </button>
        {canUnlock && (
          <button
            type="button"
            onClick={() => setUnlockGroup(sel)}
            disabled={bulkBusy}
            className={BULK_BAR_BTN_DANGER}
          >
            Unlock Assessment
          </button>
        )}
        {bulkBusy && <Loader2 className="h-3.5 w-3.5 animate-spin text-white/70" />}
      </>
    );
  };

  const isLoading = liveLoading || courseLoading;
  const anyError = liveError || null;

  if (!assessmentId) {
    return (
      <div className="p-10 text-center text-[13px] text-gray-400">
        Missing assessment reference.
      </div>
    );
  }

  const breadcrumbLabel = meta.typeLabel || (subcategory ? subcategory.replace(/_/g, " ") : "Assessment");
  // Where the exercise lives — module › topic › … › type › exercise. Each
  // level truncates on its own so none of them disappears.
  const crumbs = [moduleName, submoduleName, topicName, subtopicName, breadcrumbLabel, assessmentName]
    .map((c) => (c || "").trim())
    .filter(Boolean);

  return (
    // Whole-page scroll: no `h-full` cage, no inner overflow container. The
    // LMS shell's <main> is the scroll ancestor, so sticky offsets below use
    // top: 0 of that <main>. The Back/breadcrumb bar scrolls away with the
    // assessment summary; the search+filter row and the table header are the
    // two sticky layers.
    <div className="min-h-full bg-[#f6f8ff]">
      {/* A learner broke an enabled security setting: left the test tab,
          tried to copy or paste, left fullscreen, a face check failed… */}
      <SecurityAlerts
        alerts={securityAlerts}
        onDismiss={dismissSecurityAlert}
        onOpenLog={(studentId) => setActivityLog({ studentId })}
      />
      <div className="flex items-center gap-2.5 px-3 py-2.5 sm:px-6">
        <button
          type="button"
          onClick={goBack}
          className="flex shrink-0 items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-50 transition-colors"
        >
          <ArrowLeft size={12} /> Back
        </button>
        <nav aria-label="Breadcrumb" className="flex items-center text-[12px] text-gray-500 min-w-0 flex-1 overflow-hidden">
          <ol className="flex min-w-0 flex-nowrap items-center">
            {crumbs.map((crumb, i) => {
              const last = i === crumbs.length - 1;
              return (
                // Phones keep only the exercise; the full trail from sm up.
                <li key={`${crumb}-${i}`} className={`min-w-0 items-center ${last ? "flex" : "hidden sm:flex"}`}>
                  {i > 0 && <ChevronRight size={13} className="mx-0.5 shrink-0 text-gray-300" aria-hidden="true" />}
                  <span
                    title={crumb}
                    className={`truncate ${last
                      ? "max-w-[320px] font-semibold text-gray-800"
                      : "min-w-[48px] max-w-[180px] text-gray-500"}`}
                  >
                    {crumb}
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>
        {/* Share + kebab removed — trainer feedback: the header should not
            carry extra actions; the assessment header + report modal cover
            everything they need. The one action here is the Activity log. */}
        <button
          type="button"
          onClick={() => setActivityLog({ studentId: null })}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-violet-200 bg-white px-3 text-[12px] font-semibold text-violet-700 transition-colors hover:border-violet-300 hover:bg-violet-50"
          title="Everything the students did in this test: start, submits, tab switches, security, offline / online"
        >
          <History size={14} aria-hidden="true" />
          <span className="hidden sm:inline">Activity log</span>
        </button>
        {/* Only a You Do test has the rules that end one. */}
        {(canUnlock || terminatedStudents.length > 0) && (
          <button
            type="button"
            onClick={() => setTerminatedOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 text-[12px] font-semibold text-red-700 transition-colors hover:border-red-300 hover:bg-red-50"
            title="Students whose test was ended by a security rule (tab switches, face checks), with the reason"
            aria-label={`Terminated students: ${terminatedStudents.length}`}
          >
            <ShieldAlert size={14} aria-hidden="true" />
            <span className="hidden sm:inline">Terminated</span>
            {terminatedStudents.length > 0 && (
              <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10.5px] font-bold tabular-nums text-white">
                {terminatedStudents.length}
              </span>
            )}
          </button>
        )}
      </div>

      <div className="px-3 sm:px-5 pt-2 pb-6 flex flex-col gap-3">
        {reviewNeeded > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-amber-200 bg-amber-50 text-amber-800 text-[12.5px]">
            <AlertTriangle size={14} className="flex-shrink-0" />
            <span>
              <span className="font-semibold">{reviewNeeded}</span>{" "}
              {reviewNeeded === 1 ? "response needs" : "responses need"} manual review for scoring. Open a learner's submission to grade it.
            </span>
          </div>
        )}

        <AssessmentReportHeader
          title={assessmentName || "Session"}
          chips={meta.chips}
          startDate={headerStartDate}
          endDate={headerEndDate}
          imageUrl={courseData?.courseImage || undefined}
          counts={{
            total,
            notStarted: learnerStats.notStarted,
            inProgress: learnerStats.inProgress,
            completed: learnerStats.completed,
            terminated: learnerStats.terminated,
            present: learnerStats.present,
            absent: learnerStats.absent,
          }}
          // Popover behind the (i) icon next to the title — the full two
          // -column "Assessment Details" panel (General / Structure /
          // Difficulty / Grading / Programming / MCQ / Security). Every
          // field comes from the exercise document; the popover hides any
          // section whose data is missing so a bare-bones exercise still
          // renders a compact panel.
          details={assessmentDetails}
        />

        {anyError ? (
          <div className="p-8 text-center text-[13px] text-red-500">{anyError}</div>
        ) : (
          <StudentsResultTable
            graded={graded}
            students={tableStudents}
            batchOf={showBatchColumn ? (id) => batchesOf.get(id) : undefined}
            assessmentId={assessmentId}
            assessmentName={assessmentName || "Session"}
            courseData={courseData}
            courseId={courseId}
            isLoading={isLoading && studentsWithMarks.length === 0}
            onOpenReview={openReviewSubmission}
            onOpenDetailedView={openDetailedView}
            onRequestRetest={requestRetest}
            onOpenVideo={openVideoAssessment}
            onSendMessage={openSendMessage}
            onRerunStudent={canRerun ? ((student) => setRerunAsk(student)) : undefined}
            onUnlock={canUnlock ? ((student) => setUnlockTarget({ studentId: student.id, name: student.studentName })) : undefined}
            onOpenActivityLog={(student) => setActivityLog({ studentId: student.id })}
            onOpenTrust={watched ? ((student) => setTrustId(student.id)) : undefined}
            riskFilter={riskFilter}
            selectedIds={selectedIds}
            onSelectedIdsChange={setSelectedIds}
            renderBulkActions={renderBulkActions}
            search={search}
            statusFilter={statusFilter}
            attendanceFilter={attendanceFilter}
            toolbar={(
              <div className="sticky top-0 z-30 flex min-h-[52px] flex-wrap items-center justify-between gap-3 border-b border-indigo-100 bg-white px-3 py-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                  <h2 className="text-[15px] font-bold text-slate-950">Students</h2>
                  {/* One tab per batch — the list, counts and report follow it. */}
                  {showBatchTabs && (
                    <div role="tablist" aria-label="Batch" className="flex flex-wrap items-center gap-1">
                      {["all", ...batchNames].map((name) => {
                        const active = activeBatch === name;
                        return (
                          <button
                            key={name}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => { setBatchTab(name); setSelectedIds(new Set()); }}
                            className={`h-7 max-w-[160px] truncate rounded-md border px-2.5 text-[11px] font-medium transition-colors ${active
                              ? "border-violet-600 bg-violet-600 text-white"
                              : "border-indigo-100 bg-white text-slate-600 hover:border-violet-300 hover:text-violet-700"}`}
                            title={name === "all" ? "All batches" : name}
                          >
                            {name === "all" ? "All batches" : name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {/* Trial participants: shown only while this is ticked, and
                      then alone. They stay out of the counts and Export report. */}
                  {trialCount > 0 && (
                    <label
                      className={`inline-flex h-7 cursor-pointer select-none items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors ${showTrial
                        ? "border-amber-400 bg-amber-100 text-amber-900"
                        : "border-amber-200 bg-white text-amber-800 hover:border-amber-300 hover:bg-amber-50"}`}
                      title="Show only the trial participants. They are left out of the counts and Export report."
                    >
                      <input
                        type="checkbox"
                        checked={showTrial}
                        onChange={(e) => { setTrialOnly(e.target.checked); setSelectedIds(new Set()); }}
                        className="h-3.5 w-3.5 cursor-pointer accent-amber-600"
                      />
                      <FlaskConical size={12} aria-hidden="true" />
                      Trial ({trialCount})
                    </label>
                  )}
                  {/* Retest requests — Manage Users' Request List. */}
                  {canUnlock && (
                    <button
                      type="button"
                      onClick={() => setRequestsOpen(true)}
                      className="inline-flex h-7 items-center gap-1.5 rounded-md border border-indigo-100 bg-white px-2.5 text-[11px] font-medium text-slate-600 transition-colors hover:border-violet-300 hover:text-violet-700"
                      title="Retest requests from students — unlock the assessment for them"
                    >
                      <ClipboardList size={12} aria-hidden="true" />
                      Request List
                      {pendingRequests > 0 && (
                        <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">
                          {pendingRequests}
                        </span>
                      )}
                    </button>
                  )}
                </div>
                <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2 sm:w-auto">
                  <div className="relative w-full min-w-0 sm:w-auto">
                    <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, email, or register no."
                      className="h-8 w-full sm:w-[min(250px,24vw)] sm:min-w-[160px] rounded-md border border-indigo-100 bg-white pl-8 pr-2.5 text-[11px] text-slate-800 outline-none placeholder:text-slate-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
                    />
                  </div>
                  <StatusSelect
                    label="Filter by attendance"
                    value={attendanceFilter}
                    onChange={setAttendanceFilter}
                    options={ATTENDANCE_OPTIONS}
                  />
                  <StatusSelect
                    label="Filter by status"
                    value={statusFilter}
                    onChange={setStatusFilter}
                    options={STATUS_OPTIONS}
                  />
                  {watched && (
                    <StatusSelect
                      label="Filter by risk"
                      value={riskFilter}
                      onChange={setRiskFilter}
                      options={RISK_OPTIONS}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setRerunAsk(null)}
                    disabled={!canRerun}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-indigo-100 bg-white text-indigo-600 transition-colors hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                    title={canRerun ? "Rerun scoring for all students" : "Loading exercise details"}
                    aria-label="Rerun scoring for all students"
                  >
                    <Zap size={14} strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-violet-600 px-3 text-[11px] font-semibold text-white transition-colors hover:bg-violet-700"
                    title="Generate and export a learner report"
                  >
                    <FileBarChart2 size={13} strokeWidth={2} />
                    Export report
                  </button>
                </div>
              </div>
            )}
          />
        )}
      </div>

      {/* Send-Message modal — mounted once at the page level so the row's
          re-renders during the live-dashboard poll never remount it and
          drop the trainer's in-flight text. */}
      <MessageStudentModal
        student={messageStudent}
        students={messageGroup}
        onClose={() => { setMessageStudent(null); setMessageGroup(null); }}
        onSend={sendMessage}
      />

      {/* Request List + Unlock — Manage Users' own, opened from the toolbar
          and the row ⋮ menu. Unlock sits above the Request List. */}
      <ActivityLogModal
        open={!!activityLog}
        onClose={() => setActivityLog(null)}
        assessmentId={assessmentId}
        assessmentName={assessmentName || "Session"}
        exercise={exercise}
        students={studentsWithMarks}
        studentId={activityLog?.studentId ?? null}
      />

      {/* The Activity log opens above it. */}
      <TrustReportModal
        student={(trustId && studentsWithMarks.find((s) => s.id === trustId)) || null}
        assessmentId={assessmentId}
        assessmentName={assessmentName || "Session"}
        exercise={exercise}
        onClose={() => setTrustId(null)}
        onOpenLog={(student) => setActivityLog({ studentId: student.id })}
        onOpenReview={openReviewSubmission}
        onOpenVideo={openVideoAssessment}
      />

      <TerminatedListModal
        open={terminatedOpen}
        assessmentName={assessmentName || "Session"}
        students={terminatedStudents}
        batchOf={(id) => batchesOf.get(id)}
        covered={!!(unlockTarget || unlockGroup || messageStudent || messageGroup || activityLog)}
        onUnlock={canUnlock ? ((list) => (list.length === 1
          ? setUnlockTarget({ studentId: list[0].id, name: list[0].studentName })
          : setUnlockGroup(list))) : undefined}
        onSendMessage={(list) => (list.length === 1 ? setMessageStudent(list[0]) : setMessageGroup(list))}
        onOpenActivityLog={(student) => setActivityLog({ studentId: student.id })}
        onClose={() => setTerminatedOpen(false)}
      />

      <RequestListModal
        open={requestsOpen}
        assessmentName={assessmentName || "Session"}
        requests={requests}
        loading={requestsQuery.isPending}
        refreshing={requestsQuery.isFetching}
        unlockOpen={!!(unlockTarget || unlockGroup)}
        onRefresh={() => { void requestsQuery.refetch(); }}
        onUnlock={setUnlockTarget}
        onClose={() => setRequestsOpen(false)}
      />
      {(unlockTarget || unlockGroup) && (
        <UnlockModal
          name={unlockGroup
            ? (unlockGroup.length === 1 ? unlockGroup[0].studentName : `${unlockGroup.length} selected students`)
            : unlockTarget?.name || ""}
          plural={!!unlockGroup && unlockGroup.length > 1}
          requireSchedule={unlockNeedsWindow}
          loading={unlocking}
          onClose={() => { if (!unlocking) { setUnlockTarget(null); setUnlockGroup(null); } }}
          onConfirm={handleUnlock}
        />
      )}

      {/* Learner detail overlay — the programming-assessment quick report
          triggered by ⋮ → Detailed View. Reads from the same course-data
          payload the report already fetched, so no extra network round-trip
          is needed to open it. */}
      <LearnerDetailModal
        graded={graded}
        open={!!detailStudent}
        student={detailStudent}
        courseData={roster}
        courseId={courseId}
        exerciseId={assessmentId}
        assessmentName={assessmentName || "Session"}
        chips={meta.chips}
        startDate={headerStartDate}
        onClose={() => setDetailStudent(null)}
        onOpenReview={(studentId) => openReviewSubmission(studentId)}
      />

      {/* Rerun — Yes/No gate first, then the real panel. Both are mounted
          once here (not per row) so a row re-render during the live poll
          can't tear down a rerun that is mid-flight. `rerunAsk === null`
          means "all students"; a StudentProgress means just that learner. */}
      <RerunConfirmDialog
        open={rerunAsk !== undefined}
        studentName={rerunName(rerunAsk)}
        onNo={() => setRerunAsk(undefined)}
        onYes={() => { setRerunRun(rerunAsk ?? null); setRerunAsk(undefined); }}
      />
      {rerunRun !== undefined && rerunLocation && (
        <RerunDialog
          open
          onClose={() => setRerunRun(undefined)}
          courseId={courseId}
          exerciseId={assessmentId}
          category={rerunLocation.category}
          subcategory={rerunLocation.subcategory}
          nodeId={nodeId}
          nodeType={nodeType || "topic"}
          singleUserId={Array.isArray(rerunRun) ? undefined : rerunRun?.id}
          singleUserName={Array.isArray(rerunRun) ? undefined : rerunRun?.studentName}
          userIds={rerunUserIds}
          onCompleted={() => {
            if (Array.isArray(rerunRun)) setSelectedIds(new Set());
            // New scores live in the courses-data payload the marks pipeline
            // reads, so refetch it — otherwise the table keeps showing the
            // pre-rerun marks until the trainer reloads the page.
            queryClient.invalidateQueries({ queryKey: ["course", courseId] });
          }}
        />
      )}

      {/* Generate Report — replaces the old Export dropdown. Reuses the
          same students-with-marks list the underlying table renders so the
          modal's filters and exports agree with the on-screen data. */}
      <ReportGenerateModal
        graded={graded}
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        students={reportStudents}
        courseData={courseData}
        courseId={courseId}
        exerciseId={assessmentId}
        assessmentName={assessmentName || "Session"}
      />
    </div>
  );
}
