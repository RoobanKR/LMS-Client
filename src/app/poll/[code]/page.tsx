"use client"

// The vote page of a live poll: opened from the QR code on the trainer's screen,
// without signing in. It takes every question the trainer starts, of whatever
// kind, so it stays open for the class
// (lms/pages/courses/coursesdetailedview/components/livePoll.tsx).
import React, { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { BarChart3 } from "lucide-react"
import { PollVote } from "@/app/lms/pages/courses/coursesdetailedview/components/poll/PhoneAnswer"
import { isAsk } from "@/app/lms/pages/courses/coursesdetailedview/components/poll/pollKinds"
import { pollDevice, usePollRoom } from "@/app/lms/pages/courses/coursesdetailedview/components/poll/pollRoom"
import { BRAND_MARK_PNG, BRAND_NAME } from "@/app/lms/pages/reportsettings/api/brand"

export default function PollPage() {
  const params = useParams<{ code: string }>()
  const code = /^\d{6}$/.test(String(params?.code || "")) ? String(params.code) : null
  const [device, setDevice] = useState<string | null>(null)
  useEffect(() => setDevice(pollDevice()), [])
  const room = usePollRoom(device ? code : null, device)
  const typed = isAsk(room.state?.question?.kind || "multiple_choice")

  return (
    <main style={{ minHeight: "100dvh", background: "#F5F6F8", display: "flex", flexDirection: "column", alignItems: "center", padding: "0 14px 28px" }}>
      <header style={{ width: "100%", maxWidth: 560, display: "flex", alignItems: "center", gap: 11, padding: "14px 2px" }}>
        <img src={BRAND_MARK_PNG} alt="" width={44} height={44} style={{ borderRadius: "50%", background: "#fff" }} />
        <b style={{ flex: 1, minWidth: 0, fontSize: 20, fontWeight: 800, letterSpacing: "-.01em", color: "#111827" }}>{BRAND_NAME}</b>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 99, background: "#FFEBDC", color: "#9A430C", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap" }}>
          <BarChart3 size={16} /> Live poll
        </span>
      </header>
      <section style={{ width: "100%", maxWidth: 560, background: "#fff", border: "1px solid #E5E7EB", borderRadius: 18, padding: "20px 18px", boxShadow: "0 6px 20px rgba(17,24,39,.05)" }}>
        {!code || room.missing ? (
          <div style={{ textAlign: "center", padding: "26px 6px", color: "#4B5563" }}>
            <b style={{ display: "block", fontSize: 17, color: "#111827", marginBottom: 6 }}>This poll is not on</b>
            Scan the QR code on the screen again.
          </div>
        ) : !room.state ? (
          <div style={{ textAlign: "center", padding: "30px 6px", color: "#6B7280" }}>Joining…</div>
        ) : (
          <PollVote room={room} />
        )}
      </section>
      <p style={{ marginTop: 14, fontSize: 12, color: "#6B7280" }}>{typed ? "Answers are anonymous unless you add your name" : "Votes are anonymous"}</p>
    </main>
  )
}
