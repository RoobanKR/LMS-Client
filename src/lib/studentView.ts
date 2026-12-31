// Student View: a staff user opens the student screens to check what they
// made, and nothing they do there is stored.
//
//   • Per browser tab (sessionStorage), never the whole browser: the staff
//     screens stay open and keep saving in the other tabs. A tab the student
//     pages open themselves (a test, a feedback form) carries it along.
//   • Every API request of such a tab is marked (X-Student-View, added in
//     payloadEncryption.ts). The server runs it without storing anything and
//     refuses the mark from a student (Server utils/studentView.js).
//   • Only the student screens open in it. Going to any other page ends it, so
//     a staff screen can never look as if it saved when it did not.
//
// Entering and leaving load the page afresh, so nothing read as one is shown
// as the other.

import { usesTrainerShellRole } from "./dashboardRoutes";
import { SESSION_KEYS, STUDENT_VIEW_FLAG, getSessionItem, getUserId, isPreviewingAsStudent, isStudentSession } from "./session";

export { isPreviewingAsStudent as isStudentView };

export const STUDENT_VIEW_HEADER = "X-Student-View";
export const STUDENT_VIEW_HOME = "/lms/pages/studentdashboard";
const RETURN_KEY = "lms_student_view_return";
/** In the address of a tab opened from Student View; read and removed at once. */
const TAB_MARK = "student-view";

const PAGES = "/lms/pages/";
const SECTIONS = ["studentdashboard", "courses", "feedback", "profile", "studentcalendar", "notifications"];
// Staff screens that live under the same addresses.
const STAFF_SECTIONS = [
  "uploadcourseresources", "users", "manageUsers", "reviewSubmission", "liveDashboard", "liveScreens",
  "courseReport", "grades", "studentprogressoverview",
].map((s) => `${PAGES}courses/${s}`);
const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** The screens Student View shows. */
export function isStudentViewRoute(pathname: string): boolean {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "");
  return SECTIONS.some((s) => under(path, PAGES + s)) && !STAFF_SECTIONS.some((s) => under(path, s));
}

// What the student pages keep in this browser for an attempt (its intro, a
// started mark, answers so far, activity still to be sent). Cleared on the way
// in and out: each check starts new, and none of it is ever sent as real.
const ATTEMPT_KEYS = /^(youdo_test_intro_|wedo_test_intro_|ex_in_progress_|mcq_answers_|mcq_flagged_|combined_flagged_|attempts_|project_|fe_saved_|lms_dbrun:|lms_notes_|yd_tabs_|yd_section_|lms:test-activity:)/;
function clearAttemptKeys() {
  try {
    // A half-written feedback form, this account's only (feedbackDraft.ts).
    const myDrafts = `smartcliff_feedback_draft:v1:${getUserId()}:`;
    Object.keys(localStorage).filter((k) => ATTEMPT_KEYS.test(k) || k.startsWith(myDrafts))
      .forEach((k) => localStorage.removeItem(k));
  } catch { /* storage unavailable */ }
}

/** What the staff side is called in "Back to …": the account's own role. */
export const staffRoleLabel = (): string =>
  getSessionItem(SESSION_KEYS.renameRole) || getSessionItem(SESSION_KEYS.originalRole) || "Staff View";

/**
 * Whether a course belongs in this account's Student View. A trainer is put on
 * a course's roster: only those, while active. Every other role is on no
 * roster: each course the server lets it see (its institution, its own scope).
 */
export const courseInStudentView = (onActiveRoster: boolean): boolean =>
  onActiveRoster || !usesTrainerShellRole(
    getSessionItem(SESSION_KEYS.originalRole) || getSessionItem(SESSION_KEYS.renameRole) || getSessionItem(SESSION_KEYS.roleValue) || "");

/** Open `to` in Student View; Exit goes to `returnTo`, else this very page.
 *  Staff only; does nothing for a student. */
export function enterStudentView(to: string = STUDENT_VIEW_HOME, returnTo?: string): void {
  if (typeof window === "undefined" || isStudentSession()) return;
  const userId = getUserId();
  if (!userId) return;
  clearAttemptKeys();
  sessionStorage.setItem(STUDENT_VIEW_FLAG, userId);
  sessionStorage.setItem(RETURN_KEY, returnTo || window.location.pathname + window.location.search + window.location.hash);
  window.location.assign(to);
}

function endStudentView() {
  sessionStorage.removeItem(STUDENT_VIEW_FLAG);
  sessionStorage.removeItem(RETURN_KEY);
  clearAttemptKeys();
}

/** Back to the staff side: the page Student View was opened from, else `fallback`. */
export function exitStudentView(fallback: string): void {
  if (typeof window === "undefined") return;
  const back = sessionStorage.getItem(RETURN_KEY);
  endStudentView();
  window.location.assign(back && back.startsWith("/") ? back : fallback);
}

/** The tab moved to a staff page (a link, the browser's Back): end it there. */
export function leaveStudentViewHere(): void {
  endStudentView();
  window.location.reload();
}

/**
 * An exercise's opening state, as Student View uses it: whatever its schedule
 * says, it can be started. The dates themselves, and `message`, stay the real
 * ones; the saved schedule is never touched.
 */
export function openInStudentView<T extends { status: string; canStart: boolean }>(state: T): T {
  return !state.canStart && isPreviewingAsStudent() ? { ...state, status: "available", canStart: true } : state;
}

/** `url` marked so that the tab it opens in is in Student View too. */
function marked(url: string): string | null {
  try {
    const u = new URL(url, window.location.href);
    if (u.origin !== window.location.origin || !isStudentViewRoute(u.pathname) || u.hash) return null;
    u.hash = TAB_MARK;
    return u.href;
  } catch {
    return null;
  }
}

// `noopener` tabs do not get this tab's sessionStorage, so their address says it.
function carryIntoNewTabs() {
  const open = window.open.bind(window);
  window.open = (url?: string | URL, target?: string, features?: string) =>
    open((url && isPreviewingAsStudent() && marked(String(url))) || url, target, features);
  const onLink = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || !isPreviewingAsStudent()) return;
    if (a.target !== "_blank" && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button !== 1) return;
    const href = marked(a.href);
    if (!href) return;
    const was = a.getAttribute("href") as string;
    a.setAttribute("href", href);
    setTimeout(() => a.setAttribute("href", was), 0);
  };
  document.addEventListener("click", onLink, true);
  document.addEventListener("auxclick", onLink, true);
}

/** Before any of the app's own code (src/instrumentation-client.ts). */
export function installStudentView(): void {
  if (typeof window === "undefined") return;
  try {
    if (window.location.hash === `#${TAB_MARK}`) {
      if (!isStudentSession() && getUserId()) sessionStorage.setItem(STUDENT_VIEW_FLAG, getUserId() as string);
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
    // The old "Switch to Student" marks: whole-browser, and it stored everything.
    localStorage.removeItem(SESSION_KEYS.roleSwitch);
    localStorage.removeItem(SESSION_KEYS.isDummyStudent);
    // Back / a typed address that is a staff page: the staff side, saving as usual.
    if (sessionStorage.getItem(STUDENT_VIEW_FLAG) && !isStudentViewRoute(window.location.pathname)) endStudentView();
  } catch { /* storage unavailable: no Student View */ }
  carryIntoNewTabs();
}
