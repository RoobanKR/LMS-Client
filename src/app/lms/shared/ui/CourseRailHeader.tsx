"use client";

// The top row of a course sidebar (student course view and the trainer's
// Upload Resources): Back on the left, Collapse on the right, so neither is
// mistaken for the other. The course itself is named by the tree's own
// header right below ("[folder] Placement Readiness   86 lessons").
//   ← All courses                                [panel]

import React from "react";
import { ArrowLeft, PanelLeft } from "lucide-react";

export function CourseRailHeader({
  onBack,
  backLabel = "All courses",
  backTitle,
  onCollapse,
}: {
  onBack: () => void;
  backLabel?: string;
  /** Hover text of the back row — where it goes. */
  backTitle?: string;
  /** Omit when the rail cannot collapse. */
  onCollapse?: () => void;
}) {
  return (
    <div className="flex flex-shrink-0 items-center gap-2 px-3 pb-1.5 pt-3">
      {/* Back — navigation. */}
      <button
        type="button"
        onClick={onBack}
        title={backTitle || backLabel}
        className="inline-flex h-8 min-w-0 items-center gap-2 rounded-[9px] px-2 text-[13.5px] font-medium text-[#1E293B] transition-colors hover:bg-[#E9EBF0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"
      >
        <ArrowLeft className="h-4 w-4 flex-shrink-0" strokeWidth={2} aria-hidden />
        <span className="truncate">{backLabel}</span>
      </button>

      {/* Collapse — the outlined sidebar-panel button, at the row's far end.
          The tooltip opens BELOW: this row is the top of the rail, so one
          above would be clipped. */}
      {onCollapse && (
        <span className="group relative ml-auto flex-shrink-0">
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Collapse sidebar"
            className="grid h-8 w-8 place-items-center rounded-[9px] border border-[#E4E7EC] bg-white text-[#475569] transition-colors hover:border-[#CBD1D9] hover:bg-[#F8FAFC] hover:text-[#0F172A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"
          >
            <PanelLeft className="h-[17px] w-[17px]" strokeWidth={1.75} aria-hidden />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none absolute right-0 top-[calc(100%+8px)] z-50 whitespace-nowrap rounded-md bg-[#1E293B] px-2.5 py-1 text-[11.5px] font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
          >
            Collapse sidebar
            <span className="absolute -top-1 right-3 h-2 w-2 rotate-45 bg-[#1E293B]" aria-hidden />
          </span>
        </span>
      )}
    </div>
  );
}

export default CourseRailHeader;
