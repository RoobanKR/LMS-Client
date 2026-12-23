"use client";

// Live notifications, on every page once signed in (mounted by AuthWrapper in
// app/providers.tsx). The server pushes over the shared socket to the user's
// own room:
//   "new-notification"   — a bell row the moment it is saved: the bell's
//                          count and list refresh, and it pops up at the top;
//   "feedback:available" — a feedback form just opened for this student: the
//                          Feedback list and the course cards' Feedback
//                          button refresh, with no page reload.
// The bells keep their 30 s poll as the fallback for a dropped connection.

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { Bell, MessageSquare, X } from "lucide-react";
import { syncSocketAuth } from "@/apiServices/socketClient";
import { notificationKeys, notificationsService } from "@/app/lms/pages/notifications/api/notifications";
import { feedbackKeys } from "@/app/lms/pages/coursestructure/feedback/hooks/useFeedback";

/** What a pushed bell row carries (the server sends the saved row). */
export interface LiveNotification {
  _id?: string;
  title?: string;
  message?: string;
  relatedEntity?: string;
  metadata?: Record<string, unknown>;
}

const TOAST_ID = "live-notification";
const SHOW_MS = 8000;
const isObjectId = (v: unknown) => typeof v === "string" && /^[0-9a-f]{24}$/i.test(v);

export function LiveNotificationCard({
  n,
  more,
  visible,
  onOpen,
  onClose,
}: {
  n: LiveNotification;
  more: number;
  visible: boolean;
  onOpen?: () => void;
  onClose: () => void;
}) {
  const isFeedback = n.relatedEntity === "feedback" || n.metadata?.kind === "feedback_available";
  const Icon = isFeedback ? MessageSquare : Bell;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-auto flex w-[min(380px,calc(100vw-24px))] items-start gap-3 rounded-xl border border-orange-200 bg-white p-3 shadow-lg ring-1 ring-black/5 transition-all duration-200 ${
        visible ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0"
      }`}
    >
      <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
        <Icon className="size-4" />
      </span>
      <button
        type="button"
        onClick={onOpen}
        disabled={!onOpen}
        className="min-w-0 flex-1 text-left disabled:cursor-default"
      >
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-orange-600">
          New notification{more > 0 ? ` · +${more} more` : ""}
        </span>
        <span className="mt-0.5 block truncate text-[13px] font-semibold text-gray-900">{n.title || "Notification"}</span>
        {n.message && <span className="mt-0.5 line-clamp-2 block text-xs text-gray-600">{n.message}</span>}
        {onOpen && (
          <span className="mt-1.5 inline-block text-xs font-semibold text-orange-700">
            {isFeedback ? "Give feedback →" : "Open →"}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="-m-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

export default function LiveNotifications() {
  const qc = useQueryClient();
  const router = useRouter();
  // Several at once (a class submitting) show as one card with "+N more".
  const burst = useRef({ more: -1, until: 0 });

  useEffect(() => {
    const socket = syncSocketAuth();
    if (!socket) return;

    const onNotification = (n: LiveNotification) => {
      qc.invalidateQueries({ queryKey: notificationKeys.all });
      const now = Date.now();
      burst.current = now < burst.current.until
        ? { more: burst.current.more + 1, until: now + SHOW_MS }
        : { more: 0, until: now + SHOW_MS };
      const more = burst.current.more;
      const redirectUrl = typeof n?.metadata?.redirectUrl === "string" ? n.metadata.redirectUrl : "";
      const open = redirectUrl
        ? () => {
            toast.dismiss(TOAST_ID);
            if (isObjectId(n._id)) {
              notificationsService
                .markAsRead(String(n._id))
                .then(() => qc.invalidateQueries({ queryKey: notificationKeys.all }))
                .catch(() => {});
            }
            router.push(redirectUrl);
          }
        : undefined;
      toast.custom(
        (t) => (
          <LiveNotificationCard
            n={n || {}}
            more={more}
            visible={t.visible}
            onOpen={open}
            onClose={() => toast.dismiss(t.id)}
          />
        ),
        { id: TOAST_ID, duration: SHOW_MS, position: "top-right" }
      );
    };

    const onFeedback = () => {
      qc.invalidateQueries({ queryKey: feedbackKeys.all });
    };

    socket.on("new-notification", onNotification);
    socket.on("feedback:available", onFeedback);
    return () => {
      socket.off("new-notification", onNotification);
      socket.off("feedback:available", onFeedback);
    };
  }, [qc, router]);

  return null;
}
