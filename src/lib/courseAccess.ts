// Course access, as set on the Participants page. Mirrors
// LMS-Server/utils/courseAccess.js: the server is what refuses a closed
// course; this only decides what the screens say about it.

export interface CourseAccess {
  disabled?: boolean;
  startAt?: string | null;
  endAt?: string | null;
}

export type CourseClosedReason = "disabled" | "not_started" | "ended";

export const courseClosedReason = (
  access: CourseAccess | null | undefined,
  now: number = Date.now()
): CourseClosedReason | null => {
  if (!access) return null;
  if (access.disabled) return "disabled";
  if (access.startAt && now < new Date(access.startAt).getTime()) return "not_started";
  if (access.endAt && now >= new Date(access.endAt).getTime()) return "ended";
  return null;
};

export const formatAccessTime = (iso: string): string =>
  new Date(iso).toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
  });

export const COURSE_CLOSED_LABEL: Record<CourseClosedReason, string> = {
  disabled: "Closed",
  not_started: "Not open yet",
  ended: "Ended",
};

/** What a student is told when the course does not open. */
export const courseClosedMessage = (reason: CourseClosedReason, access?: CourseAccess | null): string => {
  if (reason === "not_started") {
    return access?.startAt
      ? `This course opens on ${formatAccessTime(access.startAt)}.`
      : "This course is not open yet.";
  }
  if (reason === "ended") return "Access to this course has ended. Please contact administration.";
  return "Access to this course is turned off. Please contact administration.";
};
