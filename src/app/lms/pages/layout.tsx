"use client";

import { Suspense, useEffect, useReducer, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import DashboardLayout from '../component/layout';
import ClientWorkspaceSkeleton from '@/features/businessmanagement/ClientWorkspaceSkeleton';
import BusinessWorkspaceChrome, { isBusinessWorkspaceRoute } from '@/features/businessmanagement/BusinessWorkspaceChrome';
import { isLdApprovalsRoute, isLdBusinessRoute, isLdCourseRoute, isLdNotificationsRoute, isPersistentDashboardRoute, isTrainerCourseRoute, isTrainerShellRoute, usesLdShellRole, usesPersistentDashboardRole, usesTrainerShellRole } from '@/lib/dashboardRoutes';
import { StaffLayout, StaffShellHost } from '../component/stafflayout/staff-layout';
import { SESSION_KEYS, isPreviewingAsStudent } from '@/lib/session';
import { useNavigationLoader } from '@/components/navigation-loader/NavigationLoaderProvider';
import LDLayout from '../component/ldshell/LDLayout';
import { SidebarContext } from '../component/dashboard-context';

// "A shell is already rendered" — makes nested DashboardLayout wrappers
// content-only inside the L&D rail / trainer StaffLayout. Module-level so the
// value is stable.
const LD_HOSTED_SIDEBAR = { isCollapsed: false, setIsCollapsed: () => {}, hasSidebar: true };

// The pages a staff account sees while previewing as a student — the student
// rail's items and the course player. Each draws StudentLayout itself.
const STUDENT_PREVIEW_SECTIONS = ['courses', 'studentdashboard', 'feedback', 'studentcalendar', 'notifications', 'profile'];
function isStudentPreviewRoute(pathname: string): boolean {
  const path = pathname.split(/[?#]/)[0].replace(/\/$/, '');
  return STUDENT_PREVIEW_SECTIONS.some((section) => {
    const prefix = `/lms/pages/${section}`;
    return path === prefix || path.startsWith(prefix + '/');
  }) && !path.startsWith('/lms/pages/courses/uploadcourseresources') && !path.startsWith('/lms/pages/courses/users');
}

export default function LmsPagesLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [role, setRole] = useState<string | null>(null);
  const { setContentOnly } = useNavigationLoader();
  // Re-render on every role-switch `storage` event: switching on the page you
  // are already on (My Courses) changes no path, so nothing else would.
  const [, onRoleSwitch] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    const readRole = () => {
      try {
        const roleValue = localStorage.getItem(SESSION_KEYS.roleValue);
        if (roleValue) { setRole(roleValue); return; }
        const user = JSON.parse(localStorage.getItem(SESSION_KEYS.userData) || 'null');
        const storedRole = user?.role;
        setRole((typeof storedRole === 'string' ? storedRole : storedRole?.roleValue || storedRole?.originalRole) ||
          localStorage.getItem(SESSION_KEYS.originalRole) || '');
      } catch { setRole(''); }
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || [SESSION_KEYS.userData, SESSION_KEYS.roleValue, SESSION_KEYS.originalRole].some(key => key === event.key)) readRole();
      onRoleSwitch();
    };
    readRole();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Staff previewing as a student ("Switch to Student"): the student pages draw
  // the student shell themselves, so no staff shell may wrap them here — the
  // trainer's rail around My Courses, the admin sidebar around Profile. Read
  // during render (role is set only after mount, so the server render never
  // reads storage); a switch then moves the shell in the same render as the
  // page, both ways.
  const previewRoute = role !== null && isPreviewingAsStudent() && isStudentPreviewRoute(pathname);
  const persistent = !previewRoute && role !== null && usesPersistentDashboardRole(role) && isPersistentDashboardRoute(pathname);
  useEffect(() => {
    setContentOnly(persistent);
    return () => setContentOnly(false);
  }, [persistent, setContentOnly]);

  // Business Management's three routes (Client Management / Service Mapping /
  // Reports) share one tab strip. It is mounted HERE rather than by each page
  // so switching tabs is a plain content swap — the strip itself never
  // unmounts, so it cannot blink, re-animate its active underline, or be
  // replaced by a route-level skeleton.
  const workspace = isBusinessWorkspaceRoute(pathname);

  if (role === null && isPersistentDashboardRoute(pathname)) return <ClientWorkspaceSkeleton showTabs={false} />;

  if (previewRoute) return <>{children}</>;

  // L&D Head / Subhead reach Business Management from their own rail — keep
  // that rail (LDLayout) instead of switching to the admin sidebar. The
  // SidebarContext marks the shell as present, so pages that still wrap
  // themselves in DashboardLayout (the client drill-down) render content-only
  // rather than nesting a second sidebar.
  if (role !== null && usesLdShellRole(role) && isLdBusinessRoute(pathname)) {
    const content = (
      <Suspense fallback={<ClientWorkspaceSkeleton showTabs={false} />}>
        {children}
      </Suspense>
    );
    return (
      <LDLayout active="business">
        <SidebarContext.Provider value={LD_HOSTED_SIDEBAR}>
          {workspace ? <BusinessWorkspaceChrome showAllTabs>{content}</BusinessWorkspaceChrome> : content}
        </SidebarContext.Provider>
      </LDLayout>
    );
  }
  // Same for Approvals: the L&D rail's "Approvals" item opens this shared
  // page, so keep the L&D rail (Approvals lit) rather than the admin sidebar.
  // …and Course Management (list + its per-course admin screens).
  const ldHosted = role !== null && usesLdShellRole(role)
    ? (isLdApprovalsRoute(pathname) ? 'approvals'
      : isLdCourseRoute(pathname) ? 'course-mgmt'
      : isLdNotificationsRoute(pathname) ? 'notifications'
      : null)
    : null;
  if (ldHosted) {
    return (
      <LDLayout active={ldHosted}>
        <SidebarContext.Provider value={LD_HOSTED_SIDEBAR}>
          <Suspense fallback={<ClientWorkspaceSkeleton showTabs={false} />}>
            {children}
          </Suspense>
        </SidebarContext.Provider>
      </LDLayout>
    );
  }
  // A trainer keeps ONE staff shell across their pages: the sidebar stays
  // mounted, and only the panel content changes (or shows its loading
  // skeleton) on a click. Pages that draw <StaffLayout> themselves render just
  // their content inside it. Course Management screens — admin pages the
  // trainer reaches from their own rail, fetched with scope=enrolled — get
  // the panel from this layout instead, and the SidebarContext keeps their
  // DashboardLayout content-only.
  const trainerCourse = role !== null && usesTrainerShellRole(role) && isTrainerCourseRoute(pathname);
  if (trainerCourse || (role !== null && usesTrainerShellRole(role) && isTrainerShellRoute(pathname))) {
    const content = (
      <Suspense fallback={<ClientWorkspaceSkeleton showTabs={false} />}>
        {children}
      </Suspense>
    );
    return (
      <StaffShellHost>
        <SidebarContext.Provider value={LD_HOSTED_SIDEBAR}>
          {trainerCourse ? <StaffLayout noBuiltInPadding>{content}</StaffLayout> : content}
        </SidebarContext.Provider>
      </StaffShellHost>
    );
  }
  // Roles outside the persistent shell still need the workspace chrome, since
  // the pages no longer carry it themselves.
  if (!persistent && !workspace) return <>{children}</>;

  // Route-level `loading.tsx` renders inside this boundary, which sits BELOW
  // the tab strip — a slow page skeletons its own content area only.
  const content = (
    <Suspense fallback={<ClientWorkspaceSkeleton showTabs={false} />}>
      {children}
    </Suspense>
  );

  return (
    <DashboardLayout>
      {workspace ? <BusinessWorkspaceChrome>{content}</BusinessWorkspaceChrome> : content}
    </DashboardLayout>
  );
}
