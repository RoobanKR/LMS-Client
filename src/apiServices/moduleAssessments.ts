// Module-level Assessments — where the course sidebar shows "Assessment" items.
//
// Course Structure's hours grid can give You Do "Assessment" hours to several
// merged rows (a whole module or sub-module, some topics, some sub-topics); each
// such merge is one assessment slot, shown at the bottom of what was merged. The server works
// them out (GET /module-assessments/groups/:courseId), so the trainer
// workspace and the student course view place them the same way.
import { useQuery } from "@tanstack/react-query";
import { http } from "@/lib/http";

export interface AssessmentGroup {
  /** "asmt-<anchor id>" — the sidebar item's id. */
  key: string;
  moduleId: string;
  /** What the merge covers, in course order: topics; a sub-topic when only part
   *  of its topic is merged; a sub-module without topics. */
  topicIds: string[];
  topics: { id: string; title: string }[];
  /** The item sits right after this sub-module, topic or sub-topic. */
  anchorId: string;
  /** The merged cell's You Do assessment hours. */
  hours: number;
  /** The merge spans the whole module: the item is the module's last. */
  wholeModule: boolean;
  /**
   * The slot of an assessment module (Course Structure's "Assessment" box):
   * key "asmt-<module id>", no topics. The sidebar shows the module itself as
   * the item, with no dropdown.
   */
  assessmentModule?: boolean;
  /**
   * The slot of a sub-module, topic or sub-topic ticked "Assessment": key
   * "asmt-own-<node id>"; `moduleId` is then the node itself (always where the
   * slot's assessments are stored).
   */
  nodeType?: AssessmentNodeType;
}

export type AssessmentNodeType = "submodule" | "topic" | "subtopic";

/** A module ticked "Assessment" in Course Structure (`isAssessment`): it holds no topics. */
export const isAssessmentModule = (module: any): boolean => module?.isAssessment === true;

/** The sidebar item id of an assessment module. */
export const assessmentModuleKey = (moduleId: string) => `asmt-${moduleId}`;

/** The sidebar item id of a sub-module, topic or sub-topic ticked "Assessment"
 *  ("asmt-<topic id>" is the item of a merged cell ending at that topic). */
export const assessmentNodeKey = (nodeId: string) => `asmt-own-${nodeId}`;

/** A course node with the "Assessment" box ticked that opens as its
 *  assessments: any module; below that, one with nothing under it. */
export const isAssessmentNode = (node: any, isModule: boolean): boolean =>
  node?.isAssessment === true && (isModule || !(node.topics?.length || node.subTopics?.length));

/** The slot a course node opens as (it is ticked "Assessment"), if any. */
export const ownAssessmentGroup = (groups: AssessmentGroup[] | undefined, nodeId: string): AssessmentGroup | undefined =>
  groups?.find((g) => (g.assessmentModule || g.nodeType) && g.moduleId === String(nodeId));

/** The ticked sub-modules, topics and sub-topics under `modules`. */
function tickedNodes(modules: any[]): { id: string; nodeType: AssessmentNodeType }[] {
  const out: { id: string; nodeType: AssessmentNodeType }[] = [];
  const walk = (nodes: any[] | undefined, nodeType: AssessmentNodeType) => {
    for (const n of nodes || []) {
      if (isAssessmentNode(n, false)) out.push({ id: String(n._id), nodeType });
      walk(n.topics, "topic");
      walk(n.subTopics, "subtopic");
    }
  };
  for (const m of modules) {
    if (isAssessmentModule(m)) continue;
    walk(m.subModules, "submodule");
    walk(m.topics, "topic");
  }
  return out;
}

/**
 * The course's slots, plus one for each assessment module (or other node
 * ticked "Assessment") the list lacks (the list is still loading, or the server
 * predates the flag), so it always opens as its Assessment item, never as an
 * empty folder.
 */
export function withAssessmentModuleGroups(
  groups: AssessmentGroup[] | undefined,
  modules: any[] | undefined,
): AssessmentGroup[] | undefined {
  const missing = (modules || []).filter((m) =>
    isAssessmentModule(m) && !groups?.some((g) => g.moduleId === String(m._id) && g.assessmentModule));
  const missingNodes = tickedNodes(modules || []).filter((n) => !ownAssessmentGroup(groups, n.id));
  if (!missing.length && !missingNodes.length) return groups;
  return [
    ...(groups || []).filter((g) => !missing.some((m) => String(m._id) === g.moduleId)),
    ...missing.map((m): AssessmentGroup => ({
      key: assessmentModuleKey(String(m._id)), moduleId: String(m._id),
      topicIds: [], topics: [], anchorId: "", hours: 0, wholeModule: true, assessmentModule: true,
    })),
    ...missingNodes.map((n): AssessmentGroup => ({
      key: assessmentNodeKey(n.id), moduleId: n.id, nodeType: n.nodeType,
      topicIds: [], topics: [], anchorId: "", hours: 0, wholeModule: true,
    })),
  ];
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
  // Opening the course again shows a merge made in Course Structure just now.
  refetchOnMount: "always" as const,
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
 * the slot sharing most of its covered topics (on a tie the slot covering
 * less, then the later one); one
 * that covers none of them goes to the module's last slot.
 */
export function groupKeyForExercise(ex: any, moduleGroups: AssessmentGroup[]): string | null {
  if (!moduleGroups.length) return null;
  const covered = new Set(coveredTopicIds(ex));
  let best = moduleGroups[moduleGroups.length - 1];
  let bestScore = 0;
  for (const g of moduleGroups) {
    const score = g.topicIds.filter((id) => covered.has(id)).length;
    if (score > bestScore || (score > 0 && score === bestScore && g.topicIds.length <= best.topicIds.length)) { best = g; bestScore = score; }
  }
  return best.key;
}
