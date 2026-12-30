"use client"

/**
 * The trainer's Word viewer — the same viewer students get (word-viewer.tsx):
 * the document as one PDF, made once on the server (when uploaded), its pages
 * drawn with pdf.js. It used to frame Office Online, which these pages block
 * (they send COEP: "view.officeapps.live.com refused to connect").
 *
 * Same props as before, so the pages that open it don't change. The trainer
 * gets no notes or AI panels here, and can always download the file. In
 * teacher mode (as PPT / PDF): right-click a page to add its MCQs or its
 * exercise, when Course Setup › Word turns them on.
 */

import React from "react"
import StudentWordViewer from "../coursesdetailedview/components/word-viewer"
import type { HelpKind } from "../coursesdetailedview/components/privateHelp"
import type { PollKind } from "../coursesdetailedview/components/poll/pollKinds"
import type { ConfiguredLanguages } from "../coursesdetailedview/components/slide-exercise/slideExercises"

const safeDownloadName = (name: string) => name.replace(/\.ocx$/i, ".docx")

const normalizeUrl = (fileUrl: string | { base: string } | any): string => {
  if (!fileUrl) return ""
  if (typeof fileUrl === "string") return fileUrl
  if (typeof fileUrl === "object" && fileUrl.base) return fileUrl.base
  if (typeof fileUrl === "object") {
    return (Object.values(fileUrl).find((v) => typeof v === "string" && (v as string).startsWith("http")) as string) || ""
  }
  return ""
}

// ─── BREADCRUMB INTERFACE ───────────────────────────────────────────────────
interface BreadcrumbItem {
  id: string;
  type: string;
  label: string;
  path?: string;
  onClick?: () => void;
}

// ─── PROPS ────────────────────────────────────────────────────────────────────
interface WordViewerProps {
  isOpen?: boolean
  fileUrl: string | { base: string }
  fileName: string
  fileId?: string
  entityType?: string
  entityId?: string
  tabType?: string
  subcategory?: string
  folderPath?: string[]
  apiBaseUrl?: string
  courseId?: string
  // Course Setup › Resource Type › Word › MCQ / Exercise, and the kinds of Poll
  mcqEnabled?: boolean
  exerciseEnabled?: boolean
  pollKinds?: PollKind[]
  // The node's languages — which question forms an exercise may use
  configuredLanguages?: ConfiguredLanguages | null
  // Course Setup › Resource Type › Word › Strict mode (strictMode.tsx)
  strictMode?: boolean
  // … and Private help (privateHelp.tsx)
  helpKind?: HelpKind | null
  onClose: () => void
  isTeacher?: boolean
  breadcrumbs?: BreadcrumbItem[]
  /** The bar's breadcrumb */
  trail?: string[]
  currentCourseName?: string
  currentCourseId?: string
  onNavigateToDashboard?: () => void
  onNavigateToCourses?: () => void
  onNavigateToCourse?: () => void
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
export default function WordViewer({
  fileUrl,
  fileName,
  onClose,
  breadcrumbs = [],
  trail: bar,
  currentCourseName = "Course",
  fileId, entityType, entityId, tabType, subcategory, folderPath, apiBaseUrl, courseId,
  mcqEnabled = true, exerciseEnabled = false, pollKinds, configuredLanguages = null, strictMode = false, helpKind,
}: WordViewerProps) {
  const url = normalizeUrl(fileUrl)

  // Where the file is, as on the student side: Course › Module › Topic … —
  // without the page's own Dashboard › Course Management.
  const trail = breadcrumbs
    .filter(c => c.type !== "dashboard" && c.type !== "courses")
    .map(c => c.label)
    .filter(Boolean)
  const hierarchy = trail.length ? trail : [currentCourseName]

  const handleDownload = () => {
    if (!url) return
    const a = document.createElement("a")
    a.href = url; a.download = safeDownloadName(fileName); a.target = "_blank"; a.rel = "noopener"
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
  }

  return (
    <StudentWordViewer
      fileUrl={url}
      fileName={fileName}
      onClose={onClose}
      hierarchy={hierarchy}
      trail={bar}
      aiChatEnabled={false}
      aiSummaryEnabled={false}
      notesEnabled={false}
      onDownload={handleDownload}
      teacherMode
      helpKind={helpKind}
      fileId={fileId}
      entityType={entityType}
      entityId={entityId}
      tabType={tabType}
      subcategory={subcategory}
      folderPath={folderPath}
      {...(apiBaseUrl ? { apiBaseUrl } : {})}
      courseId={courseId}
      mcqEnabled={mcqEnabled}
      exerciseEnabled={exerciseEnabled}
      pollKinds={pollKinds}
      configuredLanguages={configuredLanguages}
      strictMode={strictMode}
    />
  )
}
