"use client";
import { getToken, clearAllStorage } from "@/lib/session";
import { API_BASE_URL } from "@/lib/http";

import React, { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { Poppins } from "next/font/google";

// Poppins is scoped to this page tree. Every child (sidebar, modals, portaled
// dialogs, the youdo subtree, etc.) inherits it via the injected global style
// below, without us touching the dozens of inline `fontFamily` styles spread
// across the subtree.
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-poppins-upload",
  display: "swap",
});
import {
  Brain, Users, HelpCircle, FileText, Video, FileArchive,
  Link2, BookOpen, FolderPlus, Download, Eye,
  Settings, X, Loader2, Folder, Globe, Lock, EyeOff,
  File as FileIcon, Plus, BookPlus, AlertCircle,
  Presentation, Trash2, Home, Library, FolderOpen,
  Monitor, ChevronRight,
  GraduationCap, LayoutDashboard, BookMarked, Layers,
  User, LogOut, UserCheck2, Zap,
  ChevronDown,
  FilePlus2,
  Target,
  Image as ImageIcon, StickyNote, Bot
} from "lucide-react";

import {
  Sparkles,
} from "lucide-react";
import { motion } from "framer-motion";
import { getCurrentUser } from "@/apiServices/tokenVerify"
import { postLogout } from "@/apiServices/activityLog"
// import "react-quill/dist/quill.snow.css";
import { useQuery, useQueryClient } from "@tanstack/react-query";
// Resources by Batch — the batch the page is working in. `setActiveBatchId`
// feeds the API layer, which stamps it onto every read and write.
import { getActiveBatchId, reconcileBatch, setActiveBatchId, withBatchUrl } from "@/app/lms/pages/courses/api/resourceBatch";
import { BatchScopeBar } from "./components/ResourceBatchStrip";
import {
  courseDataApi, entityApi, setResourceVisibility,
} from "@/app/lms/pages/courses/api/coursesData";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ContentSkeleton from "@/components/ContentSkeleton";
import axios from "axios";
import { getUploadErrorMessage } from "./components/uploadError";
import { showErrorToast, showSuccessToast } from "@/components/ui/toastUtils";
// The trainer sees the student's PDF viewer in teacher mode (Teacher Mode
// badge, right-click a page for MCQ / Live MCQ / Exercise).
import PDFViewer from "../coursesdetailedview/components/pdf-viewer";
import VideoViewer from "../components/videosViewer";
import ZipViewer from "../components/zipViewer";
// The trainer sees the student's viewer in teacher mode (Teacher Mode badge,
// right-click a slide for MCQ / Exercise) — the same Prev / Next and stage.
import PPTViewer from "../coursesdetailedview/components/ppt-viewer";
import { strictOn } from "../coursesdetailedview/components/strictMode";
import { pollKindsOn } from "../coursesdetailedview/components/poll/pollKinds";
import { PrivateHelp, RaisedHands, helpAnywhere, helpKindOf, type HelpKind } from "../coursesdetailedview/components/privateHelp";
import { whiteboardOn } from "../coursesdetailedview/components/whiteboard/Whiteboard";
import { updateURL } from "@/apiServices/urlParams";
import { StaffLayout } from "@/app/lms/component/stafflayout/staff-layout";
import { usesTrainerShellRole } from "@/lib/dashboardRoutes";

import { CourseSidebar } from "./components/Coursesidebar";
import { transformToCourseNodes, withAssessmentNodes, findSidebarNode } from "./components/courseTree";
// Module "Assessment" items: where they go (Course Structure's merged You Do
// assessment hours) and the page they open — the module's own You Do ›
// Assessment list, laid out as cards.
import { useAssessmentGroups, isAssessmentNode } from "@/apiServices/moduleAssessments";
import Assessment, { type ModuleAssessmentSlot } from "./components/youdo/Assessment";
import { CourseContent, VisibilityConfirmModal, type VisibilityRequest } from "./components/Coursecontent";
// Warm-prefetch plumbing: the exact query keys + fetchers the We Do / You Do
// section components read on mount, so a first node visit can load their
// lists IN PARALLEL with the node content, behind ONE ring loader.
import {
  getEntityType as toExerciseEntityType,
  problemSolvingPageKey,
  fetchProblemSolvingPage,
  getLastProblemSolvingPageSize,
} from "@/app/lms/pages/courses/uploadcourseresources/components/ProblemSolving";
import {
  testYourSkillsQueryKey,
  fetchTestYourSkillsQuestions,
} from "./components/youdo/TestYourSkills";
import { youDoExercisesQuery } from "@/app/lms/pages/courses/hooks/useYouDoExercises";
import { NotionResourceModal } from "./components/Notionresourcemodal";
import { FileUploadModal, type UploadOptions } from "./components/FileUploadModal";
import AddUrlDialog from "./components/AddUrlDialog";
import UploadReferenceDialog from "./components/UploadReferenceDialog";
import {
  buildAllowedRules, partitionFiles, leaveOutCutShort, UPLOADABLE_TYPE_KEYS,
} from "./components/resourceFileFormats";
import FolderBuilderDialog, { type FbExistingItem, type FbProgress, type FbTreeNode } from "./components/FolderBuilderDialog";
import { NotificationBell } from "@/app/lms/component/NotificationBell";

import {
  CourseNode, FolderItem, UploadedFile, ContentData, SubcategoryData,
  Tag, FileTypeConfig, VideoItem, BreadcrumbItem, FolderNavState, isFolderItem, isUploadedFile
} from "../uploadcourseresources/components/Types";
import toast from "react-hot-toast";
import ImageViewer from "../components/ImageViewer";
import WordViewer from "../components/wordView";
import TxtViewer from "../../../component/textdoc";
import TxtViewerTeacher from "../../../component/textdoc";

// ─── Design tokens ────────────────────────────────────────────────────────────
const T = {
  orange: '#E8640C',
  orangeDark: '#C95308',
  orangeGlow: 'rgba(232,100,12,0.18)',
  orangeLight: 'rgba(232,100,12,0.08)',
  orangeMid: 'rgba(232,100,12,0.14)',
  blue: '#FB923C',
  blueLight: 'rgba(251,146,60,0.08)',
  textMain: '#0F172A',
  textSub: '#334155',
  textMuted: '#475569',
  textHint: '#94A3B8',
  textDark: '#000000',
  border: '#eef0f4',
  borderSoft: '#f1f5f9',
  bg: '#ffffff',
  pageBg: '#f8fafc',       // clean light canvas
  cardShadow: '0 1px 2px rgba(15,23,42,0.04), 0 1px 3px rgba(15,23,42,0.03)',
};

const COURSE_LIGHT_STALE_MS = 5 * 60 * 1000;
const COURSE_LIGHT_GC_MS = 30 * 60 * 1000;
const NODE_PEDAGOGY_STALE_MS = 3 * 60 * 1000;
const NODE_PEDAGOGY_GC_MS = 20 * 60 * 1000;

// ─── Transform Helpers ─────────────────────────────────────────────────────────
// transformToCourseNodes now lives in ./components/courseTree so the Grades
// detail screen can build the same SYLLABUS rail from one implementation.

/** A link, not a file: saved as "url/link" (or "text/uri-list"). */
const isLinkFile = (f: any): boolean => /ur[il]|link/i.test(String(f?.fileType ?? f?.type ?? ""));

const toBackendTab = (tab: "I_Do" | "We_Do" | "You_Do" | null): "I_Do" | "We_Do" | "You_Do" => {
  if (tab === "We_Do") return "We_Do";
  if (tab === "You_Do") return "You_Do";
  return "I_Do";
};

// Dark mode is owned by the shared StaffTopBar (localStorage "theme" +
// html.dark) since this page moved into StaffLayout — the page must not write
// the html class itself or it clobbers the navbar's toggle. The `.dark .ql-*`
// styles below keep working off the shared class.

const CourseWorkspaceLoader = ({
  courseName,
  message = "Preparing course workspace",
}: {
  courseName?: string;
  message?: string;
}) => (
  <div
    className="uc-loader-wrap"
    role="status"
    aria-live="polite"
    aria-label={message}
    style={{
      height: "100%",
      width: "100%",
      display: "grid",
      gridTemplateRows: "auto 1fr",
      background: T.bg,
      overflow: "hidden",
    }}
  >
    <div
      style={{
        height: 58,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 14,
        padding: "0 22px",
        borderBottom: `1px solid ${T.border}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
        <span className="uc-loader-mark">
          <BookOpen size={17} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: T.textMain, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {courseName || "Loading course"}
          </div>
          <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 2 }}>{message}</div>
        </div>
      </div>
      <div className="uc-loader-progress" aria-hidden><span /></div>
    </div>

    <div style={{ display: "grid", gridTemplateRows: "50px 1fr", minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 22px", borderBottom: `1px solid ${T.borderSoft}` }}>
        {["I Do", "We Do", "You Do"].map((label, i) => (
          <span
            key={label}
            className="uc-loader-pill"
            style={{ width: i === 1 ? 82 : 70, opacity: i === 1 ? 1 : 0.72 }}
          />
        ))}
        <span style={{ marginLeft: "auto" }} className="uc-loader-chip" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 280px", gap: 18, padding: 22, minHeight: 0 }}>
        <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <div className="uc-loader-hero">
            <div className="uc-loader-line w-40" />
            <div className="uc-loader-line w-70" />
            <div className="uc-loader-line w-55" />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="uc-loader-card">
                <div className="uc-loader-icon" />
                <div className="uc-loader-line w-70" />
                <div className="uc-loader-line w-45" />
              </div>
            ))}
          </div>
          <div className="uc-loader-table">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="uc-loader-row">
                <div className="uc-loader-icon small" />
                <div className="uc-loader-line w-55" />
                <div className="uc-loader-line w-20" />
              </div>
            ))}
          </div>
        </div>

        <div className="uc-loader-side">
          <div className="uc-loader-line w-45" />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="uc-loader-row compact">
              <div className="uc-loader-icon small" />
              <div className="uc-loader-line w-70" />
            </div>
          ))}
        </div>
      </div>
    </div>
  </div>
);

// ─── Breadcrumb Icon map ───────────────────────────────────────────────────────
const CRUMB_ICON: Record<string, React.ReactNode> = {
  dashboard: <LayoutDashboard size={13} />,
  courses: <BookMarked size={13} />,
  course: <GraduationCap size={13} />,
  module: <Layers size={13} />,
  submodule: <Layers size={13} />,
  topic: <BookOpen size={13} />,
  subtopic: <FileText size={13} />,
};


function UserMenuButton({
  user, userLoading, showUserMenu, setShowUserMenu, userRef,
  isDummyStudent, originalRoleInfo, isLoggingOut,
  getUserInitials, isActualStudent,
  handleProfileClick, handleSwitchToStudent, handleSwitchBackToOriginal, handleLogout,
}: any) {
  const initials = getUserInitials()
  const isDark = false // or wire up your theme state if needed

  return (
    <div ref={userRef} className="relative">
      {/* Pill trigger button */}
      <button
        onClick={() => setShowUserMenu(!showUserMenu)}
        className="flex items-center gap-2.5 transition-all"
        style={{
          background: showUserMenu ? "#FFF4F1" : "#ffffff",
          borderRadius: "999px",
          border: `1.5px solid ${showUserMenu ? T.orange + "55" : "#e8e4eb"}`,
          padding: "5px 12px 5px 6px",
          boxShadow: showUserMenu
            ? `0 2px 12px rgba(232,100,12,0.22)`
            : "0 2px 8px rgba(0,0,0,0.07), 0 1px 3px rgba(0,0,0,0.04)",
        }}
        onMouseEnter={e => {
          if (!showUserMenu) {
            (e.currentTarget as HTMLElement).style.background = "#f6f4f7"
              ; (e.currentTarget as HTMLElement).style.boxShadow = "0 3px 12px rgba(0,0,0,0.10)"
          }
        }}
        onMouseLeave={e => {
          if (!showUserMenu) {
            (e.currentTarget as HTMLElement).style.background = "#ffffff"
              ; (e.currentTarget as HTMLElement).style.boxShadow = "0 2px 8px rgba(0,0,0,0.07), 0 1px 3px rgba(0,0,0,0.04)"
          }
        }}
      >
        {userLoading ? (
          <div className="h-8 w-8 rounded-full animate-pulse" style={{ background: T.border }} />
        ) : (
          <div
            className="h-8 w-8 rounded-full flex items-center justify-center text-white text-[11px] font-bold flex-shrink-0"
            style={{
              background: `linear-gradient(135deg, ${T.orange}, ${T.orangeDark})`,
              boxShadow: `0 2px 8px rgba(232,100,12,0.22)`,
            }}
          >
            {initials}
          </div>
        )}
        <div className="hidden sm:block text-left">
          <p className="text-[12.5px] font-semibold leading-tight" style={{ color: T.textMain }}>
            {user?.firstName || "User"}
          </p>
          <p className="text-[10px] leading-tight mt-0.5" style={{ color: T.textMuted }}>
            {isDummyStudent ? "Student View" : user?.role?.renameRole || "Account"}
          </p>
        </div>
        <ChevronDown
          className="hidden sm:block ml-0.5"
          size={14}
          style={{
            color: "#bcbccc",
            transform: showUserMenu ? "rotate(180deg)" : "none",
            transition: "transform 0.2s",
          }}
        />
      </button>

      {/* Dropdown */}
      {showUserMenu && (
        <div
          className="absolute top-full right-0 mt-2 w-64 z-[9999] overflow-hidden"
          style={{
            background: T.bg,
            borderRadius: "18px",
            border: `1px solid ${T.border}`,
            boxShadow: "0 16px 40px rgba(0,0,0,0.10), 0 4px 12px rgba(0,0,0,0.06)",
            animation: "scDrop .18s cubic-bezier(.16,1,.3,1) both",
            transformOrigin: "top right",
          }}
        >
          {/* Header */}
          <div
            className="px-4 py-3"
            style={{ background: "#f6f4f7", borderBottom: `1px solid ${T.border}` }}
          >
            <div className="flex items-center gap-3">
              <div
                className="h-10 w-10 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${T.orange}, ${T.orangeDark})`,
                  boxShadow: `0 4px 14px rgba(232,100,12,0.22)`,
                }}
              >
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-bold truncate" style={{ color: T.textMain }}>
                  {user?.firstName} {user?.lastName}
                </p>
                <p className="text-[11px] truncate" style={{ color: T.textMuted }}>{user?.email}</p>
                <span
                  className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded-md mt-0.5"
                  style={{ background: T.orangeLight, color: T.orange }}
                >
                  {isDummyStudent ? "⚡ Student View" : user?.role?.renameRole || "Account"}
                </span>
              </div>
            </div>
          </div>

          {/* Menu items */}
          <div className="p-1.5">
            {!isActualStudent() && !isDummyStudent && (
              <UMRow
                icon={UserCheck2}
                label="Student View"
                sub="Check it as a student, nothing is saved"
                color="#fb923c"
                hoverBg="#fff7ed"
                onClick={handleSwitchToStudent}
              />
            )}
            {isDummyStudent && originalRoleInfo && (
              <UMRow
                icon={Zap}
                label={`Back to ${originalRoleInfo.renameRole}`}
                sub="Return to original role"
                color="#f59e0b"
                hoverBg="#fffbeb"
                onClick={handleSwitchBackToOriginal}
              />
            )}
            <div className="h-px my-1 mx-1" style={{ background: T.border }} />
            <UMRow icon={User} label="My Profile" sub="" color={T.textMuted} hoverBg="#f6f4f7" onClick={handleProfileClick} />
            <UMRow icon={Settings} label="Settings" sub="" color={T.textMuted} hoverBg="#f6f4f7" onClick={() => setShowUserMenu(false)} />
            <UMRow icon={HelpCircle} label="Help & Support" sub="" color={T.textMuted} hoverBg="#f6f4f7" onClick={() => setShowUserMenu(false)} />
          </div>

          {/* Sign out */}
          <div className="p-1.5" style={{ borderTop: `1px solid ${T.border}` }}>
            <button
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl transition-colors"
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "#fff5f5" }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "transparent" }}
            >
              <LogOut size={14} style={{ color: "#e53e3e" }} />
              <span className="text-[12px] font-semibold" style={{ color: "#e53e3e" }}>
                {isLoggingOut ? "Signing out…" : "Sign Out"}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// Reusable menu row
function UMRow({ icon: Icon, label, sub, color, hoverBg, onClick }: {
  icon: React.ElementType; label: string; sub: string
  color: string; hoverBg: string; onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left transition-colors"
      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = hoverBg }}
      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "transparent" }}
    >
      <Icon size={14} className="flex-shrink-0" style={{ color }} />
      <div className="min-w-0">
        <p className="text-[12px] font-medium" style={{ color: T.textMain }}>{label}</p>
        {sub && <p className="text-[10px]" style={{ color: T.textMuted }}>{sub}</p>}
      </div>
    </button>
  )
}
// ─── Clean Breadcrumb Bar with Proper Clickable States ──────────────────────
const BRAND_ORANGE = "#E8640C";

/**
 * Where "back" goes.
 *
 * This screen serves TWO routes with the same component — `/lms/pages/courses/
 * uploadcourseresources` (reached from the Courses list) and `/lms/pages/
 * coursestructure/uploadcourseresources` (reached from a course's Actions ▸
 * Upload Resources). Hard-coding the Courses list would strand anyone who came
 * in through Course Management on a page they never navigated from, so the crumb
 * follows the route actually in the address bar.
 */
const useParentSection = () => {
  const pathname = usePathname() || "";
  const fromCourseStructure = pathname.startsWith("/lms/pages/coursestructure");
  return fromCourseStructure
    ? {
        href: "/lms/pages/coursestructure",
        label: "Course Management",
        // Changing which batch you are filing into is a Course Management job.
        // The Courses route is for working inside a course, so it only NAMES
        // the batch — see ResourceBatchStrip's `canSwitchBatch`.
        canSwitchBatch: true,
      }
    : { href: "/lms/pages/courses", label: "Courses", canSwitchBatch: false };
};

const BreadcrumbBar = ({
  breadcrumbs,
  right,
}: {
  breadcrumbs: Array<{ id: string; type: string; label: string; onClick?: () => void }>;
  /** Shown at the row's right corner (the batch scope + notification bell). */
  right?: React.ReactNode;
}) => {
  const router = useRouter();
  const parent = useParentSection();

  const allowedTypes = ["dashboard", "courses", "course"];
  const filteredCrumbs = (breadcrumbs || []).filter(crumb => allowedTypes.includes(crumb.type));

  // The row also carries the batch scope + bell, so it stays while those do.
  if (filteredCrumbs.length === 0 && !right) return null;

  // Each shell's own Dashboard: the trainer rail links /dashboard, the admin
  // rail (which owns the Course Management route) /admindashboard.
  const dashboardHref = () => {
    let role = "";
    try { role = localStorage.getItem("smartcliff_roleValue") || localStorage.getItem("smartcliff_originalRole") || ""; } catch {}
    return usesTrainerShellRole(role) || !parent.canSwitchBatch ? "/lms/pages/dashboard" : "/lms/pages/admindashboard";
  };

  const handleCrumbClick = (crumb: any) => {
    if (crumb.type === "dashboard") { router.push(dashboardHref()); return; }
    if (crumb.type === "courses") { router.push(parent.href); return; }
    if (crumb.type === "course" && crumb.onClick) crumb.onClick();
  };

  const LINK_BLUE = "#F97316";
  const LINK_BLUE_HOVER = "#EA580C";
  const ACTIVE_GRAY = "#475569";
  const MUTED = "#94A3B8";

  return (
    <div
      className="sticky top-0 z-40 w-full flex items-center px-4 py-2"
      style={{
        minHeight: 48,
        background: "#ffffff",
        borderBottom: "none",
      }}
    >
      <nav className="flex flex-wrap items-center min-w-0" style={{ gap: 2 }}>
        {filteredCrumbs.map((crumb, index) => {
          const isLast = index === filteredCrumbs.length - 1;
          const isCourse = crumb.type === "course";
          const isClickable = !isLast;
          const labelColor = isLast ? ACTIVE_GRAY : LINK_BLUE;
          const iconColor = isLast ? ACTIVE_GRAY : LINK_BLUE;

          return (
            <div key={crumb.id} className="flex items-center">
              <motion.button
                whileTap={!isLast ? { scale: 0.98 } : {}}
                onClick={() => !isLast && handleCrumbClick(crumb)}
                disabled={isLast}
                className="group flex items-center"
                style={{
                  gap: 6,
                  padding: "3px 6px",
                  borderRadius: 6,
                  background: "transparent",
                  cursor: isClickable ? "pointer" : "default",
                  transition: "color 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  if (!isClickable) return;
                  const el = e.currentTarget as HTMLElement;
                  const labelEl = el.querySelector<HTMLElement>("[data-crumb-label]");
                  const iconEl = el.querySelector<HTMLElement>("[data-crumb-icon]");
                  if (labelEl) labelEl.style.color = LINK_BLUE_HOVER;
                  if (labelEl) labelEl.style.textDecoration = "underline";
                  if (iconEl) iconEl.style.color = LINK_BLUE_HOVER;
                }}
                onMouseLeave={(e) => {
                  if (!isClickable) return;
                  const el = e.currentTarget as HTMLElement;
                  const labelEl = el.querySelector<HTMLElement>("[data-crumb-label]");
                  const iconEl = el.querySelector<HTMLElement>("[data-crumb-icon]");
                  if (labelEl) labelEl.style.color = LINK_BLUE;
                  if (labelEl) labelEl.style.textDecoration = "none";
                  if (iconEl) iconEl.style.color = LINK_BLUE;
                }}
              >
                <span
                  data-crumb-icon
                  className="flex items-center justify-center"
                  style={{ color: iconColor, transition: "color 0.15s ease" }}
                >
                  {crumb.type === "dashboard" && <LayoutDashboard size={13} strokeWidth={2} />}
                  {crumb.type === "courses" && <BookMarked size={13} strokeWidth={2} />}
                  {crumb.type === "course" && <GraduationCap size={13} strokeWidth={2} />}
                </span>

                <span
                  data-crumb-label
                  style={{
                    fontFamily: "'Poppins', 'Plus Jakarta Sans', sans-serif",
                    fontWeight: isLast ? 600 : 500,
                    fontSize: 12.5,
                    color: labelColor,
                    letterSpacing: "-0.005em",
                    lineHeight: 1.2,
                    transition: "color 0.15s ease",
                  }}
                >
                  {crumb.label}
                </span>

                {isCourse && isLast && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="flex items-center"
                    style={{
                      gap: 3,
                      marginLeft: 4,
                      padding: "1px 6px",
                      borderRadius: 999,
                      background: "#E8640C",
                    }}
                  >
                    <Sparkles size={9} className="text-white" />
                    <span style={{ fontSize: 9, fontWeight: 700, color: "#fff", textTransform: "uppercase", letterSpacing: "0.02em" }}>Live</span>
                  </motion.div>
                )}
              </motion.button>

              {!isLast && (
                <ChevronRight size={12} strokeWidth={2} style={{ color: MUTED, margin: "0 2px" }} />
              )}
            </div>
          );
        })}
      </nav>
      {right && <div className="ml-auto flex items-center flex-shrink-0 pl-3">{right}</div>}
    </div>
  );
};

// ─── Accordion Header ─────────────────────────────────────────────────────────
const AccordionHeader = ({ icon, iconColor, iconBg, title, subtitle, sectionKey, currentKey, onToggle }: any) => (
  <button
    className="flex items-center justify-between w-full p-3 text-left transition-colors cursor-pointer"
    style={{ background: currentKey === sectionKey ? T.pageBg : T.bg, borderBottom: `1px solid ${T.border}` }}
    onClick={() => onToggle(currentKey === sectionKey ? null : sectionKey)}
    onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = T.pageBg}
    onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = currentKey === sectionKey ? T.pageBg : T.bg}
  >
    <div className="flex items-center gap-3">
      <div className="p-2 rounded-xl" style={{ background: iconBg }}>{React.cloneElement(icon, { size: 15, style: { color: iconColor } })}</div>
      <div><h4 className="text-[12.5px] font-bold" style={{ color: T.textMain }}>{title}</h4>{subtitle && <p className="text-[11px] mt-0.5" style={{ color: T.textMuted }}>{subtitle}</p>}</div>
    </div>
    <svg className="w-4 h-4 transition-transform" style={{ color: T.textHint, transform: currentKey === sectionKey ? 'rotate(180deg)' : 'none' }} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
  </button>
);

const FolderBreadcrumbBar = ({
  currentFolderPath,
  currentFolderId,
  onNavigateUp,
  onNavigateToRoot,
  onNavigateToFolder
}: {
  currentFolderPath: string[];
  currentFolderId: string | null;
  onNavigateUp: () => void;
  onNavigateToRoot: () => void;
  onNavigateToFolder: (folderName: string, index: number) => void;
}) => {
  if (!currentFolderId && currentFolderPath.length === 0) return null;

  return (
    <div
      className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 mb-3"
      style={{
        background: T.warm,
        borderBottom: `1px solid ${T.border}`,
        borderLeft: `3px solid ${T.orange}`,
        borderRadius: '8px',
      }}
    >
      {/* Back button */}
      <button
        onClick={onNavigateUp}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all"
        style={{
          background: T.bg,
          color: T.textSub,
          border: `1px solid ${T.border}`,
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLElement).style.borderColor = T.orange;
          (e.currentTarget as HTMLElement).style.color = T.orange;
          (e.currentTarget as HTMLElement).style.background = T.orangeLight;
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLElement).style.borderColor = T.border;
          (e.currentTarget as HTMLElement).style.color = T.textSub;
          (e.currentTarget as HTMLElement).style.background = T.bg;
        }}
      >
        <ArrowLeft size={12} strokeWidth={2.5} />
        Back
      </button>

      {/* Separator */}
      <div className="w-px h-5" style={{ background: T.border }} />

      {/* Folder icon */}
      <Folder size={14} style={{ color: T.orange }} />

      {/* Breadcrumb path */}
      <div className="flex items-center gap-1 overflow-x-auto flex-1" style={{ scrollbarWidth: "none" }}>
        {/* Root button */}
        <button
          onClick={onNavigateToRoot}
          className="flex-shrink-0 text-[10.5px] font-semibold px-1.5 py-0.5 rounded transition-all cursor-pointer"
          style={{
            color: currentFolderPath.length === 0 ? T.orange : T.textHint,
            background: currentFolderPath.length === 0 ? T.orangeLight : 'transparent',
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.color = T.orange;
            (e.currentTarget as HTMLElement).style.background = T.orangeLight;
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.color = currentFolderPath.length === 0 ? T.orange : T.textHint;
            (e.currentTarget as HTMLElement).style.background = currentFolderPath.length === 0 ? T.orangeLight : 'transparent';
          }}
        >
          Root
        </button>

        {/* Breadcrumb segments */}
        {currentFolderPath.map((segment, idx) => {
          const isLast = idx === currentFolderPath.length - 1;
          return (
            <div key={idx} className="flex items-center gap-1 flex-shrink-0">
              <ChevronRight size={9} style={{ color: T.textHint }} />
              <button
                onClick={() => !isLast && onNavigateToFolder(segment, idx)}
                className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded max-w-[120px] truncate transition-all"
                style={{
                  color: isLast ? T.orange : T.textSub,
                  background: isLast ? T.orangeLight : "transparent",
                  border: isLast ? `1px solid ${T.orange}20` : "1px solid transparent",
                  cursor: isLast ? 'default' : 'pointer',
                }}
                onMouseEnter={(e) => {
                  if (!isLast) {
                    (e.currentTarget as HTMLElement).style.color = T.orange;
                    (e.currentTarget as HTMLElement).style.background = T.orangeLight;
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isLast) {
                    (e.currentTarget as HTMLElement).style.color = T.textSub;
                    (e.currentTarget as HTMLElement).style.background = "transparent";
                  }
                }}
              >
                {segment}
              </button>
            </div>
          );
        })}
      </div>

      {/* Item count badge */}
      <div className="flex-shrink-0 ml-auto">
        <span
          className="text-[10px] font-bold px-2 py-1 rounded-full"
          style={{
            background: T.orangeLight,
            color: T.orange,
          }}
        >
          {currentFolderPath.length > 0 ? 'Folder' : 'Root'}
        </span>
      </div>
    </div>
  );
};

// ─── Folder Builder types ─────────────────────────────────────────────────────
interface VirtualFolderFile {
  id: string;
  file: File;
  displayName: string;
  isEditingName: boolean;
  editNameValue: string;
  /** When it was added in the Create folders window. */
  addedAt?: number;
}
interface VirtualFolderItem {
  id: string;
  name: string;
  isEditingName: boolean;
  editNameValue: string;
  files: VirtualFolderFile[];
  children: VirtualFolderItem[]; // sub-folders
  isDragOver: boolean;
  isExpanded: boolean;
  addedAt?: number;
}

// ─── Main Component ────────────────────────────────────────────────────────────
export default function DynamicLMSCoordinator() {
  const searchParams = useSearchParams();
  const courseId = searchParams.get("courseId");

  // ── Resources by Batch ──────────────────────────────────────────────────────
  // Fetched BEFORE the course payload so the page knows on its first paint
  // whether this course has batches at all, whether resources are shared, and
  // (for staff) which batch is selected. The selected batch is stamped onto
  // every subsequent request by the API layer and is part of the course query
  // key, so switching batches refetches instead of serving the previous
  // batch's cached pedagogy.
  const { data: batchCtxResponse, isFetched: isBatchContextSettled } = useQuery({
    ...courseDataApi.getResourceBatchContext(courseId || ""),
    enabled: !!courseId,
    staleTime: COURSE_LIGHT_STALE_MS,
    gcTime: COURSE_LIGHT_GC_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const resourceBatchCtx = batchCtxResponse?.data ?? null;
  // A module's assessments live under You Do — per batch only when this
  // course keeps You Do separate for each batch.
  const youDoIsBatchWise =
    !!resourceBatchCtx && resourceBatchCtx.mode !== "no-batches" && resourceBatchCtx.mode !== "shared"
    && (resourceBatchCtx.batchwiseElements || []).includes("You_Do");
  const [activeBatchId, setActiveBatchIdState] = useState<string>("");

  // Reconcile the remembered selection against what the server says exists —
  // a batch that was deleted, or a course flipped back to shared, must not
  // leave the page pinned to a dead id showing an empty screen.
  useEffect(() => {
    if (!courseId) return;
    setActiveBatchIdState(reconcileBatch(courseId, resourceBatchCtx));
  }, [courseId, resourceBatchCtx]);

  const queryClient = useQueryClient();
  const handleSelectBatch = useCallback(
    (batchId: string) => {
      if (!courseId || batchId === activeBatchId) return;
      setActiveBatchId(courseId, batchId);
      setActiveBatchIdState(batchId);
      // The batch is baked into the query keys, so anything cached for the
      // previous batch lives under a different key and cannot be served by
      // mistake. What is NOT keyed is the node pedagogy this page holds in
      // local state, and any exercise list already in flight — hence the
      // explicit clear + invalidate.
      //
      // `youDoExercises` covers BOTH We Do assignments and You Do assessments:
      // one hook serves both tabs, differing only by its `tabType` argument.
      // Leaving it out was what let the We Do table keep showing batch 1's
      // assignments after the strip had been switched to batch 2.
      // BOTH caches. `cachedContentData` is keyed by node id alone, so leaving
      // it behind meant re-selecting a node after a batch switch replayed the
      // previous batch's material out of cache without ever hitting the server.
      setContentData({});
      setCachedContentData({});
      queryClient.invalidateQueries({ queryKey: ["course"] });
      queryClient.invalidateQueries({ queryKey: ["course-node-pedagogy"] });
      queryClient.invalidateQueries({ queryKey: ["youDoExercises"] });
    },
    [courseId, activeBatchId, queryClient],
  );

  // `getLight`, not `getById`. coursesData.ts documents getLight as built for
  // exactly this page ("would otherwise download ~95% wasted data on every
  // cold load") but the call site was never switched over. Everything this
  // response actually feeds — the I_Do/We_Do/You_Do subcategory lists,
  // resourcesType and courseName — is present and byte-identical in the light
  // projection, verified against the heavy one on three courses
  // (896,864 -> 7,507 / 116,324 -> 6,659 / 513,920 -> 11,953 bytes).
  // Its `modules` tree is read by parentsOfNode below, so a topic with no
  // skills of its own inherits its module's (every node carries its
  // testConfiguration here).
  // The heavy ["course", id] entry is deliberately left alone — reviewSubmission
  // and other pages still rely on it.
  const { data: courseStructureResponse, isFetching: isCourseStructureFetching } = useQuery({
    ...courseDataApi.getLight(courseId || ""),
    enabled: !!courseId && isBatchContextSettled,
    staleTime: COURSE_LIGHT_STALE_MS,
    gcTime: COURSE_LIGHT_GC_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  // ── Scope Poppins to this page's entire DOM subtree (including portaled
  //    modals/dropdowns rendered under document.body). The injected rule uses
  //    !important so it wins over the many inline `fontFamily: T.font` styles
  //    in the child components without us editing each one. Monospace elements
  //    (code, pre, Monaco) are intentionally excluded.
  useEffect(() => {
    if (typeof document === "undefined") return
    document.body.classList.add(poppins.variable, poppins.className, "lms-poppins-scope")
    const style = document.createElement("style")
    style.setAttribute("data-lms-poppins", "1")
    style.textContent = `
      body.lms-poppins-scope, body.lms-poppins-scope * {
        font-family: ${poppins.style.fontFamily}, 'Poppins', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif !important;
      }
      body.lms-poppins-scope pre,
      body.lms-poppins-scope code,
      body.lms-poppins-scope kbd,
      body.lms-poppins-scope samp,
      body.lms-poppins-scope .monaco-editor,
      body.lms-poppins-scope .monaco-editor *,
      body.lms-poppins-scope [data-monaco-editor],
      body.lms-poppins-scope [data-monaco-editor] * {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important;
      }
    `
    document.head.appendChild(style)
    return () => {
      document.body.classList.remove(poppins.variable, poppins.className, "lms-poppins-scope")
      style.remove()
    }
  }, [])

  // You_Do "Assessments" labels drift across courses ("Assessments",
  // "Assessment", legacy "Assesment"). The whole pipeline — Coursecontent's
  // You_Do dispatch, review submissions, marks computation, the server's
  // legacy-key lists — already speaks the legacy "assesment" key, so every
  // derived variant is canonicalized onto it before it enters state/URL/LS.
  const canonYouDoSubKey = (key: string) => (/^assess?ments?$/.test(key) ? "assesment" : key);

  const getLS = (key: string) => (typeof window !== "undefined" ? localStorage.getItem(key) || "" : "");
  const setLS = (key: string, val: string) => localStorage.setItem(key, val);
  const delLS = (key: string) => localStorage.removeItem(key);
  // ── Core state ────────────────────────────────────────────────────────────────
  const [courseData, setCourseData] = useState<CourseNode[]>([]);
  // The sidebar's tree also carries each module's "Assessment" items.
  const { data: assessmentGroups } = useAssessmentGroups(courseId);
  const sidebarCourseData = useMemo(
    () => withAssessmentNodes(courseData, assessmentGroups),
    [courseData, assessmentGroups],
  );
  // A node to reopen by id (URL / remembered): a node ticked "Assessment" in
  // Course Structure and an "Assessment" item's id open the
  // sidebar's Assessment item; every other node is the course tree's own.
  const nodeToOpen = (id: string): CourseNode | null => {
    const find = (nodes: CourseNode[]): CourseNode | null => {
      for (const n of nodes) {
        if (n.id === id) return n;
        const found = find(n.children || []);
        if (found) return found;
      }
      return null;
    };
    const raw = find(courseData);
    if (raw && !isAssessmentNode(raw.originalData, raw.type === "module")) return raw;
    return findSidebarNode(sidebarCourseData, id);
  };
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [selectedNode, setSelectedNode] = useState<CourseNode | null>(null);
  // The open Assessment item's slot (its group and its module's other slots).
  const moduleSlot = useMemo<ModuleAssessmentSlot | undefined>(() =>
    selectedNode?.type === "assessment" && selectedNode.originalData?.group
      ? { group: selectedNode.originalData.group, moduleGroups: selectedNode.originalData.moduleGroups || [selectedNode.originalData.group] }
      : undefined,
  [selectedNode]);
  const [activeTab, setActiveTab] = useState<"I_Do" | "We_Do" | "You_Do" | null>(() => getLS("lms_selected_tab") as any || null);
  const [activeSubcategory, setActiveSubcategory] = useState(() =>
    getLS("lms_selected_tab") === "You_Do"
      ? canonYouDoSubKey(getLS("lms_selected_subcategory"))
      : getLS("lms_selected_subcategory"));
  const [contentData, setContentData] = useState<Record<string, ContentData>>({});
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([]);
  const [folderNavState, setFolderNavState] = useState<Record<string, FolderNavState>>({});
  const [sidebarWidth, setSidebarWidth] = useState(280);
  const [isResizing, setIsResizing] = useState(false);
  // Below lg (phones / tablets) the syllabus starts as the 56px icon rail and
  // opens as an overlay drawer instead of squeezing the workspace.
  const [isNarrowViewport, setIsNarrowViewport] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isRestoringFromAnalytics, setIsRestoringFromAnalytics] = useState(false);
  const [currentPPTFileId, setCurrentPPTFileId] = useState("");
  const [currentVideoFileId, setCurrentVideoFileId] = useState("");
  const [currentPDFFileId, setCurrentPDFFileId] = useState("");

  const [showNotionModal, setShowNotionModal] = useState(false);
  /** "Add URL" or "Upload reference" is open. */
  const [addWindow, setAddWindow] = useState<"url" | "reference" | null>(null);
  const [isButtonLoading, setIsButtonLoading] = useState(false);
  // Menu "Hide from students" / "Show to students" waiting for its Yes / No
  const [visibilityTarget, setVisibilityTarget] = useState<VisibilityRequest | null>(null);
  const [isSavingVisibility, setIsSavingVisibility] = useState(false);
  const [folderTags, setFolderTags] = useState<Tag[]>([]);
  const [tagColor, setTagColor] = useState("");
  const [currentTag, setCurrentTag] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [updateFileId, setUpdateFileId] = useState<string | null>(null);
  const [updateTabType, setUpdateTabType] = useState<"I_Do" | "We_Do" | "You_Do">("I_Do");
  const [updateSubcategory, setUpdateSubcategory] = useState("");
  const [showFileUploadModal, setShowFileUploadModal] = useState(false);
  const [uploadGroupId, setUploadGroupId] = useState<string | undefined>(undefined);
  // The display name of the group being targeted by "Add files to this group".
  // Used by the modal to render the group as the current parent in the breadcrumb
  // AND to stamp the same groupName on every newly-uploaded file so the client's
  // grouping logic (Coursecontent.tsx → fileGroupMap) shows the file inside the
  // correct group accordion after refresh.
  const [uploadGroupName, setUploadGroupName] = useState<string | undefined>(undefined);

  // ── Edit / Update mode state for FileUploadModal ───────────────────────────
  const [uploadModalEditMode, setUploadModalEditMode] = useState(false);
  const [uploadModalInitialName, setUploadModalInitialName] = useState<string | undefined>(undefined);
  const [uploadModalInitialDesc, setUploadModalInitialDesc] = useState<string | undefined>(undefined);
  const [uploadModalInitialShow, setUploadModalInitialShow] = useState<boolean | undefined>(undefined);
  const [uploadModalInitialDl, setUploadModalInitialDl] = useState<boolean | undefined>(undefined);
  /** The address of the link being edited; undefined: it isn't a link. */
  const [uploadModalLinkUrl, setUploadModalLinkUrl] = useState<string | undefined>(undefined);
  // ── Edit-mode seed data for FileUploadModal ─────────────────────────────────
  // Pre-existing files / folders that already live on the server for the resource
  // being edited. The modal renders these as rows with the "saved" pill so the
  // user can see what's currently attached and delete individual items.
  const [uploadModalInitialFiles, setUploadModalInitialFiles] = useState<Array<{ name: string; size?: string | number; path?: string[]; link?: boolean }> | undefined>(undefined);
  const [uploadModalInitialFolders, setUploadModalInitialFolders] = useState<Array<{ name: string; path: string[] }> | undefined>(undefined);
  // When editing a folder, this overrides the modal's `currentFolderPath` so
  // newly-added files land INSIDE the folder being edited, not at activity root.
  const [uploadModalForcedPath, setUploadModalForcedPath] = useState<string[] | undefined>(undefined);
  // Pending deletions accumulated when the user clicks the X on existing rows.
  // Processed in `handleFileUploadModalSubmit` on Save Changes; discarded on
  // Cancel / close. Kept in a ref to dodge stale-closure issues inside async submit.
  const editPendingDeletionsRef = useRef<Array<{ name: string; path: string[]; fileId?: string }>>([]);
  // Parallel queue for FOLDER deletions. The server's deleteFolder cascades so
  // we only queue the folder itself — its nested files don't need to be queued
  // individually (the modal still removes them from local state for UX).
  const editPendingFolderDeletionsRef = useRef<Array<{ name: string; path: string[] }>>([]);
  // Map of "<name>::<path>" → fileId for existing files, used to resolve which
  // server-side file corresponds to a row the user just removed in the modal.
  const editExistingFileIdMapRef = useRef<Record<string, string>>({});
  // Map of virtual-folder pathKey → array of fileIds to cascade-delete when
  // that virtual folder is removed in the edit modal. Sub-groups appear as
  // virtual folders in the edit modal but don't exist as real folders on the
  // server, so their deletion must be expressed as individual file deletions.
  const editSubGroupCascadeRef = useRef<Map<string, string[]>>(new Map());

  const clearUploadModalEditState = () => {
    setUploadModalEditMode(false);
    setUploadModalInitialName(undefined);
    setUploadModalInitialDesc(undefined);
    setUploadModalInitialShow(undefined);
    setUploadModalInitialDl(undefined);
    setUploadModalLinkUrl(undefined);
    setUploadModalInitialFiles(undefined);
    setUploadModalInitialFolders(undefined);
    setUploadModalForcedPath(undefined);
    editPendingDeletionsRef.current = [];
    editPendingFolderDeletionsRef.current = [];
    editExistingFileIdMapRef.current = {};
    editSubGroupCascadeRef.current = new Map();
  };
  const [showCreateFolderModal, setShowCreateFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [editingFolder, setEditingFolder] = useState<FolderItem | null>(null);
  const [editFolderName, setEditFolderName] = useState("");
  // ── Folder Builder state ────────────────────────────────────────────────────
  const [showFolderBuilderModal, setShowFolderBuilderModal] = useState(false);
  const [showFolderUnsavedWarning, setShowFolderUnsavedWarning] = useState(false);
  const [virtualFolders, setVirtualFolders] = useState<VirtualFolderItem[]>([]);
  const [folderBuilderUploading, setFolderBuilderUploading] = useState(false);
  const [folderBuilderProgress, setFolderBuilderProgress] = useState<Record<string, number>>({});
  const [activeDropFolderId, setActiveDropFolderId] = useState<string | null>(null);
  const folderFileInputRef = useRef<HTMLInputElement>(null);
  const [expandedSection, setExpandedSection] = useState<string | null>("folderName");
  // ── Folder Builder navigation (internal breadcrumb within the modal) ─────────
  // Each nav entry may be:
  //   • a virtual folder the user has added this session (has virtualId)
  //   • an existing folder the user has navigated into (has existingPath)
  //   • a synthetic group anchor (e.g. "muthu") — kind: "group", non-clickable
  type FbNavEntry = {
    id: string;            // unique id for this entry (key)
    name: string;          // display name
    kind?: "virtual" | "existing" | "group";
    existingPath?: string[]; // folder names from the window's top level down
    groupId?: string;        // present for "group" entries
  };
  const [fbNavPath, setFbNavPath] = useState<FbNavEntry[]>([]);
  const [fbRootFiles, setFbRootFiles] = useState<VirtualFolderFile[]>([]);

  // Virtual additions keyed by their parent path (the existing-folder path the
  // user is currently navigated into). Lets the user add new folders / files
  // inside an existing folder without losing the work when they navigate
  // back out. Key shape:
  //   ""               → activity root (mirror of virtualFolders + fbRootFiles)
  //   "sem I"          → inside existing folder "sem I"
  //   "muthu⏎sem I"    → inside existing folder "sem I" that lives in group "muthu"
  // The "muthu⏎" prefix disambiguates group-scoped folders from raw activity-root
  // folders with the same name (rare but possible). For non-group paths the key
  // is just the segments joined by "/". The mark is a line break because a name
  // can't have one: with "#", what was added inside "C# Basics" was read as
  // group "C", folder " Basics", and could not be saved.
  const FB_GROUP_MARK = "\n";
  type FbAdditions = { folders: VirtualFolderItem[]; files: VirtualFolderFile[] };
  const [fbVirtualByPath, setFbVirtualByPath] = useState<Record<string, FbAdditions>>({});
  const [accessLevel, setAccessLevel] = useState("private");
  const [hideStudentSettings, setHideStudentSettings] = useState<Record<string, boolean>>({});
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ type: "folder" | "file"; item: any; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showPDFViewer, setShowPDFViewer] = useState(false);
  const [currentPDFUrl, setCurrentPDFUrl] = useState("");
  const [currentPDFName, setCurrentPDFName] = useState("");
  const [showVideoViewer, setShowVideoViewer] = useState(false);
  const [currentVideoUrl, setCurrentVideoUrl] = useState("");
  const [currentVideoName, setCurrentVideoName] = useState("");
  const [currentVideoResolutions, setCurrentVideoResolutions] = useState<string[]>([]);
  const [currentVideoFileUrlMap, setCurrentVideoFileUrlMap] = useState<Record<string, string>>({});
  const [videoPlaylist, setVideoPlaylist] = useState<VideoItem[]>([]);
  const [currentVideoIndex, setCurrentVideoIndex] = useState(0);
  const [showZipViewer, setShowZipViewer] = useState(false);
  const [currentZipUrl, setCurrentZipUrl] = useState("");
  const [currentZipName, setCurrentZipName] = useState("");
  const [currentZipFileId, setCurrentZipFileId] = useState("");
  const [showPPTViewer, setShowPPTViewer] = useState(false);
  const [currentPPTUrl, setCurrentPPTUrl] = useState("");
  const [currentPPTName, setCurrentPPTName] = useState("");
  const router = useRouter() // add this if not present
  // Courses list vs Course Structure — see useParentSection.
  const parentSection = useParentSection()
  const [showUserMenu, setShowUserMenu] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const userRef = useRef<HTMLDivElement>(null)
  const hasInitialized = useRef(false);
  const isFetchingRef = useRef<string | null>(null);
  const lastFetchedDataRef = useRef<string>("");
  const initialDataLoadedRef = useRef(false);
  // One-shot guard for the URL deep-link restore effect below — see the
  // comment inside it. Without this, every courseData rebuild re-selected the
  // pedagogy-less light node named by `?nodeId=` and wiped page rows.
  const urlRestoreDoneRef = useRef(false);
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [isNodeSelected, setIsNodeSelected] = useState(false);
  const [isSidebarLoading, setIsSidebarLoading] = useState(true);
  const [cachedContentData, setCachedContentData] = useState<Record<string, ContentData>>({});
  const [loadingNodes, setLoadingNodes] = useState<Set<string>>(new Set());
  // Add these state variables with your other state declarations
  const [isContentLoading, setIsContentLoading] = useState(false);
  // First full load of a node: the id whose content AND active-section list
  // are still being warmed. While set, the central pane keeps the ONE ring
  // loader up, so the page opens once — with its data — instead of
  // loader → page → second section loader.
  const [nodeWarmupId, setNodeWarmupId] = useState<string | null>(null);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);

  // Safety timeout — if a content fetch stalls (server down, network hang,
  // uncaught error before finally runs), the loader used to sit on screen
  // forever. Force-clear after 15s so the trainer falls through to whatever
  // content is available (or CourseContent's own empty state) and isn't
  // trapped in an eternal spinner.
  useEffect(() => {
    if (!isContentLoading) return;
    const t = setTimeout(() => setIsContentLoading(false), 15000);
    return () => clearTimeout(t);
  }, [isContentLoading]);

  // Add these state variables in DynamicLMSCoordinator component
  const [showWordViewer, setShowWordViewer] = useState(false);
  const [currentWordUrl, setCurrentWordUrl] = useState("");
  const [currentWordName, setCurrentWordName] = useState("");
  const [currentWordFileId, setCurrentWordFileId] = useState("");
  const [showTxtViewer, setShowTxtViewer] = useState(false);
  const [currentTxtUrl, setCurrentTxtUrl] = useState("");
  const [currentTxtName, setCurrentTxtName] = useState("");
  const [currentTxtFileId, setCurrentTxtFileId] = useState("");
  const [showImageViewer, setShowImageViewer] = useState(false);
  const [currentImageUrl, setCurrentImageUrl] = useState("");
  const [currentImageName, setCurrentImageName] = useState("");
  const [currentImageFileId, setCurrentImageFileId] = useState("");
  const [imagePlaylist, setImagePlaylist] = useState<Array<{ id: string; title: string; fileUrl: string }>>([]);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const subcategories = useMemo(() => {
    if (!courseStructureResponse?.data) return { I_Do: [], We_Do: [], You_Do: [] };
    const d = courseStructureResponse.data;
    return {
      I_Do: d.I_Do.map((item: string) => ({ key: item.toLowerCase().replace(/\s+/g, "_"), label: item, icon: <Brain size={14} />, component: null })),
      We_Do: d.We_Do.map((item: string) => ({ key: item.toLowerCase().replace(/\s+/g, "_"), label: item, icon: <Users size={14} />, component: item.toLowerCase().replace(/\s+/g, "_") === "project_development" ? "Practical" : null })),
      You_Do: d.You_Do.map((item: string) => ({ key: canonYouDoSubKey(item.toLowerCase().replace(/\s+/g, "_")), label: item, icon: <HelpCircle size={14} />, component: null })),
    };
  }, [courseStructureResponse]);

  const fileTypes: FileTypeConfig[] = useMemo(() => {
    // Structural tools — not part of the resource catalog, so always available.
    const staticFileTypes: FileTypeConfig[] = [
      { key: "folder", label: "New Folder", icon: <FolderPlus size={22} />, color: T.orange, tooltip: "Create a new folder" },
      { key: "page_creation", label: "Page Builder", icon: <FilePlus2 size={22} />, color: T.orange, tooltip: "Build rich content pages with editable blocks" },
      { key: "reference", label: "REFERENCE", icon: <BookOpen size={22} />, color: "#8b5cf6", tooltip: "Upload reference materials", accept: "*" },
    ];

    // The resource catalog, in the same order the Super Admin's Resource
    // Management lists it. A type only appears here if the course enabled it,
    // and a course can only enable what the institution was granted — so this
    // list is Super Admin → course setup → upload page, end to end.
    const CATALOG: (FileTypeConfig & { configKey: string })[] = [
      { configKey: "video", key: "video", label: "Video", icon: <Video size={22} />, color: "#3b82f6", tooltip: "Upload video files", accept: "video/*,.mp4,.avi,.mov,.mkv" },
      { configKey: "ppt", key: "ppt", label: "PPT", icon: <FileText size={22} />, color: "#f97316", tooltip: "Upload PowerPoint files", accept: ".ppt,.pptx" },
      { configKey: "pdf", key: "pdf", label: "PDF", icon: <FileText size={22} />, color: "#ef4444", tooltip: "Upload PDF documents", accept: ".pdf" },
      { configKey: "word", key: "word", label: "Word", icon: <FileText size={22} />, color: "#2B579A", tooltip: "Upload Word documents", accept: ".doc,.docx,.odt,.rtf" },
      { configKey: "image", key: "image", label: "Image", icon: <ImageIcon size={22} />, color: "#10b981", tooltip: "Upload image files", accept: "image/*,.png,.jpg,.jpeg,.gif,.webp,.svg" },
      { configKey: "zip", key: "zip", label: "ZIP File", icon: <FileArchive size={22} />, color: "#a855f7", tooltip: "Upload ZIP archives", accept: ".zip,.rar,.7z,.tar,.gz" },
      { configKey: "url", key: "url", label: "URL", icon: <Link2 size={22} />, color: "#10b981", tooltip: "Add external URLs", accept: "url" },
      // Notes / AI are "Student Used Feature" items — not offered in the "Add a
      // new resource" picker, but kept here so icon/accept lookups and the
      // content filter dropdown still resolve them once something's been uploaded.
      { configKey: "notes", key: "notes", label: "Notes", icon: <StickyNote size={22} />, color: "#84cc16", tooltip: "Upload downloadable study notes", accept: ".pdf,.doc,.docx,.txt" },
      { configKey: "ai", key: "ai", label: "AI", icon: <Bot size={22} />, color: "#6366f1", tooltip: "AI-generated content", accept: "*" },
    ];

    const rt = courseStructureResponse?.data?.resourcesType;
    const iDoResources =
      rt && typeof rt === "object" && !Array.isArray(rt) && "iDo" in rt
        ? (rt as any).iDo
        : null;

    // No saved config at all (legacy course) → fall back to the catalog rather
    // than showing the user an upload bar with nothing but folder/reference.
    const dynamicFileTypes = iDoResources
      ? CATALOG.filter((t) => iDoResources[t.configKey]?.enabled === true)
      : CATALOG;

    return [...staticFileTypes, ...dynamicFileTypes.map(({ configKey, ...t }) => t)];
  }, [courseStructureResponse]);

  // The subset of `fileTypes` that represents an actual uploadable file format,
  // handed to FileUploadModal so its accepted-type chips, browse filter and
  // drag & drop validation all follow the course's Resource Type config.
  // Excludes the structural entries (folder / page / reference), URL (not a
  // file), and the Notes / AI student features — none of them describe a format
  // the drop zone should accept on its own.
  const uploadableTypeKeys = useMemo(
    () => fileTypes.map((t) => t.key).filter((k) => UPLOADABLE_TYPE_KEYS.includes(k)),
    [fileTypes]
  );

  // Course Setup's per-type "Max file size", in MB. Each type carries its own
  // ceiling (PPT 2 MB, PDF 3 MB …), so this is a map rather than one number.
  // A type with no saved maxSize stays unlimited.
  const uploadMaxSizeByType = useMemo(() => {
    const rt = courseStructureResponse?.data?.resourcesType;
    const iDo =
      rt && typeof rt === "object" && !Array.isArray(rt) && "iDo" in rt ? (rt as any).iDo : null;
    if (!iDo) return {};
    return UPLOADABLE_TYPE_KEYS.reduce<Record<string, number | undefined>>((acc, key) => {
      const size = Number(iDo[key]?.maxSize);
      if (Number.isFinite(size) && size > 0) acc[key] = size;
      return acc;
    }, {});
  }, [courseStructureResponse]);

  /**
   * The AI Chat / AI Summary / Notes switches Course Setup stores per resource
   * type (`resourcesType.iDo.<type>.aiChat` etc.). Staff viewers show the same
   * buttons students do, so they read the same switches — otherwise staff would
   * be looking at a feature their students can't see.
   *
   * Defaults to off: a course with no saved config has enabled nothing.
   */
  const viewerFeaturesFor = useCallback((type: string) => {
    const rt = courseStructureResponse?.data?.resourcesType;
    const iDo =
      rt && typeof rt === "object" && !Array.isArray(rt) && "iDo" in rt ? (rt as any).iDo : null;
    const cfg = iDo?.[type];
    return {
      aiChatEnabled: !!cfg?.aiChat,
      aiSummaryEnabled: !!cfg?.aiSummary,
      notesEnabled: !!cfg?.notes,
    };
  }, [courseStructureResponse]);

  // The same rules the Upload Files modal applies, for the page's own two file
  // entry points: the Folder Builder drop zone and the per-type upload modal.
  // Without this a blocked format or an oversized file could still get in
  // through those routes. No fallback needed — `fileTypes` already widens to
  // the full catalog for a legacy course, so an empty list here genuinely
  // means "nothing enabled".
  const uploadFileRules = useMemo(
    () => buildAllowedRules(uploadableTypeKeys, uploadMaxSizeByType),
    [uploadableTypeKeys, uploadMaxSizeByType]
  );


  // Add this state
  const [configuredLanguages, setConfiguredLanguages] = useState<{
    coreProgram: string[];
    frontend: string[];
    database: string[];
  }>({
    coreProgram: [],
    frontend: [],
    database: []
  });

  // The node's parents, nearest first (topic → sub-module → module), read off
  // the light course tree - every node there carries its testConfiguration.
  const parentsOfNode = useCallback((nodeId: string): any[] => {
    const modules: any[] = courseStructureResponse?.data?.modules || [];
    const walk = (node: any, path: any[]): any[] | null => {
      if (String(node?._id) === nodeId) return path;
      const children = [...(node?.subModules || []), ...(node?.topics || []), ...(node?.subTopics || [])];
      for (const child of children) {
        const found = walk(child, [node, ...path]);
        if (found) return found;
      }
      return null;
    };
    for (const module of modules) {
      const found = walk(module, []);
      if (found) return found;
    }
    return [];
  }, [courseStructureResponse]);

  // Skill set for the selected node: its own testConfiguration (flat format).
  // A node with no skills of its own takes its nearest parent's, so skills set
  // on a module in Course Structure apply to its topics until a topic is given
  // skills of its own.
  useEffect(() => {
    if (!selectedNode) {
      setConfiguredLanguages({ coreProgram: [], frontend: [], database: [] });
      return;
    }
    const hasSkills = (tc: any) =>
      !!tc && [tc.coreProgram, tc.frontend, tc.database].some(list => Array.isArray(list) && list.some(Boolean));
    const own = selectedNode.originalData?.testConfiguration;
    const tc = hasSkills(own)
      ? own
      : parentsOfNode(selectedNode.id).find(parent => hasSkills(parent?.testConfiguration))?.testConfiguration;
    setConfiguredLanguages({
      coreProgram: (tc?.coreProgram ?? []).filter(Boolean),
      frontend: (tc?.frontend ?? []).filter(Boolean),
      database: (tc?.database ?? []).filter(Boolean),
    });
  }, [selectedNode, parentsOfNode]);
  const setActiveTabPersistent = (tab: "I_Do" | "We_Do" | "You_Do" | null) => { setActiveTab(tab); if (tab) setLS("lms_selected_tab", tab); else delLS("lms_selected_tab"); };
  const setActiveSubcategoryPersistent = (sub: string) => { setActiveSubcategory(sub); setLS("lms_selected_subcategory", sub); };
  const setSelectedNodePersistent = (node: CourseNode | null) => {
    setSelectedNode(node);
    if (node) { setLS("lms_selected_node_id", node.id); setLS("lms_selected_node_name", node.name); delLS("lms_restore_node_id"); }
    else { delLS("lms_selected_node_id"); delLS("lms_selected_node_name"); }
  };

  const getCurrentNavKey = () => `${activeTab}-${activeSubcategory}`;
  const getCurrentNavState = useCallback((): FolderNavState => folderNavState[getCurrentNavKey()] || { currentFolderPath: [], currentFolderId: null }, [activeTab, activeSubcategory, folderNavState]);
  const updateNavState = (updates: Partial<FolderNavState>) => { const key = getCurrentNavKey(); setFolderNavState((prev) => ({ ...prev, [key]: { ...getCurrentNavState(), ...updates } })); };

  const findPathToNode = useCallback((nodes: CourseNode[], targetId: string, path: string[] = []): string[] | null => {
    for (const node of nodes) {
      if (node.id === targetId) return path;
      if (node.children?.length) { const found = findPathToNode(node.children, targetId, [...path, node.id]); if (found) return found; }
    }
    return null;
  }, []);

  const getCurrentFolderContents = useCallback(() => {
    if (!selectedNode || !activeTab) return { folders: [] as FolderItem[], files: [] as UploadedFile[] };
    const navState = getCurrentNavState();
    const tabData = contentData[selectedNode.id]?.[activeTab] || {};
    const subcatData = tabData[activeSubcategory] || [];
    if (!navState.currentFolderId) {
      return { folders: subcatData.filter((i): i is FolderItem => isFolderItem(i) && !i.parentId), files: subcatData.filter((i): i is UploadedFile => isUploadedFile(i) && !i.folderId) };
    }
    const findContents = (items: FolderItem[], id: string): { folders: FolderItem[]; files: UploadedFile[] } => {
      for (const f of items) { if (f.id === id) return { folders: f.subfolders || [], files: f.files || [] }; const res = findContents(f.subfolders || [], id); if (res.folders.length || res.files.length) return res; }
      return { folders: [], files: [] };
    };
    const rootFolders = subcatData.filter((i): i is FolderItem => isFolderItem(i) && !i.parentId);
    return findContents(rootFolders, navState.currentFolderId);
  }, [selectedNode, activeTab, activeSubcategory, contentData, getCurrentNavState]);

  // Locate a folder anywhere in the tree (root or nested).
  const findFolderInTree = useCallback((items: FolderItem[], id: string): FolderItem | null => {
    for (const f of items) {
      if (f.id === id) return f;
      const inner = findFolderInTree(f.subfolders || [], id);
      if (inner) return inner;
    }
    return null;
  }, []);

  // Recursive file count for a folder — counts files at every depth,
  // does NOT count sub-folders as items.
  const getFolderItemCount = useCallback((folderId: string): number => {
    if (!selectedNode || !activeTab) return 0;
    const tabData = contentData[selectedNode.id]?.[activeTab] || {};
    const roots = (tabData[activeSubcategory] || []).filter(
      (i): i is FolderItem => isFolderItem(i) && !i.parentId,
    );
    const target = findFolderInTree(roots, folderId);
    if (!target) return 0;
    const countFiles = (folder: FolderItem): number => {
      const direct = folder.files?.length || 0;
      const nested = (folder.subfolders || []).reduce((s, sf) => s + countFiles(sf), 0);
      return direct + nested;
    };
    return countFiles(target);
  }, [selectedNode, activeTab, activeSubcategory, contentData, findFolderInTree]);

  // Recursive size (bytes) for a folder — sums every file size at every depth.
  const getFolderTotalSize = useCallback((folderId: string): number => {
    if (!selectedNode || !activeTab) return 0;
    const tabData = contentData[selectedNode.id]?.[activeTab] || {};
    const roots = (tabData[activeSubcategory] || []).filter(
      (i): i is FolderItem => isFolderItem(i) && !i.parentId,
    );
    const target = findFolderInTree(roots, folderId);
    if (!target) return 0;
    const sumSize = (folder: FolderItem): number => {
      const direct = (folder.files || []).reduce(
        (s, f) => s + (Number(f.size) || 0),
        0,
      );
      const nested = (folder.subfolders || []).reduce((s, sf) => s + sumSize(sf), 0);
      return direct + nested;
    };
    return sumSize(target);
  }, [selectedNode, activeTab, activeSubcategory, contentData, findFolderInTree]);
  const processNodeContent = useCallback(async (node: CourseNode): Promise<ContentData> => {
    const data = node.originalData;
    if (!data?.pedagogy) return { I_Do: {}, We_Do: {}, You_Do: {} };
    const normalizeDate = (value: any): string => {
      if (!value) return "";
      const raw = typeof value === "object" && value.$date ? value.$date : value;
      const ms = new Date(raw).getTime();
      return Number.isNaN(ms) ? "" : new Date(ms).toISOString();
    };

    const processPedagogy = (backendTab: "I_Do" | "We_Do" | "You_Do", frontendTab: "I_Do" | "We_Do" | "You_Do"): SubcategoryData => {
      const section = data.pedagogy[backendTab];
      if (!section) return {};

      const result: SubcategoryData = {};

      Object.keys(section).forEach((subcatKey) => {
        const subcatData = section[subcatKey];
        if (!subcatData) return;

        const frontendKey = subcatKey.toLowerCase().replace(/\s+/g, "_");
        const items: (FolderItem | UploadedFile)[] = [];

        // Process folders
        if (subcatData.folders && Array.isArray(subcatData.folders)) {
          const processFolders = (foldersArr: any[], parentId: string | null = null, pathArr: string[] = []): FolderItem[] => {
            const foldersOut: FolderItem[] = [];

            (foldersArr || []).forEach((folder) => {
              if (!folder || !folder.name) return;

              const fid = folder._id;
              if (!fid) return;

              const folderPath = [...pathArr, folder.name];

              const folderFiles: UploadedFile[] = (folder.files || []).map((file: any) => {
                if (!file) return null;
                const fileId = file._id;
                if (!fileId) return null;

                const url = typeof file.fileUrl === "string" ? file.fileUrl : file.fileUrl?.base || "";
                const rawMap: Record<string, string> = typeof file.fileUrl === "object" && file.fileUrl !== null ? file.fileUrl : {};
                const resNames: string[] = file.availableResolutions?.length ? file.availableResolutions : Object.keys(rawMap).filter(k => rawMap[k]);

                return {
                  id: fileId,
                  name: file.fileName || "Unnamed",
                  type: file.fileType || "unknown",
                  size: typeof file.size === "string" ? parseInt(file.size) : (file.size || 0),
                  url: url,
                  uploadedAt: normalizeDate(file.uploadedAt) || normalizeDate(file.updatedAt) || normalizeDate(file.createdAt),
                  subcategory: subcatKey,
                  folderId: fid,
                  folderPath: folderPath.join("/"),
                  tags: file.tags?.map((t: any) => ({
                    tagName: t.tagName || t.name || "",
                    tagColor: t.tagColor || t.color || "#FB923C"
                  })) || [],
                  fileSettings: file.fileSettings ? {
                    showToStudents: String(file.fileSettings.showToStudents ?? true) !== "false",
                    allowDownload: file.fileSettings.allowDownload ?? true
                  } : undefined,
                  availableResolutions: resNames,
                  fileUrlMap: rawMap,
                  description: file.fileDescription || file.description || "",
                  isReference: file.fileType === "reference" || file.isReference === true,
                  isVideo: file.fileType?.includes("video") || false,
                  groupId: file.groupId || undefined,
                  groupName: file.groupName || undefined,
                  parentGroupId: file.parentGroupId || undefined,
                };
              }).filter(Boolean) as UploadedFile[];

              const subfolders = processFolders(folder.subfolders || [], fid, folderPath);

              const folderItem: FolderItem = {
                id: fid,
                name: folder.name,
                type: "folder",
                parentId: parentId,
                parentGroupId: folder.parentGroupId || undefined,
                groupName: folder.groupName || undefined,
                groupDescription: folder.groupDescription || undefined,
                children: [...subfolders, ...folderFiles],
                tabType: frontendTab,
                subcategory: subcatKey,
                files: folderFiles,
                subfolders: subfolders,
                folderPath: folderPath.join("/"),
                tags: folder.tags || [],
                // Hide / Show to students (folder menu's first item)
                fileSettings: { showToStudents: String(folder.fileSettings?.showToStudents ?? true) !== "false" },
                uploadedAt: normalizeDate(folder.uploadedAt),
                createdAt: normalizeDate(folder.createdAt),
                updatedAt: normalizeDate(folder.updatedAt),
              };

              foldersOut.push(folderItem);
              items.push(folderItem, ...folderFiles);
            });

            return foldersOut;
          };

          processFolders(subcatData.folders || []);
        }

        // Process root-level files
        if (subcatData.files && Array.isArray(subcatData.files)) {
          const rootFiles: UploadedFile[] = subcatData.files.map((file: any) => {
            if (!file) return null;
            const fileId = file._id;
            if (!fileId) return null;

            let fileType = file.fileType || "unknown";
            let fileUrl = typeof file.fileUrl === "string" ? file.fileUrl : file.fileUrl?.base || "";

            if (fileType?.includes("url") || fileType?.includes("link")) {
              fileType = "url/link";
            }

            const rawFileUrlMap: Record<string, string> = typeof file.fileUrl === "object" && file.fileUrl !== null ? file.fileUrl : {};
            const resolvedResolutions: string[] = file.availableResolutions?.length
              ? file.availableResolutions
              : Object.keys(rawFileUrlMap).filter(k => rawFileUrlMap[k]);

            return {
              id: fileId,
              name: file.fileName || "Unnamed",
              type: fileType,
              size: typeof file.size === "string" ? parseInt(file.size) : (file.size || 0),
              url: fileUrl,
              uploadedAt: normalizeDate(file.uploadedAt) || normalizeDate(file.updatedAt) || normalizeDate(file.createdAt),
              subcategory: subcatKey,
              folderId: null,
              tags: file.tags?.map((t: any) => ({
                tagName: t.tagName || "",
                tagColor: t.tagColor || "#FB923C"
              })) || [],
              fileSettings: file.fileSettings ? {
                showToStudents: String(file.fileSettings.showToStudents ?? true) !== "false",
                allowDownload: file.fileSettings.allowDownload ?? true
              } : undefined,
              availableResolutions: resolvedResolutions,
              fileUrlMap: rawFileUrlMap,
              description: file.fileDescription || file.description || "",
              isReference: fileType === "reference" || file.isReference === true,
              isVideo: fileType?.includes("video") || false,
              groupId: file.groupId || undefined,
              groupName: file.groupName || undefined,
              parentGroupId: file.parentGroupId || undefined,
            };
          }).filter(Boolean) as UploadedFile[];

          items.push(...rootFiles);
        }

        // Process pages
        if (subcatData.pages && Array.isArray(subcatData.pages)) {
          const pagesMap = new Map();

          subcatData.pages.forEach((page: any) => {
            if (!page || !page._id) return;
            if (!pagesMap.has(page._id)) {
              pagesMap.set(page._id, page);
            }
          });

          const pagesAsFiles: UploadedFile[] = Array.from(pagesMap.values()).map((page: any): any => ({
            id: page._id,
            name: page.title || "Untitled Page",
            type: "page",
            size: 0,
            url: "",
            uploadedAt: normalizeDate(page.updatedAt) || normalizeDate(page.createdAt),
            subcategory: subcatKey,
            folderId: null,
            tags: [],
            // Group context — group-bound pages carry groupId/groupName on the
            // record (see server createPage); without forwarding them here the
            // fallback render in Coursecontent shows the page standalone
            // instead of inside its group row.
            groupId: page.groupId || undefined,
            groupName: page.groupName || undefined,
            _combinedCode: page.combinedCode || "",
            _pageCount: page.pageCount || 1,
            _blocks: page.blocks || [],
            // Hide / Show to students (page menu's first item)
            fileSettings: page.fileSettings,
          }));

          items.push(...pagesAsFiles);
        }

        result[frontendKey] = items;
      });

      return result;
    };

    return {
      I_Do: processPedagogy("I_Do", "I_Do"),
      We_Do: processPedagogy("We_Do", "We_Do"),
      You_Do: processPedagogy("You_Do", "You_Do")
    };
  }, []);

// In DynamicLMSCoordinator, update the refreshContentData function:
const refreshContentData = useCallback(async (node: CourseNode, backendData?: any) => {
  const data = backendData || node.originalData;
  if (!data?.pedagogy) return;

  // Process and cache the content
  const processedContent = await processNodeContent(node);

  // Update both caches
  setCachedContentData((prev) => ({ ...prev, [node.id]: processedContent }));
  setContentData((prev) => ({ ...prev, [node.id]: processedContent }));
  
  // Force a re-render by creating a new reference
  // This ensures CourseContent detects the change
  setContentData(prev => {
    const newContent = { ...prev, [node.id]: processedContent };
    return newContent;
  });

  // Collect all folders for navigation
  const allFolders: FolderItem[] = [];
  const collectFolders = (items: (FolderItem | UploadedFile)[]) => {
    items.forEach((i) => {
      if (isFolderItem(i)) {
        allFolders.push(i);
        collectFolders(i.children || []);
      }
    });
  };

  Object.values(processedContent).forEach((tabData) => {
    Object.values(tabData).forEach(collectFolders);
  });

  setFolders(allFolders);
  setInitialLoadComplete(true);
  setIsInitialLoad(false);
}, [processNodeContent]);

  // ── The course payload, through React Query ─────────────────────────────────
  //
  // Both refresh paths below pull the WHOLE course from the same endpoint, so
  // clicking through six nodes used to mean six full downloads of the same
  // document and a spinner each time. They now share one React Query entry
  // keyed by course + batch:
  //
  //   • node selection asks for it normally → a hit inside `staleTime` returns
  //     instantly with no request at all, which is what removes the reload when
  //     moving between nodes and between I Do / We Do / You Do;
  //   • anything that CHANGED the data (upload, delete, folder edit, batch
  //     switch) asks with `fresh`, which drops the entry first so the next read
  //     is a real fetch rather than the copy from before the change.
  //
  // The batch is part of the key: batch 1 and batch 2 are different documents
  // from this endpoint, and sharing one entry would serve the wrong one.
  // The two reads that replace the old whole-course `loadCourseData`.
  //
  // That function fetched the ENTIRE course (every node's pedagogy) for two
  // jobs its callers do together: read ONE node's content, and rebuild the
  // sidebar when the structure changed. coursesData.ts already ships a
  // purpose-built endpoint for each — this is the split it describes.
  //
  //   • loadNodePedagogy — the selected node's pedagogy/testConfiguration,
  //     a few KB instead of ~900 KB.
  //   • loadCourseLight  — the tree skeleton, same entry the page already
  //     reads at mount, so it is normally a cache hit costing nothing.
  //
  // Both keep the old `fresh` contract -- the next read is a real fetch, used
  // after an upload / delete / batch switch -- but spell it with staleTime 0
  // rather than removeQueries. Dropping the entry ALSO aborted whatever fetch
  // was already in flight for that key, so a plain overlap (the node-click read
  // and the batch-settle re-read landing together) rejected the first caller
  // with CancelledError. staleTime 0 forces the network read and dedupes
  // against an in-flight one instead of killing it, so both callers get data.
  // The batch is part of both keys (getActiveBatchId is baked into them by
  // coursesData.ts), so batch 1 and batch 2 never share an entry.

  // getNodePedagogy has no notion of the course root. The old code had the
  // same hole — `findInFresh` only walked modules/submodules/topics/subtopics,
  // so a selected course node fell through to refreshContentData. Returning
  // null here reproduces that exactly.
  const nodePedagogyType = (
    t: CourseNode["type"],
  ): "module" | "submodule" | "topic" | "subtopic" | null =>
    t === "module" || t === "submodule" || t === "topic" || t === "subtopic" ? t : null;

  const loadNodePedagogy = useCallback(
    async (node: CourseNode, opts?: { fresh?: boolean }): Promise<any | null> => {
      const type = nodePedagogyType(node.type);
      if (!type) return null;
      const spec = courseDataApi.getNodePedagogy(type, node.id);
      const res = await queryClient.fetchQuery({
        ...spec,
        staleTime: opts?.fresh ? 0 : NODE_PEDAGOGY_STALE_MS,
        gcTime: NODE_PEDAGOGY_GC_MS,
      });
      return res?.data ?? null;
    },
    [queryClient],
  );

  const loadCourseLight = useCallback(
    async (opts?: { fresh?: boolean }): Promise<any> => {
      const spec = courseDataApi.getLight(courseId || "");
      return queryClient.fetchQuery({
        ...spec,
        staleTime: opts?.fresh ? 0 : COURSE_LIGHT_STALE_MS,
        gcTime: COURSE_LIGHT_GC_MS,
      });
    },
    [courseId, queryClient],
  );

  const fetchAndRefresh = useCallback(async (node: CourseNode) => {
    // The batch belongs in the key. Keyed by node alone, a read still in flight
    // for the batch the user just left blocked the read for the batch they just
    // picked — the switch silently did nothing and the list stayed empty.
    const startedForBatch = getActiveBatchId();
    const fetchKey = `${node.id}:${startedForBatch}`;
    if (isFetchingRef.current === fetchKey) return;
    isFetchingRef.current = fetchKey;

    // Set loading state
    setIsContentLoading(true);

    try {
      // `fresh`: this path runs after a change (upload, delete, batch switch),
      // so the cached copies are known to be out of date.
      const nodePedagogy = await loadNodePedagogy(node, { fresh: true });

      // The user may have switched batches again while this was in flight.
      // Applying it now would paint the previous batch's material over theirs.
      if (getActiveBatchId() !== startedForBatch) return;

      if (nodePedagogy) {
        // Overlay the fresh pedagogy on the node's existing structural fields
        // — the node-pedagogy endpoint returns only the content half.
        const merged = { ...(node.originalData || {}), ...nodePedagogy };
        const freshNode: CourseNode = { ...node, originalData: merged };

        const nodeChanged = JSON.stringify(node.originalData) !== JSON.stringify(merged);

        if (nodeChanged) {
          // Structure comes from the light entry, which the page already holds
          // — normally a cache hit, and a few KB when it is not.
          const light = await loadCourseLight({ fresh: true });
          if (light?.data) setCourseData(transformToCourseNodes(light.data));
          setSelectedNode(freshNode);
        }

        await refreshContentData(freshNode);
      } else {
        await refreshContentData(node);
      }

      setInitialLoadComplete(true);
    } catch (err: any) {
      // The same benign race fetchAndCacheNodeData guards against, seen from
      // the other side. A cancelled read (unmount, a cache reset on batch
      // switch) means this node is no longer the one to paint, or another path
      // is already fetching it. Falling back would duplicate that work and log
      // a scary error for a normal overlap.
      if (err?.name === "CancelledError" || err?.silent) return;
      console.error("fetchAndRefresh error:", err);
      await refreshContentData(node);
    } finally {
      setIsContentLoading(false);
      isFetchingRef.current = null;
    }
  }, [courseId, refreshContentData, loadNodePedagogy, loadCourseLight]);

  // ── Re-read the open node when the batch changes ────────────────────────────
  //
  // Switching batches empties the content caches, but nothing was refetching
  // afterwards: `selectNode` only runs on a click and returns early for the node
  // already selected. So the tree stayed on screen while its resource list went
  // blank and stayed blank — which is what "switch to batch 2, switch back to
  // batch 1, nothing shows" was. The node is re-read here instead, through the
  // now batch-aware `fetchAndRefresh`.
  const lastBatchRef = useRef<string | null>(null);
  useEffect(() => {
    // Skip the first settle — the initial load already fetched this batch.
    if (lastBatchRef.current === null) {
      lastBatchRef.current = activeBatchId;
      return;
    }
    if (lastBatchRef.current === activeBatchId) return;
    lastBatchRef.current = activeBatchId;
    if (selectedNode) fetchAndRefresh(selectedNode);
  }, [activeBatchId, selectedNode, fetchAndRefresh]);

  const generateBreadcrumbs = useCallback((node: CourseNode | null): BreadcrumbItem[] => {
    const base: BreadcrumbItem[] = [{ label: "Dashboard", type: "dashboard", id: "dashboard", path: "/lms/pages/dashboard" }, { label: parentSection.label, type: "courses", id: "courses", path: parentSection.href }];
    if (!node || !courseData.length) return base;
    const findPath = (nodes: CourseNode[], id: string, path: CourseNode[] = []): CourseNode[] | null => { for (const n of nodes) { if (n.id === id) return [...path, n]; const found = findPath(n.children || [], id, [...path, n]); if (found) return found; } return null; };
    // An Assessment item is only in the sidebar's tree.
    const nodePath = findPath(courseData, node.id) || (node.type === "assessment" ? findPath(sidebarCourseData, node.id) : null);
    if (!nodePath) return [...base, { label: courseStructureResponse?.data?.courseName || "Course", type: "course", id: courseId || "" }];
    return [...base, { label: courseStructureResponse?.data?.courseName || "Course", type: "course", id: nodePath.find((n) => n.type === "course")?.id || courseId || "" }, ...nodePath.filter((n) => n.type !== "course").map((n) => ({ label: n.name, type: n.type, id: n.id }))];
  }, [courseData, sidebarCourseData, courseStructureResponse, courseId, parentSection.href, parentSection.label]);



  const fetchAndCacheNodeData = useCallback(async (node: CourseNode) => {
    const nodeId = node.id;
    const startedForBatch = getActiveBatchId();

    // Prevent multiple simultaneous fetches for the same node
    if (loadingNodes.has(nodeId)) return;

    setLoadingNodes(prev => new Set(prev).add(nodeId));
    setIsContentLoading(true);

    try {
      // Node SELECTION — the cached copy is exactly what we want. Within
      // `staleTime` this resolves with no network call, so moving between nodes
      // and between I Do / We Do / You Do is instant. It now reads only THIS
      // node's pedagogy rather than re-downloading the whole course.
      const nodePedagogy = await loadNodePedagogy(node);

      // Batch switched while this was in flight — dropping it is correct; the
      // switch has already queued a read for the batch now on screen.
      if (getActiveBatchId() !== startedForBatch) return;

      if (nodePedagogy) {
        // Overlay the fresh pedagogy on the node's existing structural fields.
        const merged = { ...(node.originalData || {}), ...nodePedagogy };
        const freshNode: CourseNode = { ...node, originalData: merged };

        // Check if node content changed
        const nodeChanged = JSON.stringify(node.originalData) !== JSON.stringify(merged);

        if (nodeChanged) {
          // Only re-select — no tree rebuild here. This is the plain
          // node-CLICK path, which cannot change the course structure;
          // structural changes arrive through fetchAndRefresh below, which
          // does rebuild. Rebuilding here also had both paths racing on the
          // light entry, which surfaced as a CancelledError and dropped this
          // fetch into its fallback.
          setSelectedNode(freshNode);
        }

        // Process and cache the content data
        const processedContent = await processNodeContent(freshNode);

        // Store in both caches
        setCachedContentData(prev => ({ ...prev, [node.id]: processedContent }));
        setContentData(prev => ({ ...prev, [node.id]: processedContent }));

      } else {
        await refreshContentData(node);
      }

      setInitialLoadComplete(true);
    } catch (err: any) {
      // A CancelledError here is not a failure: the batch-settle re-read
      // (fetchAndRefresh) dropped this node's entry with `fresh` while this
      // read was in flight, so it is already fetching the same node and will
      // set the content itself. Falling back would duplicate that work and
      // log a scary error for a benign race.
      if (err?.name === "CancelledError" || err?.silent) return;
      console.error("fetchAndCacheNodeData error:", err);
      await refreshContentData(node);
    } finally {
      setIsContentLoading(false);
      setLoadingNodes(prev => {
        const newSet = new Set(prev);
        newSet.delete(nodeId);
        return newSet;
      });
    }
  }, [courseId, loadingNodes, loadNodePedagogy]);

  const selectNode = useCallback(async (node: CourseNode) => {
    // Prevent duplicate selections
    if (selectedNode?.id === node.id) return;

    // A module's Assessment item has no node content to load: its page reads
    // the module's assessments itself.
    if (node.type === "assessment") {
      setIsNodeSelected(true);
      setSelectedNodePersistent(node);
      const asmtPath = findPathToNode(sidebarCourseData, node.id);
      if (asmtPath?.length) {
        setExpandedNodes((prev) => {
          const n = new Set(prev);
          asmtPath.forEach((id) => n.add(id));
          setLS("lms_expanded_nodes", JSON.stringify([...n]));
          return n;
        });
      }
      updateNavState({ currentFolderPath: [], currentFolderId: null });
      setBreadcrumbs(generateBreadcrumbs(node));
      setIsContentLoading(false);
      return;
    }

    // Check if we have cached data for this node
    const hasCachedData = cachedContentData[node.id] !== undefined;

    setIsNodeSelected(true);

    if (!hasCachedData) {
      setIsContentLoading(true);
    }

    setSelectedNodePersistent(node);

    // Expand path in sidebar
    const path = findPathToNode(courseData, node.id);
    if (path?.length) {
      setExpandedNodes((prev) => {
        const n = new Set(prev);
        path.forEach((id) => n.add(id));
        setLS("lms_expanded_nodes", JSON.stringify([...n]));
        return n;
      });
    }

    updateNavState({ currentFolderPath: [], currentFolderId: null });
    setBreadcrumbs(generateBreadcrumbs(node));

    // Use cached data if available
    if (hasCachedData) {
      // Use cached data immediately
      setContentData((prev) => ({
        ...prev,
        [node.id]: cachedContentData[node.id]
      }));
      setIsContentLoading(false);
      // The tree node comes from the LIGHT course payload, which carries no
      // pedagogy — but CourseContent renders the page rows from
      // selectedNode.originalData.pedagogy. Without re-attaching it here, the
      // cached path selected a pedagogy-less node and every created page
      // disappeared from the list (while the count badge, fed by contentData,
      // still counted them). loadNodePedagogy is a React Query cache hit
      // within staleTime, so this is free in the common case.
      loadNodePedagogy(node)
        .then((nodePedagogy) => {
          if (!nodePedagogy) return;
          setSelectedNode((prev) =>
            prev && prev.id === node.id
              ? { ...prev, originalData: { ...(prev.originalData || {}), ...nodePedagogy } }
              : prev
          );
        })
        .catch(() => { /* content already painted from cache — never block on this */ });
    } else {
      // Fetch fresh data
      await fetchAndCacheNodeData(node);
    }

    // Update URL params
    if (node.type === "topic" || node.type === "subtopic") {
      updateURL({ nodeId: node.id, activeTab, activeSubcategory });
    }
  }, [courseData, sidebarCourseData, selectedNode, activeTab, activeSubcategory, subcategories, findPathToNode, generateBreadcrumbs, cachedContentData, loadNodePedagogy]);


  const getParentNodeName = useCallback((node: CourseNode, targetType: string): string => {
    const findParent = (nodes: CourseNode[], id: string, parent: CourseNode | null = null): CourseNode | null => { for (const n of nodes) { if (n.id === id) return parent; const found = findParent(n.children || [], id, n); if (found) return found; } return null; };
    const parent = findParent(courseData, node.id);
    if (!parent) return ""; if (parent.type === targetType) return parent.name; return getParentNodeName(parent, targetType);
  }, [courseData]);

  const toggleNode = (nodeId: string) => { setExpandedNodes((prev) => { const n = new Set(prev); if (n.has(nodeId)) n.delete(nodeId); else n.add(nodeId); setLS("lms_expanded_nodes", JSON.stringify([...n])); return n; }); };

  const expandAllNodes = useCallback(() => {
    const ids = new Set<string>();
    const walk = (nodes: CourseNode[]) => {
      for (const node of nodes) {
        if (node.type !== "course" && node.children?.length) ids.add(node.id);
        if (node.children?.length) walk(node.children);
      }
    };
    walk(courseData);
    setExpandedNodes(ids);
    setLS("lms_expanded_nodes", JSON.stringify([...ids]));
  }, [courseData]);

  const collapseAllNodes = useCallback(() => {
    setExpandedNodes(new Set());
    setLS("lms_expanded_nodes", JSON.stringify([]));
  }, []);

const navigateToFolder = useCallback((folderId: string, folderName: string) => {
  const findFolder = (items: (FolderItem | UploadedFile)[], id: string): FolderItem | null => { 
    for (const item of items) { 
      if (isFolderItem(item)) { 
        if (item.id === id) return item; 
        const found = findFolder(item.subfolders || [], id); 
        if (found) return found; 
      } 
    } 
    return null; 
  };
  
  if (selectedNode && activeTab) { 
    const tabData = contentData[selectedNode.id]?.[activeTab] || {}; 
    const subcatData = tabData[activeSubcategory] || []; 
    const found = findFolder(subcatData, folderId); 
    if (found) { 
      const fullPath = found.folderPath ? found.folderPath.split("/") : [found.name]; 
      updateNavState({ currentFolderId: folderId, currentFolderPath: fullPath }); 
      return; 
    } 
  }
  
  const findInFolders = (fols: FolderItem[], id: string): FolderItem | null => { 
    for (const f of fols) { 
      if (f.id === id) return f; 
      const found = findInFolders(f.subfolders || [], id); 
      if (found) return found; 
    } 
    return null; 
  };
  
  const fromState = findInFolders(folders, folderId);
  if (fromState) {
    updateNavState({ currentFolderId: folderId, currentFolderPath: fromState.folderPath ? fromState.folderPath.split("/") : [fromState.name] });
  } else { 
    showErrorToast(`Folder "${folderName}" not found`); 
    updateNavState({ currentFolderPath: [], currentFolderId: null }); 
  }
}, [selectedNode, activeTab, activeSubcategory, contentData, folders, updateNavState]);

  const createFolder = async () => {
    if (!newFolderName.trim() || !selectedNode) return;
    setIsButtonLoading(true);
    try {
      const navState = getCurrentNavState();
      const nowIso = new Date().toISOString();
      const response = await entityApi.createFolder(selectedNode.type as any, selectedNode.id, { tabType: toBackendTab(activeTab), subcategory: activeSubcategory, folderName: newFolderName.trim(), folderPath: navState.currentFolderPath.join("/"), courses: selectedNode.originalData?.courses || "", topicId: selectedNode.originalData?.topicId || "", index: selectedNode.originalData?.index || 0, title: selectedNode.originalData?.title || "", description: selectedNode.originalData?.description || "", duration: selectedNode.originalData?.duration || "", level: selectedNode.originalData?.level || "", action: "createFolder", tags: folderTags.map((t) => ({ tagName: t.tagName, tagColor: t.tagColor })), createdAt: nowIso, updatedAt: nowIso });
      await fetchAndRefresh(selectedNode);
      setNewFolderName(""); setShowCreateFolderModal(false); setFolderTags([]); setEditingFolder(null);
      showSuccessToast("Folder created!");
    } catch { showErrorToast("Failed to create folder"); } finally { setIsButtonLoading(false); }
  };

  const createFolderWithName = async (name: string, parentPath?: string[], options?: { createdAt?: string; parentGroupId?: string; groupName?: string; groupDescription?: string }) => {
    if (!name.trim() || !selectedNode) return;
    try {
      // Use the passed parentPath (from FileUploadModal navigation) if provided,
      // otherwise fall back to the current page nav state path
      const resolvedPath = parentPath ?? getCurrentNavState().currentFolderPath;
      const nowIso = options?.createdAt ?? new Date().toISOString();
      await entityApi.createFolder(selectedNode.type as any, selectedNode.id, {
        tabType: toBackendTab(activeTab), subcategory: activeSubcategory, folderName: name.trim(),
        folderPath: resolvedPath.join("/"),
        courses: selectedNode.originalData?.courses || "", topicId: selectedNode.originalData?.topicId || "",
        index: selectedNode.originalData?.index || 0, title: selectedNode.originalData?.title || "",
        description: selectedNode.originalData?.description || "", duration: selectedNode.originalData?.duration || "",
        level: selectedNode.originalData?.level || "", action: "createFolder", tags: [], createdAt: nowIso, updatedAt: nowIso,
        ...(options?.parentGroupId ? { parentGroupId: options.parentGroupId } : {}),
        ...(options?.groupName ? { groupName: options.groupName } : {}),
        ...(options?.groupDescription ? { groupDescription: options.groupDescription } : {}),
      });
      await fetchAndRefresh(selectedNode);
      // No success toast here — callers (modal, folder builder) show their own consolidated toast.
    } catch (error) { throw error; }
  };

  // ── Folder Builder helpers ───────────────────────────────────────────────────

  /** Generic immutable tree update at a given id-path */
  const fbUpdateAtPath = (
    nodes: VirtualFolderItem[],
    idPath: string[],
    updater: (node: VirtualFolderItem) => VirtualFolderItem,
  ): VirtualFolderItem[] => {
    if (!idPath.length) return nodes;
    return nodes.map(n => {
      if (n.id !== idPath[0]) return n;
      if (idPath.length === 1) return updater(n);
      return { ...n, children: fbUpdateAtPath(n.children, idPath.slice(1), updater) };
    });
  };

  /** Remove a node at a given id-path */
  const fbRemoveAtPath = (
    nodes: VirtualFolderItem[],
    idPath: string[],
  ): VirtualFolderItem[] => {
    if (idPath.length === 1) return nodes.filter(n => n.id !== idPath[0]);
    return nodes.map(n =>
      n.id === idPath[0] ? { ...n, children: fbRemoveAtPath(n.children, idPath.slice(1)) } : n
    );
  };

  const fbMakeVFF = (f: File): VirtualFolderFile => {
    const base = f.name.includes('.') ? f.name.slice(0, f.name.lastIndexOf('.')) : f.name;
    return { id: `vff-${Date.now()}-${Math.random()}`, file: f, displayName: base, isEditingName: false, editNameValue: base, addedAt: Date.now() };
  };

  /** Current nav id-path (array of ids) */
  const fbIdPath = fbNavPath.map(p => p.id);



  // Add this function alongside your other handlers
const handleNavigateToFolderLevel = useCallback(async (folderName: string, index: number) => {
  if (!selectedNode || !activeTab) return;

  const navState = getCurrentNavState();
  const currentPath = navState.currentFolderPath || [];
  const newPath = currentPath.slice(0, index + 1);

  if (newPath.length === 0) {
    updateNavState({ currentFolderId: null, currentFolderPath: [] });
    return;
  }

  const tabData = contentData[selectedNode.id]?.[activeTab] || {};
  const subcatData: (FolderItem | UploadedFile)[] = tabData[activeSubcategory] || [];

  // Walk only root-level folders (no parentId) recursively into subfolders
  const findFolderByPath = (
    items: (FolderItem | UploadedFile)[],
    segments: string[],
  ): FolderItem | null => {
    if (segments.length === 0) return null;
    const target = segments[0];
    const match = items.find(
      (item): item is FolderItem => isFolderItem(item) && item.name === target,
    );
    if (!match) return null;
    if (segments.length === 1) return match;
    return findFolderByPath(match.subfolders || [], segments.slice(1));
  };

  // Start search from root folders only (parentId null/undefined)
  const rootFolders = subcatData.filter(
    (i): i is FolderItem => isFolderItem(i) && !i.parentId,
  );
  const targetFolder = findFolderByPath(rootFolders, newPath);

  if (targetFolder) {
    updateNavState({ currentFolderId: targetFolder.id, currentFolderPath: newPath });
    return;
  }

  // Fallback: refresh data and retry with root folders
  await fetchAndRefresh(selectedNode);
  const refreshedData: (FolderItem | UploadedFile)[] =
    (contentData[selectedNode.id]?.[activeTab]?.[activeSubcategory]) || [];
  const refreshedRoots = refreshedData.filter(
    (i): i is FolderItem => isFolderItem(i) && !i.parentId,
  );
  const refreshedFolder = findFolderByPath(refreshedRoots, newPath);

  if (refreshedFolder) {
    updateNavState({ currentFolderId: refreshedFolder.id, currentFolderPath: newPath });
  } else {
    showErrorToast(`Folder "${newPath[newPath.length - 1]}" not found`);
    updateNavState({ currentFolderId: null, currentFolderPath: [] });
  }
}, [selectedNode, activeTab, activeSubcategory, contentData, getCurrentNavState, updateNavState, fetchAndRefresh]);
  /** Add folder at current nav level.
   *
   *  Routing rules (Phase 1):
   *    • At FolderBuilder root + no group anchor → virtualFolders (the
   *      original top-level virtual tree).
   *    • Anywhere where the last nav entry is existing OR group → write to
   *      fbVirtualByPath keyed by the current path. This lets the user add
   *      new folders inside an existing folder / group root.
   *    • Inside a virtual folder added this session at root → traverse the
   *      virtualFolders tree by id (original behavior).
   */
  const addVirtualFolder = (value: string) => {
    const name = value.trim();
    if (!name) return;
    const newFolder: VirtualFolderItem = {
      id: `vf-${Date.now()}-${Math.random()}`,
      name, isEditingName: false, editNameValue: name,
      files: [], children: [], isDragOver: false, isExpanded: true, addedAt: Date.now(),
    };

    if (fbNavPath.length === 0) {
      // Pure root — original behavior.
      setVirtualFolders(prev => [...prev, newFolder]);
    } else if (fbAtPathKeyedLevel()) {
      // At an existing folder or group anchor — route to fbVirtualByPath.
      const key = fbCurrentPathKey();
      setFbVirtualByPath(prev => ({
        ...prev,
        [key]: {
          folders: [...(prev[key]?.folders ?? []), newFolder],
          files: prev[key]?.files ?? [],
        },
      }));
    } else {
      // Inside a virtual folder added at root — traverse the virtualFolders
      // tree by id, same as before.
      setVirtualFolders(prev => fbUpdateAtPath(prev, fbIdPath, node => ({
        ...node, children: [...node.children, newFolder],
      })));
    }
  };

  /** Navigate into a folder (double-click) */
  const fbNavigateInto = (folder: VirtualFolderItem) =>
    setFbNavPath(prev => [...prev, { id: folder.id, name: folder.name }]);

  /** Navigate to breadcrumb index (0 = root, 1 = first child, …) */
  const fbNavigateTo = (index: number) =>
    setFbNavPath(prev => prev.slice(0, index));

  /** The nav entry that opens a folder the server has in the folder `parent`. */
  const fbFolderEntry = (parent: string[], name: string): FbNavEntry =>
    ({ id: `ex-${[...parent, name].join("/")}`, name, kind: "existing", existingPath: [...parent, name] });

  /** The nav entry that opens a group. The user lands "inside the group" —
   *  meaning anything they add at this level gets parentGroupId set on the
   *  server. */
  const fbGroupEntry = (g: { groupId: string; groupName: string }): FbNavEntry =>
    ({ id: `grp-${g.groupId}`, name: g.groupName, kind: "group", groupId: g.groupId });

  /** The saved folder a nav path ends in, from the window's top level down
   *  ([] in a group: its items lie at the top level themselves). */
  const fbFolderPathOf = (nav: FbNavEntry[]): string[] => {
    const last = nav[nav.length - 1];
    return last?.kind === "existing" ? last.existingPath ?? [] : [];
  };

  /** True when the current location's virtual additions should be stored
   *  in fbVirtualByPath (rather than the virtualFolders tree at root).
   *  This is the case whenever the nav path contains ANY existing folder
   *  or group anchor — even if the deepest segment is a virtual folder
   *  the user descended into from that existing context. */
  const fbIsKeyed = (nav: FbNavEntry[]): boolean =>
    nav.some(e => e.kind === "existing" || e.kind === "group");
  const fbAtPathKeyedLevel = (): boolean => fbIsKeyed(fbNavPath);

  /** Build the key into `fbVirtualByPath` for the user's current location.
   *  Virtual segments contribute their name too, so e.g. "muthu⏎sem I/Notes"
   *  is the key for "inside a virtual folder Notes added inside existing
   *  folder sem I under the muthu group". */
  const fbKeyFor = (nav: FbNavEntry[]): string => {
    if (nav.length === 0) return "";
    let groupPrefix = "";
    const segments: string[] = [];
    for (const entry of nav) {
      if (entry.kind === "group" && entry.groupId) {
        groupPrefix = entry.name;
      } else {
        // existing OR virtual — both contribute a segment to the key
        segments.push(entry.name);
      }
    }
    return groupPrefix ? `${groupPrefix}${FB_GROUP_MARK}${segments.join("/")}` : segments.join("/");
  };
  const fbCurrentPathKey = (): string => fbKeyFor(fbNavPath);

  /** Read existing folders/files/pages from the live pedagogy state at a
   *  folder path within the active tab + subcategory. The path starts at the
   *  folder the page is in: that is the window's top level, and where a Save
   *  puts things. Used to merge "what's already on the server" into the
   *  FolderBuilder's view. Pages live in
   *  their own array on each folder document — surfacing them keeps the
   *  FolderBuilder's view consistent with the main resource list. */
  const fbReadPedagogyAt = useCallback((path: string[], groupId?: string)
    : { folders: any[]; files: any[]; pages: any[] } => {
    if (!selectedNode || !activeTab) return { folders: [], files: [], pages: [] };
    const ped = selectedNode.originalData?.pedagogy?.[activeTab];
    if (!ped) return { folders: [], files: [], pages: [] };
    const subKey = Object.keys(ped).find(k => k.toLowerCase().replace(/\s+/g, "_") === activeSubcategory);
    if (!subKey) return { folders: [], files: [], pages: [] };
    const element = ped[subKey];
    if (!element) return { folders: [], files: [], pages: [] };

    // Start with activity-root content
    let curFolders: any[] = Array.isArray(element.folders) ? element.folders : [];
    let curFiles: any[]   = Array.isArray(element.files)   ? element.files   : [];
    let curPages: any[]   = Array.isArray(element.pages)   ? element.pages   : [];

    // Walk into the folder path. Each segment matches a folder by name.
    for (const seg of [...getCurrentNavState().currentFolderPath, ...path]) {
      const folder = curFolders.find((f: any) => f.name === seg);
      if (!folder) return { folders: [], files: [], pages: [] };
      curFolders = Array.isArray(folder.subfolders) ? folder.subfolders : [];
      curFiles   = Array.isArray(folder.files)      ? folder.files      : [];
      curPages   = Array.isArray(folder.pages)      ? folder.pages      : [];
    }

    // If a groupId is in scope, restrict the top-level view to that group
    // (the user is "inside the muthu group" → only show items tagged with
    // parentGroupId === groupId).
    if (groupId && path.length === 0) {
      curFolders = curFolders.filter((f: any) => (f.parentGroupId || null) === groupId);
      curFiles   = curFiles.filter((f: any) => (f.groupId || null) === groupId);
      curPages   = curPages.filter((p: any) => (p.groupId || null) === groupId);
    }

    return { folders: curFolders, files: curFiles, pages: curPages };
  }, [selectedNode, activeTab, activeSubcategory, getCurrentNavState]);

  /** Group(s) visible at the current activity-root view. Each group is
   *  shown as a virtual "group folder" in the FolderBuilder so the user
   *  can click into it just like a real folder. Derived from the existing
   *  folders, files and pages that carry a group. */
  const fbReadGroupsAtRoot = useCallback((): Array<{ groupId: string; groupName: string }> => {
    const { folders, files, pages } = fbReadPedagogyAt([]);
    const map = new Map<string, string>();
    folders.forEach((f: any) => {
      if (f.parentGroupId) {
        map.set(String(f.parentGroupId), String(f.groupName || "Untitled group"));
      }
    });
    [...pages, ...files].forEach((f: any) => {
      if (f.groupId) {
        map.set(String(f.groupId), String(f.groupName || "Untitled group"));
      }
    });
    return Array.from(map.entries()).map(([groupId, groupName]) => ({ groupId, groupName }));
  }, [fbReadPedagogyAt]);

  /** Get virtual {folders, files} added this session at the current nav
   *  level. Source switches based on where the user is standing:
   *    • Root (fbNavPath = [])                → virtualFolders / fbRootFiles
   *    • At an existing or group anchor       → fbVirtualByPath[key]
   *    • Inside a virtual folder added at root → traverse virtualFolders tree
   */
  const fbLevelFor = (nav: FbNavEntry[]): { folders: VirtualFolderItem[]; files: VirtualFolderFile[] } => {
    if (nav.length === 0) {
      return { folders: virtualFolders, files: fbRootFiles };
    }
    if (fbIsKeyed(nav)) {
      const key = fbKeyFor(nav);
      const additions = fbVirtualByPath[key];
      return {
        folders: additions?.folders ?? [],
        files: additions?.files ?? [],
      };
    }
    // Inside a virtual folder added at root — traverse virtualFolders tree.
    let nodes = virtualFolders;
    let found: VirtualFolderItem | undefined;
    for (const { id } of nav) {
      found = nodes.find(n => n.id === id);
      if (!found) return { folders: [], files: [] };
      nodes = found.children;
    }
    return { folders: found!.children, files: found!.files };
  };
  const fbGetCurrentLevel = () => fbLevelFor(fbNavPath);

  /** Return existing (server-side) content visible at the FolderBuilder's
   *  current navigation level. This is in addition to the virtual content
   *  returned by fbGetCurrentLevel. The render layer shows both side by side.
   *
   *  Rules:
   *    • At FolderBuilder root and no group context → show top-level folders
   *      that don't belong to any group, top-level files that don't belong
   *      to any group, AND every distinct group as a synthetic group-folder
   *      row. (Group folders are how the user enters a group's contents.)
   *    • At root + opened from a group's "+ Add resource" button (group anchor
   *      pre-pushed onto fbNavPath) → show folders/files tagged with that group.
   *    • Inside an existing folder → show that folder's subfolders + files. */
  const fbExistingFor = (nav: FbNavEntry[]): {
    folders: any[];
    files: any[];
    pages: any[];
    groups: Array<{ groupId: string; groupName: string }>;
  } => {
    if (nav.length === 0) {
      const { folders, files, pages } = fbReadPedagogyAt([]);
      // Hide grouped items at the bare-root view; surface groups as their own rows.
      const ungroupedFolders = folders.filter((f: any) => !f.parentGroupId);
      const ungroupedFiles   = files.filter((f: any) => !f.groupId);
      const ungroupedPages   = pages.filter((p: any) => !p.groupId);
      const groups = fbReadGroupsAtRoot();
      return { folders: ungroupedFolders, files: ungroupedFiles, pages: ungroupedPages, groups };
    }
    const last = nav[nav.length - 1];

    // Inside a group anchor — list every activity-root folder/file/page
    // tagged with that group as if they were children of the group.
    if (last.kind === "group" && last.groupId) {
      const { folders, files, pages } = fbReadPedagogyAt([], last.groupId);
      return { folders, files, pages, groups: [] };
    }

    // Inside an existing folder — show its real subfolders + files + pages.
    if (last.kind === "existing" && last.existingPath) {
      const { folders, files, pages } = fbReadPedagogyAt(last.existingPath);
      return { folders, files, pages, groups: [] };
    }

    // Inside a virtual folder added this session — nothing exists on the
    // server here yet.
    return { folders: [], files: [], pages: [], groups: [] };
  };
  const fbGetExistingAtCurrentLevel = () => fbExistingFor(fbNavPath);

  /** Add files at current nav level. Same routing rules as addVirtualFolder. */
  const fbAddFilesHere = async (incoming: File[]) => {
    // Same gate as the Upload Files modal — the Folder Builder is just another
    // way into the same course, so it can't accept a format the course didn't
    // enable, or a file over that type's size limit.
    const { allowed, blockedMessage } = partitionFiles(incoming, uploadFileRules);
    const { whole: files, message: cutShort } = await leaveOutCutShort(allowed);
    const left = [blockedMessage, cutShort].filter(Boolean).join(" · ");
    if (left) showErrorToast(left);
    if (!files.length) return;

    const toAdd = files.map(fbMakeVFF);

    if (fbNavPath.length === 0) {
      // Pure root — original behavior.
      setFbRootFiles(prev => {
        const existing = new Set(prev.map(f => f.file.name + f.file.size));
        return [...prev, ...toAdd.filter(f => !existing.has(f.file.name + f.file.size))];
      });
    } else if (fbAtPathKeyedLevel()) {
      // At an existing folder or group anchor — write to fbVirtualByPath.
      const key = fbCurrentPathKey();
      setFbVirtualByPath(prev => {
        const existing = new Set((prev[key]?.files ?? []).map(f => f.file.name + f.file.size));
        return {
          ...prev,
          [key]: {
            folders: prev[key]?.folders ?? [],
            files: [...(prev[key]?.files ?? []), ...toAdd.filter(f => !existing.has(f.file.name + f.file.size))],
          },
        };
      });
    } else {
      // Inside a virtual folder added at root — traverse virtualFolders tree.
      setVirtualFolders(prev => fbUpdateAtPath(prev, fbIdPath, node => {
        const existing = new Set(node.files.map(f => f.file.name + f.file.size));
        return { ...node, files: [...node.files, ...toAdd.filter(f => !existing.has(f.file.name + f.file.size))] };
      }));
    }
  };

  /** Apply a mutation to {folders, files} at the user's current FolderBuilder
   *  location. Centralises the routing so every helper below just describes
   *  WHAT to change — not WHERE the change should be written.
   *
   *  Branches:
   *    • Root (fbNavPath = [])          → virtualFolders / fbRootFiles
   *    • Existing or group anchor level → fbVirtualByPath[key]
   *    • Inside a virtual folder at root → virtualFolders tree (via id path)
   */
  const fbApplyAtCurrent = (
    updater: (folders: VirtualFolderItem[], files: VirtualFolderFile[]) =>
      { folders: VirtualFolderItem[]; files: VirtualFolderFile[] }
  ) => {
    if (fbNavPath.length === 0) {
      // Update virtualFolders + fbRootFiles in parallel.
      const next = updater(virtualFolders, fbRootFiles);
      setVirtualFolders(next.folders);
      setFbRootFiles(next.files);
      return;
    }
    if (fbAtPathKeyedLevel()) {
      const key = fbCurrentPathKey();
      setFbVirtualByPath(prev => {
        const cur = prev[key] ?? { folders: [], files: [] };
        return { ...prev, [key]: updater(cur.folders, cur.files) };
      });
      return;
    }
    setVirtualFolders(prev => fbUpdateAtPath(prev, fbIdPath, node => {
      const next = updater(node.children, node.files);
      return { ...node, children: next.folders, files: next.files };
    }));
  };

  /** What was added inside a saved folder or a group, at any depth, is stored
   *  under its path (fbVirtualByPath): it follows a rename (`to`) of a folder or
   *  group on the way, and goes with its removal (no `to`). `entry` opens that
   *  one from the current nav level. (In a folder added at the top level it is in
   *  the virtualFolders tree instead, and goes along by itself.) */
  const fbFollow = (entry: FbNavEntry, to?: string) => {
    if (!fbIsKeyed([...fbNavPath, entry])) return;
    const keyOf = (name: string) => fbKeyFor([...fbNavPath, { ...entry, name }]);
    const from = keyOf(entry.name);
    const below = entry.kind === "group" ? from : `${from}/`;
    setFbVirtualByPath(prev => Object.fromEntries(Object.entries(prev).flatMap(([key, added]): [string, FbAdditions][] => {
      if (key !== from && !key.startsWith(below)) return [[key, added]];
      return to ? [[keyOf(to) + key.slice(from.length), added]] : [];
    })));
  };

  /** Take out folders and files added at the current nav level. */
  const fbRemoveItems = (folderIds: string[], fileIds: string[]) => {
    const gone = fbGetCurrentLevel().folders.filter(f => folderIds.includes(f.id));
    fbApplyAtCurrent((folders, files) => ({
      folders: folders.filter(f => !folderIds.includes(f.id)),
      files: files.filter(f => !fileIds.includes(f.id)),
    }));
    gone.forEach(f => fbFollow({ id: f.id, name: f.name }));
  };

  /** Rename a file added at the current nav level (its extension stays). */
  const fbRenameFile = (fileId: string, value: string) => {
    const name = value.trim();
    if (!name) return;
    fbApplyAtCurrent((folders, files) => ({
      folders,
      files: files.map(f => f.id === fileId ? { ...f, displayName: name } : f),
    }));
  };

  /** Rename a folder added at the current nav level. */
  const fbRenameFolder = (folderId: string, value: string) => {
    const name = value.trim();
    const folder = fbGetCurrentLevel().folders.find(f => f.id === folderId);
    if (!name || !folder || name === folder.name) return;
    fbApplyAtCurrent((folders, files) => ({
      folders: folders.map(f => f.id === folderId ? { ...f, name } : f),
      files,
    }));
    fbFollow({ id: folder.id, name: folder.name }, name);
  };

  // ── What the server has, renamed and deleted in the window ──────────────────
  // Saved at once, with the calls the resource list makes (what was added waits
  // for Save). The window asks Yes / No before a delete.
  type FbSaved = {
    key: string;           // what the window knows it by
    kind: FbExistingItem["kind"];
    name: string;
    raw: any;              // as the server gave it; a group: { groupId, groupName }
    entry?: FbNavEntry;    // opens it (a folder, a group)
  };
  const fbIdOf = (x: any): string => String(x?._id?.$oid ?? x?._id ?? "");

  /** What the server has in the open folder. */
  const fbSavedHere = (): FbSaved[] => {
    const { folders, files, pages, groups } = fbGetExistingAtCurrentLevel();
    return [
      ...groups.map((g): FbSaved => ({ key: `exg-${g.groupId}`, kind: "group", name: g.groupName, raw: g, entry: fbGroupEntry(g) })),
      ...folders.map((f): FbSaved => ({ key: `exf-${fbIdOf(f) || f.name}`, kind: "folder", name: f.name, raw: f, entry: fbFolderEntry(fbFolderPathOf(fbNavPath), f.name) })),
      ...files.map((f): FbSaved => {
        const name = f.name || f.fileName || "Untitled";
        return { key: `exfile-${fbIdOf(f) || name}`, kind: "file", name, raw: f };
      }),
      ...pages.map((p): FbSaved => ({ key: `expage-${fbIdOf(p) || p.title}`, kind: "page", name: p.title || "Untitled page", raw: p })),
    ];
  };

  /** A group and the groups in it (their files name it as their parent). */
  const fbGroupsIn = (groupId: string) => {
    const { files } = fbReadPedagogyAt([]);
    const ids = [groupId];
    for (const id of ids) files.forEach((f: any) => {
      if (f.groupId && f.parentGroupId === id && !ids.includes(f.groupId)) ids.push(f.groupId);
    });
    return fbReadGroupsAtRoot().filter(g => ids.includes(g.groupId));
  };

  /** The server looks a folder up by its name and takes the first one there.
   *  Folders of different groups can share a name, and then only the first of
   *  them can be reached: why `folder` can't be, or "". */
  const fbOutOfReach = (siblings: any[], folder: any): string => {
    const first = siblings.find(f => f.name === folder.name);
    if (!first || first === folder) return "";
    return `there is another “${folder.name}” ${first.parentGroupId ? `in the group “${first.groupName}”` : "outside the group"}; rename that one first`;
  };

  /** Where a call for something in the open folder goes. */
  const fbServerPlace = () => ({
    at: { tabType: toBackendTab(activeTab), subcategory: activeSubcategory },
    path: [...getCurrentNavState().currentFolderPath, ...fbFolderPathOf(fbNavPath)],
    /** Every folder there, also those of other groups. */
    folders: fbReadPedagogyAt(fbFolderPathOf(fbNavPath)).folders,
  });

  /** Rename something the server has. Resolves to why it couldn't, or "". */
  const fbRenameSaved = async (key: string, name: string): Promise<string> => {
    const item = fbSavedHere().find(x => x.key === key);
    if (!selectedNode || !item) return "It isn’t here any more.";
    const type = selectedNode.type as any;
    const { at, path, folders } = fbServerPlace();
    try {
      if (item.kind === "group") {
        await entityApi.updateGroup(type, selectedNode.id, { ...at, groupId: item.raw.groupId, groupName: name });
        if (uploadGroupId === item.raw.groupId) setUploadGroupName(name);
      } else if (item.kind === "folder") {
        const twin = folders.find(f => f.name === name && f !== item.raw);
        const why = fbOutOfReach(folders, item.raw)
          || (twin ? `there is already a “${name}” ${twin.parentGroupId ? `in the group “${twin.groupName}”` : "outside the group"}` : "");
        if (why) return `Not renamed: ${why}.`;
        await entityApi.updateFolder(type, selectedNode.id, { ...at, folderName: name, folderPath: path.join("/"), originalFolderName: item.name });
      } else if (item.kind === "page") {
        await entityApi.updatePage(type, selectedNode.id, fbIdOf(item.raw), { ...at, title: name, folderPath: path });
      } else {
        // The server sets both switches from what is sent: send them as they are.
        const { showToStudents, allowDownload } = item.raw.fileSettings ?? {};
        const fd = new FormData();
        Object.entries({
          ...at, folderPath: path.join("/"), isUpdate: "true", metadataOnly: "true",
          updateFileId: fbIdOf(item.raw), updateFileName: name,
          showToStudents: String(showToStudents ?? true), allowDownload: String(allowDownload ?? false),
        }).forEach(([field, value]) => fd.append(field, value));
        await entityApi.updateEntity(type, selectedNode.id, fd);
      }
    } catch (err) {
      return `Not renamed: ${getUploadErrorMessage(err)}`;
    }
    if (item.entry) fbFollow(item.entry, name);
    await fetchAndRefresh(selectedNode);
    showSuccessToast(`Renamed to “${name}”`);
    return "";
  };

  /** Delete things the server has, one after the other. Resolves to what
   *  couldn't be deleted and why, or "". */
  const fbDeleteSaved = async (keys: string[], onStep: (done: number) => void): Promise<string> => {
    if (!selectedNode) return "";
    const type = selectedNode.type as any, nodeId = selectedNode.id;
    const { at, path, folders } = fbServerPlace();
    // A group takes the groups in it along, and those may be picked as well.
    const gone = new Set<any>();
    const once = (call: (x: any) => Promise<unknown>) => async (x: any) => {
      if (gone.has(x)) return;
      await call(x);
      gone.add(x);
    };
    const del = {
      folder: once(async f => {
        const why = fbOutOfReach(folders.filter(x => !gone.has(x)), f);
        if (why) throw new Error(why);
        await entityApi.deleteFolder(type, nodeId, { ...at, folderName: f.name, folderPath: path.join("/") });
      }),
      file: once(f => entityApi.deleteFile(type, nodeId, { ...at, folderPath: path.join("/"), action: "deleteFile", updateFileId: fbIdOf(f) })),
      page: once(p => entityApi.deletePage(type, nodeId, fbIdOf(p), { ...at, folderPath: path })),
      // A group is only what its items say: it is gone when they are.
      group: async ({ groupId }: { groupId: string }) => {
        for (const g of fbGroupsIn(groupId)) {
          const inIt = fbReadPedagogyAt([], g.groupId);
          for (const f of inIt.folders) await del.folder(f);
          for (const f of inIt.files) await del.file(f);
          for (const p of inIt.pages) await del.page(p);
          fbFollow(fbGroupEntry(g));
          if (uploadGroupId === g.groupId) { setUploadGroupId(undefined); setUploadGroupName(undefined); }
        }
      },
    };
    const failed: string[] = [];
    let done = 0;
    for (const item of fbSavedHere().filter(x => keys.includes(x.key))) {
      try {
        await del[item.kind](item.raw);
        if (item.entry) fbFollow(item.entry);
      } catch (err) {
        failed.push(`“${item.name}” (${getUploadErrorMessage(err)})`);
      }
      onStep(++done);
    }
    await fetchAndRefresh(selectedNode);
    const ok = done - failed.length;
    if (ok) showSuccessToast(`${ok} item${ok !== 1 ? "s" : ""} deleted`);
    return failed.join("; ");
  };

  /** Count all folders + file-upload entries (for progress tracking) */
  const fbFlattenTree = (
    nodes: VirtualFolderItem[],
    basePath: string[],
    result: Array<{ serverPath: string[]; files: VirtualFolderFile[] }> = [],
  ) => {
    for (const n of nodes) {
      const p = [...basePath, n.name.trim()];
      result.push({ serverPath: p, files: n.files });
      fbFlattenTree(n.children, p, result);
    }
    return result;
  };

  /** Count total items for unsaved-changes check. Considers both the
   *  root virtual tree AND virtual additions stored at non-root paths. */
  const fbHasWork = (): boolean => {
    if (virtualFolders.length > 0 || fbRootFiles.length > 0) return true;
    for (const k in fbVirtualByPath) {
      const v = fbVirtualByPath[k];
      if (v && (v.folders.length > 0 || v.files.length > 0)) return true;
    }
    return false;
  };

  /** Count total deep folders + files across both stores. */
  const fbCountAll = () => {
    const countFiles = (nodes: VirtualFolderItem[]): number =>
      nodes.reduce((s, n) => s + n.files.length + countFiles(n.children), 0);
    const countFolders = (nodes: VirtualFolderItem[]): number =>
      nodes.reduce((s, n) => s + 1 + countFolders(n.children), 0);

    let folderTotal = countFolders(virtualFolders);
    let fileTotal   = countFiles(virtualFolders) + fbRootFiles.length;
    for (const k in fbVirtualByPath) {
      const v = fbVirtualByPath[k];
      if (!v) continue;
      folderTotal += countFolders(v.folders);
      fileTotal   += countFiles(v.folders) + v.files.length;
    }
    return { folders: folderTotal, files: fileTotal };
  };

  // Legacy aliases used by existing code that hasn't changed
  const toggleVFExpanded = (id: string) =>
    setVirtualFolders(prev => prev.map(vf => vf.id === id ? { ...vf, isExpanded: !vf.isExpanded } : vf));
  const startEditVFName = (id: string) =>
    setVirtualFolders(prev => prev.map(vf => vf.id === id ? { ...vf, isEditingName: true, editNameValue: vf.name } : vf));
  const updateVFName = (id: string, val: string) =>
    setVirtualFolders(prev => prev.map(vf => vf.id === id ? { ...vf, editNameValue: val } : vf));
  const commitVFName = (id: string) =>
    setVirtualFolders(prev => prev.map(vf =>
      vf.id === id ? { ...vf, isEditingName: false, name: vf.editNameValue.trim() || vf.name } : vf));
  const cancelVFNameEdit = (id: string) =>
    setVirtualFolders(prev => prev.map(vf => vf.id === id ? { ...vf, isEditingName: false } : vf));
  const setVFDragOver = (id: string, over: boolean) =>
    setVirtualFolders(prev => prev.map(vf => vf.id === id ? { ...vf, isDragOver: over } : vf));
  const addFilesToVF = (folderId: string, files: File[]) =>
    setVirtualFolders(prev => prev.map(vf => {
      if (vf.id !== folderId) return vf;
      const existing = new Set(vf.files.map(f => f.file.name + f.file.size));
      const added = files.filter(f => !existing.has(f.name + f.size)).map(fbMakeVFF);
      return { ...vf, files: [...vf.files, ...added] };
    }));
  const removeFileFromVF = (folderId: string, fileId: string) =>
    setVirtualFolders(prev => prev.map(vf =>
      vf.id === folderId ? { ...vf, files: vf.files.filter(f => f.id !== fileId) } : vf));
  const startEditVFFile = (folderId: string, fileId: string) =>
    setVirtualFolders(prev => prev.map(vf => vf.id === folderId
      ? { ...vf, files: vf.files.map(f => f.id === fileId ? { ...f, isEditingName: true, editNameValue: f.displayName } : f) } : vf));
  const updateVFFileName = (folderId: string, fileId: string, val: string) =>
    setVirtualFolders(prev => prev.map(vf => vf.id === folderId
      ? { ...vf, files: vf.files.map(f => f.id === fileId ? { ...f, editNameValue: val } : f) } : vf));
  const commitVFFileName = (folderId: string, fileId: string) =>
    setVirtualFolders(prev => prev.map(vf => vf.id === folderId
      ? { ...vf, files: vf.files.map(f => f.id === fileId ? { ...f, isEditingName: false, displayName: f.editNameValue.trim() || f.displayName } : f) } : vf));
  const cancelVFFileEdit = (folderId: string, fileId: string) =>
    setVirtualFolders(prev => prev.map(vf => vf.id === folderId
      ? { ...vf, files: vf.files.map(f => f.id === fileId ? { ...f, isEditingName: false } : f) } : vf));

  const closeFolderBuilder = (goBack = true) => {
    setShowFolderBuilderModal(false);
    if (goBack) setShowNotionModal(true);
    setVirtualFolders([]);
    setFbRootFiles([]);
    setFbNavPath([]);
    setFbVirtualByPath({}); // Phase 1: also reset per-path virtual additions
    setFolderBuilderProgress({});
    setShowFolderUnsavedWarning(false);
  };

  const uploadVirtualFolders = async () => {
    if (!selectedNode || !fbHasWork()) return;
    const navState = getCurrentNavState();
    setFolderBuilderUploading(true);

    // Helper: upload a batch of files to a server path
    const uploadFileBatch = async (files: VirtualFolderFile[], serverPath: string[], progressKey: string, group = { groupId: uploadGroupId, groupName: uploadGroupName }) => {
      if (!files.length) return;
      const fd = new FormData();
      if (selectedNode.originalData) {
        fd.append("courses", selectedNode.originalData.courses || "");
        fd.append("topicId", selectedNode.originalData.topicId || "");
        fd.append("index", String(selectedNode.originalData.index || 0));
        fd.append("title", selectedNode.originalData.title || "");
      }
      fd.append("tabType", toBackendTab(activeTab));
      fd.append("subcategory", activeSubcategory);
      fd.append("isUpdate", "false");
      fd.append("showToStudents", "true");
      fd.append("allowDownload", "true");
      const fp = serverPath.join("/");
      if (fp) fd.append("folderPath", fp);
      // Tag uploads with the group context when the FolderBuilder was
      // opened via "+ Add resource to this group". Root-level files end
      // up rendered inside the group row via Coursecontent's grouping
      // logic; folder-nested files inherit their parent folder's group
      // anyway so the extra tag is a no-op there.
      if (group.groupId) fd.append("groupId", group.groupId);
      if (group.groupName) fd.append("groupName", group.groupName);
      files.forEach(({ file, displayName }) => {
        const ext = file.name.includes('.') ? '.' + file.name.split('.').pop() : '';
        const base = displayName.trim() || (file.name.includes('.') ? file.name.slice(0, file.name.lastIndexOf('.')) : file.name);
        const finalName = base + ext;
        const renamed = finalName !== file.name ? new window.File([file], finalName, { type: file.type }) : file;
        fd.append("files", renamed);
      });
      await entityApi.updateEntity(
        selectedNode.type as any, selectedNode.id, fd,
        (evt: any) => {
          if (evt?.total) {
            const pct = Math.min(Math.round((evt.loaded / evt.total) * 100), 98);
            setFolderBuilderProgress(prev => ({ ...prev, [progressKey]: pct }));
          }
        },
      );
      setFolderBuilderProgress(prev => ({ ...prev, [progressKey]: 100 }));
    };

    // Every item that could not be saved. The builder used to toast once per
    // failure and then still say "… created!", so a trainer whose video timed
    // out believed it was saved, found nothing, and uploaded it again.
    const failed: string[] = [];
    const note = (what: string, err: unknown) => failed.push(`${what} (${getUploadErrorMessage(err)})`);
    try {
      // 1️⃣  Upload root-level files (no folder needed)
      if (fbRootFiles.length > 0) {
        try { await uploadFileBatch(fbRootFiles, navState.currentFolderPath, "__root__"); }
        catch (err) { note(`${fbRootFiles.length} file${fbRootFiles.length > 1 ? 's' : ''} at this level`, err); }
      }

      // 2️⃣  Flatten tree → create each folder then upload its files
      const flat = fbFlattenTree(virtualFolders, navState.currentFolderPath);
      const initProgress: Record<string, number> = { __root__: 0 };
      flat.forEach((_, i) => { initProgress[`flat-${i}`] = 0; });
      setFolderBuilderProgress(initProgress);

      for (let i = 0; i < flat.length; i++) {
        const { serverPath, files } = flat[i];
        const folderName = serverPath[serverPath.length - 1];
        const parentPath = serverPath.slice(0, -1);
        try {
          // Pass through the group context so the new folder is tagged
          // with parentGroupId on the server when the FolderBuilder was
          // opened via a group's "+ Add resource" action. Top-level group
          // folders only — nested folders inside an existing folder don't
          // need parentGroupId (they inherit context from their parent).
          const isTopLevel = parentPath.length === 0;
          await createFolderWithName(
            folderName,
            parentPath,
            (isTopLevel && uploadGroupId)
              ? { parentGroupId: uploadGroupId, groupName: uploadGroupName }
              : undefined,
          );
          if (files.length > 0) {
            await uploadFileBatch(files, serverPath, `flat-${i}`);
          } else {
            setFolderBuilderProgress(prev => ({ ...prev, [`flat-${i}`]: 100 }));
          }
        } catch (err) {
          note(`"${folderName}"`, err);
        }
      }

      // 3️⃣  Upload virtual additions stored at non-root paths.
      //
      //     fbVirtualByPath holds the work the user did while standing
      //     inside an existing folder, a group anchor, or any descendant
      //     of those. The key encodes the path:
      //         "<groupName>⏎<seg1>/<seg2>/..."   (group-scoped, FB_GROUP_MARK)
      //         "<seg1>/<seg2>/..."                (no group)
      //         "<groupName>⏎"                     (group root, no segments)
      //
      //     We resolve the groupName back to a groupId by scanning the
      //     activity-root pedagogy state, then upload each addition at
      //     its correct server folderPath.
      const groupIdByName = new Map<string, string>();
      fbReadGroupsAtRoot().forEach(g => groupIdByName.set(g.groupName, g.groupId));

      const byPathEntries = Object.entries(fbVirtualByPath).filter(([, v]) =>
        v && (v.folders.length > 0 || v.files.length > 0)
      );
      for (const [pathKey, additions] of byPathEntries) {
        const markIdx = pathKey.indexOf(FB_GROUP_MARK);
        const groupPrefix = markIdx >= 0 ? pathKey.slice(0, markIdx) : "";
        const segmentsStr = markIdx >= 0 ? pathKey.slice(markIdx + 1) : pathKey;
        const basePath = segmentsStr ? segmentsStr.split("/").filter(Boolean) : [];
        const groupId = groupPrefix ? groupIdByName.get(groupPrefix) : undefined;
        // Combine the activity's current nav prefix (if any) with this key's
        // basePath. In practice the picker resets currentFolderPath to [] when
        // a group is in scope, but we honour it here for robustness.
        const serverBase = [...navState.currentFolderPath, ...basePath];

        // (a) loose files at this path
        if (additions.files.length > 0) {
          const progKey = `byPath-${pathKey}-files`;
          setFolderBuilderProgress(prev => ({ ...prev, [progKey]: 0 }));
          // Files dropped at the top of a group are tagged with THIS key's
          // group, not whatever uploadGroupId currently is: without the tag
          // they ended up outside the group.
          const intoGroup = groupId && basePath.length === 0 ? { groupId, groupName: groupPrefix } : undefined;
          try { await uploadFileBatch(additions.files, serverBase, progKey, intoGroup); }
          catch (err) { note(`${additions.files.length} file${additions.files.length > 1 ? 's' : ''} in "${serverBase[serverBase.length - 1] || 'this folder'}"`, err); }
        }

        // (b) folder tree at this path
        const flatByPath = fbFlattenTree(additions.folders, serverBase);
        for (let i = 0; i < flatByPath.length; i++) {
          const { serverPath, files: ffiles } = flatByPath[i];
          const folderName = serverPath[serverPath.length - 1];
          const parentPath = serverPath.slice(0, -1);
          try {
            // Tag with parentGroupId only when this folder is being created
            // at the group's root level (parent path equals serverBase and
            // serverBase reaches the group root itself, i.e. basePath = []).
            const isGroupRoot = groupId && basePath.length === 0 && parentPath.length === navState.currentFolderPath.length;
            await createFolderWithName(
              folderName,
              parentPath,
              isGroupRoot
                ? { parentGroupId: groupId, groupName: groupPrefix }
                : undefined,
            );
            const progKey = `byPath-${pathKey}-flat-${i}`;
            if (ffiles.length > 0) {
              setFolderBuilderProgress(prev => ({ ...prev, [progKey]: 0 }));
              await uploadFileBatch(ffiles, serverPath, progKey);
            } else {
              setFolderBuilderProgress(prev => ({ ...prev, [progKey]: 100 }));
            }
          } catch (err) {
            note(`"${folderName}"`, err);
          }
        }
      }

      await fetchAndRefresh(selectedNode);
      const { folders, files } = fbCountAll();
      closeFolderBuilder(false);
      if (failed.length) showErrorToast(`Not saved: ${failed.join('; ')}. Everything else was created.`);
      else showSuccessToast(`${folders} folder${folders !== 1 ? 's' : ''} · ${files} file${files !== 1 ? 's' : ''} created!`);
    } finally {
      setFolderBuilderUploading(false);
    }
  };

  const saveEditFolder = async () => {
    if (!editingFolder || !editFolderName.trim() || !selectedNode) return;
    try {
      const navState = getCurrentNavState();
      const response = await entityApi.updateFolder(
        selectedNode.type as any,
        selectedNode.id,
        {
          tabType: toBackendTab(activeTab),
          subcategory: activeSubcategory,
          folderName: editFolderName.trim(),
          folderPath: navState.currentFolderPath.join("/"),
          originalFolderName: editingFolder.name,
          courses: selectedNode.originalData?.courses || "",
          topicId: selectedNode.originalData?.topicId || "",
          action: "updateFolder",
          tags: folderTags.map((t) => ({ tagName: t.tagName, tagColor: t.tagColor })) // ← ADD THIS
        }
      );
      await fetchAndRefresh(selectedNode);
      setShowCreateFolderModal(false);
      setEditingFolder(null);
      setEditFolderName("");
      setFolderTags([]);
      showSuccessToast("Updated successfully");
    } catch {
      showErrorToast("Failed to update folder");
      await refreshContentData(selectedNode);
    }
  };

  // deleteFolder — replace both refresh calls
  const deleteFolder = async (folder: FolderItem) => {
    if (!selectedNode) return;
    setIsDeleting(true);
    try {
      const pathParts = (folder.folderPath || folder.name).split("/").filter(Boolean);
      const folderName = pathParts.pop();
      await entityApi.deleteFolder(selectedNode.type as any, selectedNode.id, {
        tabType: toBackendTab(activeTab),
        subcategory: activeSubcategory,
        folderName: folderName || "",
        folderPath: pathParts.join("/"),
        courses: selectedNode.originalData?.courses || "",
        action: "deleteFolder",
      });
      await fetchAndRefresh(selectedNode);       // ← server fetch first
      setShowDeleteConfirm(false);
      setDeleteTarget(null);
      showSuccessToast(`Folder "${folder.name}" deleted!`);
    } catch {
      showErrorToast("Failed to delete folder");
      await fetchAndRefresh(selectedNode);
    } finally {
      setIsDeleting(false);
    }
  };

  // deleteFile — replace refresh call
  const deleteFile = async (fileId: string) => {
    if (!selectedNode) return;
    setIsDeleting(true);
    try {
      const navState = getCurrentNavState();
      await entityApi.deleteFile(selectedNode.type as any, selectedNode.id, {
        tabType: toBackendTab(activeTab),
        subcategory: activeSubcategory,
        folderPath: navState.currentFolderPath.join("/"),
        action: "deleteFile",
        updateFileId: fileId,
      });
      await fetchAndRefresh(selectedNode);       // ← server fetch first
      setShowDeleteConfirm(false);
      setDeleteTarget(null);
      showSuccessToast("File deleted!");
    } catch {
      showErrorToast("Failed to delete file");
    } finally {
      setIsDeleting(false);
    }
  };

  // "Yes" on the Hide / Show question: save fileSettings.showToStudents for the
  // file, page or folder (the server finds it by id anywhere in this
  // subcategory), then reload the list so its "Hidden" tag follows.
  const confirmVisibility = async () => {
    if (!selectedNode || !visibilityTarget) return;
    const { id, kind, hide } = visibilityTarget;
    setIsSavingVisibility(true);
    try {
      await setResourceVisibility(selectedNode.type as any, selectedNode.id, {
        tabType: toBackendTab(activeTab),
        subcategory: activeSubcategory,
        itemId: id,
        show: !hide,
      });
      await fetchAndRefresh(selectedNode);
      setVisibilityTarget(null);
      const what = kind === "folder" ? "Folder" : kind === "page" ? "Page" : "File";
      showSuccessToast(hide ? `${what} hidden from students` : `${what} shown to students`);
    } catch {
      showErrorToast(hide ? "Could not hide it from students" : "Could not show it to students");
    } finally {
      setIsSavingVisibility(false);
    }
  };

  // handleDeletePage — replace refresh call


  // ── "Add URL" and "Upload reference" ──
  /** Closing one of them goes back to "Add a new resource", where it was chosen. */
  const backToPicker = () => { setAddWindow(null); setShowNotionModal(true); };

  /** Saves what one of them made, where the page is. Resolves to why it couldn't, or "". */
  const saveNewResource = async (fields: Record<string, string>, files: File[], done: string, onProgress?: (pct: number) => void): Promise<string> => {
    if (!selectedNode) return "Choose a topic first.";
    const { courses, topicId, index } = selectedNode.originalData ?? {};
    const formData = new FormData();
    Object.entries({
      courses: courses || "", topicId: topicId || "", index: String(index || 0),
      tabType: toBackendTab(activeTab),
      subcategory: activeSubcategory,
      folderPath: getCurrentNavState().currentFolderPath.join("/"),
      isUpdate: "false",
      showToStudents: "true",
      allowDownload: "true",
      // Opened by a group's own "Add resource": it goes into that group.
      groupId: uploadGroupId ?? "", groupName: uploadGroupName ?? "",
      ...fields,
    }).forEach(([field, value]) => { if (value) formData.append(field, value); });
    files.forEach(f => formData.append("files", f));
    try {
      await entityApi.updateEntity(
        selectedNode.type as any, selectedNode.id, formData,
        // The bytes are up before the server has stored them: 100% is for "saved".
        evt => { if (evt.total) onProgress?.(Math.min(Math.round((evt.loaded / evt.total) * 100), 98)); },
      );
    } catch (err) {
      return getUploadErrorMessage(err);
    }
    onProgress?.(100);
    await fetchAndRefresh(selectedNode);
    setAddWindow(null);
    showSuccessToast(done);
    return "";
  };
  const addLink = ({ url, name, description }: { url: string; name: string; description: string }) =>
    saveNewResource({ fileUrl: url, fileName: name, fileType: "url/link", fileDescription: description }, [], "URL added!");
  const uploadReference = (files: File[], description: string, onProgress: (pct: number) => void) =>
    saveNewResource({ selectedFileType: "reference", fileDescription: description }, files, files.length === 1 ? "Reference uploaded!" : `${files.length} references uploaded!`, onProgress);

  // Drain any pending "remove existing file" AND "remove existing folder"
  // actions queued by the modal's X buttons. Files first (so individual file
  // deletes succeed before any cascading folder delete touches them), then
  // folders (which cascade-delete contents on the server). Errors are swallowed
  // per-entry so a single failure can't block the rest of the save.
  const processPendingDeletions = async (modalBasePath: string[]) => {
    if (!selectedNode) return;

    // ── File deletions ─────────────────────────────────────────────────────
    const filesPending = editPendingDeletionsRef.current;
    for (const del of filesPending) {
      if (!del.fileId) continue;
      const absPath = [...modalBasePath, ...del.path].filter(Boolean).join("/");
      try {
        await entityApi.deleteFile(selectedNode.type as any, selectedNode.id, {
          tabType: toBackendTab(activeTab),
          subcategory: activeSubcategory,
          folderPath: absPath,
          action: "deleteFile",
          updateFileId: del.fileId,
        });
      } catch {
        // continue with the remaining deletions
      }
    }
    editPendingDeletionsRef.current = [];

    // ── Folder deletions (cascade on server) ───────────────────────────────
    const foldersPending = editPendingFolderDeletionsRef.current;
    for (const del of foldersPending) {
      // For folders: del.path is the folder's PARENT path (matching the
      // signature of the modal's deleteFolderAtPath helper). Build the
      // absolute parent path the same way file deletions do.
      const absParentPath = [...modalBasePath, ...del.path].filter(Boolean).join("/");
      try {
        await entityApi.deleteFolder(selectedNode.type as any, selectedNode.id, {
          tabType: toBackendTab(activeTab),
          subcategory: activeSubcategory,
          folderName: del.name,
          folderPath: absParentPath,
          courses: selectedNode.originalData?.courses || "",
          action: "deleteFolder",
        });
      } catch {
        // continue with the remaining deletions
      }
    }
    editPendingFolderDeletionsRef.current = [];
  };

  const handleFileUploadModalSubmit = async (
    incomingFiles: File[],
    groupName: string,
    description: string,
    targetFolderPath?: string[],
    onProgress?: (pct: number) => void,
    options?: UploadOptions,
  ) => {
    if (!selectedNode) return;

    // Path that represents the modal's working root on the server. For folder
    // edit this is forced to the folder being edited so deletions/uploads
    // resolve to the right server location.
    const modalBasePath = uploadModalForcedPath ?? getCurrentNavState().currentFolderPath;

    // An edit's state stays until the window closes (onSuccess, onClose). Cleared
    // here, the window turned into an empty "Upload files" while it was saving, and
    // trying again after a failed upload sent the files to the page's own folder.

    // ── EDIT MODE: file update (opened via "Update" on a file row) ─────────────
    if (updateFileId) {
      // Special case: the user removed the existing file with X and didn't
      // drop a replacement → treat as a pure delete of the resource.
      const pending = editPendingDeletionsRef.current;
      const fileWasRemoved = pending.some(p => p.fileId === updateFileId);
      if (fileWasRemoved && incomingFiles.length === 0) {
        try {
          await entityApi.deleteFile(selectedNode.type as any, selectedNode.id, {
            tabType: toBackendTab(updateTabType),
            subcategory: updateSubcategory,
            folderPath: modalBasePath.join("/"),
            action: "deleteFile",
            updateFileId,
          });
          await fetchAndRefresh(selectedNode);
          showSuccessToast("File deleted!");
        } catch (err: any) {
          const msg = axios.isAxiosError(err)
            ? (typeof err.response?.data?.message === "string" ? err.response?.data?.message : JSON.stringify(err.response?.data ?? err.message))
            : (err?.message || String(err));
          showErrorToast(`Delete failed: ${msg}`);
        }
        setUpdateFileId(null);
        clearUploadModalEditState();
        return;
      }
      const navState = getCurrentNavState();
      const formData = new FormData();
      if (selectedNode?.originalData) {
        formData.append("courses", selectedNode.originalData.courses || "");
        formData.append("topicId", selectedNode.originalData.topicId || "");
        formData.append("index", String(selectedNode.originalData.index || 0));
        formData.append("title", selectedNode.originalData.title || "");
      }
      formData.append("tabType", toBackendTab(updateTabType));
      formData.append("subcategory", updateSubcategory);
      formData.append("isUpdate", "true");
      formData.append("updateFileId", updateFileId);
      const isMetaOnly = incomingFiles.length === 0;
      formData.append("metadataOnly", String(isMetaOnly));
      if (incomingFiles.length > 0) {
        // Build replacement file with the user-entered name
        const f = incomingFiles[0];
        const ext = f.name.includes(".") ? "." + f.name.split(".").pop() : "";
        // Drop only the real extension — "1.ModifiedBinarySearch" keeps its dot.
        const typed = groupName || f.name;
        const newBaseName = ext && typed.toLowerCase().endsWith(ext.toLowerCase()) ? typed.slice(0, -ext.length) : typed;
        const finalName = newBaseName + ext;
        const outFile = finalName !== f.name ? new window.File([f], finalName, { type: f.type }) : f;
        formData.append("files", outFile);
        formData.append("updateFileName", finalName);
      } else {
        formData.append("updateFileName", groupName.trim());
      }
      const fShow = options?.showToStudent ?? true;
      const fDl   = options?.allowDownload ?? false;
      formData.append("showToStudents", String(fShow));
      formData.append("allowDownload", String(fDl));
      const fp = navState.currentFolderPath.join("/");
      if (fp) formData.append("folderPath", fp);
      formData.append("fileDescription", description); // "": it was taken out
      try {
        await entityApi.updateEntity(
          selectedNode.type as any, selectedNode.id, formData,
          onProgress ? (evt) => { if (evt.total) onProgress(Math.min(Math.round((evt.loaded / evt.total) * 100), 98)); } : undefined,
        );
        onProgress?.(100);
        await fetchAndRefresh(selectedNode);
      } catch (err: any) {
        const msg = axios.isAxiosError(err)
          ? (typeof err.response?.data?.message === "string" ? err.response?.data?.message : JSON.stringify(err.response?.data ?? err.message))
          : (err?.message || String(err));
        throw new Error(getUploadErrorMessage(err));
      }
      return;
    }

    // ── EDIT MODE: folder rename + deletions + optional new files ─────────────
    if (editingFolder && uploadModalEditMode) {
      const navState = getCurrentNavState();
      const newName = groupName.trim();
      // 1. Rename the folder if the name changed (rename uses the folder's
      //    parent path, which is the page's nav state — NOT modalBasePath which
      //    points at the folder itself).
      if (newName && newName !== editingFolder.name) {
        try {
          await entityApi.updateFolder(
            selectedNode.type as any,
            selectedNode.id,
            {
              tabType: toBackendTab(activeTab),
              subcategory: activeSubcategory,
              folderName: newName,
              folderPath: navState.currentFolderPath.join("/"),
              originalFolderName: editingFolder.name,
              courses: selectedNode.originalData?.courses,
              topicId: selectedNode.originalData?.topicId,
              index: selectedNode.originalData?.index,
              title: selectedNode.originalData?.title,
            },
          );
        } catch (err: any) {
          throw new Error(getUploadErrorMessage(err));
        }
      }
      // 2. Apply any pending deletions of files inside this folder.
      await processPendingDeletions(modalBasePath);
      // 3. If the user didn't add any new files, we're done — refresh and close.
      if (incomingFiles.length === 0) {
        await fetchAndRefresh(selectedNode);
        return;
      }
      // 4. Otherwise fall through to the upload logic below, which will push
      //    the new files to the folder (modal already resolved their server path).
    }

    // ── EDIT MODE: group edit OR plain "save with no new content" ─────────────
    // When we get here in edit mode (editMode true, not a single-file edit, no
    // editingFolder), the user is editing a group. We still need to flush any
    // pending deletions even if no new files are being uploaded.
    if (uploadModalEditMode && !editingFolder && !updateFileId) {
      const hadDeletions =
        editPendingDeletionsRef.current.length > 0 ||
        editPendingFolderDeletionsRef.current.length > 0;
      await processPendingDeletions(modalBasePath);
      if (incomingFiles.length === 0) {
        // A renamed group. The modal sends the new name in this last call,
        // after its uploads, so the files just added are renamed too.
        const newGroupName = groupName.trim();
        const renameGroup = !!uploadGroupId && !!newGroupName && newGroupName !== (uploadGroupName ?? "").trim();
        if (renameGroup) {
          try {
            await entityApi.updateGroup(selectedNode.type as any, selectedNode.id, {
              tabType: toBackendTab(activeTab),
              subcategory: activeSubcategory,
              groupId: uploadGroupId!,
              groupName: newGroupName,
              courses: selectedNode.originalData?.courses,
              topicId: selectedNode.originalData?.topicId,
              index: selectedNode.originalData?.index,
              title: selectedNode.originalData?.title,
            });
          } catch (err: any) {
            throw new Error(getUploadErrorMessage(err));
          }
        }
        if (hadDeletions || renameGroup) await fetchAndRefresh(selectedNode);
        return;
      }
      // Has new files → fall through to add-to-group flow below.
    }

    // ── CREATE / ADD TO GROUP mode ─────────────────────────────────────────────
    if (!incomingFiles.length) return;
    // Use the targetFolderPath from the modal's navigation; fall back to page nav state
    const resolvedPath = targetFolderPath ?? getCurrentNavState().currentFolderPath;
    const isGroup = incomingFiles.length > 1;
    // The modal is the sole authority on group membership. If it didn't pass parentGroupId,
    // the files are NOT part of any group (e.g. nested files inside a folder, or single-file uploads).
    const groupId = options?.parentGroupId;

    // Rename each file to carry the user-typed name (single file only). Not in
    // an edit: there the name is the folder's or group's, and a file added
    // while editing keeps its own (it used to be renamed to the folder's name).
    const renamed = incomingFiles.map((f) => {
      if (!isGroup && groupName && !uploadModalEditMode) {
        const ext = f.name.includes(".") ? "." + f.name.split(".").pop() : "";
        // Strip the extension only when the user actually typed it (e.g.
        // "file.docx" + ".docx"). Any other dot is part of the name:
        // "1.ModifiedBinarySearch" used to be cut to "1" → "1.pptx".
        const baseName = ext && groupName.toLowerCase().endsWith(ext.toLowerCase())
          ? groupName.slice(0, -ext.length)
          : groupName;
        const finalName = baseName + ext;
        return finalName !== f.name ? new window.File([f], finalName, { type: f.type }) : f;
      }
      return f;
    });

    const formData = new FormData();
    if (selectedNode.originalData) {
      formData.append("courses", selectedNode.originalData.courses || "");
      formData.append("topicId", selectedNode.originalData.topicId || "");
      formData.append("index", String(selectedNode.originalData.index || 0));
      formData.append("title", selectedNode.originalData.title || "");
    }
    formData.append("tabType", toBackendTab(activeTab));
    formData.append("subcategory", activeSubcategory);
    formData.append("isUpdate", "false");
    formData.append("showToStudents", String(options?.showToStudent ?? true));
    formData.append("allowDownload", String(options?.allowDownload ?? false));
    if (options?.createdAt) formData.append("createdAt", options.createdAt);
    if (description) formData.append("fileDescription", description);
    if (groupId) formData.append("groupId", groupId);
    if (options?.outerGroupId) formData.append("parentGroupId", options.outerGroupId);
    // groupName for DB: use options.groupName (set for new groups only; undefined for existing groups)
    if (options?.groupName) formData.append("groupName", options.groupName);
    const fp = resolvedPath.join("/");
    if (fp) formData.append("folderPath", fp);
    renamed.forEach(f => formData.append("files", f));

    try {
      const response = await entityApi.updateEntity(
        selectedNode.type as any,
        selectedNode.id,
        formData,
        onProgress
          ? (evt) => {
            if (evt.total) {
              const pct = Math.min(Math.round((evt.loaded / evt.total) * 100), 98);
              onProgress(pct);
            }
          }
          : undefined,
      );
      if (response.data) {
        onProgress?.(100);
        await fetchAndRefresh(selectedNode);
        // No success toast here — the modal already showed a single optimistic toast before closing.
      }
    } catch (err: any) {
      // The modal owns failure state and must not treat this request as saved.
      throw new Error(getUploadErrorMessage(err));
    }
  };

  const buildFullHierarchyInfo = useCallback((): HierarchyInfo | undefined => {
    if (!selectedNode || !courseData.length) return undefined;
    const findNodePath = (nodes: CourseNode[], targetId: string, path: CourseNode[] = []): CourseNode[] | null => { for (const node of nodes) { if (node.id === targetId) return [...path, node]; if (node.children?.length) { const found = findNodePath(node.children, targetId, [...path, node]); if (found) return found; } } return null; };
    const path = findNodePath(courseData, selectedNode.id) ?? [selectedNode];
    const navState = getCurrentNavState();
    const courseNode = path.find((n) => n.type === "course"); const moduleNode = path.find((n) => n.type === "module"); const submoduleNode = path.find((n) => n.type === "submodule"); const topicNode = path.find((n) => n.type === "topic"); const subtopicNode = path.find((n) => n.type === "subtopic");
    return {
      courseId: courseNode?.id ?? courseData[0]?.id ?? "",
      courseName: courseNode?.name ?? courseStructureResponse?.data?.courseName ?? "",
      moduleId: moduleNode?.id, moduleName: moduleNode?.name,
      subModuleId: submoduleNode?.id, subModuleName: submoduleNode?.name,
      topicId: topicNode?.id, topicName: topicNode?.name,
      subTopicId: subtopicNode?.id, subTopicName: subtopicNode?.name,
      tabType: activeTab ?? undefined,
      subcategory: activeSubcategory || undefined,
      folderPath: navState.currentFolderPath.length > 0 ? navState.currentFolderPath : undefined,
      folderId: navState.currentFolderId ?? undefined,
      nodeType: selectedNode.type,
      // Group context — populated when the picker was opened from a group's
      // "Add" action. Carries through to entityApi.createPage so the new
      // page is attached to that group instead of the activity root.
      groupId: uploadGroupId,
      groupName: uploadGroupName,
    };
  }, [selectedNode, courseData, courseStructureResponse, activeTab, activeSubcategory, getCurrentNavState, uploadGroupId, uploadGroupName]);

  // Course › module › … › tab › element — where the Upload files and Create
  // folders windows save, before any folder (each adds its own folders).
  const resourcePlaceTrail = (): string[] => {
    const hi = buildFullHierarchyInfo();
    const subLabel = activeTab
      ? (subcategories as Record<string, { key: string; label: string }[] | undefined>)[activeTab]?.find(sc => sc.key === activeSubcategory)?.label
      : undefined;
    return [hi?.courseName, hi?.moduleName, hi?.subModuleName, hi?.topicName, hi?.subTopicName, hi?.tabType?.replace(/_/g, ' '), subLabel || hi?.subcategory]
      .filter((c): c is string => !!c);
  };

  // The same with the group and the folders the page is in: the path line of the
  // "Add a new resource", page editor and URL / Reference windows.
  const buildFullPathCrumbs = (): Array<{ label: string }> =>
    [...resourcePlaceTrail(), uploadGroupName, ...(getCurrentNavState().currentFolderPath ?? [])]
      .filter((label): label is string => !!label)
      .map(label => ({ label }));

  const initiateFileUpdate = (file: UploadedFile, tabType: "I_Do" | "We_Do" | "You_Do", subcategory: string) => {
    setUpdateFileId(file.id);
    setUpdateTabType(tabType);
    setUpdateSubcategory(subcategory);

    // Open FileUploadModal pre-filled with the file's existing data
    setUploadModalEditMode(true);
    setUploadModalInitialName(file.name || "");
    setUploadModalInitialDesc(file.description || "");
    setUploadModalInitialShow(file.fileSettings?.showToStudents ?? true);
    setUploadModalInitialDl(file.fileSettings?.allowDownload ?? false);
    setUploadModalLinkUrl(isLinkFile(file) ? String((file.url as any)?.base ?? file.url ?? "") : undefined);

    // Seed the existing file as a single row in the modal explorer. Path is
    // empty because for single-file edit the modal's currentFolderPath already
    // resolves to the file's parent (the page's nav state at the time Edit was clicked).
    const filePath: string[] = [];
    setUploadModalInitialFiles([{ name: file.name || "", size: file.size, path: filePath }]);
    setUploadModalInitialFolders([]);
    // Track the fileId so onDeleteFile can route to the right server delete.
    editExistingFileIdMapRef.current = {
      [`${file.name || ""}::${filePath.join("/")}`]: file.id,
    };
    editPendingDeletionsRef.current = [];
    editPendingFolderDeletionsRef.current = [];

    setShowFileUploadModal(true);
  };
  // The students' raised hands, in a viewer whose type has Private help on (Course Setup)
  const raisedHands = (type: HelpKind, fileId: string, look?: string) => (
    <PrivateHelp teacher kind={helpKindOf(courseStructureResponse?.data?.resourcesType, type)} courseId={courseId || ""} fileId={fileId} className={look} />
  );
  // Where an open file is, across the top of its viewer, as the student sees it:
  // Course › Module › Topic › I Do › Learning Resources › PPT
  const viewerTrail = (kind: string): string[] => [
    ...breadcrumbs.filter(b => b.type !== "dashboard" && b.type !== "courses").map(b => b.label),
    activeTab?.replace("_", " "),
    activeTab && subcategories[activeTab]?.find(s => s.key === activeSubcategory)?.label.replace(/_/g, " ").replace(/\b[a-z]/g, c => c.toUpperCase()),
    kind,
  ].filter((x): x is string => !!x?.trim());
  const handleFileClick = (file: UploadedFile, tabType: "I_Do" | "We_Do" | "You_Do" | null, subcategory: string) => {
    const fileUrl = typeof file.url === "string" ? file.url : (file.url as any)?.base || "";
    if (!fileUrl) { alert("File URL is missing"); return; }

    const name = (file.name || "").toLowerCase();
    const type = (file.type || "").toLowerCase();

    // URL/link handling
    if (type.includes("url") || type.includes("link")) {
      window.open(fileUrl, "_blank", "noopener,noreferrer");
      return;
    }

    // PDF handling
    if (name.endsWith(".pdf") || type.includes("pdf")) {
      setCurrentPDFUrl(fileUrl);
      setCurrentPDFName(file.name);
      setCurrentPDFFileId(file.id);
      setShowPDFViewer(true);
      return;
    }

    // PowerPoint handling
    if (name.endsWith(".ppt") || name.endsWith(".pptx") || type.includes("presentation")) {
      setCurrentPPTUrl(fileUrl);
      setCurrentPPTName(file.name);
      setCurrentPPTFileId(file.id);
      setShowPPTViewer(true);
      return;
    }

    // Video handling
    const videoExts = [".mp4", ".avi", ".mov", ".mkv", ".webm"];
    if (type.includes("video") || videoExts.some((e) => name.endsWith(e))) {
      const all = extractVideos(selectedNode!);
      const idx = all.findIndex((v) => v.id === file.id || v.fileName === file.name);
      setCurrentVideoUrl(fileUrl);
      setCurrentVideoName(file.name);
      setCurrentVideoFileId(file.id);
      setCurrentVideoResolutions(file.availableResolutions || []);
      setCurrentVideoFileUrlMap(file.fileUrlMap || {});
      setVideoPlaylist(all);
      setCurrentVideoIndex(idx >= 0 ? idx : 0);
      setShowVideoViewer(true);
      return;
    }

    // ZIP handling
    const zipExts = [".zip", ".rar", ".7z", ".tar", ".gz"];
    if (type.includes("zip") || zipExts.some((e) => name.endsWith(e))) {
      setCurrentZipUrl(fileUrl);
      setCurrentZipName(file.name);
      setCurrentZipFileId(file.id);
      setShowZipViewer(true);
      return;
    }

    // Word document handling (.docx / .doc / .ocx stored by backend)
    const wordExts = [".docx", ".doc", ".odt", ".rtf", ".ocx"];
    if (type.includes("wordprocessingml") || type.includes("msword") || type.includes("opendocument.text") || wordExts.some((e) => name.endsWith(e))) {
      setCurrentWordUrl(fileUrl);
      setCurrentWordName(file.name);
      setCurrentWordFileId(file.id);
      setShowWordViewer(true);
      return;
    }

    // Plain text handling
    if (name.endsWith(".txt") || type.includes("text/plain")) {
      setCurrentTxtUrl(fileUrl);
      setCurrentTxtName(file.name);
      setCurrentTxtFileId(file.id);
      setShowTxtViewer(true);
      return;
    }

    // IMAGE handling
    const imageExts = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg"];
    if (type.includes("image") || imageExts.some((e) => name.endsWith(e))) {
      const allImages = extractImages(selectedNode!);
      const idx = allImages.findIndex((img) => img.id === file.id);
      setCurrentImageUrl(fileUrl);
      setCurrentImageName(file.name);
      setCurrentImageFileId(file.id);
      setImagePlaylist(allImages);
      setCurrentImageIndex(idx >= 0 ? idx : 0);
      setShowImageViewer(true);
      return;
    }

    // Default: open in new tab
    window.open(fileUrl, "_blank");
  };

  const extractVideos = (node: CourseNode): VideoItem[] => {
    const videos: VideoItem[] = []; if (!node.originalData?.pedagogy) return videos;
    const process = (section: any) => { if (!section) return; Object.values(section).forEach((sub: any) => { sub?.files?.forEach((f: any) => { if (f.isVideo || f.fileType?.includes("video")) { const url = typeof f.fileUrl === "string" ? f.fileUrl : f.fileUrl?.base || ""; const rawMap: Record<string, string> = typeof f.fileUrl === "object" && f.fileUrl !== null ? f.fileUrl : {}; const resNames: string[] = f.availableResolutions?.length ? f.availableResolutions : Object.keys(rawMap).filter(k => rawMap[k]); videos.push({ id: f._id || `${Date.now()}`, title: f.fileName, fileName: f.fileName, fileUrl: url, availableResolutions: resNames, fileUrlMap: rawMap, isVideo: true }); } }); }); };
    process(node.originalData.pedagogy.I_Do); process(node.originalData.pedagogy.We_Do); process(node.originalData.pedagogy.You_Do);
    return videos;
  };


  // Add this helper function to extract all images from a node
  const extractImages = (node: CourseNode): Array<{ id: string; title: string; fileUrl: string }> => {
    const images: Array<{ id: string; title: string; fileUrl: string }> = [];
    if (!node.originalData?.pedagogy) return images;

    const process = (section: any) => {
      if (!section) return;
      Object.values(section).forEach((sub: any) => {
        // Process files
        sub?.files?.forEach((f: any) => {
          const fileName = (f.fileName || "").toLowerCase();
          const fileType = (f.fileType || "").toLowerCase();

          // Check if it's an image
          const imageExtensions = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg"];
          const isImage = fileType.includes("image") || imageExtensions.some(ext => fileName.endsWith(ext));

          if (isImage) {
            const url = typeof f.fileUrl === "string" ? f.fileUrl : f.fileUrl?.base || "";
            images.push({
              id: f._id || `${Date.now()}`,
              title: f.fileName || "Untitled Image",
              fileUrl: url,
            });
          }
        });
      });
    };

    process(node.originalData.pedagogy.I_Do);
    process(node.originalData.pedagogy.We_Do);
    process(node.originalData.pedagogy.You_Do);

    return images;
  };
  const addTag = async (name: string, color: string = "#FB923C") => { if (!name || folderTags.some((t) => t.tagName === name)) return; setLoading(true); setSuccess(false); await new Promise((r) => setTimeout(r, 500)); setFolderTags((prev) => [...prev, { tagName: name, tagColor: color }]); setCurrentTag(""); setLoading(false); setSuccess(true); };
  const removeTag = (i: number) => setFolderTags((prev) => prev.filter((_, idx) => idx !== i));
  const doDeletePage = async (pageId: string, name: string) => {
    if (!selectedNode) return;
    setIsDeleting(true);
    try {
      const navState = getCurrentNavState();
      await entityApi.deletePage(
        selectedNode.type as "module" | "submodule" | "topic" | "subtopic",
        selectedNode.id,
        pageId,
        {
          tabType: toBackendTab(activeTab),
          subcategory: activeSubcategory,
          folderPath: navState.currentFolderPath.length > 0
            ? navState.currentFolderPath.join(",")
            : "",
        }
      );
      await fetchAndRefresh(selectedNode);
      setShowDeleteConfirm(false);
      setDeleteTarget(null);
      showSuccessToast(`Page "${name}" deleted`);
    } catch (err) {
      console.error("Delete page failed:", err);
      showErrorToast("Failed to delete page. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeletePage = async (pageId: string, name: string) => {
    if (!selectedNode) return;
    // Remove the confirm() alert — use the modal instead
    setDeleteTarget({ type: "file", item: { id: pageId, isPage: true }, name });
    setShowDeleteConfirm(true);
  };
  useEffect(() => {
    if (courseStructureResponse?.data && !hasInitialized.current) {
      hasInitialized.current = true;
      const transformed = transformToCourseNodes(courseStructureResponse.data);
      setCourseData(transformed);

      // Only expand root node once
      const savedExpanded = getLS("lms_expanded_nodes");
      if (!savedExpanded) {
        setExpandedNodes(new Set([courseStructureResponse.data._id]));
      } else {
        try {
          setExpandedNodes(new Set(JSON.parse(savedExpanded)));
        } catch {
          setExpandedNodes(new Set([courseStructureResponse.data._id]));
        }
      }
      setIsSidebarLoading(false);

    }
  }, [courseStructureResponse?.data]);

  // ── Auto-select: first module → deepest leaf, first section, first subcategory ─────
  const hasAutoSelected = useRef(false);
  useEffect(() => {
    // Skip auto-select entirely when the URL already tells us where to go —
    // otherwise this fires first and slams the tab to I Do, and the later
    // URL-restore useEffect's setState can lose the race in some renders.
    // fromAnalytics = Back from reviewSubmission with a preserved tab.
    // nodeId       = deep-linked node from a notification / return URL.
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("fromAnalytics") === "true" || sp.get("nodeId")) return;
    }
    // The section to land on is the first the course configured -- a course with
    // no I Do activities but some We Do ones used to fail this guard outright
    // and never auto-select at all.
    const firstTab = (["I_Do", "We_Do", "You_Do"] as const)
      .find((t) => subcategories[t].length > 0);

    // Only run once, after courseData and subcategories are ready, and no node selected yet
    if (
      hasAutoSelected.current ||
      !courseData.length ||
      selectedNode ||
      !firstTab
    ) return;

    // Helper: walk down first child at each level until no more children
    const getDeepestFirstLeaf = (node: CourseNode): CourseNode => {
      if (!node.children || node.children.length === 0) return node;
      return getDeepestFirstLeaf(node.children[0]);
    };

    // courseData[0] = the course root; its first child = first module
    const firstModule = courseData[0]?.children?.[0];
    if (!firstModule) return;

    // A node ticked "Assessment" opens as its Assessment item.
    const firstItem = nodeToOpen(firstModule.id);
    const firstLeaf = getDeepestFirstLeaf(firstModule);
    const deepestNode = firstItem?.type === "assessment" ? firstItem : nodeToOpen(firstLeaf.id) || firstLeaf;
    hasAutoSelected.current = true;

    // Expand path so the sidebar shows the selected item
    const path = findPathToNode(deepestNode.type === "assessment" ? sidebarCourseData : courseData, deepestNode.id);
    if (path?.length) {
      setExpandedNodes(prev => {
        const n = new Set(prev);
        path.forEach(id => n.add(id));
        setLS("lms_expanded_nodes", JSON.stringify([...n]));
        return n;
      });
    }

    // Set tab → first configured section, subcategory → its first one
    const firstSub = subcategories[firstTab][0];
    setActiveTabPersistent(firstTab);
    setActiveSubcategoryPersistent(firstSub?.key ?? "");
    updateURL({ activeTab: firstTab, activeSubcategory: firstSub?.key ?? "" });

    // Select the node — also flip isNodeSelected so the welcome screen hides
    setIsNodeSelected(true);
    // An Assessment item loads its own list (no node content to wait for).
    setIsContentLoading(deepestNode.type !== "assessment");
    setSelectedNodePersistent(deepestNode);
    setBreadcrumbs(generateBreadcrumbs(deepestNode));
    updateNavState({ currentFolderPath: [], currentFolderId: null });
  }, [courseData, sidebarCourseData, selectedNode, subcategories, findPathToNode, generateBreadcrumbs]);

  // A section with no configured activities is no longer rendered as a tab (see
  // TabBar in Coursecontent), but `activeTab` can still arrive pointing at one:
  // from the URL on a deep link, or from the tab this browser remembered for a
  // course whose activities have since changed. That left the pane stuck on
  // "Select an Activity" with no tab on screen to click away from. Land on the
  // first section the course actually configured instead.
  useEffect(() => {
    if (!activeTab) return;
    const available = (["I_Do", "We_Do", "You_Do"] as const)
      .filter((t) => subcategories[t].length > 0);
    if (!available.length || available.includes(activeTab)) return;
    const fallback = available[0];
    const firstSub = subcategories[fallback][0];
    setActiveTabPersistent(fallback);
    setActiveSubcategoryPersistent(firstSub?.key ?? "");
    updateURL({ activeTab: fallback, activeSubcategory: firstSub?.key ?? "" });
  }, [activeTab, subcategories]);

  useEffect(() => { setBreadcrumbs(generateBreadcrumbs(selectedNode)); }, [selectedNode, courseData, generateBreadcrumbs]);
  // Warm the ACTIVE section's list while the node's own content loads. Both
  // requests run in parallel behind the pane's single ring loader
  // (nodeWarmupId); when they settle, the section components mount onto a
  // warm React Query cache and paint their data (or empty state) instantly —
  // no second "Loading Assignment… / Loading Assessment…" pass.
  const prefetchActiveSectionList = useCallback(async (node: CourseNode) => {
    try {
      if (!activeTab || !activeSubcategory) return;
      const entityType = toExerciseEntityType(node.type);
      if (activeTab === "You_Do" && activeSubcategory === "assesment") {
        await queryClient.prefetchQuery(youDoExercisesQuery({
          entityType,
          entityId: node.id,
          tabType: "You_Do",
          subcategory: activeSubcategory,
          batchId: activeBatchId,
        }));
      } else if (activeTab === "You_Do" && activeSubcategory === "test_your_skills") {
        await queryClient.prefetchQuery({
          queryKey: testYourSkillsQueryKey(node.type, node.id),
          queryFn: () => fetchTestYourSkillsQuestions(node.type, node.id),
          staleTime: 30 * 1000,
        });
      } else if (activeTab === "We_Do" || (activeTab === "You_Do" && (activeSubcategory === "self_work" || activeSubcategory === "practice"))) {
        // Warm page 1 of the server-paginated list, at the page size the
        // component will mount with (module-scope memory) and no filters —
        // exactly the key its first render computes, so it's a cache hit.
        const pageArgs = {
          page: 1,
          limit: getLastProblemSolvingPageSize(),
          search: '',
          exerciseType: '',
          status: '',
        };
        const pageData = await fetchProblemSolvingPage(node.type, node.id, activeTab, activeSubcategory, pageArgs);
        queryClient.setQueryData(
          problemSolvingPageKey(
            { nodeType: node.type, nodeId: node.id, activeTab, subcategory: activeSubcategory, courseId },
            pageArgs,
          ),
          pageData,
        );
      }
    } catch { /* section falls back to its own loader — never block the pane */ }
  }, [activeTab, activeSubcategory, activeBatchId, courseId, queryClient]);

  useEffect(() => {
    if (selectedNode && selectedNode.type !== "assessment" && !isRestoringFromAnalytics && !contentData[selectedNode.id]) {
      const warmId = selectedNode.id;
      setNodeWarmupId(warmId);
      Promise.allSettled([
        fetchAndRefresh(selectedNode),
        prefetchActiveSectionList(selectedNode),
      ]).finally(() => setNodeWarmupId(prev => (prev === warmId ? null : prev)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode?.id]); // Only depends on node ID, not the whole object
  useEffect(() => {
    if (!courseData.length) return;

    // ONE-SHOT restore. This effect re-runs whenever `courseData` changes —
    // and fetchAndRefresh rebuilds courseData from the LIGHT payload after
    // every upload / page create / delete. With `nodeId` still in the URL,
    // each re-run re-selected the light tree node (which carries NO pedagogy),
    // clobbering the pedagogy-laden selectedNode that fetchAndRefresh had just
    // set — so freshly created pages vanished from the list while the count
    // badge (fed by contentData) still counted them. The URL restore is a
    // mount-time concern: apply it once when courseData first arrives, never
    // on refreshes.
    if (urlRestoreDoneRef.current) return;
    urlRestoreDoneRef.current = true;

    const params = new URLSearchParams(window.location.search);

    // Direct deep-link via URL params (e.g. from a rejection notification):
    // `nodeId`, `activeTab`, `activeSubcategory` in the URL take precedence
    // over the localStorage remembered tab/node. The `highlightExerciseId`
    // param is consumed inside Assessment.tsx; we don't need to touch it here.
    const urlNodeId = params.get("nodeId");
    const urlActiveTab = params.get("activeTab") as "I_Do" | "We_Do" | "You_Do" | null;
    const urlActiveSub = params.get("activeSubcategory");
    if (urlNodeId) {
      const findNode = (nodes: CourseNode[]): CourseNode | null => {
        for (const n of nodes) {
          if (n.id === urlNodeId) return n;
          const found = findNode(n.children || []);
          if (found) return found;
        }
        return null;
      };
      const target = nodeToOpen(urlNodeId) || findNode(courseData);
      if (target) {
        setSelectedNodePersistent(target);
        const path = target.type === "assessment" ? findPathToNode(sidebarCourseData, target.id) : findPathToNode(courseData, urlNodeId);
        if (path) {
          setExpandedNodes((prev) => {
            const n = new Set(prev);
            path.forEach((id) => n.add(id));
            return n;
          });
        }
        if (urlActiveTab) setActiveTabPersistent(urlActiveTab);
        if (urlActiveSub) setActiveSubcategoryPersistent(urlActiveTab === "You_Do" ? canonYouDoSubKey(urlActiveSub) : urlActiveSub);
      }
    }

    if (params.get("fromAnalytics") === "true") {
      setIsRestoringFromAnalytics(true);

      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("fromAnalytics");
      window.history.replaceState({}, "", cleanUrl.toString());

      // URL params win when present — the review Back handler promotes
      // sourceTab/sourceSubcategory into activeTab/activeSubcategory
      // precisely so the trainer returns to their original tab. Only fall
      // back to the last-remembered localStorage tab when the URL is silent.
      const storedTab = getLS("lms_selected_tab") as "I_Do" | "We_Do" | "You_Do" | null;
      const storedSub = getLS("lms_selected_subcategory");
      const storedId = getLS("lms_selected_node_id");

      const effectiveTab = (urlActiveTab as "I_Do" | "We_Do" | "You_Do" | null) || storedTab;
      const effectiveSub = urlActiveSub || storedSub;

      if (effectiveTab) setActiveTabPersistent(effectiveTab);
      if (effectiveSub) setActiveSubcategoryPersistent(effectiveTab === "You_Do" ? canonYouDoSubKey(effectiveSub) : effectiveSub);

      if (storedId) {
        const findNode = (nodes: CourseNode[]): CourseNode | null => {
          for (const n of nodes) {
            if (n.id === storedId) return n;
            const found = findNode(n.children || []);
            if (found) return found;
          }
          return null;
        };

        const found = nodeToOpen(storedId) || findNode(courseData);
        if (found) {
          setSelectedNodePersistent(found);
          const path = found.type === "assessment" ? findPathToNode(sidebarCourseData, found.id) : findPathToNode(courseData, storedId);
          if (path) {
            setExpandedNodes((prev) => {
              const n = new Set(prev);
              path.forEach((id) => n.add(id));
              return n;
            });
          }
        }
      }

      setTimeout(() => setIsRestoringFromAnalytics(false), 300);
    }
  }, [courseData]);

  useEffect(() => {
    if (!isResizing) return;
    const onMove = (e: MouseEvent) => { if (e.clientX >= 200 && e.clientX <= 500) setSidebarWidth(e.clientX); };
    const onUp = () => setIsResizing(false);
    document.addEventListener("mousemove", onMove); document.addEventListener("mouseup", onUp);
    return () => { document.removeEventListener("mousemove", onMove); document.removeEventListener("mouseup", onUp); };
  }, [isResizing]);

  // Responsive syllabus: collapse to the icon rail below lg; when expanded
  // there it renders as an overlay drawer (see the sidebar slot below).
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 1023.98px)");
    const apply = () => {
      setIsNarrowViewport(mq.matches);
      if (mq.matches) setSidebarWidth(56);
    };
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);

  const { data: userData, isLoading: userLoading } = useQuery({
    queryKey: ['currentUser'],
    queryFn: getCurrentUser,
    retry: 1,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    enabled: typeof window !== 'undefined' && !!getToken(),
  })
  const user = userData?.user || null

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userRef.current && !userRef.current.contains(e.target as Node)) setShowUserMenu(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const getUserInitials = () => {
    if (!user) return "SC"
    return `${user.firstName?.charAt(0) || ''}${user.lastName?.charAt(0) || ''}`.toUpperCase()
  }

  const isActualStudent = () => {
    if (!user) return false
    return user.role?.roleName?.toLowerCase().includes('student') || user.role?.renameRole?.toLowerCase().includes('student')
  }

  const handleLogout = async () => {
    setIsLoggingOut(true)
    try {
      await postLogout()
      toast.success("Logged out successfully")
    } catch {
      toast.error("Logout failed")
    } finally {
      // Outside the try: a failed postLogout used to leave the session intact,
      // so "Logout failed" still left the user signed in. Clearing here also
      // wipes sessionStorage, which localStorage.clear() alone left behind.
      clearAllStorage()
      router.push("/login")
      setIsLoggingOut(false)
    }
  }

  const handleProfileClick = () => {
    setShowUserMenu(false)
    router.push("/lms/pages/profile")
  }

  // LoadingSpinner removed — the app-wide route-change loader covers the
  // transition, and CourseContent renders its own "No content yet" empty
  // state while data is in flight. No more full-area spinner sitting in the
  // content pane after navigation.

  // Add the keyframes for the animation in your global styles
  const LoadingStyles = () => (
    <style jsx global>{`
    @keyframes pulseDot {
      0%, 100% { opacity: 0.3; transform: scale(0.8); }
      50% { opacity: 1; transform: scale(1.2); }
    }
  `}</style>
  );
  if (!courseId) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: T.pageBg, fontFamily: "'Plus Jakarta Sans', -apple-system, sans-serif" }}>
        <div className="text-center p-8 rounded-2xl" style={{ background: T.bg, border: `1.5px solid ${T.border}`, boxShadow: '0 4px 20px rgba(0,0,0,0.06)' }}>
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: T.orangeLight }}>
            <BookOpen size={20} style={{ color: T.orange }} />
          </div>
          <p className="text-[14px] font-bold" style={{ color: T.textMain }}>No course ID provided</p>
          <p className="text-[12px] mt-1" style={{ color: T.textMuted }}>Please select a course first</p>
        </div>
      </div>
    );
  }
  function LMSMenuRow({ icon: Icon, label, sub, color, hoverBg, onClick }: {
    icon: React.ElementType; label: string; sub: string
    color: string; hoverBg: string; onClick: () => void
  }) {
    return (
      <button
        onClick={onClick}
        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left transition-colors"
        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = hoverBg }}
        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "transparent" }}
      >
        <Icon size={14} className="flex-shrink-0" style={{ color }} />
        <div className="min-w-0">
          <p className="text-[12px] font-medium" style={{ color: T.textMain }}>{label}</p>
          {sub && <p className="text-[10px]" style={{ color: T.textMuted }}>{sub}</p>}
        </div>
      </button>
    )
  }

  return (
    <>
      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800;900&display=swap');
        * { font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background-color: ${T.border}; border-radius: 20px; }
        .dark .ql-toolbar { background-color: #1f2937; border-color: #374151; }
        .dark .ql-container { background-color: #111827; border-color: #374151; color: #f3f4f6; }
        .dark .ql-picker-label, .dark .ql-picker-item, .dark .ql-stroke { color: #9ca3af !important; stroke: #9ca3af !important; }
        .dark .ql-fill { fill: #9ca3af !important; }
        .dark .ql-picker-options { background-color: #1f2937; border-color: #374151; }
        @keyframes animateIn { from { opacity: 0; transform: translateY(-5px); } to { opacity: 1; transform: translateY(0); } }
        .animate-in { animation: animateIn 0.3s ease-out; }
        @keyframes ucLoaderSweep { 0% { transform: translateX(-45%); } 100% { transform: translateX(185%); } }
        @keyframes ucLoaderPulse { 0%, 100% { opacity: .56; } 50% { opacity: 1; } }
        @keyframes ucLoaderBreathe { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.045); } }
        .uc-loader-mark {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          color: #fff;
          background: linear-gradient(135deg, ${T.orange}, ${T.orangeDark});
          box-shadow: 0 8px 18px ${T.orangeGlow};
          animation: ucLoaderBreathe 1.7s ease-in-out infinite;
        }
        .uc-loader-progress {
          position: relative;
          width: min(220px, 34vw);
          height: 8px;
          border-radius: 999px;
          overflow: hidden;
          background: #F1F5F9;
        }
        .uc-loader-progress span {
          position: absolute;
          inset: 0;
          width: 48%;
          border-radius: inherit;
          background: linear-gradient(90deg, rgba(232,100,12,0), ${T.orange}, rgba(232,100,12,0));
          animation: ucLoaderSweep 1.15s ease-in-out infinite;
        }
        .uc-loader-pill,
        .uc-loader-chip,
        .uc-loader-line,
        .uc-loader-icon,
        .uc-loader-card,
        .uc-loader-hero,
        .uc-loader-table,
        .uc-loader-side {
          background: linear-gradient(90deg, #F4F6F8 0%, #EEF1F5 45%, #F8FAFC 75%, #F4F6F8 100%);
          background-size: 220% 100%;
          animation: ucLoaderPulse 1.4s ease-in-out infinite;
        }
        .uc-loader-pill { height: 30px; border-radius: 999px; }
        .uc-loader-chip { width: 150px; height: 32px; border-radius: 10px; }
        .uc-loader-line { height: 10px; border-radius: 999px; }
        .uc-loader-line.w-20 { width: 20%; }
        .uc-loader-line.w-40 { width: 40%; }
        .uc-loader-line.w-45 { width: 45%; }
        .uc-loader-line.w-55 { width: 55%; }
        .uc-loader-line.w-70 { width: 70%; }
        .uc-loader-icon { width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0; }
        .uc-loader-icon.small { width: 28px; height: 28px; border-radius: 8px; }
        .uc-loader-hero,
        .uc-loader-card,
        .uc-loader-table,
        .uc-loader-side {
          border: 1px solid ${T.border};
          background-color: #fff;
          border-radius: 16px;
        }
        .uc-loader-hero {
          min-height: 142px;
          padding: 22px;
          display: grid;
          align-content: center;
          gap: 13px;
        }
        .uc-loader-card {
          min-height: 118px;
          padding: 16px;
          display: grid;
          align-content: center;
          gap: 12px;
        }
        .uc-loader-table {
          padding: 10px 14px;
          display: grid;
          gap: 4px;
        }
        .uc-loader-side {
          padding: 16px;
          display: grid;
          align-content: start;
          gap: 12px;
        }
        .uc-loader-row {
          min-height: 46px;
          display: flex;
          align-items: center;
          gap: 10px;
          border-bottom: 1px solid ${T.borderSoft};
        }
        .uc-loader-row:last-child { border-bottom: 0; }
        .uc-loader-row.compact { min-height: 38px; }
        @media (prefers-reduced-motion: reduce) {
          .uc-loader-progress span,
          .uc-loader-mark,
          .uc-loader-pill,
          .uc-loader-chip,
          .uc-loader-line,
          .uc-loader-icon,
          .uc-loader-card,
          .uc-loader-hero,
          .uc-loader-table,
          .uc-loader-side {
            animation: none !important;
          }
        }
      `}</style>

      {/* Shared trainer shell (admin-style navbar); this workspace page puts
          the course syllabus in the shell's SIDEBAR SLOT — one left rail, not
          the trainer menu plus a second syllabus panel. The navbar hamburger
          collapses the syllabus to its 56px icon rail. */}
      <StaffLayout
        fullBleed
        hideCornerBell /* the bell rides the I/We/You Do tab row instead */
        sidebar={
          /* FLAT on the gray canvas, exactly like every shell sidebar in the
             app: no card wrapper, no border — the rail's own course card and
             white active pills are the raised elements. Collapse/expand lives
             on the rail itself, so no shell strip / onMenuToggle is needed,
             and the breadcrumb moved inside the workspace panel. */
          <div
            className="relative flex flex-col h-full flex-shrink-0"
            style={{
              // Below lg an expanded syllabus floats over the workspace as a
              // drawer, so only the 56px rail keeps its place in the row.
              width: isNarrowViewport && sidebarWidth > 80 ? '56px' : `${sidebarWidth}px`,
              overflow: isNarrowViewport && sidebarWidth > 80 ? 'visible' : 'hidden',
              transition: isResizing ? 'none' : 'width 0.2s ease',
              fontFamily: "'Poppins', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            }}
          >
            {isNarrowViewport && sidebarWidth > 80 && (
              <div
                aria-hidden
                className="fixed inset-0 z-[60]"
                style={{ background: 'rgba(15,23,42,0.35)' }}
                onClick={() => setSidebarWidth(56)}
              />
            )}
            <div
              className={isNarrowViewport && sidebarWidth > 80
                ? "fixed inset-y-0 left-0 z-[61] flex flex-col bg-surface-sunken shadow-2xl"
                : "flex flex-col h-full"}
              style={isNarrowViewport && sidebarWidth > 80
                ? { width: `${sidebarWidth}px`, maxWidth: 'calc(100vw - 48px)' }
                : undefined}
            >
            <CourseSidebar
              courseData={sidebarCourseData}
              selectedNode={selectedNode}
              expandedNodes={expandedNodes}
              sidebarWidth={sidebarWidth}
              searchQuery={searchQuery}
              courseName={courseStructureResponse?.data?.courseName || "Course"}
              moduleCount={courseData[0]?.children?.length || 0}
              onNodeSelect={(node) => {
                selectNode(node);
                // Drawer mode: picking a leaf closes the overlay.
                if (isNarrowViewport && !node.children?.length) setSidebarWidth(56);
              }}
              onToggleNode={toggleNode}
              onExpandAll={expandAllNodes}
              onCollapseAll={collapseAllNodes}
              onSidebarWidthChange={setSidebarWidth}
              onSearchChange={setSearchQuery}
              isLoading={isSidebarLoading}
              onMouseDown={(e) => { setIsResizing(true); e.preventDefault(); }}
            />
            </div>
          </div>
        }
      >
      <div style={{
        height: '100%',
        fontFamily: "'Poppins', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        WebkitFontSmoothing: 'antialiased',
        MozOsxFontSmoothing: 'grayscale',
        textRendering: 'optimizeLegibility',
      }}>
        <div className="flex flex-col overflow-hidden" style={{ height: '100%', background: T.bg }}>
          <div className="flex-1 flex overflow-hidden relative">

            {/* ── Main content — flat, edge-to-edge under the shared navbar,
                  topped by the Dashboard › Course Management (or Courses) ›
                  <course> trail. ──────────────────────────────────────── */}
            <div className="flex-1 flex flex-col overflow-hidden" style={{
              background: T.bg,
              gap: 0,
            }}>
              {/* The batch scope ("We Do resources for every batch · All
                  batches", or the batch picker) and the bell sit in this
                  first row's right corner. */}
              <BreadcrumbBar
                breadcrumbs={breadcrumbs}
                right={
                  <div className="flex items-center" style={{ gap: 10 }}>
                    {/* A module's Assessment page has no I/We/You Do tabs, so
                        no I Do banner — only the batch picker, and only when
                        its assessments (You Do) are kept per batch. */}
                    {(selectedNode?.type !== "assessment" || youDoIsBatchWise) && (
                    <BatchScopeBar
                      ctx={resourceBatchCtx}
                      activeTab={selectedNode?.type === "assessment" ? "You_Do" : activeTab}
                      activeBatchId={activeBatchId}
                      onSelectBatch={handleSelectBatch}
                      canSwitchBatch={parentSection.canSwitchBatch}
                      courseId={courseId || ""}
                    />
                    )}
                    {/* Raised hands (Private help), those of links too: they open in a tab of their own */}
                    {courseId && helpAnywhere(courseStructureResponse?.data?.resourcesType) && <RaisedHands courseId={courseId} className="ph-plain" />}
                    <NotificationBell />
                  </div>
                }
              />

              {/* ── Course content — zero top gap. The batch picker rides the
                    I Do / We Do / You Do tab row (CourseContent's tabBarRight),
                    not a row of its own. ─────────────────────────────────── */}
              <div className="flex-1 overflow-hidden" style={{ marginTop: 0, paddingTop: 0 }}>
                {/* Hold the course workspace skeleton across the ENTIRE central
                    pane until course data has loaded AND a node is picked.
                    Rendering CourseContent earlier flashes a broken layout —
                    tab row, empty subcategories, its own "no node" tiles —
                    instead of a single clean loading state. Once the flag
                    below flips true, everything shows together in one paint.

                    The remaining clauses cover a FIRST visit to a node:
                    `nodeWarmupId` holds the loader until the node's content
                    AND the active section's list (warmed in parallel — see
                    prefetchActiveSectionList) have BOTH settled, so the page
                    opens once with its data instead of loader → page →
                    second section loader. The isContentLoading clause keeps
                    the same guarantee for batch switches, which reset the
                    content caches outside the warmup path. A node already in
                    `contentData` skips both — revisits paint instantly. */}
                {selectedNode?.type === "assessment" && moduleSlot ? (
                  // A module's Assessment item: its assessments (the module's
                  // own You Do › Assessment records that belong to this slot).
                  <Assessment
                    key={`${selectedNode.id}-${activeBatchId || "shared"}`}
                    nodeId={moduleSlot.group.moduleId}
                    nodeName={(moduleSlot.group.nodeType ? selectedNode.name : selectedNode.originalData?.moduleName) || ""}
                    subcategory="assesment"
                    subcategoryLabel={subcategories.You_Do.find(s => s.key === "assesment")?.label || "Assessment"}
                    courseId={courseId || undefined}
                    nodeType={moduleSlot.group.nodeType || "module"}
                    configuredLanguages={configuredLanguages}
                    batchId={activeBatchId}
                    hierarchyData={{
                      courseName: courseStructureResponse?.data?.courseName || "",
                      moduleName: selectedNode.originalData?.moduleName || "",
                      submoduleName: selectedNode.originalData?.submoduleName || "",
                      topicName: selectedNode.originalData?.topicName || "",
                      subtopicName: selectedNode.originalData?.subtopicName || "",
                      nodeType: moduleSlot.group.nodeType || "module",
                      level: moduleSlot.group.nodeType ? selectedNode.level : 1,
                    }}
                    moduleSlot={moduleSlot}
                  />
                ) : (!courseData.length || !selectedNode || nodeWarmupId === selectedNode.id || (isContentLoading && !contentData[selectedNode.id])) ? (
                  <div className="flex items-center justify-center h-full w-full" style={{ background: T.bg }}>
                    <ContentSkeleton />
                  </div>
                ) : (
                  <CourseContent
                    // Keyed by the NODE, not by `Date.now()`.
                    //
                    // A timestamp in the key made this subtree remount on every
                    // single parent render, which threw away the children's
                    // state and made React Query's cache useless — every render
                    // was a fresh mount, so every visit showed a spinner even
                    // when the list was already cached. `contentData` is a prop,
                    // so a genuine content change re-renders this anyway; the
                    // remount was never what refreshed it.
                    key={selectedNode?.id ?? "none"}
                    selectedNode={selectedNode}
                    activeTab={activeTab}
                    activeSubcategory={activeSubcategory}
                    subcategories={subcategories}
                    contentData={contentData}
                    breadcrumbs={[]}
                      onNavigateToFolderLevel={handleNavigateToFolderLevel}

                    fileTypes={fileTypes}
                    currentFolderContents={getCurrentFolderContents()}
                    folderNavState={getCurrentNavState()}
                    courseId={courseId}
                    courseStructureName={courseStructureResponse?.data?.courseName || ""}
                    configuredLanguages={configuredLanguages}
                    activeBatchId={activeBatchId}
                    /* Batch scope + bell moved up to the breadcrumb row's
                       right corner (BreadcrumbBar `right`). */

                    onTabChange={(tab) => { setActiveTabPersistent(tab); setActiveSubcategoryPersistent(""); updateURL({ activeTab: tab, activeSubcategory: "" }); updateNavState({ currentFolderPath: [], currentFolderId: null }); }}
                    onSubcategoryChange={(sub, comp) => { setActiveSubcategoryPersistent(sub); updateURL({ activeSubcategory: sub }); updateNavState({ currentFolderPath: [], currentFolderId: null }); }}
                    onResourceModalOpen={(groupId, groupName, opts) => {
                      const gid = typeof groupId === "string" && groupId ? groupId : undefined;
                      const gname = typeof groupName === "string" && groupName ? groupName : undefined;
                      const displayOnly = opts?.displayOnly === true;
                      if (displayOnly) {
                        // Toolbar / empty-state "Add Resource" used while the user is
                        // navigated INSIDE a group's folder. The new resource still
                        // lands in the CURRENT folder (whose folderId already ties it
                        // to the group on the server) — so we keep the folder path and
                        // only surface the group name in the breadcrumb. Do NOT set the
                        // group as the upload target and do NOT reset the folder path.
                        setUploadGroupId(undefined);
                        setUploadGroupName(gname);
                      } else {
                        setUploadGroupId(gid);
                        setUploadGroupName(gname);
                        // When adding to an existing group, the target is ALWAYS the group's
                        // root — never whatever folder the page happens to be parked in.
                        // Reset the persistent nav state so the modal opens at a clean root
                        // and `currentFolderPath=[]` flows through to the server as
                        // `folderPath=""`. The file then lands at activity root with the
                        // group's groupId, which is exactly where the rest of the group lives.
                        if (gid) updateNavState({ currentFolderPath: [], currentFolderId: null });
                      }
                      clearUploadModalEditState(); // make sure modal opens fresh (not in edit mode)
                      setShowNotionModal(true);
                    }}
                    onFileClick={handleFileClick}
                    onNavigateToFolder={navigateToFolder}
                    onNavigateToRoot={() => updateNavState({ currentFolderId: null, currentFolderPath: [] })}
                    onNavigateUp={() => {
                      const navState = getCurrentNavState()
                      const newPath = navState.currentFolderPath.slice(0, -1)

                      if (newPath.length === 0) {
                        // Back to root
                        updateNavState({ currentFolderPath: [], currentFolderId: null })
                      } else {
                        // Find the parent folder ID from folders state
                        const findFolderByPath = (items: FolderItem[], targetPath: string): string | null => {
                          for (const item of items) {
                            if (item.folderPath === targetPath) return item.id
                            if (item.subfolders?.length) {
                              const found = findFolderByPath(item.subfolders, targetPath)
                              if (found) return found
                            }
                          }
                          return null
                        }

                        const parentPath = newPath.join('/')
                        const parentFolderId = findFolderByPath(folders, parentPath)
                        updateNavState({ currentFolderPath: newPath, currentFolderId: parentFolderId })
                      }
                    }}

                    onEditFolder={(folder) => {
                      // Open FileUploadModal pre-filled with the folder's existing name
                      setEditingFolder(folder);
                      setUploadModalEditMode(true);
                      setUploadModalInitialName(folder.name);
                      setUploadModalInitialDesc(folder.description || "");
                      setUploadModalInitialShow(true);
                      setUploadModalInitialDl(false);

                      // Seed every file + subfolder INSIDE the folder being
                      // edited. Paths are RELATIVE to this folder (so a file
                      // sitting directly in the folder has path=[]). We also
                      // build name+path → fileId map for X-click delete routing.
                      const seedFiles: Array<{ name: string; size?: string | number; path?: string[]; link?: boolean }> = [];
                      const seedFolders: Array<{ name: string; path: string[] }> = [];
                      const idMap: Record<string, string> = {};
                      const walk = (f: FolderItem, basePath: string[]) => {
                        (f.files || []).forEach(file => {
                          seedFiles.push({ name: file.name, size: file.size, path: basePath, link: isLinkFile(file) });
                          idMap[`${file.name}::${basePath.join("/")}`] = file.id;
                        });
                        (f.subfolders || []).forEach(sf => {
                          seedFolders.push({ name: sf.name, path: basePath });
                          walk(sf, [...basePath, sf.name]);
                        });
                      };
                      walk(folder, []);
                      setUploadModalInitialFiles(seedFiles);
                      setUploadModalInitialFolders(seedFolders);
                      editExistingFileIdMapRef.current = idMap;
                      editPendingDeletionsRef.current = [];
                      editPendingFolderDeletionsRef.current = [];

                      // Force the modal's currentFolderPath to point at this
                      // folder so newly-added files land INSIDE it on the server.
                      // (folderPath ends with the folder's own name: adding it
                      // again sent them to "Lab/Lab", which isn't there.)
                      setUploadModalForcedPath((folder.folderPath || folder.name).split("/").filter(Boolean));

                      setShowFileUploadModal(true);
                    }}

                    onEditGroup={(group) => {
                      // Open FileUploadModal pre-filled with the group name; new files go into the existing group
                      setUploadGroupId(group.groupId);
                      setUploadGroupName(group.groupName);
                      setUploadModalEditMode(true);
                      setUploadModalInitialName(group.groupName || "");
                      setUploadModalInitialDesc(group.groupDescription || "");
                      setUploadModalInitialShow(true);
                      setUploadModalInitialDl(false);

                      // Seed every top-level file + every folder (and its
                      // contents, recursively) that belong to the group.
                      const seedFiles: Array<{ name: string; size?: string | number; path?: string[]; link?: boolean }> = [];
                      const seedFolders: Array<{ name: string; path: string[] }> = [];
                      const idMap: Record<string, string> = {};

                      // Files directly attached to the group (at activity root,
                      // grouped by groupId).
                      (group.files || []).forEach(file => {
                        seedFiles.push({ name: file.name, size: file.size, path: [], link: isLinkFile(file) });
                        idMap[`${file.name}::`] = file.id;
                      });

                      // Top-level folders of the group + every file/subfolder
                      // they recursively contain. Paths are relative to group root.
                      const walk = (f: FolderItem, basePath: string[]) => {
                        seedFolders.push({ name: f.name, path: basePath });
                        const newBase = [...basePath, f.name];
                        (f.files || []).forEach(file => {
                          seedFiles.push({ name: file.name, size: file.size, path: newBase, link: isLinkFile(file) });
                          idMap[`${file.name}::${newBase.join("/")}`] = file.id;
                        });
                        (f.subfolders || []).forEach(sf => walk(sf, newBase));
                      };
                      (group.folders || []).forEach(f => walk(f, []));

                      // Nested sub-groups (groups inside this group). Each sub-group
                      // is surfaced as a virtual folder so the user can SEE the full
                      // group-inside-group structure when editing. We also build a
                      // cascade map keyed by virtual path so that deleting one of
                      // these virtual folders fans out into individual file deletions
                      // (sub-groups don't exist as real folders on the server).
                      const subGroupCascade = new Map<string, string[]>();
                      const collectFolderFileIds = (folder: any): string[] => {
                        const ids: string[] = [];
                        (folder.files || []).forEach((f: any) => { if (f.id) ids.push(f.id); });
                        (folder.subfolders || []).forEach((sf: any) => ids.push(...collectFolderFileIds(sf)));
                        return ids;
                      };
                      const collectSubGroupFileIds = (sg: any): string[] => {
                        const ids: string[] = [];
                        (sg.files || []).forEach((f: any) => { if (f.id) ids.push(f.id); });
                        (sg.folders || []).forEach((f: any) => ids.push(...collectFolderFileIds(f)));
                        (sg.subGroups || []).forEach((nsg: any) => ids.push(...collectSubGroupFileIds(nsg)));
                        return ids;
                      };
                      const walkSubGroup = (sg: any, basePath: string[]) => {
                        seedFolders.push({ name: sg.groupName, path: basePath });
                        const newBase = [...basePath, sg.groupName];
                        subGroupCascade.set(newBase.join("/"), collectSubGroupFileIds(sg));
                        (sg.files || []).forEach((file: any) => {
                          seedFiles.push({ name: file.name, size: file.size, path: newBase, link: isLinkFile(file) });
                          idMap[`${file.name}::${newBase.join("/")}`] = file.id;
                        });
                        (sg.folders || []).forEach((f: any) => walk(f, newBase));
                        (sg.subGroups || []).forEach((nsg: any) => walkSubGroup(nsg, newBase));
                      };
                      (group.subGroups || []).forEach((sg: any) => walkSubGroup(sg, []));

                      setUploadModalInitialFiles(seedFiles);
                      setUploadModalInitialFolders(seedFolders);
                      editExistingFileIdMapRef.current = idMap;
                      editSubGroupCascadeRef.current = subGroupCascade;
                      editPendingDeletionsRef.current = [];
                      editPendingFolderDeletionsRef.current = [];

                      // Groups live at activity root — no forced path needed.
                      setUploadModalForcedPath(undefined);

                      setShowFileUploadModal(true);
                    }}

                    onDeleteFolder={(folder) => { setDeleteTarget({ type: "folder", item: folder, name: folder.name }); setShowDeleteConfirm(true); }}
                    onDeleteFile={(id, name) => { setDeleteTarget({ type: "file", item: { id }, name }); setShowDeleteConfirm(true); }}
                    onUpdateFile={initiateFileUpdate}
                    onSetVisibility={setVisibilityTarget}
                    getParentNodeName={getParentNodeName}
                    getFolderItemCount={getFolderItemCount}
                    getFolderTotalSize={getFolderTotalSize}
                    pedagogy={selectedNode?.originalData?.pedagogy}
                    onDeletePage={handleDeletePage}
                    onBulkDelete={async (items) => {
                      if (!selectedNode) return;
                      const navState = getCurrentNavState();
                      // Delete all items silently (no per-item toast / no per-item refresh).
                      // A single refresh + single toast is handled by runDeleteWithProgress in ContentList.
                      for (const item of items) {
                        try {
                          if (item.type === "page") {
                            await entityApi.deletePage(
                              selectedNode.type as "module" | "submodule" | "topic" | "subtopic",
                              selectedNode.id,
                              item.id,
                              {
                                tabType: toBackendTab(activeTab),
                                subcategory: activeSubcategory,
                                folderPath: navState.currentFolderPath.length > 0 ? navState.currentFolderPath.join(",") : "",
                              }
                            );
                          } else if (item.type === "folder" && item.folderItem) {
                            const pathParts = (item.folderItem.folderPath || item.folderItem.name).split("/").filter(Boolean);
                            const folderName = pathParts.pop();
                            await entityApi.deleteFolder(selectedNode.type as any, selectedNode.id, {
                              tabType: toBackendTab(activeTab),
                              subcategory: activeSubcategory,
                              folderName: folderName || "",
                              folderPath: pathParts.join("/"),
                              courses: selectedNode.originalData?.courses || "",
                              action: "deleteFolder",
                            });
                          } else if (item.type === "file") {
                            await entityApi.deleteFile(selectedNode.type as any, selectedNode.id, {
                              tabType: toBackendTab(activeTab),
                              subcategory: activeSubcategory,
                              folderPath: navState.currentFolderPath.join("/"),
                              action: "deleteFile",
                              updateFileId: item.id,
                            });
                          }
                        } catch {
                          // continue with remaining items even if one fails
                        }
                      }
                      // Single refresh after all deletions complete
                      await fetchAndRefresh(selectedNode);
                    }}
                  />
                )}
              </div>

            </div>
          </div>
        </div>
      </div>
      </StaffLayout>

      {/* ── Notion Resource Modal ─────────────────────────────────────────────── */}
      <NotionResourceModal
        isOpen={showNotionModal}
        onClose={() => setShowNotionModal(false)}
        fileTypes={fileTypes}  // This already contains only Video (plus static folder, zip, reference)
        pathCrumbs={buildFullPathCrumbs()}
        onSelectType={(key) => { if (key === "url" || key === "reference") setAddWindow(key); }}
        onCreateFolder={() => {
          setShowNotionModal(false);
          // If the picker was opened via a group row's "+ Add resource" button,
          // seed the FolderBuilder with that group as the current location so
          // the user lands "inside" the group. Otherwise start at FolderBuilder
          // root (activity root) — same as before.
          if (uploadGroupId && uploadGroupName) {
            setFbNavPath([{
              id: `grp-${uploadGroupId}`,
              name: uploadGroupName,
              kind: "group",
              groupId: uploadGroupId,
            }]);
          } else {
            setFbNavPath([]);
          }
          setShowFolderBuilderModal(true);
        }}
        onOpenFileUploadModal={() => {
          setShowNotionModal(false);
          clearUploadModalEditState(); // fresh create mode
          setShowFileUploadModal(true);
        }}
        hierarchyInfo={buildFullHierarchyInfo()}
        onPageCreated={async () => {
          if (!selectedNode) return;
          // The backend now stores folderPath / folderId / groupId on the
          // page record directly (and physically places folder-bound pages
          // inside their folder's pages[]). A simple refresh is enough —
          // CourseContent will pick the new page up at the correct location.
          await fetchAndRefresh(selectedNode);
          showSuccessToast("Page created!");
        }}
      />

      {/* ── File Upload Modal ─────────────────────────────────────────────────── */}
      <FileUploadModal
        isOpen={showFileUploadModal}
        // Only the types this course enabled are droppable / browsable — see
        // uploadableTypeKeys. Empty (legacy course) → the modal falls back to
        // its historical accept list rather than blocking every file.
        allowedTypes={uploadableTypeKeys}
        maxSizeByType={uploadMaxSizeByType}
        onClose={() => {
          setShowFileUploadModal(false);
          setUploadGroupId(undefined);
          setUploadGroupName(undefined);
          // Only re-open the Notion picker if we were in create mode (not edit mode)
          if (!uploadModalEditMode) setShowNotionModal(true);
          setUpdateFileId(null);
          setEditingFolder(null);
          clearUploadModalEditState();
        }}
       onSuccess={() => {
    // Close modal immediately, then refresh in background
    setShowFileUploadModal(false);
    setShowNotionModal(false);
    setUploadGroupId(undefined);
    setUploadGroupName(undefined);
    setUpdateFileId(null);
    setEditingFolder(null);
    clearUploadModalEditState();
    showSuccessToast(!uploadModalEditMode ? "Upload completed successfully!"
      : updateFileId ? (uploadModalLinkUrl !== undefined ? "URL updated!" : "File updated!")
        : editingFolder ? "Folder updated!" : "Group updated!");

    if (selectedNode) {
      setCachedContentData(prev => {
        const newCache = { ...prev };
        delete newCache[selectedNode.id];
        return newCache;
      });
      fetchAndRefresh(selectedNode);
    }
  }}

        onSubmit={handleFileUploadModalSubmit}
        onCreateFolder={createFolderWithName}
        // When editing a folder, we force the modal's working path to the
        // folder's own location so new uploads land inside it. Otherwise we
        // pass the page's current nav path as normal.
        currentFolderPath={uploadModalForcedPath ?? getCurrentNavState().currentFolderPath}
        parentGroupId={uploadGroupId}
        parentGroupName={uploadGroupName}
        // The line under the title: course › … › element; the window adds the group and folders.
        placeTrail={showFileUploadModal ? resourcePlaceTrail() : undefined}
        editKind={!uploadModalEditMode ? undefined : updateFileId ? (uploadModalLinkUrl !== undefined ? "link" : "file") : editingFolder ? "folder" : "group"}
        linkUrl={uploadModalLinkUrl}
        editMode={uploadModalEditMode}
        initialFileName={uploadModalInitialName}
        initialDescription={uploadModalInitialDesc}
        initialShowToStudent={uploadModalInitialShow}
        initialAllowDownload={uploadModalInitialDl}
        initialFiles={uploadModalInitialFiles}
        initialFolders={uploadModalInitialFolders}
        onDeleteFile={(name, path) => {
          // The modal already removed the row from its display. Here we look up
          // the server-side fileId and queue the deletion. The actual API call
          // happens on Save Changes via handleFileUploadModalSubmit so the user
          // can still cancel by closing the modal without saving.
          const key = `${name}::${path.join("/")}`;
          const fileId = editExistingFileIdMapRef.current[key];
          editPendingDeletionsRef.current = [
            ...editPendingDeletionsRef.current,
            { name, path, fileId },
          ];
        }}
        onDeleteFolder={(name, path) => {
          // Sub-groups appear as virtual folders in the edit modal but don't
          // exist as real folders on the server. If this (name, path) maps to
          // a sub-group cascade entry, queue every descendant file for deletion
          // individually instead of calling the folder-delete API (which would
          // fail because no such folder exists).
          const pathKey = [...path, name].join("/");
          const cascadeIds = editSubGroupCascadeRef.current.get(pathKey);
          if (cascadeIds && cascadeIds.length > 0) {
            const newDeletions = cascadeIds.map(fileId => ({ name: "", path: [], fileId }));
            editPendingDeletionsRef.current = [
              ...editPendingDeletionsRef.current,
              ...newDeletions,
            ];
            return;
          }
          // Mirror of onDeleteFile but for an existing folder. We queue the
          // folder itself (parent path + name); the server's deleteFolder API
          // cascades to its contents on Save Changes — no need to queue every
          // nested file individually.
          editPendingFolderDeletionsRef.current = [
            ...editPendingFolderDeletionsRef.current,
            { name, path },
          ];
        }}
      />

      {/* ── Add URL · Upload reference ────────────────────────────────────────── */}
      {addWindow === "url" && <AddUrlDialog place={buildFullPathCrumbs().map(c => c.label)} onAdd={addLink} onClose={backToPicker} />}
      {addWindow === "reference" && <UploadReferenceDialog place={buildFullPathCrumbs().map(c => c.label)} onUpload={uploadReference} onClose={backToPicker} />}

      {/* ── Folder Builder ("Create folders" — components/FolderBuilderDialog) ───
          The page keeps all the state and does the saving; the dialog draws it
          as a small file manager and asks "Discard what you added?" itself. */}
      {showFolderBuilderModal && (() => {
        const { folders: lvFolders, files: lvFiles } = fbGetCurrentLevel();
        const totals = fbCountAll();
        // "20 Dec 2026, 12:06 am". Tolerates raw strings, epoch numbers, and
        // Mongo extended-JSON ({ $date }).
        const fmtDate = (d: any): string | undefined => {
          if (!d) return undefined;
          const raw = (typeof d === 'object' && d !== null) ? (d.$date ?? d.date ?? d) : d;
          const dt = new Date(raw);
          if (isNaN(dt.getTime())) return undefined;
          return dt.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
        };
        // Best-effort byte size off a raw server file object (size may be string).
        const rawSize = (f: any): number => {
          const s = f?.size ?? f?.fileSize ?? f?.bytes;
          const n = typeof s === 'string' ? parseInt(s, 10) : Number(s);
          return Number.isFinite(n) ? n : 0;
        };
        const extOf = (name: string) => name.includes('.') ? name.split('.').pop()?.toLowerCase() ?? '' : '';
        // A saved file's own extension. Its name may have been saved without it
        // ("1.ModifiedBinarySearch" is not a .modifiedbinarysearch); a link has none.
        const savedExt = (f: any, name: string) => {
          if (isLinkFile(f)) return '';
          const url = typeof f.fileUrl === 'string' ? f.fileUrl : f.fileUrl?.base ?? Object.values(f.fileUrl ?? {})[0] ?? '';
          return extOf(String(url).split(/[?#]/)[0].split('/').pop() ?? '') || extOf(name);
        };
        const currentPageFolderPath = getCurrentNavState().currentFolderPath;
        const place = [...resourcePlaceTrail(), ...currentPageFolderPath].filter((c): c is string => !!c);
        // The folders directly in a place, each with the nav path that opens it:
        // what the server has (groups, folders) and what was added in here.
        const foldersIn = (nav: FbNavEntry[]): { to: FbNavEntry[]; kind: FbTreeNode["kind"] }[] => {
          const ex = fbExistingFor(nav);
          return [
            ...ex.groups.map(g => ({ to: [...nav, fbGroupEntry(g)], kind: "group" as const })),
            ...ex.folders.map((f: any) => ({ to: [...nav, fbFolderEntry(fbFolderPathOf(nav), f.name)], kind: "folder" as const })),
            ...fbLevelFor(nav).folders.map(vf => ({ to: [...nav, { id: vf.id, name: vf.name }], kind: "new" as const })),
          ];
        };
        // What a folder holds: what the server has in it and what was added to it here.
        const countIn = (nav: FbNavEntry[]): number => {
          const ex = fbExistingFor(nav);
          const lv = fbLevelFor(nav);
          return ex.groups.length + ex.folders.length + ex.files.length + ex.pages.length + lv.folders.length + lv.files.length;
        };
        // The same, with all that its folders hold: what goes when it is deleted.
        const deepIn = (nav: FbNavEntry[], depth = 0): number =>
          depth > 24 ? 0 : countIn(nav) + foldersIn(nav).reduce((n, f) => n + deepIn(f.to, depth + 1), 0);
        // What is already in the open folder, listed with what was added.
        const existing: FbExistingItem[] = fbSavedHere().map(({ key, kind, name, raw, entry }) => {
          if (kind === 'page') return { key, kind, name, date: fmtDate(raw.updatedAt ?? raw.createdAt) };
          if (!entry) return { key, kind, name, ext: savedExt(raw, name), link: isLinkFile(raw), size: rawSize(raw), date: fmtDate(raw.uploadedAt ?? raw.updatedAt ?? raw.createdAt) };
          const groups = kind === 'group' ? fbGroupsIn(raw.groupId).map(fbGroupEntry) : [entry];
          return {
            key, kind, name,
            date: fmtDate(raw.updatedAt ?? raw.createdAt ?? raw.uploadedAt),
            items: countIn([...fbNavPath, entry]),
            deep: groups.reduce((n, e) => n + deepIn([...fbNavPath, e]), 0),
            onOpen: () => setFbNavPath([...fbNavPath, entry]),
          };
        });
        // Every folder for the window's left side, from its top level down.
        const locId = (nav: FbNavEntry[]) => nav.map(e =>
          e.kind === "group" ? `g:${e.groupId}` : e.kind === "existing" ? `e:${(e.existingPath ?? []).join("/")}` : `v:${e.id}`).join(">") || "root";
        const treeKids = (nav: FbNavEntry[], depth: number): FbTreeNode[] => depth > 24 ? [] : foldersIn(nav).map(({ to, kind }) =>
          ({ id: locId(to), name: to[to.length - 1].name, kind, open: () => setFbNavPath(to), children: treeKids(to, depth + 1) }));
        const tree: FbTreeNode = { id: "root", name: place[place.length - 1] || "Top level", kind: "root", open: () => setFbNavPath([]), children: treeKids([], 0) };

        // While saving: one bar for each step uploadVirtualFolders reports (same keys).
        const progress: FbProgress[] = [];
        if (folderBuilderUploading) {
          const pct = (k: string) => folderBuilderProgress[k] ?? 0;
          const filesIn = (n: number, where: string) => `${n} file${n !== 1 ? 's' : ''} in ${where}`;
          const top = place[place.length - 1] || 'this level';
          if (fbRootFiles.length) progress.push({ key: '__root__', label: filesIn(fbRootFiles.length, top), pct: pct('__root__') });
          fbFlattenTree(virtualFolders, currentPageFolderPath).forEach((entry, i) =>
            progress.push({ key: `flat-${i}`, label: entry.serverPath.join(' / '), pct: pct(`flat-${i}`) }));
          Object.entries(fbVirtualByPath).forEach(([pathKey, add]) => {
            if (!add) return;
            const markIdx = pathKey.indexOf(FB_GROUP_MARK);
            const segs = (markIdx >= 0 ? pathKey.slice(markIdx + 1) : pathKey).split('/').filter(Boolean);
            const base = [...currentPageFolderPath, ...segs];
            if (add.files.length) progress.push({ key: `byPath-${pathKey}-files`, label: filesIn(add.files.length, base[base.length - 1] || (markIdx >= 0 ? pathKey.slice(0, markIdx) : top)), pct: pct(`byPath-${pathKey}-files`) });
            fbFlattenTree(add.folders, base).forEach((entry, i) =>
              progress.push({ key: `byPath-${pathKey}-flat-${i}`, label: entry.serverPath.join(' / '), pct: pct(`byPath-${pathKey}-flat-${i}`) }));
          });
        }

        return (
          <FolderBuilderDialog
            place={place}
            path={fbNavPath.map(e => e.name)}
            onGoTo={fbNavigateTo}
            tree={tree}
            currentId={locId(fbNavPath)}
            accept={uploadFileRules.accept}
            types={uploadFileRules.chips.map(c => ({ label: c.label, limit: c.limit }))}
            onAddFolder={addVirtualFolder}
            onAddFiles={fbAddFilesHere}
            folders={lvFolders.map(vf => {
              const nav = [...fbNavPath, { id: vf.id, name: vf.name }];
              return { id: vf.id, name: vf.name, date: fmtDate(vf.addedAt), items: countIn(nav), deep: deepIn(nav) };
            })}
            files={lvFiles.map(vff => ({
              id: vff.id,
              name: vff.displayName || vff.file.name.replace(/\.[^.]+$/, ''),
              ext: extOf(vff.file.name), size: vff.file.size, date: fmtDate(vff.addedAt),
            }))}
            onOpenFolder={id => { const vf = lvFolders.find(f => f.id === id); if (vf) fbNavigateInto(vf); }}
            onRenameFolder={fbRenameFolder}
            onRenameFile={fbRenameFile}
            onRemove={fbRemoveItems}
            existing={existing}
            onRenameSaved={fbRenameSaved}
            onDeleteSaved={fbDeleteSaved}
            totals={totals}
            saving={folderBuilderUploading}
            progress={progress}
            onClose={() => fbHasWork() ? setShowFolderUnsavedWarning(true) : closeFolderBuilder()}
            onCreate={() => { void uploadVirtualFolders(); }}
            confirm={showFolderUnsavedWarning}
            onKeepEditing={() => setShowFolderUnsavedWarning(false)}
            onDiscard={() => closeFolderBuilder()}
            onCreateFromConfirm={() => { setShowFolderUnsavedWarning(false); void uploadVirtualFolders(); }}
          />
        );
      })()}

      {/* ── Create / Edit Folder Modal ─────────────────────────────────────────── */}
      {showCreateFolderModal && (
        <div className="fixed inset-0 backdrop-blur-sm flex items-center justify-center z-50" style={{ background: 'rgba(0,0,0,0.5)' }}>
          <div className={`relative flex flex-col mx-4 overflow-hidden ${isButtonLoading ? 'opacity-60 pointer-events-none' : ''}`} style={{ background: T.bg, borderRadius: '20px', border: `1.5px solid ${T.border}`, width: '100%', maxWidth: '860px', maxHeight: '85dvh', minHeight: 'min(380px, 85dvh)', boxShadow: `0 24px 60px rgba(0,0,0,0.16)` }} onClick={e => e.stopPropagation()}>
            {isButtonLoading && (
              <div className="absolute inset-0 backdrop-blur-sm flex items-center justify-center z-10 rounded-2xl" style={{ background: 'rgba(255,255,255,0.85)' }}>
                <div className="w-9 h-9 rounded-full animate-spin" style={{ border: `3px solid ${T.orangeLight}`, borderTopColor: T.orange }} />
              </div>
            )}

            {/* Folder modal hero header */}
            <div className="relative overflow-hidden flex-shrink-0" style={{ background: 'linear-gradient(135deg, #F08243 0%, #E8640C 52%, #C95308 100%)', padding: '16px 18px 22px', borderRadius: '18px 18px 0 0' }}>
              <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 }} viewBox="0 0 560 80" fill="none"><circle cx="530" cy="-8" r="65" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" /><circle cx="530" cy="-8" r="115" stroke="rgba(255,255,255,0.10)" strokeWidth="1.2" /></svg>
              <div style={{ position: 'relative', zIndex: 1 }} className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.22)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.30)' }}>
                    <Folder size={18} color="#fff" />
                  </div>
                  <div>
                    <h3 className="text-[14px] font-bold text-white">{editingFolder ? "Edit Folder" : "Create New Folder"}</h3>
                    <p className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.72)' }}>{editingFolder ? "Update folder details" : "Organize your files"}</p>
                  </div>
                </div>
                <button data-modal-close onClick={() => { setShowCreateFolderModal(false); setEditingFolder(null); setEditFolderName(""); setNewFolderName(""); setFolderTags([]); }} className="p-1.5 rounded-xl transition-all" style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.25)', color: 'rgba(255,255,255,0.85)' }} onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.30)'} onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.18)'}><X size={15} /></button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              <div className="rounded-2xl overflow-hidden" style={{ border: `1.5px solid ${T.border}` }}>
                <AccordionHeader icon={<Folder />} iconColor={T.orange} iconBg={T.orangeLight} title="Folder Details" subtitle={<span style={{ color: '#ef4444' }}>Required *</span>} sectionKey="folderName" currentKey={expandedSection} onToggle={setExpandedSection} />
                {expandedSection === "folderName" && (
                  <div className="p-4" style={{ background: T.bg }}>
                    <label className="block text-[11px] font-bold mb-2" style={{ color: T.textSub }}>Folder Name</label>
                    <input type="text" value={editingFolder ? editFolderName : newFolderName} onChange={(e) => editingFolder ? setEditFolderName(e.target.value) : setNewFolderName(e.target.value)} placeholder="Enter folder name…" autoFocus className="w-full px-3 py-2.5 text-[13px] outline-none transition-all" style={{ background: T.pageBg, border: `1.5px solid ${T.border}`, borderRadius: '10px', color: T.textMain }}
                      onFocus={e => { e.currentTarget.style.borderColor = T.orange; e.currentTarget.style.boxShadow = `0 0 0 3px ${T.orangeLight}`; }}
                      onBlur={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.boxShadow = 'none'; }}
                      onKeyPress={(e) => e.key === "Enter" && (editingFolder ? saveEditFolder() : createFolder())}
                    />
                  </div>
                )}
              </div>

              <div className="rounded-2xl overflow-hidden" style={{ border: `1.5px solid ${T.border}` }}>
                <AccordionHeader icon={<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" /></svg>} iconColor="#10b981" iconBg="rgba(16,185,129,0.08)" title="Tags" subtitle={folderTags.length > 0 ? `${folderTags.length} tag(s)` : "Add tags"} sectionKey="tags" currentKey={expandedSection} onToggle={setExpandedSection} />
                {expandedSection === "tags" && (
                  <div className="p-4 space-y-3" style={{ background: T.bg }}>
                    <div className="flex items-end gap-2">
                      <div className="flex-1"><label className="block text-[11px] font-bold mb-1.5" style={{ color: T.textSub }}>Tag Name</label><input type="text" value={currentTag} onChange={(e) => setCurrentTag(e.target.value)} placeholder="Tag name…" className="w-full px-3 py-2 text-[12px] outline-none" style={{ background: T.pageBg, border: `1.5px solid ${T.border}`, borderRadius: '10px', color: T.textMain }} onFocus={e => e.currentTarget.style.borderColor = T.orange} onBlur={e => e.currentTarget.style.borderColor = T.border} /></div>
                      <div><label className="text-[11px] font-bold mb-1.5 block" style={{ color: T.textSub }}>Color</label><input type="color" value={tagColor} onChange={(e) => setTagColor(e.target.value)} className="w-8 h-8 rounded-lg cursor-pointer" style={{ border: `1.5px solid ${T.border}` }} /></div>
                      <button onClick={() => { if (currentTag.trim()) addTag(currentTag.trim(), tagColor); }} disabled={!currentTag.trim()} className="px-3 py-2 text-white text-[12px] font-bold rounded-xl" style={{ background: currentTag.trim() ? T.orange : T.border }}>Add</button>
                    </div>
                    {folderTags.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {folderTags.map((tag, i) => (
                          <div key={i} className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold" style={{ background: `${tag.tagColor}15`, color: tag.tagColor, border: `1.5px solid ${tag.tagColor}35` }}>
                            {tag.tagName}<button onClick={() => removeTag(i)} className="ml-1"><X size={10} /></button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {!editingFolder && (
                <div className="rounded-2xl overflow-hidden" style={{ border: `1.5px solid ${T.border}` }}>
                  <AccordionHeader icon={<Lock />} iconColor={T.orange} iconBg={T.orangeLight} title="Access" subtitle={accessLevel === "private" ? "Only you" : accessLevel === "team" ? "Your team" : "Public"} sectionKey="access" currentKey={expandedSection} onToggle={setExpandedSection} />
                  {expandedSection === "access" && (
                    <div className="p-4 space-y-2" style={{ background: T.bg }}>
                      {[{ value: "private", icon: Lock, label: "Private" }, { value: "team", icon: Users, label: "Team" }, { value: "public", icon: Globe, label: "Public" }].map(({ value, icon: Icon, label }) => (
                        <label key={value} className="flex items-center gap-3 p-2.5 rounded-xl cursor-pointer transition-all" style={{ background: accessLevel === value ? T.orangeLight : T.pageBg, border: `1.5px solid ${accessLevel === value ? T.orange : T.border}` }}>
                          <input type="radio" name="accessLevel" value={value} checked={accessLevel === value} onChange={(e) => setAccessLevel(e.target.value)} className="w-3.5 h-3.5" style={{ accentColor: T.orange }} />
                          <Icon size={14} style={{ color: accessLevel === value ? T.orange : T.textMuted }} />
                          <span className="text-[12px] font-semibold" style={{ color: accessLevel === value ? T.orange : T.textMain }}>{label}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 p-4 flex-shrink-0" style={{ borderTop: `1px solid ${T.border}`, background: T.pageBg }}>
              <button data-modal-dismiss onClick={() => { setShowCreateFolderModal(false); setEditingFolder(null); setNewFolderName(""); setFolderTags([]); }} className="px-4 py-2 rounded-xl text-[12px] font-bold transition-all" style={{ background: T.bg, color: T.textSub, border: `1.5px solid ${T.border}` }}>Cancel</button>
              <button onClick={async () => { setIsButtonLoading(true); editingFolder ? await saveEditFolder() : await createFolder(); setIsButtonLoading(false); }} disabled={(editingFolder ? !editFolderName.trim() : !newFolderName.trim()) || isButtonLoading}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-[12px] font-bold text-white transition-all"
                style={{ background: T.orange, boxShadow: `0 4px 12px ${T.orangeGlow}` }}
                onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = T.orangeDark}
                onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = T.orange}
              >
                {isButtonLoading ? <><div className="w-3.5 h-3.5 rounded-full animate-spin" style={{ border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff' }} />{editingFolder ? "Updating…" : "Creating…"}</> : <><Folder size={14} />{editingFolder ? "Update Folder" : "Create Folder"}</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete Confirm ──────────────────────────────────────────────────────── */}
      {/* ── Delete Confirm ── */}
      {showDeleteConfirm && deleteTarget && (
        <div className="fixed inset-0 backdrop-blur-sm flex items-center justify-center z-50"
          style={{ background: 'rgba(0,0,0,0.5)' }}>
          <div className="mx-4 p-6 rounded-2xl"
            style={{ background: T.bg, border: `1.5px solid ${T.border}`, width: '100%', maxWidth: '340px', boxShadow: '0 20px 50px rgba(0,0,0,0.15)' }}>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
                style={{ background: 'rgba(239,68,68,0.1)' }}>
                <Trash2 size={20} style={{ color: '#ef4444' }} />
              </div>
              <div>
                <h3 className="text-[14px] font-bold" style={{ color: T.textMain }}>
                  {/* Show correct type label */}
                  Delete {deleteTarget.item?.isPage ? "page" : deleteTarget.type}
                </h3>
                <p className="text-[12px] mt-0.5" style={{ color: T.textMuted }}>
                  This action cannot be undone
                </p>
              </div>
            </div>

            <p className="text-[13px] mb-5" style={{ color: T.textSub }}>
              Are you sure you want to delete "
              <span style={{ color: T.textMain, fontWeight: 700 }}>{deleteTarget.name}</span>"?
            </p>

            <div className="flex justify-end gap-3">
              <button
                onClick={() => { setShowDeleteConfirm(false); setDeleteTarget(null); }}
                className="px-4 py-2 rounded-xl text-[12px] font-bold transition-all"
                style={{ background: T.pageBg, color: T.textSub, border: `1.5px solid ${T.border}` }}
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  if (deleteTarget.item?.isPage) {
                    // Page delete — calls the pages API
                    await doDeletePage(deleteTarget.item.id, deleteTarget.name);
                  } else if (deleteTarget.type === "folder") {
                    await deleteFolder(deleteTarget.item);
                  } else {
                    await deleteFile(deleteTarget.item.id);
                  }
                }}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl text-[12px] font-bold text-white transition-all flex items-center gap-1.5 disabled:opacity-70 disabled:cursor-not-allowed"
                style={{ background: '#ef4444' }}
                onMouseEnter={e => !isDeleting && ((e.currentTarget as HTMLElement).style.background = '#dc2626')}
                onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = '#ef4444'}
              >
                {isDeleting ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Deleting…</> : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ── Hide / Show to students: Yes / No ─────────────────────────────── */}
      <VisibilityConfirmModal
        target={visibilityTarget}
        saving={isSavingVisibility}
        onNo={() => setVisibilityTarget(null)}
        onYes={confirmVisibility}
      />
      {/* ── Viewers ──────────────────────────────────────────────────────────────── */}
      {showZipViewer && <ZipViewer privateHelp={raisedHands("zip", currentZipFileId, "ph-plain")} fileUrl={currentZipUrl} fileName={currentZipName} onClose={() => setShowZipViewer(false)} />}

{showPDFViewer && (
  <PDFViewer
    teacherMode
    fileUrl={currentPDFUrl}
    fileName={currentPDFName}
    fileId={currentPDFFileId}
    entityType={selectedNode?.type}
    entityId={selectedNode?.id}
    tabType={activeTab || ""}
    subcategory={activeSubcategory || ""}
    folderPath={getCurrentNavState().currentFolderPath}
    apiBaseUrl={API_BASE_URL}
    courseId={courseId || ""}
    hierarchy={breadcrumbs.map(b => b.label)}
    trail={viewerTrail("PDF")}
    // Course Setup › Resource Type › PDF › MCQ (on unless turned off) / Exercise / Poll
    mcqEnabled={(courseStructureResponse?.data?.resourcesType as any)?.iDo?.pdf?.mcq !== false}
    exerciseEnabled={(courseStructureResponse?.data?.resourcesType as any)?.iDo?.pdf?.exercise === true}
    pollKinds={pollKindsOn((courseStructureResponse?.data?.resourcesType as any)?.iDo?.pdf)}
    strictMode={strictOn(courseStructureResponse?.data?.resourcesType, "pdf")}
    helpKind={helpKindOf(courseStructureResponse?.data?.resourcesType, "pdf")}
    whiteboard={whiteboardOn(courseStructureResponse?.data?.resourcesType, "pdf")}
    configuredLanguages={configuredLanguages}
    onDownload={() => {
      const a = document.createElement("a");
      a.href = typeof currentPDFUrl === "string" ? currentPDFUrl : "";
      a.download = currentPDFName || "document.pdf";
      a.click();
    }}
    onClose={() => {
      setShowPDFViewer(false);
      setCurrentPDFUrl("");
      setCurrentPDFName("");
      setCurrentPDFFileId("");
    }}
  />
)}
   {showPPTViewer && (
  <PPTViewer
    teacherMode
    onClose={() => {
      setShowPPTViewer(false);
      setCurrentPPTUrl("");
      setCurrentPPTName("");
      setCurrentPPTFileId("");
    }}
    pptUrl={currentPPTUrl}
    title={currentPPTName}
    hierarchy={breadcrumbs.map(b => b.label)}
    trail={viewerTrail("PPT")}
    fileId={currentPPTFileId}
    entityType={selectedNode?.type || ""}
    entityId={selectedNode?.id || ""}
    tabType={toBackendTab(activeTab)}
    subcategory={activeSubcategory}
    folderPath={getCurrentNavState().currentFolderPath}
    apiBaseUrl={API_BASE_URL}
    courseId={courseId || ""}
    viewerMode={(courseStructureResponse?.data?.resourcesType as any)?.iDo?.ppt?.viewer}
    // Course Setup › Resource Type › PPT › MCQ (on unless turned off) / Exercise / Poll
    mcqEnabled={(courseStructureResponse?.data?.resourcesType as any)?.iDo?.ppt?.mcq !== false}
    exerciseEnabled={(courseStructureResponse?.data?.resourcesType as any)?.iDo?.ppt?.exercise === true}
    pollKinds={pollKindsOn((courseStructureResponse?.data?.resourcesType as any)?.iDo?.ppt)}
    strictMode={strictOn(courseStructureResponse?.data?.resourcesType, "ppt")}
    helpKind={helpKindOf(courseStructureResponse?.data?.resourcesType, "ppt")}
    whiteboard={whiteboardOn(courseStructureResponse?.data?.resourcesType, "ppt")}
    configuredLanguages={configuredLanguages}
    onDownload={() => {
      const a = document.createElement("a");
      a.href = currentPPTUrl;
      a.download = currentPPTName || "presentation.pptx";
      a.click();
    }}
  />
)}
      {/* Word Viewer */}
{showWordViewer && (
  <WordViewer
    fileUrl={currentWordUrl}
    fileName={currentWordName}
    fileId={currentWordFileId}
    entityType={selectedNode?.type || ""}
    entityId={selectedNode?.id || ""}
    tabType={toBackendTab(activeTab)}
    subcategory={activeSubcategory}
    folderPath={getCurrentNavState().currentFolderPath}
    apiBaseUrl={API_BASE_URL}
    courseId={courseId || ""}
    // Course Setup › Resource Type › Word › MCQ (on unless turned off) / Exercise / Poll
    mcqEnabled={(courseStructureResponse?.data?.resourcesType as any)?.iDo?.word?.mcq !== false}
    exerciseEnabled={(courseStructureResponse?.data?.resourcesType as any)?.iDo?.word?.exercise === true}
    pollKinds={pollKindsOn((courseStructureResponse?.data?.resourcesType as any)?.iDo?.word)}
    strictMode={strictOn(courseStructureResponse?.data?.resourcesType, "word")}
    helpKind={helpKindOf(courseStructureResponse?.data?.resourcesType, "word")}
    configuredLanguages={configuredLanguages}
    onClose={() => {
      setShowWordViewer(false);
      setCurrentWordUrl("");
      setCurrentWordName("");
      setCurrentWordFileId("");
    }}
    isTeacher={true}
    breadcrumbs={breadcrumbs}
    trail={viewerTrail("Word")}
    currentCourseName={courseStructureResponse?.data?.courseName || "Course"}
  />
)}

      {/* TXT Viewer */}
  {showTxtViewer && (
  <TxtViewerTeacher
    // No row of its own in Course Setup: a document, as Word
    privateHelp={raisedHands("word", currentTxtFileId)}
    fileUrl={currentTxtUrl}
    fileName={currentTxtName}
    isOpen={showTxtViewer}
    onClose={() => {
      setShowTxtViewer(false);
      setCurrentTxtUrl("");
      setCurrentTxtName("");
    }}
    trail={viewerTrail("Text")}
  />
)}
      {/* Image Viewer */}
     {showImageViewer && (
  <ImageViewer
    privateHelp={raisedHands("image", currentImageFileId)}
    isOpen={showImageViewer}
    imageUrl={currentImageUrl}
    title={currentImageName}
    fileId={currentImageFileId}
    entityType={selectedNode?.type}
    entityId={selectedNode?.id}
    tabType={activeTab || ""}
    subcategory={activeSubcategory || ""}
    folderPath={getCurrentNavState().currentFolderPath}
    onClose={() => {
      setShowImageViewer(false);
      setCurrentImageUrl("");
      setCurrentImageName("");
      setCurrentImageFileId("");
      setImagePlaylist([]);
      setCurrentImageIndex(0);
    }}
    apiBaseUrl={API_BASE_URL}
    isTeacher={true}
    allImages={imagePlaylist}
    currentImageIndex={currentImageIndex}
    onImageChange={(idx) => {
      setCurrentImageIndex(idx);
      const img = imagePlaylist[idx];
      setCurrentImageUrl(img.fileUrl);
      setCurrentImageName(img.title);
      setCurrentImageFileId(img.id);
    }}
    trail={viewerTrail("Image")}
  />
)}

      {showVideoViewer && (
        <VideoViewer
          fileUrl={currentVideoUrl}
          fileName={currentVideoName}
          fileId={currentVideoFileId}
          entityType={selectedNode?.type}
          entityId={selectedNode?.id}
          tabType={activeTab}
          subcategory={activeSubcategory}
          folderPath={getCurrentNavState().currentFolderPath}
          availableResolutions={currentVideoResolutions}
          fileUrlMap={currentVideoFileUrlMap}
          {...viewerFeaturesFor("video")}
          isVideo={true}
          allVideos={videoPlaylist}
          currentVideoIndex={currentVideoIndex}
          onVideoChange={(idx) => {
            setCurrentVideoIndex(idx);
            const v = videoPlaylist[idx];
            setCurrentVideoUrl(v.fileUrl || "");
            setCurrentVideoName(v.fileName);
            setCurrentVideoResolutions(v.availableResolutions || []);
            setCurrentVideoFileUrlMap(v.fileUrlMap || {});
            setCurrentVideoFileId(v.id);
          }}
          onClose={() => {
            setShowVideoViewer(false);
            setCurrentVideoUrl("");
            setCurrentVideoName("");
            setCurrentVideoResolutions([]);
            setCurrentVideoFileUrlMap({});
            setVideoPlaylist([]);
            setCurrentVideoIndex(0);
            setCurrentVideoFileId("");
          }}
          apiBaseUrl={API_BASE_URL}
          isTeacher={true}
          courseId={courseId || ""}
          hierarchy={breadcrumbs.map(b => b.label)}
          trail={viewerTrail("Video")}
          // Course Setup › Resource Type › Video › MCQ (on unless turned off) / Exercise / Poll
          mcqEnabled={(courseStructureResponse?.data?.resourcesType as any)?.iDo?.video?.mcq !== false}
          exerciseEnabled={(courseStructureResponse?.data?.resourcesType as any)?.iDo?.video?.exercise === true}
          pollKinds={pollKindsOn((courseStructureResponse?.data?.resourcesType as any)?.iDo?.video)}
          strictMode={strictOn(courseStructureResponse?.data?.resourcesType, "video")}
          helpKind={helpKindOf(courseStructureResponse?.data?.resourcesType, "video")}
          configuredLanguages={configuredLanguages}
        />
      )}
    </>
  );
}
