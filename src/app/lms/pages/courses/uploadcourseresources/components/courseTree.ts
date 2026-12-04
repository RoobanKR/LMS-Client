// Course structure → sidebar tree.
//
// Lifted out of `uploadcourseresources/page.tsx` so the Grades detail screen
// can mount the same SYLLABUS rail without duplicating the transform. Pure
// function, no React, no closure deps — safe to import from anywhere.

import type {
  CourseStructureData, Module, SubModule, SubTopic, Topic,
} from "@/app/lms/pages/courses/api/coursesData";
import type { CourseNode } from "./Types";
import { groupByPhase } from "@/lib/phaseGroups";
import type { AssessmentGroup } from "@/apiServices/moduleAssessments";

/**
 * The modules this rail may show: a phase that Service Mapping hides ("Hide"
 * box - the server sends its name in `hiddenPhases`) is left out with all its
 * modules, so nothing can open them - not the sidebar, not the page's
 * first-module auto-select, not the module count.
 */
function visibleModules(courseData: CourseStructureData): Module[] {
  const data = courseData as CourseStructureData & { phaseNames?: string[]; hiddenPhases?: string[] };
  const modules = courseData.modules || [];
  if (!data.hiddenPhases?.length) return modules;
  const groups = groupByPhase(modules, (m: any) => m?.phase, data.phaseNames || [], data.hiddenPhases);
  return groups ? groups.flatMap((g) => g.items) : modules;
}

export function transformToCourseNodes(courseData: CourseStructureData): CourseNode[] {
  return [{
    id: courseData._id, name: courseData.courseName, type: "course", level: 0,
    originalData: courseData,
    children: visibleModules(courseData).map((module: Module) => ({
      id: module._id, name: module.title, type: "module" as const, level: 1,
      originalData: module,
      children: [
        ...module.topics.map((topic: Topic) => ({
          id: topic._id, name: topic.title, type: "topic" as const, level: 2,
          originalData: topic,
          children: topic.subTopics.map((st: SubTopic) => ({
            id: st._id, name: st.title, type: "subtopic" as const, level: 3, originalData: st,
          })),
        })),
        ...module.subModules.map((sm: SubModule) => ({
          id: sm._id, name: sm.title, type: "submodule" as const, level: 2,
          originalData: sm,
          children: sm.topics.map((topic: Topic) => ({
            id: topic._id, name: topic.title, type: "topic" as const, level: 3,
            originalData: topic,
            children: topic.subTopics.map((st: SubTopic) => ({
              id: st._id, name: st.title, type: "subtopic" as const, level: 4, originalData: st,
            })),
          })),
        })),
      ],
    })),
  }];
}

/** Ancestor ids of `targetId`, root-first. Used to auto-expand a node's path. */
export function findPathToNode(nodes: CourseNode[], targetId: string, trail: string[] = []): string[] | null {
  for (const node of nodes) {
    if (node.id === targetId) return trail;
    const found = node.children && findPathToNode(node.children, targetId, [...trail, node.id]);
    if (found) return found;
  }
  return null;
}

/**
 * The tree with each module's "Assessment" items: Course Structure gave You Do
 * assessment hours to several merged topics (or the whole module), and the
 * item sits right after the last topic it covers — at the end of the module
 * when it covers all of it. Only the Resources workspace adds them; the shared
 * transform above stays as it is (the Grades rail has no such items).
 */
export function withAssessmentNodes(tree: CourseNode[], groups: AssessmentGroup[] | undefined): CourseNode[] {
  if (!groups?.length || !tree.length) return tree;
  const afterTopic = new Map<string, AssessmentGroup[]>();
  const endOfModule = new Map<string, AssessmentGroup[]>();
  for (const g of groups) {
    const at = g.wholeModule ? endOfModule : afterTopic;
    const k = g.wholeModule ? g.moduleId : g.anchorTopicId;
    at.set(k, [...(at.get(k) || []), g]);
  }
  const item = (g: AssessmentGroup, level: number, module: CourseNode): CourseNode => ({
    id: g.key, name: "Assessment", type: "assessment", level,
    originalData: {
      group: g,
      moduleGroups: groups.filter((x) => x.moduleId === g.moduleId),
      moduleName: module.name,
      // The module's skill set applies to its assessments.
      testConfiguration: module.originalData?.testConfiguration,
    },
  });
  const place = (children: CourseNode[], module: CourseNode): CourseNode[] =>
    children.flatMap((c) => {
      if (c.type === "submodule") return [{ ...c, children: place(c.children || [], module) }];
      if (c.type !== "topic") return [c];
      return [c, ...(afterTopic.get(c.id) || []).map((g) => item(g, c.level, module))];
    });
  return tree.map((course) => ({
    ...course,
    children: (course.children || []).map((m) =>
      m.type !== "module" ? m : {
        ...m,
        children: [...place(m.children || [], m), ...(endOfModule.get(m.id) || []).map((g) => item(g, m.level + 1, m))],
      }),
  }));
}
