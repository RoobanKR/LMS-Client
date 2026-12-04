"use client";

// ─── "This assessment hasn't started yet" ─────────────────────────────────
// Shown over a You Do test page when the server refuses to start the test
// because its start time has not come yet by the SERVER's clock (see
// Server/utils/youDoStartGate.js). useAttemptSession mounts it on its own, so
// every test page gets it. The countdown runs on the server's time too, so a
// changed computer clock neither opens the test early nor hides the wait.

import React, { useEffect, useState } from "react";
import { CalendarClock, Loader2 } from "lucide-react";

interface Props {
  /** When the test opens (ISO, from the server). */
  startsAt: string;
  /** Server clock minus this computer's clock, in ms. */
  clockOffsetMs: number;
  /** Ask the server to start the test again. */
  onStart: () => void | Promise<void>;
  /** A start request is on its way. */
  starting?: boolean;
}

function opensLabel(ms: number): string {
  const d = new Date(ms);
  const day = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day}, ${time}`;
}

function countdownLabel(leftMs: number): string {
  const total = Math.max(0, Math.ceil(leftMs / 1000));
  const days = Math.floor(total / 86400);
  const pad = (n: number) => String(n).padStart(2, "0");
  const hms = `${pad(Math.floor((total % 86400) / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  return days > 0 ? `${days} day${days === 1 ? "" : "s"} ${hms}` : hms;
}

function goBack() {
  // Opened in its own tab → close it; otherwise back to the course page.
  if (window.history.length > 1) window.history.back();
  else window.close();
}

export default function NotStartedScreen({ startsAt, clockOffsetMs, onStart, starting }: Props) {
  const startMs = Date.parse(startsAt);
  const serverNow = () => Date.now() + clockOffsetMs;
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    setNow(serverNow());
    const id = window.setInterval(() => setNow(serverNow()), 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clockOffsetMs, startsAt]);

  const known = !Number.isNaN(startMs);
  const open = !known || now >= startMs;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ns-title"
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
          width: 56, height: 56, borderRadius: 16, background: open ? "#dcfce7" : "#fef3c7",
          display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px",
        }}>
          <CalendarClock size={28} color={open ? "#16a34a" : "#d97706"} />
        </div>

        <h2 id="ns-title" style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#0f172a", lineHeight: 1.3 }}>
          {open ? "This assessment is open now" : "This assessment hasn't started yet"}
        </h2>
        {known && (
          <p style={{ margin: "6px 0 0", fontSize: 13, color: "#64748b" }}>
            Opens {opensLabel(startMs)}
          </p>
        )}

        <div style={{
          marginTop: 18, padding: "14px 16px", borderRadius: 10,
          background: "#f8fafc", border: "1px solid #eef2f7",
        }}>
          {open ? (
            <div style={{ fontSize: 14, fontWeight: 600, color: "#15803d" }}>Click Start to begin.</div>
          ) : (
            <>
              <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>Starts in</div>
              <div style={{ fontSize: 28, fontWeight: 700, color: "#0f172a", fontVariantNumeric: "tabular-nums", letterSpacing: 0.5 }}>
                {countdownLabel(startMs - now)}
              </div>
            </>
          )}
        </div>
        <p style={{ margin: "12px 0 0", fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>
          The start time is checked by the LMS server, not by this computer&apos;s clock.
        </p>

        <div style={{ marginTop: 18, display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={goBack}
            style={{
              padding: "9px 16px", borderRadius: 8, border: "1px solid #e2e8f0", background: "#fff",
              color: "#475569", fontSize: 13, fontWeight: 600, cursor: "pointer",
            }}
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => { void onStart(); }}
            disabled={!open || starting}
            style={{
              padding: "9px 18px", borderRadius: 8,
              border: `1px solid ${open ? "#2563eb" : "#cbd5e1"}`,
              background: open ? "#2563eb" : "#e2e8f0",
              color: open ? "#fff" : "#64748b", fontSize: 13, fontWeight: 600,
              cursor: !open || starting ? "not-allowed" : "pointer",
              display: "inline-flex", alignItems: "center", gap: 6,
            }}
          >
            {starting && <Loader2 size={14} className="animate-spin" />}
            Start
          </button>
        </div>
      </div>
    </div>
  );
}
