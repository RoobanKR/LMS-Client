"use client";

// ─── "Log in again" dialog for a running test ─────────────────────────────
// Shown by ConnectionStatusBanner when the server answers 401 while a test is
// open: the login token ran out. The answers given so far stay queued on this
// device (useAttemptSession keeps 401'd writes instead of dropping them) and
// are sent the moment the student logs in again — here, without leaving the
// test: leaving would count as a tab switch and lose the page.
//
// Rendered into <body> (a portal): the test page makes its own content inert
// under its covers, and every test takes the whole document fullscreen, so
// <body> is always visible and usable.
//
// Background: 11 Dec 2026, Janatics Technical Assessment 02 — five students'
// tokens from a login two days earlier ran out mid-test; the page dropped the
// refused answers and still said "submitted". lib/tokenKeeper.ts now renews
// tokens while the app is open; this dialog is the fallback.

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, LogIn } from "lucide-react";
import { API_BASE_URL } from "@/lib/http";
import { getSessionItem, getSessionJSON, SESSION_KEYS } from "@/lib/session";
import { storeRenewedToken } from "@/lib/tokenKeeper";

function storedEmail(): string {
  const user = getSessionJSON<{ email?: string }>(SESSION_KEYS.userData);
  return String(user?.email || getSessionItem(SESSION_KEYS.userEmail) || "").trim();
}

function messageOf(body: any): string | null {
  const m = Array.isArray(body?.message) ? body.message[0]?.value : body?.message;
  return typeof m === "string" && m.trim() ? m : null;
}

export default function SessionExpiredDialog() {
  const [mounted, setMounted] = useState(false);
  const [knownEmail] = useState(storedEmail);
  const [email, setEmail] = useState(knownEmail);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setMounted(true); }, []);

  const logIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) { setError("Enter your password."); return; }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/user/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          clientInfo: { userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null },
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || typeof body?.token !== "string" || !body.token) {
        setError(messageOf(body) || "Could not log in. Check your password and try again.");
        return;
      }
      // The test's answers must only ever go out under the account taking it.
      const expected = getSessionItem(SESSION_KEYS.userId);
      const got = String(body.userId || body.user?._id || "");
      if (expected && got && expected !== got) {
        setError("That is a different account. Log in with the account taking this test.");
        return;
      }
      setPassword("");
      storeRenewedToken(body.token); // the test page sends the kept answers now
    } catch {
      setError("No connection to the server. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!mounted) return null;

  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="session-expired-title"
      style={{
        position: "fixed", inset: 0, zIndex: 2147483000,
        display: "flex", alignItems: "center", justifyContent: "center",
        background: "rgba(15,23,42,0.72)", backdropFilter: "blur(3px)", padding: 16,
        fontFamily: "'Poppins',-apple-system,BlinkMacSystemFont,sans-serif",
      }}
    >
      <form
        onSubmit={logIn}
        style={{
          background: "#fff", borderRadius: 14, padding: "26px 28px", maxWidth: 420, width: "100%",
          boxShadow: "0 20px 50px rgba(16,24,40,0.25)", textAlign: "left",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
          <LogIn size={22} style={{ color: "#F97316", flexShrink: 0 }} />
          <h3 id="session-expired-title" style={{ fontSize: 16, fontWeight: 700, color: "#101828", margin: 0 }}>
            Your login has expired
          </h3>
        </div>
        <p style={{ fontSize: 13, color: "#475467", lineHeight: 1.6, margin: "0 0 16px" }}>
          Your answers are kept on this device. Enter your password to log in again —
          they are saved to the server as soon as you do. The test stays open.
        </p>

        <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#344054", marginBottom: 4 }}>Email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          readOnly={!!knownEmail}
          autoComplete="username"
          style={{
            width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid #D0D5DD", fontSize: 13,
            marginBottom: 12, background: knownEmail ? "#F9FAFB" : "#fff", color: "#101828", boxSizing: "border-box",
          }}
        />

        <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#344054", marginBottom: 4 }}>Password</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="current-password"
          style={{
            width: "100%", padding: "9px 11px", borderRadius: 8, border: "1px solid #D0D5DD", fontSize: 13,
            color: "#101828", boxSizing: "border-box",
          }}
        />

        {error && (
          <p role="alert" style={{ fontSize: 12.5, color: "#B42318", fontWeight: 600, margin: "10px 0 0" }}>{error}</p>
        )}

        <button
          type="submit"
          disabled={busy}
          style={{
            marginTop: 16, width: "100%", padding: "10px 18px", borderRadius: 8, border: "none",
            background: busy ? "#FDBA74" : "#F97316", color: "#fff", fontSize: 13, fontWeight: 700,
            cursor: busy ? "default" : "pointer", fontFamily: "inherit",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
          }}
        >
          {busy ? <><Loader2 size={15} className="animate-spin" /> Logging in…</> : "Log in and continue"}
        </button>
      </form>
    </div>,
    document.body,
  );
}
