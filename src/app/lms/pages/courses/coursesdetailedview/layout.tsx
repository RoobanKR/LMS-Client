"use client";

// Every test route under coursesdetailedview/ opens behind OneSystemGuard: a
// student's test (We Do or You Do: assessment, practice, practical) can be
// open on one system at a time. The instructions pages only check (their
// Start is blocked while the test is open on another system); the test pages
// claim the test for this system before it opens. Other routes (the course
// view, reviews, grades) pass straight through. The course view's own
// full-screen editors are guarded where they open ([id]/page.tsx).

import { Suspense, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import OneSystemGuard from "./components/OneSystemGuard";

// The first path segment under coursesdetailedview/ of a test route.
const TEST_ROUTES = new Set(["wedo", "youdo", "mcq", "sql", "frontend", "others", "combined"]);

function GuardedRoute({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "";
  const params = useSearchParams();
  const segments = (pathname.split("/coursesdetailedview/")[1] || "").split("/").filter(Boolean);
  const exerciseId = params.get("exerciseId") || "";
  // I Do is the trainer's demonstration, not a test.
  if (!TEST_ROUTES.has(segments[0] || "") || !exerciseId || params.get("category") === "I_Do") {
    return <>{children}</>;
  }
  const mode = segments.includes("instructions") ? "check" : "claim";
  // Where the test lives, as the URL gives it: the server reads the test's
  // rules from it when it decides the test is already over.
  const context = {
    courseId: params.get("courseId"),
    category: params.get("category") || (segments[0] === "youdo" ? "You_Do" : null),
    subcategory: params.get("subcategory"),
    nodeId: params.get("nodeId"),
    nodeType: params.get("nodeType"),
  };
  // Keyed, so moving from the instructions to the test (or to another test)
  // starts a fresh decision before the new page mounts.
  return (
    <OneSystemGuard key={`${mode}:${exerciseId}`} exerciseId={exerciseId} mode={mode} context={context}>
      {children}
    </OneSystemGuard>
  );
}

export default function CoursesDetailedViewLayout({ children }: { children: ReactNode }) {
  // useSearchParams needs a Suspense boundary for the statically built pages.
  return (
    <Suspense fallback={null}>
      <GuardedRoute>{children}</GuardedRoute>
    </Suspense>
  );
}
