"use client"

// The poll questions a trainer keeps on a slide, page or moment of a video
// ("Create Poll"), and the word clouds of a slide or page ("Create Word Cloud",
// kind "cloud"). In class they open as a live poll with a QR code (livePoll.tsx).
// They are stored apart from the MCQs, for trainers only: a student's viewer
// never asks for them (Server: slidePollController.js).
import { useCallback, useEffect, useState } from "react"
import { getToken } from "@/lib/session"
import type { SlideExerciseTarget } from "./slide-exercise/slideExercises"

type PollTarget = Pick<SlideExerciseTarget, "apiBaseUrl" | "entityType" | "entityId" | "fileId" | "fileName" | "fileType" | "courseId">

const isCloud = (q: any) => q?.kind === "cloud"
const NONE = new Map<number, any[]>()
const AGAIN_MS = 5000

const headers = (): Record<string, string> => {
  const token = typeof window !== "undefined" ? getToken() : null
  return { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }
}

export function useSlidePolls(target: PollTarget, enabled: boolean) {
  const { apiBaseUrl, entityType, entityId, fileId, fileName, fileType, courseId } = target
  const [saved, setSaved] = useState<Map<number, any[]> | null>(null) // null: not loaded
  const byPosition = saved || NONE
  const ready = enabled && !!entityType && !!entityId && !!fileId
  const url = `${apiBaseUrl}/slide-polls/${entityType}/${entityId}`

  useEffect(() => {
    setSaved(null)
    if (!ready) return
    let gone = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = async () => {
      let status = 0
      try {
        const res = await fetch(`${url}?fileId=${encodeURIComponent(fileId)}`, { headers: headers(), cache: "no-store" })
        status = res.status
        const polls = res.ok && (await res.json())?.data?.polls
        if (Array.isArray(polls)) {
          if (!gone) setSaved(new Map(polls.map((p: any) => [Number(p.position), p.questions || []])))
          return
        }
      } catch { /* asked again below */ }
      if (!gone && (status < 400 || status >= 500)) timer = setTimeout(load, AGAIN_MS)
    }
    load()
    return () => { gone = true; clearTimeout(timer) }
  }, [ready, url, fileId])

  /** Stores the polls (or the word clouds) of one place as given; answers with them as saved. */
  const save = useCallback(async (position: number, list: any[], clouds = false): Promise<any[]> => {
    // The whole place is stored: without what it has, that would be lost
    if (!saved) throw new Error("What is saved here did not load yet. Close this and try again in a moment.")
    const others = (saved.get(position) || []).filter(q => isCloud(q) !== clouds)
    const questions = clouds ? [...others, ...list.map(q => ({ ...q, kind: "cloud" }))] : [...list, ...others]
    const res = await fetch(url, {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify({ fileId, fileName, fileType, courseId, position, questions }),
    })
    const body = await res.json().catch(() => null)
    if (!res.ok) throw new Error(body?.message?.[0]?.value || `Could not save the ${clouds ? "word cloud" : "poll"}`)
    const now: any[] = body?.data?.questions || []
    setSaved(prev => {
      const next = new Map(prev || NONE)
      if (now.length) next.set(position, now)
      else next.delete(position)
      return next
    })
    return now.filter(q => isCloud(q) === clouds)
  }, [url, fileId, fileName, fileType, courseId, saved])

  const on = (position: number, clouds: boolean): any[] => ((enabled && byPosition.get(position)) || []).filter(q => isCloud(q) === clouds)
  return { pollsOn: (position: number) => on(position, false), cloudsOn: (position: number) => on(position, true), byPosition, save }
}
