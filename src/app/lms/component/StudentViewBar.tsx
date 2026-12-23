"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Eye, LogOut } from "lucide-react";
import { exitStudentView, isStudentView, isStudentViewRoute, leaveStudentViewHere, staffRoleLabel } from "@/lib/studentView";
import { staffHomeRoute, staffRouteForCurrentCourse } from "@/app/lms/pages/courses/coursesdetailedview/components/useAccountMenu";

/**
 * On every screen of Student View, tests included: says what this is, and the
 * way back. Drawn over the page (the test pages fill the whole window) at the
 * bottom centre, between their Previous and Next: the top holds their buttons.
 * A phone has its buttons at the bottom, so there it sits at the top. Where it
 * still covers something, it can be dragged sideways.
 */
export default function StudentViewBar() {
  const pathname = usePathname();
  const [shown, setShown] = useState(false);
  const [x, setX] = useState(0);

  useEffect(() => {
    const on = isStudentView();
    setShown(on);
    // A link led to a staff page: that page saves, so Student View ends there.
    if (on && !isStudentViewRoute(pathname)) leaveStudentViewHere();
  }, [pathname]);

  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("button")) return;
    const box = e.currentTarget.getBoundingClientRect();
    const from = e.clientX - x;
    // Never past the edges of the screen.
    const min = x - box.left;
    const max = x + window.innerWidth - box.right;
    const move = (m: PointerEvent) => setX(Math.min(max, Math.max(min, m.clientX - from)));
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  if (!shown) return null;
  return (
    <div
      role="status"
      data-student-view-bar
      className="pointer-events-none fixed inset-x-0 bottom-0 max-sm:bottom-auto max-sm:top-0 z-[2147483000] flex justify-center print:hidden"
      style={{ fontFamily: "'Poppins', system-ui, sans-serif" }}
    >
      <div
        onPointerDown={drag}
        title="Drag to move"
        style={{ transform: `translateX(${x}px)` }}
        className="pointer-events-auto flex cursor-move touch-none select-none items-center gap-2 rounded-t-xl max-sm:rounded-b-xl max-sm:rounded-t-none bg-[#1F2937] py-0.5 pl-3 pr-1 text-white shadow-lg"
      >
        <Eye className="h-3.5 w-3.5 flex-shrink-0 text-orange-400" />
        <span className="whitespace-nowrap text-[12px] font-semibold">
          Student View<span className="max-sm:hidden font-normal text-gray-300"> · nothing is saved</span>
        </span>
        <button
          type="button"
          onClick={() => exitStudentView(staffRouteForCurrentCourse() || staffHomeRoute(staffRoleLabel()))}
          className="inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-lg bg-orange-500 px-2 text-[12px] font-semibold text-white hover:bg-orange-600"
        >
          <LogOut className="h-3 w-3" /> Exit
        </button>
      </div>
    </div>
  );
}
