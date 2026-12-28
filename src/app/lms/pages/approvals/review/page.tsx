"use client";

import { Suspense, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import DashboardLayout from "../../../component/layout";
import { api } from "@/app/lms/pages/clientmanagement/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { readStoredUserData } from "@/app/lms/shared/ui/navItems";
import { fmtDate, itemType, type ApprovalRequestRow, type ApprovalStepView } from "../components/approvalShared";
import StatusPill from "../components/StatusPill";

const PdfPreview = dynamic(
    () => import("@/app/lms/pages/courses/coursesdetailedview/components/UploadedPdfPreview"),
    { ssr: false },
);

// One request (course structure, program calendar, resource or feedback): what
// was made, how far its approval is, and the decision. Exercises are reviewed
// on the View Resources page instead.

type Session = { slotId?: string; kind?: string; name?: string; startTime?: string; endTime?: string; trainer?: string };
type Content = {
    nodes?: { id: string; type: string; title: string; under: string }[];
    startDate?: string; phase?: string; sessions?: Session[]; deviations?: { date?: string; reason?: string }[]; changedFromApproved?: boolean;
    description?: string; endDate?: string; batchName?: string; trainerName?: string;
    questions?: { text: string; type: string; category: string; required: boolean }[];
    isPage?: boolean; name?: string; html?: string; fileType?: string; url?: string;
};
type RequestDetail = ApprovalRequestRow & {
    nodeTitle: string; revision: number; content: Content | null; sourceUrl: string; canDecide: boolean; canResubmit: boolean;
};

const NODE_LABEL: Record<string, string> = { module: "Module", submodule: "Submodule", topic: "Topic", subtopic: "Subtopic" };
const LIST = "divide-y divide-hairline rounded-lg border border-hairline";

function ContentView({ request }: { request: RequestDetail }) {
    const c = request.content;
    if (!c) return <p className="text-sm text-subtle">This item no longer exists in the course.</p>;

    if (request.kind === "structure") {
        return (
            <ul className={LIST}>
                {c.nodes?.map((n) => (
                    <li key={n.id} className="flex flex-wrap items-baseline gap-x-3 px-4 py-2.5 text-sm">
                        <span className="w-20 shrink-0 text-xs text-subtle">{NODE_LABEL[n.type]}</span>
                        <span className="font-medium text-heading">{n.title}</span>
                        {n.under && <span className="text-xs text-subtle">in {n.under}</span>}
                    </li>
                ))}
            </ul>
        );
    }
    if (request.kind === "calendar") {
        return (
            <div className="space-y-3 text-sm">
                {c.changedFromApproved && <p className="text-subtle">Students keep seeing the last approved calendar until this one is approved.</p>}
                <p><span className="text-subtle">Starts</span> <span className="font-medium text-heading">{c.startDate || "—"}</span></p>
                {!!c.sessions?.length && (
                    <ul className={LIST}>
                        {c.sessions.map((s, i) => (
                            <li key={s.slotId || i} className="flex flex-wrap items-baseline gap-x-3 px-4 py-2.5">
                                <span className="w-28 shrink-0 tabular-nums text-xs text-subtle">{s.startTime} – {s.endTime}</span>
                                <span className="font-medium text-heading">{s.name || (s.kind === "break" ? "Break" : "Session")}</span>
                                {s.trainer && <span className="text-xs text-subtle">{s.trainer}</span>}
                            </li>
                        ))}
                    </ul>
                )}
                {!!c.deviations?.length && (
                    <div>
                        <p className="mb-1 text-subtle">Changed days</p>
                        <ul className={LIST}>
                            {c.deviations.map((d, i) => <li key={i} className="px-4 py-2.5">{d.date} {d.reason && `· ${d.reason}`}</li>)}
                        </ul>
                    </div>
                )}
            </div>
        );
    }
    if (request.kind === "feedback") {
        return (
            <div className="space-y-3 text-sm">
                <p className="text-body">
                    {[c.batchName, c.trainerName, `${fmtDate(c.startDate)} to ${c.endDate ? fmtDate(c.endDate) : "no end date"}`].filter(Boolean).join(" · ")}
                </p>
                {c.description && <p className="text-body">{c.description}</p>}
                <ol className={LIST}>
                    {c.questions?.map((question, i) => (
                        <li key={i} className="px-4 py-2.5">
                            <span className="text-heading">{i + 1}. {question.text}</span>
                            <span className="ml-2 text-xs text-subtle">{question.type}{question.required ? " · required" : ""}</span>
                        </li>
                    ))}
                </ol>
            </div>
        );
    }
    const place = [request.nodeTitle, request.tabType.replace("_", " "), request.subcategory].filter(Boolean).join(" › ");
    const openable = /^https?:\/\//i.test(c.url || "");
    return (
        <div className="space-y-3 text-sm">
            <p className="text-subtle">{place}</p>
            {c.isPage ? (
                // The page's own HTML: shown without scripts or access to this app.
                <iframe title={c.name} sandbox="" srcDoc={c.html} className="h-[55vh] w-full rounded-lg border border-hairline bg-white" />
            ) : (
                <>
                    {c.description && <p className="text-body">{c.description}</p>}
                    {openable && c.fileType?.startsWith("image/") && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.url} alt={c.name} className="max-h-[55vh] rounded-lg border border-hairline" />
                    )}
                    {openable && c.fileType === "application/pdf" && (
                        <PdfPreview url={c.url!} name={c.name || ""} />
                    )}
                    {openable && c.fileType?.startsWith("video/") && (
                        <video src={c.url} controls className="max-h-[55vh] w-full rounded-lg bg-black" />
                    )}
                    {openable && (
                        <a href={c.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-brand-strong hover:underline">
                            <ExternalLink size={14} /> Open {c.name}
                        </a>
                    )}
                </>
            )}
        </div>
    );
}

const stepText = (s: ApprovalStepView): string => {
    if (s.status === "approved") return `Approved by ${s.decidedByName} on ${fmtDate(s.decidedAt ?? undefined)}`;
    if (s.status === "rejected") return `Rejected by ${s.decidedByName} on ${fmtDate(s.decidedAt ?? undefined)}`;
    return s.status === "pending" ? "Deciding now" : "Not reached yet";
};

function Review() {
    const id = useSearchParams().get("id") || "";
    const [userId] = useState<string | null>(() => readStoredUserData()?._id ?? null);
    const [comment, setComment] = useState("");
    const client = useQueryClient();
    const { data, error, isPending } = useQuery<{ data: RequestDetail }>({
        queryKey: queryKeys.approvals.request(userId, id),
        queryFn: () => api.get(`/approval-requests/${encodeURIComponent(id)}`),
        enabled: Boolean(id && userId),
        refetchOnMount: "always",
        // The decision is made on exactly what is on screen: a newer version
        // appears only on reload, and the server refuses a stale one.
        refetchOnWindowFocus: false,
    });
    const request = data?.data;

    const act = useMutation({
        mutationFn: (action: "approve" | "reject" | "resubmit") => api.post<{ message: string }>(
            `/approval-requests/${id}/${action}`, { comment: comment.trim(), revision: request?.revision },
        ),
        onSuccess: (res) => {
            toast.success(res.message);
            setComment("");
            client.invalidateQueries({ queryKey: queryKeys.approvals.all });
        },
        onError: (e: Error) => toast.error(e.message),
    });

    if (!id) return <p className="text-sm text-subtle">Open a request from the Approvals page.</p>;
    if (error) return <p className="text-sm text-red-600">{error.message}</p>;
    if (isPending || !request) return <Loader2 className="animate-spin text-subtle" aria-label="Loading" />;

    const button = "inline-flex items-center justify-center h-9 px-4 rounded-md text-sm font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none";
    return (
        <>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-lg font-semibold text-heading break-words">{request.title}</h1>
                    <p className="text-sm text-subtle">
                        {[request.clientName, request.courseName, itemType(request)].filter(Boolean).join(" · ")}
                    </p>
                    <p className="text-sm text-subtle">
                        Sent by {request.submittedBy.name || request.submittedBy.email || "—"} on {fmtDate(request.submittedAt ?? undefined)}
                        {request.resubmissionCount > 0 && ` · sent again ${request.resubmissionCount}×`}
                    </p>
                </div>
                <StatusPill status={request.status} />
            </div>

            <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
                <section>
                    <div className="mb-3 flex items-center justify-between gap-3">
                        <h2 className="text-sm font-semibold text-heading">What was added</h2>
                        <Link href={request.sourceUrl} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-strong hover:underline">
                            <ExternalLink size={13} /> Open in course
                        </Link>
                    </div>
                    <ContentView request={request} />
                </section>

                <aside className="space-y-6">
                    <div>
                        <h2 className="mb-3 text-sm font-semibold text-heading">Approval levels</h2>
                        <ol className="space-y-3">
                            {request.steps.map((s) => (
                                <li key={s.order} className="text-sm">
                                    <span className="font-medium text-heading">{s.order}. {s.userName || s.roleName}</span>
                                    {s.userName && <span className="text-subtle"> · {s.roleName}</span>}
                                    <span className="block text-xs text-subtle">{stepText(s)}</span>
                                    {s.comment && <span className="block text-xs text-body mt-0.5 break-words">“{s.comment}”</span>}
                                </li>
                            ))}
                        </ol>
                    </div>

                    {request.canDecide && (
                        <div className="space-y-2">
                            <label htmlFor="approval-comment" className="block text-sm font-semibold text-heading">Comment</label>
                            <textarea
                                id="approval-comment"
                                rows={3}
                                value={comment}
                                onChange={(e) => setComment(e.target.value)}
                                placeholder="Needed to reject: what should be changed?"
                                className="w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-body placeholder:text-faint focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                            />
                            <div className="flex gap-2">
                                <button type="button" disabled={act.isPending} onClick={() => act.mutate("approve")} className={`${button} flex-1 bg-emerald-600 text-white hover:bg-emerald-700`}>Approve</button>
                                <button type="button" disabled={act.isPending || !comment.trim()} onClick={() => act.mutate("reject")} className={`${button} flex-1 border border-red-300 text-red-700 hover:bg-red-50`}>Reject</button>
                            </div>
                        </div>
                    )}
                    {request.canResubmit && (
                        <div className="space-y-2">
                            <p className="text-sm text-body">Make the change in the course, then send it again.</p>
                            <button type="button" disabled={act.isPending} onClick={() => act.mutate("resubmit")} className={`${button} w-full bg-brand-600 text-white hover:bg-brand-700`}>Send again</button>
                        </div>
                    )}
                </aside>
            </div>
        </>
    );
}

export default function ApprovalReviewPage() {
    return (
        <DashboardLayout>
            <div className="h-full overflow-y-auto p-4 sm:p-6 max-w-6xl">
                <Link href="/lms/pages/approvals" className="mb-4 inline-flex items-center gap-1.5 text-xs text-subtle hover:text-heading">
                    <ArrowLeft size={14} /> Approvals
                </Link>
                <Suspense fallback={null}><Review /></Suspense>
            </div>
        </DashboardLayout>
    );
}
