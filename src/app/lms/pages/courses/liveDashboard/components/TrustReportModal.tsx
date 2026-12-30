"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ExternalLink, History, Loader2, ShieldCheck, Video, X } from "lucide-react";
import { fetchActivityLog, type ActivityEntry } from "../api/activityLogApi";
import { describeActivity, questionIndex, TONE_CLASSES } from "../utils/activityLog";
import { RISK_META, trustRisk, type RiskLevel } from "../utils/trustRisk";
import type { StudentProgress } from "../types/liveDashboard.types";
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink";

// ─── Trust report ───────────────────────────────────────────────────────────
// One student's attempt: the risk, the reasons for it, what the test did not
// watch, and when each thing happened. Opened from the Trust column or a
// row's ⋮. The trainer decides; nothing here changes a mark.

export function RiskPill({ level }: { level: RiskLevel }) {
  const m = RISK_META[level];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${m.pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} aria-hidden="true" />
      {m.label}
    </span>
  );
}

interface Props {
  student: StudentProgress | null;
  assessmentId: string;
  assessmentName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the exercise document, as stored
  exercise: Record<string, any> | null;
  onClose: () => void;
  onOpenLog: (student: StudentProgress) => void;
  onOpenReview: (studentId: string) => void;
  onOpenVideo: (student: StudentProgress) => void;
}

const LATEST = 30;

export default function TrustReportModal({
  student, assessmentId, assessmentName, exercise, onClose, onOpenLog, onOpenReview, onOpenVideo,
}: Props) {
  const id = student?.id || "";
  const [log, setLog] = useState<{ id: string; rows: ActivityEntry[]; more: boolean; error: boolean } | null>(null);
  // Read again when a new try comes in while the report is open.
  const stamp = `${student?.tabSwitchCount || 0}|${student?.lastViolationAt || ""}`;
  useEffect(() => {
    if (!id) return;
    let off = false;
    fetchActivityLog({ assessmentId, studentId: id, categories: ["security", "connection"], limit: LATEST })
      .then((p) => { if (!off) setLog({ id, rows: p.events, more: p.hasMore, error: false }); })
      .catch(() => { if (!off) setLog({ id, rows: [], more: false, error: true }); });
    return () => { off = true; };
  }, [id, assessmentId, stamp]);

  const questions = useMemo(() => questionIndex(exercise), [exercise]);
  const risk = student ? trustRisk(student, exercise?.securitySettings) : null;
  if (!student || !risk) return null;
  const meta = RISK_META[risk.level];
  const rows = log?.id === id ? log : null;

  return (
    <div
      className="fixed inset-0 z-[1090] flex items-center justify-center p-3 sm:p-6"
      style={{ background: "rgba(15,23,42,0.45)" }}
      onMouseDown={blinkOutside}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Trust report"
        className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-[15px] font-bold text-gray-900">
              <ShieldCheck size={16} className="text-violet-600" aria-hidden="true" />
              Trust report
            </h2>
            <p className="mt-0.5 truncate text-[12px] text-gray-500">{student.studentName} · {assessmentName}</p>
          </div>
          <button data-modal-close
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[12.5px] font-semibold text-gray-700">Risk</span>
            <RiskPill level={risk.level} />
            <span className="text-[12.5px] text-gray-600">{meta.says}</span>
          </div>

          <section>
            <h3 className="mb-1.5 text-[12.5px] font-semibold text-gray-900">Why</h3>
            {risk.reasons.length === 0 ? (
              <p className="text-[12.5px] text-gray-500">Nothing was noticed in this attempt.</p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
                {risk.reasons.map((r) => (
                  <li key={r.key} className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px] text-gray-800">
                    <span>{r.text}</span>
                    <span className={`shrink-0 text-[11px] font-medium ${r.points >= 40 ? "text-red-600" : r.points >= 15 ? "text-amber-700" : "text-gray-500"}`}>
                      {r.points >= 40 ? "Serious" : r.points >= 15 ? "Look into it" : "Minor"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {risk.notWatched.length > 0 && (
            <section>
              <h3 className="mb-1 text-[12.5px] font-semibold text-gray-900">Not watched in this test</h3>
              <p className="text-[12.5px] text-gray-500">{risk.notWatched.join(", ")}. Switch these on under Security Settings.</p>
            </section>
          )}

          <section>
            <h3 className="mb-1.5 text-[12.5px] font-semibold text-gray-900">What happened, latest first</h3>
            {!rows ? (
              <p className="flex items-center gap-2 text-[12px] text-gray-400"><Loader2 size={13} className="animate-spin" /> Loading…</p>
            ) : rows.error ? (
              <p className="text-[12.5px] text-red-600">The activity could not be loaded. Close the report and open it again.</p>
            ) : rows.rows.length === 0 ? (
              <p className="text-[12.5px] text-gray-500">No security entries.</p>
            ) : (
              <ul className="space-y-1.5">
                {rows.rows.map((e) => {
                  const v = describeActivity(e, questions);
                  const Icon = v.icon;
                  return (
                    <li key={e.id} className="flex items-start gap-2.5 text-[12px]">
                      <time dateTime={e.at} className="w-[98px] shrink-0 pt-0.5 tabular-nums text-gray-500">
                        {new Date(e.at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                      </time>
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded ring-1 ring-inset ${TONE_CLASSES[v.tone]}`}>
                        <Icon size={11} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 pt-0.5 text-gray-800">
                        {v.label}{v.detail && <span className="text-gray-500"> · {v.detail}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {rows?.more && <p className="mt-2 text-[11.5px] text-gray-500">Only the latest {LATEST} are shown. The rest are in the Activity log.</p>}
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 bg-gray-50/60 px-5 py-3">
          <p className="max-w-[270px] text-[11.5px] text-gray-500">A guide only. It does not change the marks; you decide.</p>
          <div className="flex flex-wrap items-center gap-2">
            {student.videoRecordingUrl && (
              <button type="button" onClick={() => onOpenVideo(student)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 text-[12px] font-medium text-gray-700 hover:bg-gray-50">
                <Video size={13} aria-hidden="true" /> Watch recording
              </button>
            )}
            <button type="button" onClick={() => onOpenLog(student)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 text-[12px] font-medium text-gray-700 hover:bg-gray-50">
              <History size={13} aria-hidden="true" /> Activity log
            </button>
            <button type="button" onClick={() => onOpenReview(student.id)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-violet-600 px-3 text-[12px] font-semibold text-white hover:bg-violet-700">
              Review answers <ExternalLink size={12} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
