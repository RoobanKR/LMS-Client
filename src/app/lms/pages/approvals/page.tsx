"use client";

/**
 * Admin-side Approvals — three tabs:
 *
 *   • Need My Approval          — approvals waiting on the signed-in user.
 *   • Sent by Me                — what the signed-in user sent for approval,
 *                                 with where each one stands.
 *   • Approved / Rejected by Me — what the signed-in user decided.
 *
 * Who approves a course is picked in Course Setup › Approvals, or from the
 * course's Course Actions › Approvals.
 *
 * Layout: the shared "non-scrolling shell + inner scrollable table body +
 * sticky pager footer" recipe (as used by Client Management / Service
 * Mapping). Auto-fit page size measures the card + footer at runtime so
 * the visible row count matches the viewport height and rows never spill
 * behind an internal scrollbar.
 */

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import DashboardLayout from "../../component/layout";
import PendingPanel from "./components/PendingPanel";
import RequestsPanel from "./components/RequestsPanel";
import { usePendingApprovals } from "./components/usePendingApprovals";
import { approvalsUrl, type ApprovalTab } from "./components/approvalShared";

const ABOUT: Record<ApprovalTab, string> = {
    queue: "These wait for your decision. Click Review to approve or reject.",
    requests: "What you sent for approval, and where it stands now.",
    status: "What you approved or rejected.",
};

export default function ApprovalsPage() {
    return <Suspense fallback={null}><Approvals /></Suspense>;
}

function Approvals() {
    // The open tab lives in the URL, so coming back from an item lands on it.
    const asked = useSearchParams().get("tab");
    const tab: ApprovalTab = asked === "requests" || asked === "status" ? asked : "queue";
    const waiting = usePendingApprovals().items.length;

    const tabBtn = (id: ApprovalTab, label: string, count = 0) => (
        <button
            type="button"
            onClick={() => window.history.replaceState(null, "", approvalsUrl(id))}
            aria-pressed={tab === id}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 sm:px-3.5 py-2 text-sm rounded-t-md border-b-2 -mb-px transition-colors ${
                tab === id
                    ? "border-orange-500 text-orange-700 font-bold"
                    : "border-transparent text-gray-500 hover:text-gray-800"
            }`}
        >
            {label}
            {count > 0 && (
                <span className="min-w-5 rounded-full bg-brand-500 px-1.5 text-center text-2xs font-semibold leading-5 text-white tabular-nums">{count}</span>
            )}
        </button>
    );

    return (
        <DashboardLayout>
            {/* Root flex column — consumes <main>'s bounded height so children
                can share it. h-full/min-h-0/flex-col are all load-bearing. */}
            <div className="flex flex-col h-full min-h-0 min-w-0 p-4 sm:p-6 max-w-6xl">
                {/* Title header — single heading, Client Management size. */}
                <div className="shrink-0 mb-4">
                    <h1 className="text-base sm:text-lg font-semibold text-heading tracking-[-0.01em]">
                        Approvals
                    </h1>
                </div>

                <div className="shrink-0 flex gap-1 border-b border-gray-200 mb-3 overflow-x-auto overflow-y-hidden">
                    {tabBtn("queue", "Need My Approval", waiting)}
                    {tabBtn("requests", "Sent by Me")}
                    {tabBtn("status", "Approved / Rejected by Me")}
                </div>

                <p className="shrink-0 mb-3 text-sm text-subtle">{ABOUT[tab]}</p>

                {/* ── Need My Approval: flat table (redesigned 2026-09-04) ── */}
                {tab === "queue" && <PendingPanel />}

                {tab === "requests" && <RequestsPanel key="sent" view="sent" />}

                {tab === "status" && <RequestsPanel key="reviewed" view="reviewed" />}
            </div>
        </DashboardLayout>
    );
}
