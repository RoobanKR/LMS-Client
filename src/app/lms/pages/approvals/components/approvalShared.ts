export interface PendingApproval {
    exerciseId: string;
    exerciseName?: string;
    // The exercise's own type tag (e.g. "mcq", "programming") — used only
    // to break a tie in the Type column: we prefer the tabType-derived
    // Assessment/Assignment label below and fall back to this string for
    // exotic exercise types.
    exerciseType?: string;
    courseId?: string;
    // Enriched by the server (2026-09-04) so the Pending Approvals table can
    // render Client + Course + Submitter without a per-row lookup.
    courseName?: string;
    clientId?: string;
    clientName?: string;
    clientLogo?: string;
    submittedBy?: { userId?: string | null; name?: string; email?: string };
    tabType?: string;
    subcategory?: string;
    step?: { order?: number; roleName?: string; userId?: string | null; userName?: string };
    currentStep?: number;
    totalSteps?: number;
    initiatedAt?: string;
    // > 0 means the trainer re-requested approval after a reject.
    resubmissionCount?: number;
    approvalScope?: string;
    // Set for everything that is not an exercise: its request and what it is.
    requestId?: string;
    kind?: ApprovalKind;
}

export type ApprovalKind = "exercise" | "structure" | "calendar" | "resource" | "feedback";
export type ApprovalState = "in_progress" | "approved" | "rejected" | "not_sent";

export interface ApprovalStepView {
    order: number;
    roleName: string;
    userName: string;
    status: "waiting" | "pending" | "approved" | "rejected";
    decidedByName: string;
    decidedAt: string | null;
    comment: string;
}

// One row of GET /approval-requests/pending and /approval-requests/history.
export interface ApprovalRequestRow {
    id: string;
    source: "request" | "exercise";
    kind: ApprovalKind;
    title: string;
    tabType: string;
    subcategory: string;
    courseId: string;
    courseName: string;
    clientId: string;
    clientName: string;
    clientLogo: string;
    status: ApprovalState;
    currentStep: number;
    totalSteps: number;
    steps: ApprovalStepView[];
    submittedBy: { userId: string | null; name: string; email: string };
    submittedAt: string | null;
    resubmissionCount: number;
    href: string;
    // The history lists have a row for each time an item was sent: which time
    // this is, and whether it was sent again since.
    round?: number;
    past?: boolean;
    // Only in the list of what the signed-in user decided.
    myDecision?: "approved" | "rejected";
    myDecidedAt?: string | null;
}

export type ApprovalTab = "queue" | "requests" | "status";

/** The Approvals page, open on one of its tabs. */
export const approvalsUrl = (tab: ApprovalTab): string =>
    tab === "queue" ? "/lms/pages/approvals" : `/lms/pages/approvals?tab=${tab}`;

/** An item's link, telling the page it opens which tab to come back to. */
export const openFrom = (href: string, tab: ApprovalTab): string => {
    const [path, query] = href.split("?");
    const params = new URLSearchParams(query);
    params.set("from", approvalsUrl(tab));
    return `${path}?${params}`;
};

export const fmtDate = (iso?: string): string => {
    if (!iso) return "—";
    const d = new Date(iso);
    return isNaN(d.getTime())
        ? "—"
        : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
};

export const fmtTime = (iso?: string): string => {
    const d = iso ? new Date(iso) : null;
    return d && !isNaN(d.getTime()) ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
};

/** "29 Dec, 10:37 AM" */
export const fmtDateTime = (iso?: string): string => [fmtDate(iso), fmtTime(iso)].filter(Boolean).join(", ");

export const tabLabel = (t?: string): string =>
    t === "You_Do" ? "Assessment" : t === "We_Do" ? "Assignment" : t || "—";

const KIND_LABEL: Partial<Record<ApprovalKind, string>> = {
    structure: "Course Structure",
    calendar: "Program Calendar",
    resource: "Resource",
    feedback: "Feedback",
};

/** What an item is, for the Type column and filter. */
export const itemType = (row: { kind?: ApprovalKind; tabType?: string }): string =>
    (row.kind && KIND_LABEL[row.kind]) || tabLabel(row.tabType);
