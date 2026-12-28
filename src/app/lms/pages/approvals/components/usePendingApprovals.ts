"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/app/lms/pages/clientmanagement/lib/apiClient";
import { queryKeys } from "@/lib/queryKeys";
import { readStoredUserData } from "@/app/lms/shared/ui/navItems";
import type { ApprovalRequestRow, PendingApproval } from "./approvalShared";

/**
 * Everything waiting for the signed-in user's decision: exercises, and the
 * course structure, program calendar, resource and feedback requests, which
 * wait in a list of their own. The Pending Approvals tab lists it and the
 * sidebars count it, from the same cache.
 */
export function usePendingApprovals({ enabled = true, fresh = false }: {
    enabled?: boolean;
    /** Ask again on every mount. */
    fresh?: boolean;
} = {}) {
    // Per-user query key: a shared browser must never paint another
    // account's queue from cache.
    const [userId] = useState<string | null>(() => readStoredUserData()?._id ?? null);
    const options = {
        enabled: enabled && !!userId,
        staleTime: 30_000,
        refetchInterval: 60_000,
        refetchOnWindowFocus: true,
        // Approvals are also acted on from OTHER pages (view-resources) that
        // don't invalidate these keys.
        refetchOnMount: fresh ? ("always" as const) : true,
    };
    const exercises = useQuery<{ success?: boolean; data?: PendingApproval[] }>({
        queryKey: queryKeys.approvals.pending(userId),
        queryFn: () => api.get("/approvals/pending"),
        ...options,
    });
    const requests = useQuery<{ data?: ApprovalRequestRow[] }>({
        queryKey: queryKeys.approvals.requests(userId),
        queryFn: () => api.get("/approval-requests/pending"),
        ...options,
    });
    const items: PendingApproval[] = useMemo(() => [
        ...(Array.isArray(exercises.data?.data) ? exercises.data.data : []),
        ...(requests.data?.data ?? []).map((r): PendingApproval => ({
            exerciseId: r.id,
            requestId: r.id,
            kind: r.kind,
            exerciseName: r.title,
            courseId: r.courseId,
            courseName: r.courseName,
            clientId: r.clientId,
            clientName: r.clientName,
            clientLogo: r.clientLogo,
            submittedBy: r.submittedBy,
            step: r.steps[r.currentStep - 1],
            currentStep: r.currentStep,
            totalSteps: r.totalSteps,
            initiatedAt: r.submittedAt ?? undefined,
            resubmissionCount: r.resubmissionCount,
        })),
    ], [exercises.data, requests.data]);
    return {
        items,
        isLoading: exercises.isPending || requests.isPending,
        error: exercises.error || requests.error,
    };
}
