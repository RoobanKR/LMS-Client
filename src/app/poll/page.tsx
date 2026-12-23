"use client"

// "Join at <site>/poll": type the code shown on the trainer's screen.
import React, { useState } from "react"
import { useRouter } from "next/navigation"
import { BarChart3 } from "lucide-react"

export default function PollCodePage() {
  const router = useRouter()
  const [code, setCode] = useState("")
  const ok = /^\d{6}$/.test(code)
  return (
    <main style={{ minHeight: "100dvh", background: "#F5F6F8", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form
        onSubmit={e => { e.preventDefault(); if (ok) router.push(`/poll/${code}`) }}
        style={{ width: "100%", maxWidth: 380, background: "#fff", border: "1px solid #E5E7EB", borderRadius: 18, padding: "26px 22px", textAlign: "center", boxShadow: "0 6px 20px rgba(17,24,39,.05)" }}
      >
        <BarChart3 size={26} color="#EA580C" style={{ margin: "0 auto" }} />
        <h1 style={{ fontSize: 20, fontWeight: 800, color: "#111827", margin: "10px 0 4px" }}>Live poll</h1>
        <p style={{ fontSize: 14, color: "#6B7280", margin: "0 0 18px" }}>Enter the code on the screen</p>
        <input
          value={code}
          onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label="Poll code"
          placeholder="123 456"
          autoFocus
          style={{ width: "100%", height: 54, borderRadius: 12, border: "1.5px solid #E5E7EB", textAlign: "center", fontSize: 26, fontWeight: 700, letterSpacing: 4, color: "#111827", outline: "none" }}
        />
        <button type="submit" disabled={!ok}
          style={{ marginTop: 14, width: "100%", height: 48, borderRadius: 12, border: "none", fontSize: 16, fontWeight: 700, cursor: ok ? "pointer" : "not-allowed",
            background: ok ? "#EA580C" : "#E5E7EB", color: ok ? "#fff" : "#9CA3AF" }}>
          Join
        </button>
      </form>
    </main>
  )
}
