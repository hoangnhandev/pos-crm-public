import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertCircle, ChevronDown, ChevronsUpDown, ChevronUp, Search } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortAccessor?: (row: T) => string | number;
  className?: string;
  align?: "left" | "right" | "center";
}

export interface DataTableTab {
  key: string;
  label: string;
  count?: number;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  pageSize?: number;
  searchPlaceholder?: string;
  searchAccessor?: (row: T) => string;
  emptyMessage?: string;
  searchEmptyMessage?: string;
  rowKey: (row: T) => string;
  tabs?: DataTableTab[];
  activeTab?: string;
  onTabChange?: (key: string) => void;
  filters?: ReactNode;
  toolbarActions?: ReactNode;
  selectable?: boolean;
  bulkActions?: (selectedRows: T[], clearSelection: () => void) => ReactNode;
  onRowClick?: (row: T) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function DataTable<T>({
  columns,
  data,
  pageSize = 10,
  searchPlaceholder = "Tìm kiếm…",
  searchAccessor,
  emptyMessage = "Không có dữ liệu",
  searchEmptyMessage = "Không tìm thấy kết quả phù hợp.",
  rowKey,
  tabs,
  activeTab,
  onTabChange,
  filters,
  toolbarActions,
  selectable = false,
  bulkActions,
  onRowClick,
  loading = false,
  error = null,
  onRetry,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());

  const filtered = useMemo(() => {
    if (!query.trim() || !searchAccessor) return data;
    const q = query.trim().toLowerCase().normalize("NFC");
    return data.filter((r) => searchAccessor(r).toLowerCase().normalize("NFC").includes(q));
  }, [data, query, searchAccessor]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortAccessor) return filtered;
    const acc = col.sortAccessor;
    return [...filtered].sort((a, b) => {
      const av = acc(a);
      const bv = acc(b);
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [filtered, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    // Clear stale selections when dataset shrinks/changes tab
    setSelectedSet((prev) => {
      if (prev.size === 0) return prev;
      const validKeys = new Set(data.map(rowKey));
      const next = new Set<string>();
      for (const k of prev) {
        if (validKeys.has(k)) next.add(k);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [data, rowKey]);

  function toggleSort(key: string) {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortKey(null);
    }
  }

  const pageKeys = pageRows.map(rowKey);
  const allPageSelected = pageKeys.length > 0 && pageKeys.every((k) => selectedSet.has(k));
  const somePageSelected = pageKeys.some((k) => selectedSet.has(k)) && !allPageSelected;

  function toggleSelectAllPage(checked: boolean) {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      for (const k of pageKeys) {
        if (checked) next.add(k);
        else next.delete(k);
      }
      return next;
    });
  }

  function toggleRowSelection(key: string, checked: boolean) {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  const selectedRows = useMemo(
    () => data.filter((r) => selectedSet.has(rowKey(r))),
    [data, selectedSet, rowKey],
  );

  const hasToolbar = Boolean(
    searchAccessor || filters || toolbarActions || (tabs && tabs.length > 0),
  );
  const colSpan = columns.length + (selectable ? 1 : 0);

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      {/* Saved views / tabs row */}
      {tabs && tabs.length > 0 && onTabChange && (
        <div
          role="tablist"
          className="flex items-center gap-1 overflow-x-auto border-b border-border px-3 pt-2"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onTabChange(tab.key);
                  setPage(1);
                }}
                className={cn(
                  "relative inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap px-3 pb-2.5 pt-1 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-xs tabular-nums",
                      active
                        ? "bg-accent text-accent-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {tab.count}
                  </span>
                )}
                {active && (
                  <span
                    className="absolute inset-x-0 bottom-0 h-0.5 rounded-t bg-primary"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Search + filter chips toolbar */}
      {hasToolbar && (searchAccessor || filters || toolbarActions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-3 py-2.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            {searchAccessor && (
              <div className="relative w-full sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  aria-label={searchPlaceholder}
                  placeholder={searchPlaceholder}
                  className="h-8 bg-background pl-8 text-sm"
                />
              </div>
            )}
            {filters}
          </div>
          <div className="flex items-center gap-3">
            {toolbarActions}
            <span className="text-xs text-muted-foreground tabular-nums">
              {sorted.length} kết quả
            </span>
          </div>
        </div>
      )}

      {/* Bulk selection bar */}
      {selectable && selectedRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-accent/60 px-3 py-2 text-xs">
          <span className="font-medium text-accent-foreground tabular-nums">
            Đã chọn {selectedRows.length} mục
          </span>
          <div className="flex items-center gap-2">
            {bulkActions?.(selectedRows, () => setSelectedSet(new Set()))}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => setSelectedSet(new Set())}
            >
              Bỏ chọn
            </Button>
          </div>
        </div>
      )}

      <Table>
        <TableHeader>
          <TableRow className="border-border bg-muted/50 hover:bg-muted/50">
            {selectable && (
              <TableHead className="hidden w-9 px-2 sm:table-cell sm:px-3">
                <Checkbox
                  checked={allPageSelected ? true : somePageSelected ? "indeterminate" : false}
                  onCheckedChange={(v) => toggleSelectAllPage(v === true)}
                  aria-label="Chọn tất cả dòng trong trang"
                />
              </TableHead>
            )}
            {columns.map((col) => {
              const sortable = !!col.sortAccessor;
              const active = sortKey === col.key;
              return (
                <TableHead
                  key={col.key}
                  className={cn(
                    "h-9 whitespace-nowrap px-2 text-xs font-medium text-muted-foreground sm:px-3",
                    col.align === "right" && "text-right",
                    col.align === "center" && "text-center",
                    col.className,
                  )}
                >
                  {sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        col.align === "right" && "ml-auto",
                      )}
                    >
                      {col.header}
                      {active ? (
                        sortDir === "asc" ? (
                          <ChevronUp className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        )
                      ) : (
                        <ChevronsUpDown className="h-3 w-3 opacity-50" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={`sk-${i}`} className="border-border">
                <TableCell colSpan={colSpan} className="px-3 py-2.5">
                  <Skeleton className="h-5 w-full" />
                </TableCell>
              </TableRow>
            ))
          ) : error ? (
            <TableRow>
              <TableCell colSpan={colSpan} className="h-32 text-center">
                <div className="flex flex-col items-center gap-2 text-sm text-destructive">
                  <AlertCircle className="h-5 w-5" aria-hidden="true" />
                  <p>{error}</p>
                  {onRetry && (
                    <Button variant="outline" size="sm" onClick={onRetry}>
                      Thử lại
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ) : pageRows.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={colSpan}
                className="h-28 text-center text-sm text-muted-foreground"
              >
                {query.trim() ? searchEmptyMessage : emptyMessage}
              </TableCell>
            </TableRow>
          ) : (
            pageRows.map((row) => {
              const key = rowKey(row);
              const isSelected = selectedSet.has(key);
              return (
                <TableRow
                  key={key}
                  onClick={(e) => {
                    if (!onRowClick) return;
                    const target = e.target as HTMLElement | null;
                    if (
                      target?.closest(
                        'button, a, input, [role="checkbox"], [role="menuitem"], [data-stop-row-click]',
                      )
                    ) {
                      return;
                    }
                    onRowClick(row);
                  }}
                  className={cn(
                    "border-border transition-colors duration-100 hover:bg-muted/40",
                    isSelected && "bg-accent/50 hover:bg-accent/70",
                    onRowClick && "cursor-pointer",
                  )}
                >
                  {selectable && (
                    <TableCell
                      className="hidden w-9 px-2 py-2.5 sm:table-cell sm:px-3"
                      data-stop-row-click="true"
                    >
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={(v) => toggleRowSelection(key, v === true)}
                        aria-label={`Chọn dòng ${key}`}
                      />
                    </TableCell>
                  )}
                  {columns.map((col) => (
                    <TableCell
                      key={col.key}
                      className={cn(
                        "px-2 py-2.5 text-sm sm:px-3",
                        col.align === "right" && "text-right tabular-nums",
                        col.align === "center" && "text-center",
                        col.className,
                      )}
                    >
                      {col.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>

      {sorted.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2.5">
          <p className="text-xs text-muted-foreground tabular-nums">
            Trang {safePage} / {totalPages}
          </p>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={safePage === 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Trước
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={safePage === totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Sau
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
