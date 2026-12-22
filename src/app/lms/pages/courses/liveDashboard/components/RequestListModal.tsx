"use client";

// Request List — the retest requests for this assessment, opened from the
// Students toolbar's "Request List" button. The same table as Manage Users'
// Request List tab (manageUsers/RetestControls): a Pending request's Unlock
// opens the page's Unlock dialog on top of this one, and the row then reads
// Unlocked.

import React, { useEffect } from "react";
import { ClipboardList, RefreshCw, X } from "lucide-react";
import type { RetestRequestRecord } from "@/app/lms/pages/courses/coursesdetailedview/api/retest";
import { RetestRequestsTable, type UnlockTarget } from "@/app/lms/pages/courses/manageUsers/RetestControls";
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink";

interface RequestListModalProps {
  open: boolean;
  assessmentName: string;
  requests: RetestRequestRecord[];
  loading: boolean;
  refreshing?: boolean;
  /** The Unlock dialog is open over this one: Esc is its, not ours. */
  unlockOpen?: boolean;
  onRefresh: () => void;
  onUnlock: (target: UnlockTarget) => void;
  onClose: () => void;
}

export default function RequestListModal({
  open, assessmentName, requests, loading, refreshing, unlockOpen, onRefresh, onUnlock, onClose,
}: RequestListModalProps) {
  useEffect(() => {
    if (!open || unlockOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, unlockOpen, onClose]);

  if (!open) return null;
  const pending = requests.filter((r) => r.status === "Pending").length;

  return (
    <div
      className="fixed inset-0 z-[950] flex items-center justify-center bg-black/50 p-4"
      onMouseDown={blinkOutside}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Request List"
        className="flex max-h-[85dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-md font-semibold text-heading">
              <ClipboardList size={16} className="text-brand-strong" />
              Request List
              {pending > 0 && (
                <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-warn-50 px-1.5 text-2xs font-semibold text-warn-700 ring-1 ring-inset ring-warn-500/20">
                  {pending}
                </span>
              )}
            </h2>
            <p className="mt-0.5 truncate text-xs text-subtle">{assessmentName}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh"
              title="Refresh"
              className="inline-flex size-8 items-center justify-center rounded-control border border-hairline-strong bg-surface text-body transition-colors duration-150 hover:bg-row-hover hover:text-heading"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            </button>
            <button data-modal-close
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex size-8 items-center justify-center rounded-control text-faint transition-colors duration-150 hover:bg-row-hover hover:text-heading"
            >
              <X size={16} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="flex flex-col overflow-hidden rounded-xl border border-hairline bg-surface">
            <RetestRequestsTable requests={requests} loading={loading} onUnlock={onUnlock} />
          </div>
        </div>
      </div>
    </div>
  );
}
