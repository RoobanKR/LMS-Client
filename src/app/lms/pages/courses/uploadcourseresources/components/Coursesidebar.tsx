"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  File as FileIcon,
  Folder,
  Layers,
  Library,
  Loader2,
  LogOut,
  Search,
  User as UserIcon,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { CourseRailHeader } from "@/app/lms/shared/ui/CourseRailHeader";
import StudentViewMenuItem from "@/app/lms/component/StudentViewMenuItem";
import { currentCourseId } from "@/app/lms/pages/courses/coursesdetailedview/components/useAccountMenu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getToken, clearAllStorage } from "@/lib/session";
import { enterStudentView } from "@/lib/studentView";
import { postLogout } from "@/app/lms/pages/logs/api/activityLog";
import { logoutUser } from "@/apiServices/tokenVerify";

import { groupByPhase } from "@/lib/phaseGroups";

import type { CourseNode } from "./Types";

/* ─── Constants ─────────────────────────────────────────────────────────────── */
const OPEN_W             = 260;
const COLLAPSED_W        = 56;
const COLLAPSE_BREAKPOINT = 80;

/* ─── Design tokens — light theme ──────────────────────────────────────────── */
const T = {
  // Flat rail: the sidebar body is TRANSPARENT so the app's gray canvas shows
  // through (floating-workspace theme); raised elements use `surface` white.
  bg:           "transparent",
  surface:      "#ffffff",
  surfaceEl:    "#f8fafc",
  surfaceHov:   "#f4f5f7",
  surfaceAct:   "rgba(232,100,12,0.08)",
  border:       "#eef0f4",
  borderSub:    "#e5e7eb",
  borderAcc:    "rgba(232,100,12,0.24)",
  acc:          "#E8640C",
  accBright:    "#E8640C",
  accLight:     "rgba(232,100,12,0.10)",
  accGlow:      "rgba(232,100,12,0.16)",
  accGrad:      "linear-gradient(135deg,#F08243 0%,#E8640C 100%)",
  text:         "#0F172A",
  textSub:      "#334155",
  textFaint:    "#64748B",
  textGhost:    "#94A3B8",
  success:      "#059669",
  font:         "'Poppins','DM Sans','Segoe UI',sans-serif",
};

/* ─── Per-type tones ────────────────────────────────────────────────────────── */
const typeTones: Record<CourseNode["type"], { icon: string; label: string }> = {
  course:    { icon: T.acc,        label: T.acc },
  module:    { icon: T.textSub,    label: T.textSub },
  submodule: { icon: T.textSub,    label: T.textSub },
  topic:     { icon: T.textFaint,  label: T.textFaint },
  subtopic:  { icon: T.textFaint,  label: T.textFaint },
  assessment: { icon: T.textFaint, label: T.textFaint },
};

const toneFor = (type: CourseNode["type"]) => typeTones[type] ?? typeTones.topic;

/* ─── Helpers ───────────────────────────────────────────────────────────────── */
const formatType = (type: CourseNode["type"]) =>
  type === "submodule" ? "Sub Module" : type.charAt(0).toUpperCase() + type.slice(1);

const initials = (value: string) => {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "C";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
};

const containsSelected = (node: CourseNode, selectedId: string | null): boolean =>
  !!selectedId &&
  !!node.children?.some(
    (child) => child.id === selectedId || containsSelected(child, selectedId),
  );

type SearchMatch = { node: CourseNode; trail: string[] };
const buildMatches = (
  nodes: CourseNode[],
  q: string,
  trail: string[] = [],
): SearchMatch[] => {
  const out: SearchMatch[] = [];
  for (const node of nodes) {
    const nextTrail = node.type === "course" ? trail : [...trail, node.name];
    if (node.type !== "course" && node.name.toLowerCase().includes(q))
      out.push({ node, trail });
    if (node.children?.length)
      out.push(...buildMatches(node.children, q, nextTrail));
  }
  return out;
};

/* ─── Node icon ─────────────────────────────────────────────────────────────── */
const NodeIcon = ({
  type,
  size,
  color,
}: {
  type: CourseNode["type"];
  size: number;
  color?: string;
}) => {
  const c = color ?? toneFor(type).icon;
  const props = { size, strokeWidth: 1.8, color: c };
  if (type === "course")    return <BookOpen  {...props} />;
  if (type === "module" || type === "submodule") return <Folder {...props} fill={c} />;
  if (type === "assessment") return <ClipboardCheck {...props} />;
  return <FileIcon {...props} />;
};

/* ─── Font + global styles ──────────────────────────────────────────────────── */
const FontImport = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
    .sb-sidebar * { box-sizing: border-box; }
    .sb-sidebar { font-family: 'Poppins', 'DM Sans', 'Segoe UI', sans-serif; -webkit-font-smoothing: antialiased; }
    .sb-row { transition: background .16s ease, color .16s ease; cursor: pointer; }
    .sb-input { outline: none; transition: border-color .15s ease, box-shadow .15s ease; }
    .sb-input:focus { border-color: rgba(232,100,12,.4) !important; box-shadow: 0 0 0 3px rgba(232,100,12,.10) !important; }
    .sb-scroll { scrollbar-width: thin; scrollbar-color: #d4d8df transparent; }
    .sb-scroll::-webkit-scrollbar { width: 4px; }
    .sb-scroll::-webkit-scrollbar-thumb { background: #d4d8df; border-radius: 4px; }
    .sb-skeleton { animation: sbPulse 1.4s ease-in-out infinite; }
    @keyframes sbPulse { 0%,100%{opacity:1} 50%{opacity:.35} }
    @keyframes sbFadeIn { from{opacity:0;transform:translateY(4px)} to{opacity:1;transform:translateY(0)} }
    @keyframes sbSpin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
    .sb-icon-btn { transition: background .15s, border-color .15s, color .15s; }
    .sb-icon-btn:hover { background: #f4f5f7 !important; border-color: #e5e7eb !important; color: #E8640C !important; }
    .sb-chip-btn { transition: background .15s, border-color .15s, color .15s; }
    .sb-chip-btn:hover { background: #f4f5f7 !important; border-color: #e5e7eb !important; color: #E8640C !important; }
    .sb-node-row { transition: background .12s ease; }
    .sb-node-row:hover { background: rgba(15,23,42,0.045); }
    .sb-node-row.sb-node-selected,
    .sb-node-row.sb-node-selected:hover { background: rgba(249,115,22,0.12); }
    .sb-node-row.sb-node-onpath,
    .sb-node-row.sb-node-onpath:hover { background: rgba(15,23,42,0.055); }
  `}</style>
);

/* ─── Loading skeleton ──────────────────────────────────────────────────────── */
const LoadingSidebar = ({ width }: { width: number }) => (
  <div
    className="sb-sidebar"
    style={{
      width,
      height: "100%",
      display: "flex",
      flexDirection: "column",
      background: T.bg,
    }}
  >
    <FontImport />
    <div style={{ padding: "12px 12px 10px", borderBottom: `1px solid ${T.border}` }}>
      <div className="sb-skeleton" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 32, height: 32, borderRadius: 9, background: T.surfaceEl }} />
        <div style={{ flex: 1 }}>
          <div style={{ width: "60%", height: 8, borderRadius: 4, background: T.surfaceEl, marginBottom: 6 }} />
          <div style={{ width: "85%", height: 11, borderRadius: 4, background: T.surfaceEl }} />
        </div>
      </div>
    </div>
    <div style={{ padding: "10px 10px 8px", borderBottom: `1px solid ${T.border}` }}>
      <div className="sb-skeleton" style={{ height: 32, borderRadius: 8, background: T.surfaceEl, marginBottom: 8 }} />
      <div style={{ display: "flex", gap: 6 }}>
        <div className="sb-skeleton" style={{ flex: 1, height: 28, borderRadius: 7, background: T.surfaceEl }} />
        <div className="sb-skeleton" style={{ flex: 1, height: 28, borderRadius: 7, background: T.surfaceEl }} />
      </div>
    </div>
    <div style={{ flex: 1, padding: "8px 8px", display: "flex", flexDirection: "column", gap: 6 }}>
      {Array.from({ length: 7 }).map((_, i) => (
        <div
          key={i}
          className="sb-skeleton"
          style={{
            height: 38, borderRadius: 8, background: T.surfaceEl,
            marginLeft: `${Math.min(i % 4, 3) * 12}px`,
          }}
        />
      ))}
    </div>
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
      padding: "12px", borderTop: `1px solid ${T.border}`,
      fontSize: 11.5, color: T.textFaint, fontFamily: T.font,
    }}>
      <Loader2 size={14} style={{ animation: "sbSpin .8s linear infinite", color: T.acc }} />
      Loading course map…
    </div>
  </div>
);

/* ─── Icon button ───────────────────────────────────────────────────────────── */
const IconBtn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ children, style, ...rest }) => (
  <button
    type="button"
    className="sb-icon-btn"
    style={{
      width: 30, height: 30, borderRadius: 8, flexShrink: 0,
      display: "flex", alignItems: "center", justifyContent: "center",
      border: `1px solid ${T.border}`, background: T.surface,
      cursor: "pointer", color: T.textFaint, padding: 0,
      ...style,
    }}
    {...rest}
  >
    {children}
  </button>
);

/* ─── Section label ─────────────────────────────────────────────────────────── */
const SectionLabel = ({ label }: { label: string }) => (
  <div style={{
    fontFamily: T.font, fontSize: 11, fontWeight: 600,
    letterSpacing: "0.05em", textTransform: "uppercase" as const,
    color: T.textGhost, padding: "12px 16px 6px",
  }}>
    {label}
  </div>
);

/* ─── Phase dropdown row ──────────────────────────────────────────────────────
   A phased course (Placement Training) is built per phase — Course Structure
   and the Program Calendar pick a phase first, then its modules. The syllabus
   mirrors that: one dropdown per phase holding that phase's modules. */
const PhaseRow: React.FC<{
  label: string; count: number; isOpen: boolean; onToggle: () => void;
}> = ({ label, count, isOpen, onToggle }) => {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      onClick={onToggle}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      aria-expanded={isOpen}
      title={label}
      style={{
        display: "flex", alignItems: "center", gap: 8,
        width: "calc(100% - 8px)", margin: "6px 8px 2px 0", padding: "6px 10px 6px 6px",
        border: "none", borderRadius: 8,
        background: hover ? "rgba(15,23,42,0.045)" : "transparent",
        cursor: "pointer", userSelect: "none", textAlign: "left",
        fontFamily: T.font, transition: "background .12s",
      }}
    >
      <span style={{ color: T.textFaint, display: "flex", flexShrink: 0 }}>
        {isOpen ? <ChevronDown size={14} strokeWidth={2} /> : <ChevronRight size={14} strokeWidth={2} />}
      </span>
      <Layers size={15} strokeWidth={2} color={T.acc} style={{ flexShrink: 0 }} />
      <span style={{
        flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 700, color: T.text,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>
        {label}
      </span>
      <span style={{ fontSize: 12, color: T.textGhost, flexShrink: 0 }}>
        {count} {count === 1 ? "module" : "modules"}
      </span>
    </button>
  );
};

/* ─── File-tree rows (same language as the student course sidebar) ─────────
   Branch = chevron + filled folder (+ "01." number on modules) + title +
   lesson count. Leaf = page icon + title. Children hang off one thin guide
   line with a short tick per row. Selection is a soft orange tint with black
   text; the module holding the selection gets a light gray row and an orange
   folder. */
const TREE = {
  line:    "#E2E4E9",
  root:    "#1f2328",
  chevron: "#475569",
  folder:  "#64748B",
  file:    "#94A3B8",
};

/** Lessons ("files") under a node — the right-hand count on folder rows. */
// A module's "Assessment" item is not a lesson.
const leafCount = (node: CourseNode): number =>
  node.type === "assessment" ? 0
    : node.children?.length ? node.children.reduce((s, c) => s + leafCount(c), 0) : 1;

/** "01.", "02." number the modules only: an assessment module's row (an
 *  "assessment" item at the top level) gets no number. */
const moduleNumber = (items: CourseNode[], i: number): number | undefined =>
  items[i]?.type === "assessment" ? undefined
    : items.slice(0, i).filter((n) => n.type !== "assessment").length;

interface TreeNodeProps {
  node: CourseNode;
  depth: number;
  /** Position among the top-level modules — rendered as "01.", "02.". */
  index?: number;
  selectedNode: CourseNode | null;
  expandedNodes: Set<string>;
  onNodeSelect: (node: CourseNode) => void;
  onToggleNode: (id: string) => void;
}

const TreeNode: React.FC<TreeNodeProps> = ({
  node, depth, index, selectedNode, expandedNodes, onNodeSelect, onToggleNode,
}) => {
  const hasChildren = !!node.children?.length;
  const isExpanded  = expandedNodes.has(node.id);
  const isSelected  = selectedNode?.id === node.id;
  const onPath      = !isSelected && containsSelected(node, selectedNode?.id ?? null);
  const tint        = isSelected || onPath;
  const top         = depth === 0;
  const folderColor = tint ? T.acc : TREE.folder;
  const lessons     = hasChildren ? leafCount(node) : 0;
  // An assessment module's row (top level, no dropdown): lined up and styled
  // like the module rows.
  const asmtModule  = top && node.type === "assessment";

  const select = () => {
    onNodeSelect(node);
    if (hasChildren && !isExpanded) onToggleNode(node.id);
  };

  return (
    <div style={{ animation: "sbFadeIn .16s ease both" }}>
      <div
        className={`sb-node-row${isSelected ? " sb-node-selected" : onPath ? " sb-node-onpath" : ""}`}
        onClick={select}
        title={node.name}
        style={{
          display: "flex", alignItems: "center", gap: 8,
          padding: top ? "7px 10px 7px 6px" : "6px 10px 6px 6px",
          margin: "1px 8px 1px 0",
          borderRadius: 8,
          cursor: "pointer", userSelect: "none",
        }}
      >
        {hasChildren && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleNode(node.id); }}
            aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
            style={{
              width: 14, height: 14, border: "none", background: "transparent", padding: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              color: TREE.chevron, cursor: "pointer", flexShrink: 0,
            }}
          >
            {isExpanded ? <ChevronDown size={14} strokeWidth={2} /> : <ChevronRight size={14} strokeWidth={2} />}
          </button>
        )}
        {asmtModule && <span aria-hidden style={{ width: 14, flexShrink: 0 }} />}

        {hasChildren ? (
          <Folder
            size={top ? 17 : 15} strokeWidth={1.8}
            color={folderColor} fill={folderColor}
            style={{ flexShrink: 0 }}
          />
        ) : node.type === "assessment" ? (
          <ClipboardCheck size={asmtModule ? 17 : 15} strokeWidth={1.8} color={isSelected ? T.acc : asmtModule ? TREE.folder : TREE.file} style={{ flexShrink: 0 }} />
        ) : (
          <FileIcon size={15} strokeWidth={1.8} color={isSelected ? T.acc : TREE.file} style={{ flexShrink: 0 }} />
        )}

        <span style={{
          flex: 1, minWidth: 0,
          fontFamily: T.font,
          fontSize: top ? 14 : 13.5,
          fontWeight: hasChildren || isSelected || asmtModule ? 600 : 500,
          color: hasChildren || isSelected || asmtModule ? T.text : T.textSub,
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        }}>
          {index !== undefined && (
            <span style={{ marginRight: 6, fontVariantNumeric: "tabular-nums" }}>
              {String(index + 1).padStart(2, "0")}.
            </span>
          )}
          {node.name}
        </span>

        {hasChildren && (
          <span
            title={`${lessons} ${lessons === 1 ? "lesson" : "lessons"}`}
            style={{
              fontFamily: T.font, fontSize: 11.5, fontWeight: 400, flexShrink: 0,
              color: T.textFaint, fontVariantNumeric: "tabular-nums",
            }}
          >
            {lessons}
          </span>
        )}
      </div>

      {/* Children — guide line under the chevron, a tick per child row. */}
      {hasChildren && isExpanded && (
        <div style={{ marginLeft: 13, borderLeft: `1px solid ${TREE.line}`, paddingBottom: 2 }}>
          {node.children!.map((child) => (
            <div key={child.id} style={{ position: "relative" }}>
              <span aria-hidden style={{
                position: "absolute", left: 0, top: 17, width: 10, height: 1,
                background: TREE.line, pointerEvents: "none",
              }} />
              <div style={{ paddingLeft: 10 }}>
                <TreeNode
                  node={child}
                  depth={depth + 1}
                  selectedNode={selectedNode}
                  expandedNodes={expandedNodes}
                  onNodeSelect={onNodeSelect}
                  onToggleNode={onToggleNode}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ─── Props ─────────────────────────────────────────────────────────────────── */
interface Props {
  courseData:           CourseNode[];
  selectedNode:         CourseNode | null;
  expandedNodes:        Set<string>;
  sidebarWidth:         number;
  searchQuery:          string;
  courseName:           string;
  moduleCount:          number;
  onNodeSelect:         (node: CourseNode) => void;
  onToggleNode:         (id: string) => void;
  onSidebarWidthChange: (width: number) => void;
  onSearchChange:       (query: string) => void;
  onMouseDown:          (event: React.MouseEvent) => void;
  onExpandAll?:         () => void;
  onCollapseAll?:       () => void;
  isLoading?:           boolean;
  /** For Student View: the course (else read from the address) and what is open in it. */
  courseId?:            string | null;
  activeTab?:           "I_Do" | "We_Do" | "You_Do" | null;
  activeSubcategory?:   string;
}

/** The student course page's name for each section (its `method` parameter). */
const STUDENT_METHOD = { I_Do: "i-do", We_Do: "we-do", You_Do: "you-do" } as const;

/* ═══════════════════════════════════════════════════════════════════════════
   MAIN EXPORT
   ═══════════════════════════════════════════════════════════════════════════ */
export const CourseSidebar: React.FC<Props> = ({
  courseData,
  selectedNode,
  expandedNodes,
  sidebarWidth,
  searchQuery,
  courseName,
  onNodeSelect,
  onToggleNode,
  onSidebarWidthChange,
  onSearchChange,
  onMouseDown,
  onExpandAll,
  onCollapseAll,
  isLoading = false,
  courseId,
  activeTab,
  activeSubcategory,
}) => {
  const router = useRouter();
  const isCollapsed = sidebarWidth <= COLLAPSE_BREAKPOINT;

  // Back goes to the section the user actually came in through. This screen is
  // mounted by two routes — /lms/pages/courses/uploadcourseresources and
  // /lms/pages/coursestructure/uploadcourseresources — so a hard-coded
  // "/lms/pages/courses" dropped anyone who arrived via Course Structure onto a
  // page they had never visited. Mirrors `useParentSection` in the page.
  const pathname = usePathname() || "";
  const back = pathname.startsWith("/lms/pages/coursestructure")
    ? { href: "/lms/pages/coursestructure", title: "Back to course management" }
    : { href: "/lms/pages/courses", title: "Back to courses" };

  // Signed-in profile for the footer row (replaces the old selected-node
  // status) — same identity + real logout flow as the app's other sidebars.
  // `email` is the account's unique identity — a name and a role can repeat
  // across people, so the identity row carries it under them.
  const [account, setAccount] = useState({ name: "User", role: "", email: "", initial: "U" });
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem("smartcliff_userData") || "null");
      if (u) {
        setAccount({
          name: `${u.firstName || ""} ${u.lastName || ""}`.trim() || "User",
          role: u.role?.renameRole || u.role?.originalRole || "",
          email: (u.email || "").trim(),
          initial: (u.firstName?.charAt(0) || "U").toUpperCase(),
        });
      }
    } catch { /* keep defaults */ }
  }, []);
  const handleLogout = async () => {
    setSigningOut(true);
    const token = getToken();
    try {
      // postLogout must run while the token is still stored — it records the
      // session duration in the activity log.
      await postLogout();
      if (token) await logoutUser(token);
    } catch (e) {
      console.error("Logout error:", e);
    } finally {
      clearAllStorage();
      window.location.href = "/login";
    }
  };

  // Student View from here opens this same course, on the lesson and activity
  // open now, so what was just added is checked in place. Exit comes back to
  // the same spot (the address does not carry every kind of node by itself).
  const openStudentView = () => {
    const id = courseId || currentCourseId();
    if (!id) return enterStudentView();
    const place = new URLSearchParams();
    const back = new URL(window.location.href);
    if (selectedNode && selectedNode.type !== "course") {
      place.set("restoreNodeId", selectedNode.id);
      if (activeTab) {
        place.set("method", STUDENT_METHOD[activeTab]);
        if (activeSubcategory) place.set("activity", activeSubcategory);
        back.searchParams.set("nodeId", selectedNode.id);
        back.searchParams.set("activeTab", activeTab);
        back.searchParams.set("activeSubcategory", activeSubcategory || "");
      }
    }
    const query = place.toString();
    enterStudentView(
      `/lms/pages/courses/coursesdetailedview/${encodeURIComponent(id)}${query ? `?${query}` : ""}`,
      back.pathname + back.search + back.hash,
    );
  };

  const accountMenu = (
    <DropdownMenuContent
      side="top"
      align="start"
      sideOffset={8}
      data-zoom-aligned
      className="w-52 bg-surface border border-hairline-strong rounded-tile shadow-lg p-1.5 z-popover"
    >
      <StudentViewMenuItem onOpen={openStudentView} />
      <DropdownMenuItem
        onClick={() => router.push("/lms/pages/profile")}
        className="flex items-center gap-2.5 px-2.5 py-2 text-sm font-medium text-body rounded-chip hover:bg-row-hover transition-colors cursor-pointer"
      >
        <UserIcon className="w-4 h-4 text-subtle" />
        Profile
      </DropdownMenuItem>
      <DropdownMenuSeparator className="my-1 bg-hairline" />
      <DropdownMenuItem
        onSelect={(e) => {
          // Stays open, so "Signing out..." shows until the login page loads.
          e.preventDefault();
          handleLogout();
        }}
        disabled={signingOut}
        className="flex items-center gap-2.5 px-2.5 py-2 text-sm font-medium text-danger-700 rounded-chip hover:bg-danger-50 transition-colors cursor-pointer disabled:opacity-60"
      >
        {signingOut
          ? <Loader2 className="w-4 h-4 animate-spin" />
          : <LogOut className="w-4 h-4 text-danger-700" />}
        {signingOut ? "Signing out..." : "Sign Out"}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  const roots = useMemo(
    () =>
      courseData[0]?.type === "course"
        ? courseData[0].children ?? []
        : courseData,
    [courseData],
  );

  const matches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return q ? buildMatches(courseData, q) : [];
  }, [courseData, searchQuery]);

  // Phased course: one dropdown per phase holding its modules (the server's
  // `phaseNames` are the batch phases, so a pre-phase module lands under the
  // true first phase). null keeps the flat list for an unphased course.
  const phaseGroups = useMemo(
    () => groupByPhase(
      roots,
      (node) => node.originalData?.phase,
      courseData[0]?.type === "course" ? courseData[0].originalData?.phaseNames || [] : [],
      // Phases Service Mapping hides ("Hide" box) are left out, modules and all.
      courseData[0]?.type === "course" ? courseData[0].originalData?.hiddenPhases || [] : [],
    ),
    [roots, courseData],
  );
  // Dropdowns opened / closed by hand; the rest follow the default — the phase
  // holding the open or selected module, else the first phase.
  const [phaseOpen, setPhaseOpen] = useState<Record<string, boolean>>({});

  if (isLoading) return <LoadingSidebar width={sidebarWidth} />;

  /* ── COLLAPSED ── */
  if (isCollapsed) {
    return (
      <div
        className="sb-sidebar"
        style={{
          width: sidebarWidth, height: "100%",
          display: "flex", flexDirection: "column",
          alignItems: "center", gap: 10,
          background: T.bg,
          padding: "10px 0",
        }}
      >
        <FontImport />

        {/* Expand button */}
        <button
          type="button"
          className="sb-icon-btn"
          onClick={() => onSidebarWidthChange(OPEN_W)}
          style={{
            width: 34, height: 34, borderRadius: 9,
            display: "flex", alignItems: "center", justifyContent: "center",
            background: T.accLight,
            border: `0.5px solid ${T.borderAcc}`,
            cursor: "pointer", color: T.acc,
          }}
          title="Expand sidebar"
        >
          <ChevronRight size={16} strokeWidth={2} />
        </button>

        {/* Back */}
        <IconBtn onClick={() => router.push(back.href)} title={back.title}>
          <ArrowLeft size={13} strokeWidth={2} />
        </IconBtn>

        {/* Course initials */}
        <div style={{
          width: 34, height: 34, borderRadius: 9, flexShrink: 0,
          background: T.accGrad,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontFamily: T.font, fontSize: 12, fontWeight: 700, color: "#fff",
        }}>
          {initials(courseName)}
        </div>

        {/* Selected node icon */}
        {selectedNode && (
          <div
            title={selectedNode.name}
            style={{
              width: 34, height: 34, borderRadius: 9,
              display: "flex", alignItems: "center", justifyContent: "center",
              background: T.accLight, border: `0.5px solid ${T.borderAcc}`,
            }}
          >
            <NodeIcon type={selectedNode.type} size={16} color={T.acc} />
          </div>
        )}

        {/* Bottom: signed-in avatar — the same menu as the expanded footer */}
        <div style={{ marginTop: "auto" }}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                title={account.name}
                aria-label="Account menu"
                className="flex items-center justify-center rounded-tile p-1.5 transition-colors duration-150 hover:bg-line"
              >
                <div style={{
                  width: 30, height: 30, borderRadius: "50%",
                  background: "#111827",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontFamily: T.font, fontSize: 11, fontWeight: 600, color: "#fff",
                }}>
                  {account.initial}
                </div>
              </button>
            </DropdownMenuTrigger>
            {accountMenu}
          </DropdownMenu>
        </div>
      </div>
    );
  }

  /* ── EXPANDED ── */
  return (
    <div
      className="sb-sidebar"
      style={{
        width: sidebarWidth, height: "100%",
        display: "flex", flexDirection: "column",
        background: T.bg,
        position: "relative",
      }}
    >
      <FontImport />

      {/* ── Header — "← All courses" left, collapse button right; the
          course name heads the tree below (no separate course card). ── */}
      <CourseRailHeader
        onBack={() => router.push(back.href)}
        backTitle={back.title}
        onCollapse={() => onSidebarWidthChange(COLLAPSED_W)}
      />

      {/* Search box and Expand/Collapse chips were removed by request — the
          tree is compact enough to browse directly, and collapse lives on the
          course card. The search-results branch below only activates if a
          parent ever drives `searchQuery` externally. */}

      {/* ── Scrollable tree / search results ── */}
      <div
        className="sb-scroll"
        style={{ flex: 1, overflowY: "auto", paddingBottom: 8 }}
      >
        {searchQuery.trim() ? (
          /* Search results */
          matches.length ? (
            <div style={{ padding: "6px 8px", display: "flex", flexDirection: "column", gap: 4 }}>
              <SectionLabel label={`${matches.length} result${matches.length !== 1 ? "s" : ""}`} />
              {matches.map(({ node, trail }) => {
                const tone = toneFor(node.type);
                const isSel = selectedNode?.id === node.id;
                return (
                  <button
                    key={`${node.id}-${trail.join("/")}`}
                    type="button"
                    className="sb-row"
                    onClick={() => onNodeSelect(node)}
                    style={{
                      width: "100%", textAlign: "left",
                      display: "flex", alignItems: "center", gap: 10,
                      padding: "9px 10px", borderRadius: 8,
                      background: isSel ? T.surfaceAct : T.surface,
                      border: `1px solid ${isSel ? T.borderAcc : T.border}`,
                      cursor: "pointer",
                    }}
                  >
                    <div style={{
                      width: 28, height: 28, borderRadius: 7, flexShrink: 0,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      background: isSel ? T.accLight : T.surfaceEl,
                      border: `1px solid ${T.border}`,
                    }}>
                      <NodeIcon type={node.type} size={14} color={isSel ? T.acc : tone.icon} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{
                        fontFamily: T.font, fontSize: 12.5, fontWeight: 600,
                        color: T.text,
                        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                      }}>
                        {node.name}
                      </div>
                      {trail.length > 0 && (
                        <div style={{
                          fontFamily: T.font, fontSize: 10.5, color: T.textFaint,
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                          marginTop: 1,
                        }}>
                          {trail.join(" › ")}
                        </div>
                      )}
                    </div>
                    <ChevronRight
                      size={13} strokeWidth={2}
                      style={{ color: isSel ? T.acc : T.textFaint, flexShrink: 0 }}
                    />
                  </button>
                );
              })}
            </div>
          ) : (
            /* No results */
            <div style={{
              padding: "32px 16px", textAlign: "center",
              display: "flex", flexDirection: "column", alignItems: "center", gap: 10,
            }}>
              <div style={{
                width: 44, height: 44, borderRadius: 11,
                background: T.surfaceEl,
                border: `1px solid ${T.border}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                color: T.acc,
              }}>
                <Search size={18} strokeWidth={1.8} />
              </div>
              <div style={{ fontFamily: T.font, fontSize: 13, fontWeight: 600, color: T.text }}>
                No results
              </div>
              <div style={{ fontFamily: T.font, fontSize: 11.5, color: T.textFaint, lineHeight: 1.6 }}>
                Try a different keyword to find modules, topics, or lessons.
              </div>
            </div>
          )
        ) : roots.length ? (
          /* Tree */
          <div style={{ paddingTop: 6 }}>
            {/* The course name heads the tree (no separate course card),
                lesson count beneath so the name gets the full width. Long
                names wrap to two lines rather than cut off. */}
            <div style={{
              display: "flex", alignItems: "flex-start", gap: 8,
              fontFamily: T.font, padding: "8px 18px 8px 14px",
            }}>
              <Folder size={18} strokeWidth={1.8} color={TREE.root} fill={TREE.root} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div title={courseName || "Course"} style={{
                  fontSize: 15, fontWeight: 700, color: T.text,
                  letterSpacing: "-0.01em", lineHeight: "20px", overflowWrap: "anywhere",
                  display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
                }}>
                  {courseName || "Course"}
                </div>
                <div style={{ fontSize: 12.5, lineHeight: "18px", color: T.textFaint, marginTop: 1 }}>
                  {(() => { const n = roots.reduce((t, r) => t + leafCount(r), 0); return `${n} ${n === 1 ? "lesson" : "lessons"}`; })()}
                </div>
              </div>
            </div>
            <div style={{ paddingLeft: 8 }}>
            {phaseGroups ? (() => {
              const hasActive = (items: CourseNode[]) => items.some((m) =>
                expandedNodes.has(m.id) || m.id === selectedNode?.id || containsSelected(m, selectedNode?.id ?? null));
              const anyActive = phaseGroups.some((g) => hasActive(g.items));
              return phaseGroups.map((g, gi) => {
                const open = phaseOpen[g.name] ?? (hasActive(g.items) || (!anyActive && gi === 0));
                return (
                  <div key={g.name} style={{ marginBottom: 4 }}>
                    <PhaseRow
                      label={g.name}
                      count={g.items.length}
                      isOpen={open}
                      onToggle={() => setPhaseOpen((p) => ({ ...p, [g.name]: !open }))}
                    />
                    {open && g.items.map((node, i) => (
                      <TreeNode
                        key={node.id}
                        node={node}
                        depth={0}
                        index={moduleNumber(g.items, i)}
                        selectedNode={selectedNode}
                        expandedNodes={expandedNodes}
                        onNodeSelect={onNodeSelect}
                        onToggleNode={onToggleNode}
                      />
                    ))}
                  </div>
                );
              });
            })() : roots.map((node, i) => (
              <TreeNode
                key={node.id}
                node={node}
                depth={0}
                index={moduleNumber(roots, i)}
                selectedNode={selectedNode}
                expandedNodes={expandedNodes}
                onNodeSelect={onNodeSelect}
                onToggleNode={onToggleNode}
              />
            ))}
            </div>
          </div>
        ) : (
          /* Empty state */
          <div style={{
            padding: "32px 16px", textAlign: "center",
            display: "flex", flexDirection: "column", alignItems: "center", gap: 10,
          }}>
            <div style={{
              width: 44, height: 44, borderRadius: 11,
              background: T.surfaceEl,
              border: `1px solid ${T.border}`,
              display: "flex", alignItems: "center", justifyContent: "center",
              color: T.acc,
            }}>
              <Library size={18} strokeWidth={1.8} />
            </div>
            <div style={{ fontFamily: T.font, fontSize: 13, fontWeight: 600, color: T.text }}>
              No course structure yet
            </div>
            <div style={{ fontFamily: T.font, fontSize: 11.5, color: T.textFaint, lineHeight: 1.6 }}>
              Add modules and topics to start organizing this course.
            </div>
          </div>
        )}
      </div>

      {/* ── Footer: signed-in profile, opening the account menu (Student View,
          Profile, Sign Out) — matches the app sidebars ── */}
      <div style={{ padding: "8px 8px", borderTop: "1px solid #E4E7EC", flexShrink: 0 }}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="group flex w-full items-center gap-2.5 rounded-tile px-1.5 py-1 transition-colors duration-150 hover:bg-line"
            >
              <div style={{
                width: 32, height: 32, borderRadius: "50%", flexShrink: 0,
                background: "#111827",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontFamily: T.font, fontSize: 12, fontWeight: 600, color: "#fff",
              }}>
                {account.initial}
              </div>
              <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <div style={{
                  fontFamily: T.font, fontSize: 13, fontWeight: 600, color: T.text,
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}>
                  {account.name}
                </div>
                <div style={{
                  fontFamily: T.font, fontSize: 11, color: T.textFaint,
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}>
                  {account.role || "Signed in"}
                </div>
                {account.email && (
                  <div
                    title={account.email}
                    style={{
                      fontFamily: T.font, fontSize: 11, color: T.textGhost,
                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                    }}
                  >
                    {account.email}
                  </div>
                )}
              </div>
              <ChevronDown
                size={16}
                className="flex-shrink-0 text-faint transition-transform duration-150 group-data-[state=open]:rotate-180"
              />
            </button>
          </DropdownMenuTrigger>
          {accountMenu}
        </DropdownMenu>
      </div>

      {/* ── Drag-resize handle ── */}
      <div
        onMouseDown={onMouseDown}
        style={{
          position: "absolute", right: -4, top: 0,
          width: 8, height: "100%",
          cursor: "col-resize",
          display: "flex", alignItems: "center", justifyContent: "center",
          zIndex: 10,
        }}
      >
        <div style={{
          width: 2, height: 40, borderRadius: 2,
          background: T.accLight,
        }} />
      </div>
    </div>
  );
};