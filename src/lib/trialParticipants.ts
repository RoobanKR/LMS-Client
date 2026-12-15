// Trial (test) participants.
//
// An admin marks a participant as a trial on the enrol page (Mark as Trial).
// The flag is `isTrial` on their entry in `batchAndParticipants[].users[]`. A
// trial learner takes every activity like anyone else, but is left out of
// every report, export, print and attendance list, and out of the counts and
// averages those show. The server does the same for what it builds itself
// (LMS-Server/utils/trialUsers.js).
//
// The flag is per course: a person is a trial in a course when ANY of their
// entries in it carries the flag, so moving them between batches cannot quietly
// turn them into a real learner.

type Entry = { user?: unknown; isTrial?: unknown } | null | undefined;
type Batch = { users?: Entry[] | null } | null | undefined;
type WithBatches = { batchAndParticipants?: Batch[] | null } | null | undefined;

const idOf = (u: unknown): string => {
  if (!u) return "";
  if (typeof u === "string") return u;
  if (typeof u === "object") {
    const o = u as { _id?: unknown; id?: unknown };
    return String(o._id ?? o.id ?? "");
  }
  return String(u);
};

/** Does a search box's text pick out trial participants? Typing "trial" (or
 *  the start of it: "tri") lists them, as on the enrol page. */
export const searchesTrial = (query: string): boolean => {
  const q = query.trim().toLowerCase();
  return q.length >= 3 && "trial".startsWith(q);
};

/** Is this `batchAndParticipants[].users[]` entry a trial enrolment? */
export const isTrialEntry = (entry: unknown): boolean =>
  !!entry && typeof entry === "object" && (entry as { isTrial?: unknown }).isTrial === true;

/** Ids of the course's trial participants. */
export function trialIdsOf(course: WithBatches): Set<string> {
  const ids = new Set<string>();
  for (const batch of course?.batchAndParticipants || []) {
    for (const entry of batch?.users || []) {
      if (isTrialEntry(entry)) {
        const id = idOf((entry as { user?: unknown }).user);
        if (id) ids.add(id);
      }
    }
  }
  return ids;
}

// One copy per course object: report code calls this from several memos.
const cache = new WeakMap<object, unknown>();

/**
 * The course with its trial participants taken out of every batch — hand
 * this, not the raw course, to anything that lists students for a report,
 * export, print or attendance. Returns the same object when there are none.
 */
export function withoutTrial<T extends WithBatches>(course: T): T {
  if (!course || typeof course !== "object" || !Array.isArray(course.batchAndParticipants)) return course;
  const hit = cache.get(course);
  if (hit) return hit as T;
  const ids = trialIdsOf(course);
  if (ids.size === 0) {
    cache.set(course, course);
    return course;
  }
  const copy = {
    ...course,
    batchAndParticipants: course.batchAndParticipants.map((b) =>
      b && Array.isArray(b.users)
        ? { ...b, users: b.users.filter((e) => !ids.has(idOf((e as { user?: unknown } | null)?.user))) }
        : b
    ),
  } as T;
  cache.set(course, copy);
  return copy;
}
