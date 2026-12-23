"use client"

// The poll questions a trainer keeps on a slide, page or moment of a video
// ("Create Poll"). In class they open as a live poll with a QR code
// (livePoll.tsx). They are stored apart from the MCQs, for trainers only:
// a student's viewer never asks for them (Server: slidePollController.js).
import { useCallback, useEffect, useState } from "react"
import { getToken } from "@/lib/session"
import type { SlideExerciseTarget } from "./slide-exercise/slideExercises"

type PollTarget = Pick<SlideExerciseTarget, "apiBaseUrl" | "entityType" | "entityId" | "fileId" | "fileName" | "fileType" | "courseId">

const headers = (): Record<string, string> => {
  const token = typeof window !== "undefined" ? getToken() : null
  return { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }
}

export function useSlidePolls(target: PollTarget, enabled: boolean) {
  const { apiBaseUrl, entityType, entityId, fileId, fileName, fileType, courseId } = target
  const [byPosition, setByPosition] = useState<Map<number, any[]>>(new Map())
  const ready = enabled && !!entityType && !!entityId && !!fileId
  const url = `${apiBaseUrl}/slide-polls/${entityType}/${entityId}`

  useEffect(() => {
    setByPosition(new Map())
    if (!ready) return
    let gone = false
    fetch(`${url}?fileId=${encodeURIComponent(fileId)}`, { headers: headers(), cache: "no-store" })
      .then(r => (r.ok ? r.json() : null))
      .then(body => {
        const polls = body?.data?.polls
        if (!gone && Array.isArray(polls)) setByPosition(new Map(polls.map((p: any) => [Number(p.position), p.questions || []])))
      })
      .catch(() => {})
    return () => { gone = true }
  }, [ready, url, fileId])

  /** Stores the questions of one place as given; answers with them as saved. */
  const save = useCallback(async (position: number, questions: any[]): Promise<any[]> => {
    const res = await fetch(url, {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify({ fileId, fileName, fileType, courseId, position, questions }),
    })
    const body = await res.json().catch(() => null)
    if (!res.ok) throw new Error(body?.message?.[0]?.value || "Could not save the poll")
    const saved: any[] = body?.data?.questions || []
    setByPosition(prev => {
      const next = new Map(prev)
      if (saved.length) next.set(position, saved)
      else next.delete(position)
      return next
    })
    return saved
  }, [url, fileId, fileName, fileType, courseId])

  return { pollsOn: (position: number): any[] => (enabled && byPosition.get(position)) || [], byPosition, save }
}
