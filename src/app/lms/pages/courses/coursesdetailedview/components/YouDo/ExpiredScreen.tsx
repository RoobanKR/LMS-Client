"use client";

// ─── "This assessment has expired" ────────────────────────────────────────
// Shown over a You Do test page when the server refuses to start the test
// because its window has closed and this user has no open unlock window of
// their own (Server utils/youDoWindowGate.js) — for example a link shared by
// the student the trainer unlocked, opened by someone else. Mounted by
// useAttemptSession next to NotStartedScreen, in the same style.

import React from "react";
import { CalendarX } from "lucide-react";

interface Props {
  /** When it closed for this user (ISO, from the server), if known. */
  closedAt?: string | null;
}

function closedLabel(iso?: string | null): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return "";
  const d = new Date(t);
  const day = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day}, ${time}`;
}

function goBack() {
  // Opened in its own tab → close it; otherwise back to the course page.
  if (window.history.length > 1) window.history.back();
  else window.close();
}

export default function ExpiredScreen({ closedAt }: Props) {
  const when = closedLabel(closedAt);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ex-title"
      style={{
        position: "fixed", inset: 0, zIndex: 2147483000,
        background: "#f9fafb",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: "'Poppins', -apple-system, sans-serif",
        padding: 16,
      }}
    >
      <div style={{
        width: "min(480px, 100%)", padding: "28px 26px",
        background: "#fff", borderRadius: 14,
        boxShadow: "0 20px 60px rgba(15, 23, 42, 0.10), 0 4px 12px rgba(15, 23, 42, 0.06)",
        border: "1px solid #e5e7eb", textAlign: "center",
      }}>
        <div style={{
          width: 56, height: 56, borderRadius: 16, background: "#fee2e2",
          display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px",
        }}>
          <CalendarX size={28} color="#dc2626" />
        </div>

        <h2 id="ex-title" style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#0f172a", lineHeight: 1.3 }}>
          This assessment has expired
        </h2>
        {when && (
          <p style={{ margin: "6px 0 0", fontSize: 13, color: "#64748b" }}>
            Closed {when}
          </p>
        )}

        <div style={{
          marginTop: 18, padding: "14px 16px", borderRadius: 10,
          background: "#f8fafc", border: "1px solid #eef2f7",
          fontSize: 13, color: "#475569", lineHeight: 1.55,
        }}>
          It can no longer be started from your account. If you need to take it, ask your trainer to unlock it for you.
        </div>

        <div style={{ marginTop: 18, display: "flex", justifyContent: "center" }}>
          <button
            type="button"
            onClick={goBack}
            style={{
              padding: "9px 18px", borderRadius: 8, border: "1px solid #e2e8f0", background: "#fff",
              color: "#475569", fontSize: 13, fontWeight: 600, cursor: "pointer",
            }}
          >
            Back
          </button>
        </div>
      </div>
    </div>
  );
}
