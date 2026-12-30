"use client"

// The saved session hours of the course + phase on screen, and what the page
// shows from them. Used by usePedagogyManagement (pedagogyExtras.sessionAllocation).

import { createContext, useCallback, useContext, useMemo, useState, type Dispatch, type SetStateAction } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { fetchSessionAllocation, saveSessionAllocation } from "./api/sessionAllocation"
import { commonSetting, summarise, type AllocationModule, type AllocationSummary, type OverallPace, type SessionSettings } from "./sessionAllocation"

/**
 * An allocation left through a topic's Edit: the row to show in Course
 * Structure, and the modal as it was, to come back to.
 */
export type PausedAllocation = {
    rowId: string
    rowKey: string
    /** Each row's hours per day as typed, saved or not. */
    drafts: Record<string, string | undefined>
    unticked: string[]
    openModules: string[]
    bulk: string
    /** Some of it has not been saved. */
    unsaved: boolean
}
export type PausedAllocations = Record<string, PausedAllocation | undefined>

/** By course + phase. Provided from above the page, which is built anew on every change of phase. */
export const PausedAllocationsContext = createContext<[PausedAllocations, Dispatch<SetStateAction<PausedAllocations>>]>([{}, () => {}])

export type SessionAllocationState = {
    modules: AllocationModule[]
    settings: SessionSettings
    summary: AllocationSummary
    /** Something has been saved for this phase. */
    saved: boolean
    /** "loading" until the structure, its hours AND the saved record are in. */
    status: "loading" | "error" | "ready"
    retry: () => void
    /** The Summary card's own hours per day or week, for the course as a whole. Not saved. */
    overall: OverallPace
    setOverall: (pace: OverallPace) => void
    open: boolean
    setOpen: (open: boolean) => void
    /** Set from a topic's Edit until the allocation is saved or left. */
    paused?: PausedAllocation
    editTopic: (paused: PausedAllocation) => void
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
        (query.data?.items || []).map(({ rowKey, hoursPerSession }) => [rowKey, hoursPerSession]),
    ), [query.data])
    const summary = useMemo(() => summarise(modules.flatMap((m) => m.rows), settings), [modules, settings])

    // The modal, and what is typed in the Summary card, belong to the course + phase they were opened for.
    const scopeId = `${courseId}|${phase}`
    const [typed, setTyped] = useState<Record<string, OverallPace | undefined>>({})
    // Until something is typed: the hours per day most topics were given
    const usual = useMemo(() => commonSetting(modules.flatMap((m) => m.rows), settings).usual, [modules, settings])
    const [openFor, setOpenFor] = useState<string | null>(null)
    const [paused, setPaused] = useContext(PausedAllocationsContext)
    const setOpen = useCallback((next: boolean) => {
        setOpenFor(next ? scopeId : null)
        if (!next) setPaused((all) => ({ ...all, [scopeId]: undefined }))
    }, [scopeId, setPaused])
    const editTopic = useCallback((at: PausedAllocation) => {
        setPaused((all) => ({ ...all, [scopeId]: at }))
        setOpenFor(null)
    }, [scopeId, setPaused])

    const mutation = useMutation({
        mutationFn: (next: SessionSettings) => saveSessionAllocation({
            ...scope,
            items: Object.entries(next).map(([rowKey, hoursPerSession]) => ({ rowKey, hoursPerSession })),
        }),
        onSuccess: (record) => {
            queryClient.setQueryData(queryKey, record)
            setTyped({})
            toast.success("Session hours saved")
        },
    })

    return {
        modules, settings, summary, courseName, phase,
        saved: Boolean(query.data?.items?.length),
        status: query.isError && !query.data ? "error" : !structureReady || query.isPending ? "loading" : "ready",
        retry: () => { void query.refetch() },
        overall: typed[scopeId] ?? { per: "day", hours: String(usual ?? "") },
        setOverall: (pace) => setTyped((all) => ({ ...all, [scopeId]: pace })),
        open: openFor === scopeId,
        setOpen,
        paused: paused[scopeId],
        editTopic,
        save: async (next) => { await mutation.mutateAsync(next) },
        saving: mutation.isPending,
    }
}
