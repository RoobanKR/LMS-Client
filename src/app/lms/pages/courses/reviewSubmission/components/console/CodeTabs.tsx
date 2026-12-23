"use client";

import { cn } from "@/lib/utils";
import type { CodeTabId } from "./types";

export const CODE_TABS: { id: CodeTabId; label: string }[] = [
  { id: "editor", label: "Student Answer" },
  { id: "problem", label: "Problem Statement" },
  { id: "testcases", label: "Test Cases" },
  { id: "solution", label: "Solution" },
];

interface CodeTabsProps {
  active: CodeTabId;
  onChange: (tab: CodeTabId) => void;
  /** Which tabs, and their labels. Default: the trainer's four. */
  tabs?: { id: CodeTabId; label: string }[];
}

export default function CodeTabs({ active, onChange, tabs = CODE_TABS }: CodeTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Submission views"
      className="flex h-[42px] flex-none items-center gap-5 overflow-x-auto border-b border-[#E7EEF8] px-3 [scrollbar-width:none] sm:gap-9 sm:overflow-visible sm:px-4"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative flex h-full items-center text-[13.5px] transition-colors max-sm:shrink-0 max-sm:whitespace-nowrap",
              isActive
                ? "font-semibold text-[#0667F9]"
                : "font-medium text-[#66789C] hover:text-[#39496B]",
            )}
          >
            {tab.label}
            {isActive && (
              <span
                className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[#0667F9]"
                aria-hidden
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
