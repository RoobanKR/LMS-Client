// components/Sidebar.tsx
// ─── SELF-CONTAINED light sidebar (SmartCliff orange theme) ────────────────

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react"
import {
  Search, X, ChevronDown, ChevronRight,
  GraduationCap, Home, LayoutDashboard,
  Layers,
  Crown, ArrowRight, ChevronsUpDown, ChevronsDownUp,
  AlertTriangle, PanelLeftClose, File as FileIcon, Folder, CheckCircle2,
  ClipboardCheck,
} from "lucide-react"
import { FONT_PRIMARY, FONT_INTER_IMPORT } from "./types/constants"
import { CourseData, SelectedItem, SelectedItemType, TopicProgressMap, TopicStatus } from "./types/types"
import { fetchAllPedagogyViews } from "../../../../../../apiServices/pedagogyAndModuleAdd/pedagogy"
import { groupByPhase } from "@/lib/phaseGroups"
import { ownAssessmentGroup, type AssessmentGroup } from "@/apiServices/moduleAssessments"

/* ─── Design Tokens ──────────────────────────────────────────────────────── */
const C = {
  bg:            "#ffffff",
  surface:       "#f5f6f8",
  surfaceHover:  "rgba(15,23,42,0.04)",
  surfaceActive: "rgba(249,115,22,0.10)",
  border:        "#eef0f3",
  borderSub:     "#e5e7eb",
  accent:        "#F97316",
  accentLight:   "rgba(249,115,22,0.10)",
  text:          "#171725",
  textSub:       "#334155",
  textMuted:     "#64748b",
  textFaint:     "#94a3b8",
  textGhost:     "#94a3b8",
  gold:          "#F59E0B",
 font: FONT_PRIMARY
}

/* ─── Pedagogy / Hours types ─────────────────────────────────────────────── */
interface PedagogyActivityItem { type: string; duration: number; _id?: any }
interface Pedagogy {
  _id: any; module: string[]; subModule: string[]; topic: string[]; subTopic: string[]
  iDo: PedagogyActivityItem[]; weDo: PedagogyActivityItem[]; youDo: PedagogyActivityItem[]
}
interface PedagogyView { _id: string; institution: string; courses: string; pedagogies: Pedagogy[] }

export function buildHoursMap(
  pedagogyViews: PedagogyView[],
  courseId?: string,
): Record<string, number> {
  const map: Record<string, number> = {}
  const views = courseId ? pedagogyViews.filter(v => v.courses === courseId) : pedagogyViews
  for (const view of views) {
    for (const ped of view.pedagogies) {
      const h = [...ped.iDo, ...ped.weDo, ...ped.youDo]
        .reduce((s, a) => s + (a.duration || 0), 0)
      if (!h) continue
      for (const id of [...ped.module, ...ped.subModule, ...ped.topic, ...ped.subTopic])
        if (id) map[id] = (map[id] || 0) + h
    }
  }
  return map
}

/* ─── Topic completion indicator ────────────────────────────────────────────
   One small circle at the right of each syllabus row — the sidebar tick
   from the target screenshot. Fed by the server-authoritative
   `topicProgress` map (server/utils/topicCompletion.js), NEVER by
   selection or "opened" state. Selection remains a separate visual
   (orange tint, black text) so the two can never conflict.

   Shapes carry meaning too so we don't rely on colour alone (spec):
     completed   → filled green circle with a check
     in_progress → pale-orange ring with an orange centre dot
     not_started → hollow gray circle
     locked      → muted lock icon                                              */
const STATUS_LABEL: Record<TopicStatus, string> = {
  completed: "Completed",
  in_progress: "In progress",
  not_started: "Not started",
  locked: "Locked",
}

// Completion circles removed per product decision — students found the
// small right-edge circle (green check / orange dot / hollow ring / lock)
// noisy on every row. Component now returns null so each syllabus row's
// right cluster is clean; the row still receives the `status` prop from
// its parent and could reinstate a visual here without a wider refactor.
// STATUS_LABEL is kept above for the same reason.
const TopicStatusIndicator: React.FC<{ status: TopicStatus | undefined }> = () => null

/* ─── Smooth collapse ────────────────────────────────────────────────────── */
const AnimCollapse: React.FC<{ open: boolean; children: React.ReactNode }> = ({ open, children }) => {
  const ref = useRef<HTMLDivElement>(null)
  const [h, setH] = useState<number | "auto">(open ? "auto" : 0)
  const [vis, setVis] = useState(open)

  useEffect(() => {
    if (open) {
      setVis(true)
      requestAnimationFrame(() => {
        if (ref.current) setH(ref.current.scrollHeight)
        setTimeout(() => setH("auto"), 270)
      })
    } else {
      if (ref.current) setH(ref.current.scrollHeight)
      requestAnimationFrame(() => requestAnimationFrame(() => setH(0)))
      setTimeout(() => setVis(false), 270)
    }
  }, [open])

  if (!vis && !open) return null
  return (
    <div style={{ overflow: "hidden", height: h, transition: "height 260ms cubic-bezier(0.4,0,0.2,1)" }}>
      <div ref={ref}>{children}</div>
    </div>
  )
}

/* ─── Shared primitives ──────────────────────────────────────────────────── */
const Divider = () => (
  <div style={{ height: 1, background: C.surface, margin: "8px 12px 6px" }} />
)

const ToolBtn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({ children, ...rest }) => {
  const [hov, setHov] = useState(false)
  return (
    <button
      {...rest}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        width: 28, height: 28, borderRadius: 7, flexShrink: 0,
        display: "flex", alignItems: "center", justifyContent: "center",
        border: `1px solid ${hov ? "rgba(249,115,22,0.38)" : C.border}`,
        background: hov ? "rgba(249,115,22,0.12)" : C.surface,
        cursor: "pointer", color: hov ? C.accent : C.textFaint,
        transition: "all 0.15s", fontFamily: C.font,
      }}
    >
      {children}
    </button>
  )
}

/* ─── Flat nav item ──────────────────────────────────────────────────────── */
const NavItem: React.FC<{
  icon: React.ReactNode; label: string; active?: boolean; onClick?: () => void
}> = ({ icon, label, active, onClick }) => {
  const [hover, setHover] = useState(false)
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={label}
      style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: "10px 16px", borderRadius: 8, margin: "2px 8px",
        cursor: "pointer", userSelect: "none",
        background: active ? C.surfaceActive : hover ? C.surfaceHover : "transparent",
        transition: "background 0.12s",
      }}
    >
      <div style={{
        width: 24, height: 24, borderRadius: 6, flexShrink: 0,
        display: "flex", alignItems: "center", justifyContent: "center",
        color: active ? C.accent : C.textFaint,
      }}>
        {icon}
      </div>
      <span style={{
        fontFamily: C.font, fontSize: 14, fontWeight: active ? 400 : 300,  // Reduced from 13.5/600/500
        color: active ? C.text : C.textMuted, flex: 1,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>
        {label}
      </span>
    </div>
  )
}

/* ─── File-tree rows (folder / file language) ───────────────────────────────
   Branch = chevron + filled folder (+ "01." number on modules) + title +
   done/total. Leaf = page icon + title. Children hang off one thin guide line
   with a short horizontal tick per row, so depth reads at a glance.
   Selection is a soft orange tint with black text; the module holding the
   selection gets a light gray row and an orange folder. */
const TREE = {
  line:      "#E2E4E9",
  rowHover:  "rgba(15,23,42,0.045)",
  pathBg:    "rgba(15,23,42,0.055)",
  selBg:     "rgba(249,115,22,0.12)",
  root:      "#1f2328",
  chevron:   "#475569",
  folder:    "#64748b",
  file:      "#94a3b8",
}

/** Wraps a child row so it gets the horizontal tick off the parent's guide line. */
const TreeChild: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div style={{ position: "relative" }}>
    <span aria-hidden style={{
      position: "absolute", left: 0, top: 17, width: 10, height: 1,
      background: TREE.line, pointerEvents: "none",
    }} />
    <div style={{ paddingLeft: 10 }}>{children}</div>
  </div>
)

// Folder rows carry no "done/total" counter (user, 2026-12-05: remove the "0/5").
const TreeModuleRow: React.FC<{
  label: string; index?: number
  isOpen: boolean; isActive?: boolean; onPath?: boolean; depth?: number; onToggle: () => void
}> = ({ label, index, isOpen, isActive, onPath, depth = 0, onToggle }) => {
  const [hover, setHover] = useState(false)
  const top = depth === 0
  const tint = isActive || onPath
  const folderColor = tint ? C.accent : TREE.folder
  return (
    <div
      onClick={onToggle}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={label}
      style={{
        display: "flex", alignItems: "center", gap: 8,
        padding: top ? "7px 10px 7px 6px" : "6px 10px 6px 6px",
        borderRadius: 8, margin: "1px 8px 1px 0",
        cursor: "pointer", userSelect: "none",
        background: isActive ? TREE.selBg : onPath ? TREE.pathBg : hover ? TREE.rowHover : "transparent",
        transition: "background 0.12s",
      }}
    >
      <span style={{ color: TREE.chevron, display: "flex", flexShrink: 0 }}>
        {isOpen ? <ChevronDown size={14} strokeWidth={2} /> : <ChevronRight size={14} strokeWidth={2} />}
      </span>
      <Folder
        size={top ? 17 : 15} strokeWidth={1.8}
        color={folderColor} fill={folderColor}
        style={{ flexShrink: 0 }}
      />
      <span style={{
        fontFamily: C.font, flex: 1, minWidth: 0,
        fontSize: top ? 14 : 13.5,
        fontWeight: 600,
        color: C.text,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>
        {index !== undefined && (
          <span style={{ marginRight: 6, fontVariantNumeric: "tabular-nums" }}>
            {String(index + 1).padStart(2, "0")}.
          </span>
        )}
        {label}
      </span>
    </div>
  )
}

/** An assessment module (Course Structure's "Assessment" box): one row with no
 *  dropdown and no number, lined up with the module rows; it opens the
 *  module's assessments. */
const TreeAssessmentModuleRow: React.FC<{
  label: string; isActive: boolean; onClick: () => void
}> = ({ label, isActive, onClick }) => {
  const [hover, setHover] = useState(false)
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={label}
      style={{
        display: "flex", alignItems: "center", gap: 8,
        padding: "7px 10px 7px 6px",
        borderRadius: 8, margin: "1px 8px 1px 0",
        cursor: "pointer", userSelect: "none",
        background: isActive ? TREE.selBg : hover ? TREE.rowHover : "transparent",
        transition: "background 0.12s",
      }}
    >
      <span aria-hidden style={{ width: 14, flexShrink: 0 }} />
      <ClipboardCheck size={17} strokeWidth={1.8} color={isActive ? C.accent : TREE.folder} style={{ flexShrink: 0 }} />
      <span style={{
        fontFamily: C.font, flex: 1, minWidth: 0,
        fontSize: 14, fontWeight: 600, color: C.text,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>
        {label}
      </span>
    </div>
  )
}

/* ─── Phase header — a flat section title, not a boxed dropdown ──────────── */
const PhaseRow: React.FC<{
  label: string; count: number; isOpen: boolean; onToggle: () => void
}> = ({ label, count, isOpen, onToggle }) => {
  const [hover, setHover] = useState(false)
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
        background: hover ? TREE.rowHover : "transparent",
        cursor: "pointer", userSelect: "none", textAlign: "left",
        fontFamily: C.font, transition: "background 0.12s",
      }}
    >
      <span style={{ color: C.textMuted, display: "flex", flexShrink: 0 }}>
        {isOpen ? <ChevronDown size={14} strokeWidth={2} /> : <ChevronRight size={14} strokeWidth={2} />}
      </span>
      <Layers size={15} strokeWidth={2} color={C.accent} style={{ flexShrink: 0 }} />
      <span style={{
        flex: 1, fontSize: 14.5, fontWeight: 700, color: C.text,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>
        {label}
      </span>
      <span style={{ fontSize: 12, color: C.textFaint, flexShrink: 0 }}>
        {count} {count === 1 ? "module" : "modules"}
      </span>
    </button>
  )
}

/* ─── Leaf row (topic / subtopic — a "file"; or a module "Assessment" item) ── */
const LeafRow: React.FC<{
  title: string; isSelected: boolean; isCurrentTopic?: boolean; onClick: () => void
  done?: boolean
  assessment?: boolean
}> = ({ title, isSelected, isCurrentTopic, onClick, done, assessment }) => {
  const [hover, setHover] = useState(false)
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={title}
      style={{
        display: "flex", alignItems: "center", gap: 8,
        padding: "6px 10px 6px 6px", borderRadius: 8, margin: "1px 8px 1px 0",
        cursor: "pointer", userSelect: "none",
        background: isSelected ? TREE.selBg : hover ? TREE.rowHover : "transparent",
        transition: "background 0.12s",
      }}
    >
      {assessment
        ? <ClipboardCheck size={15} strokeWidth={1.8} color={isSelected ? C.accent : TREE.file} style={{ flexShrink: 0 }} />
        : done
        ? <CheckCircle2 size={15} strokeWidth={2} color="#16a34a" style={{ flexShrink: 0 }} />
        : <FileIcon size={15} strokeWidth={1.8} color={isSelected ? C.accent : TREE.file} style={{ flexShrink: 0 }} />}
      <span style={{
        fontFamily: C.font, fontSize: 13.5, flex: 1, minWidth: 0,
        fontWeight: isSelected ? 600 : 500,
        color: isSelected ? C.text : C.textSub,
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
      }}>
        {title}
      </span>
      {isCurrentTopic && (
        <span style={{
          fontFamily: C.font, fontSize: 10.5, fontWeight: 600,
          color: C.accent, background: C.accentLight,
          padding: "2px 6px", borderRadius: 4, flexShrink: 0, whiteSpace: "nowrap",
        }}>
          Current
        </span>
      )}
    </div>
  )
}

/* ─── Upgrade banner ─────────────────────────────────────────────────────── */
const UpgradeBanner: React.FC = () => (
  <div style={{
    margin: "6px 8px 8px",
    background: "#f8fafc",
    border: `1px solid ${C.borderSub}`,
    borderRadius: 10, padding: "12px 14px",
    fontFamily: C.font, flexShrink: 0,
  }}>
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
      <Crown size={13} color={C.gold} strokeWidth={2} />
      <span style={{ fontSize: 13, fontWeight: 600, color: C.gold }}>Upgrade to Pro</span>  {/* Reduced from 12/700 */}
    </div>
    <p style={{ fontSize: 11.5, color: C.textFaint, lineHeight: 1.5, margin: "0 0 10px" }}>  {/* Reduced from 10.5 */}
      Unlock advanced features and boost your learning experience.
    </p>
    <button style={{
      width: "100%",
      background: "linear-gradient(135deg,#F97316 0%,#EA580C 100%)",
      color: "#fff", fontSize: 12, fontWeight: 500,  // Reduced from 11/600
      border: "none", borderRadius: 7, padding: "8px 10px",
      cursor: "pointer", display: "flex", alignItems: "center",
      justifyContent: "center", gap: 6, fontFamily: C.font,
    }}>
      Upgrade Now <ArrowRight size={11} />
    </button>
  </div>
)

/* ═══════════════════════════════════════════════════════════════════════════
   SIDEBAR HEADER  (exported — used by page.tsx as before)
   ═══════════════════════════════════════════════════════════════════════════ */
interface SidebarHeaderProps {
  courseName: string
  modulesCount: number
  sidebarSearch: string
  onSearchChange: (v: string) => void
  onExpandAll?: () => void
  onCollapseAll?: () => void
  onClose?: () => void
}

export const SidebarHeader: React.FC<SidebarHeaderProps> = ({
  courseName, modulesCount, sidebarSearch, onSearchChange, onExpandAll, onCollapseAll, onClose,
}) => {
  const [searchOpen, setSearchOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const toggleSearch = () => {
    const next = !searchOpen
    setSearchOpen(next)
    if (!next) onSearchChange("")
    else setTimeout(() => inputRef.current?.focus(), 60)
  }

  return (
    <div style={{ background: "transparent", flexShrink: 0 }}>

      {/* Course icon + modules count */}
      <div style={{ padding: "12px 16px", display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{
          width: 24, height: 24, borderRadius: 6, flexShrink: 0,
          background: "linear-gradient(135deg,#F97316 0%,#EA580C 100%)",
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: "0 2px 6px rgba(249,115,22,0.25)",
        }}>
          <Layers size={12} strokeWidth={2} color="#fff" />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{
            fontFamily: C.font, fontSize: 14, fontWeight: 400,  // Reduced from 13/600
            color: C.text, overflow: "hidden", textOverflow: "ellipsis",
            whiteSpace: "nowrap", letterSpacing: "-0.01em",
          }}>
            {courseName}
          </div>
        </div>
        <span style={{
          fontFamily: C.font, fontSize: 11, fontWeight: 500,  // Reduced from 10/500
          color: C.textFaint, background: C.surface,
          border: `1px solid ${C.border}`,
          padding: "2px 7px", borderRadius: 16, flexShrink: 0,
        }}>
          {modulesCount} Modules
        </span>
      </div>

      {/* Search + expand/collapse toolbar */}
      <div style={{
        display: "flex", alignItems: "center", gap: 4,
        padding: "8px 12px 8px",
      }}>
        <button
          onClick={toggleSearch}
          title="Search"
          style={{
            width: 28, height: 28, borderRadius: 7, flexShrink: 0,
            display: "flex", alignItems: "center", justifyContent: "center",
            border: `1px solid ${searchOpen ? "rgba(249,115,22,0.42)" : C.border}`,
            background: searchOpen ? C.accentLight : C.surface,
            cursor: "pointer", color: searchOpen ? C.accent : C.textFaint,
            transition: "all 0.15s",
          }}
        >
          {searchOpen
            ? <X size={12} strokeWidth={2.5} />
            : <Search size={12} strokeWidth={2.2} />}
        </button>
        <div style={{ flex: 1 }} />
        {onExpandAll && (
          <ToolBtn onClick={onExpandAll} title="Expand all">
            <ChevronsUpDown size={12} strokeWidth={2} />
          </ToolBtn>
        )}
        {onCollapseAll && (
          <ToolBtn onClick={onCollapseAll} title="Collapse all">
            <ChevronsDownUp size={12} strokeWidth={2} />
          </ToolBtn>
        )}
        {onClose && (
          <ToolBtn onClick={onClose} title="Close sidebar">
            <PanelLeftClose size={12} strokeWidth={2} />
          </ToolBtn>
        )}
      </div>

      {/* Animated search input */}
      <div style={{
        overflow: "hidden",
        maxHeight: searchOpen ? 52 : 0,
        transition: "max-height 0.24s cubic-bezier(0.4,0,0.2,1)",
        borderTop: searchOpen ? `1px solid ${C.border}` : "1px solid transparent",
        background: C.bg,
      }}>
        <div style={{ padding: "8px 12px" }}>
          <div style={{ position: "relative" }}>
            <Search
              size={11} strokeWidth={2}
              style={{
                position: "absolute", left: 10, top: "50%",
                transform: "translateY(-50%)", color: C.textGhost, pointerEvents: "none",
              }}
            />
            <input
              ref={inputRef}
              type="text"
              placeholder="Search topics…"
              value={sidebarSearch}
              onChange={e => onSearchChange(e.target.value)}
              style={{
                width: "100%", boxSizing: "border-box" as const,
                paddingLeft: 28, paddingRight: 10, paddingTop: 7, paddingBottom: 7,
                fontFamily: C.font, fontSize: 13.5,  // Reduced from 12.5
                background: C.surface, border: `1px solid ${C.border}`,
                borderRadius: 9, color: C.text, outline: "none",
                transition: "border-color 0.15s, background 0.15s",
              }}
              onFocus={e => {
                e.currentTarget.style.borderColor = "rgba(249,115,22,0.5)"
                e.currentTarget.style.background = "#f8fafc"
              }}
              onBlur={e => {
                e.currentTarget.style.borderColor = C.border
                e.currentTarget.style.background = C.surface
              }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════════════════
   MAIN SIDEBAR COMPONENT
   ═══════════════════════════════════════════════════════════════════════════ */
interface SidebarProps {
  courseData: CourseData | null
  selectedItem: SelectedItem | null
  expandedModules: Set<string>
  expandedSubModules: Set<string>
  expandedTopics: Set<string>
  sidebarSearch: string
  onItemSelect: (
    id: string, title: string, type: SelectedItemType,
    hierarchy: string[], pedagogy?: any,
  ) => void
  onToggleModule: (id: string) => void
  onToggleSubModule: (id: string) => void
  onToggleTopic: (id: string) => void
  onSearchChange: (v: string) => void
  onLogout?: () => void
  courseId?: string
  currentTopicId?: string
  // Server-authoritative per-node completion (from courseData.topicProgress).
  // Drives the right-edge status indicator on every syllabus row. Absent
  // nodes fall through to `not_started`; the prop being undefined disables
  // indicators entirely (unauthenticated/preview render).
  topicProgress?: TopicProgressMap | null
  /** @deprecated legacy prop kept only to avoid breaking older call sites. */
  studentProgress?: { visitedNodes: string[]; openedResources: string[] } | null
  /** Module "Assessment" items (Course Structure's merged You Do assessment hours). */
  assessmentGroups?: AssessmentGroup[]
}

export const Sidebar: React.FC<SidebarProps> = ({
  courseData, selectedItem,
  expandedModules, expandedSubModules, expandedTopics,
  sidebarSearch, onItemSelect,
  onToggleModule, onToggleSubModule, onToggleTopic,
  courseId, currentTopicId, topicProgress, assessmentGroups,
}) => {
  const [pedagogyViews, setPedagogyViews] = useState<PedagogyView[]>([])
  // Phase dropdowns the student opened / closed by hand; others follow the
  // default (the phase holding the open or selected module, else the first).
  const [phaseOpen, setPhaseOpen] = useState<Record<string, boolean>>({})

  useEffect(() => {
    fetchAllPedagogyViews().then(setPedagogyViews).catch(console.error)
  }, [])

  const hoursMap = useMemo(
    () => buildHoursMap(pedagogyViews, courseId),
    [pedagogyViews, courseId],
  )

  const sel = useCallback(
    (id: string, title: string, type: SelectedItemType, hier: string[], ped?: any) =>
      onItemSelect(id, title, type, hier, ped),
    [onItemSelect],
  )

  if (!courseData?.modules) return null

  const filtered = courseData.modules.filter((m: any) =>
    !sidebarSearch ||
    m.title.toLowerCase().includes(sidebarSearch.toLowerCase()) ||
    m.subModules?.some((sm: any) =>
      sm.title.toLowerCase().includes(sidebarSearch.toLowerCase()) ||
      sm.topics?.some((t: any) => t.title.toLowerCase().includes(sidebarSearch.toLowerCase()))
    ) ||
    m.topics?.some((t: any) => t.title.toLowerCase().includes(sidebarSearch.toLowerCase()))
  )

  // Phased course: one dropdown per phase (batch phases name the phases a
  // module may not have yet); null keeps the flat list for unphased courses.
  const phaseGroups = groupByPhase(filtered, (m: any) => m?.phase, [
    ...(courseData.phaseNames || []),
    ...(courseData.batchAndParticipants || []).map((b: any) => b?.phase),
    ...courseData.modules.map((m: any) => m?.phase),
  ], courseData.hiddenPhases || [])
  const hasActive = (g: { items: any[] }) =>
    g.items.some((m: any) => expandedModules.has(m._id) || selectedItem?.hierarchy?.[0] === m._id)
  const anyPhaseActive = !!phaseGroups?.some(hasActive)

  const childrenOf = (node: any): { list: any[]; childType: SelectedItemType } | null =>
    node.subModules?.length ? { list: node.subModules, childType: "submodule" }
    : node.topics?.length ? { list: node.topics, childType: "topic" }
    : node.subTopics?.length ? { list: node.subTopics, childType: "subtopic" }
    : null
  const isDone = (id: string) => topicProgress?.[id]?.status === "completed"
  // done/total over the leaves ("files") under a branch; the total gives the
  // course's "N lessons".
  // One ticked "Assessment" (Course Structure) is no lesson.
  const leafProgress = (node: any): { done: number; total: number } => {
    const k = childrenOf(node)
    if (!k && ownAssessmentGroup(assessmentGroups, node._id)) return { done: 0, total: 0 }
    if (!k) return { done: isDone(node._id) ? 1 : 0, total: 1 }
    return k.list.reduce((a, c) => {
      const p = leafProgress(c)
      return { done: a.done + p.done, total: a.total + p.total }
    }, { done: 0, total: 0 })
  }
  // An assessment module's own slot (Course Structure's "Assessment" box).
  const ownSlot = (m: any) => (assessmentGroups || []).find(g => g.assessmentModule && g.moduleId === String(m?._id))
  // An assessment module is no lesson.
  const totalLessons = filtered.reduce((s: number, m: any) => s + (ownSlot(m) ? 0 : leafProgress(m).total), 0)
  // "01.", "02." number the modules only: an assessment module gets none.
  const moduleNumber = (items: any[], i: number): number | undefined =>
    ownSlot(items[i]) ? undefined : items.slice(0, i).filter((m: any) => !ownSlot(m)).length
  const courseName = courseData.courseName || "Course"

  // "Assessment" items: right after the last sub-module, topic or sub-topic a
  // merged cell covers, or at the end of the module when it covers all of it.
  const asmtAfter = new Map<string, AssessmentGroup[]>()
  const asmtAtEnd = new Map<string, AssessmentGroup[]>()
  for (const g of assessmentGroups || []) {
    if (g.assessmentModule || g.nodeType) continue // the node's own row (below)
    const [map, at] = g.wholeModule ? [asmtAtEnd, g.moduleId] : [asmtAfter, g.anchorId]
    map.set(at, [...(map.get(at) || []), g])
  }
  // `hierarchy`: the item's parents (module, sub-module) — it is no course node.
  const assessmentRow = (g: AssessmentGroup, hierarchy: string[]) => (
    <TreeChild key={g.key}>
      <LeafRow
        title="Assessment"
        assessment
        isSelected={selectedItem?.id === g.key}
        onClick={() => sel(g.key, "Assessment", "assessment", hierarchy)}
      />
    </TreeChild>
  )

  // Recursive tree renderer — folder when the node has children, file-leaf otherwise.
  const renderNode = (
    node: any,
    type: SelectedItemType,
    hierarchy: string[],
    depth: number,
    index?: number,
  ): React.ReactNode => {
    const isSel = selectedItem?.id === node._id
    const kids = childrenOf(node)

    const slot = type === "module" ? ownSlot(node) : undefined
    if (slot) {
      return (
        <div key={node._id} style={{ marginBottom: depth === 0 ? 2 : 0 }}>
          <TreeAssessmentModuleRow
            label={node.title}
            isActive={selectedItem?.id === slot.key}
            onClick={() => sel(slot.key, node.title, "assessment", [node._id])}
          />
        </div>
      )
    }

    if (!kids) {
      // A sub-module, topic or sub-topic ticked "Assessment": opens its assessments.
      const own = ownAssessmentGroup(assessmentGroups, node._id)
      if (own) {
        return (
          <LeafRow
            key={node._id}
            title={node.title}
            assessment
            isSelected={selectedItem?.id === own.key}
            onClick={() => sel(own.key, node.title, "assessment", hierarchy)}
          />
        )
      }
      return (
        <LeafRow
          key={node._id}
          title={node.title}
          isSelected={isSel}
          isCurrentTopic={node._id === currentTopicId}
          done={isDone(node._id)}
          onClick={() => sel(node._id, node.title, type, hierarchy, node.pedagogy)}
        />
      )
    }

    const isOpen =
      type === "module" ? expandedModules.has(node._id)
      : type === "submodule" ? expandedSubModules.has(node._id)
      : expandedTopics.has(node._id)

    const toggle =
      type === "module" ? onToggleModule
      : type === "submodule" ? onToggleSubModule
      : onToggleTopic

    return (
      <div key={node._id} style={{ marginBottom: depth === 0 ? 2 : 0 }}>
        <TreeModuleRow
          label={node.title}
          index={index}
          isOpen={isOpen}
          isActive={isSel}
          onPath={!isSel && !!selectedItem?.hierarchy?.includes(node._id)}
          depth={depth}
          onToggle={() => {
            sel(node._id, node.title, type, hierarchy, node.pedagogy)
            toggle(node._id)
          }}
        />
        <AnimCollapse open={isOpen}>
          {/* Guide line sits under the chevron's centre; each child gets a tick. */}
          <div style={{ marginLeft: 13, borderLeft: `1px solid ${TREE.line}`, paddingBottom: 2 }}>
            {kids.list.map((child: any) => (
              <React.Fragment key={child._id}>
                <TreeChild>
                  {renderNode(child, kids.childType, [...hierarchy, child._id], depth + 1)}
                </TreeChild>
                {(asmtAfter.get(child._id) || []).map(g => assessmentRow(g, hierarchy))}
              </React.Fragment>
            ))}
            {type === "module" && (asmtAtEnd.get(node._id) || []).map(g => assessmentRow(g, hierarchy))}
          </div>
        </AnimCollapse>
      </div>
    )
  }

  return (
    <div style={{ fontFamily: C.font, background: "transparent", paddingBottom: 4 }}>
      <style dangerouslySetInnerHTML={{
        __html: `
${FONT_INTER_IMPORT}          .sbd-scroll::-webkit-scrollbar{width:3px}
          .sbd-scroll::-webkit-scrollbar-track{background:transparent}
          .sbd-scroll::-webkit-scrollbar-thumb{background:#d1d5db;border-radius:8px}
          .sbd-scroll::-webkit-scrollbar-thumb:hover{background:#9ca3af}
        `
      }} />

      {/* The course name heads the tree (the rail has no separate course
          card; same as the upload-resources sidebar), lesson count beneath
          so the name gets the full width. Long names wrap to two lines. */}
      <div style={{
        display: "flex", alignItems: "flex-start", gap: 8,
        fontFamily: C.font, padding: "14px 18px 8px 14px",
      }}>
        <Folder size={18} strokeWidth={1.8} color={TREE.root} fill={TREE.root} style={{ flexShrink: 0, marginTop: 1 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div title={courseName} style={{
            fontSize: 15, fontWeight: 700, color: C.text,
            letterSpacing: "-0.01em", lineHeight: "20px", overflowWrap: "anywhere",
            display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
          }}>
            {courseName}
          </div>
          <div style={{ fontSize: 12.5, lineHeight: "18px", color: C.textMuted, marginTop: 1 }}>
            {totalLessons} {totalLessons === 1 ? "lesson" : "lessons"}
          </div>
        </div>
      </div>
      <div style={{ paddingTop: 2, paddingLeft: 8 }}>
        {phaseGroups
          ? phaseGroups.map((g, gi) => {
              const open = sidebarSearch ? true : (phaseOpen[g.name] ?? (hasActive(g) || (!anyPhaseActive && gi === 0)))
              return (
                <div key={g.name} style={{ marginBottom: 4 }}>
                  <PhaseRow
                    label={g.name}
                    count={g.items.length}
                    isOpen={open}
                    onToggle={() => setPhaseOpen((p) => ({ ...p, [g.name]: !open }))}
                  />
                  <AnimCollapse open={open}>
                    <div style={{ paddingTop: 2 }}>
                      {g.items.map((m: any, i: number) => renderNode(m, "module", [m._id], 0, moduleNumber(g.items, i)))}
                    </div>
                  </AnimCollapse>
                </div>
              )
            })
          : filtered.map((m: any, i: number) => renderNode(m, "module", [m._id], 0, moduleNumber(filtered, i)))}
      </div>
      <div style={{ height: 8 }} />
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════════════════
   LOGOUT MODAL
   ═══════════════════════════════════════════════════════════════════════════ */
export const LogoutModal: React.FC<{
  onConfirm: () => void
  onCancel: () => void
}> = ({ onConfirm, onCancel }) => (
  <div style={{
    position: "fixed", inset: 0, zIndex: 9999,
    background: "rgba(0,0,0,0.55)",
    display: "flex", alignItems: "center", justifyContent: "center",
  }}>
    <div style={{
      background: "#ffffff", borderRadius: 16, padding: "28px 24px",
      maxWidth: 300, width: "90%",
      border: `1px solid ${C.border}`,
      boxShadow: "0 24px 64px rgba(0,0,0,0.5)",
      textAlign: "center", fontFamily: C.font,
    }}>
      <div style={{
        width: 44, height: 44, borderRadius: 12,
        background: "rgba(249,115,22,0.15)",
        display: "flex", alignItems: "center", justifyContent: "center",
        margin: "0 auto 14px",
      }}>
        <AlertTriangle size={20} color={C.accent} />
      </div>
      <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 600, color: C.text, fontFamily: C.font }}>  {/* Reduced from 15/700 */}
        Logout?
      </h3>
      <p style={{ margin: "0 0 22px", fontSize: 13.5, color: C.textMuted, lineHeight: 1.65, fontFamily: C.font }}>  {/* Reduced from 12.5 */}
        Your progress is saved. You can resume anytime.
      </p>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          onClick={onCancel}
          style={{
            flex: 1, padding: "9px 0", borderRadius: 9,
            border: `1.5px solid ${C.border}`, background: "transparent",
            color: C.textMuted, fontWeight: 500, fontSize: 14,  // Reduced from 600/13
            cursor: "pointer", fontFamily: C.font,
          }}
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          style={{
            flex: 1, padding: "9px 0", borderRadius: 9, border: "none",
            background: "linear-gradient(135deg,#F97316,#EA580C)",
            color: "#fff", fontWeight: 600, fontSize: 14,  // Reduced from 700/13
            cursor: "pointer", fontFamily: C.font,
          }}
        >
          Yes, Logout
        </button>
      </div>
    </div>
  </div>
)

/* Styling intentionally kept light to match page shell. */