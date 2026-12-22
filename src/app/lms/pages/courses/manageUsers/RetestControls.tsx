"use client";

// Unlock Assessment + the retest Request List — shared by Manage Users and
// the Live Dashboard report (SessionDetail), so both pages unlock a student
// and list retest requests the same way: same confirm dialog, same retest
// window rule, same table. The page owns the data (retestApi) and the
// unlock call; these only draw.

import React, { useState } from "react";
import { AlertTriangle, CheckCircle, ClipboardList, Loader2, Lock, X } from "lucide-react";
import type { RetestRequestRecord } from "@/app/lms/pages/courses/coursesdetailedview/api/retest";
import { EmptyState, StatusPill } from "@/app/lms/shared/ui";
import type { StatusPillTone } from "@/app/lms/shared/ui/StatusPill";
import { UserAvatar } from "@/app/lms/pages/usermanagement/components/UserAvatar";
import { Loading } from "@/components/loading-ui/loading";
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink";

/** Who Unlock is for. A request's own exercise / subcategory win over the page's. */
export interface UnlockTarget {
  studentId: string;
  name: string;
  requestId?: string;
  subcategory?: string;
  exerciseName?: string;
  exerciseId?: string;
}

const formatDateTime = (d?: string | null): string => {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleString("en-GB", {
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  } catch { return "—"; }
};

const toLocalInput = (d: Date): string => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const requestStatusPill = (raw?: string | null): { tone: StatusPillTone; label: string } => {
  const s = String(raw || "").toLowerCase();
  if (s === "approved") return { tone: "success", label: "Approved" };
  if (s === "rejected") return { tone: "danger", label: "Rejected" };
  return { tone: "warn", label: "Pending" };
};

// ─── Unlock confirmation modal ────────────────────────────────────────────────
// The retune here is minimal — same layout, same wording, same behaviour;
// tokens swapped to the shared palette (bg-surface / text-heading / border-
// hairline / danger-700) so the modal reads like the app's other confirm
// dialogs instead of a bespoke amber card. The per-student retest window
// controls stay identical.
interface UnlockModalProps {
  name: string;
  /** `name` names several students ("5 selected students"). */
  plural?: boolean;
  requireSchedule: boolean;
  onClose: () => void;
  onConfirm: (startISO?: string, endISO?: string) => void;
  loading?: boolean;
}
export const UnlockModal: React.FC<UnlockModalProps> = ({ name, plural, requireSchedule, onClose, onConfirm, loading }) => {
  const now = new Date();
  const [start, setStart] = useState(toLocalInput(now));
  const [end, setEnd] = useState(toLocalInput(new Date(now.getTime() + 24 * 60 * 60 * 1000)));
  const [touched, setTouched] = useState(false);

  const startDate = start ? new Date(start) : null;
  const endDate = end ? new Date(end) : null;
  const invalid = requireSchedule && (!startDate || !endDate || endDate <= startDate);

  const handleConfirm = () => {
    setTouched(true);
    if (invalid || loading) return;
    if (requireSchedule) onConfirm(new Date(start).toISOString(), new Date(end).toISOString());
    else onConfirm();
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/50"
      onClick={blinkOutside}
    >
      <div
        className="relative w-full max-w-md max-h-[90dvh] rounded-2xl overflow-y-auto bg-surface shadow-xl border border-hairline"
        onClick={e => e.stopPropagation()}
      >
        <button data-modal-close
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 inline-flex size-8 items-center justify-center rounded-control text-faint hover:bg-row-hover hover:text-heading transition-colors duration-150"
        >
          <X size={16} />
        </button>

        <div className="flex flex-col items-center text-center px-5 sm:px-7 pt-7 pb-3">
          <div className="flex items-center justify-center rounded-full mb-3 bg-warn-50 text-warn-700" style={{ width: 56, height: 56 }}>
            <AlertTriangle size={28} />
          </div>
          <h3 className="text-md font-bold text-heading">Unlock Assessment?</h3>
          <p className="text-sm text-subtle mt-1.5">
            Are you sure you want to unlock the assessment for{" "}
            <span className="font-semibold text-heading">{name}</span>?
          </p>
        </div>

        {requireSchedule ? (
          <div className="px-5 sm:px-7 pb-2">
            <div className="rounded-tile p-3.5 bg-canvas border border-hairline">
              <p className="text-xs font-semibold mb-2.5 text-subtle">
                The assessment window has ended — set a retest window for {plural ? "these students" : "this student"} only
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-2xs font-semibold uppercase tracking-wider mb-1 text-subtle">Start</label>
                  <input
                    type="datetime-local"
                    value={start}
                    onChange={e => setStart(e.target.value)}
                    className="w-full h-9 rounded-control border border-hairline-strong bg-surface text-sm text-body px-2.5 outline-none focus:border-brand focus:ring-2 focus:ring-brand/15 transition-colors duration-150"
                  />
                </div>
                <div>
                  <label className="block text-2xs font-semibold uppercase tracking-wider mb-1 text-subtle">End</label>
                  <input
                    type="datetime-local"
                    value={end}
                    onChange={e => setEnd(e.target.value)}
                    className={`w-full h-9 rounded-control border bg-surface text-sm text-body px-2.5 outline-none transition-colors duration-150 ${touched && invalid ? "border-danger-700/60 focus:border-danger-700 focus:ring-2 focus:ring-danger-700/15" : "border-hairline-strong focus:border-brand focus:ring-2 focus:ring-brand/15"}`}
                  />
                </div>
              </div>
              {touched && invalid && (
                <p className="text-xs mt-2 flex items-center gap-1 text-danger-700">
                  <AlertTriangle size={11} /> End time must be after the start time.
                </p>
              )}
              <p className="text-2xs mt-2.5 leading-relaxed text-faint">
                {plural ? "The students'" : "The student's"} previous answers are cleared and the Start button reappears for them only during this window.
              </p>
            </div>
          </div>
        ) : (
          <div className="px-5 sm:px-7 pb-2">
            <div className="rounded-tile p-3.5 bg-canvas border border-hairline">
              <p className="text-sm leading-relaxed text-subtle">
                This assessment is still open, so no schedule is needed. Unlocking clears{" "}
                {plural ? <>the previous answers of <span className="font-semibold text-heading">{name}</span></> : <><span className="font-semibold text-heading">{name}</span>&apos;s previous answers</>}{" "}
                so they can retake it within the assessment&apos;s current window.
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center gap-3 px-5 sm:px-7 py-5">
          <button
            onClick={onClose}
            disabled={loading}
            className="flex-1 h-10 rounded-control text-sm font-semibold border border-hairline-strong bg-surface text-body hover:bg-row-hover hover:text-heading disabled:opacity-50 transition-colors duration-150"
          >
            No, Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={loading || invalid}
            className="flex-1 h-10 rounded-control text-sm font-semibold text-white bg-danger-700 hover:bg-danger-700/90 disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 transition-colors duration-150"
          >
            {loading ? (
              <><Loader2 size={14} className="animate-spin" /> Unlocking…</>
            ) : (
              <><Lock size={14} /> Yes, Unlock</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── Request List table ───────────────────────────────────────────────────────
// Six columns, wider Message column since it carries a free-form reason from
// the student. A Pending request offers Unlock; any other reads Unlocked.
const REQ_COL = {
  user:      "w-[20%] pl-4 sm:pl-5 pr-3 text-left",
  email:     "w-[20%] px-3 text-left",
  status:    "w-[10%] px-3 text-left whitespace-nowrap",
  message:   "w-[26%] px-3 text-left",
  requested: "w-[12%] px-3 text-left whitespace-nowrap",
  action:    "w-[12%] pl-2 pr-4 sm:pr-5 text-right",
};

export const HEAD_CELL =
  "h-9 text-xs font-semibold uppercase tracking-wider text-subtle align-middle bg-canvas border-b border-hairline whitespace-nowrap";
export const BODY_CELL = "h-12 align-middle";

interface RetestRequestsTableProps {
  requests: RetestRequestRecord[];
  loading: boolean;
  onUnlock: (target: UnlockTarget) => void;
}
export const RetestRequestsTable: React.FC<RetestRequestsTableProps> = ({ requests, loading, onUnlock }) => (
  <div className="overflow-y-auto overflow-x-auto lg:overflow-x-hidden">
    <table className="w-full min-w-[760px] lg:min-w-0 border-collapse" style={{ tableLayout: "fixed" }}>
      <thead className="sticky top-0 z-sticky">
        <tr>
          <th className={`${HEAD_CELL} ${REQ_COL.user}`}>Student</th>
          <th className={`${HEAD_CELL} ${REQ_COL.email}`}>Email</th>
          <th className={`${HEAD_CELL} ${REQ_COL.status}`}>Status</th>
          <th className={`${HEAD_CELL} ${REQ_COL.message}`}>Message</th>
          <th className={`${HEAD_CELL} ${REQ_COL.requested}`}>Requested</th>
          <th className={`${HEAD_CELL} ${REQ_COL.action}`}>Action</th>
        </tr>
      </thead>
      <tbody>
        {loading ? (
          <tr>
            <td colSpan={6} className="py-16">
              <Loading label="Loading requests…" size="size-10" />
            </td>
          </tr>
        ) : requests.length === 0 ? (
          <tr>
            <td colSpan={6} className="py-12">
              <EmptyState
                icon={ClipboardList}
                title="No retest requests yet"
                message="Requests from students will appear here once they submit them."
              />
            </td>
          </tr>
        ) : (
          requests.map(r => {
            const pill = requestStatusPill(r.status);
            const isPending = r.status === "Pending";
            return (
              <tr
                key={r._id}
                className="group border-b border-hairline last:border-0 hover:bg-row-hover transition-colors duration-150"
              >
                <td className={`${REQ_COL.user} ${BODY_CELL} text-sm font-medium text-heading`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar name={r.studentName || ""} size="xs" />
                    <span className="truncate" title={r.studentName || undefined}>{r.studentName || "—"}</span>
                  </div>
                </td>
                <td className={`${REQ_COL.email} ${BODY_CELL}`}>
                  <span className="text-sm text-subtle truncate block" title={r.studentEmail || undefined}>
                    {r.studentEmail || "—"}
                  </span>
                </td>
                <td className={`${REQ_COL.status} ${BODY_CELL}`}>
                  <StatusPill tone={pill.tone} dot className="max-w-full">
                    <span className="truncate">{pill.label}</span>
                  </StatusPill>
                </td>
                <td className={`${REQ_COL.message} ${BODY_CELL}`}>
                  <span className="text-sm text-subtle line-clamp-2" title={r.message || undefined}>
                    {r.message || "—"}
                  </span>
                </td>
                <td className={`${REQ_COL.requested} ${BODY_CELL}`}>
                  <span className="text-sm text-subtle tabular-nums truncate block">
                    {formatDateTime(r.createdAt)}
                  </span>
                </td>
                <td className={`${REQ_COL.action} ${BODY_CELL}`}>
                  <div className="flex justify-end">
                    {isPending ? (
                      <button
                        type="button"
                        onClick={() => onUnlock({
                          studentId: r.studentId,
                          name: r.studentName || "this student",
                          requestId: r._id,
                          subcategory: r.subcategory,
                          exerciseName: r.exerciseName,
                          exerciseId: r.exerciseId,
                        })}
                        className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-control border border-brand-500/30 bg-brand-wash text-xs font-semibold text-brand-strong hover:bg-brand-wash-hover transition-colors duration-150"
                      >
                        <Lock size={12} /> Unlock
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-success-700">
                        <CheckCircle size={13} /> Unlocked
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  </div>
);
