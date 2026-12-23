import type { MisuseEnd } from "../types/liveDashboard.types";

// ── Why a test was terminated, in the trainer's words ───────────────────────
// Only two security settings end a test: Prevent Tab Switching (another tab,
// another app on top, or leaving fullscreen while tab switches are limited —
// one allowance) and the camera face checks. The server says which one did
// (`misuseEnd`, Server utils/misuseEnd.js).

const times = (n: number) => `${n} time${n === 1 ? "" : "s"}`;

/** The rule that ended it: "Switched tab", "Face not detected"… */
export function misuseTitle(m: MisuseEnd): string {
  switch (m.code) {
    case "tabSwitch": {
      const h = m.how;
      const ways = [
        h?.tab ? "Switched tab" : "",
        h?.window ? "opened another app" : "",
        h?.fullscreen ? "left fullscreen" : "",
      ].filter(Boolean);
      if (!ways.length) return "Switched tab or app";
      const text = ways.join(", ");
      return text.charAt(0).toUpperCase() + text.slice(1);
    }
    case "noFace": return "Face not detected";
    case "multipleFaces": return "More than one person detected";
    default: return "Security limit reached";
  }
}

/** The counts behind it: "other tab 3 times, other app 2 times". Empty when not kept. */
export function misuseWays(m: MisuseEnd): string {
  const h = m.how;
  if (m.code !== "tabSwitch" || !h) return "";
  const parts = [
    h.tab ? `other tab ${times(h.tab)}` : "",
    h.window ? `other app ${times(h.window)}` : "",
    h.fullscreen ? `left fullscreen ${times(h.fullscreen)}` : "",
  ].filter(Boolean);
  // One way alone repeats the title and the count.
  return parts.length > 1 ? parts.join(", ") : "";
}

/** "Count 5, limit 5", or empty when neither was kept. */
export function misuseCount(m: MisuseEnd): string {
  if (m.count && m.limit) return `Count ${m.count}, limit ${m.limit}`;
  if (m.limit) return `Limit ${m.limit}`;
  if (m.count) return `Count ${m.count}`;
  return "";
}
