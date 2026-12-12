import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Eye, MoreHorizontal } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { PageHeader } from "@/components/common/page-header";
import { StatCard } from "@/components/common/stat-card";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { StatusBadge } from "@/components/common/status-badge";
import { MoneyText } from "@/components/common/money-text";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { formatNumber, formatVND } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import { stockStatus, type StockStatus } from "@/lib/stock-status";
import { getProducts } from "@/lib/products.functions";
import { getStockLevels, recordAdjustment, recordInitialStock } from "@/lib/inventory.functions";
import type { StockLevel } from "@/lib/types";
import {
  MovementDialog,
  type MovementMode,
  type MovementValues,
} from "@/components/inventory/movement-dialog";

export const Route = createFileRoute("/ton-kho")({
  head: () => ({ meta: [{ title: "Tồn kho — Hoàng Nhân POS CRM" }] }),
  loader: async () => {
    const [stock, products] = await Promise.all([getStockLevels(), getProducts()]);
    return { stock, products };
  },
  component: InventoryPage,
});

type InventoryRow = StockLevel & { costPrice: number; category: string };
type StockFilter = "all" | StockStatus;

function InventoryPage() {
  const loaderData = Route.useLoaderData();
  const qc = useQueryClient();
  const [mode, setMode] = useState<MovementMode | null>(null);
  const [statusFilter, setStatusFilter] = useState<StockFilter>("all");
  const [detailRow, setDetailRow] = useState<InventoryRow | null>(null);

  const stockQ = useQuery({
    queryKey: qk.stock,
    queryFn: getStockLevels,
    initialData: loaderData.stock,
  });
  const productsQ = useQuery({
    queryKey: qk.products,
    queryFn: getProducts,
    initialData: loaderData.products,
  });

  const stockLevels = stockQ.data ?? [];
  const products = productsQ.data ?? [];
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const rows: InventoryRow[] = useMemo(
    () =>
      stockLevels
        .filter((s) => productMap.has(s.productId))
        .map((s) => {
          const p = productMap.get(s.productId)!;
          return { ...s, costPrice: p.costPrice, category: p.category };
        }),
    [stockLevels, productMap],
  );

  const summary = useMemo(() => {
    let totalValue = 0;
    let okCount = 0;
    let lowCount = 0;
    let outCount = 0;
    for (const r of rows) {
      totalValue += r.stock * r.costPrice;
      const s = stockStatus(r.stock, r.minStock);
      if (s === "ok") okCount++;
      else if (s === "low") lowCount++;
      else outCount++;
    }
    return { totalValue, totalSku: rows.length, okCount, lowCount, outCount };
  }, [rows]);

  const filtered = useMemo(() => {
    if (statusFilter === "all") return rows;
    return rows.filter((r) => stockStatus(r.stock, r.minStock) === statusFilter);
  }, [rows, statusFilter]);

  const onMoveSuccess = (msg: string) => {
    qc.invalidateQueries({ queryKey: qk.stock });
    qc.invalidateQueries({ queryKey: qk.summary });
    setMode(null);
    setDetailRow(null);
    toast.success(msg);
  };
  const initialMut = useMutation({
    mutationFn: recordInitialStock,
    onSuccess: () => onMoveSuccess("Đã ghi nhận nhập kho"),
    onError: (e: Error) => toast.error(e.message || "Không thể nhập kho"),
  });
  const adjustMut = useMutation({
    mutationFn: recordAdjustment,
    onSuccess: () => onMoveSuccess("Đã ghi nhận điều chỉnh"),
    onError: (e: Error) => toast.error(e.message || "Không thể điều chỉnh"),
  });

  async function onSubmit(v: MovementValues) {
    if (mode === "in") {
      await initialMut.mutateAsync({ data: { productId: v.productId, qty: v.qty } });
    } else if (mode === "out") {
      await adjustMut.mutateAsync({
        data: { productId: v.productId, qty: v.qty, reason: v.reason, note: v.note },
      });
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tồn kho"
        description="Theo dõi số lượng tồn, cảnh báo sắp hết và nhập xuất kho."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setMode("out")}>
              <ArrowUpFromLine className="h-3.5 w-3.5" aria-hidden="true" />
              Điều chỉnh tồn
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => setMode("in")}>
              <ArrowDownToLine className="h-3.5 w-3.5" aria-hidden="true" />
              Nhập kho
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Tổng giá trị tồn" value={formatVND(summary.totalValue)} />
        <StatCard label="Tổng mặt hàng" value={formatNumber(summary.totalSku)} />
        <StatCard
          label="Sản phẩm sắp hết"
          value={formatNumber(summary.lowCount)}
          hint="dưới mức tồn tối thiểu"
          tone={summary.lowCount > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Sản phẩm hết hàng"
          value={formatNumber(summary.outCount)}
          tone={summary.outCount > 0 ? "danger" : "default"}
        />
      </div>

      <DataTable<InventoryRow>
        rowKey={(r) => String(r.productId)}
        data={filtered}
        loading={stockQ.isLoading || productsQ.isLoading}
        error={stockQ.isError ? "Không tải được dữ liệu tồn kho." : null}
        onRetry={() => void stockQ.refetch()}
        tabs={[
          { key: "all", label: "Tất cả", count: summary.totalSku },
          { key: "ok", label: "Đủ hàng", count: summary.okCount },
          { key: "low", label: "Sắp hết", count: summary.lowCount },
          { key: "out", label: "Hết hàng", count: summary.outCount },
        ]}
        activeTab={statusFilter}
        onTabChange={(k) => setStatusFilter(k as StockFilter)}
        searchAccessor={(r) => `${r.sku} ${r.name} ${r.category}`}
        searchPlaceholder="Tìm theo tên hoặc mã SP…"
        pageSize={10}
        selectable
        onRowClick={(r) => setDetailRow(r)}
        emptyMessage="Không có sản phẩm nào trong trạng thái này."
        columns={buildColumns(setDetailRow)}
      />

      {/* Inventory Detail Sheet */}
      <Sheet open={!!detailRow} onOpenChange={(o) => !o && setDetailRow(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {detailRow && (
            <>
              <SheetHeader className="text-left">
                <SheetTitle>{detailRow.name}</SheetTitle>
                <SheetDescription className="font-mono text-xs">
                  {detailRow.sku} · {detailRow.category}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-5 space-y-4">
                <dl className="divide-y divide-border rounded-lg border border-border bg-card text-sm">
                  <div className="flex justify-between px-3 py-2.5">
                    <dt className="text-muted-foreground">Tồn hiện tại</dt>
                    <dd className="font-semibold text-foreground tabular-nums">
                      {formatNumber(detailRow.stock)} {detailRow.unit}
                    </dd>
                  </div>
                  <div className="flex justify-between px-3 py-2.5">
                    <dt className="text-muted-foreground">Định mức tối thiểu</dt>
                    <dd className="font-medium text-foreground tabular-nums">
                      {formatNumber(detailRow.minStock)} {detailRow.unit}
                    </dd>
                  </div>
                  <div className="flex justify-between px-3 py-2.5">
                    <dt className="text-muted-foreground">Giá vốn đơn vị</dt>
                    <dd>
                      <MoneyText value={detailRow.costPrice} />
                    </dd>
                  </div>
                  <div className="flex justify-between px-3 py-2.5">
                    <dt className="text-muted-foreground">Giá trị tồn kho</dt>
                    <dd>
                      <MoneyText
                        value={detailRow.stock * detailRow.costPrice}
                        className="font-semibold text-primary"
                      />
                    </dd>
                  </div>
                </dl>

                <div className="flex gap-2">
                  <Button
                    className="flex-1 gap-1.5"
                    onClick={() => {
                      setDetailRow(null);
                      setMode("in");
                    }}
                  >
                    <ArrowDownToLine className="h-4 w-4" aria-hidden="true" />
                    Nhập thêm kho
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1 gap-1.5"
                    onClick={() => {
                      setDetailRow(null);
                      setMode("out");
                    }}
                  >
                    <ArrowUpFromLine className="h-4 w-4" aria-hidden="true" />
                    Điều chỉnh
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <MovementDialog
        mode={mode}
        products={stockLevels}
        submitting={initialMut.isPending || adjustMut.isPending}
        onOpenChange={(o) => !o && setMode(null)}
        onSubmit={onSubmit}
      />
    </div>
  );
}

function buildColumns(onOpen: (r: InventoryRow) => void): DataTableColumn<InventoryRow>[] {
  return [
    {
      key: "sku",
      header: "Mã SP",
      className: "hidden md:table-cell whitespace-nowrap",
      sortAccessor: (r) => r.sku,
      cell: (r) => {
        const s = stockStatus(r.stock, r.minStock);
        return (
          <div className="flex items-center gap-1.5">
            {s !== "ok" && (
              <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
            )}
            <span className="font-mono text-xs font-medium text-muted-foreground">{r.sku}</span>
          </div>
        );
      },
    },
    {
      key: "name",
      header: "Sản phẩm",
      className: "max-w-[155px] sm:max-w-[240px]",
      sortAccessor: (r) => r.name,
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{r.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            <span className="font-mono md:hidden">{r.sku}</span>
            {r.sku && r.category ? <span className="md:hidden"> · </span> : null}
            {r.category}
          </p>
        </div>
      ),
    },
    {
      key: "stock",
      header: "Tồn hiện tại",
      align: "right",
      className: "whitespace-nowrap",
      sortAccessor: (r) => r.stock,
      cell: (r) => {
        const s = stockStatus(r.stock, r.minStock);
        return (
          <span
            className={cn(
              "font-semibold tabular-nums",
              s === "out" ? "text-destructive" : s === "low" ? "text-warning" : "text-foreground",
            )}
          >
            {formatNumber(r.stock)} {r.unit}
          </span>
        );
      },
    },
    {
      key: "minStock",
      header: "Tối thiểu",
      align: "right",
      className: "hidden xl:table-cell whitespace-nowrap",
      sortAccessor: (r) => r.minStock,
      cell: (r) => (
        <span className="text-muted-foreground tabular-nums">{formatNumber(r.minStock)}</span>
      ),
    },
    {
      key: "status",
      header: "Trạng thái",
      className: "hidden sm:table-cell whitespace-nowrap",
      cell: (r) => {
        const s = stockStatus(r.stock, r.minStock);
        if (s === "out") return <StatusBadge variant="danger">Hết</StatusBadge>;
        if (s === "low") return <StatusBadge variant="pending">Thấp</StatusBadge>;
        return <StatusBadge variant="done">Đủ</StatusBadge>;
      },
    },
    {
      key: "value",
      header: "Giá trị tồn",
      align: "right",
      className: "hidden lg:table-cell whitespace-nowrap",
      sortAccessor: (r) => r.stock * r.costPrice,
      cell: (r) => <MoneyText value={r.stock * r.costPrice} className="text-sm" />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      className: "w-8 sm:w-10 whitespace-nowrap",
      cell: (r) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Thao tác tồn kho ${r.name}`}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onOpen(r)}>
              <Eye className="mr-2 h-4 w-4" aria-hidden="true" />
              Xem chi tiết
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];
}
