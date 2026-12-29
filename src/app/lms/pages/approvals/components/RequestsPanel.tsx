"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import TableFooter from "@/app/lms/shared/listing/TableFooter";
import DataTable from "@/app/lms/shared/listing/DataTable";
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { api } from "@/app/lms/pages/clientmanagement/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { readStoredUserData } from "@/app/lms/shared/ui/navItems";
import { fmtDateTime, itemType, type ApprovalRequestRow, type ApprovalState, type ApprovalStepView } from "./approvalShared";
import StatusPill from "./StatusPill";
import { CourseCell, DateCell, TwoLines } from "./cells";
import { useColumnPick, type PickableColumn } from "./ColumnsMenu";

type View = "sent" | "reviewed";
type Decision = "approved" | "rejected";

/** The line under the status: whose turn it is, or why it was rejected. */
const statusNote = (row: ApprovalRequestRow): string => {
    if (row.status === "rejected") return row.steps.find((s) => s.status === "rejected")?.comment || "";
    if (row.status === "not_sent") {
        return row.kind === "structure" ? "Click Finish in Course Structure to send it"
            : row.kind === "feedback" ? "Sent once it has questions" : "Sent once its questions are complete";
    }
    if (row.status !== "in_progress") return "";
    const step = row.steps[row.currentStep - 1];
    return step ? `Waiting for ${step.userName || step.roleName}` : "";
};

/** The line under the user's own decision: where the item stands after it. */
const decisionNote = (row: ApprovalRequestRow): string => {
    if (row.myDecision === "approved" && row.status === "rejected") {
        const by = row.steps.find((s) => s.status === "rejected");
        return `Rejected later by ${by?.decidedByName || by?.userName || "another approver"}`;
    }
    return statusNote(row);
};

/** Who approved or rejected so far, first level first. */
const deciders = (row: ApprovalRequestRow) => row.steps.filter((s) => s.status === "approved" || s.status === "rejected");

// My Requests (view "sent") and Approvals Status (view "reviewed"): everything
// the signed-in user sent for approval, or decided on — which client and
// course, and whether it was approved, rejected or waits.
export default function RequestsPanel({ view }: { view: View }) {
    const [userId] = useState<string | null>(() => readStoredUserData()?._id ?? null);
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<ApprovalState | "all">("all");
    const [decision, setDecision] = useState<Decision | "all">("all");
    const [course, setCourse] = useState("all");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);

    const query = useQuery<{ data: ApprovalRequestRow[] }>({
        queryKey: queryKeys.approvals.history(userId, view),
        queryFn: () => api.get(`/approval-requests/history?view=${view}`),
        enabled: !!userId,
        refetchOnMount: "always",
    });
    const rows = useMemo(() => query.data?.data ?? [], [query.data]);

    const courses = useMemo(() => {
        const names = new Map(rows.map((r) => [
            String(r.courseId), [r.clientName, r.courseName || "Untitled course"].filter(Boolean).join(" · "),
        ]));
        return [...names].sort((a, b) => a[1].localeCompare(b[1]));
    }, [rows]);

    const q = search.trim().toLowerCase();
    const inScope = rows.filter((r) => (course === "all" || String(r.courseId) === course)
        && (!q || [r.title, r.courseName, r.clientName].some((t) => (t || "").toLowerCase().includes(q))));
    const filtered = inScope.filter((r) => view === "reviewed"
        ? decision === "all" || r.myDecision === decision
        : status === "all" || r.status === status);
    const decided = (d: Decision) => inScope.filter((r) => r.myDecision === d).length;
    const count = (s: ApprovalState) => inScope.filter((r) => r.status === s).length;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const from = (safePage - 1) * pageSize;
    const isFiltered = Boolean(q) || status !== "all" || decision !== "all" || course !== "all";

    const DATE = "px-3 text-left align-middle whitespace-nowrap";
    const sent = view === "sent";
    // The percentages add up to 100 with every column on, and stretch
    // when some are off, so the table never needs to scroll sideways.
    const { shown, menu } = useColumnPick<ApprovalRequestRow>(view, [
        {
            key: "item", label: "Item", show: "always", className: "w-[17%] py-1.5 pl-5 pr-3 text-left align-middle",
            render: (r) => <TwoLines top={r.title} under={itemType(r)} />,
        },
        {
            key: "course", label: "Course", show: "default", className: "w-[17%] px-3 text-left align-middle",
            render: (r) => <CourseCell course={r.courseName} client={r.clientName} logo={r.clientLogo} />,
        },
        {
            key: "status", label: sent ? "Status" : "Your decision", show: "always", className: "w-[14%] px-3 py-1.5 text-left align-middle",
            render: (r) => {
                const note = sent ? statusNote(r) : decisionNote(r);
                return (
                    <div className="min-w-0">
                        <StatusPill status={(!sent && r.myDecision) || r.status} />
                        {note && <span className="block truncate text-2xs text-subtle mt-0.5" title={note}>{note}</span>}
                    </div>
                );
            },
        },
        ...(sent ? [] : [{
            key: "by", label: "Sent by", show: "default", className: "w-[9%] px-3 text-left align-middle",
            render: (r) => {
                const name = r.submittedBy.name || r.submittedBy.email || "—";
                return <span className="block truncate" title={name}>{name}</span>;
            },
        } satisfies PickableColumn<ApprovalRequestRow>]),
        {
            key: "sentOn", label: "Sent on", show: "default", className: `w-[9%] ${DATE}`,
            render: (r) => <DateCell at={r.status === "not_sent" ? null : r.submittedAt} />,
        },
        {
            key: "decidedBy", label: "Decided by", show: sent ? "default" : "extra", className: "w-[10%] px-3 text-left align-middle",
            render: (r) => {
                const name = (s: ApprovalStepView) => s.decidedByName || s.userName || s.roleName;
                const all = deciders(r).map((s) => `${name(s)}: ${s.status} on ${fmtDateTime(s.decidedAt ?? undefined)}`);
                return <span className="block truncate" title={all.join("\n")}>{deciders(r).map(name).join(", ") || "—"}</span>;
            },
        },
        {
            key: "decidedOn", label: "Decided on", show: "default", className: `w-[10%] ${DATE}`,
            render: (r) => <DateCell at={sent ? deciders(r).at(-1)?.decidedAt : r.myDecidedAt} />,
        },
        {
            key: "level", label: "Level", show: "extra", className: "w-[6%] px-3 text-left align-middle",
            render: (r) => <span className="whitespace-nowrap">{r.currentStep} of {r.totalSteps}</span>,
        },
        {
            key: "actions", label: "", show: "always", className: "w-[8%] pl-1 pr-3 text-right align-middle whitespace-nowrap",
            render: (r) => (
                <Link
                    href={r.href}
                    aria-label={`Open ${r.title}`}
                    className="inline-flex items-center h-7 px-2.5 rounded-chip border border-brand-500/30 bg-brand-wash text-brand-strong text-2xs font-semibold hover:bg-brand-100 transition-colors"
                >
                    Open
                </Link>
            ),
        },
    ]);

    // The filter by outcome: every choice in sight, with how many it has.
    const outcomes: { value: string; label: string; n: number }[] = sent
        ? [
            { value: "all", label: "All", n: inScope.length },
            { value: "in_progress", label: "Waiting", n: count("in_progress") },
            { value: "approved", label: "Approved", n: count("approved") },
            { value: "rejected", label: "Rejected", n: count("rejected") },
            ...(count("not_sent") > 0 || status === "not_sent" ? [{ value: "not_sent", label: "Not finished", n: count("not_sent") }] : []),
        ]
        : [
            { value: "all", label: "All", n: inScope.length },
            { value: "approved", label: "Approved", n: decided("approved") },
            { value: "rejected", label: "Rejected", n: decided("rejected") },
        ];
    const outcome = sent ? status : decision;
    const setOutcome = (v: string) => {
        if (sent) setStatus(v as ApprovalState | "all");
        else setDecision(v as Decision | "all");
        setPage(1);
    };

    const pick = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

    return (
        <>
            <div role="group" aria-label={sent ? "Filter by status" : "Filter by your decision"} className="shrink-0 mb-3 flex flex-wrap gap-2">
                {outcomes.map((o) => (
                    <button
                        key={o.value}
                        type="button"
                        aria-pressed={outcome === o.value}
                        onClick={() => setOutcome(o.value)}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${outcome === o.value ? "border-brand-strong bg-brand-wash text-brand-strong" : "border-hairline-strong bg-surface text-body hover:bg-row-hover"}`}
                    >
                        {o.label} <span className="font-medium tabular-nums opacity-80">{o.n}</span>
                    </button>
                ))}
            </div>
            <div className="shrink-0 mb-3 flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-faint pointer-events-none" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => pick(setSearch)(e.target.value)}
                        placeholder="Search client, course, or item..."
                        aria-label="Search"
                        className="w-full h-9 pl-8 pr-3 rounded-md border border-hairline-strong bg-surface text-xs text-body placeholder:text-faint focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                </div>
                <Select value={course} onValueChange={pick(setCourse)}>
                    <SelectTrigger aria-label="Filter by course" className="h-9 min-w-[180px] max-w-[260px] rounded-md border-hairline">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-[280px]">
                        <SelectItem value="all">All courses</SelectItem>
                        {courses.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
                    </SelectContent>
                </Select>
                <div className="sm:ml-auto">{menu}</div>
            </div>

            <div className="flex flex-1 min-h-0 flex-col">
                {query.isError ? (
                    <div className="flex-1 min-h-[200px] flex items-center justify-center text-sm text-red-600">
                        {query.error.message || "Could not load your requests"}
                    </div>
                ) : (
                    <DataTable<ApprovalRequestRow>
                        rows={filtered.slice(from, from + pageSize)}
                        columns={shown}
                        rowKey={(r) => `${r.source}-${r.id}`}
                        sortKey={null}
                        sortDir="asc"
                        onSort={() => {}}
                        isLoading={query.isPending}
                        isFiltered={isFiltered}
                        fillHeight
                        fixedLayout
                        mobileMinWidthClass="min-w-[600px]"
                        emptyTitle={isFiltered ? "Nothing matches these filters" : view === "sent" ? "You have not sent anything for approval" : "You have not approved or rejected anything yet"}
                        emptyHint={isFiltered ? "Try widening them to see more." : "It will appear here with its status."}
                    />
                )}
                <TableFooter
                    from={filtered.length === 0 ? 0 : from + 1}
                    to={Math.min(from + pageSize, filtered.length)}
                    total={filtered.length}
                    pageSize={pageSize}
                    onPageSize={pick(setPageSize)}
                    currentPage={safePage}
                    totalPages={totalPages}
                    onPage={setPage}
                />
            </div>
        </>
    );
}
