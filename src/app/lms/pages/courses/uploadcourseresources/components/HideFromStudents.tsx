"use client";

import React from "react";
import { Eye, EyeOff } from "lucide-react";

// ─── Hidden from students: pill + Yes / No ───────────────────────────────────
// Shared by the You Do assessment cards (youdo/Assessment.tsx) and the We Do
// list (ProblemSolving.tsx). Same look as Course Resources' Hide / Show.
export const HiddenFromStudentsBadge: React.FC = () => (
  <span
    className="flex-shrink-0 inline-flex items-center gap-1"
    title="Hidden from students"
    style={{
      fontSize: 9.5, fontWeight: 800, padding: "2px 7px", borderRadius: 4,
      textTransform: "uppercase", letterSpacing: "0.07em",
      background: "rgba(100,116,139,0.12)", color: "#475569",
      border: "1px solid rgba(100,116,139,0.28)",
    }}
  >
    <EyeOff size={9} />
    Hidden
  </span>
);

export const HideFromStudentsConfirm: React.FC<{
  target: { name: string; hide: boolean } | null;
  saving: boolean;
  onNo: () => void;
  onYes: () => void;
}> = ({ target, saving, onNo, onYes }) => {
  if (!target) return null;
  const { hide, name } = target;
  return (
    <div className="fixed inset-0 backdrop-blur-sm flex items-center justify-center z-[1000]"
      style={{ background: "rgba(0,0,0,0.5)" }}
      role="dialog" aria-modal="true"
      aria-label={hide ? "Hide from students" : "Show to students"}>
      <div className="mx-4 p-6 rounded-2xl"
        style={{ background: "#ffffff", border: "1.5px solid #eef0f4", width: "100%", maxWidth: "360px", boxShadow: "0 20px 50px rgba(0,0,0,0.15)" }}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
            style={{ background: hide ? "rgba(100,116,139,0.12)" : "rgba(5,150,105,0.10)" }}>
            {hide
              ? <EyeOff size={20} style={{ color: "#475569" }} />
              : <Eye size={20} style={{ color: "#059669" }} />}
          </div>
          <div>
            <h3 className="text-[14px] font-bold" style={{ color: "#0F172A" }}>
              {hide ? "Hide from students?" : "Show to students?"}
            </h3>
            <p className="text-[12px] mt-0.5" style={{ color: "#475569" }}>
              {hide ? "You can show it again any time" : "It will appear in their list again"}
            </p>
          </div>
        </div>
        <p className="text-[13px] mb-5" style={{ color: "#334155" }}>
          {hide ? "Students will not see \"" : "Students will see \""}
          <span style={{ color: "#0F172A", fontWeight: 700 }}>{name}</span>
          {hide ? "\" in their list, and cannot open it." : "\" in their list."}
        </p>
        <div className="flex justify-end gap-3">
          <button
            onClick={onNo}
            disabled={saving}
            className="px-4 py-2 rounded-xl text-[12px] font-bold transition-all disabled:opacity-60"
            style={{ background: "#f8fafc", color: "#334155", border: "1.5px solid #eef0f4" }}
          >
            No
          </button>
          <button
            onClick={onYes}
            disabled={saving}
            className="px-4 py-2 rounded-xl text-[12px] font-bold text-white transition-all flex items-center gap-1.5 disabled:opacity-70 disabled:cursor-not-allowed"
            style={{ background: hide ? "#475569" : "#059669" }}
          >
            {saving ? <><div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />Saving…</> : "Yes"}
          </button>
        </div>
      </div>
    </div>
  );
};
