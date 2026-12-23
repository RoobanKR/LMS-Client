import { API_BASE_URL } from "@/lib/http";
import { getToken } from "@/lib/session";

// ─── The Activity log (GET /api/assessment/activity-log, staff only) ───────
// What students did in the test and what happened to their attempts, newest
// first. Server: utils/assessmentActivityLog.js.

export type ActivityCategory = "flow" | "security" | "connection";

export interface ActivityEntry {
  id: string;
  studentId: string;
  type: string;
  category: ActivityCategory;
  /** The security setting a security entry belongs to (tabSwitch, fullscreenExit…). */
  kind: string | null;
  questionId: string | null;
  detail: string;
  count: number | null;
  limit: number | null;
  seconds: number | null;
  source: "client" | "server";
  /** The system (browser) it came from; null: the server's own doing. */
  systemId?: string | null;
  /** "Chrome on Windows". */
  systemLabel?: string;
  /** The IP address it reached the server from ("" when none). */
  ip?: string;
  at: string;
}

/** A system a student used, as the server lists them (first seen first). */
export interface ActivitySystem {
  id: string;
  label: string;
  /** The latest IP address the system came from. */
  ip?: string;
  firstAt: string;
}

/** studentId → the systems they used in the test, in the order first seen. */
export type ActivitySystems = Record<string, ActivitySystem[]>;

export interface ActivityQuery {
  assessmentId: string;
  studentId?: string | null;
  /** One system's entries only. */
  systemId?: string | null;
  categories?: string[];
  kinds?: string[];
  types?: string[];
  /** The last entry shown: the page after it. */
  before?: string | null;
  limit?: number;
}

/** A page of the log; the first page (no `before`) also lists the systems. */
export async function fetchActivityLog(
  q: ActivityQuery,
): Promise<{ events: ActivityEntry[]; hasMore: boolean; systems?: ActivitySystems }> {
  const params = new URLSearchParams({ assessmentId: q.assessmentId, limit: String(q.limit ?? 100) });
  if (q.studentId) params.set("studentId", q.studentId);
  if (q.systemId) params.set("systemId", q.systemId);
  if (q.categories?.length) params.set("categories", q.categories.join(","));
  if (q.kinds?.length) params.set("kinds", q.kinds.join(","));
  if (q.types?.length) params.set("types", q.types.join(","));
  if (q.before) params.set("before", q.before);
  const token = getToken();
  const res = await fetch(`${API_BASE_URL}/api/assessment/activity-log?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body && typeof body.message === "string" && body.message) || `HTTP ${res.status}`);
  return {
    events: Array.isArray(body.events) ? body.events : [],
    hasMore: !!body.hasMore,
    systems: body.systems && typeof body.systems === "object" ? (body.systems as ActivitySystems) : undefined,
  };
}
