"use client";

import React, { useEffect, useRef, useState } from "react";
import { X, Send, User as UserIcon, Loader2 } from "lucide-react";
import type { StudentProgress } from "../types/liveDashboard.types";
import { blinkOutside } from "@/app/lms/shared/ui/useModalBlink";

const MAX = 500;

interface Props {
  student: StudentProgress | null; // null = closed
  /** Several learners at once (the dashboard's selection bar). The parent's
   *  onSend sends to each of them. */
  students?: StudentProgress[] | null;
  onClose: () => void;
  onSend: (text: string) => Promise<{ ok: boolean; error?: string }>;
}

export default function MessageStudentModal({ student, students, onClose, onSend }: Props) {
  const group = students && students.length ? students : null;
  const open = !!(group || student);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);

  // Reset + enter-animate whenever a new student (or group) is opened.
  useEffect(() => {
    if (open) {
      setText("");
      setError(null);
      setSending(false);
      requestAnimationFrame(() => { setShow(true); taRef.current?.focus(); });
    } else {
      setShow(false);
    }
  }, [open, student, students]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sending && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, sending]);

  if (!open) return null;

  const trimmed = text.trim();
  const handleSend = async () => {
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    const res = await onSend(trimmed);
    if (res.ok) {
      onClose();
    } else {
      setSending(false);
      setError(res.error || "Failed to send message. Please try again.");
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[1100] flex items-center justify-center p-4 transition-opacity duration-150 ${show ? "opacity-100" : "opacity-0"}`}
      style={{ background: "rgba(15,23,42,0.45)" }}
      onMouseDown={blinkOutside}
    >
      <div
        className={`w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-gray-100 transition-all duration-150 ${show ? "scale-100 translate-y-0 opacity-100" : "scale-95 translate-y-2 opacity-0"}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="text-[15px] font-bold text-gray-900">{group ? `Send Message to ${group.length} Students` : "Send Message to Student"}</h2>
          <button data-modal-close
            type="button"
            onClick={() => !sending && onClose()}
            className="p-1 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4">
          {/* Readonly student(s) */}
          <div>
            <label className="block text-[12px] font-medium text-gray-500 mb-1.5">{group ? "Students" : "Student"}</label>
            {group ? (
              <div className="max-h-28 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[12.5px] text-gray-700">
                <div className="flex flex-wrap gap-1.5">
                  {group.map((g) => (
                    <span key={g.id} title={g.email || undefined} className="max-w-[200px] truncate rounded-full bg-white px-2 py-0.5 ring-1 ring-inset ring-gray-200">
                      {g.studentName}
                    </span>
                  ))}
                </div>
              </div>
            ) : student && (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-[13px] text-gray-700">
                <UserIcon size={15} className="text-gray-400 flex-shrink-0" />
                <span className="truncate">
                  {student.studentName}
                  {student.email ? <span className="text-gray-400"> ({student.email})</span> : null}
                </span>
              </div>
            )}
          </div>

          {/* Message */}
          <div>
            <label className="block text-[12px] font-medium text-gray-500 mb-1.5">Message</label>
            <textarea
              ref={taRef}
              value={text}
              maxLength={MAX}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type your message here…"
              rows={4}
              className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2.5 text-[13px] text-gray-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition"
            />
            <div className="flex items-center justify-between mt-1">
              {error ? <span className="text-[12px] text-red-500">{error}</span> : <span />}
              <span className="text-[11px] text-gray-400">{text.length}/{MAX}</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-gray-100">
          <button data-modal-dismiss
            type="button"
            onClick={() => !sending && onClose()}
            className="px-4 py-2 rounded-lg text-[13px] font-semibold text-gray-600 border border-gray-200 hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={!trimmed || sending}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[13px] font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
          >
            {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            Send Message
          </button>
        </div>
      </div>
    </div>
  );
}
