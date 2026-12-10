"use client";
import React, { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { ChevronUp, ChevronDown, ChevronsUpDown } from "lucide-react";
import { StatusPill } from "../../../shared/ui";
import { UserAvatar } from "./UserAvatar";
import { roleTone } from "./permissions";
import { User } from "./types";

// The User Management data grid — purpose-built for this page (not the shared
// DataTable) so the header can stick and the body can fill the viewport and
// scroll on its own. It owns NO data or business logic: selection, sorting,
// status toggles and row actions all arrive as props from page.tsx.
//
// Its METRICS are deliberately DataTable's, so this directory and the Client
// Management listing read as the same table on two routes: 32px header, 44px
// row, 24px avatar, 12px cell text, one line per row — the whole set taken
// down one uniform notch so the grid at 100 % browser zoom reads the way the
// old one did at 90 %. Scale the WHOLE set together if you touch it (and the
// shared DataTable with it): a shorter row still carrying 16px text just
// crowds — the ratio is what keeps it legible.
//
// Email used to sit under the name in a
// two-line cell, which cost 16px of row height on every row and left the
// address in a different place than every other listing puts it — it is now
// its own column, exactly as in Client Management.

type SortDir = "asc" | "desc";

interface UsersTableProps {
  users: User[];
  isLoading: boolean;
  skeletonRows: number;
  sortKey: string;
  sortDir: SortDir;
  onSort: (key: string) => void;
  selectedIds: string[];
  onToggleOne: (id: string) => void;
  /** Header checkbox = Select all: every user matching the search and
   *  filters (all pages), not just the rows on screen. */
  allSelected: boolean;
  someSelected: boolean;
  onToggleAll: () => void;
  /** The checkbox's label and tooltip, e.g. "Select all 199 users". */
  selectAllLabel?: string;
  /** True while the full list is being read. */
  selectAllBusy?: boolean;
  renderStatus: (user: User) => React.ReactNode;
  renderActions: (user: User) => React.ReactNode;
  emptyState: React.ReactNode;
  // When false, the Actions column (both header and every row cell) is not
  // rendered at all — used when the signed-in admin holds no row-level action
  // permissions, so an empty column doesn't sit there taking width.
  showActionsColumn?: boolean;
}

// Per-column widths. The table renders with `table-layout: fixed`, so these
// widths ARE the layout: cells clip and ellipsize instead of stretching, which
// is what keeps every row exactly one line tall and the table inside its
// container (no horizontal scrollbar) — the Client Management arrangement.
//
// Every column is a percentage and they sum to exactly 100, so the table
// fills its container edge-to-edge with no horizontal scrollbar. Size each
// column to its widest CONTENT *and its header label* — under fixed layout +
// the wrapper's overflow-hidden there is no reflow to save a column that is
// too narrow, the text is simply cut off.
const COL = {
  check: "w-[4%] pl-4 sm:pl-5 pr-0 text-left",
  user: "w-[20%] px-3 text-left",
  // Email was hoarding space that Phone and Actions needed.
  email: "w-[21%] px-3 text-left",
  // Phone bumped up so 10-digit numbers stop hugging the column's left edge.
  phone: "w-[11%] px-3 text-left hidden lg:table-cell",
  // Role holds a fixed pill; the longest label ("Super Administrator")
  // fits inside ~150 px, so 12 % is enough on typical viewports.
  role: "w-[11%] px-3 text-left",
  // "26 Oct 2026, 3:30 pm" — or "Not yet" for an account never signed in.
  firstLogin: "w-[13%] px-3 text-left whitespace-nowrap hidden md:table-cell",
  status: "w-[12%] px-3 text-right whitespace-nowrap",
  // 8 % keeps the 28 px kebab safely inside the list — under 6 % the
  // browser was expanding this column past its declared width to fit
  // the button + right gutter, spilling past the container edge.
  actions: "w-[8%] pl-2 pr-4 sm:pr-5 text-right",
};

const HEAD_CELL =
  "h-8 text-[10px] font-semibold uppercase tracking-wider text-subtle align-middle bg-canvas border-b border-hairline whitespace-nowrap";
// h-11 (44px) + text-[12px] — matches the shared DataTable and the Course
// Setup list rhythm. No first-column emphasis (uniform text-body across
// every cell) so the four admin lists read as one system.
const BODY_CELL = "h-11 align-middle text-[12px] text-body";
// Skeleton bar, matching DataTable's.
const BAR = "h-2.5 rounded bg-ink-100 animate-pulse";

// "26 Oct 2026, 3:30 pm" in the viewer's time zone.
export const formatFirstLogin = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

function SortButton({
  label,
  columnKey,
  active,
  dir,
  onSort,
}: {
  label: string;
  columnKey: string;
  active: boolean;
  dir: SortDir;
  onSort: (key: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSort(columnKey)}
      className="inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-heading transition-colors duration-150"
    >
      {label}
      {active ? (
        dir === "asc" ? (
          <ChevronUp size={12} className="text-brand" />
        ) : (
          <ChevronDown size={12} className="text-brand" />
        )
      ) : (
        <ChevronsUpDown size={12} className="text-line-muted" />
      )}
    </button>
  );
}

export function UsersTable({
  users,
  isLoading,
  skeletonRows,
  sortKey,
  sortDir,
  onSort,
  selectedIds,
  onToggleOne,
  allSelected,
  someSelected,
  onToggleAll,
  selectAllLabel = "Select all users",
  selectAllBusy = false,
  renderStatus,
  renderActions,
  emptyState,
  showActionsColumn = true,
}: UsersTableProps) {
  const headerCheckboxRef = useRef<HTMLInputElement>(null);

  // Native checkboxes can't express "some but not all" declaratively.
  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = someSelected && !allSelected;
    }
  }, [someSelected, allSelected]);

  // checkbox + user + email + phone + role + first login + status (+ actions when shown)
  const COL_SPAN = 7 + (showActionsColumn ? 1 : 0);

  return (
    <div
      // flex-1 min-h-0 absorbs the vertical space between the toolbar and the
      // pagination footer.
      //
      // overflow-y-auto, NOT overflow-hidden: the page size is a fixed 10 now
      // rather than auto-fitted to this element's height, so on a short
      // viewport the last rows no longer fit. Hidden would drop them with no
      // scrollbar and no other clue — the user would just see 7 of 10 rows and
      // a footer claiming 10. The sticky header stays pinned inside the scroll
      // container. overflow-x stays clipped: table-layout is fixed at 100 %
      // width, so there is nothing to scroll sideways to.
      className="flex-1 min-h-0 overflow-y-auto overflow-x-auto lg:overflow-x-hidden"
    >
      <table className="w-full min-w-[720px] lg:min-w-0 border-collapse" style={{ tableLayout: "fixed" }}>
        <thead className="sticky top-0 z-sticky">
          <tr>
            <th className={`${HEAD_CELL} ${COL.check}`}>
              <input
                ref={headerCheckboxRef}
                type="checkbox"
                aria-label={selectAllLabel}
                title={selectAllLabel}
                checked={allSelected}
                onChange={onToggleAll}
                disabled={isLoading || selectAllBusy || users.length === 0}
                className="size-[14px] rounded border-hairline-strong accent-brand cursor-pointer align-middle disabled:opacity-40"
              />
            </th>
            <th className={`${HEAD_CELL} ${COL.user}`}>
              <SortButton label="User" columnKey="name" active={sortKey === "name"} dir={sortDir} onSort={onSort} />
            </th>
            {/* Not sortable — the directory endpoint sorts on name, phone, role
                and status only, and Client Management's Email column is
                likewise a read-only column. */}
            <th className={`${HEAD_CELL} ${COL.email}`}>Email</th>
            <th className={`${HEAD_CELL} ${COL.phone}`}>
              <SortButton label="Phone" columnKey="phone" active={sortKey === "phone"} dir={sortDir} onSort={onSort} />
            </th>
            <th className={`${HEAD_CELL} ${COL.role}`}>
              <SortButton label="Role" columnKey="role" active={sortKey === "role"} dir={sortDir} onSort={onSort} />
            </th>
            <th className={`${HEAD_CELL} ${COL.firstLogin}`}>
              <SortButton label="First Login" columnKey="firstLogin" active={sortKey === "firstLogin"} dir={sortDir} onSort={onSort} />
            </th>
            <th className={`${HEAD_CELL} ${COL.status}`}>
              <SortButton label="Status" columnKey="status" active={sortKey === "status"} dir={sortDir} onSort={onSort} />
            </th>
            {showActionsColumn && (
              <th className={`${HEAD_CELL} ${COL.actions}`}>Actions</th>
            )}
          </tr>
        </thead>

        <tbody>
          {isLoading ? (
            Array.from({ length: Math.max(6, Math.min(skeletonRows, 14)) }).map((_, i) => (
              <tr key={i} className="border-b border-hairline">
                <td className={`${COL.check} ${BODY_CELL}`}>
                  <div className="size-[14px] rounded bg-ink-100 animate-pulse" style={{ animationDelay: `${i * 55}ms` }} />
                </td>
                <td className={`${COL.user} ${BODY_CELL}`}>
                  <div className="flex items-center gap-2">
                    <div className="size-6 rounded-full bg-ink-100 animate-pulse flex-shrink-0" style={{ animationDelay: `${i * 55}ms` }} />
                    <div className={`${BAR} w-[70%]`} style={{ animationDelay: `${i * 55}ms` }} />
                  </div>
                </td>
                <td className={`${COL.email} ${BODY_CELL}`}>
                  <div className={`${BAR} w-[85%]`} style={{ animationDelay: `${i * 55}ms` }} />
                </td>
                <td className={`${COL.phone} ${BODY_CELL}`}>
                  <div className={`${BAR} w-[70%]`} style={{ animationDelay: `${i * 55}ms` }} />
                </td>
                <td className={`${COL.role} ${BODY_CELL}`}>
                  <div className="h-[22px] w-[80%] rounded-full bg-ink-100 animate-pulse" style={{ animationDelay: `${i * 55}ms` }} />
                </td>
                <td className={`${COL.firstLogin} ${BODY_CELL}`}>
                  <div className={`${BAR} w-[80%]`} style={{ animationDelay: `${i * 55}ms` }} />
                </td>
                <td className={`${COL.status} ${BODY_CELL}`}>
                  <div className="ml-auto h-[22px] w-[75%] rounded-full bg-ink-100 animate-pulse" style={{ animationDelay: `${i * 55}ms` }} />
                </td>
                {showActionsColumn && (
                  <td className={`${COL.actions} ${BODY_CELL}`}>
                    <div className="ml-auto size-[14px] rounded bg-ink-100 animate-pulse" style={{ animationDelay: `${i * 55}ms` }} />
                  </td>
                )}
              </tr>
            ))
          ) : users.length === 0 ? (
            <tr>
              <td colSpan={COL_SPAN} className="py-12">
                {emptyState}
              </td>
            </tr>
          ) : (
            users.map((user, i) => {
              const isSelected = selectedIds.includes(user.id);
              const fullName = `${user.firstName} ${user.lastName}`.trim();
              return (
                <motion.tr
                  key={user.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.16, delay: Math.min(i, 10) * 0.02 }}
                  className={`group border-b border-hairline last:border-0 transition-colors duration-150 ${
                    isSelected ? "bg-brand-wash/50 hover:bg-brand-wash" : "hover:bg-row-hover"
                  }`}
                >
                  <td className={`${COL.check} ${BODY_CELL}`}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${fullName}`}
                      checked={isSelected}
                      onChange={() => onToggleOne(user.id)}
                      className="size-[14px] rounded border-hairline-strong accent-brand cursor-pointer align-middle"
                    />
                  </td>
                  <td className={`${COL.user} ${BODY_CELL}`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <UserAvatar name={user.firstName} src={user.profile} size="xs" />
                      {/* Long values ellipsize with the full value in the
                          tooltip, rather than stretching the row. */}
                      <span className="truncate" title={fullName}>{fullName}</span>
                    </div>
                  </td>
                  <td className={`${COL.email} ${BODY_CELL}`}>
                    <span className="text-subtle truncate block" title={user.email || undefined}>
                      {user.email || "—"}
                    </span>
                  </td>
                  <td className={`${COL.phone} ${BODY_CELL}`}>
                    <span className="tabular-nums truncate block">{user.phone || "—"}</span>
                  </td>
                  <td className={`${COL.role} ${BODY_CELL}`}>
                    {/* max-w-full + an inner truncate: the pill is a fixed-height
                        capsule, so a long role must clip INSIDE it — wrapping
                        would break out of it vertically and cost the row its
                        44px. The ellipsis has to live on a text element; a flex
                        container clips without the "…". */}
                    <StatusPill tone={roleTone(user.role)} className="max-w-full h-[22px] px-2 text-[11px]">
                      <span className="truncate" title={user.role}>{user.role}</span>
                    </StatusPill>
                  </td>
                  <td className={`${COL.firstLogin} ${BODY_CELL}`}>
                    {user.firstLoginAt
                      ? <span className="tabular-nums">{formatFirstLogin(user.firstLoginAt)}</span>
                      : <span className="text-faint">Not yet</span>}
                  </td>
                  <td className={`${COL.status} ${BODY_CELL}`}>{renderStatus(user)}</td>
                  {showActionsColumn && (
                    <td className={`${COL.actions} ${BODY_CELL}`}>
                      <div className="flex justify-end">{renderActions(user)}</div>
                    </td>
                  )}
                </motion.tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

export default UsersTable;
