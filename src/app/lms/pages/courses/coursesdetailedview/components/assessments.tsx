"use client"

import { skillLabel } from '@/lib/skillLabels';
import { exerciseLanguages } from '@/lib/codeLanguages';
import { useState, useMemo, useEffect, useRef } from "react"
import ReactDOM from "react-dom"
import {
  AlertCircle, X, Play, Zap, Trophy, Star,
  CheckSquare, Code2, Layers, HelpCircle, BookOpen,
  Calendar, Hourglass, Lock, CheckCircle, Code,
  Info, Target, Settings, FileText, BarChart2, Shield, Cpu,
  Search, Filter, ChevronDown, ChevronLeft, ChevronRight, LayoutList,
  RotateCcw, ArrowUpDown, ArrowUp, ArrowDown,
  SlidersHorizontal, Eye, ClipboardCheck,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { retestApi } from "@/app/lms/pages/courses/coursesdetailedview/api/retest"
import { isMockAssessment } from "@/app/lms/pages/courses/coursesdetailedview/components/YouDo/mockTest"
import TableFooter from "@/app/lms/shared/listing/TableFooter"
import { FloatingDueDateFilter, FloatingFilterSelect } from "./FloatingFilterSelect"
import { SectionStartPopup } from "@/app/lms/pages/courses/coursesdetailedview/components/section-based-assessments"
import SectionBasedTestPage from "@/app/lms/pages/courses/coursesdetailedview/components/YouDo/SectionBasedTestPage"
import ModuleAssessmentsView from "@/app/lms/pages/courses/components/moduleAssessments/ModuleAssessmentsView"
import type {
  AsmtStatus, CardMenuItem, ModuleAssessmentCardData, StudentAction, StudentButtonKey,
} from "@/app/lms/pages/courses/components/moduleAssessments/ModuleAssessmentsView"
import { openStudentReview, reviewOpensAtMs } from "./studentReview/reviewData"
import { STUDENT_VIEW_ALL, studentReviewAccess, studentReviewOf, type StudentView } from "./lib/studentView"
import { attemptsAllowedOf, cardFacts, cardTopics, durationLabel, scheduleDateLabel, scheduleTimeLabel } from "@/app/lms/pages/courses/components/moduleAssessments/cardFormat"
import type { AssessmentGroup } from "@/apiServices/moduleAssessments"
import { useTickAtNextStart } from "./useTickAtNextStart"
import { openInStudentView } from "@/lib/studentView"
import { resumeDeadlineMs, studentCloseMs, timeLeftLabel, useOpenAttempts, whenLabel, type OpenAttempt } from "./YouDo/resumeWindow"
import { logTestActivity } from "./YouDo/testActivityLog"
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink";

// ─── Interfaces ────────────────────────────────────────────────────────────────

interface ExerciseInformation {
  exerciseId: string
  exerciseName: string
  description: string
  exerciseLevel: "beginner" | "medium" | "hard" | "intermediate" | "advanced" | "expert"
  totalDuration?: number
  totalPoints?: number
  totalQuestions?: number
  _id?: string
}

interface McqQuestionConfiguration {
  totalQuestions?: number
  marksPerQuestion?: number
  totalMarks?: number
  easyCount?: number
  mediumCount?: number
  hardCount?: number
  submissionAttempts?: number
  [key: string]: any
}

interface QuestionConfiguration {
  mcqQuestionConfiguration?: McqQuestionConfiguration
  programmingQuestionConfiguration?: {
    submissionAttempts?: number
    [key: string]: any
  }
  othersQuestionConfiguration?: {
    submissionAttempts?: number
    [key: string]: any
  }
  [key: string]: any
}

interface ConfigurationType {
  mcqMode: boolean
  programmingMode: boolean
  combinedMode: boolean
  _id?: string
}

interface LevelConfiguration {
  levelType: "levelBased" | "general"
  levelBased?: { easy: number; medium: number; hard: number }
  general?: number
}

interface ProgrammingSettings {
  selectedModule?: string
  selectedLanguages?: string[]
  _id?: string
  levelConfiguration?: LevelConfiguration
}

interface AvailabilityPeriod {
  startDate: string
  endDate: string
  gracePeriodAllowed: boolean
  gracePeriodDate: string | null
  cutOffEnabled?: boolean
  cutOffDate?: string | null
  extendedDays?: number
  _id?: string
}

interface QuestionBehavior {
  shuffleQuestions?: boolean
  allowNext?: boolean
  allowSkip?: boolean
  attemptLimitEnabled?: boolean
  maxAttempts?: number
  _id?: string
}

interface EvaluationSettings {
  practiceMode?: boolean
  manualEvaluation?: { enabled: boolean; submissionNeeded: boolean; _id?: string }
  aiEvaluation?: boolean
  automationEvaluation?: boolean
  _id?: string
}

interface McqQuestion {
  questionType: string
  mcqQuestionTitle?: string
  mcqQuestionDifficulty?: string
  mcqQuestionType?: string
  [key: string]: any
}

interface Exercise {
  _id: string
  exerciseType?: "MCQ" | "Programming" | "Combined" | string
  exerciseInformation: ExerciseInformation
  configurationType?: ConfigurationType
  questionConfiguration?: QuestionConfiguration
  programmingSettings?: ProgrammingSettings
  availabilityPeriod: AvailabilityPeriod
  questionBehavior?: QuestionBehavior
  evaluationSettings?: EvaluationSettings
  questions?: McqQuestion[]
  createdAt: string
  updatedAt: string
  version?: number
  createdBy?: string
  isGraded?: boolean
}

interface StudentAnswer {
  exerciseId: string
  status: string
  _id: string
}

interface ExerciseSelectOptions {
  resetProgress?: boolean
}

interface ExercisesProps {
  courseId?: number | string
  courseName?: string
  exercises: Exercise[]
  onExerciseSelect: (exercise: Exercise, options?: ExerciseSelectOptions) => void
  method?: string
  category?: string
  subcategory?: string
  topic?: string
  module?: string
  nodeType?: string
  hierarchy?: string[]
  selectedItem?: any
  currentHierarchy?: string[]
  studentAnswers?: { [section: string]: any }
  /** Called after a section-based assessment is successfully submitted — use to refetch studentAnswers */
  onSectionSubmit?: () => void
  /**
   * "cards": a module's Assessments page (the sidebar's "Assessment" item) —
   * one card per scheduled assessment instead of the table. The cards follow
   * the table's rules and run Start / Resume / Retest / View Result through
   * this list's own flows.
   */
  layout?: 'table' | 'cards'
  /** Cards: the Assessment item's slot (its topics stand in for a test saved without any). */
  cardsGroup?: AssessmentGroup | null
  /** Server clock minus this PC's clock (ms), so a test opens by the server's time. */
  clockOffsetMs?: number
  /** Cards: called right before a test is opened from a card. */
  onCardStart?: (exercise: Exercise) => void
  /**
   * Course Setup › Student view. A submitted test offers View Result only
   * with View grade (and the exercise's own Show the View Result button), and
   * ⋮ › Review my answers only with Review code answer; with neither it
   * shows just "Submitted".
   */
  studentView?: StudentView
}

// ─── Helpers ───────────────────────────────────────────────────────────────────
function getTotalQuestions(exercise: Exercise): number {
  if (exercise.questions && exercise.questions.length > 0) return exercise.questions.length
  return getConfiguredQuestionCount(exercise)
}
function getConfiguredQuestionCount(exercise: Exercise): number {
  const qc = exercise.questionConfiguration as any
  const progCfg = qc?.programmingQuestionConfiguration
  const mcqCfg = qc?.mcqQuestionConfiguration
  const othersCfg = qc?.othersQuestionConfiguration

  const countFromLevelCfg = (cfg: any): number => {
    if (!cfg) return 0
    const configType = cfg.questionConfigType

    if (configType === 'levelBased') {
      const lbc = cfg.levelBasedCounts
      return (lbc?.easy || 0) + (lbc?.medium || 0) + (lbc?.hard || 0)
    }
    if (configType === 'general') {
      return cfg.generalQuestionCount || 0
    }
    // backend uses 'selectionLevel'; keep 'selection' for back-compat
    if (configType === 'selectionLevel' || configType === 'selection') {
      const slc = cfg.selectionLevelCounts
      return (slc?.easy || 0) + (slc?.medium || 0) + (slc?.hard || 0)
    }

    // fallback: try all three and take whichever is non-zero
    const lbc = cfg.levelBasedCounts
    const levelSum = (lbc?.easy || 0) + (lbc?.medium || 0) + (lbc?.hard || 0)
    if (levelSum > 0) return levelSum
    const slc = cfg.selectionLevelCounts
    const selSum = (slc?.easy || 0) + (slc?.medium || 0) + (slc?.hard || 0)
    if (selSum > 0) return selSum
    if (cfg.generalQuestionCount > 0) return cfg.generalQuestionCount
    return 0
  }

  const progCount = countFromLevelCfg(progCfg)
  const othersCount = countFromLevelCfg(othersCfg)
  // backend stores MCQ count as totalMcqQuestions; keep totalQuestions as fallback
  const mcqCount = mcqCfg?.totalMcqQuestions || mcqCfg?.totalQuestions || 0

  const sum = progCount + othersCount + mcqCount
  if (sum > 0) return sum

  if (exercise.exerciseInformation?.totalQuestions) return exercise.exerciseInformation.totalQuestions

  return 0
}

// Compute how many questions of a given level-based config are allocated.
function levelConfigCount(cfg: any): number {
  if (!cfg) return 0
  const t = cfg.questionConfigType
  if (t === 'general') return cfg.generalQuestionCount || 0
  if (t === 'levelBased') {
    const c = cfg.levelBasedCounts
    return (c?.easy || 0) + (c?.medium || 0) + (c?.hard || 0)
  }
  if (t === 'selectionLevel' || t === 'selection') {
    const c = cfg.selectionLevelCounts
    return (c?.easy || 0) + (c?.medium || 0) + (c?.hard || 0)
  }
  // fallback: any populated bucket
  const lbc = cfg.levelBasedCounts
  const lvl = (lbc?.easy || 0) + (lbc?.medium || 0) + (lbc?.hard || 0)
  if (lvl > 0) return lvl
  const slc = cfg.selectionLevelCounts
  const sel = (slc?.easy || 0) + (slc?.medium || 0) + (slc?.hard || 0)
  if (sel > 0) return sel
  return cfg.generalQuestionCount || 0
}

// An exercise is listed only when every configured bucket (mcq / programming /
// others) has questions[] actually filled per its allocation. For Combined,
// BOTH the mcq side and the programming side must be filled.
function isExerciseFullyConfigured(exercise: Exercise): boolean {
  const qc = exercise.questionConfiguration as any
  const mcqCfg = qc?.mcqQuestionConfiguration
  const progCfg = qc?.programmingQuestionConfiguration
  const othersCfg = qc?.othersQuestionConfiguration

  const mcqConfigured =
    mcqCfg?.totalMcqQuestions ||
    mcqCfg?.totalQuestions ||
    ((mcqCfg?.easyCount || 0) + (mcqCfg?.mediumCount || 0) + (mcqCfg?.hardCount || 0)) ||
    0
  const progConfigured = levelConfigCount(progCfg)
  const othersConfigured = levelConfigCount(othersCfg)

  // No allocation at all → nothing to show.
  if (!mcqConfigured && !progConfigured && !othersConfigured) return false

  // Bucket the actual questions by type (case-insensitive). Unknown/missing
  // questionType is treated as "programming" for back-compat with older data.
  const buckets = { mcq: 0, programming: 0, others: 0 }
  for (const q of exercise.questions || []) {
    const t = String((q as any)?.questionType || '').toLowerCase()
    if (t === 'mcq') buckets.mcq++
    else if (t === 'others' || t === 'other') buckets.others++
    else if (t === 'programming') buckets.programming++
    else buckets.programming++  // fallback
  }

  // Each configured bucket must be fully filled.
  if (mcqConfigured && buckets.mcq < mcqConfigured) return false
  if (progConfigured && buckets.programming < progConfigured) return false
  if (othersConfigured && buckets.others < othersConfigured) return false

  return true
}

function getTotalMarks(exercise: Exercise): number | null {
  if (exercise.isGraded === false) return null
  const mcqConfig = exercise.questionConfiguration?.mcqQuestionConfiguration
  if (mcqConfig?.totalMarks) return mcqConfig.totalMarks
  if (mcqConfig?.marksPerQuestion && exercise.questions?.length)
    return mcqConfig.marksPerQuestion * exercise.questions.length
  if (exercise.exerciseInformation.totalPoints) return exercise.exerciseInformation.totalPoints
  return null
}

function getMarksPerQuestion(exercise: Exercise): number | null {
  if (exercise.isGraded === false) return null
  return exercise.questionConfiguration?.mcqQuestionConfiguration?.marksPerQuestion ?? null
}

// Attempts the test allows: the Attempt limit's count when it is on, ONE when
// it is off (the default) — the cards' rule (cardFormat.attemptsAllowedOf).
// A stored count with the limit off no longer counts.
function getSubmissionAttempts(exercise: Exercise): number {
  return attemptsAllowedOf(exercise)
}

// The student's answer record for this test, wherever the answers keep it.
function findAnswerEntry(exercise: Exercise, studentAnswers?: ExercisesProps['studentAnswers']): any {
  if (!studentAnswers) return null
  const matchId = (a: any) => a?.exerciseId === exercise._id || a?._id === exercise._id || a?.id === exercise._id
  const seen = new Set<any>()
  const walk = (node: any): any => {
    if (!node || typeof node !== 'object' || seen.has(node)) return null
    seen.add(node)
    if (Array.isArray(node)) {
      const hit = node.find(matchId)
      if (hit) return hit
      for (const item of node) { const r = walk(item); if (r) return r }
      return null
    }
    for (const v of Object.values(node)) { const r = walk(v); if (r) return r }
    return null
  }
  return walk(studentAnswers)
}

// True when this answer record holds a submitted answer (a trainer's Unlock
// keeps the previous attempt's answers, statuses included).
function hasSubmittedAnswer(entry: any): boolean {
  return Array.isArray(entry?.questions) && entry.questions.some((q: any) => {
    const s = String(q?.status || '').toLowerCase()
    return s === 'solved' || s === 'submitted' || s === 'evaluated' || s === 'completed'
  })
}

// A Mock test's attempts so far: the ones Retest already cleared (the server's
// `retakesTaken`) plus the current one once it is finished. Retest is offered
// only while this is below the test's attempts.
function getMockAttemptsUsed(
  exercise: Exercise,
  studentAnswers: ExercisesProps['studentAnswers'] | undefined,
  testSubmissions: number,
): number {
  const retaken = Math.max(0, Number(findAnswerEntry(exercise, studentAnswers)?.retakesTaken) || 0)
  return retaken + (testSubmissions >= 1 ? 1 : 0)
}

function getTestSubmissions(
  exercise: Exercise,
  studentAnswers?: ExercisesProps['studentAnswers'],
  method?: string,
  subcategory?: string
): number {
  if (!studentAnswers || !method) return 0
  try {
    const matchId = (a: any) =>
      a?.exerciseId === exercise._id || a?._id === exercise._id || a?.id === exercise._id
    // Some backend paths persist `status: "completed"` on the parent answer
    // doc but don't increment `testSubmissions`. Treat a completed parent as
    // ≥ 1 submission so the row's "Submitted" / "Re Submit" branch lights up
    // instead of showing the Start button on a test the student already
    // finished. The same heuristic applies if the user submitted at least
    // one question (`questions[].status` of `solved` / `submitted` /
    // `evaluated`) — that's a stronger signal than the parent counter.
    const tallySubmissions = (entry: any): number => {
      const counter = Number(entry?.testSubmissions) || 0
      if (counter > 0) return counter
      const parentStatus = String(entry?.status || '').toLowerCase()
      if (parentStatus === 'completed' || parentStatus === 'submitted' || parentStatus === 'solved') return 1
      // Ended by a security limit (tab switches, face detection) or time-up
      // and locked (POST /exercise/lock, Server utils/attemptSecurityEnd.js):
      // the attempt is over — done, never Start or Resume. An Unlock or a
      // Retest sets the record back to in-progress.
      if (parentStatus === 'terminated') return 1
      // A coordinator Unlock resets the attempt but KEEPS the previous answers
      // (with their submitted statuses) so the retake opens pre-filled. Those
      // must not count, or the row stays "Submitted" with no Start button —
      // only a question submitted AFTER the unlock is a new submission.
      const unlockedAtMs = entry?.retestWindow?.unlockedAt ? new Date(entry.retestWindow.unlockedAt).getTime() : 0
      if (Array.isArray(entry?.questions)) {
        const anySubmitted = entry.questions.some((q: any) => {
          const s = String(q?.status || '').toLowerCase()
          if (!(s === 'solved' || s === 'submitted' || s === 'evaluated' || s === 'completed')) return false
          if (!unlockedAtMs) return true
          const at = new Date(q?.submittedAt || q?.updatedAt || 0).getTime()
          return at > unlockedAtMs
        })
        if (anySubmitted) return 1
      }
      return 0
    }
    const deepFind = (node: any): number => {
      if (!node || typeof node !== 'object') return 0
      if (Array.isArray(node)) {
        const found = node.find(matchId)
        if (found) return tallySubmissions(found)
        for (const item of node) { const r = deepFind(item); if (r > 0) return r }
        return 0
      }
      for (const arr of ['assignments', 'assessments', 'exercises', 'submissions']) {
        if (Array.isArray(node[arr])) {
          const found = node[arr].find(matchId)
          if (found) return tallySubmissions(found)
        }
      }
      for (const v of Object.values(node)) {
        if (v && typeof v === 'object') { const r = deepFind(v); if (r > 0) return r }
      }
      return 0
    }
    const ml = method.toLowerCase().replace(/[-_\s]/g, '')
    const candidates: string[] = []
    if (ml.includes('ido')) candidates.push('I_Do', 'i_do', 'IDo', 'i-do', 'ido')
    if (ml.includes('wedo')) candidates.push('We_Do', 'we_do', 'WeDo', 'we-do', 'wedo')
    if (ml.includes('youdo')) candidates.push('You_Do', 'you_do', 'YouDo', 'you-do', 'youdo')
    candidates.push(method, method.replace(/-/g, '_'), method.replace(/_/g, '-'))
    const tried = new Set<string>()
    for (const key of candidates) {
      if (tried.has(key)) continue
      tried.add(key)
      const sec = studentAnswers[key]
      if (!sec) continue
      const r = deepFind(sec)
      if (r > 0) return r
    }
    for (const key of Object.keys(studentAnswers)) {
      const r = deepFind(studentAnswers[key])
      if (r > 0) return r
    }
    return 0
  } catch (err) {
    console.error('getTestSubmissions error:', err)
    return 0
  }
}

// Returns the per-student retest window (granted by a coordinator's "Unlock")
// for this exercise, by deep-scanning the student's answers — mirrors
// getTestSubmissions. Lets the Start button reappear for that student only.
function getRetestWindow(
  exercise: Exercise,
  studentAnswers?: ExercisesProps['studentAnswers'],
  method?: string,
  subcategory?: string
): { start: Date | null; end: Date | null } | null {
  if (!studentAnswers || !method) return null
  try {
    const matchId = (a: any) =>
      a?.exerciseId === exercise._id || a?._id === exercise._id || a?.id === exercise._id
    const pickWindow = (entry: any): { start: Date | null; end: Date | null } | null => {
      const w = entry?.retestWindow
      if (!w || (!w.startDate && !w.endDate)) return null
      return {
        start: w.startDate ? new Date(w.startDate) : null,
        end: w.endDate ? new Date(w.endDate) : null,
      }
    }
    const deepFind = (node: any): { start: Date | null; end: Date | null } | null => {
      if (!node || typeof node !== 'object') return null
      if (Array.isArray(node)) {
        const found = node.find(matchId)
        if (found) { const w = pickWindow(found); if (w) return w }
        for (const item of node) { const r = deepFind(item); if (r) return r }
        return null
      }
      for (const arr of ['assignments', 'assessments', 'exercises', 'submissions']) {
        if (Array.isArray(node[arr])) {
          const found = node[arr].find(matchId)
          if (found) { const w = pickWindow(found); if (w) return w }
        }
      }
      for (const v of Object.values(node)) {
        if (v && typeof v === 'object') { const r = deepFind(v); if (r) return r }
      }
      return null
    }
    const ml = method.toLowerCase().replace(/[-_\s]/g, '')
    const candidates: string[] = []
    if (ml.includes('ido')) candidates.push('I_Do', 'i_do', 'IDo', 'i-do', 'ido')
    if (ml.includes('wedo')) candidates.push('We_Do', 'we_do', 'WeDo', 'we-do', 'wedo')
    if (ml.includes('youdo')) candidates.push('You_Do', 'you_do', 'YouDo', 'you-do', 'youdo')
    candidates.push(method, method.replace(/-/g, '_'), method.replace(/_/g, '-'))
    const tried = new Set<string>()
    for (const key of candidates) {
      if (tried.has(key)) continue
      tried.add(key)
      const sec = studentAnswers[key]
      if (!sec) continue
      const r = deepFind(sec)
      if (r) return r
    }
    for (const key of Object.keys(studentAnswers)) {
      const r = deepFind(studentAnswers[key])
      if (r) return r
    }
    return null
  } catch (err) {
    console.error('getRetestWindow error:', err)
    return null
  }
}

// True when a coordinator-granted retest window is currently open. A grant
// with no dates opens no window of its own, as the server's Unlock means it
// ("the assessment's own schedule still applies") — an Approved request saved
// without dates used to read as "open forever", so "Start Retest" outlived the
// schedule. A grant with a start but no end closes with the test's own end.
function isRetestWindowOpen(
  win: { start: Date | null; end: Date | null } | null,
  now: Date = new Date(),
  testEnd: Date | null = null,
): boolean {
  if (!win || (!win.start && !win.end)) return false
  if (win.start && now < win.start) return false
  const end = win.end || testEnd
  if (end && now > end) return false
  return true
}

// The test's own end (its schedule) — bounds a retest grant with no end date.
function testEndOf(exercise: Exercise): Date | null {
  const end = exercise.availabilityPeriod?.endDate
  return end ? new Date(end) : null
}

function getExerciseTypeInfo(exercise: Exercise): { label: string; color: string; bg: string; icon: React.ReactNode } {
  const type = exercise.exerciseType?.toLowerCase() || ''
  const cfg = exercise.configurationType
  if (type === 'mcq' || cfg?.mcqMode)
    return { label: 'MCQ', color: '#f97316', bg: '#fff7ed', icon: <CheckSquare className="w-3 h-3" /> }
  if (type === 'programming' || cfg?.programmingMode)
    return { label: 'Coding', color: '#7c3aed', bg: '#f5f3ff', icon: <Code2 className="w-3 h-3" /> }
  if (type === 'combined' || cfg?.combinedMode)
    return { label: 'Mixed', color: '#0891b2', bg: '#ecfeff', icon: <Layers className="w-3 h-3" /> }
  if (type === 'other' || cfg?.otherMode)
    return { label: 'Other', color: '#0d9488', bg: '#f0fdfa', icon: <HelpCircle className="w-3 h-3" /> }
  return { label: 'Exercise', color: '#475569', bg: '#f8fafc', icon: <HelpCircle className="w-3 h-3" /> }
}

function getDifficultyStyle(level: string = 'intermediate') {
  switch (level.toLowerCase()) {
    case 'beginner': return { color: '#059669', bg: '#ecfdf5', border: '#a7f3d0', dot: '#10b981', emoji: '🌱', label: 'Beginner' }
    case 'medium': return { color: '#d97706', bg: '#fffbeb', border: '#fde68a', dot: '#f59e0b', emoji: '⚡', label: 'Medium' }
    case 'intermediate': return { color: '#d97706', bg: '#fffbeb', border: '#fde68a', dot: '#f59e0b', emoji: '⚡', label: 'Intermediate' }
    case 'hard': return { color: '#dc2626', bg: '#fef2f2', border: '#fecaca', dot: '#ef4444', emoji: '🔥', label: 'Hard' }
    case 'advanced': return { color: '#dc2626', bg: '#fef2f2', border: '#fecaca', dot: '#ef4444', emoji: '🔥', label: 'Advanced' }
    case 'expert': return { color: '#dc2626', bg: '#fef2f2', border: '#fecaca', dot: '#ef4444', emoji: '🔥', label: 'Expert' }
    default: return { color: '#475569', bg: '#f8fafc', border: '#e2e8f0', dot: '#94a3b8', emoji: '📝', label: 'General' }
  }
}

// Shared Poppins-first font stack for this roster-style list.
const LIST_FONT = "'Poppins','Poppins','Segoe UI','Roboto',system-ui,-apple-system,BlinkMacSystemFont,sans-serif"

function formatDate(dateString: string) {
  if (!dateString) return 'No Date'
  try {
    return new Date(dateString).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  } catch { return dateString }
}

function formatDateTime(dateString: string) {
  if (!dateString) return 'No Date'
  try {
    // `hour: 'numeric'` (not `'2-digit'`) so 6 PM renders as "6:09 PM",
    // never "06:09 PM" — matches the shared 12-hour rule in time12.ts.
    return new Date(dateString).toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: 'numeric', minute: '2-digit', hour12: true,
    })
  } catch { return dateString }
}

function formatDuration(minutes?: number): string {
  if (!minutes) return '—'
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60); const m = minutes % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

function getDifficultyBreakdown(exercise: Exercise): { easy: number; medium: number; hard: number } | null {
  const mcqCfg = exercise.questionConfiguration?.mcqQuestionConfiguration
  if (mcqCfg?.easyCount !== undefined || mcqCfg?.mediumCount !== undefined || mcqCfg?.hardCount !== undefined)
    return { easy: mcqCfg.easyCount || 0, medium: mcqCfg.mediumCount || 0, hard: mcqCfg.hardCount || 0 }

  // Try levelBasedCounts from programming config
  const progCfg = (exercise.questionConfiguration as any)?.programmingQuestionConfiguration
  const lbc = progCfg?.levelBasedCounts
  if (lbc && (lbc.easy > 0 || lbc.medium > 0 || lbc.hard > 0))
    return { easy: lbc.easy || 0, medium: lbc.medium || 0, hard: lbc.hard || 0 }

  if (exercise.questions && exercise.questions.length > 0) {
    const counts = { easy: 0, medium: 0, hard: 0 }
    exercise.questions.forEach(q => {
      const d = (q.mcqQuestionDifficulty || q.difficulty || '').toLowerCase()
      if (d === 'easy') counts.easy++
      else if (d === 'medium') counts.medium++
      else if (d === 'hard') counts.hard++
    })
    if (counts.easy + counts.medium + counts.hard > 0) return counts
  }
  return null
}

function getExerciseAvailability(exercise: Exercise, now: Date = new Date()) {
  return openInStudentView(scheduledAvailability(exercise, now))
}

/** The test's own window, by its schedule alone. */
function scheduledAvailability(exercise: Exercise, now: Date): {
  status: 'upcoming' | 'available' | 'expired' | 'grace-period' | 'late-attempt'
  message: string
  canStart: boolean
  startTime?: Date
  endTime?: Date
  graceTime?: Date | null
  cutOffTime?: Date | null
} {
  const startDate = exercise.availabilityPeriod?.startDate ? new Date(exercise.availabilityPeriod.startDate) : null
  const endDate = exercise.availabilityPeriod?.endDate ? new Date(exercise.availabilityPeriod.endDate) : null
  const graceDate = exercise.availabilityPeriod?.gracePeriodAllowed && exercise.availabilityPeriod?.gracePeriodDate
    ? new Date(exercise.availabilityPeriod.gracePeriodDate) : null
  const cutOffDate = exercise.availabilityPeriod?.cutOffEnabled && exercise.availabilityPeriod?.cutOffDate
    ? new Date(exercise.availabilityPeriod.cutOffDate) : null

  if (startDate && now < startDate)
    return { status: 'upcoming', message: `Starts ${formatDateTime(startDate.toISOString())}`, canStart: false, startTime: startDate, endTime: endDate || undefined, graceTime: graceDate, cutOffTime: cutOffDate }
  if (graceDate && now <= graceDate && endDate && now > endDate)
    return { status: 'grace-period', message: `Grace period until ${formatDateTime(graceDate.toISOString())}`, canStart: true, startTime: startDate || undefined, endTime: endDate || undefined, graceTime: graceDate, cutOffTime: cutOffDate }
  if (endDate && now <= endDate)
    return { status: 'available', message: `Ends ${formatDateTime(endDate.toISOString())}`, canStart: true, startTime: startDate || undefined, endTime: endDate || undefined, graceTime: graceDate, cutOffTime: cutOffDate }
  // ── Late-attempt window: end < now ≤ cutOffDate ──
  if (cutOffDate && endDate && now > endDate && now <= cutOffDate)
    return { status: 'late-attempt', message: `Late submission allowed until ${formatDateTime(cutOffDate.toISOString())}`, canStart: true, startTime: startDate || undefined, endTime: endDate || undefined, graceTime: graceDate, cutOffTime: cutOffDate }
  if (graceDate && endDate && now > endDate && now < graceDate)
    return { status: 'grace-period', message: `Grace period starts ${formatDateTime(endDate.toISOString())}`, canStart: false, startTime: startDate || undefined, endTime: endDate || undefined, graceTime: graceDate, cutOffTime: cutOffDate }
  return {
    status: 'expired',
    message: cutOffDate && now > cutOffDate
      ? `Expired ${formatDateTime(cutOffDate.toISOString())}`
      : graceDate && now > graceDate
        ? `Expired ${formatDateTime(graceDate.toISOString())}`
        : endDate ? `Expired ${formatDateTime(endDate.toISOString())}` : 'Expired',
    canStart: false, startTime: startDate || undefined, endTime: endDate || undefined, graceTime: graceDate, cutOffTime: cutOffDate
  }
}

function hasExerciseBeenAttempted(
  exercise: Exercise,
  studentAnswers?: ExercisesProps['studentAnswers'],
  method?: string,
  subcategory?: string
): boolean {
  if (!studentAnswers || !method) return false
  try {
    const matchId = (a: any) =>
      a?.exerciseId === exercise._id || a?._id === exercise._id || a?.id === exercise._id
    const deepScan = (node: any): boolean => {
      if (!node || typeof node !== 'object') return false
      if (Array.isArray(node)) return node.some(matchId)
      if (Array.isArray(node.assignments) && node.assignments.some(matchId)) return true
      if (Array.isArray(node.assessments) && node.assessments.some(matchId)) return true
      if (Array.isArray(node.exercises) && node.exercises.some(matchId)) return true
      if (Array.isArray(node.submissions) && node.submissions.some(matchId)) return true
      for (const v of Object.values(node)) { if (Array.isArray(v) && v.some(matchId)) return true }
      return false
    }
    const ml = method.toLowerCase().replace(/[-_\s]/g, '')
    const candidates: string[] = []
    if (ml.includes('ido')) candidates.push('I_Do', 'i_do', 'IDo', 'i-do', 'ido')
    if (ml.includes('wedo')) candidates.push('We_Do', 'we_do', 'WeDo', 'we-do', 'wedo')
    if (ml.includes('youdo')) candidates.push('You_Do', 'you_do', 'YouDo', 'you-do', 'youdo')
    candidates.push(method, method.replace(/-/g, '_'), method.replace(/_/g, '-'))
    const tried = new Set<string>()
    for (const key of candidates) {
      if (tried.has(key)) continue
      tried.add(key)
      const sec = studentAnswers[key]
      if (!sec) continue
      if (deepScan(sec)) return true
    }
    for (const key of Object.keys(studentAnswers)) { if (deepScan(studentAnswers[key])) return true }
    return false
  } catch (err) {
    console.error('hasExerciseBeenAttempted error:', err)
    return false
  }
}

function getTimeRemaining(date: Date): string {
  const diffMs = date.getTime() - Date.now()
  if (diffMs <= 0) return '0m'
  const mins = Math.floor(diffMs / 60000)
  const hours = Math.floor(mins / 60)
  const days = Math.floor(hours / 24)
  if (days > 0) return `${days}d`
  if (hours > 0) return `${hours}h`
  return `${mins}m`
}

function getExerciseAttemptData(exerciseId: string): { inProgress: boolean } {
  if (typeof window === 'undefined') return { inProgress: false }
  return { inProgress: localStorage.getItem('ex_in_progress_' + exerciseId) === '1' }
}

function isSectionBased(ex: any): boolean {
  return ex?.exerciseType === 'SectionBased' || ex?.isSectionBased === true
}

function normalizeSectionConfigs(ex: any): any[] {
  const sc = ex?.sectionConfigs
  if (!sc) return []
  if (Array.isArray(sc)) return sc
  if (typeof sc === 'object') return Object.values(sc)
  return []
}

function getSectionCount(ex: any): number {
  return normalizeSectionConfigs(ex).length
}

function getTotalSectionQuestions(ex: any): number {
  const configs = normalizeSectionConfigs(ex)
  let configTotal = 0
  if (configs.length > 0) {
    configTotal = configs.reduce((sum: number, cfg: any) => {
      const mcqQ = cfg.mcqConfig?.generalQuestionCount ?? 0
      // Programming count depends on the config type — general uses a single count,
      // level-based / selection-level use per-difficulty counts (easy+medium+hard).
      const pc = cfg.programmingConfig || {}
      let progQ = 0
      if (pc.questionConfigType === 'levelBased') {
        const lb = pc.levelBasedCounts || {}
        progQ = (lb.easy || 0) + (lb.medium || 0) + (lb.hard || 0)
      } else if (pc.questionConfigType === 'selectionLevel') {
        const sl = pc.selectionLevelCounts || {}
        progQ = (sl.easy || 0) + (sl.medium || 0) + (sl.hard || 0)
      } else {
        progQ = pc.generalQuestionCount ?? 0
      }
      return sum + (cfg.questionCount ?? mcqQ + progQ)
    }, 0)
  }
  if (configTotal > 0) return configTotal
  // Fallback — count the actual questions on the exercise so a configured (but e.g.
  // level-based) exercise is never wrongly reported as having no questions.
  const withSection = ex.questions?.filter((q: any) => q.sectionId || q.sectionName).length ?? 0
  return withSection > 0 ? withSection : (ex.questions?.length ?? 0)
}

function getSectionTypeInfo(ex: any): { label: string; color: string; bg: string; icon: React.ReactNode } {
  return { label: 'Sections', color: '#7c3aed', bg: '#f5f3ff', icon: <LayoutList className="w-3 h-3" /> }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Start Exercise Popup — fully rebuilt
// ═══════════════════════════════════════════════════════════════════════════════

interface PopupProps {
  exercise: Exercise
  onConfirm: () => void
  onClose: () => void
  availability: ReturnType<typeof getExerciseAvailability>
  hasAttempted?: boolean
  limitReached?: boolean
  testSubmissions?: number
  submissionAttempts?: number
  isRetake?: boolean
  breadcrumb?: string[]
}

function StartExercisePopup({
  exercise, onConfirm, onClose, availability,
  hasAttempted, limitReached, testSubmissions, submissionAttempts, isRetake, breadcrumb,
}: PopupProps) {
  const ex = exercise as any
  const typeInfo = getExerciseTypeInfo(exercise)
  const totalQ = getTotalQuestions(exercise)
  const isPractice = exercise.evaluationSettings?.practiceMode
  const canProceed = availability.canStart && !limitReached
  const isGraded = exercise.isGraded !== false

  const totalMarks: number | null = isGraded
    ? (ex.exerciseInformation?.totalMarksProgramming ||
      ex.exerciseInformation?.totalMarks ||
      ex.exerciseInformation?.totalPoints || null)
    : null

  const passMark: number | null = isGraded
    ? (ex.gradeSettings?.programmingGradeToPass ??
      ex.gradeSettings?.combinedGradeToPass ??
      ex.gradeSettings?.mcqGradeToPass ?? null)
    : null

  const duration: number | null = ex.exerciseInformation?.totalDuration ?? null
  const languages: string[] = exerciseLanguages(ex)
  const selectedModule: string | null = ex.programmingSettings?.selectedModule ?? null

  const progCfg = ex.questionConfiguration?.programmingQuestionConfiguration
  const allowCodeExecution = progCfg?.allowCodeExecution ?? false
  const showSampleCases = progCfg?.showSampleCases ?? false
  const questionFlow = progCfg?.questionFlow ?? null

  const statusConfig = limitReached
    ? { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0', text: `All ${submissionAttempts} attempt${(submissionAttempts ?? 1) > 1 ? 's' : ''} used — completed` }
    : availability.status === 'available'
      ? { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0', text: availability.message }
      : availability.status === 'late-attempt'
        ? { bg: '#fff7ed', color: '#c2410c', border: '#fed7aa', text: `⚠ ${availability.message}` }
        : availability.status === 'grace-period'
          ? { bg: '#fff7ed', color: '#c2410c', border: '#fed7aa', text: availability.message }
          : availability.status === 'upcoming'
            ? { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', text: availability.message }
            : { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca', text: availability.message }

  // Simple key-value row
  const R = ({ label, value }: { label: string; value: React.ReactNode }) => (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '7px 0', borderBottom: '1px solid #f1f5f9',
    }}>
      <span style={{ fontSize: 12, color: '#64748b', width: 130, flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: '#0f172a' }}>{value}</span>
    </div>
  )

  // Section divider label
  const Sec = ({ children }: { children: React.ReactNode }) => (
    <div style={{
      fontSize: 10, fontWeight: 700, color: '#94a3b8',
      textTransform: 'uppercase', letterSpacing: '0.08em',
      paddingTop: 12, paddingBottom: 2,
    }}>
      {children}
    </div>
  )

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 99999,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
        background: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(4px)',
      }}
      onClick={blinkOutside}
    >
      <div
        style={{
          width: '100%', maxWidth: 440,
          borderRadius: 14, background: '#ffffff',
          boxShadow: '0 20px 50px rgba(0,0,0,0.16), 0 0 0 1px rgba(0,0,0,0.06)',
          animation: 'popIn .22s cubic-bezier(.34,1.56,.64,1)',
          maxHeight: '90vh', display: 'flex', flexDirection: 'column',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Top accent bar */}
        <div style={{ height: 3, borderRadius: '14px 14px 0 0', flexShrink: 0, background: isGraded ? '#f97316' : '#0891b2' }} />

        {/* Header — breadcrumb + title + close */}
        <div style={{
          padding: '12px 16px', borderBottom: '1px solid #f1f5f9',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <div style={{ minWidth: 0 }}>
            {breadcrumb && breadcrumb.filter(Boolean).length > 0 && (
              <div style={{
                display: 'flex', alignItems: 'center', flexWrap: 'wrap',
                gap: 3, marginBottom: 5, overflow: 'hidden',
              }}>
                {breadcrumb.filter(Boolean).map((crumb, i) => (
                  <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                    {i > 0 && <span style={{ fontSize: 10, color: '#16a34a', fontWeight: 700, lineHeight: 1 }}>&gt;</span>}
                    <span style={{ fontSize: 10, color: '#1e293b', fontWeight: 600, whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>{crumb}</span>
                  </span>
                ))}
              </div>
            )}
            <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 360 }}>
              {exercise.exerciseInformation.exerciseName}
            </div>
          </div>
          <button data-modal-close
            onClick={onClose}
            style={{
              width: 26, height: 26, borderRadius: '50%', border: '1px solid #e2e8f0',
              background: '#f8fafc', color: '#64748b', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginLeft: 10,
            }}
          >
            <X className="w-3 h-3" />
          </button>
        </div>

        {/* Scrollable body — single column */}
        <div style={{
          flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden',
          padding: '0 16px 8px',
          scrollbarWidth: 'thin', scrollbarColor: '#cbd5e1 transparent',
        }}>

          <R label="Assignment ID" value={exercise.exerciseInformation.exerciseId || exercise._id} />
          <R label="Assignment Name" value={exercise.exerciseInformation.exerciseName} />
          <R label="Graded" value={isGraded ? 'Graded' : 'Non-Graded'} />

          {/* Questions & Duration */}
          <Sec>Questions</Sec>
          <R label="Total Questions" value={totalQ || '—'} />
          <R label="Duration" value={duration ? formatDuration(duration) : '—'} />

          {/* Schedule */}
          <Sec>Schedule</Sec>
          <R label="Start Date" value={<span style={{ fontSize: 11 }}>{exercise.availabilityPeriod?.startDate ? formatDateTime(exercise.availabilityPeriod.startDate) : '—'}</span>} />
          <R label="End Date" value={<span style={{ fontSize: 11 }}>{exercise.availabilityPeriod?.endDate ? formatDateTime(exercise.availabilityPeriod.endDate) : '—'}</span>} />
          {exercise.availabilityPeriod?.gracePeriodAllowed && exercise.availabilityPeriod?.gracePeriodDate && (
            <R label="Grace Period" value={<span style={{ fontSize: 11 }}>{formatDateTime(exercise.availabilityPeriod.gracePeriodDate)}</span>} />
          )}

          {/* Details */}
          <Sec>Details</Sec>
          {selectedModule && <R label="Module" value={selectedModule} />}
          {languages.length > 0 && (
            <R label="Languages" value={
              <span style={{ display: 'flex', flexWrap: 'wrap', gap: 3, justifyContent: 'flex-end' }}>
                {languages.map(l => (
                  <span key={l} style={{ padding: '1px 5px', borderRadius: 10, fontSize: 10, fontWeight: 700, background: '#fff7ed', color: '#f97316' }}>
                    {skillLabel(l)}
                  </span>
                ))}
              </span>
            } />
          )}
          <R label="Question Flow" value={questionFlow === 'freeFlow' || !questionFlow ? 'Free Flow' : questionFlow} />
          <R label="Code Execution" value={allowCodeExecution ? 'Allowed' : 'Not allowed'} />
          <R label="Sample Cases" value={showSampleCases ? 'Visible' : 'Hidden'} />
          {isGraded && <R label="Total Marks" value={totalMarks ?? '—'} />}
          {isGraded && passMark != null && <R label="Pass Mark" value={passMark} />}
          {isGraded && <R label="Attempts Used" value={`${testSubmissions ?? 0} / ${submissionAttempts ?? 1}`} />}
        </div>

        {/* Footer */}
        <div style={{
          padding: '10px 16px 14px', borderTop: '1px solid #f1f5f9',
          background: '#fafafa', borderRadius: '0 0 14px 14px', flexShrink: 0,
        }}>
          <div style={{
            fontSize: 11, fontWeight: 600, textAlign: 'center',
            padding: '5px 10px', borderRadius: 6, marginBottom: 8,
            background: statusConfig.bg, color: statusConfig.color, border: `1px solid ${statusConfig.border}`,
          }}>
            {statusConfig.text}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button data-modal-dismiss
              onClick={onClose}
              style={{
                flex: 1, padding: '9px 0', borderRadius: 8, fontSize: 12, fontWeight: 600,
                color: '#64748b', border: '1px solid #e2e8f0', background: 'white', cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              onClick={onConfirm}
              disabled={!canProceed}
              style={{
                flex: 3, padding: '9px 0', borderRadius: 8, fontSize: 12, fontWeight: 700,
                color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center',
                gap: 6, border: 'none', cursor: canProceed ? 'pointer' : 'not-allowed',
                opacity: canProceed ? 1 : 0.5,
                background: !canProceed ? '#94a3b8'
                  : availability.status === 'late-attempt' ? '#f97316'
                    : availability.status === 'grace-period' ? '#f97316'
                      : isGraded ? '#f97316' : '#0891b2',
              }}
            >
              {limitReached
                ? <><CheckCircle className="w-3.5 h-3.5" />Already Completed</>
                : availability.status === 'late-attempt' && availability.canStart
                  ? <><Play className="w-3.5 h-3.5" style={{ fill: 'white' }} />Start Late Attempt</>
                  : availability.canStart
                    ? <><Play className="w-3.5 h-3.5" style={{ fill: 'white' }} />{isRetake ? (isPractice ? 'Retake Practice' : isGraded ? 'Retake Graded Assessment' : 'Retake Exercise') : (isPractice ? 'Start Practice' : isGraded ? 'Begin Graded Assessment' : 'Start Exercise')}</>
                    : availability.status === 'upcoming'
                      ? <><Calendar className="w-3.5 h-3.5" />Not Yet Open</>
                      : <><Lock className="w-3.5 h-3.5" />Expired</>
              }
            </button>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes popIn {
          from { opacity:0; transform:scale(.92) translateY(8px) }
          to   { opacity:1; transform:scale(1) translateY(0) }
        }
      `}</style>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// Resume / Start Fresh Modal
// ═══════════════════════════════════════════════════════════════════════════════

interface ResumeModalProps {
  exercise: Exercise
  onResume: () => void
  onStartFresh: () => void
  onClose: () => void
}

function ResumeModal({ exercise, onResume, onStartFresh, onClose }: ResumeModalProps) {
  const typeInfo = getExerciseTypeInfo(exercise)
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 99999,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
        background: 'rgba(15,23,42,0.65)', backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
      }}
      onClick={blinkOutside}
    >
      <div
        style={{
          position: 'relative', width: '100%', maxWidth: 420,
          borderRadius: 20, overflow: 'hidden', background: 'white',
          boxShadow: '0 30px 80px rgba(0,0,0,0.22), 0 0 0 1px rgba(0,0,0,0.06)',
          animation: 'popIn .28s cubic-bezier(.34,1.56,.64,1)',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ height: 4, background: 'linear-gradient(90deg,#f59e0b,#f97316)' }} />
        <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid #f1f5f9' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 10,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: typeInfo.bg, color: typeInfo.color, flexShrink: 0,
            }}>
              {typeInfo.icon}
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
                {exercise.exerciseInformation.exerciseName}
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>Resume or start over?</div>
            </div>
          </div>
        </div>
        <div style={{ padding: '20px 24px' }}>
          <div style={{
            display: 'flex', alignItems: 'flex-start', gap: 12,
            padding: '14px 16px', borderRadius: 12,
            background: '#fffbeb', border: '1px solid #fde68a', marginBottom: 20,
          }}>
            <span style={{ fontSize: 20, flexShrink: 0 }}>💾</span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#92400e', marginBottom: 3 }}>Saved progress found</div>
              <div style={{ fontSize: 12, color: '#78350f', lineHeight: 1.5 }}>
                You have in-progress code for this exercise. Resume from where you left off or clear it and start fresh.
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              onClick={onResume}
              style={{
                width: '100%', padding: '11px 0', borderRadius: 12, fontSize: 13, fontWeight: 700,
                background: 'linear-gradient(135deg,#f97316,#ea580c)', color: 'white', border: 'none',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                boxShadow: '0 4px 14px rgba(249,115,22,0.35)',
              }}
            >
              <Play style={{ width: 14, height: 14, fill: 'white' }} />
              Resume Where I Left Off
            </button>
            <button
              onClick={onStartFresh}
              style={{
                width: '100%', padding: '11px 0', borderRadius: 12, fontSize: 13, fontWeight: 700,
                background: '#fff7ed', color: '#c2410c', border: '1.5px solid #fed7aa',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}
            >
              <Star style={{ width: 14, height: 14 }} />
              Start Fresh (Clear Saved Code)
            </button>
            <button data-modal-dismiss
              onClick={onClose}
              style={{
                width: '100%', padding: '9px 0', borderRadius: 12, fontSize: 12, fontWeight: 600,
                background: '#f8fafc', color: '#64748b', border: '1.5px solid #e2e8f0', cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        </div>
        <style>{`@keyframes popIn{from{opacity:0;transform:scale(.88) translateY(12px)}to{opacity:1;transform:scale(1) translateY(0)}}`}</style>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// Main Exercises Component
// ═══════════════════════════════════════════════════════════════════════════════

export default function Assessments({
  category, subcategory, courseId, courseName = '', exercises, onExerciseSelect,
  method, topic = '', module = '', nodeType = '',
  hierarchy = [], selectedItem = null, currentHierarchy = [],
  studentAnswers,
  onSectionSubmit,
  layout = 'table', cardsGroup = null, clockOffsetMs = 0, onCardStart,
  studentView = STUDENT_VIEW_ALL,
}: ExercisesProps) {
  const router = useRouter()
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null)
  const [popupExercise, setPopupExercise] = useState<{ exercise: Exercise; isRetake?: boolean } | null>(null)
  const [resumeModalExercise, setResumeModalExercise] = useState<Exercise | null>(null)
  const [sectionPopupExercise, setSectionPopupExercise] = useState<any | null>(null)
  const [activeTest, setActiveTest] = useState<any | null>(null)
  const [toast, setToast] = useState<{ message: string; type: 'error' | 'warning' | 'success' } | null>(null)
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [filterLevel, setFilterLevel] = useState<string>("all")
  const [filterStatus, setFilterStatus] = useState<string[]>([])
  // Due-date scope: presets, or `custom` = end date inside [dueFrom, dueTo]
  // (either bound may be left open).
  const [filterDue, setFilterDue] = useState<'any' | 'week' | 'later' | 'custom'>('any')
  const [dueFrom, setDueFrom] = useState<string>('')
  const [dueTo, setDueTo] = useState<string>('')
  const [currentPage, setCurrentPage] = useState(1)
  const [hoveredRow, setHoveredRow] = useState<string | null>(null)
  // Rows shown per page are computed from the visible table-area height so the
  // list fits without a body scroll (header + footer stay put). Defaults to 5.
  const tableAreaRef = useRef<HTMLDivElement>(null)
  const [itemsPerPage, setItemsPerPage] = useState(5)
  // Column sorting (null = default newest-first by createdAt).
  const [sortColumn, setSortColumn] = useState<'name' | 'start' | 'end' | 'level' | 'status' | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const handleSort = (col: 'name' | 'start' | 'end' | 'level' | 'status') => {
    if (sortColumn === col) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    else { setSortColumn(col); setSortDir('asc') }
    setCurrentPage(1)
  }

  // ── Retest state ────────────────────────────────────────────────────────────
  // Students no longer request retests: a submitted test shows Submitted /
  // View Result. A trainer's Unlock (with or without dates) still reopens it.
  // Mock / Practice assessments never lock: "Retest" asks once, clears the
  // student's own previous attempt, then opens the test fresh.
  const [mockRetestExercise, setMockRetestExercise] = useState<Exercise | null>(null)
  const [restartingMock, setRestartingMock] = useState(false)
  // Approved retest windows (exerciseId → window), fetched live so the "Start
  // Retest" label appears WITHOUT a manual refresh after the coordinator unlocks.
  const [approvedRetestWindows, setApprovedRetestWindows] = useState<Map<string, { start: Date | null; end: Date | null }>>(new Map())

  // Load this student's approved retest grants, so a freshly-approved window is
  // detected without a manual refresh (poll + on focus).
  useEffect(() => {
    let cancelled = false
    const loadMyRequests = async () => {
      if (!courseId) return
      try {
        const res = await retestApi.getMyRequests(String(courseId))
        const list: any[] = res?.data || []
        if (cancelled) return
        const approved = new Map<string, { start: Date | null; end: Date | null }>()
        // A grant without dates opens no window of its own (isRetestWindowOpen).
        list.filter(r => r.status === 'Approved' && (r.retestStart || r.retestEnd)).forEach(r => {
          approved.set(String(r.exerciseId), {
            start: r.retestStart ? new Date(r.retestStart) : null,
            end: r.retestEnd ? new Date(r.retestEnd) : null,
          })
        })
        setApprovedRetestWindows(approved)
      } catch (err) {
        // Non-fatal — windows stored on the student's answers still apply
        console.warn('Failed to load retest requests:', err)
      }
    }
    loadMyRequests()
    // Re-check when the student returns to the tab and on a light interval, so
    // an approval made elsewhere flips the button to "Start Retest" on its own.
    const onFocus = () => loadMyRequests()
    window.addEventListener('focus', onFocus)
    const pollId = setInterval(loadMyRequests, 30000)
    return () => { cancelled = true; window.removeEventListener('focus', onFocus); clearInterval(pollId) }
  }, [courseId])

  // Cards: re-check every 30 s, so Start opens (and Missed shows) on time
  // without a reload.
  const [, setClockTick] = useState(0)
  useEffect(() => {
    if (layout !== 'cards') return
    const id = setInterval(() => setClockTick(t => t + 1), 30000)
    return () => clearInterval(id)
  }, [layout])
  // "Now" by the server's clock when the page knows the offset (else this PC's).
  const serverNow = () => new Date(Date.now() + clockOffsetMs)
  // Re-render the moment the next test opens, so its Start unlocks on time.
  const clockTick = useTickAtNextStart(exercises, clockOffsetMs)

  // Effective retest window = from studentAnswers (may be stale) OR the live
  // approved-requests map (refreshed on focus/poll), so a freshly-approved
  // retest is detected without a manual page refresh.
  const effectiveRetestWindow = (exercise: Exercise) =>
    getRetestWindow(exercise, studentAnswers, method, subcategory) ||
    approvedRetestWindows.get(exercise._id) ||
    null

  // Per-student effective availability: a coordinator-granted retest window
  // re-opens the Start button for this student even after the assessment ended.
  const computeAvailability = (exercise: Exercise) => {
    const base = getExerciseAvailability(exercise, serverNow())
    const win = effectiveRetestWindow(exercise)
    if (win && isRetestWindowOpen(win, serverNow(), testEndOf(exercise))) {
      return {
        ...base,
        status: 'available' as const,
        canStart: true,
        message: win.end ? `Retest open until ${formatDateTime(win.end.toISOString())}` : 'Retest window open',
      }
    }
    return base
  }

  // Tests this student has under way on the server (any computer): their card
  // says "Resume Assessment" with the time left. A You Do list only.
  const isYouDoList = (method || '').toLowerCase().replace(/[-_\s]/g, '').includes('youdo')
  const openIds = useMemo(() => (exercises || []).map(ex => ex?._id).filter(Boolean) as string[], [exercises])
  const { loaded: openLoaded, attempts: openAttempts } = useOpenAttempts(openIds, isYouDoList)

  // A test under way that can still be reopened: inside its window, or after
  // it closed for one test-length more (YouDo/resumeWindow.ts; the server
  // refuses later reopens the same way). `until` = when that ends, null while
  // the window itself is open.
  const resumeOf = (exercise: Exercise, availability: { canStart: boolean; status: string }, now: Date): { open: OpenAttempt; until: number | null } | null => {
    const open = openAttempts.get(exercise._id)
    if (!open) return null
    if (availability.canStart) return { open, until: null }
    if (availability.status !== 'expired') return null
    const win = effectiveRetestWindow(exercise)
    const until = resumeDeadlineMs(studentCloseMs(exercise.availabilityPeriod as any, win?.end ?? null), open.totalDurationSeconds)
    return until != null && now.getTime() <= until ? { open, until } : null
  }

  const showToast = (message: string, type: 'error' | 'warning' | 'success' = 'error') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 3500)
  }

  // Status chip counts — computed off the search-scoped list so All/
  // Active/Submitted/Pending/Missed totals always match the row set the user
  // will see when they click a chip. Uses the same retest-aware availability
  // as the Status column, so an expired unsubmitted row counts as Missed,
  // never as Pending.
  const statusCounts = useMemo(() => {
    const scoped = (exercises ?? []).filter((ex) => {
      if (!searchQuery) return true
      const q = searchQuery.toLowerCase()
      return (
        ex.exerciseInformation?.exerciseName?.toLowerCase().includes(q) ||
        ex.exerciseInformation?.exerciseId?.toLowerCase().includes(q)
      )
    })
    let submitted = 0, active = 0, pending = 0, missed = 0
    for (const ex of scoped) {
      const avail = computeAvailability(ex)
      const testSubs = getTestSubmissions(ex, studentAnswers, method, subcategory)
      const isCompleted = testSubs >= 1
      if (isCompleted) submitted++
      else if (avail.canStart || resumeOf(ex, avail, serverNow())) active++
      else if (avail.status === 'expired') missed++   // shown as "Missed" in the Status column
      else pending++
    }
    return { all: scoped.length, submitted, active, pending, missed }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercises, searchQuery, studentAnswers, method, subcategory, approvedRetestWindows, clockOffsetMs, clockTick, openAttempts])

  type ChipKey = 'all' | 'active' | 'submitted' | 'pending' | 'missed'
  const activeChip: ChipKey =
    filterStatus.length === 0 ? 'all'
    : filterStatus.length === 1 && filterStatus[0] === 'active' ? 'active'
    : filterStatus.length === 1 && filterStatus[0] === 'submitted' ? 'submitted'
    : filterStatus.length === 1 && (filterStatus[0] === 'pending' || filterStatus[0] === 'not-submitted') ? 'pending'
    : filterStatus.length === 1 && filterStatus[0] === 'missed' ? 'missed'
    : 'all'
  const setChip = (k: ChipKey) => {
    if (k === 'all') setFilterStatus([])
    else if (k === 'active') setFilterStatus(['active'])
    else if (k === 'submitted') setFilterStatus(['submitted'])
    else if (k === 'pending') setFilterStatus(['pending'])
    else if (k === 'missed') setFilterStatus(['missed'])
  }
  const hasActiveFilters = !!searchQuery || filterStatus.length > 0 || filterLevel !== 'all' || filterDue !== 'any'
  // Search + filters only help when there is a list to narrow: with a single
  // assessment the bar is noise. Kept while a filter is still set, so it can
  // always be cleared.
  const showFinders = (exercises ?? []).filter(ex => !!ex._id && !!ex.exerciseInformation).length > 1 || hasActiveFilters
  const clearAllFilters = () => {
    setSearchQuery('')
    setFilterStatus([])
    setFilterLevel('all')
    setFilterDue('any')
    setDueFrom('')
    setDueTo('')
  }

  const filteredExercises = useMemo(
    () => {
      // All exercises (both regular and section-based) that have an id and basic info
      let result = exercises.filter(ex => !!ex._id && !!ex.exerciseInformation)

      // Apply search
      if (searchQuery) {
        const query = searchQuery.toLowerCase()
        result = result.filter(ex =>
          ex.exerciseInformation.exerciseName.toLowerCase().includes(query) ||
          ex.exerciseInformation.exerciseId.toLowerCase().includes(query)
        )
      }

      // Apply level filter
      if (filterLevel !== "all") {
        result = result.filter(ex => ex.exerciseInformation.exerciseLevel === filterLevel)
      }

      // Apply due-date filter — `week` = end within 7 days from now,
      // `later` = end more than 7 days out (or no end date at all).
      if (filterDue !== "any") {
        const now = Date.now()
        const weekOut = now + 7 * 24 * 60 * 60 * 1000
        // Custom range bounds, as local whole days.
        const from = dueFrom ? new Date(`${dueFrom}T00:00:00`).getTime() : null
        const to = dueTo ? new Date(`${dueTo}T23:59:59.999`).getTime() : null
        result = result.filter((ex) => {
          const endRaw = ex.availabilityPeriod?.endDate
          const end = endRaw ? new Date(endRaw).getTime() : null
          if (filterDue === "week") return end != null && end >= now && end <= weekOut
          if (filterDue === "custom") {
            if (from == null && to == null) return true
            return end != null && (from == null || end >= from) && (to == null || end <= to)
          }
          return end == null || end > weekOut
        })
      }

      // Apply status filter
      if (filterStatus.length > 0) {
        result = result.filter(ex => {
          const availability = computeAvailability(ex)
          const submissionAttempts = getSubmissionAttempts(ex)
          const testSubmissions = getTestSubmissions(ex, studentAnswers, method, subcategory)
          const isCompleted = testSubmissions >= 1
          const limitReached = testSubmissions >= submissionAttempts

          if (filterStatus.length > 0) {
            // A test under way that can still be reopened counts as active.
            const resumable = !isCompleted && !!resumeOf(ex, availability, serverNow())
            const checks: boolean[] = []
            if (filterStatus.includes("active")) checks.push(availability.canStart || resumable)
            if (filterStatus.includes("inactive")) checks.push(!availability.canStart && !resumable)
            if (filterStatus.includes("submitted")) checks.push(isCompleted)
            if (filterStatus.includes("not-submitted")) checks.push(!isCompleted)
            if (filterStatus.includes("pending")) checks.push(!isCompleted && !availability.canStart && availability.status !== 'expired')
            if (filterStatus.includes("missed")) checks.push(!isCompleted && availability.status === 'expired' && !resumable)
            return checks.some(Boolean)
          }
          return true
        })
      }

      // Default ordering: newest first.
      if (!sortColumn) {
        return result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      }

      // Column sort. Level uses a difficulty rank; status sorts by Active first.
      const levelRank: Record<string, number> = { beginner: 0, easy: 0, medium: 1, intermediate: 1, advanced: 2, expert: 2, hard: 2 }
      const sortVal = (ex: Exercise): string | number => {
        switch (sortColumn) {
          case 'name': return (ex.exerciseInformation.exerciseName || '').toLowerCase()
          case 'start': return ex.availabilityPeriod?.startDate ? new Date(ex.availabilityPeriod.startDate).getTime() : 0
          case 'end': return ex.availabilityPeriod?.endDate ? new Date(ex.availabilityPeriod.endDate).getTime() : 0
          case 'level': return levelRank[(ex.exerciseInformation.exerciseLevel || '').toLowerCase()] ?? 1
          case 'status': return getExerciseAvailability(ex, serverNow()).canStart ? 1 : 0
          default: return 0
        }
      }
      return result.sort((a, b) => {
        const va = sortVal(a), vb = sortVal(b)
        let cmp = 0
        if (typeof va === 'string' && typeof vb === 'string') cmp = va.localeCompare(vb)
        else cmp = (va as number) - (vb as number)
        return sortDir === 'asc' ? cmp : -cmp
      })
    },
    [exercises, searchQuery, filterLevel, filterStatus, filterDue, dueFrom, dueTo, studentAnswers, method, subcategory, sortColumn, sortDir, approvedRetestWindows, clockOffsetMs, clockTick, openAttempts]
  )

  // Reset to page 1 when filters change
  useEffect(() => { setCurrentPage(1) }, [searchQuery, filterLevel, filterStatus.join(','), filterDue, dueFrom, dueTo])

  // Fit rows to the available height so the list doesn't scroll. This ref
  // wraps ONLY the scroll region (header + rows) — the TableFooter sits
  // OUTSIDE, so the budget subtracts the sticky h-8 header only. Half-row
  // safety stops the last row from clipping at the region's edge and
  // silently rolling to page 2. Row rhythm is h-11 (44 px).
  useEffect(() => {
    const el = tableAreaRef.current
    if (!el) return
    const HEAD_H = 32
    const ROW_H = 44
    const SAFETY = Math.round(ROW_H / 2)
    const compute = () => {
      const budget = Math.max(0, el.clientHeight - HEAD_H - SAFETY)
      setItemsPerPage(Math.max(3, Math.min(50, Math.floor(budget / ROW_H))))
    }
    compute()
    const ro = new ResizeObserver(compute)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const ITEMS_PER_PAGE = itemsPerPage
  const totalPages = Math.max(1, Math.ceil(filteredExercises.length / ITEMS_PER_PAGE))
  const safePage = Math.min(currentPage, totalPages)
  const startIdx = (safePage - 1) * ITEMS_PER_PAGE
  const pagedExercises = filteredExercises.slice(startIdx, startIdx + ITEMS_PER_PAGE)

  const getPageNums = (): (number | '...')[] => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
    const p: (number | '...')[] = []
    if (safePage <= 4) p.push(1, 2, 3, 4, 5, '...', totalPages)
    else if (safePage >= totalPages - 3) p.push(1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages)
    else p.push(1, '...', safePage - 1, safePage, safePage + 1, '...', totalPages)
    return p
  }

  // Open the You-Do instructions / landing page in a NEW TAB. The list stashes
  // the exercise + context in localStorage (keyed by id) so the new tab — and
  // any reload of it — can read everything. The instructions page shows the
  // hierarchy, duration, marks, schedule, instructions and security, then its
  // "Start Test" button routes on to the real youdo/* test page.
  // `target` — a tab already opened inside the click (Retest opens it before
  // its network call, so the browser's popup blocker allows it).
  const openInstructionsTab = (exercise: Exercise, target?: Window | null, how?: string) => {
    // The Live Dashboard's Activity log: Start Assessment (or Retest) clicked.
    logTestActivity(String(exercise._id), { type: 'start_clicked', ...(how ? { detail: how } : {}) }, {
      courseId: courseId != null ? String(courseId) : null,
    })
    const qs = Array.isArray((exercise as any).questions) ? (exercise as any).questions : []
    const payload = {
      exercise: { ...exercise, questions: qs },
      context: {
        courseId: courseId != null ? String(courseId) : '',
        courseName: courseName || (exercise as any).courseName || '',
        method: method || 'you-do',
        category: category || 'You_Do',
        subcategory: subcategory || '',
        nodeId: (selectedItem as any)?.id || '',
        nodeName: (selectedItem as any)?.title || topic || '',
        nodeType: nodeType || (selectedItem as any)?.type || '',
        hierarchy: (hierarchy.length > 0 ? hierarchy : currentHierarchy) || [],
      },
    }
    try { localStorage.setItem('youdo_test_intro_' + exercise._id, JSON.stringify(payload)) } catch { /* quota */ }
    const url = `/lms/pages/courses/coursesdetailedview/youdo/instructions?exerciseId=${encodeURIComponent(exercise._id)}`
    if (target && !target.closed) {
      try { target.opener = null } catch { /* ignore */ }
      target.location.href = url
      return
    }
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  // Retest a Mock test. Runs inside the confirm click: the new tab opens
  // right away and is pointed at the test once the reset is stored.
  const confirmMockRetest = async () => {
    const exercise = mockRetestExercise
    if (!exercise || restartingMock) return
    const tab = window.open('', '_blank')
    setRestartingMock(true)
    const exAny = exercise as any
    const res = await retestApi.restartMock({
      exerciseId: String(exercise._id),
      courseId: courseId != null ? String(courseId) : '',
      subcategory: subcategory || '',
      nodeId: exAny.__ownerNodeId || (selectedItem as any)?.id || '',
      nodeType: exAny.__ownerNodeType || nodeType || (selectedItem as any)?.type || '',
    })
    setRestartingMock(false)
    setMockRetestExercise(null)
    // `attempt_active`: an attempt is still running — just continue it.
    if (res.success || res.code === 'attempt_active') {
      onSectionSubmit?.()   // refetch answers so this row shows the fresh attempt
      openInstructionsTab(exercise, tab, 'Retest')
      return
    }
    try { tab?.close() } catch { /* ignore */ }
    showToast(res.message || 'Could not start the retest. Please try again.')
  }

  const handleStartClick = (exercise: Exercise, e: React.MouseEvent) => {
    e.stopPropagation()

    // Section-based exercises — like regular ones, You-Do opens the new-tab
    // instructions page (which shows the section info and starts the test),
    // instead of the old inline "begin assessment" popup.
    if (isSectionBased(exercise)) {
      const totalQ = getTotalSectionQuestions(exercise)
      if (totalQ === 0) {
        showToast('This assessment has no questions configured. Please contact your instructor.')
        return
      }
      const submissionAttempts = getSubmissionAttempts(exercise)
      const testSubmissions = getTestSubmissions(exercise, studentAnswers, method, subcategory)
      const mock = isMockAssessment(exercise, subcategory)
      if (mock && testSubmissions >= 1) {
        // Retest only while attempts remain (1 when the Attempt limit is off).
        if (getMockAttemptsUsed(exercise, studentAnswers, testSubmissions) < submissionAttempts) setMockRetestExercise(exercise)
        return
      }
      if (!mock && testSubmissions >= submissionAttempts) return
      const isYouDo = (method || '').toLowerCase().replace(/[-_\s]/g, '').includes('youdo')
      if (isYouDo) { openInstructionsTab(exercise); return }
      setSectionPopupExercise(exercise) // fallback for non You-Do contexts
      return
    }

    // Regular exercise flow
    const totalQ = getTotalQuestions(exercise)
    if (totalQ === 0) {
      showToast('This exercise has not been configured yet. Please contact your instructor.')
      return
    }

    const submissionAttempts = getSubmissionAttempts(exercise)
    const testSubmissions = getTestSubmissions(exercise, studentAnswers, method, subcategory)
    const isCompleted = testSubmissions >= 1
    // A finished Mock test is retaken fresh (Retest) while attempts remain —
    // the Attempt limit's count, or one attempt when the limit is off.
    const mock = isMockAssessment(exercise, subcategory)
    if (mock && isCompleted) {
      if (getMockAttemptsUsed(exercise, studentAnswers, testSubmissions) < submissionAttempts) setMockRetestExercise(exercise)
      return
    }
    const limitReached = !mock && testSubmissions >= submissionAttempts
    const isRetake = isCompleted && !limitReached

    if (limitReached) return

    // You-Do → open the instructions / landing page in a new tab (this replaces
    // the in-page Start popup). The instructions page is the gate that actually
    // starts the test, and being a real route it survives a reload.
    const isYouDo = (method || '').toLowerCase().replace(/[-_\s]/g, '').includes('youdo')
    if (isYouDo) {
      openInstructionsTab(exercise)
      return
    }

    // Other methods (we-do / i-do, if this list is ever reused) keep the
    // original in-page popup / resume flow.
    if (isRetake) {
      setPopupExercise({ exercise, isRetake: true })
    } else {
      const { inProgress } = getExerciseAttemptData(exercise._id)
      if (inProgress) {
        setResumeModalExercise(exercise)
      } else {
        setPopupExercise({ exercise, isRetake: false })
      }
    }
  }

  const handleConfirmStart = () => {
    if (!popupExercise) return
    if (popupExercise.isRetake) {
      onExerciseSelect(popupExercise.exercise, { resetProgress: true })
    } else {
      const { inProgress } = getExerciseAttemptData(popupExercise.exercise._id)
      if (inProgress) {
        setResumeModalExercise(popupExercise.exercise)
        setPopupExercise(null)
        return
      }
      onExerciseSelect(popupExercise.exercise)
    }
    setPopupExercise(null)
  }

  const handleConfirmResume = (resetProgress: boolean) => {
    if (!resumeModalExercise) return
    onExerciseSelect(resumeModalExercise, { resetProgress })
    setResumeModalExercise(null)
  }

  const handleSectionConfirmStart = () => {
    if (!sectionPopupExercise) return
    setActiveTest(sectionPopupExercise)
    setSectionPopupExercise(null)
  }

  const handleGradeClick = (exercise: Exercise, e: React.MouseEvent) => {
    e.stopPropagation()
    const hierarchyString = encodeURIComponent(JSON.stringify({
      hierarchy: hierarchy.length > 0 ? hierarchy : currentHierarchy,
      topic: topic || selectedItem?.title || '',
      module: module || currentHierarchy[0] || '',
      nodeType: nodeType || selectedItem?.type || ''
    }))
    const queryParams = new URLSearchParams({
      category: category || '', subcategory: subcategory || '',
      courseId: courseId?.toString() || '', exerciseId: exercise._id,
      exerciseName: exercise.exerciseInformation.exerciseName,
      exerciseLevel: exercise.exerciseInformation.exerciseLevel,
      totalPoints: getTotalMarks(exercise)?.toString() || '0',
      totalQuestions: getTotalQuestions(exercise).toString(),
      startDate: exercise.availabilityPeriod?.startDate || '',
      endDate: exercise.availabilityPeriod?.endDate || '',
      practiceMode: exercise.evaluationSettings?.practiceMode?.toString() || 'false',
      method: method || '', hierarchy: hierarchyString,
      topic: encodeURIComponent(topic || selectedItem?.title || ''),
      module: encodeURIComponent(module || currentHierarchy[0] || '')
    })
    router.push(`/lms/pages/courses/coursesdetailedview/exercisegrade?${queryParams.toString()}`)
  }

  // ── Section-based test full-screen view ──────────────────────────────────────
  if (activeTest) {
    return (
      <SectionBasedTestPage
        exercise={activeTest}
        courseId={courseId}
        category={category}
        subcategory={subcategory}
        onClose={() => setActiveTest(null)}
        onSubmit={() => {
          setActiveTest(null)
          onSectionSubmit?.()   // refetch studentAnswers so the list shows "Submitted" immediately
        }}
      />
    )
  }

  // ── Empty state (no assessments at all, before any filter) ──────────────────
  // (Cards show their own.)
  if (layout !== 'cards' && (!exercises || exercises.filter(ex => !!ex._id && !!ex.exerciseInformation).length === 0)) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <div className="mb-4 p-5 rounded-2xl" style={{ background: 'rgba(249,115,22,0.05)', border: '1.5px dashed rgba(249,115,22,0.2)' }}>
          <BookOpen size={28} style={{ color: 'rgba(249,115,22,0.35)' }} />
        </div>
        <h3 className="text-base font-bold mb-1" style={{ color: '#1a1a2e' }}>No Assessments Yet</h3>
        <p className="text-xs max-w-xs leading-relaxed" style={{ color: '#8b8b9e' }}>
          Assessments for this section haven't been added yet.
        </p>
      </div>
    )
  }

  // ── Cards ───────────────────────────────────────────────────────────────────
  // One card per test, with the table rows' rules for what the student can do.
  // A module's Assessments page shows every scheduled test (an unscheduled one
  // cannot be attended yet), soonest first; a topic's list shows its filtered
  // page under its own toolbar.
  const toCardRow = (exercise: (typeof exercises)[number]) => {
    const exAny = exercise as any
    const isSec = isSectionBased(exAny)
    const now = serverNow()
    const lifecycle = scheduledAvailability(exercise, now)   // the test's own window
    const availability = computeAvailability(exercise)         // + this student's retest window
    const retestOpen = isRetestWindowOpen(effectiveRetestWindow(exercise), now, testEndOf(exercise))
    const submissionAttempts = getSubmissionAttempts(exercise)
    const testSubmissions = getTestSubmissions(exercise, studentAnswers, method, subcategory)
    const isCompleted = testSubmissions >= 1
    const mock = isMockAssessment(exercise, subcategory)
    // A Mock test has run out once its attempts are used (1 with the limit off).
    const limitReached = mock
      ? isCompleted && getMockAttemptsUsed(exercise, studentAnswers, testSubmissions) >= submissionAttempts
      : testSubmissions >= submissionAttempts
    const canRetake = isCompleted && !limitReached && availability.canStart
    const startable = availability.canStart && !limitReached
    // A trainer's Unlock reset a submitted attempt (answers kept, unlockedAt stamped).
    const entry = findAnswerEntry(exercise, studentAnswers)
    const unlocked = !!entry?.retestWindow?.unlockedAt
    const againLabel = mock && isCompleted ? (limitReached ? undefined : 'Retest') : canRetake ? (isSec ? 'Retake' : 'Re Submit') : (retestOpen || unlocked ? 'Start Retest' : undefined)
    // Unlocked but not retaken, and the retake can't start any more (schedule
    // or retest window over): the earlier submission stands — Submitted /
    // View Result, never Missed or Start Retest.
    const submittedEarlier = !isCompleted && !startable && unlocked && hasSubmittedAnswer(entry)

    // A topic's list also holds tests with no schedule yet: not missed, just not open.
    const scheduled = !!(exercise.availabilityPeriod?.startDate || exercise.availabilityPeriod?.endDate)

    // Under way on the server (any computer): Resume, with the time left —
    // and after the end time, until when it can still be reopened.
    const resume = !isCompleted && !submittedEarlier ? resumeOf(exercise, { canStart: startable, status: availability.status }, now) : null
    const resumeHint = resume
      ? [timeLeftLabel(resume.open.remainingSeconds), resume.until != null ? `open until ${whenLabel(resume.until, now.getTime())}` : ''].filter(Boolean).join(' · ')
      : ''

    let student: StudentAction
    // View Result only when the exercise ticks it (Student Answer Review ›
    // Show the View Result button, 18 Dec 2026) and the course shows marks;
    // otherwise "Submitted" with nothing to open (Retake / Retest still beside
    // it while one can start; ⋮ › Review my answers as the exercise allows).
    if (isCompleted || submittedEarlier) {
      const viewResult = studentView.viewGrade && studentReviewOf(exercise).viewResult
      student = { kind: viewResult ? 'result' : 'submitted', again: isCompleted && startable ? againLabel : undefined }
    }
    else if (resume) student = { kind: 'resume', hint: resumeHint || undefined }
    // Before the server's list has loaded (or on a server without it), what
    // this browser remembers.
    else if (startable) student = !openLoaded && getExerciseAttemptData(exercise._id).inProgress ? { kind: 'resume' } : { kind: 'start', label: againLabel }
    else if (!scheduled) student = { kind: 'locked', hint: 'Not scheduled yet' }
    else if (availability.status === 'expired') student = { kind: 'missed', hint: availability.message }
    else student = { kind: 'locked', hint: availability.message }

    const status: AsmtStatus = !scheduled || lifecycle.status === 'upcoming' ? 'upcoming' : lifecycle.status === 'expired' ? 'completed' : 'in_progress'
    const saved = cardTopics(exercise, cardsGroup)
    const card: ModuleAssessmentCardData = {
      id: exercise._id,
      name: exercise.exerciseInformation.exerciseName,
      // A topic's list: a test saved without topics covers that topic.
      topics: saved.length || layout === 'cards' || !topic ? saved : [{ id: String(selectedItem?.id || selectedItem?._id || topic), title: topic }],
      dateLabel: scheduleDateLabel(exercise),
      timeLabel: scheduleTimeLabel(exercise),
      questions: isSec ? getTotalSectionQuestions(exAny) : (getConfiguredQuestionCount(exercise) || getTotalQuestions(exercise)),
      durationLabel: durationLabel(exercise),
      status,
      student,
      facts: cardFacts(exercise),
    }
    return { exercise, card }
  }
  const cardRows = layout === 'cards'
    ? (exercises || [])
      .filter(ex => !!ex._id && !!ex.exerciseInformation && !!ex.availabilityPeriod?.startDate)
      .sort((a, b) => new Date(a.availabilityPeriod.startDate as string).getTime() - new Date(b.availabilityPeriod.startDate as string).getTime())
      .map(toCardRow)
    : pagedExercises.map(toCardRow)
  const cardEvent = { stopPropagation() { /* no row to stop */ } } as unknown as React.MouseEvent
  const onCardAction = (item: ModuleAssessmentCardData, which: StudentButtonKey) => {
    const row = cardRows.find(r => r.exercise._id === item.id)
    if (!row) return
    if (which === 'main' && row.card.student?.kind === 'result') { handleGradeClick(row.exercise, cardEvent); return }
    onCardStart?.(row.exercise)
    handleStartClick(row.exercise, cardEvent)
  }
  // ⋮ on a submitted test, as the test's Notifications › Student settings
  // allow: Review my answers (a read-only copy of the questions and the
  // student's own answers, with the marks when ticked) or View my marks.
  // Neither ticked = no ⋮. The answers open once nobody can still write the
  // test (its close, plus one test-length for an attempt still under way), so
  // questions do not travel while classmates write; the marks need no wait.
  const reviewMenuFor = (item: ModuleAssessmentCardData): CardMenuItem[] => {
    const row = cardRows.find(r => r.exercise._id === item.id)
    const kind = row?.card.student?.kind
    const access = row ? studentReviewAccess(row.exercise, studentView) : null
    if (!access || !row || (kind !== 'result' && kind !== 'submitted')) return []
    const nowMs = serverNow().getTime()
    const opensAt = access.mode === 'answers' ? reviewOpensAtMs(row.exercise) : null
    const waiting = opensAt != null && nowMs < opensAt
    return [{
      key: 'review',
      label: waiting ? `Review opens ${whenLabel(opensAt as number, nowMs)}` : access.label,
      icon: access.mode === 'marks' ? <ClipboardCheck size={15} /> : <Eye size={15} />,
      disabled: waiting,
      hint: waiting ? 'Opens after the test closes for everyone' : undefined,
      onSelect: () => openStudentReview(row.exercise, studentAnswers, {
        courseId: courseId != null ? String(courseId) : '',
        courseName: courseName || (row.exercise as any).courseName || '',
        category: category || 'You_Do',
        subcategory: subcategory || '',
        hierarchy: (hierarchy.length > 0 ? hierarchy : currentHierarchy) || [],
        nodeName: (selectedItem as any)?.title || topic || '',
      }),
    }]
  }

  // ── Table ────────────────────────────────────────────────────────────────────
  return (
    <>
      {/* Thin, subtle scrollbar for the table body (only shows when needed) */}
      <style>{`
        .roster-scroll { scrollbar-width: thin; scrollbar-color: #94a3b8 transparent; }
        .roster-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
        .roster-scroll::-webkit-scrollbar-track { background: transparent; }
        .roster-scroll::-webkit-scrollbar-thumb { background: #94a3b8; border-radius: 8px; border: 2px solid transparent; background-clip: content-box; }
        .roster-scroll::-webkit-scrollbar-thumb:hover { background: #64748b; background-clip: content-box; }
      `}</style>
      {/* Toast notification */}
      {toast && (
        <div className="max-sm:!left-4 max-sm:!right-4 max-sm:!top-4 max-sm:!whitespace-normal" style={{
          position: 'fixed', top: 24, right: 24,          // ← top-right
          // remove: bottom: 24, left: '50%', transform: 'translateX(-50%)'
          zIndex: 999999, padding: '12px 20px', borderRadius: 12,
          background: toast.type === 'error' ? '#fef2f2' : toast.type === 'success' ? '#f0fdf4' : '#fffbeb',
          border: `1px solid ${toast.type === 'error' ? '#fecaca' : toast.type === 'success' ? '#bbf7d0' : '#fde68a'}`,
          color: toast.type === 'error' ? '#b91c1c' : toast.type === 'success' ? '#15803d' : '#92400e',
          fontSize: 13, fontWeight: 600,
          boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
          display: 'flex', alignItems: 'center', gap: 8,
          animation: 'slideDown 0.3s cubic-bezier(.34,1.56,.64,1)',  // ← slideDown
          whiteSpace: 'nowrap',
        }}>
          {toast.type === 'success'
            ? <CheckCircle style={{ width: 16, height: 16, flexShrink: 0 }} />
            : <AlertCircle style={{ width: 16, height: 16, flexShrink: 0 }} />}
          {toast.message}
        </div>
      )}

      {/* Start popup portal */}
      {popupExercise && typeof document !== 'undefined' && ReactDOM.createPortal(
        <StartExercisePopup
          exercise={popupExercise.exercise}
          onConfirm={handleConfirmStart}
          onClose={() => setPopupExercise(null)}
          availability={computeAvailability(popupExercise.exercise)}
          hasAttempted={hasExerciseBeenAttempted(popupExercise.exercise, studentAnswers, method, subcategory)}
          limitReached={
            getTestSubmissions(popupExercise.exercise, studentAnswers, method, subcategory) >=
            getSubmissionAttempts(popupExercise.exercise)
          }
          testSubmissions={getTestSubmissions(popupExercise.exercise, studentAnswers, method, subcategory)}
          submissionAttempts={getSubmissionAttempts(popupExercise.exercise)}
          isRetake={popupExercise.isRetake}
          breadcrumb={[
            ...(hierarchy.length > 0 ? hierarchy : currentHierarchy),
            method ? method.replace(/_/g, ' ') : undefined,
            subcategory || undefined,
          ].filter(Boolean) as string[]}
        />,
        document.body
      )}

      {/* Resume modal portal */}
      {resumeModalExercise && typeof document !== 'undefined' && ReactDOM.createPortal(
        <ResumeModal
          exercise={resumeModalExercise}
          onResume={() => handleConfirmResume(false)}
          onStartFresh={() => handleConfirmResume(true)}
          onClose={() => setResumeModalExercise(null)}
        />,
        document.body
      )}

      {/* Section-based start popup portal */}
      {sectionPopupExercise && typeof document !== 'undefined' && ReactDOM.createPortal(
        <SectionStartPopup
          exercise={sectionPopupExercise}
          onConfirm={handleSectionConfirmStart}
          onClose={() => setSectionPopupExercise(null)}
          availability={computeAvailability(sectionPopupExercise)}
          testSubmissions={getTestSubmissions(sectionPopupExercise, studentAnswers, method, subcategory)}
          submissionAttempts={getSubmissionAttempts(sectionPopupExercise)}
          limitReached={
            getTestSubmissions(sectionPopupExercise, studentAnswers, method, subcategory) >=
            getSubmissionAttempts(sectionPopupExercise)
          }
        />,
        document.body
      )}

      {/* Mock retest confirmation portal */}
      {mockRetestExercise && typeof document !== 'undefined' && ReactDOM.createPortal(
        <div
          style={{
            position: 'fixed', inset: 0, zIndex: 99999,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
            background: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(4px)',
          }}
          onClick={blinkOutside}
        >
          <div
            style={{
              width: '100%', maxWidth: 420, borderRadius: 16, background: '#ffffff',
              boxShadow: '0 20px 50px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.06)', overflow: 'hidden',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ height: 4, background: 'linear-gradient(90deg,#f97316,#ea580c)' }} />
            <div style={{ padding: '18px 20px 6px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff7ed', color: '#f97316', flexShrink: 0 }}>
                <RotateCcw className="w-4 h-4" />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Retest this mock test?</div>
                <div style={{ fontSize: 11.5, color: '#94a3b8', maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {mockRetestExercise.exerciseInformation.exerciseName}
                </div>
              </div>
            </div>
            <p style={{ padding: '6px 20px 0', margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.6 }}>
              You start a fresh attempt with all the test&apos;s rules. Your previous answers and score for this mock test are replaced by the new attempt.
              {(() => {
                const allowed = getSubmissionAttempts(mockRetestExercise)
                const used = getMockAttemptsUsed(mockRetestExercise, studentAnswers, getTestSubmissions(mockRetestExercise, studentAnswers, method, subcategory))
                return <> This will be attempt <b style={{ color: '#0f172a' }}>{used + 1} of {allowed}</b>.</>
              })()}
            </p>
            <div style={{ display: 'flex', gap: 10, padding: '16px 20px 18px' }}>
              <button
                type="button"
                disabled={restartingMock}
                onClick={() => setMockRetestExercise(null)}
                style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1.5px solid #e2e8f0', background: '#fff', color: '#64748b', fontSize: 13, fontWeight: 600, cursor: restartingMock ? 'not-allowed' : 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restartingMock}
                onClick={() => { void confirmMockRetest() }}
                style={{ flex: 1, padding: '10px', borderRadius: 10, border: 'none', background: '#F97316', color: '#fff', fontSize: 13, fontWeight: 700, cursor: restartingMock ? 'wait' : 'pointer', opacity: restartingMock ? 0.75 : 1 }}
              >
                {restartingMock ? 'Starting…' : 'Start retest'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {layout === 'cards' ? (
        <ModuleAssessmentsView
          role="student"
          items={cardRows.map(r => r.card)}
          onStudentAction={onCardAction}
          menuFor={reviewMenuFor}
        />
      ) : (
      /* Assessment List — flat panel matching the We_Do assignments +
          student exercises list. No card chrome, horizontal gutter
          provides the breathing space. Header/toolbar: search anchored
          left, Filter on the right. */
      <div
        className="flex flex-col h-full bg-surface"
        style={{
          fontFamily: LIST_FONT,
          // Shared responsive gutter — matches TopBar / TabBar / We_Do
          // assignment list so the You_Do assessments toolbar and table
          // begin on the same vertical guideline as the primary nav.
          paddingInline: 'clamp(8px, 0.9vw, 14px)',
          width: '100%', maxWidth: 'none', marginInline: 0, boxSizing: 'border-box',
        }}
      >

        {/* ── Toolbar — matches the We_Do assignments layout: search
             (flex-1), then Status · Level · Due date as floating-label
             selects. No separate Filter popover. ── */}
        {showFinders && (
        <div className="flex-none flex flex-wrap items-center gap-x-2.5 gap-y-3 pt-3 pb-2 min-w-0">
          {/* Search — grows via flex-1 to fill available width. */}
          <div className="relative flex-1 min-w-[200px] sm:min-w-[240px]">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint pointer-events-none" />
            <input
              type="text"
              placeholder="Search assessments…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-full pl-8 pr-8 rounded-control border border-hairline-strong bg-surface text-[12.5px] text-body placeholder:text-faint focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 transition-colors duration-150"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex size-5 items-center justify-center rounded-chip text-faint hover:bg-ink-100 hover:text-heading transition-colors duration-150"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <FloatingFilterSelect<ChipKey>
            label="Status"
            value={activeChip}
            defaultValue="all"
            onChange={setChip}
            minWidth={150}
            options={[
              { value: 'all', label: 'All', count: statusCounts.all },
              { value: 'active', label: 'Active', count: statusCounts.active },
              { value: 'submitted', label: 'Submitted', count: statusCounts.submitted },
              { value: 'pending', label: 'Pending', count: statusCounts.pending },
              { value: 'missed', label: 'Missed', count: statusCounts.missed },
            ]}
          />

          <FloatingFilterSelect<string>
            label="Level"
            value={filterLevel}
            defaultValue="all"
            onChange={setFilterLevel}
            minWidth={140}
            options={[
              { value: 'all', label: 'Any level' },
              { value: 'beginner', label: 'Beginner' },
              { value: 'intermediate', label: 'Intermediate' },
              { value: 'expert', label: 'Expert' },
            ]}
          />

          {/* Due date — presets, or a From / To range picked inside the
              same dropdown, so the row never wraps. */}
          <FloatingDueDateFilter
            value={filterDue}
            from={dueFrom}
            to={dueTo}
            onChange={(v, f, t) => { setFilterDue(v); setDueFrom(f); setDueTo(t) }}
          />

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-control px-2.5 text-[12.5px] font-medium text-subtle hover:bg-row-hover hover:text-heading transition-colors duration-150"
            >
              <X size={13} /> Clear
            </button>
          )}
        </div>
        )}

        {/* ── Table area ── */}
        <div ref={tableAreaRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-auto bg-white roster-scroll">
          {filteredExercises.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 p-5 rounded-2xl" style={{ background: 'rgba(249,115,22,0.05)', border: '1.5px dashed rgba(249,115,22,0.2)' }}>
                <BookOpen size={28} style={{ color: 'rgba(249,115,22,0.35)' }} />
              </div>
              <h3 className="text-base font-bold mb-1" style={{ color: '#1a1a2e' }}>No assessments found</h3>
              <p className="text-xs max-w-xs leading-relaxed" style={{ color: '#8b8b9e' }}>
                Try adjusting your search or clearing the filters.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="mt-3 inline-flex h-8 items-center rounded-control border border-hairline-strong bg-surface px-3 text-[12.5px] font-medium text-body hover:bg-row-hover transition-colors duration-150"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="py-3">
              <ModuleAssessmentsView
                role="student"
                hideHeader
                items={cardRows.map(r => r.card)}
                onStudentAction={onCardAction}
                menuFor={reviewMenuFor}
              />
            </div>
          )}
        </div>

        {/* ── Pagination — same shared TableFooter the We_Do assignments
             list (student exercises) uses, so the pager stays centred and
             both lists share one visual language. Bespoke chevron + numbered
             strip removed. ── */}
        {filteredExercises.length > 0 && (
          <div className="flex-none bg-surface">
            <TableFooter
              from={startIdx + 1}
              to={Math.min(startIdx + ITEMS_PER_PAGE, filteredExercises.length)}
              total={filteredExercises.length}
              pageSize={ITEMS_PER_PAGE}
              onPageSize={() => {}}
              currentPage={safePage}
              totalPages={totalPages}
              onPage={setCurrentPage}
            />
          </div>
        )}
      </div>
      )}

    </>
  )
}