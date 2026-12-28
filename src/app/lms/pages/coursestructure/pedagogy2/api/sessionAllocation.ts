// Session hours per topic row, one record per course + phase. The server keeps
// only the choices (hours per session, weekday / weekend); the teaching days
// are always worked out from the current course hours — see ../sessionAllocation.
import { http as apiClient } from "@/lib/http"
import type { SessionSetting } from "../sessionAllocation"

export type SessionAllocationItem = SessionSetting & { rowKey: string }
export type SessionAllocationRecord = { _id: string; courseId: string; phase: string; items: SessionAllocationItem[]; updatedAt?: string }

/** `adoptLegacy`: the first phase also owns what was saved before phases existed. */
type Scope = { courseId: string; phase: string; adoptLegacy: boolean }

export const fetchSessionAllocation = async ({ courseId, phase, adoptLegacy }: Scope): Promise<SessionAllocationRecord | null> => {
    const params = new URLSearchParams()
    if (phase) params.set("phase", phase)
    if (phase && adoptLegacy) params.set("adoptLegacy", "1")
    const query = params.toString()
    const res = await apiClient.get(`/session-allocation/${courseId}${query ? `?${query}` : ""}`)
    return res.data.data ?? null
}

export const saveSessionAllocation = async (payload: Scope & { items: SessionAllocationItem[] }): Promise<SessionAllocationRecord> => {
    const res = await apiClient.post("/session-allocation/save", payload)
    return res.data.data
}
