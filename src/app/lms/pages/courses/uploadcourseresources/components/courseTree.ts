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
import {
  assessmentModuleKey, assessmentNodeKey, withAssessmentModuleGroups, type AssessmentGroup,
} from "@/apiServices/moduleAssessments";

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
 *
 * An assessment module (Course Structure's "Assessment" box) becomes its own
 * item: the module's row itself, with its title and no dropdown, id
 * "asmt-<module id>" (its `originalData.phase` keeps it in its phase). A
 * sub-module, topic or sub-topic with the box ticked does the same in its own
 * place, id "asmt-own-<node id>".
 */
export function withAssessmentNodes(tree: CourseNode[], serverGroups: AssessmentGroup[] | undefined): CourseNode[] {
  if (!tree.length) return tree;
  const groups = withAssessmentModuleGroups(
    serverGroups,
    tree.flatMap((c) => (c.children || []).filter((m) => m.type === "module").map((m) => m.originalData)),
  );
  if (!groups?.length) return tree;
  const ownSlot = new Map(groups.filter((g) => g.assessmentModule || g.nodeType).map((g) => [g.moduleId, g]));
  const afterTopic = new Map<string, AssessmentGroup[]>();
  const endOfModule = new Map<string, AssessmentGroup[]>();
  for (const g of groups) {
    if (g.assessmentModule || g.nodeType) continue;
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
  // A ticked node's row: its own title, the assessments stored on it. `path`:
  // its parents and itself, for the assessment page's names.
  const nodeItem = (g: AssessmentGroup, node: CourseNode, path: CourseNode[], module: CourseNode): CourseNode => {
    const it = item(g, node.level, module);
    const nameOf = (type: CourseNode["type"]) => path.find((p) => p.type === type)?.name || "";
    return {
      ...it, name: node.name,
      originalData: {
        ...it.originalData,
        testConfiguration: node.originalData?.testConfiguration,
        submoduleName: nameOf("submodule"), topicName: nameOf("topic"), subtopicName: nameOf("subtopic"),
      },
    };
  };
  const place = (children: CourseNode[], module: CourseNode, path: CourseNode[] = []): CourseNode[] =>
    children.flatMap((c) => {
      const own = ownSlot.get(c.id);
      const node = own && !c.children?.length ? nodeItem(own, c, [...path, c], module)
        : c.children?.length ? { ...c, children: place(c.children, module, [...path, c]) } : c;
      if (c.type !== "topic") return [node];
      return [node, ...(afterTopic.get(c.id) || []).map((g) => item(g, c.level, module))];
    });
  const moduleItem = (g: AssessmentGroup, module: CourseNode): CourseNode => {
    const it = item(g, module.level, module);
    return { ...it, name: module.name, originalData: { ...it.originalData, phase: module.originalData?.phase, assessmentModule: true } };
  };
  return tree.map((course) => ({
    ...course,
    children: (course.children || []).map((m) =>
      m.type !== "module" ? m
      : ownSlot.has(m.id) ? moduleItem(ownSlot.get(m.id)!, m)
      : {
        ...m,
        children: [...place(m.children || [], m), ...(endOfModule.get(m.id) || []).map((g) => item(g, m.level + 1, m))],
      }),
  }));
}

/** A node in the sidebar's tree; the id of a node ticked "Assessment" finds its Assessment item. */
export function findSidebarNode(tree: CourseNode[], id: string): CourseNode | null {
  const find = (nodes: CourseNode[], target: string): CourseNode | null => {
    for (const n of nodes) {
      if (n.id === target) return n;
      const found = find(n.children || [], target);
      if (found) return found;
    }
    return null;
  };
  return find(tree, id) || find(tree, assessmentNodeKey(id)) || find(tree, assessmentModuleKey(id));
}
