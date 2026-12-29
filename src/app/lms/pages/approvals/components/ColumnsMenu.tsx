"use client";

import { useMemo, useSyncExternalStore } from "react";
import { Columns3 } from "lucide-react";
import type { Column } from "@/app/lms/shared/listing/DataTable";
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** `show`: always there, there until it is turned off, or only when picked. */
export type PickableColumn<T> = Column<T> & { show: "always" | "default" | "extra" };

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** The columns to draw, and the menu to pick them. The pick is remembered in this browser. */
export function useColumnPick<T>(table: string, columns: PickableColumn<T>[]) {
    const storageKey = `lms.approvals.columns.${table}`;
    const saved = useSyncExternalStore(
        subscribe,
        () => { try { return localStorage.getItem(storageKey); } catch { return null; } },
        () => null,
    );
    const picked = useMemo(() => (saved === null ? null : new Set(saved.split(","))), [saved]);
    const isOn = (c: PickableColumn<T>) => c.show === "always" || (picked ? picked.has(c.key) : c.show === "default");
    const store = (value: string | null) => {
        try {
            if (value === null) localStorage.removeItem(storageKey);
            else localStorage.setItem(storageKey, value);
        } catch { /* storage is off: the default columns stay */ }
        listeners.forEach((fn) => fn());
    };
    const toggle = (key: string) => store(
        columns.filter((c) => c.show !== "always" && (c.key === key ? !isOn(c) : isOn(c))).map((c) => c.key).join(","),
    );

    const menu = (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button type="button" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-3 text-xs font-medium text-body hover:bg-row-hover focus:outline-none focus:ring-2 focus:ring-brand/15">
                    <Columns3 size={14} /> Columns
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={6} collisionPadding={8} className="w-56 rounded-xl border border-hairline bg-surface p-1.5">
                <DropdownMenuLabel className="px-3 py-1.5 text-xs font-medium text-subtle">Show in the table</DropdownMenuLabel>
                {columns.filter((c) => c.show !== "always").map((c) => (
                    <label key={c.key} className="flex min-h-8 cursor-pointer select-none items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-medium text-body hover:bg-row-hover">
                        <input type="checkbox" checked={isOn(c)} onChange={() => toggle(c.key)} className="size-3.5 shrink-0 cursor-pointer accent-brand-strong" />
                        {c.label}
                    </label>
                ))}
                {picked && (
                    <button type="button" onClick={() => store(null)} className="mt-1 w-full rounded-lg border-t border-hairline px-3 py-2 text-left text-xs font-medium text-brand-strong hover:bg-brand-wash">
                        Back to the usual columns
                    </button>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
    return { shown: columns.filter(isOn), menu };
}
