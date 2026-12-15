import { FlaskConical } from "lucide-react";

/** The "Trial" tag shown after a trial participant's name (lib/trialParticipants):
 *  the same amber pill the enrol page uses. They are listed on every page and
 *  left out of reports, exports and prints. */
export function TrialBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Trial participant: left out of reports, exports and prints"
      className={`inline-flex h-[18px] shrink-0 items-center gap-0.5 rounded-full border border-amber-300 bg-amber-100 px-1.5 text-[10px] font-semibold leading-none text-amber-800 ${className}`}
    >
      <FlaskConical className="h-3 w-3" aria-hidden="true" />
      Trial
    </span>
  );
}
