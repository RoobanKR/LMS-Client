"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import TableFooter from "@/app/lms/shared/listing/TableFooter";
import DataTable, { type Column } from "@/app/lms/shared/listing/DataTable";
import { ClientAvatar } from "@/app/lms/pages/servicemapping/components/workspaceShared";
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { api } from "@/app/lms/pages/clientmanagement/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { readStoredUserData } from "@/app/lms/shared/ui/navItems";
import { fmtDate, itemType, type ApprovalRequestRow, type ApprovalState } from "./approvalShared";
import StatusPill from "./StatusPill";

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
    return step ? `With ${step.userName || step.roleName}` : "";
};

/** The line under the user's own decision: where the item stands after it. */
const decisionNote = (row: ApprovalRequestRow): string => {
    if (row.myDecision === "approved" && row.status === "rejected") {
        const by = row.steps.find((s) => s.status === "rejected");
        return `Rejected later by ${by?.decidedByName || by?.userName || "another approver"}`;
    }
    return statusNote(row);
};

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

    const columns: Column<ApprovalRequestRow>[] = [
        {
            key: "client", label: "Client", className: "w-[16%] pl-5 pr-3 text-left align-middle",
            render: (r) => (
                <div className="flex items-center gap-2 min-w-0">
                    <ClientAvatar name={r.clientName || "—"} size="sm" logoUrl={r.clientLogo || undefined} />
                    <span className="block truncate" title={r.clientName}>{r.clientName || "—"}</span>
                </div>
            ),
        },
        {
            key: "course", label: "Course", className: "w-[16%] px-3 text-left align-middle",
            render: (r) => <span className="block truncate" title={r.courseName}>{r.courseName || "—"}</span>,
        },
        {
            key: "item", label: "Item", className: "w-[20%] px-3 text-left align-middle",
            render: (r) => (
                <div className="min-w-0">
                    <span className="block truncate" title={r.title}>{r.title}</span>
                    <span className="block truncate text-2xs text-subtle">{itemType(r)}</span>
                </div>
            ),
        },
        {
            key: "status", label: view === "sent" ? "Status" : "Your decision", className: "w-[19%] px-3 text-left align-middle",
            render: (r) => {
                const note = view === "sent" ? statusNote(r) : decisionNote(r);
                return (
                    <div className="min-w-0">
                        <StatusPill status={(view === "reviewed" && r.myDecision) || r.status} />
                        {note && <span className="block truncate text-2xs text-subtle mt-0.5" title={note}>{note}</span>}
                    </div>
                );
            },
        },
        view === "sent"
            ? {
                key: "level", label: "Level", className: "w-[10%] px-3 text-left align-middle",
                render: (r) => <span className="text-body whitespace-nowrap">{r.currentStep} of {r.totalSteps}</span>,
            }
            : {
                key: "by", label: "Submitted by", className: "w-[10%] px-3 text-left align-middle",
                render: (r) => {
                    const name = r.submittedBy.name || r.submittedBy.email || "—";
                    return <span className="block truncate" title={name}>{name}</span>;
                },
            },
        {
            key: "date",
            label: view === "sent" ? "Submitted on" : decision === "all" ? "Decided on" : decision === "approved" ? "Approved on" : "Rejected on",
            className: "w-[10%] px-3 text-left align-middle whitespace-nowrap",
            render: (r) => <span className="tabular-nums text-body">{fmtDate((view === "sent" ? r.submittedAt : r.myDecidedAt) ?? undefined)}</span>,
        },
        {
            key: "actions", label: "Actions", className: "w-[9%] pl-3 pr-5 text-right align-middle whitespace-nowrap",
            render: (r) => (
                <Link
                    href={r.href}
                    className="inline-flex items-center h-7 px-2.5 rounded-chip border border-brand-500/30 bg-brand-wash text-brand-strong text-2xs font-semibold hover:bg-brand-100 transition-colors"
                >
                    Open
                </Link>
            ),
        },
    ];

    const pick = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

    return (
        <>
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
                {view === "reviewed" ? (
                    <Select value={decision} onValueChange={(v) => pick(setDecision)(v as Decision | "all")}>
                        <SelectTrigger aria-label="Filter by your decision" className="h-9 min-w-[210px] rounded-md border-hairline">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Approved and rejected ({decided("approved") + decided("rejected")})</SelectItem>
                            <SelectItem value="approved">Approved by me ({decided("approved")})</SelectItem>
                            <SelectItem value="rejected">Rejected by me ({decided("rejected")})</SelectItem>
                        </SelectContent>
                    </Select>
                ) : <Select value={status} onValueChange={(v) => pick(setStatus)(v as ApprovalState | "all")}>
                    <SelectTrigger aria-label="Filter by status" className="h-9 min-w-[150px] rounded-md border-hairline">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="all">All statuses ({inScope.length})</SelectItem>
                        <SelectItem value="in_progress">Waiting ({count("in_progress")})</SelectItem>
                        <SelectItem value="approved">Approved ({count("approved")})</SelectItem>
                        <SelectItem value="rejected">Rejected ({count("rejected")})</SelectItem>
                        {count("not_sent") > 0 && <SelectItem value="not_sent">Not finished ({count("not_sent")})</SelectItem>}
                    </SelectContent>
                </Select>}
            </div>

            <div className="flex flex-1 min-h-0 flex-col">
                {query.isError ? (
                    <div className="flex-1 min-h-[200px] flex items-center justify-center text-sm text-red-600">
                        {query.error.message || "Could not load your requests"}
                    </div>
                ) : (
                    <DataTable<ApprovalRequestRow>
                        rows={filtered.slice(from, from + pageSize)}
                        columns={columns}
                        rowKey={(r) => `${r.source}-${r.id}`}
                        sortKey={null}
                        sortDir="asc"
                        onSort={() => {}}
                        isLoading={query.isPending}
                        isFiltered={isFiltered}
                        fillHeight
                        fixedLayout
                        minTableWidth={1040}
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
