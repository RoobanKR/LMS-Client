"use client";

import { GraduationCap } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { isStudentSession } from "@/lib/session";
import { enterStudentView } from "@/lib/studentView";

/**
 * "Student View" in every staff account menu, right above Profile: opens the
 * student screens to check courses and tests, with nothing stored
 * (lib/studentView.ts). A student never sees it.
 */
export default function StudentViewMenuItem({ className, onOpen }: {
  className?: string;
  /** Opens it somewhere else than its Dashboard (a course page: that course). */
  onOpen?: () => void;
}) {
  if (isStudentSession()) return null;
  return (
    <DropdownMenuItem
      onClick={() => (onOpen ? onOpen() : enterStudentView())}
      className={cn(
        "flex items-center gap-2.5 px-2.5 py-2 text-sm font-medium text-body rounded-chip hover:bg-row-hover transition-colors cursor-pointer",
        className,
      )}
    >
      <GraduationCap className="w-4 h-4 text-subtle" />
      Student View
    </DropdownMenuItem>
  );
}
