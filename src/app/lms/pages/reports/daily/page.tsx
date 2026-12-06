"use client";

/**
 * Daily Report — /lms/pages/reports/daily
 *
 * Opened from the Reports page (/lms/pages/reports/performance) by its
 * "Daily Report" button; Back returns there. The report itself is
 * DailyReport.tsx.
 *
 * Scope and shell as on the Reports page: admin / L&D see every course of the
 * institution, a trainer the courses it is enrolled in. L&D Head / Subhead →
 * LDLayout (Reports lit), trainer → StaffLayout, everyone else →
 * DashboardLayout.
 */

import React, { useEffect, useState } from "react";
import DashboardLayout from "@/app/lms/component/layout";
import { StaffLayout } from "@/app/lms/component/stafflayout/staff-layout";
import LDLayout from "@/app/lms/component/ldshell/LDLayout";
import { isPocSession } from "@/lib/session";
import DailyReport from "./DailyReport";

type Shell = "admin" | "staff" | "ld";

const REPORTS_PATH = "/lms/pages/reports/performance";

// Same reading as the Reports page.
const readShell = (): Shell => {
  if (isPocSession()) return "admin";
  let roleStr = "";
  try {
    const u = JSON.parse(localStorage.getItem("smartcliff_userData") || "null");
    const role = u?.role;
    roleStr = String(
      (typeof role === "object" ? role?.roleValue || role?.originalRole || role?.renameRole : role) ||
        localStorage.getItem("smartcliff_originalRole") ||
        "",
    );
  } catch { /* fall through to the role key */ }
  const r = (roleStr || localStorage.getItem("smartcliff_roleValue") || "").toLowerCase().replace(/[^a-z]/g, "");
  if (r.includes("ldhead") || r.includes("subhead")) return "ld";
  if (r.includes("admin") || r.includes("programcoordinator")) return "admin";
  return "staff";
};

export default function DailyReportPage() {
  const [shell, setShell] = useState<Shell | null>(null);
  useEffect(() => { setShell(readShell()); }, []);
  if (shell === null) return null;

  const content = <DailyReport staff={shell === "staff"} backHref={REPORTS_PATH} />;
  if (shell === "ld") return <LDLayout active="reports-list">{content}</LDLayout>;
  if (shell === "staff") return <StaffLayout noBuiltInPadding hideCornerBell>{content}</StaffLayout>;
  return <DashboardLayout>{content}</DashboardLayout>;
}
