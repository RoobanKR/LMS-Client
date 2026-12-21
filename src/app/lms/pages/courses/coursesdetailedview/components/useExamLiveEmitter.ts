import { useCallback, useEffect, useRef } from "react";
import { getSocket } from "@/apiServices/socketClient";
import { useAuthStore } from "@/stores/authStore";
import {
  ASSESSMENT_LOCK_DISABLED, ASSESSMENT_TAB_SWITCH_EVENT, ASSESSMENT_VIOLATION_EVENT,
  type AssessmentTabSwitchDetail, type AssessmentViolationDetail, type AssessmentViolationType,
} from "./YouDo/useAssessmentSecurity";
import { noteTabLeft, watchTestPage } from "./YouDo/testActivityLog";
import { getDeviceId } from "@/lib/deviceId";

// The last tab switch sent, by its browser-event time: a page that mounts
// this hook (or the security hook) twice still sends each switch once.
let lastTabSwitchStamp: number | null = null;

// When each kind of security report was last sent. A page that runs the
// security hook twice, a key held down or a burst of paste events is one
// try, so the same kind sends again only after a short gap. Face checks
// carry their own warning count and are always sent.
const VIOLATION_GAP_MS = 1500;
const lastViolationAt: Partial<Record<AssessmentViolationType, number>> = {};

// ─── Student → Live Dashboard emitter ───────────────────────────────────────
// Fire-and-forget emissions over the ONE shared socket connection. Handles
// join (mount), reconnect, and beforeunload automatically; exposes helpers the
// exam components call from their existing save/navigate/submit functions.
//
// It also sends each tab switch (Security › Prevent Tab Switching, reported by
// useAssessmentSecurity) so the trainer's dashboard can flag the row live,
// and each try of what another enabled security setting blocks.
//
// It also tracks per-question time internally: the question currently in view
// accrues seconds; navigating away banks them, and answering reports the
// cumulative seconds for that question.
export function useExamLiveEmitter(assessmentId?: string, totalQuestions?: number) {
  const user = useAuthStore((s) => s.user);
  const studentId = (user?.id || user?._id || "") as string;
  const joinedRef = useRef(false);

  // Per-question time tracking.
  const startRef = useRef<number>(Date.now());          // when the current question opened
  const currentQRef = useRef<string | null>(null);       // id of the question in view
  const accumRef = useRef<Record<string, number>>({});   // banked seconds per question id

  const secsSinceStart = () => Math.max(0, Math.floor((Date.now() - startRef.current) / 1000));

  // Cumulative seconds for a question (banked + live, if it's the current one).
  const elapsedFor = (qid: string) => {
    const banked = accumRef.current[qid] || 0;
    const liveSecs = currentQRef.current === qid ? secsSinceStart() : 0;
    return banked + liveSecs;
  };

  const emit = useCallback(
    (event: string, payload: Record<string, any> = {}) => {
      if (!assessmentId || !studentId) return;
      try {
        // deviceId: this system, for the Activity log (System 1, 2…).
        getSocket().emit(event, { assessmentId, studentId, deviceId: getDeviceId(), ...payload });
      } catch {
        /* silent — never break the exam on a socket hiccup */
      }
    },
    [assessmentId, studentId]
  );

  // Join on mount; re-announce on reconnect; flag disconnect on unload.
  useEffect(() => {
    if (!assessmentId || !studentId) return;
    const socket = getSocket();

    if (!joinedRef.current) {
      startRef.current = Date.now(); // clock starts when the exam mounts
      emit("student:joined", { timestamp: Date.now(), totalQuestions });
      joinedRef.current = true;
    }

    // Back after the socket dropped (network down and up): tell the server
    // which test this is again, so it logs Back online and keeps watching.
    // socket.io v4 fires "reconnect" on the manager, never on the socket, so
    // a new "connect" after a "disconnect" is the sign (18 Dec 2026).
    let dropped = false;
    const onDrop = () => { dropped = true; };
    const onReconnect = () => {
      if (!dropped) return;
      dropped = false;
      emit("student:reconnected", { timestamp: Date.now() });
    };
    const onUnload = () => emit("student:disconnected", { timestamp: Date.now() });

    const onTabSwitch = (e: Event) => {
      const d = (e as CustomEvent<AssessmentTabSwitchDetail>).detail;
      if (!d || d.stamp === lastTabSwitchStamp) return;
      lastTabSwitchStamp = d.stamp;
      // The Activity log notes when they come back (testActivityLog); from
      // leaving fullscreen, "Back in fullscreen" says it.
      if (d.how !== "fullscreen") noteTabLeft(assessmentId);
      // lockDisabled: test mode — the server then counts the switch but
      // doesn't end the attempt at the limit (Server utils/attemptSecurityEnd.js).
      // away "window": another app came on top of the test; "fullscreen":
      // they left fullscreen. afterOffline: stayed out once the network was
      // back (testAway.ts).
      emit("student:tab_switch", {
        count: d.count, max: d.max, away: d.how ?? "tab", afterOffline: !!d.afterOffline,
        timestamp: Date.now(), lockDisabled: ASSESSMENT_LOCK_DISABLED,
      });
    };

    const onViolation = (e: Event) => {
      const d = (e as CustomEvent<AssessmentViolationDetail>).detail;
      if (!d || !d.type) return;
      const now = Date.now();
      const last = lastViolationAt[d.type];
      if (d.count == null && last != null && now - last < VIOLATION_GAP_MS) return;
      lastViolationAt[d.type] = now;
      emit("student:security_violation", {
        type: d.type, count: d.count, limit: d.limit, ended: !!d.ended, timestamp: now,
      });
    };

    // The Activity log's own watch: network off / on, back in the tab or in
    // fullscreen, the page closed (YouDo/testActivityLog.ts).
    const stopWatch = watchTestPage(assessmentId);

    socket.on("disconnect", onDrop);
    socket.on("connect", onReconnect);
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener(ASSESSMENT_TAB_SWITCH_EVENT, onTabSwitch);
    window.addEventListener(ASSESSMENT_VIOLATION_EVENT, onViolation);

    return () => {
      stopWatch();
      socket.off("disconnect", onDrop);
      socket.off("connect", onReconnect);
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener(ASSESSMENT_TAB_SWITCH_EVENT, onTabSwitch);
      window.removeEventListener(ASSESSMENT_VIOLATION_EVENT, onViolation);
    };
  }, [assessmentId, studentId, totalQuestions, emit]);

  return {
    answerSaved: (questionId: string, answer?: any, timeTakenSeconds?: number) => {
      // First interaction: adopt this question as the current one so its time counts.
      if (currentQRef.current === null) currentQRef.current = questionId;
      const secs =
        timeTakenSeconds && timeTakenSeconds > 0 ? timeTakenSeconds : elapsedFor(questionId);
      emit("student:answer_saved", { questionId, answer, timeTakenSeconds: secs });
    },
    questionChanged: (fromQuestionId: string | null, toQuestionId: string | null) => {
      // Bank the time spent on the question we're leaving.
      if (fromQuestionId) {
        accumRef.current[fromQuestionId] = (accumRef.current[fromQuestionId] || 0) + secsSinceStart();
      }
      // Reset the clock for the question we're entering.
      startRef.current = Date.now();
      currentQRef.current = toQuestionId;
      emit("student:question_changed", { fromQuestionId, toQuestionId, timestamp: Date.now() });
    },
    submitted: () => emit("student:submitted", { timestamp: Date.now() }),
  };
}
