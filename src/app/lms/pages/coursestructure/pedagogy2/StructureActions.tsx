"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Check, Loader2 } from "lucide-react"
// The one toaster of the root layout: this page has no layout of its own.
import toast from "react-hot-toast"
import { api } from "@/app/lms/pages/clientmanagement/lib/apiClient"
import { queryKeys } from "@/lib/queryKeys"
import type { StructureApproval } from "../components/CourseActionsMenu"

/** Back to the page this one was opened from. */
export function StructureBackButton() {
    const router = useRouter()
    return (
        <button
            type="button"
            // Opened in a tab of its own there is nothing to go back to.
            onClick={() => (window.history.length > 1 ? router.back() : router.push("/lms/pages/coursestructure"))}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
        </button>
    )
}

// `approver`: the reader approves this course, so Finish approves it at once.
type State = StructureApproval & { unsent: number; waitingFor: string; comment: string; approver?: boolean }

const noteOf = (s: State): string => {
    if (s.status === "rejected") return `Rejected${s.comment ? `: ${s.comment}` : ""}`
    if (s.status === "not_sent") return `${s.unsent} ${s.unsent === 1 ? "change" : "changes"} ${s.approver ? "not approved yet" : "not sent for approval yet"}`
    if (s.status === "waiting") return `Waiting for ${s.waitingFor || "approval"}`
    return s.status === "approved" ? "Approved" : ""
}

// The page loads these again after every save.
const STRUCTURE_QUERIES = ["pedagogyViews", "levelViews", "modules", "subModules", "topics", "subTopics"]

/**
 * Finish — the structure can take days to build, so the approver hears of it
 * only when this is clicked. For an approver it approves instead. Not shown for
 * a course whose structure needs no approval (Course Setup › Approvals).
 */
export function FinishStructureButton({ courseId, nodeCount }: { courseId: string; nodeCount: number }) {
    const client = useQueryClient()
    const { data } = useQuery<{ data: State | null }>({
        queryKey: queryKeys.approvals.structure(courseId, nodeCount),
        queryFn: () => api.get(`/courses/${courseId}/structure-approval`),
        placeholderData: keepPreviousData,
        refetchOnMount: "always",
    })
    // Changed hours, levels, names… add nothing to count: ask again on each load.
    useEffect(() => client.getQueryCache().subscribe((event) => {
        if (event.type !== "updated" || event.action.type !== "success") return
        if (!STRUCTURE_QUERIES.includes(String(event.query.queryKey[0]))) return
        client.invalidateQueries({ queryKey: queryKeys.approvals.structure(courseId, nodeCount) })
    }), [client, courseId, nodeCount])
    const finish = useMutation({
        mutationFn: () => api.post<{ message: string }>(`/courses/${courseId}/structure-approval/finish`, {}),
        onSuccess: (res) => toast.success(res.message),
        onError: (e: Error) => toast.error(e.message),
        onSettled: () => client.invalidateQueries({ queryKey: queryKeys.approvals.all }),
    })
    const state = data?.data
    if (!state) return null

    const canFinish = state.status === "not_sent" || state.status === "rejected"
    const note = noteOf(state)
    return (
        <>
            {note && (
                <span
                    title={note}
                    className={`max-w-[320px] truncate text-xs ${state.status === "rejected" ? "text-red-600" : "text-slate-600"}`}
                >
                    {note}
                </span>
            )}
            <button
                type="button"
                onClick={() => finish.mutate()}
                disabled={!canFinish || finish.isPending}
                title={canFinish ? (state.approver ? "Approves everything in the course structure that is not approved yet" : "Send the course structure for approval") : note || "Add a module first"}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
                {finish.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                {state.approver ? "Finish & approve" : "Finish"}
            </button>
        </>
    )
}
