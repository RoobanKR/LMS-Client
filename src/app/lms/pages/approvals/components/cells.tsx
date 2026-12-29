import type { ReactNode } from "react";
import { ClientAvatar } from "@/app/lms/pages/servicemapping/components/workspaceShared";
import { fmtDate, fmtTime } from "./approvalShared";

/** A value with a smaller line under it. Both cut off with the full text on hover. */
export function TwoLines({ top, under, children }: { top: string; under: string; children?: ReactNode }) {
    return (
        <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
                <span className="block truncate font-medium text-heading" title={top}>{top}</span>
                {children}
            </div>
            <span className="block truncate text-2xs text-subtle" title={under}>{under}</span>
        </div>
    );
}

/** The day, with the time under it. */
export function DateCell({ at }: { at?: string | null }) {
    const time = fmtTime(at ?? undefined);
    return (
        <div className="tabular-nums">
            <span className="block">{fmtDate(at ?? undefined)}</span>
            {time && <span className="block text-2xs text-subtle">{time}</span>}
        </div>
    );
}

/** The course, with the client it is for under it. */
export function CourseCell({ course, client, logo }: { course?: string; client?: string; logo?: string }) {
    return (
        <div className="flex min-w-0 items-center gap-2">
            <ClientAvatar name={client || "—"} size="sm" logoUrl={logo || undefined} />
            <TwoLines top={course || "—"} under={client || "—"} />
        </div>
    );
}
