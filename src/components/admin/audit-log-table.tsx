import { useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTimeVi } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import { getAuditLogs } from "@/lib/admin.functions";
import type { AuditLogDTO } from "@/lib/types";

const PAGE_SIZE = 25;

export function AuditLogTable({ initial }: { initial: Awaited<ReturnType<typeof getAuditLogs>> }) {
  const [page, setPage] = useState(1);
  const [actionInput, setActionInput] = useState("");
  const [entityInput, setEntityInput] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");

  const paramsKey = `${page}_${actionFilter}_${entityFilter}`;
  const { data, isFetching, refetch } = useQuery({
    queryKey: qk.audit(paramsKey),
    queryFn: () =>
      getAuditLogs({
        data: {
          page,
          pageSize: PAGE_SIZE,
          action: actionFilter || undefined,
          entity: entityFilter || undefined,
        },
      }),
    initialData: page === 1 && !actionFilter && !entityFilter ? initial : undefined,
    placeholderData: (prev) => prev,
  });

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / (data?.pageSize ?? PAGE_SIZE)));
  const safePage = Math.min(page, totalPages);

  function applyFilters() {
    setActionFilter(actionInput.trim());
    setEntityFilter(entityInput.trim());
    setPage(1);
  }

  function resetFilters() {
    setActionInput("");
    setEntityInput("");
    setActionFilter("");
    setEntityFilter("");
    setPage(1);
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
        <div className="relative w-full sm:w-52">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={actionInput}
            onChange={(e) => setActionInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && applyFilters()}
            aria-label="Lọc theo hành động"
            placeholder="Lọc hành động…"
            className="h-8 bg-background pl-8 text-sm"
          />
        </div>
        <Input
          value={entityInput}
          onChange={(e) => setEntityInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && applyFilters()}
          aria-label="Lọc theo đối tượng"
          placeholder="Lọc đối tượng…"
          className="h-8 w-full bg-background text-sm sm:w-44"
        />
        <Button variant="outline" size="sm" onClick={applyFilters}>
          Lọc
        </Button>
        {(actionFilter || entityFilter) && (
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            Xóa lọc
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2.5">
          <span className="text-xs text-muted-foreground tabular-nums">{total} bản ghi</span>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={isFetching}
            onClick={() => refetch()}
          >
            <RefreshCw
              className={isFetching ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
              aria-hidden="true"
            />
            Làm mới
          </Button>
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow className="border-border bg-muted/50 hover:bg-muted/50">
            <TableHead className="h-9 px-3 text-xs font-medium text-muted-foreground">
              Thời gian
            </TableHead>
            <TableHead className="h-9 px-3 text-xs font-medium text-muted-foreground">
              Người dùng
            </TableHead>
            <TableHead className="h-9 px-3 text-xs font-medium text-muted-foreground">
              Hành động
            </TableHead>
            <TableHead className="h-9 px-3 text-xs font-medium text-muted-foreground">
              Đối tượng
            </TableHead>
            <TableHead className="h-9 px-3 text-xs font-medium text-muted-foreground">
              Chi tiết
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="h-28 text-center text-sm text-muted-foreground">
                Chưa có bản ghi nào phù hợp.
              </TableCell>
            </TableRow>
          ) : (
            items.map((r) => <AuditRow key={r.id} row={r} />)
          )}
        </TableBody>
      </Table>

      <div className="flex items-center justify-between border-t border-border px-3 py-2.5">
        <p className="text-xs text-muted-foreground tabular-nums">
          Trang {safePage} / {totalPages}
        </p>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            disabled={safePage <= 1 || isFetching}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Trước
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={safePage >= totalPages || isFetching}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Sau
          </Button>
        </div>
      </div>
    </div>
  );
}

function AuditRow({ row }: { row: AuditLogDTO }) {
  const entity = row.entity ? `${row.entity}${row.entityId ? ` #${row.entityId}` : ""}` : "—";
  let meta = "—";
  if (row.meta != null) {
    try {
      meta = JSON.stringify(row.meta);
    } catch {
      meta = String(row.meta);
    }
  }
  const truncated = meta.length > 60 ? `${meta.slice(0, 60)}…` : meta;
  return (
    <TableRow className="border-border hover:bg-muted/40">
      <TableCell className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
        {formatDateTimeVi(row.createdAt)}
      </TableCell>
      <TableCell className="px-3 py-2.5 text-sm font-medium text-foreground">
        {row.username ?? "—"}
      </TableCell>
      <TableCell className="px-3 py-2.5">
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
          {row.action}
        </code>
      </TableCell>
      <TableCell className="px-3 py-2.5 text-sm text-muted-foreground">{entity}</TableCell>
      <TableCell className="px-3 py-2.5">
        {row.meta == null ? (
          <span className="text-xs text-muted-foreground">—</span>
        ) : (
          <code className="font-mono text-xs text-muted-foreground" title={meta}>
            {truncated}
          </code>
        )}
      </TableCell>
    </TableRow>
  );
}
