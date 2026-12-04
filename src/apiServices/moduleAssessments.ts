// Module-level Assessments — where the course sidebar shows "Assessment" items.
//
// Course Structure's hours grid can give You Do "Assessment" hours to a whole
// module or to several merged topics; each such merge is one assessment slot,
// shown in the sidebar right after the last topic it covers. The server works
// them out (GET /module-assessments/groups/:courseId), so the trainer
// workspace and the student course view place them the same way.
import { useQuery } from "@tanstack/react-query";
import { http } from "@/lib/http";

export interface AssessmentGroup {
  /** "asmt-<last topic id>" — the sidebar item's id. */
  key: string;
  moduleId: string;
  /** The topics the merge covers, in course order. */
  topicIds: string[];
  topics: { id: string; title: string }[];
  /** The item sits right after this topic. */
  anchorTopicId: string;
  /** The merged cell's You Do assessment hours. */
  hours: number;
  /** The merge spans every topic of the module. */
  wholeModule: boolean;
}

export interface AssessmentGroupsData {
  groups: AssessmentGroup[];
  /** Server clock minus this PC's clock (ms): a student's Start opens by the server's time. */
  clockOffsetMs: number;
}

export async function fetchAssessmentGroups(courseId: string): Promise<AssessmentGroupsData> {
  const sentAt = Date.now();
  const { data } = await http.get(`/module-assessments/groups/${courseId}`);
  const serverNow = Date.parse(data?.serverNow);
  return {
    groups: Array.isArray(data?.groups) ? data.groups : [],
    // Measured against the request's midpoint, so the round trip counts half.
    clockOffsetMs: isNaN(serverNow) ? 0 : serverNow - (sentAt + Date.now()) / 2,
  };
}

const groupsQuery = (courseId?: string | null) => ({
  queryKey: ["module-assessment-groups", courseId],
  queryFn: () => fetchAssessmentGroups(courseId as string),
  enabled: !!courseId,
  staleTime: 5 * 60 * 1000,
});

/** The course's assessment slots, in course order. */
export function useAssessmentGroups(courseId?: string | null) {
  return useQuery({ ...groupsQuery(courseId), select: (d: AssessmentGroupsData) => d.groups });
}

/** Server clock minus this PC's clock, in ms (0 until known). */
export function useServerClockOffset(courseId?: string | null): number {
  return useQuery({ ...groupsQuery(courseId), select: (d: AssessmentGroupsData) => d.clockOffsetMs }).data ?? 0;
}

/** The ids of an assessment's "Covered topics" (`selectedTopics`, saved as `{ id, title, level }`). */
export function coveredTopicIds(ex: any): string[] {
  return (Array.isArray(ex?.selectedTopics) ? ex.selectedTopics : [])
    .map((t: any) => String(typeof t === "string" ? t : t?.id ?? ""))
    .filter(Boolean);
}

/**
 * Which of a module's assessment slots an assessment saved on that module
 * belongs to, so each one shows under exactly one sidebar "Assessment" item:
 * the slot sharing most of its covered topics (the later slot on a tie); one
 * that covers none of them goes to the module's last slot.
 */
export function groupKeyForExercise(ex: any, moduleGroups: AssessmentGroup[]): string | null {
  if (!moduleGroups.length) return null;
  const covered = new Set(coveredTopicIds(ex));
  let best = moduleGroups[moduleGroups.length - 1];
  let bestScore = 0;
  for (const g of moduleGroups) {
    const score = g.topicIds.filter((id) => covered.has(id)).length;
    if (score > 0 && score >= bestScore) { best = g; bestScore = score; }
  }
  return best.key;
}
