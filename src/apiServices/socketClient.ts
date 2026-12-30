import { io, Socket } from "socket.io-client";
import { isPreviewingAsStudent } from "@/lib/session";

// ─── Shared singleton Socket.IO client ──────────────────────────────────────
// The app had no socket client before this. Everything real-time (live
// dashboard, student emissions, future features) MUST reuse this one
// connection — never call io() anywhere else.
const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://lmsserver-yeve.onrender.com";

let socket: Socket | null = null;

function readToken(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("smartcliff_token") || localStorage.getItem("token") || "";
}

// Student View (staff checking their work): the server lets such a connection
// run code but not appear as a student anywhere (lib/studentView.ts).
const socketAuth = (token: string) =>
  isPreviewingAsStudent() ? { token, studentView: "1" } : { token };

/** Get (lazily creating) the single shared socket connection. */
export function getSocket(): Socket {
  if (socket) return socket;

  socket = io(API_URL, {
    auth: socketAuth(readToken()),
    transports: ["websocket", "polling"],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  // Keep the auth token fresh on every (re)connect so reconnects stay authed.
  socket.on("reconnect_attempt", () => {
    if (socket) socket.auth = socketAuth(readToken());
  });

  return socket;
}

// The user id inside a login token (its payload's `id`), or "" when unreadable.
function userIdOf(token: string): string {
  try {
    const part = token.split(".")[1];
    if (!part) return "";
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return String(json?.id || json?._id || "");
  } catch {
    return "";
  }
}

/**
 * The shared socket, signed in as whoever is signed in now. The server puts
 * a socket in its user's room (user-<id>) when it connects, from the token it
 * connected with — so a socket opened before sign-in, or by the previous
 * user of this tab, reconnects with the current token. Null when signed out.
 */
export function syncSocketAuth(): Socket | null {
  const token = readToken();
  if (!token) return null;
  const s = getSocket();
  const current = (s.auth as { token?: string } | undefined)?.token || "";
  if (current !== token) {
    s.auth = socketAuth(token);
    if (userIdOf(current) !== userIdOf(token)) {
      s.disconnect();
      s.connect();
    }
  }
  return s;
}

/** Optional explicit teardown (e.g. on logout). Components should NOT call this. */
export function disconnectSocket(): void {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}
