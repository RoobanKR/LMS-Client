"use client"

import { useEffect, useMemo, useState } from "react"

/**
 * Re-renders the caller the moment the next of `exercises` opens by the
 * server's clock (this computer's clock + `clockOffsetMs`), so a list's Start
 * button unlocks on time without a reload. Returns a counter that changes at
 * each such moment, for the caller's memo dependencies.
 */
export function useTickAtNextStart(exercises: any[] | undefined, clockOffsetMs = 0): number {
  const [tick, setTick] = useState(0)

  const nextStartMs = useMemo(() => {
    const now = Date.now() + clockOffsetMs
    let next = Infinity
    for (const ex of exercises || []) {
      const start = Date.parse(ex?.availabilityPeriod?.startDate ?? "")
      if (start > now && start < next) next = start
    }
    return next
    // `tick` re-reads the clock after each wake-up, to find the following start.
  }, [exercises, clockOffsetMs, tick])

  useEffect(() => {
    if (!Number.isFinite(nextStartMs)) return
    // A timer holds at most ~24.8 days; a longer wait just wakes and re-checks.
    const wait = Math.min(Math.max(0, nextStartMs - (Date.now() + clockOffsetMs)) + 250, 2_147_000_000)
    const id = window.setTimeout(() => setTick((t) => t + 1), wait)
    return () => window.clearTimeout(id)
  }, [nextStartMs, clockOffsetMs])

  return tick
}
