import type { ApprovalState } from "./approvalShared";

const LOOK: Record<ApprovalState, [string, string]> = {
    in_progress: ["Waiting", "bg-amber-50 text-amber-700 border-amber-200"],
    approved: ["Approved", "bg-emerald-50 text-emerald-700 border-emerald-200"],
    rejected: ["Rejected", "bg-red-50 text-red-700 border-red-200"],
    not_sent: ["Not finished", "bg-ink-100 text-ink-700 border-hairline"],
};

export default function StatusPill({ status }: { status: ApprovalState }) {
    const [label, look] = LOOK[status];
    return (
        <span className={`inline-flex items-center h-[20px] px-2 rounded-chip border text-2xs font-semibold whitespace-nowrap ${look}`}>
            {label}
        </span>
    );
}
