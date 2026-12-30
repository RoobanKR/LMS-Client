"use client"

// GET /file-report/:nodeId for the Live MCQ window and the report, read again as
// the answers come in: the server says "a new answer" (utils/fileAnswers.js).
import { useCallback, useEffect, useState } from "react"
import { syncSocketAuth } from "@/apiServices/socketClient"
import { getToken } from "@/lib/session"
import type { SlideExerciseTarget } from "../slide-exercise/slideExercises"
import type { FileReportData } from "./reportModel"

const AGAIN_MS = 1500 // answers come in bunches: read them together
const BEAT_MS = 15 * 1000 // for one that got lost, and for the runs of an exercise

/** With the trial participants, marked `isTrial` */
export function useFileReport({ apiBaseUrl, entityId, fileId, tabType }: SlideExerciseTarget) {
  const [data, setData] = useState<FileReportData | null>(null)
  const [error, setError] = useState("")
  const load = useCallback(async () => {
    setError("")
    try {
      const token = getToken()
      const res = await fetch(`${apiBaseUrl}/file-report/${entityId}?${new URLSearchParams({ fileId, tabType: tabType || "I_Do", withTrial: "1" })}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store",
      })
      const body = await res.json().catch(() => null)
      if (!res.ok || !body?.data) throw new Error(body?.message?.[0]?.value || "Could not load the report")
      setData(body.data)
    } catch (e: any) {
      setError(e?.message === "Failed to fetch" ? "No connection to the server" : e?.message || "Could not load the report")
    }
  }, [apiBaseUrl, entityId, fileId, tabType])
  useEffect(() => { load() }, [load])

  useEffect(() => {
    const socket = syncSocketAuth()
    let timer: ReturnType<typeof setTimeout> | undefined
    const again = () => { timer ??= setTimeout(() => { timer = undefined; load() }, AGAIN_MS) }
    const onAnswer = (d: { fileId: string }) => { if (String(d?.fileId) === String(fileId)) again() }
    const join = () => socket?.emit("file:answers", String(fileId))
    socket?.on("file:answered", onAnswer)
    socket?.on("connect", join)
    if (socket?.connected) join()
    const beat = setInterval(load, BEAT_MS)
    return () => {
      clearTimeout(timer)
      clearInterval(beat)
      socket?.off("file:answered", onAnswer)
      socket?.off("connect", join)
      socket?.emit("file:answers:leave", String(fileId))
    }
  }, [fileId, load])
  return { data, error, load }
}
