"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  EyeOff,
  FileSpreadsheet,
  FileText,
  GripVertical,
  LayoutList,
  MoreHorizontal,
  RotateCcw,
  Rows3,
  Search,
  Settings2,
  SlidersHorizontal,
  Table2,
  X,
} from "lucide-react";
import { cn, normalize } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox, SearchInput, Switch } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import { Drawer, MenuItem, MenuLabel, MenuSeparator, Popover } from "@/components/ui/overlay";
import { EmptyState, Skeleton, Spinner } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { useLocalStorage, useDebounced } from "@/hooks/use-local-storage";
import { useOptionalUser } from "@/components/shell/app-shell";
import { applyAll, fmtExport } from "./logic";
import { AddFilter, FilterChip, newRule } from "./filters";
import type { Column, FilterRule, SortRule, ViewState } from "./types";

export type { Column, FilterRule } from "./types";

export interface DataTableProps<T> {
  /** Identifiant unique : sert à mémoriser la vue (colonnes, ordre, taille de page…). */
  id: string;
  data: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  loading?: boolean;
  searchPlaceholder?: string;
  /** Actions à droite de la barre d'outils (ex. "Ajouter"). */
  toolbar?: ReactNode;
  /** Actions groupées sur la sélection. */
  batchActions?: (selected: T[], clear: () => void) => ReactNode;
  rowActions?: (row: T) => ReactNode;
  onRowClick?: (row: T) => void;
  renderExpanded?: (row: T) => ReactNode;
  /** Colonnes proposées comme filtres rapides (chips). */
  quickFilters?: string[];
  initialFilters?: FilterRule[];
  defaultSort?: SortRule[];
  exportName?: string;
  emptyTitle?: string;
  emptyDescription?: ReactNode;
  emptyIcon?: ReactNode;
  selectable?: boolean;
  rowClassName?: (row: T) => string | undefined;
  maxHeight?: string;
  pageSizes?: number[];
  defaultPageSize?: number;
  listItem?: (row: T) => ReactNode;
  onFilteredChange?: (rows: T[]) => void;
  /** Contenu inséré entre la barre d'outils et le tableau. */
  header?: ReactNode;
  /** Recherche pré-remplie (ex. depuis la recherche globale). */
  initialSearch?: string;
  /**
   * Vue simplifiée : pas de recherche, filtres, colonnes à masquer, personnalisation, export ni sélection ;
   * liste toujours sur téléphone. Activée par défaut pour les étudiants.
   */
  simple?: boolean;
}

export function DataTable<T>(props: DataTableProps<T>) {
  const {
    id,
    data,
    columns,
    rowKey,
    loading,
    toolbar,
    batchActions,
    rowActions,
    onRowClick,
    renderExpanded,
    quickFilters = [],
    exportName = "export",
    selectable: selectableProp = true,
    pageSizes = [10, 25, 50, 100, 250],
    defaultPageSize = 25,
  } = props;
  const toast = useToast();
  const me = useOptionalUser();
  // Étudiants : interface la plus simple possible
  const simple = props.simple ?? me?.role === "student";
  const selectable = selectableProp && !simple;
  const rows = useMemo(() => data ?? [], [data]);

  /* ───── Vue persistée ───── */
  const defaults: ViewState = useMemo(
    () => ({
      order: columns.map((c) => c.id),
      hidden: columns.filter((c) => c.hidden).map((c) => c.id),
      widths: {},
      pageSize: defaultPageSize,
      density: "comfortable",
      view: "table",
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columns.map((c) => c.id).join("|"), defaultPageSize]
  );
  const [view, setView] = useLocalStorage<ViewState>(`dt:${id}:v2`, defaults);
  // Sur mobile : vue « Liste » par défaut (choix mémorisé séparément du bureau)
  const isMobile = useIsMobile();
  const [mobileView, setMobileView] = useLocalStorage<"table" | "list">(`dt:${id}:mv`, "list");
  const layout = isMobile ? (simple ? "list" : mobileView) : simple ? "table" : view.view;
  const setLayout = (v: "table" | "list") => (isMobile ? setMobileView(v) : setView((s) => ({ ...s, view: v })));
  // Réconcilie les colonnes ajoutées/supprimées depuis la dernière visite
  const order = useMemo(() => {
    const known = view.order.filter((k) => columns.some((c) => c.id === k));
    const missing = columns.map((c) => c.id).filter((k) => !known.includes(k));
    return [...known, ...missing];
  }, [view.order, columns]);
  const colById = useMemo(() => new Map(columns.map((c) => [c.id, c])), [columns]);
  const visible = order.map((k) => colById.get(k)!).filter((c) => c && !view.hidden.includes(c.id));

  /* ───── Recherche, filtres, tri ───── */
  const [search, setSearch] = useState(props.initialSearch ?? "");
  const [searchOpen, setSearchOpen] = useState(false);
  const q = useDebounced(search, 150);
  const [filters, setFilters] = useState<FilterRule[]>(props.initialFilters ?? []);
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const [sort, setSort] = useState<SortRule[]>(props.defaultSort ?? []);
  const filtered = useMemo(() => applyAll(rows, columns, q, filters, sort), [rows, columns, q, filters, sort]);

  const onFilteredChange = props.onFilteredChange;
  useEffect(() => {
    onFilteredChange?.(filtered);
  }, [filtered, onFilteredChange]);

  /* ───── Pagination ───── */
  const [page, setPage] = useState(0);
  const pageSize = view.pageSize || defaultPageSize;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => {
    if (page > pages - 1) setPage(0);
  }, [pages, page]);
  useEffect(() => setPage(0), [q, filters]);
  const pageRows = filtered.slice(page * pageSize, page * pageSize + pageSize);

  /* ───── Sélection ───── */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const lastClicked = useRef<number | null>(null);
  const rowKeys = useMemo(() => new Set(rows.map(rowKey)), [rows, rowKey]);
  useEffect(() => {
    // Retire de la sélection les lignes qui n'existent plus
    setSelected((s) => {
      const n = new Set([...s].filter((k) => rowKeys.has(k)));
      return n.size === s.size ? s : n;
    });
  }, [rowKeys]);
  const pageKeys = pageRows.map(rowKey);
  const allPageSelected = pageKeys.length > 0 && pageKeys.every((k) => selected.has(k));
  const somePageSelected = pageKeys.some((k) => selected.has(k));
  const selectedRows = useMemo(() => rows.filter((r) => selected.has(rowKey(r))), [rows, selected, rowKey]);
  const clear = useCallback(() => setSelected(new Set()), []);

  const toggleRow = (idx: number, shift: boolean) => {
    const key = pageKeys[idx];
    setSelected((s) => {
      const n = new Set(s);
      if (shift && lastClicked.current !== null) {
        const [a, b] = [lastClicked.current, idx].sort((x, y) => x - y);
        const on = !s.has(key);
        for (let i = a; i <= b; i++) on ? n.add(pageKeys[i]) : n.delete(pageKeys[i]);
      } else {
        n.has(key) ? n.delete(key) : n.add(key);
      }
      return n;
    });
    lastClicked.current = idx;
  };

  const togglePage = () =>
    setSelected((s) => {
      const n = new Set(s);
      if (allPageSelected) pageKeys.forEach((k) => n.delete(k));
      else pageKeys.forEach((k) => n.add(k));
      return n;
    });

  /* ───── Expansion ───── */
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  /* ───── Tri ───── */
  const onSort = (c: Column<T>, multi: boolean) => {
    if (c.sortable === false || !c.accessor) return;
    setSort((s) => {
      const cur = s.find((x) => x.id === c.id);
      const next: SortRule | null = !cur ? { id: c.id, desc: false } : !cur.desc ? { id: c.id, desc: true } : null;
      if (multi) {
        const rest = s.filter((x) => x.id !== c.id);
        return next ? [...rest, next] : rest;
      }
      return next ? [next] : [];
    });
  };

  /* ───── Redimensionnement de colonnes ───── */
  const startResize = (e: React.MouseEvent, colId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).parentElement!;
    const startX = e.clientX;
    const startW = th.getBoundingClientRect().width;
    const move = (ev: MouseEvent) => {
      const w = Math.max(60, startW + ev.clientX - startX);
      setView((v) => ({ ...v, widths: { ...v.widths, [colId]: w } }));
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  /* ───── Export ───── */
  const doExport = async (format: "xlsx" | "csv", scope: "filtered" | "selected") => {
    const src = scope === "selected" ? filtered.filter((r) => selected.has(rowKey(r))) : filtered;
    const cols = visible.filter((c) => !c.noExport && (c.accessor || c.exportValue));
    const headers = cols.map((c) => c.header);
    const body = src.map((r) =>
      cols.map((c) => {
        const v = c.exportValue ? c.exportValue(r) : c.accessor!(r);
        return typeof v === "number" ? v : fmtExport(v);
      })
    );
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "csv") {
      const esc = (v: unknown) => {
        const s = String(v ?? "");
        return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const csv = "﻿" + [headers, ...body].map((r) => r.map(esc).join(";")).join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      a.download = `${exportName}-${stamp}.csv`;
      a.click();
      return;
    }
    try {
      // Génération dans le navigateur (aucun calcul sur le serveur)
      const { loadExcelJS, buildTable, downloadWorkbook } = await import("@/lib/xlsx");
      const X = await loadExcelJS();
      const wb = buildTable(X, { sheet: exportName, headers, rows: body as (string | number | null)[][] });
      await downloadWorkbook(wb, `${exportName}-${stamp}.xlsx`);
      toast.success("Export Excel généré", `${body.length} ligne(s)`);
    } catch (e) {
      toast.error((e as Error).message || "Export impossible");
    }
  };

  const [customize, setCustomize] = useState(false);
  const compact = view.density === "compact";
  const cellPad = compact ? "px-3 py-1.5" : "px-4 py-3";
  const hasFilters = filters.length > 0 || q;
  const filterableQuick = quickFilters.map((k) => colById.get(k)).filter((c): c is Column<T> => Boolean(c?.filter));

  /* ───── Chips : filtres rapides (toujours visibles) + filtres ajoutés ───── */
  const chips: { rule: FilterRule; col: Column<T>; ghost: boolean }[] = [];
  for (const c of filterableQuick) {
    const r = filters.find((f) => f.col === c.id);
    chips.push({ rule: r ?? { ...newRule(c), id: `q-${c.id}` }, col: c, ghost: !r });
  }
  for (const f of filters) {
    if (filterableQuick.some((c) => c.id === f.col)) continue;
    const c = colById.get(f.col);
    if (c) chips.push({ rule: f, col: c, ghost: false });
  }
  const upsertRule = (r: FilterRule) =>
    setFilters((fs) => (fs.some((f) => f.id === r.id) ? fs.map((f) => (f.id === r.id ? r : f)) : [...fs.filter((f) => f.col !== r.col || !filterableQuick.some((c) => c.id === r.col)), r]));

  const colSpan = visible.length + (selectable ? 1 : 0) + (renderExpanded ? 1 : 0) + (rowActions ? 1 : 0);

  return (
    <div className="space-y-3">
      {/* ───────── Barre d'outils (absente en vue simplifiée) ───────── */}
      {simple ? (
        (props.toolbar || (loading && rows.length > 0)) && (
          <div className="flex flex-wrap items-center gap-2">
            {loading && rows.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted" role="status">
                <Spinner size="xs" /> Actualisation…
              </span>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-1">{toolbar}</div>
          </div>
        )
      ) : (
      <div className="flex flex-wrap items-center gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-1">
          {[
            { v: "table" as const, icon: <Table2 className="h-4 w-4" />, label: "Tableau" },
            { v: "list" as const, icon: <LayoutList className="h-4 w-4" />, label: "Liste" },
          ].map((t) => (
            <button
              key={t.v}
              onClick={() => setLayout(t.v)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition",
                layout === t.v ? "bg-hover text-fg" : "text-muted hover:text-fg"
              )}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
          {/* Actualisation en arrière-plan (les données affichées restent visibles) */}
          {loading && rows.length > 0 && (
            <span className="ml-1 inline-flex items-center gap-1.5 text-xs text-muted" role="status">
              <Spinner size="xs" /> Actualisation…
            </span>
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {searchOpen || search ? (
            <SearchInput value={search} onChange={setSearch} placeholder={props.searchPlaceholder ?? "Rechercher…"} className="w-56" autoFocus />
          ) : (
            <button onClick={() => setSearchOpen(true)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted hover:bg-hover hover:text-fg">
              <Search className="h-4 w-4" /> Rechercher
            </button>
          )}
          <Popover
            width={240}
            align="end"
            trigger={({ toggle }) => (
              <button onClick={toggle} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted hover:bg-hover hover:text-fg">
                <SlidersHorizontal className="h-4 w-4" /> Masquer
                {view.hidden.length > 0 && <span className="rounded bg-hover px-1 text-[11px] tabular">{view.hidden.length}</span>}
              </button>
            )}
          >
            <div className="scrollbar-thin max-h-80 overflow-y-auto p-1">
              {order.map((k) => {
                const c = colById.get(k);
                if (!c || c.hideable === false) return null;
                const on = !view.hidden.includes(k);
                return (
                  <div
                    key={k}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-hover"
                    onClick={() => setView((v) => ({ ...v, hidden: on ? [...v.hidden, k] : v.hidden.filter((x) => x !== k) }))}
                  >
                    <Checkbox checked={on} />
                    <span className="truncate">{c.header}</span>
                  </div>
                );
              })}
            </div>
          </Popover>
          <button onClick={() => setCustomize(true)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted hover:bg-hover hover:text-fg">
            <Settings2 className="h-4 w-4" /> Personnaliser
          </button>
          <Popover
            width={220}
            align="end"
            trigger={({ toggle }) => (
              <button onClick={toggle} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuLabel>Densité</MenuLabel>
                <MenuItem icon={<Rows3 />} active={!compact} onClick={() => (setView((v) => ({ ...v, density: "comfortable" })), close())}>
                  Confortable
                </MenuItem>
                <MenuItem icon={<Rows3 />} active={compact} onClick={() => (setView((v) => ({ ...v, density: "compact" })), close())}>
                  Compacte
                </MenuItem>
                <MenuSeparator />
                <MenuItem icon={<FileText />} onClick={() => (doExport("csv", "filtered"), close())}>
                  Exporter en CSV
                </MenuItem>
                <MenuItem
                  icon={<RotateCcw />}
                  onClick={() => {
                    setView(defaults);
                    setSort(props.defaultSort ?? []);
                    setFilters([]);
                    setSearch("");
                    close();
                  }}
                >
                  Réinitialiser la vue
                </MenuItem>
              </>
            )}
          </Popover>
          <Popover
            width={250}
            align="end"
            trigger={({ toggle }) => (
              <Button size="sm" variant="outline" onClick={toggle} icon={<Download className="h-4 w-4" />}>
                Exporter
              </Button>
            )}
          >
            {(close) => (
              <>
                <MenuItem icon={<FileSpreadsheet />} onClick={() => (doExport("xlsx", "filtered"), close())}>
                  Excel — {filtered.length} ligne(s) filtrée(s)
                </MenuItem>
                <MenuItem icon={<FileSpreadsheet />} disabled={!selected.size} onClick={() => (doExport("xlsx", "selected"), close())}>
                  Excel — {selected.size} sélectionnée(s)
                </MenuItem>
                <MenuItem icon={<FileText />} onClick={() => (doExport("csv", "filtered"), close())}>
                  CSV — lignes filtrées
                </MenuItem>
              </>
            )}
          </Popover>
          {toolbar}
        </div>
      </div>
      )}

      {/* ───────── Filtres ───────── */}
      {!simple && (
      <div className="flex flex-wrap items-center gap-2">
        {chips.map(({ rule, col, ghost }) => (
          <FilterChip
            key={rule.id}
            rule={rule}
            col={col}
            data={rows}
            defaultOpen={rule.id === lastAdded}
            onChange={(r) => upsertRule(r)}
            onRemove={() => setFilters((fs) => fs.filter((f) => f.id !== rule.id && !(ghost && f.col === col.id)))}
          />
        ))}
        <AddFilter
          columns={columns}
          onAdd={(c) => {
            const r = newRule(c);
            setFilters((fs) => [...fs, r]);
            setLastAdded(r.id);
          }}
        />
        {hasFilters && (
          <button
            onClick={() => {
              setFilters([]);
              setSearch("");
            }}
            className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[13px] text-muted hover:text-fg"
          >
            <X className="h-3.5 w-3.5" /> Effacer
          </button>
        )}
        <span className="ml-auto text-xs text-muted tabular">
          {filtered.length !== rows.length ? `${filtered.length} sur ${rows.length}` : `${rows.length} élément(s)`}
          {sort.length > 1 && ` · tri multiple (${sort.length})`}
        </span>
      </div>
      )}

      {props.header}

      {/* ───────── Sélection étendue ───────── */}
      {selectable && allPageSelected && filtered.length > pageRows.length && selected.size < filtered.length && (
        <div className="rounded-xl bg-accent-soft px-4 py-2 text-center text-sm text-accent">
          Les {pageKeys.length} lignes de cette page sont sélectionnées.{" "}
          <button className="font-semibold underline" onClick={() => setSelected(new Set(filtered.map(rowKey)))}>
            Sélectionner les {filtered.length} lignes filtrées
          </button>
        </div>
      )}

      {/* ───────── Table / Liste ───────── */}
      {layout === "list" ? (
        <div className="relative grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {loading && !rows.length && <TableLoadingOverlay />}
          {loading && !rows.length
            ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl opacity-60" />)
            : pageRows.map((r, i) => {
                const k = rowKey(r);
                return (
                  <div
                    key={k}
                    onClick={() => onRowClick?.(r)}
                    className={cn("card relative min-w-0 overflow-hidden p-4 transition hover:border-brand-300", onRowClick && "cursor-pointer", selected.has(k) && "border-brand-400 ring-2 ring-brand-500/15")}
                  >
                    {selectable && (
                      <div className="absolute right-3 top-3">
                        <Checkbox checked={selected.has(k)} onClick={(e) => toggleRow(i, e.shiftKey)} />
                      </div>
                    )}
                    {props.listItem ? (
                      props.listItem(r)
                    ) : (
                      <dl className="space-y-1.5 pr-6">
                        {visible.slice(0, 5).map((c, j) => (
                          <div key={c.id} className={cn("flex min-w-0 items-baseline gap-2 text-sm", j === 0 && "mb-2 font-medium")}>
                            {j > 0 && <dt className="w-24 shrink-0 truncate text-xs text-muted sm:w-28">{c.header}</dt>}
                            <dd className="min-w-0 flex-1 truncate [&>*]:min-w-0" title={cellTitle(c, r)}>
                              {c.cell ? c.cell(r, i) : fmtExport(c.accessor?.(r)) || "—"}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                    {rowActions && <div className="mt-3 flex flex-wrap justify-end gap-1" onClick={(e) => e.stopPropagation()}>{rowActions(r)}</div>}
                  </div>
                );
              })}
        </div>
      ) : (
        <div className="card relative overflow-hidden">
          {/* Premier chargement : squelette des lignes + spinner centré */}
          {loading && !rows.length && <TableLoadingOverlay />}
          {/* Pas de barre de défilement visible : la page défile verticalement ; horizontalement on reste glissable sans barre */}
          <div className={cn("no-scrollbar overflow-x-auto", props.maxHeight && "overflow-y-auto")} style={props.maxHeight ? { maxHeight: props.maxHeight } : undefined}>
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-20">
                <tr className="bg-subtle">
                  {selectable && (
                    <th className="sticky left-0 z-30 w-11 border-b border-r border-line bg-subtle px-4">
                      <Checkbox checked={allPageSelected} indeterminate={!allPageSelected && somePageSelected} onChange={togglePage} />
                    </th>
                  )}
                  {renderExpanded && <th className="w-9 border-b border-line bg-subtle" />}
                  {visible.map((c, ci) => {
                    const s = sort.find((x) => x.id === c.id);
                    const sIdx = sort.findIndex((x) => x.id === c.id);
                    const w = view.widths[c.id] ?? c.width;
                    const sortable = c.sortable !== false && !!c.accessor;
                    return (
                      <th
                        key={c.id}
                        style={{ width: w, minWidth: c.minWidth }}
                        className={cn(
                          "group relative whitespace-nowrap border-b border-r border-line bg-subtle text-left text-[13px] font-medium text-muted last:border-r-0",
                          ci === 0 && selectable && "sticky left-11 z-20",
                          ci === 0 && !selectable && !renderExpanded && "sticky left-0 z-20"
                        )}
                      >
                        <button
                          disabled={!sortable}
                          onClick={(e) => onSort(c, e.shiftKey)}
                          title={sortable ? "Cliquer pour trier · Maj+clic pour tri multiple" : undefined}
                          className={cn(
                            "flex w-full items-center gap-2",
                            compact ? "px-3 py-2" : "px-4 py-3",
                            c.align === "right" && "justify-end",
                            c.align === "center" && "justify-center",
                            sortable && "hover:text-fg"
                          )}
                        >
                          {c.icon && <span className="text-faint [&>svg]:h-4 [&>svg]:w-4">{c.icon}</span>}
                          <span className="truncate">{c.header}</span>
                          {sortable && (
                            <span className={cn("ml-auto inline-flex items-center", s ? "text-accent" : "text-faint opacity-60 group-hover:opacity-100")}>
                              {s ? s.desc ? <ArrowDown className="h-3.5 w-3.5" /> : <ArrowUp className="h-3.5 w-3.5" /> : <ArrowUpDown className="h-3.5 w-3.5" />}
                              {s && sort.length > 1 && <sup className="text-[10px]">{sIdx + 1}</sup>}
                            </span>
                          )}
                        </button>
                        <span
                          onMouseDown={(e) => startResize(e, c.id)}
                          onDoubleClick={() => setView((v) => {
                            const widths = { ...v.widths };
                            delete widths[c.id];
                            return { ...v, widths };
                          })}
                          className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize opacity-0 hover:bg-brand-400/50 group-hover:opacity-100"
                        />
                      </th>
                    );
                  })}
                  {rowActions && <th className="border-b border-line bg-subtle px-4 text-right text-[13px] font-medium text-muted">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {loading && !rows.length
                  ? Array.from({ length: 8 }).map((_, i) => (
                      <tr key={i} aria-hidden>
                        <td colSpan={colSpan} className={cn(cellPad, "border-b border-line")}>
                          <div className="flex items-center gap-4 opacity-60">
                            <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
                            <Skeleton className="h-3.5" style={{ width: `${[38, 52, 30, 46, 58, 34, 44, 50][i]}%` }} />
                            <Skeleton className="ml-auto hidden h-3.5 w-24 sm:block" />
                            <Skeleton className="hidden h-3.5 w-16 md:block" />
                          </div>
                        </td>
                      </tr>
                    ))
                  : pageRows.map((r, i) => {
                      const k = rowKey(r);
                      const isSel = selected.has(k);
                      const isExp = expanded.has(k);
                      return (
                        <Fragment key={k}>
                          <tr
                            onClick={() => onRowClick?.(r)}
                            className={cn(
                              "group/row transition-colors",
                              onRowClick && "cursor-pointer",
                              isSel ? "bg-accent-soft" : "hover:bg-subtle",
                              props.rowClassName?.(r)
                            )}
                          >
                            {selectable && (
                              <td className={cn("sticky left-0 z-10 w-11 border-b border-r border-line px-4", isSel ? "bg-accent-soft" : "bg-surface group-hover/row:bg-subtle")}>
                                <Checkbox checked={isSel} onClick={(e) => toggleRow(i, e.shiftKey)} />
                              </td>
                            )}
                            {renderExpanded && (
                              <td className="w-9 border-b border-line pl-2">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpanded((s) => {
                                      const n = new Set(s);
                                      n.has(k) ? n.delete(k) : n.add(k);
                                      return n;
                                    });
                                  }}
                                  className="grid h-6 w-6 place-items-center rounded-md text-muted hover:bg-hover hover:text-fg"
                                >
                                  <ChevronRight className={cn("h-4 w-4 transition", isExp && "rotate-90")} />
                                </button>
                              </td>
                            )}
                            {visible.map((c, ci) => (
                              <td
                                key={c.id}
                                className={cn(
                                  "border-b border-r border-line align-middle last:border-r-0",
                                  cellPad,
                                  c.align === "right" && "text-right",
                                  c.align === "center" && "text-center",
                                  ci === 0 && selectable && cn("sticky left-11 z-10", isSel ? "bg-accent-soft" : "bg-surface group-hover/row:bg-subtle"),
                                  c.className
                                )}
                              >
                                {c.wrap ? (
                                  c.cell ? c.cell(r, i) : <DefaultCell v={c.accessor?.(r)} />
                                ) : (
                                  // Contenu tronqué « … » au-delà de la largeur max (texte complet au survol)
                                  <div
                                    className={cn("truncate", c.align === "right" && "ml-auto", c.align === "center" && "mx-auto")}
                                    style={{ maxWidth: view.widths[c.id] ?? c.maxWidth ?? Math.max(c.width ?? 0, 320) }}
                                    title={cellTitle(c, r)}
                                  >
                                    {c.cell ? c.cell(r, i) : <DefaultCell v={c.accessor?.(r)} />}
                                  </div>
                                )}
                              </td>
                            ))}
                            {rowActions && (
                              <td className={cn("border-b border-line text-right", cellPad)} onClick={(e) => e.stopPropagation()}>
                                <div className="flex items-center justify-end gap-1">{rowActions(r)}</div>
                              </td>
                            )}
                          </tr>
                          {renderExpanded && isExp && (
                            <tr>
                              <td colSpan={colSpan} className="border-b border-line bg-subtle/50 p-0">
                                {renderExpanded(r)}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                {!loading && !pageRows.length && (
                  <tr>
                    <td colSpan={colSpan}>
                      <EmptyState
                        icon={props.emptyIcon ?? <Search className="h-5 w-5" />}
                        title={rows.length ? "Aucun résultat" : props.emptyTitle ?? "Aucune donnée"}
                        description={rows.length ? "Modifiez la recherche ou les filtres." : props.emptyDescription}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ───────── Pagination ───────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className="hidden sm:inline">Lignes par page</span>
          <Select
            size="sm"
            menuWidth={90}
            value={pageSize}
            onChange={(e) => {
              setView((v) => ({ ...v, pageSize: Number(e.target.value) }));
              setPage(0);
            }}
            className="w-20 shrink-0"
          >
            {pageSizes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <span className="tabular">
            {filtered.length ? page * pageSize + 1 : 0}–{Math.min(filtered.length, (page + 1) * pageSize)} sur {filtered.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <PageBtn disabled={page === 0} onClick={() => setPage(0)}>
            <ChevronsLeft className="h-4 w-4" />
          </PageBtn>
          <PageBtn disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </PageBtn>
          {pageList(page, pages).map((p, i) =>
            p < 0 ? (
              <span key={`e${i}`} className="px-1">
                …
              </span>
            ) : (
              <PageBtn key={p} active={p === page} onClick={() => setPage(p)}>
                {p + 1}
              </PageBtn>
            )
          )}
          <PageBtn disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
            <ChevronRight className="h-4 w-4" />
          </PageBtn>
          <PageBtn disabled={page >= pages - 1} onClick={() => setPage(pages - 1)}>
            <ChevronsRight className="h-4 w-4" />
          </PageBtn>
        </div>
      </div>

      {/* ───────── Barre d'actions groupées ───────── */}
      {selectable && selected.size > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex max-w-[calc(100vw-24px)] -translate-x-1/2 animate-[var(--animate-in)] flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2">
          <span className="rounded-lg bg-primary px-2.5 py-1 text-[13px] font-semibold text-primary-fg tabular">{selected.size}</span>
          <span className="pr-1 text-[13px] text-muted">sélectionné(s)</span>
          <div className="h-5 w-px bg-line" />
          {batchActions?.(selectedRows, clear)}
          <Button size="sm" variant="ghost" onClick={() => doExport("xlsx", "selected")} icon={<FileSpreadsheet className="h-4 w-4" />}>
            Exporter
          </Button>
          <button onClick={clear} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg" title="Désélectionner">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <CustomizeDrawer
        open={customize}
        onClose={() => setCustomize(false)}
        columns={columns}
        order={order}
        hidden={view.hidden}
        onChange={(o, h) => setView((v) => ({ ...v, order: o, hidden: h }))}
      />
    </div>
  );
}

/** Spinner centré au-dessus du squelette pendant le premier chargement. */
function TableLoadingOverlay() {
  return (
    <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center" role="status" aria-live="polite">
      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-muted">
        <Spinner size="md" />
        Chargement des données…
      </div>
    </div>
  );
}

/** Texte complet d'une cellule (infobulle quand le contenu est tronqué). */
function cellTitle<T>(c: Column<T>, r: T): string | undefined {
  const v = c.exportValue ? c.exportValue(r) : c.accessor?.(r);
  const s = fmtExport(v);
  return s && s.length > 12 ? s : undefined;
}

/** Écran étroit (≤ 640 px). */
function useIsMobile() {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const f = () => setM(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return m;
}

function DefaultCell({ v }: { v: unknown }) {
  const s = fmtExport(v);
  return s ? <span>{s}</span> : <span className="text-faint">—</span>;
}

function PageBtn({ children, onClick, disabled, active }: { children: ReactNode; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "grid h-8 min-w-8 place-items-center rounded-lg px-2 text-[13px] transition disabled:opacity-40",
        active ? "bg-primary font-semibold text-primary-fg" : "hover:bg-hover hover:text-fg"
      )}
    >
      {children}
    </button>
  );
}

function pageList(cur: number, total: number): number[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i);
  const set = new Set([0, total - 1, cur, cur - 1, cur + 1]);
  const arr = [...set].filter((p) => p >= 0 && p < total).sort((a, b) => a - b);
  const out: number[] = [];
  arr.forEach((p, i) => {
    if (i && p - arr[i - 1] > 1) out.push(-i);
    out.push(p);
  });
  return out;
}

/* ─────────────── Panneau "Personnaliser la vue" ─────────────── */
function CustomizeDrawer<T>({
  open,
  onClose,
  columns,
  order,
  hidden,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  columns: Column<T>[];
  order: string[];
  hidden: string[];
  onChange: (order: string[], hidden: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [drag, setDrag] = useState<string | null>(null);
  const byId = new Map(columns.map((c) => [c.id, c]));
  const matches = (c: Column<T>) => !q || normalize(c.header).includes(normalize(q));
  const shown = order.filter((k) => !hidden.includes(k) && byId.get(k) && matches(byId.get(k)!));
  const notShown = order.filter((k) => hidden.includes(k) && byId.get(k) && matches(byId.get(k)!));

  const move = (from: string, to: string) => {
    if (from === to) return;
    const o = order.filter((k) => k !== from);
    o.splice(o.indexOf(to), 0, from);
    onChange(o, hidden);
  };
  const row = (k: string, on: boolean) => {
    const c = byId.get(k)!;
    return (
      <div
        key={k}
        draggable={on}
        onDragStart={() => setDrag(k)}
        onDragOver={(e) => {
          e.preventDefault();
          if (drag && drag !== k) move(drag, k);
        }}
        onDragEnd={() => setDrag(null)}
        className={cn("flex items-center gap-3 rounded-lg px-1 py-2 transition", drag === k && "bg-accent-soft")}
      >
        <GripVertical className={cn("h-4 w-4 text-faint", on ? "cursor-grab" : "opacity-30")} />
        <span className="text-muted [&>svg]:h-4 [&>svg]:w-4">{c.icon}</span>
        <span className={cn("flex-1 text-sm", c.hideable === false && "text-muted")}>{c.header}</span>
        <Switch
          checked={on}
          disabled={c.hideable === false}
          onChange={(v) => onChange(order, v ? hidden.filter((x) => x !== k) : [...hidden, k])}
        />
      </div>
    );
  };
  return (
    <Drawer open={open} onClose={onClose} title="Personnaliser la vue" width={400}>
      <SearchInput value={q} onChange={setQ} placeholder="Rechercher une colonne" autoFocus />
      <div className="mt-4 flex items-center justify-between text-xs text-muted">
        <span>Affichées</span>
        <button
          className="hover:text-fg"
          onClick={() => onChange(order, columns.filter((c) => c.hideable !== false).map((c) => c.id))}
        >
          Tout masquer
        </button>
      </div>
      <div className="mt-1">{shown.map((k) => row(k, true))}</div>
      {notShown.length > 0 && (
        <>
          <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
            <span>Masquées</span>
            <button className="hover:text-fg" onClick={() => onChange(order, [])}>
              Tout afficher
            </button>
          </div>
          <div className="mt-1">{notShown.map((k) => row(k, false))}</div>
        </>
      )}
      <p className="mt-6 flex items-center gap-2 rounded-lg bg-subtle p-3 text-xs text-muted">
        <EyeOff className="h-4 w-4 shrink-0" /> Glissez les poignées pour réordonner. La vue est mémorisée sur cet appareil.
      </p>
    </Drawer>
  );
}

