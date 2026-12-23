"use client";

// Terminated — the students whose test a security rule ended (too many tab
// switches, a failed face check), opened from the button beside Activity log.
// Students who submitted or ran out of time are never here. Each row says why;
// its ⋮ menu, or the bar for the ticked rows, unlocks the test or sends a
// message with the page's own dialogs, which open on top of this one.

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { History, Lock, MessageSquare, MoreVertical, ShieldAlert, X } from "lucide-react";
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink";
import type { StudentProgress } from "../types/liveDashboard.types";
import { misuseCount, misuseTitle, misuseWays } from "../utils/misuseReason";

interface TerminatedListModalProps {
  open: boolean;
  assessmentName: string;
  /** Students with `misuseEnd`, the latest first. */
  students: StudentProgress[];
  batchOf: (id: string) => string[] | undefined;
  /** One of the page's dialogs is open over this one: Esc is its, not ours. */
  covered?: boolean;
  /** Absent when the test can't be unlocked from here. */
  onUnlock?: (students: StudentProgress[]) => void;
  onSendMessage: (students: StudentProgress[]) => void;
  onOpenActivityLog: (student: StudentProgress) => void;
  onClose: () => void;
}

const whenOf = (iso?: string | null) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return {
    day: d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase(),
  };
};

const MENU_ITEM = "flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px]";

export default function TerminatedListModal({
  open, assessmentName, students, batchOf, covered, onUnlock, onSendMessage, onOpenActivityLog, onClose,
}: TerminatedListModalProps) {
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const [menuId, setMenuId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => { if (!open) { setTicked(new Set()); setMenuId(null); } }, [open]);

  // The ⋮ menu is fixed at its button, in a portal, so the table's scroll box
  // cannot clip it. It opens upward near the bottom of the window.
  const placeMenu = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const h = menuRef.current?.getBoundingClientRect().height ?? 0;
    const below = r.bottom + 4;
    const top = below + h > window.innerHeight - 8 ? Math.max(8, r.top - 4 - h) : below;
    // The page is zoomed (globals.css --ui-scale): the rect is in screen
    // pixels, the menu's own top / right are scaled by the zoom.
    const zoom = (menuRef.current as (HTMLElement & { currentCSSZoom?: number }) | null)?.currentCSSZoom || 1;
    setMenuPos({ top: top / zoom, right: Math.max(8, window.innerWidth - r.right) / zoom });
  }, []);
  useLayoutEffect(() => {
    if (!menuId) { setMenuPos(null); return; }
    placeMenu();
  }, [menuId, placeMenu]);

  useEffect(() => {
    if (!open || covered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (menuId) setMenuId(null); else onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, covered, menuId, onClose]);
  useEffect(() => {
    if (!menuId) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setMenuId(null);
    };
    const close = () => setMenuId(null);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menuId]);

  // An unlocked student leaves the list, and the selection with it.
  const selected = useMemo(() => students.filter((s) => ticked.has(s.id)), [students, ticked]);
  const allTicked = students.length > 0 && selected.length === students.length;
  const toggle = (id: string) => setTicked((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  if (!open) return null;
  const menuStudent = menuId ? students.find((s) => s.id === menuId) : undefined;
  const pick = (fn: () => void) => { setMenuId(null); fn(); };

  return (
    <div
      className="fixed inset-0 z-[950] flex items-center justify-center bg-black/50 p-3 sm:p-6"
      onMouseDown={blinkOutside}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Terminated students"
        // The Activity log's size, however few students there are.
        className="flex h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-md font-semibold text-heading">
              <ShieldAlert size={16} className="text-red-600" />
              Terminated
              {students.length > 0 && (
                <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1.5 text-2xs font-semibold tabular-nums text-white">
                  {students.length}
                </span>
              )}
            </h2>
            <p className="mt-0.5 truncate text-xs text-subtle">
              {assessmentName}: tests ended by a security rule
            </p>
          </div>
          <button data-modal-close
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-control text-faint transition-colors duration-150 hover:bg-row-hover hover:text-heading"
          >
            <X size={16} />
          </button>
        </div>

        {selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-hairline bg-gray-50 px-5 py-2">
            <span className="mr-1 text-xs font-semibold tabular-nums text-heading">{selected.length} selected</span>
            <button
              type="button"
              onClick={() => onSendMessage(selected)}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 text-[11.5px] font-medium text-gray-700 hover:bg-gray-50"
            >
              <MessageSquare size={12} /> Send Message
            </button>
            {onUnlock && (
              <button
                type="button"
                onClick={() => onUnlock(selected)}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-red-200 bg-white px-2.5 text-[11.5px] font-medium text-red-700 hover:bg-red-50"
              >
                <Lock size={12} /> Unlock Assessment
              </button>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto">
          {students.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-10 text-center">
              <ShieldAlert size={28} className="text-gray-300" aria-hidden="true" />
              <p className="text-[13px] font-medium text-gray-600">No student found</p>
              <p className="max-w-sm text-[12px] text-gray-400">
                A student is listed here when too many tab switches or a failed face check ends their test.
              </p>
            </div>
          ) : (
            <table className="min-w-full text-[12.5px]">
              <thead className="sticky top-0 z-10 bg-gray-50 text-left text-[11px] font-semibold text-gray-600">
                <tr>
                  <th className="w-9 py-2.5 pl-5 pr-1">
                    <input
                      type="checkbox"
                      checked={allTicked}
                      onChange={() => setTicked(allTicked ? new Set() : new Set(students.map((s) => s.id)))}
                      aria-label="Select all terminated students"
                      className="h-3.5 w-3.5 cursor-pointer align-middle accent-violet-600"
                    />
                  </th>
                  <th className="px-3 py-2.5">Reg No</th>
                  <th className="px-3 py-2.5">Student</th>
                  <th className="px-3 py-2.5">Batch</th>
                  <th className="min-w-[200px] px-3 py-2.5">Reason</th>
                  <th className="px-3 py-2.5">Ended at</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => {
                  const m = s.misuseEnd!;
                  const when = whenOf(m.at || s.endedAt);
                  const detail = [misuseWays(m), misuseCount(m)].filter(Boolean).join(" · ");
                  return (
                    <tr key={s.id} className="border-t border-gray-100 hover:bg-gray-50/60">
                      <td className="py-2.5 pl-5 pr-1">
                        <input
                          type="checkbox"
                          checked={ticked.has(s.id)}
                          onChange={() => toggle(s.id)}
                          aria-label={`Select ${s.studentName}`}
                          className="h-3.5 w-3.5 cursor-pointer align-middle accent-violet-600"
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-gray-700">{s.studentDisplayId || "—"}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="max-w-[200px] truncate font-semibold text-gray-900" title={s.studentName}>{s.studentName}</span>
                          {s.isTrial && (
                            <span className="rounded bg-amber-100 px-1.5 py-px text-[10px] font-semibold text-amber-800">Trial</span>
                          )}
                        </div>
                        <div className="max-w-[220px] truncate text-[10.5px] text-gray-500">{s.email || "—"}</div>
                      </td>
                      <td className="px-3 py-2.5 text-gray-700">{batchOf(s.id)?.join(", ") || "—"}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-red-700">{misuseTitle(m)}</div>
                        {detail && <div className="text-[10.5px] text-gray-500">{detail}</div>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-gray-700">
                        {when ? (
                          <>
                            <div>{when.time}</div>
                            <div className="text-[10.5px] text-gray-500">{when.day}</div>
                          </>
                        ) : "—"}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right">
                        <button
                          ref={menuId === s.id ? btnRef : undefined}
                          type="button"
                          aria-label={`More actions for ${s.studentName}`}
                          aria-haspopup="menu"
                          aria-expanded={menuId === s.id}
                          onClick={(e) => {
                            btnRef.current = e.currentTarget;
                            setMenuId((id) => (id === s.id ? null : s.id));
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 text-gray-500 transition-colors hover:bg-gray-50 hover:text-gray-700"
                        >
                          <MoreVertical size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="border-t border-gray-100 px-5 py-2.5 text-[11.5px] text-gray-400">
          {students.length} {students.length === 1 ? "student" : "students"}
        </div>
      </div>

      {menuStudent && createPortal(
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-[960] w-52 overflow-hidden rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
          style={menuPos ? { top: menuPos.top, right: menuPos.right } : { top: 0, right: 0, visibility: "hidden" }}
        >
          <button type="button" role="menuitem" onClick={() => pick(() => onOpenActivityLog(menuStudent))} className={`${MENU_ITEM} text-gray-700 hover:bg-gray-50`}>
            <History size={13} className="text-gray-400" />
            Activity log
          </button>
          <button type="button" role="menuitem" onClick={() => pick(() => onSendMessage([menuStudent]))} className={`${MENU_ITEM} text-gray-700 hover:bg-gray-50`}>
            <MessageSquare size={13} className="text-gray-400" />
            Send Message
          </button>
          {onUnlock && (
            <>
              <div className="my-1 h-px bg-gray-100" />
              <button type="button" role="menuitem" onClick={() => pick(() => onUnlock([menuStudent]))} className={`${MENU_ITEM} font-medium text-red-700 hover:bg-red-50`}>
                <Lock size={13} />
                Unlock Assessment
              </button>
            </>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
