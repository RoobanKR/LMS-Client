'use client';

/* Feedback ▸ batches (level 1).
 *
 * One row per batch of the course, laid out like Client Management / the L&D
 * console's feedback list: overview tiles that double as filters, a toolbar
 * (search · refresh · Report · Add Feedback), a sortable table and a pager.
 * "Manage" (or a row click) opens that batch's own management view — the old
 * nested "View / Hide feedback" dropdown is gone. "Report" prints the listed
 * batches through the shared Print / Preview modal.
 *
 * The row's ⋮ menu (portalled, so the table never clips it) holds Manage,
 * Update and Delete. A batch with one form updates / deletes that form; one
 * with several lists them in a sub-menu (Delete adds "All N forms"). */

import { useEffect, useMemo, useState } from 'react';
import {
  FileText, Inbox, Layers, MessageSquare, MoreVertical, Pencil, Plus, Printer, RefreshCw, Search, Settings2, Trash2, Users, X,
} from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuPortal, DropdownMenuSeparator,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import DataTable, { type Column, type SortDir } from '@/app/lms/shared/listing/DataTable';
import TableFooter from '@/app/lms/shared/listing/TableFooter';
import { OverviewTiles, type OverviewTile } from '@/app/lms/shared/listing/OverviewTiles';
import { useAutoFitPageSize } from '@/app/lms/shared/listing/useAutoFitPageSize';
import type { Feedback } from '../types/feedback';
import { FORM_STATUS_META, filtersLine, formStatus, responsesOf, type BatchRow } from './feedbackListModel';

type TileKey = 'all' | 'live' | 'drafts' | 'empty';

const TILE_LABEL: Record<TileKey, string> = {
  all: 'Total batches',
  live: 'Collecting feedback',
  drafts: 'With drafts',
  empty: 'No forms yet',
};

// Same kebab trigger + menu look as one batch's forms table (FeedbackBatchView).
const ICON_BUTTON_CLASS =
  'w-8 h-8 rounded-lg border border-transparent bg-transparent text-subtle inline-flex items-center ' +
  'justify-center hover:text-heading hover:border-hairline hover:bg-row-hover ' +
  'data-[state=open]:bg-row-hover data-[state=open]:border-hairline data-[state=open]:text-heading ' +
  'transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30';
const ACTION_ITEM_CLASS = 'min-h-9 gap-3 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer [&_svg]:size-4 [&_svg]:stroke-[1.6]';
const FORM_ITEM_CLASS = 'min-h-8 gap-2 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer';
const MENU_CLASS = 'rounded-2xl border border-hairline bg-surface p-1.5 shadow-[0_12px_40px_-12px_rgba(15,23,42,0.25),0_2px_8px_rgba(15,23,42,0.06)]';

const formName = (f: Feedback) => f.feedbackTitle || 'Untitled';

const matchesTile = (r: BatchRow, tile: TileKey) =>
  tile === 'live' ? r.published > 0 : tile === 'drafts' ? r.drafts > 0 : tile === 'empty' ? r.forms.length === 0 : true;

export default function FeedbackBatchTable({ rows, loading, refreshing, onRefresh, onCreate, onManage, onEdit, onDelete, onReport }: {
  rows: BatchRow[];
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onCreate?: () => void;
  onManage: (row: BatchRow) => void;
  /** The row menu's Update — opens the form editor. Omitted = no Update item. */
  onEdit?: (form: Feedback) => void;
  /** The row menu's Delete — asks to delete these forms. Omitted = no Delete item. */
  onDelete?: (forms: Feedback[], row: BatchRow) => void;
  /** The listed batches (after every filter) and the "Filtered by" line. */
  onReport: (rows: BatchRow[], filtersText: string) => void;
}) {
  const [tile, setTile] = useState<TileKey>('all');
  const [search, setSearch] = useState('');
  // null = roster order.
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [page, setPage] = useState(1);
  const { cardRef, footerRef, pageSize, setManual } = useAutoFitPageSize();

  // Tile counts follow the search, not the tile itself, so a tile always
  // says how many rows clicking it would leave.
  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      r.label.toLowerCase().includes(q) ||
      r.forms.some((f) => (f.feedbackTitle || '').toLowerCase().includes(q) || (f.trainerName || '').toLowerCase().includes(q))
    );
  }, [rows, search]);

  const counts = useMemo(() => ({
    all: searched.length,
    live: searched.filter((r) => matchesTile(r, 'live')).length,
    drafts: searched.filter((r) => matchesTile(r, 'drafts')).length,
    empty: searched.filter((r) => matchesTile(r, 'empty')).length,
  }), [searched]);

  const filtered = useMemo(() => {
    const list = searched.filter((r) => matchesTile(r, tile));
    if (!sortKey) return list;
    const dir = sortDir === 'asc' ? 1 : -1;
    const num = (v: number | null) => (v == null ? -1 : v);
    const by = (a: BatchRow, b: BatchRow): number => {
      switch (sortKey) {
        case 'batch': return a.label.localeCompare(b.label, undefined, { numeric: true }) * dir;
        case 'students': return (num(a.students) - num(b.students)) * dir;
        case 'forms': return (a.forms.length - b.forms.length) * dir;
        case 'published': return (a.published - b.published) * dir;
        case 'responses': return (a.responses - b.responses) * dir;
        case 'rate': return (num(a.rate) - num(b.rate)) * dir;
        case 'avg': return (num(a.avg) - num(b.avg)) * dir;
        default: return 0;
      }
    };
    return [...list].sort(by);
  }, [searched, tile, sortKey, sortDir]);

  const hasActiveFilters = Boolean(search.trim() || tile !== 'all');
  const clearFilters = () => { setSearch(''); setTile('all'); };

  useEffect(() => { setPage(1); }, [search, tile, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };

  // Whole-course figures for the toolbar summary (not narrowed by filters).
  const totals = useMemo(() => {
    // A legacy form without a stored batch can sit under several of its
    // trainer's batches — count each form once.
    const forms = new Map(rows.flatMap((r) => r.forms.map((f) => [f._id, f] as const)));
    let published = 0;
    let responses = 0;
    forms.forEach((f) => {
      if (formStatus(f) === 'published') published += 1;
      responses += responsesOf(f);
    });
    return { forms: forms.size, published, responses };
  }, [rows]);

  const report = () => {
    const q = search.trim();
    onReport(filtered, filtersLine([
      tile !== 'all' ? `Showing: ${TILE_LABEL[tile]}` : '',
      q ? `Search: "${q}"` : '',
    ].filter(Boolean)));
  };

  const columns: Column<BatchRow>[] = [
    {
      key: 'num', label: '#',
      className: 'w-[5%] pl-4 pr-2 text-left text-xs text-faint tabular-nums align-middle whitespace-nowrap',
      skeletonWidth: '20px',
      render: (_r, i) => (currentPage - 1) * pageSize + i + 1,
    },
    {
      key: 'batch', label: 'Batch', sortKey: 'batch',
      className: 'w-[27%] px-3 text-left align-middle',
      skeletonWidth: '70%',
      render: (r) => (
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-info-50 px-2.5 py-0.5 text-[11px] font-semibold text-info-700" title={r.label}>
          <Users className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{r.label}</span>
        </span>
      ),
    },
    {
      key: 'students', label: 'Students', sortKey: 'students',
      className: 'w-[10%] px-3 text-left align-middle tabular-nums',
      render: (r) => (r.students == null ? <span className="text-faint">—</span> : <span className="text-body">{r.students}</span>),
    },
    {
      key: 'forms', label: 'Feedback Forms', sortKey: 'forms',
      className: 'w-[11%] px-3 text-left align-middle tabular-nums whitespace-nowrap',
      render: (r) => (
        <span className="text-body">
          {r.forms.length}
          <span className="ml-1 text-[11px] text-faint">{r.forms.length === 1 ? 'form' : 'forms'}</span>
        </span>
      ),
    },
    {
      key: 'published', label: 'Published', sortKey: 'published',
      className: 'w-[10%] px-3 text-left align-middle tabular-nums',
      render: (r) => <span className="font-medium text-success-700">{r.published}</span>,
    },
    {
      key: 'responses', label: 'Responses', sortKey: 'responses',
      className: 'w-[10%] px-3 text-left align-middle tabular-nums',
      render: (r) => <span className={r.responses ? 'text-body' : 'text-faint'}>{r.responses}</span>,
    },
    {
      key: 'rate', label: 'Response Rate', sortKey: 'rate',
      className: 'w-[11%] px-3 text-left align-middle tabular-nums',
      render: (r) => (r.rate == null
        ? <span className="text-faint">—</span>
        : <span className="text-body" title="Responses across published forms ÷ (students × published forms)">{r.rate}%</span>),
    },
    {
      key: 'avg', label: 'Avg Rating', sortKey: 'avg',
      className: 'w-[9%] px-3 text-left align-middle tabular-nums whitespace-nowrap',
      render: (r) => (r.avg == null ? <span className="text-faint">—</span> : <span className="font-medium text-amber-700 dark:text-amber-400">★ {r.avg.toFixed(1)}</span>),
    },
    {
      key: 'action', label: 'Action',
      className: 'no-print w-[7%] pl-2 pr-4 text-right align-middle whitespace-nowrap',
      skeletonWidth: '32px',
      render: (r) => {
        const forms = r.forms;
        const only = forms.length === 1 ? forms[0] : null;
        const many = forms.length > 1;
        const noForms = (
          <span className="ml-auto text-[10px] font-normal text-faint">No forms</span>
        );
        // One sub-menu row per form: its title and status.
        const formItems = (pick: (f: Feedback) => void, destructive?: boolean) =>
          forms.map((f) => (
            <DropdownMenuItem
              key={f._id}
              variant={destructive ? 'destructive' : 'default'}
              onSelect={() => pick(f)}
              className={FORM_ITEM_CLASS}
            >
              <span className="min-w-0 flex-1 truncate" title={formName(f)}>{formName(f)}</span>
              <span className="shrink-0 text-[10px] font-normal text-faint">{FORM_STATUS_META[formStatus(f)].label}</span>
            </DropdownMenuItem>
          ));
        const subLabel = (text: string) => (
          <DropdownMenuLabel className="px-3 pb-1.5 pt-1.5 text-[10px] font-semibold uppercase tracking-wide text-faint">{text}</DropdownMenuLabel>
        );
        return (
          // The menu portals, but React still bubbles its clicks and keys
          // through here — keep them off the row (a row click opens Manage).
          <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" title="Actions" aria-label={`Actions for ${r.label}`} className={ICON_BUTTON_CLASS}>
                  <MoreVertical size={14} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={4} collisionPadding={8} className={`w-52 ${MENU_CLASS}`}>
                <DropdownMenuItem onSelect={() => onManage(r)} className={ACTION_ITEM_CLASS}>
                  <Settings2 /> Manage
                </DropdownMenuItem>

                {onEdit && (many ? (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger className={ACTION_ITEM_CLASS}>
                      <Pencil /> Update
                      <span className="ml-auto text-[10px] font-normal tabular-nums text-faint">{forms.length}</span>
                    </DropdownMenuSubTrigger>
                    <DropdownMenuPortal>
                      <DropdownMenuSubContent sideOffset={6} collisionPadding={8} className={`w-64 ${MENU_CLASS}`}>
                        {subLabel('Pick the form to update')}
                        {formItems(onEdit)}
                      </DropdownMenuSubContent>
                    </DropdownMenuPortal>
                  </DropdownMenuSub>
                ) : (
                  <DropdownMenuItem disabled={!only} onSelect={() => { if (only) onEdit(only); }} className={ACTION_ITEM_CLASS}>
                    <Pencil /> Update {!only && noForms}
                  </DropdownMenuItem>
                ))}

                {onDelete && (
                  <>
                    <DropdownMenuSeparator className="mx-1 my-1.5" />
                    {many ? (
                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger className={`${ACTION_ITEM_CLASS} text-danger-700 focus:bg-danger-50 focus:text-danger-700 data-[state=open]:bg-danger-50 data-[state=open]:text-danger-700 [&_svg]:!text-danger-700`}>
                          <Trash2 /> Delete
                          <span className="ml-auto text-[10px] font-normal tabular-nums">{forms.length}</span>
                        </DropdownMenuSubTrigger>
                        <DropdownMenuPortal>
                          <DropdownMenuSubContent sideOffset={6} collisionPadding={8} className={`w-64 ${MENU_CLASS}`}>
                            {subLabel('Pick the form to delete')}
                            {formItems((f) => onDelete([f], r), true)}
                            <DropdownMenuSeparator className="mx-1 my-1.5" />
                            <DropdownMenuItem variant="destructive" onSelect={() => onDelete(forms, r)} className={ACTION_ITEM_CLASS}>
                              <Trash2 /> All {forms.length} forms
                            </DropdownMenuItem>
                          </DropdownMenuSubContent>
                        </DropdownMenuPortal>
                      </DropdownMenuSub>
                    ) : (
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={!only}
                        onSelect={() => { if (only) onDelete([only], r); }}
                        className={ACTION_ITEM_CLASS}
                      >
                        <Trash2 /> Delete {!only && noForms}
                      </DropdownMenuItem>
                    )}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  const tiles: OverviewTile<TileKey>[] = [
    { key: 'all', label: TILE_LABEL.all, value: loading ? undefined : counts.all, icon: Layers, chip: 'bg-brand-wash text-brand-strong', tint: '#fff4e9', tintOn: '#ffe7d2', ring: '#c2540f' },
    { key: 'live', label: TILE_LABEL.live, value: loading ? undefined : counts.live, icon: MessageSquare, chip: 'bg-emerald-50 text-emerald-600', tint: '#e6f7f0', tintOn: '#d0efe2', ring: '#059669' },
    { key: 'drafts', label: TILE_LABEL.drafts, value: loading ? undefined : counts.drafts, icon: FileText, chip: 'bg-amber-50 text-amber-600', tint: '#fff7e6', tintOn: '#feeccb', ring: '#d97706' },
    { key: 'empty', label: TILE_LABEL.empty, value: loading ? undefined : counts.empty, icon: Inbox, chip: 'bg-ink-100 text-subtle', tint: '#f3f4f6', tintOn: '#e5e7eb', ring: '#6b7280' },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <OverviewTiles tiles={tiles} active={tile} allKey="all" onSelect={setTile} ariaLabel="Batch overview — filter the batches" />

      {/* ── Toolbar: Search · summary · Refresh · Report · Add Feedback ── */}
      <div className="no-print mt-3 flex min-w-0 shrink-0 flex-wrap items-center gap-2">
        <div className="relative min-w-0 basis-full sm:flex-1 sm:basis-[200px] sm:max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search batch, form or trainer…"
            aria-label="Search batches"
            className="h-8 w-full rounded-control border border-hairline-strong bg-surface pl-8 pr-8 text-xs text-body transition-colors duration-150 placeholder:text-faint focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
          />
          {search && (
            <button type="button" aria-label="Clear search" onClick={() => setSearch('')} className="absolute right-2 top-1/2 inline-flex size-5 -translate-y-1/2 items-center justify-center rounded-chip text-faint hover:bg-ink-100 hover:text-heading">
              <X size={12} />
            </button>
          )}
        </div>

        {hasActiveFilters && (
          <span role="status" title={`${filtered.length} of ${rows.length} batches match the current filters`} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-brand-500/30 bg-brand-wash px-2.5 text-xs font-semibold text-brand-strong">
            <span className="tabular-nums">{filtered.length.toLocaleString()}</span>
            <span className="font-medium opacity-80">of {rows.length.toLocaleString()}</span>
          </span>
        )}
        {hasActiveFilters && (
          <button type="button" onClick={clearFilters} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-control px-2 text-xs font-medium text-subtle hover:bg-row-hover hover:text-heading">
            <X className="size-3.5" /> Clear all
          </button>
        )}

        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
          {!loading && (
            <span className="hidden text-xs text-subtle md:inline">
              <span className="font-semibold tabular-nums text-heading">{totals.forms}</span> forms
              <span className="text-faint"> · </span>
              <span className="font-semibold tabular-nums text-success-700">{totals.published}</span> published
              <span className="text-faint"> · </span>
              <span className="font-semibold tabular-nums text-heading">{totals.responses}</span> responses
            </span>
          )}
          <button
            type="button"
            onClick={onRefresh}
            title="Refresh"
            aria-label="Refresh"
            className="inline-flex size-8 items-center justify-center rounded-control border border-hairline-strong bg-surface text-subtle transition-colors hover:bg-row-hover hover:text-heading"
          >
            <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={report}
            disabled={!filtered.length}
            title="Print the listed batches — pick columns, preview, print or export"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control border border-brand-300 bg-surface px-2.5 text-xs font-semibold text-brand-strong transition-colors hover:border-brand-400 hover:bg-brand-wash disabled:cursor-not-allowed disabled:border-hairline-strong disabled:text-faint"
          >
            <Printer className="size-3.5" /> Report
          </button>
          {onCreate && (
            <button
              type="button"
              onClick={onCreate}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-control bg-brand-strong px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-800"
            >
              <Plus className="size-3.5" /> Add Feedback
            </button>
          )}
        </div>
      </div>

      {/* ── Table ── */}
      <div ref={cardRef} aria-busy={loading} className="mt-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-xs">
        <div className="flex min-h-0 flex-1 flex-col overflow-x-auto">
          <DataTable
            rows={pageRows}
            columns={columns}
            rowKey={(r) => r.key}
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={handleSort}
            isLoading={loading}
            isFiltered={hasActiveFilters}
            fixedLayout
            fillHeight
            onRowClick={onManage}
            emptyTitle={hasActiveFilters ? 'No batches match' : 'No batches yet'}
            emptyHint={hasActiveFilters
              ? 'Try widening or clearing the filters to see more.'
              : "Add batches to this course's enrollment, or create a feedback form."}
            emptyAction={hasActiveFilters ? 'Clear filters' : undefined}
            onEmptyAction={hasActiveFilters ? clearFilters : undefined}
          />
        </div>
        <div ref={footerRef} className="no-print min-h-11 border-t border-hairline">
          <TableFooter
            from={filtered.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}
            to={Math.min(currentPage * pageSize, filtered.length)}
            total={filtered.length}
            pageSize={pageSize}
            onPageSize={(n) => { setManual(n); setPage(1); }}
            currentPage={currentPage}
            totalPages={totalPages}
            onPage={setPage}
            isLoading={loading}
          />
        </div>
      </div>
    </div>
  );
}
