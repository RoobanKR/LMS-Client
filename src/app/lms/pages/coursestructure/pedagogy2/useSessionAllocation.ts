"use client"

// The saved session hours of the course + phase on screen, and what the page
// shows from them. Used by usePedagogyManagement (pedagogyExtras.sessionAllocation).

import { useCallback, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { fetchSessionAllocation, saveSessionAllocation } from "./api/sessionAllocation"
import { summarise, type AllocationModule, type AllocationSummary, type SessionSettings } from "./sessionAllocation"

export type SessionAllocationState = {
    modules: AllocationModule[]
    settings: SessionSettings
    summary: AllocationSummary
    /** Something has been saved for this phase. */
    saved: boolean
    /** "loading" until the structure, its hours AND the saved record are in. */
    status: "loading" | "error" | "ready"
    retry: () => void
    open: boolean
    setOpen: (open: boolean) => void
    save: (settings: SessionSettings) => Promise<void>
    saving: boolean
    courseName: string
    phase: string
}

export function useSessionAllocation(input: {
    courseId: string
    courseName: string
    phase: string
    /** This is the first phase of the course. */
    isFirstPhase: boolean
    /** The course's modules, topics and hours have all loaded. */
    structureReady: boolean
    modules: AllocationModule[]
}): SessionAllocationState {
    const { courseId, courseName, phase, isFirstPhase, structureReady, modules } = input
    const queryClient = useQueryClient()
    const queryKey = ["sessionAllocation", courseId, phase]
    const scope = { courseId, phase, adoptLegacy: isFirstPhase }

    const query = useQuery({
        queryKey,
        queryFn: () => fetchSessionAllocation(scope),
        enabled: Boolean(courseId) && structureReady,
        // Someone else may have changed it since: ask on every visit.
        staleTime: 0,
        refetchOnMount: "always",
    })

    const settings = useMemo<SessionSettings>(() => Object.fromEntries(
        (query.data?.items || []).map(({ rowKey, hoursPerSession, dayType }) => [rowKey, { hoursPerSession, dayType }]),
    ), [query.data])
    const summary = useMemo(() => summarise(modules.flatMap((m) => m.rows), settings), [modules, settings])

    // The screen belongs to the course + phase it was opened for.
    const scopeId = `${courseId}|${phase}`
    const [openFor, setOpenFor] = useState<string | null>(null)
    const setOpen = useCallback((next: boolean) => setOpenFor(next ? scopeId : null), [scopeId])

    const mutation = useMutation({
        mutationFn: (next: SessionSettings) => saveSessionAllocation({
            ...scope,
            items: Object.entries(next).map(([rowKey, setting]) => ({ rowKey, ...setting })),
        }),
        onSuccess: (record) => {
            queryClient.setQueryData(queryKey, record)
            toast.success("Session hours saved")
        },
    })

    return {
        modules, settings, summary, courseName, phase,
        saved: Boolean(query.data?.items?.length),
        status: query.isError && !query.data ? "error" : !structureReady || query.isPending ? "loading" : "ready",
        retry: () => { void query.refetch() },
        open: openFor === scopeId,
        setOpen,
        save: async (next) => { await mutation.mutateAsync(next) },
        saving: mutation.isPending,
    }
}
