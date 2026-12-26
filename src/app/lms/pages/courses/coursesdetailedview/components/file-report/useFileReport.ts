"use client"

// Loads GET /file-report/:nodeId for the Report and the Live MCQ window.
import { useCallback, useEffect, useState } from "react"
import { getToken } from "@/lib/session"
import type { SlideExerciseTarget } from "../slide-exercise/slideExercises"
import type { FileReportData } from "./reportModel"

/** `withTrial`: the trial participants too, marked `isTrial` */
export function useFileReport({ apiBaseUrl, entityId, fileId, tabType }: SlideExerciseTarget, withTrial = false) {
  const [data, setData] = useState<FileReportData | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const token = getToken()
      const res = await fetch(`${apiBaseUrl}/file-report/${entityId}?${new URLSearchParams({ fileId, tabType: tabType || "I_Do", ...(withTrial ? { withTrial: "1" } : {}) })}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store",
      })
      const body = await res.json().catch(() => null)
      if (!res.ok || !body?.data) throw new Error(body?.message?.[0]?.value || "Could not load the report")
      setData(body.data)
    } catch (e: any) {
      setError(e?.message === "Failed to fetch" ? "No connection to the server" : e?.message || "Could not load the report")
    } finally {
      setLoading(false)
    }
  }, [apiBaseUrl, entityId, fileId, tabType, withTrial])
  useEffect(() => { load() }, [load])
  return { data, error, loading, load }
}
