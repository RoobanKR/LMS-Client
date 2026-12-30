"use client"

// The student's module Assessments page, shown when a course sidebar
// "Assessment" item is picked (Course Structure gave You Do assessment hours to
// a whole module or to several merged topics). It lists the module's You Do
// assessments that belong to this item as cards, through the student
// assessment list's cards layout, so starting, resuming, retests and results
// work exactly as in the You Do › Assessment tab.

import React, { useMemo } from "react"
import Assessments from "./assessments"
import ModuleAssessmentsView from "@/app/lms/pages/courses/components/moduleAssessments/ModuleAssessmentsView"
import { groupKeyForExercise, type AssessmentGroup } from "@/apiServices/moduleAssessments"
import { isAssessmentSubcategory } from "./YouDo/mockTest"
import type { StudentView } from "./lib/studentView"

/**
 * A test opened from an "Assessment" item comes back to the course page with
 * the module as `restoreNodeId` (the test is stored on the module). This note,
 * saved on Start, sends the student back to the item instead.
 */
const ASMT_RETURN_KEY = "lms_student_asmt_return"
const ASMT_RETURN_TTL_MS = 6 * 60 * 60 * 1000

/** The "Assessment" item to reopen for a test of `moduleId` coming back, if one was started lately. */
export function readAssessmentReturn(moduleId: string): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(ASMT_RETURN_KEY) || "null")
    if (v && v.moduleId === moduleId && typeof v.key === "string" && Date.now() - Number(v.at) < ASMT_RETURN_TTL_MS) return v.key
  } catch { /* unreadable: ignore */ }
  return null
}

/** The course node an item's assessments are stored on: a module, or the
 *  sub-module, topic or sub-topic ticked "Assessment". */
function findNode(nodes: any[] | undefined, id: string): any {
  for (const n of nodes || []) {
    if (String(n?._id) === id) return n
    const found = findNode(n.subModules, id) || findNode(n.topics, id) || findNode(n.subTopics, id)
    if (found) return found
  }
  return null
}

interface Props {
  /** The sidebar item's id ("asmt-<topic id>"). */
  itemKey: string
  groups?: AssessmentGroup[]
  groupsLoading?: boolean
  /** courseData.modules (already scoped to the student's batch by the server). */
  modules?: any[]
  courseId?: string
  courseName?: string
  /** The course's You Do assessment tab key (answers are saved under it). */
  subcategory: string
  studentAnswers?: Record<string, any>
  clockOffsetMs?: number
  /** Course Setup › Student view (View Result, Review my answers). */
  studentView?: StudentView
  onExerciseSelect: (exercise: any, options?: any) => void
  onSectionSubmit?: () => void
}

export default function ModuleAssessmentsStudent({
  itemKey, groups, groupsLoading, modules, courseId, courseName, subcategory,
  studentAnswers, clockOffsetMs, studentView, onExerciseSelect, onSectionSubmit,
}: Props) {
  const group = groups?.find(g => g.key === itemKey) || null
  const nodeType = group?.nodeType || "module"
  const module = group ? findNode(modules, group.moduleId) : null

  // The module's own You Do assessments that belong to this item (each one to
  // exactly one of the module's items — see groupKeyForExercise).
  const exercises = useMemo(() => {
    const yd = module?.pedagogy?.You_Do
    if (!group || !yd || typeof yd !== "object" || Array.isArray(yd)) return []
    const moduleGroups = (groups || []).filter(g => g.moduleId === group.moduleId)
    const seen = new Set<string>()
    const out: any[] = []
    for (const key of Object.keys(yd)) {
      if (!isAssessmentSubcategory(key) || !Array.isArray(yd[key])) continue
      for (const ex of yd[key]) {
        const id = ex?._id ? String(ex._id) : ""
        if (!id || seen.has(id) || !ex.exerciseInformation) continue
        if (groupKeyForExercise(ex, moduleGroups) !== group.key) continue
        seen.add(id)
        // Where it is stored: a Mock test's Retest resets it there.
        out.push({ ...ex, __ownerNodeId: group.moduleId, __ownerNodeType: `${nodeType}s` })
      }
    }
    return out
  }, [group, module, groups, nodeType])

  if (!group || !module) {
    return <ModuleAssessmentsView role="student" items={[]} loading={!!groupsLoading} />
  }

  return (
    <Assessments
      layout="cards"
      cardsGroup={group}
      clockOffsetMs={clockOffsetMs}
      studentView={studentView}
      exercises={exercises}
      onExerciseSelect={onExerciseSelect}
      courseId={courseId}
      courseName={courseName}
      method="you-do"
      category="You_Do"
      subcategory={subcategory}
      topic={module.title}
      module={module.title}
      nodeType={nodeType}
      hierarchy={[module.title]}
      currentHierarchy={[module.title]}
      selectedItem={{ id: group.moduleId, title: module.title, type: nodeType }}
      studentAnswers={studentAnswers}
      onSectionSubmit={onSectionSubmit}
      onCardStart={() => {
        try {
          localStorage.setItem(ASMT_RETURN_KEY, JSON.stringify({ moduleId: group.moduleId, key: group.key, at: Date.now() }))
        } catch { /* storage full: the student lands on the module instead */ }
      }}
    />
  )
}
