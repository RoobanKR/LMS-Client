// Keeps the login token fresh while the app is open.
//
// A token lives 48 h from login on the server (Server/models/tokenModal.js
// TTL) and nothing renewed it, so a student who signed in two days before a
// test was signed out in the middle of it. On 11 Dec 2026 (Janatics Technical
// Assessment 02) that happened to five students: every answer after the token
// ran out was refused with 401 and never stored.
//
// Now, whenever a page of the app is open, a token older than REFRESH_AFTER_MS
// is swapped for a new one (POST /user/refresh-token). Every request reads the
// token from localStorage, so the new one is used everywhere at once — other
// tabs included. The old token simply expires on its own.
//
// Also here: the "auth redirect hold". While a test is open a 401 must not
// send the page to /login (the React Query layer did that — see
// lib/queryClient.ts); the test shows its own "log in again" dialog instead
// (YouDo/SessionExpiredDialog.tsx).

import { API_BASE_URL } from "./http";
import { getToken, setToken } from "./session";

/** Fired on window after a new token is stored (renewal or re-login). */
export const TOKEN_REFRESHED_EVENT = "lms:token-refreshed";
/** Fired on window when a 401 arrives while the auth redirect is held. */
export const AUTH_LOST_EVENT = "lms:auth-lost";

const REFRESH_AFTER_MS = 6 * 60 * 60 * 1000; // renew once the token is 6 h old
const CHECK_EVERY_MS = 10 * 60 * 1000; // look every 10 min while a page is open
const MIN_GAP_MS = 30 * 60 * 1000; // a clock far ahead of the server's: at most this often
const REQUEST_TIMEOUT_MS = 10000;
const LAST_REFRESH_KEY = "smartcliff_token_renewed_at";

const isBrowser = (): boolean => typeof window !== "undefined";

/** The JWT payload of a token, or null when it can't be read. */
function tokenPayload(token: string | null): Record<string, unknown> | null {
  try {
    const part = (token || "").split(".")[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return json && typeof json === "object" ? json : null;
  } catch {
    return null;
  }
}

/** The account a token belongs to (the JWT's `id`), or null. */
export function tokenUserId(token: string | null): string | null {
  const id = tokenPayload(token)?.id;
  return id == null ? null : String(id);
}

/** When the token was issued (ms since epoch, server clock), or null. */
function tokenIssuedAtMs(token: string): number | null {
  const iat = tokenPayload(token)?.iat;
  return typeof iat === "number" ? iat * 1000 : null;
}

/** Store a new token for the signed-in user and tell the open pages. */
export function storeRenewedToken(token: string): void {
  if (!isBrowser()) return;
  setToken(token);
  try { localStorage.setItem(LAST_REFRESH_KEY, String(Date.now())); } catch { /* ignore */ }
  window.dispatchEvent(new Event(TOKEN_REFRESHED_EVENT));
}

let inFlight: Promise<boolean> | null = null;

/** Swap the stored token for a new one. True when a new token was stored. */
export function refreshToken(): Promise<boolean> {
  if (!isBrowser()) return Promise.resolve(false);
  if (inFlight) return inFlight;
  const token = getToken();
  if (!token) return Promise.resolve(false);
  inFlight = (async () => {
    const ctl = new AbortController();
    const timer = window.setTimeout(() => ctl.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(`${API_BASE_URL}/user/refresh-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: "{}",
        signal: ctl.signal,
      });
      if (!res.ok) return false;
      const body = await res.json().catch(() => null);
      const next = body?.token;
      if (typeof next !== "string" || !next) return false;
      // Signed out, or another account signed in, meanwhile: leave that alone.
      if (getToken() !== token) return false;
      storeRenewedToken(next);
      return true;
    } catch {
      return false; // offline / timed out — the next check tries again
    } finally {
      window.clearTimeout(timer);
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * Renew the token when it is older than `maxAgeMs`. True when the token is
 * fresh enough or was renewed; never throws.
 */
export async function ensureFreshToken(maxAgeMs: number = REFRESH_AFTER_MS): Promise<boolean> {
  if (!isBrowser()) return false;
  const token = getToken();
  if (!token) return false;
  const issued = tokenIssuedAtMs(token);
  if (issued != null && Date.now() - issued < maxAgeMs) return true;
  let last = 0;
  try { last = Number(localStorage.getItem(LAST_REFRESH_KEY)) || 0; } catch { /* ignore */ }
  if (Date.now() - last < MIN_GAP_MS) return true;
  return refreshToken();
}

/** Keep the token fresh while the app is open. Returns a stop function. */
export function startTokenKeeper(): () => void {
  if (!isBrowser()) return () => {};
  const check = () => { void ensureFreshToken(); };
  const onVisible = () => { if (document.visibilityState === "visible") check(); };
  check();
  const id = window.setInterval(check, CHECK_EVERY_MS);
  window.addEventListener("focus", check);
  window.addEventListener("online", check);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    window.clearInterval(id);
    window.removeEventListener("focus", check);
    window.removeEventListener("online", check);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

// ── Auth redirect hold ─────────────────────────────────────────────────────
let holds = 0;

/** While held, a 401 does not navigate to /login (AUTH_LOST_EVENT instead). */
export function holdAuthRedirect(): () => void {
  holds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds = Math.max(0, holds - 1);
  };
}

export const isAuthRedirectHeld = (): boolean => holds > 0;
