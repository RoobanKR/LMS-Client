"use client";

import { Suspense, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, CircleCheck, CircleX, Clock, ExternalLink, Loader2, Star, X } from "lucide-react";
import { toast } from "react-toastify";
import DashboardLayout from "../../../component/layout";
import { api } from "@/app/lms/pages/clientmanagement/lib/apiClient";
import RichTextDisplay from "@/app/lms/component/RichTextDisplay";
import { ratingEmoji } from "@/app/lms/pages/courses/feedback/components/ratingLook";
import { queryKeys } from "@/lib/queryKeys";
import { readStoredUserData } from "@/app/lms/shared/ui/navItems";
import { fmtDate, fmtDateTime, itemType, type ApprovalKind, type ApprovalRequestRow, type ApprovalStepView } from "../components/approvalShared";

const PdfPreview = dynamic(
    () => import("@/app/lms/pages/courses/coursesdetailedview/components/UploadedPdfPreview"),
    { ssr: false },
);

// One request (course structure, program calendar, resource or feedback): in one
// sentence what is asked, who sent it and for which course, what was made as the
// students will get it, the decision, and the way from sender to students. Exercises are reviewed
// on the View Resources page instead.

type Session = { slotId?: string; kind?: string; name?: string; startTime?: string; endTime?: string; trainer?: string };
type Rating = { style: "number" | "star" | "emoji" | "slider"; min: number; max: number; labels: string[] };
type Question = { text: string; type: string; category: string; required: boolean; rating?: Rating };
type Content = {
    nodes?: { id: string; type: string; title: string; under: string }[];
    changes?: { key: string; label: string; title: string; under: string; from: string; to: string; removed: boolean }[];
    startDate?: string; phase?: string; sessions?: Session[]; deviations?: { date?: string; reason?: string }[]; changedFromApproved?: boolean;
    description?: string; endDate?: string; batchName?: string; trainerName?: string;
    questions?: Question[];
    isPage?: boolean; name?: string; html?: string; fileType?: string; url?: string;
};
type RequestDetail = ApprovalRequestRow & {
    // Decisions from the earlier times it was sent.
    earlier?: ApprovalStepView[];
    nodeTitle: string; revision: number; content: Content | null; sourceUrl: string; canDecide: boolean; canResubmit: boolean;
};

const NODE_LABEL: Record<string, string> = { module: "Module", submodule: "Submodule", topic: "Topic", subtopic: "Subtopic" };
const LIST = "divide-y divide-hairline rounded-lg border border-hairline";
const CARD = "rounded-xl border border-hairline bg-surface p-4 sm:p-5";
const HEADING = "text-sm font-semibold text-heading";

/** What it is, in the middle of a sentence; and over the thing itself. */
const THING: Record<ApprovalKind, [string, string]> = {
    structure: ["course structure", "Course structure"],
    calendar: ["program calendar", "Program calendar"],
    resource: ["learning material", "Learning material"],
    feedback: ["feedback form", "Feedback form"],
    exercise: ["exercise", "Exercise"],
};

/** A name over its value, side by side with others. */
function Facts({ items }: { items: [string, ReactNode][] }) {
    return (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-[repeat(auto-fit,minmax(130px,1fr))]">
            {items.filter(([, value]) => value).map(([name, value]) => (
                <div key={name} className="min-w-0">
                    <dt className="text-xs text-subtle">{name}</dt>
                    <dd className="text-sm font-medium text-heading break-words">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

/** What the student will see to answer with. Read only. */
function AnswerPreview({ question: { type, rating } }: { question: Question }) {
    if (type !== "rating") {
        return <span className="mt-2 block rounded-md border border-dashed border-hairline-strong px-3 py-2 text-xs text-subtle">Student types an answer here</span>;
    }
    if (!rating) return <span className="mt-1 block text-xs text-subtle">Student gives a rating</span>;
    const { style, min, max, labels } = rating;
    const values = Array.from({ length: Math.max(1, Math.min(20, max - min + 1)) }, (_, i) => min + i);
    const low = labels[0]?.trim(), high = labels[max - min]?.trim();
    return (
        <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-subtle" role="img" aria-label={`Rating from ${min}${low ? ` (${low})` : ""} to ${max}${high ? ` (${high})` : ""}`}>
            {low && <span>{low}</span>}
            {style === "slider" ? (
                <span className="flex items-center gap-2">{min}<span className="relative h-1.5 w-36 rounded-full bg-gray-200"><span className="absolute -top-1 left-1/2 size-3.5 -translate-x-1/2 rounded-full border border-hairline-strong bg-white shadow-sm" /></span>{max}</span>
            ) : (
                <span className="flex flex-wrap gap-1">
                    {values.map((v, i) => style === "star" ? <Star key={v} size={18} className="text-amber-400" />
                        : style === "emoji" ? <span key={v} className="text-lg leading-none">{ratingEmoji(i, values.length)}</span>
                            : <span key={v} className="inline-flex size-6 items-center justify-center rounded border border-hairline-strong tabular-nums">{v}</span>)}
                </span>
            )}
            {high && <span>{high}</span>}
        </span>
    );
}

function ContentView({ request }: { request: RequestDetail }) {
    const c = request.content;
    if (!c) return <p className="text-sm text-subtle">This item no longer exists in the course.</p>;

    if (request.kind === "structure") {
        return (
            <div className="space-y-5">
                {!!c.nodes?.length && (
                    <div>
                        <p className="mb-2 text-xs text-subtle">New ({c.nodes.length})</p>
                        <ul className={LIST}>
                            {c.nodes.map((n) => (
                                <li key={n.id} className="flex flex-wrap items-baseline gap-x-3 px-4 py-2.5 text-sm">
                                    <span className="w-20 shrink-0 text-xs text-subtle">{NODE_LABEL[n.type]}</span>
                                    <span className="font-medium text-heading">{n.title}</span>
                                    {n.under && <span className="text-xs text-subtle">in {n.under}</span>}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
                {!!c.changes?.length && (
                    <div>
                        <p className="mb-2 text-xs text-subtle">Changed ({c.changes.length})</p>
                        <ul className={LIST}>
                            {c.changes.map((ch) => (
                                <li key={ch.key} className="px-4 py-2.5 text-sm">
                                    <span className="font-medium text-heading break-words">{ch.title || "Course"}</span>
                                    {ch.under && <span className="ml-2 text-xs text-subtle">in {ch.under}</span>}
                                    <span className="mt-0.5 block break-words text-body">
                                        {ch.removed ? <span className="font-medium text-red-700">Removed</span> : (
                                            <>
                                                <span className="text-subtle">{ch.label}: </span>
                                                {ch.from || "none"} <span aria-hidden>→</span><span className="sr-only">to</span> <b className="font-semibold text-heading">{ch.to || "none"}</b>
                                            </>
                                        )}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>
        );
    }
    if (request.kind === "calendar") {
        return (
            <div className="space-y-3 text-sm">
                {c.changedFromApproved && <p className="text-subtle">Students keep seeing the last approved calendar until this one is approved.</p>}
                <Facts items={[["Starts on", c.startDate || "—"], ["Phase", c.phase]]} />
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
            <div className="space-y-5 text-sm">
                <Facts items={[
                    ["Batch", c.batchName],
                    ["Trainer", c.trainerName],
                    ["Open for students", `${fmtDate(c.startDate)} to ${c.endDate ? fmtDate(c.endDate) : "no end date"}`],
                ]} />
                {c.description && (
                    <div>
                        <p className="text-xs text-subtle">Description</p>
                        <RichTextDisplay content={c.description} className="text-body" />
                    </div>
                )}
                <div>
                    <p className="mb-2 text-xs text-subtle">Questions ({c.questions?.length || 0})</p>
                    <ol className={LIST}>
                        {c.questions?.map((question, i) => (
                            <li key={i} className="px-4 py-3">
                                <span className="font-medium text-heading">{i + 1}. {question.text}</span>
                                <span className="ml-2 text-xs text-subtle">{question.required ? "Must be answered" : "Can be skipped"}</span>
                                <AnswerPreview question={question} />
                            </li>
                        ))}
                    </ol>
                </div>
            </div>
        );
    }
    const place = [request.nodeTitle, request.tabType.replace("_", " "), request.subcategory].filter(Boolean).join(" › ");
    const openable = /^https?:\/\//i.test(c.url || "");
    return (
        <div className="space-y-3 text-sm">
            {place && <Facts items={[["Where it is in the course", place]]} />}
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

/** One stop on the way from the sender to the students. */
function Stop({ look, title, text, comment, last }: { look: "done" | "no" | "now" | "later"; title: ReactNode; text: string; comment?: string; last?: boolean }) {
    const [dot, Icon] = {
        done: ["bg-emerald-600 text-white", Check] as const,
        no: ["bg-red-600 text-white", X] as const,
        now: ["bg-amber-100 text-amber-700", Clock] as const,
        later: ["border border-hairline-strong bg-surface text-transparent", Clock] as const,
    }[look];
    return (
        <li className="relative flex gap-3 pb-4 last:pb-0">
            {!last && <span aria-hidden className="absolute bottom-0 left-3 top-6 w-px -translate-x-1/2 bg-hairline-strong" />}
            <span aria-hidden className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full ${dot}`}><Icon size={14} /></span>
            <div className="min-w-0 text-sm">
                <span className={`block break-words ${look === "later" ? "text-subtle" : "font-medium text-heading"}`}>{title}</span>
                <span className="block text-xs text-subtle">{text}</span>
                {comment && <span className="mt-1 block break-words text-xs text-body">“{comment}”</span>}
            </div>
        </li>
    );
}

const stepLook = { approved: "done", rejected: "no", pending: "now", waiting: "later" } as const;
const stepText = (s: ApprovalStepView, mine: boolean): string => {
    if (s.status === "approved") return `Approved on ${fmtDateTime(s.decidedAt ?? undefined)}`;
    if (s.status === "rejected") return `Rejected on ${fmtDateTime(s.decidedAt ?? undefined)}`;
    if (s.status === "pending") return mine ? "Waiting for your decision" : "Has to decide now";
    return "Decides after the one before";
};

/** Only changes of what was already in the course: those are not held back. */
const isLive = (r: RequestDetail) => r.kind === "structure" && !!r.content && !r.content.nodes?.length;

/** What this page is about now, in a sentence or two. */
function summaryOf(r: RequestDetail): { look: string; Icon: typeof Clock; title: string; text: string } {
    const [thing] = THING[r.kind], from = r.submittedBy.name || r.submittedBy.email || "Someone";
    const step = r.steps[r.currentStep - 1], who = step?.userName || step?.roleName || "the approver";
    const live = isLive(r);
    const amber = "border-amber-200 bg-amber-50 text-amber-800";
    if (r.status === "approved") return { look: "border-emerald-200 bg-emerald-50 text-emerald-800", Icon: CircleCheck, title: `This ${thing} is approved`, text: live ? "" : "Students can see it." };
    if (r.status === "rejected") {
        const no = r.steps.find((s) => s.status === "rejected");
        return {
            look: "border-red-200 bg-red-50 text-red-800", Icon: CircleX, title: `This ${thing} was rejected`,
            text: `${no?.comment ? `${no.decidedByName} wrote: “${no.comment}” ` : ""}${r.canResubmit ? "Make the change in the course, then send it again." : live ? "" : "Students can't see it."}`,
        };
    }
    if (r.status === "not_sent") return { look: amber, Icon: Clock, title: `This ${thing} is not sent for approval yet`, text: live ? "The changes are already in the course." : "Students can't see it." };
    if (r.canDecide) return { look: amber, Icon: Clock, title: `${from} asks you to approve this ${thing}`, text: live ? "The changes below are already in the course. Approve them, or reject and write what should be changed." : "Check it below, then approve or reject it. Students can't see it until it is approved." };
    return { look: amber, Icon: Clock, title: `This ${thing} is waiting for ${who}`, text: live ? "The changes are already in the course." : "Students can't see it until it is approved." };
}

function Review() {
    const id = useSearchParams().get("id") || "";
    const [userId] = useState<string | null>(() => readStoredUserData()?._id ?? null);
    const [comment, setComment] = useState("");
    const [asked, setAsked] = useState(false); // Reject was pressed without a reason
    const reason = useRef<HTMLTextAreaElement>(null);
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

    const button = "inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-md text-sm font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none";
    const { look, Icon, title, text } = summaryOf(request);
    const next = request.steps[request.currentStep];
    const reject = () => {
        if (comment.trim()) return act.mutate("reject");
        setAsked(true);
        reason.current?.focus();
    };
    return (
        <div className="space-y-4">
            <div className={`flex gap-3 rounded-xl border p-4 ${look}`}>
                <Icon size={20} className="mt-0.5 shrink-0" aria-hidden />
                <div className="min-w-0">
                    <h1 className="text-base font-semibold break-words">{title}</h1>
                    <p className="text-sm break-words">{text}</p>
                </div>
            </div>

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="min-w-0 space-y-4">
                    <section className={CARD}>
                        <Facts items={[
                            ["Client", request.clientName],
                            ["Course", request.courseName],
                            ["Type", itemType(request)],
                            ["Sent by", request.submittedBy.name || request.submittedBy.email || "—"],
                            ["Sent on", fmtDateTime(request.submittedAt ?? undefined)],
                            ["Sent again", request.resubmissionCount > 0 && `${request.resubmissionCount} time${request.resubmissionCount > 1 ? "s" : ""}, after changes`],
                        ]} />
                    </section>

                    <section className={CARD}>
                        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-xs text-subtle">{THING[request.kind][1]}</p>
                                <h2 className="text-base font-semibold text-heading break-words">{request.title}</h2>
                            </div>
                            <Link href={request.sourceUrl} className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-strong hover:underline">
                                <ExternalLink size={13} /> Open in course
                            </Link>
                        </div>
                        <ContentView request={request} />
                    </section>
                </div>

                <aside className="space-y-4 lg:sticky lg:top-0">
                    {request.canDecide && (
                        <section className={CARD}>
                            <h2 className={HEADING}>Your decision</h2>
                            <label htmlFor="approval-comment" className="mb-1 mt-3 block text-xs text-subtle">Comment (needed only if you reject)</label>
                            <textarea
                                id="approval-comment"
                                ref={reason}
                                rows={3}
                                value={comment}
                                onChange={(e) => { setComment(e.target.value); setAsked(false); }}
                                aria-invalid={asked}
                                aria-describedby={asked ? "approval-comment-needed" : undefined}
                                placeholder="What should be changed?"
                                className={`w-full rounded-md border bg-surface px-3 py-2 text-sm text-body placeholder:text-faint focus:outline-none focus:ring-2 ${asked ? "border-red-500 focus:ring-red-500/15" : "border-hairline-strong focus:border-brand focus:ring-brand/15"}`}
                            />
                            {asked && <p id="approval-comment-needed" role="alert" className="text-xs text-red-700">Write what should be changed, then click Reject.</p>}
                            <div className="mt-3 flex gap-2">
                                <button type="button" disabled={act.isPending} onClick={() => act.mutate("approve")} className={`${button} flex-1 bg-emerald-600 text-white hover:bg-emerald-700`}><Check size={16} /> Approve</button>
                                <button type="button" disabled={act.isPending} onClick={reject} className={`${button} flex-1 border border-red-300 text-red-700 hover:bg-red-50`}><X size={16} /> Reject</button>
                            </div>
                            <ul className="mt-3 space-y-1 text-xs text-subtle">
                                <li><b className="font-semibold text-body">Approve:</b> {next ? `goes to ${next.userName || next.roleName} next.` : isLive(request) ? "nothing more to do." : "students can see it."}</li>
                                <li><b className="font-semibold text-body">Reject:</b> goes back to {request.submittedBy.name || "the sender"} with your comment.</li>
                            </ul>
                        </section>
                    )}
                    {request.canResubmit && (
                        <section className={CARD}>
                            <h2 className={HEADING}>Changed it?</h2>
                            <button type="button" disabled={act.isPending} onClick={() => act.mutate("resubmit")} className={`${button} mt-3 w-full bg-brand-600 text-white hover:bg-brand-700`}>Send again</button>
                        </section>
                    )}
                    <section className={CARD}>
                        <h2 className={`${HEADING} mb-4`}>Approval steps</h2>
                        <ol>
                            {request.status === "not_sent"
                                ? <Stop look="now" title={request.submittedBy.name || request.submittedBy.email || "Sender"} text="Not sent yet" />
                                : <Stop look="done" title={request.submittedBy.name || request.submittedBy.email || "Sender"} text={`Sent on ${fmtDateTime(request.submittedAt ?? undefined)}`} />}
                            {request.steps.map((s, i) => {
                                const mine = request.canDecide && s.status === "pending";
                                const name = s.decidedByName || s.userName || s.roleName;
                                return (
                                    <Stop key={s.order} last={isLive(request) && i === request.steps.length - 1} look={request.status === "not_sent" ? "later" : stepLook[s.status]} comment={s.comment}
                                        title={<>{name}{mine && " (you)"}{name !== s.roleName && <span className="font-normal text-subtle"> · {s.roleName}</span>}</>}
                                        text={request.status === "not_sent" ? "Decides once it is sent" : stepText(s, mine)} />
                                );
                            })}
                            {!isLive(request) && <Stop last look={request.status === "approved" ? "done" : "later"} title="Students" text={request.status === "approved" ? "Can see it" : "Can see it after approval"} />}
                        </ol>
                    </section>
                    {!!request.earlier?.length && (
                        <section className={CARD}>
                            <h2 className={`${HEADING} mb-4`}>Earlier decisions</h2>
                            <ol>
                                {request.earlier.map((s, i) => (
                                    <Stop key={i} last={i === request.earlier!.length - 1} look={stepLook[s.status]} comment={s.comment}
                                        title={s.decidedByName || s.userName || s.roleName} text={stepText(s, false)} />
                                ))}
                            </ol>
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}

/** Back to the tab the request was opened from. */
function BackLink() {
    const from = useSearchParams().get("from") || "";
    return (
        <Link href={/^\/lms\/pages\/approvals(\?|$)/.test(from) ? from : "/lms/pages/approvals"} className="mb-4 inline-flex items-center gap-1.5 text-xs text-subtle hover:text-heading">
            <ArrowLeft size={14} /> Back to Approvals
        </Link>
    );
}

export default function ApprovalReviewPage() {
    return (
        <DashboardLayout>
            <div className="h-full overflow-y-auto p-4 sm:p-6">
                <div className="max-w-6xl">
                    <Suspense fallback={null}><BackLink /><Review /></Suspense>
                </div>
            </div>
        </DashboardLayout>
    );
}
