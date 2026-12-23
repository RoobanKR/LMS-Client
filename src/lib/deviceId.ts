// This browser's own id: one "system" for the one-system-per-test lock
// (server: utils/examDeviceLock.js, client: OneSystemGuard).
//
// Kept in a cookie, not localStorage: logout clears localStorage
// (clearAllStorage), and the same system must stay the same system when the
// student logs in again. The id is random and says nothing about the person.

const COOKIE = "lms_device_id";
const TWO_YEARS = 60 * 60 * 24 * 730;

const randomId = (): string => {
  // crypto.randomUUID needs a secure context (https / localhost); staging is
  // served over plain http, so build the id from getRandomValues instead.
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
  }
};

export function getDeviceId(): string {
  if (typeof document === "undefined") return "";
  const found = document.cookie.match(/(?:^|;\s*)lms_device_id=([^;]+)/);
  if (found) return decodeURIComponent(found[1]);
  const id = randomId();
  document.cookie = `${COOKIE}=${encodeURIComponent(id)}; path=/; max-age=${TWO_YEARS}; SameSite=Lax`;
  return id;
}

/** "Chrome on Windows" — what the student's other system is told. */
export function getDeviceLabel(): string {
  if (typeof navigator === "undefined") return "";
  const ua = navigator.userAgent || "";
  const browser =
    /Edg\//.test(ua) ? "Edge"
    : /OPR\/|Opera/.test(ua) ? "Opera"
    : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari"
    : "Browser";
  const os =
    /Android/.test(ua) ? "Android"
    : /iPhone|iPad|iPod/.test(ua) ? "iOS"
    : /Windows/.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/.test(ua) ? "macOS"
    : /CrOS/.test(ua) ? "ChromeOS"
    : /Linux/.test(ua) ? "Linux"
    : "";
  return os ? `${browser} on ${os}` : browser;
}
