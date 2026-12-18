"use client";

// ─── Connection status banner (Recovery & Resume) ─────────────────────────
// Sits at the top of every attempt page. Communicates connection + sync
// state so the student never wonders whether their answers were saved.
//
// States:
//   online + queue empty        → invisible (default; nothing to say).
//   syncing / queue has items   → thin blue strip: "Syncing your last N…".
//   offline                     → persistent orange strip.
//   connection lost (connectionPause.ts) → a cover over the whole test: the
//                                  timer is paused and nothing can be worked
//                                  on until the connection is back, which
//                                  lifts it by itself (18 Dec 2026).
//   away from the test (testAway.ts) → a solid cover, so the questions can't
//                                  be read beside another app (Notepad, the
//                                  Start menu); its button takes them back,
//                                  into fullscreen again (18 Dec 2026).
//   unauthorized (login ran out) → "log in again" dialog over the test
//                                  (SessionExpiredDialog), whatever offlineOnly says.
//
// Rendered by the attempt page as a sibling of the exam content; positioned
// fixed at top so the exam layout doesn't reshuffle when the banner appears.

import React, { useEffect, useState } from "react";
import { CloudOff, Loader2, CheckCircle2, WifiOff, EyeOff, Wifi } from "lucide-react";
import { NetStatus } from "@/app/lms/pages/courses/coursesdetailedview/components/YouDo/useAttemptSession";
import SessionExpiredDialog from "./SessionExpiredDialog";
import { useConnectionLostSince } from "./connectionPause";
import { useTestAway, dismissAway, openWifiSettings, canOpenWifiList, type TestAway } from "./testAway";

const awayClock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
};

// The connection is lost: the timer stands still, so the test is covered
// until it is back (answers already typed stay as they are underneath).
// Its Wi-Fi button opens Windows' Wi-Fi list; going out of the test to fix
// the network while this is up is not a tab switch (testAway.ts).
function OfflineCover({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const at = new Date(since).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="offline-cover-title"
      style={{
        position: "fixed", inset: 0, zIndex: 10000,
        background: "rgba(15, 23, 42, 0.72)", backdropFilter: "blur(3px)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}
    >
      <div style={{
        width: "100%", maxWidth: 420, background: "#fff", borderRadius: 14, padding: "24px 24px 20px",
        boxShadow: "0 20px 50px rgba(0,0,0,0.3)", textAlign: "center", fontFamily: "inherit",
      }}>
        <div style={{
          width: 52, height: 52, borderRadius: "50%", background: "#fee2e2", color: "#b91c1c",
          display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px",
        }}>
          <WifiOff size={26} />
        </div>
        <h2 id="offline-cover-title" style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#111827" }}>You are offline</h2>
        <p style={{ margin: "8px 0 0", fontSize: 13.5, lineHeight: 1.5, color: "#374151" }}>
          The timer is <b>paused</b> and your answers are kept on this system. The test carries on
          by itself, with the time you had left, as soon as the connection is back. Don&apos;t close this page.
        </p>
        <div style={{
          margin: "14px auto 0", display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 12px",
          borderRadius: 999, background: "#f3f4f6", fontSize: 12.5, fontWeight: 600, color: "#4b5563",
        }}>
          <Loader2 size={14} className="animate-spin" />
          <span>Offline since {at} · {awayClock((now - since) / 1000)}</span>
        </div>
        <p style={{ margin: "10px 0 0", fontSize: 11.5, color: "#6b7280" }}>Trying to reconnect…</p>
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid #e5e7eb" }}>
          {canOpenWifiList() && (
            <button
              type="button"
              onClick={openWifiSettings}
              style={{
                display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 18px", borderRadius: 10,
                border: "none", background: "#0f766e", color: "#fff", fontSize: 13.5, fontWeight: 700, cursor: "pointer",
              }}
            >
              <Wifi size={16} /> Wi-Fi settings
            </button>
          )}
          <p style={{ margin: "10px 0 0", fontSize: 12, lineHeight: 1.5, color: "#4b5563" }}>
            {canOpenWifiList()
              ? <>Pick your network and connect (or press <b>Windows key + A</b>). If the browser asks “Open Settings?”, choose Open. </>
              : <>Connect to your network from your system&apos;s network settings. </>}
            Going out of the test to fix the network while this screen is up is <b>not counted</b> as a tab switch.
          </p>
        </div>
      </div>
    </div>
  );
}

// Away from the test (another tab, or an app on top of it): the test is
// covered, solid, until the student is back and presses the button.
function AwayCover({ away }: { away: TestAway }) {
  const byWindow = away.how === "window";
  const counted = away.count != null && away.max != null && away.max > 0
    ? `Tab switch ${away.count} of ${away.max}`
    : null;
  const used = away.count != null && away.max != null && away.max > 0 && away.count >= away.max;
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="away-cover-title"
      style={{
        position: "fixed", inset: 0, zIndex: 10000, background: "#0f172a",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}
    >
      <div style={{
        width: "100%", maxWidth: 440, background: "#fff", borderRadius: 14, padding: "24px 24px 20px",
        boxShadow: "0 20px 50px rgba(0,0,0,0.4)", textAlign: "center", fontFamily: "inherit",
      }}>
        <div style={{
          width: 52, height: 52, borderRadius: "50%", background: "#fee2e2", color: "#b91c1c",
          display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px",
        }}>
          <EyeOff size={26} />
        </div>
        <h2 id="away-cover-title" style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#111827" }}>
          {away.offline ? "Welcome back" : "You left the test"}
        </h2>
        <p style={{ margin: "8px 0 0", fontSize: 13.5, lineHeight: 1.5, color: "#374151" }}>
          {away.offline ? (
            <>You went out of the test while it was offline, to fix the network. This is <b>not counted</b> as a tab switch.</>
          ) : byWindow
            ? "Another window came in front of the test (the Start menu, Notepad or another app)."
            : "You switched to another tab or window."}
          {!away.offline && (
            <>
              {" "}The test stays hidden until you come back, and the timer keeps running.
              Leaving the test counts as a tab switch and your trainer is told.
            </>
          )}
        </p>
        {counted && (
          <div style={{
            margin: "14px auto 0", display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 12px",
            borderRadius: 999, background: used ? "#fee2e2" : "#f3f4f6",
            fontSize: 12.5, fontWeight: 700, color: used ? "#b91c1c" : "#4b5563",
          }}>
            {counted}{used ? " · limit reached" : ""}
          </div>
        )}
        <div style={{ marginTop: 16 }}>
          {away.back ? (
            <button
              type="button"
              autoFocus
              onClick={dismissAway}
              style={{
                padding: "10px 22px", borderRadius: 10, border: "none", background: "#0f766e", color: "#fff",
                fontSize: 14, fontWeight: 700, cursor: "pointer",
              }}
            >
              Back to the test
            </button>
          ) : (
            <p style={{ margin: 0, fontSize: 12.5, fontWeight: 600, color: "#6b7280" }}>
              Close the other window and click here to come back.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

interface Props {
  netStatus: NetStatus;
  queueCount: number;
  /** Suppress the sync/pending strips and only surface the offline warning.
   *  Used by the code editor, where the strip flashed on every submit. */
  offlineOnly?: boolean;
}

export default function ConnectionStatusBanner({ netStatus, queueCount, offlineOnly = false }: Props) {
  const lostSince = useConnectionLostSince();
  const away = useTestAway();
  // The server refused the login: nothing can be saved until the student logs
  // in again. The answers stay queued on this device meanwhile.
  if (netStatus === "unauthorized") return <SessionExpiredDialog />;
  // No connection: the timer is paused, so the test waits under a cover.
  if (lostSince != null) return <OfflineCover since={lostSince} />;
  // Left the test (another tab, or an app on top): covered until they're back.
  if (away) return <AwayCover away={away} />;

  // Priority: offline first (user needs to know NOW), then syncing (only
  // meaningful when the queue is non-empty), else invisible.
  const isOffline = netStatus === "offline";
  const isSyncing = !isOffline && netStatus === "syncing";
  const hasPending = queueCount > 0;
  const isConfirmingSync = !isOffline && !isSyncing && hasPending;
  const visible = isOffline || (!offlineOnly && (isSyncing || isConfirmingSync));
  if (!visible) return null;

  const label = isOffline
    ? "Connection lost — your answers are being saved locally and will sync automatically when you're back online."
    : isSyncing
      ? `Syncing your last ${queueCount} answer${queueCount === 1 ? "" : "s"}…`
      : `${queueCount} answer${queueCount === 1 ? "" : "s"} still pending — retrying shortly.`;

  const palette = isOffline
    ? { bg: "#fef3c7", border: "#f59e0b", text: "#92400e", icon: <CloudOff size={14} /> }
    : isSyncing
      ? { bg: "#dbeafe", border: "#3b82f6", text: "#1e40af", icon: <Loader2 size={14} className="animate-spin" /> }
      : { bg: "#dcfce7", border: "#22c55e", text: "#166534", icon: <CheckCircle2 size={14} /> };

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 9999,
        background: palette.bg,
        borderBottom: `1px solid ${palette.border}`,
        color: palette.text,
        padding: "6px 14px",
        fontSize: 12,
        fontWeight: 600,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
      }}
    >
      {palette.icon}
      <span>{label}</span>
    </div>
  );
}
