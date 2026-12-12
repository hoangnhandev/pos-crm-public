import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Eye, Globe, MoreHorizontal, Plus, Printer, X } from "lucide-react";

import { PageHeader } from "@/components/common/page-header";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { StatusBadge } from "@/components/common/status-badge";
import { MoneyText } from "@/components/common/money-text";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatDate, formatNumber, formatVND } from "@/lib/format";
import { computeOrderTotals } from "@/lib/order-totals";
import { qk } from "@/lib/query-keys";
import { cancelOrder, getOrders } from "@/lib/orders.functions";
import { confirmWebOrder, rejectWebOrder } from "@/lib/web-order.functions";
import { downloadInvoicePDF } from "@/lib/pdf-invoice";
import type { OrderDTO, OrderItemDTO } from "@/lib/types";

type OrderStatus = OrderDTO["status"];

export const Route = createFileRoute("/don-hang")({
  head: () => ({ meta: [{ title: "Đơn hàng — Hoàng Nhân POS CRM" }] }),
  loader: async () => await getOrders(),
  component: OrdersPage,
});

const STATUS_TABS: Array<{ key: "all" | OrderStatus; label: string }> = [
  { key: "all", label: "Tất cả" },
  { key: "NEW", label: "Chờ xác nhận" },
  { key: "PROCESSING", label: "Đang xử lý" },
  { key: "DONE", label: "Hoàn thành" },
  { key: "CANCELLED", label: "Đã hủy" },
];

const DATE_FILTERS: Array<{ key: "all" | "7d" | "30d"; label: string }> = [
  { key: "all", label: "Mọi ngày" },
  { key: "7d", label: "7 ngày" },
  { key: "30d", label: "30 ngày" },
];

function totalsOf(o: OrderDTO) {
  return computeOrderTotals({
    items: o.items.map((i) => ({ qty: i.qty, price: i.price })),
    discount: o.discount,
    vatPct: o.vatPct,
  });
}

function OrdersPage() {
  const loaderData = Route.useLoaderData();
  const qc = useQueryClient();

  const ordersQ = useQuery({
    queryKey: qk.orders,
    queryFn: getOrders,
    initialData: loaderData,
  });
  const orders = ordersQ.data ?? [];

  const [status, setStatus] = useState<"all" | OrderStatus>("all");
  const [range, setRange] = useState<"all" | "7d" | "30d">("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<OrderDTO | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<OrderDTO | null>(null);
  const [rejectTarget, setRejectTarget] = useState<OrderDTO | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      all: orders.length,
      NEW: 0,
      PROCESSING: 0,
      DONE: 0,
      CANCELLED: 0,
    };
    for (const o of orders) map[o.status] = (map[o.status] ?? 0) + 1;
    return map;
  }, [orders]);

  const filtered = useMemo(() => {
    const now = Date.now();
    const cutoff =
      range === "7d" ? now - 7 * 86400_000 : range === "30d" ? now - 30 * 86400_000 : 0;
    return orders.filter((o) => {
      if (status !== "all" && o.status !== status) return false;
      if (cutoff && new Date(o.date).getTime() < cutoff) return false;
      return true;
    });
  }, [orders, status, range]);

  const selected = orders.find((o) => o.id === selectedId) ?? null;

  const cancelMutation = useMutation({
    mutationFn: (input: { orderId: number; reason?: string }) => cancelOrder({ data: input }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.orders }),
        qc.invalidateQueries({ queryKey: qk.stock }),
        qc.invalidateQueries({ queryKey: qk.invoices }),
        qc.invalidateQueries({ queryKey: qk.summary }),
      ]);
      toast.success("Đã hủy đơn hàng — đảo tồn kho & hủy hóa đơn liên quan.");
      setCancelTarget(null);
      setCancelReason("");
    },
    onError: (err: unknown) => {
      toast.error(`Lỗi: ${err instanceof Error ? err.message : "Lỗi hủy đơn"}`);
    },
  });

  const confirmMutation = useMutation({
    mutationFn: (input: { orderId: number }) => confirmWebOrder({ data: input }),
    onSuccess: async (res) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.orders }),
        qc.invalidateQueries({ queryKey: qk.stock }),
        qc.invalidateQueries({ queryKey: qk.invoices }),
        qc.invalidateQueries({ queryKey: qk.summary }),
      ]);
      toast.success(`Đã xác nhận đơn — xuất hóa đơn ${res.invoiceCode}.`);
      setConfirmTarget(null);
    },
    onError: (err: unknown) => {
      toast.error(`Lỗi: ${err instanceof Error ? err.message : "Lỗi xác nhận đơn"}`);
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (input: { orderId: number; reason?: string }) => rejectWebOrder({ data: input }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.orders });
      toast.success("Đã từ chối đơn hàng.");
      setRejectTarget(null);
      setRejectReason("");
    },
    onError: (err: unknown) => {
      toast.error(`Lỗi: ${err instanceof Error ? err.message : "Lỗi từ chối đơn"}`);
    },
  });

  const dateFilterChips = (
    <div className="flex items-center gap-1 rounded-md border border-border bg-muted/50 p-0.5">
      {DATE_FILTERS.map((f) => {
        const active = range === f.key;
        return (
          <button
            key={f.key}
            type="button"
            onClick={() => setRange(f.key)}
            className={cn(
              "cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {f.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Đơn hàng"
        description="Quản lý đơn tại quầy POS và đơn đặt hàng từ storefront."
        action={
          <Button asChild size="sm" className="gap-1.5">
            <Link to="/ban-hang">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Tạo đơn mới
            </Link>
          </Button>
        }
      />

      <DataTable<OrderDTO>
        rowKey={(r) => String(r.id)}
        data={filtered}
        loading={ordersQ.isLoading}
        error={ordersQ.isError ? "Không tải được danh sách đơn hàng." : null}
        onRetry={() => void ordersQ.refetch()}
        tabs={STATUS_TABS.map((t) => ({ key: t.key, label: t.label, count: counts[t.key] }))}
        activeTab={status}
        onTabChange={(k) => setStatus(k as "all" | OrderStatus)}
        filters={dateFilterChips}
        searchAccessor={(r) => `${r.code} ${r.customerName} ${r.customerPhone}`}
        searchPlaceholder="Tìm mã đơn, khách hàng, SĐT…"
        pageSize={10}
        selectable
        onRowClick={(r) => setSelectedId(r.id)}
        emptyMessage="Không có đơn hàng nào khớp bộ lọc."
        columns={buildColumns(setSelectedId, setCancelTarget, setConfirmTarget, setRejectTarget)}
      />

      {/* Order Detail Side Panel */}
      <Sheet open={!!selected} onOpenChange={(v) => !v && setSelectedId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {selected && (
            <>
              <SheetHeader className="text-left">
                <SheetTitle className="flex items-center gap-2">
                  <span className="font-mono">{selected.code}</span>
                  {statusBadge(selected.status)}
                </SheetTitle>
                <SheetDescription className="tabular-nums">
                  {formatDate(selected.date)} ·{" "}
                  {selected.paymentMethod === "CASH" ? "Tiền mặt" : "Chuyển khoản"} ·{" "}
                  {selected.source === "WEB" ? "Đơn Online" : "Tại quầy"}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-5 space-y-4">
                <div className="rounded-lg border border-border bg-muted/30 p-3.5 text-sm">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {selected.source === "WEB" ? "Thông tin giao hàng" : "Khách hàng"}
                  </p>
                  <p className="mt-1 font-semibold text-foreground">
                    {selected.source === "WEB"
                      ? (selected.recipientName ?? selected.customerName)
                      : selected.customerName}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {selected.source === "WEB"
                      ? (selected.recipientPhone ?? selected.customerPhone)
                      : selected.customerPhone || "Không có SĐT"}
                  </p>
                  {selected.deliveryAddress && (
                    <p className="mt-1 text-xs text-muted-foreground">{selected.deliveryAddress}</p>
                  )}
                  {selected.note && (
                    <p className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
                      Ghi chú: {selected.note}
                    </p>
                  )}
                </div>

                <div className="overflow-hidden rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-border bg-muted/50 hover:bg-muted/50">
                        <TableHead className="h-8 px-3 text-xs">Sản phẩm</TableHead>
                        <TableHead className="h-8 px-3 text-right text-xs">SL</TableHead>
                        <TableHead className="h-8 px-3 text-right text-xs">Đơn giá</TableHead>
                        <TableHead className="h-8 px-3 text-right text-xs">Thành tiền</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selected.items.map((l: OrderItemDTO) => (
                        <TableRow key={l.id} className="border-border">
                          <TableCell className="px-3 py-2 text-sm font-medium text-foreground">
                            {l.name}
                          </TableCell>
                          <TableCell className="px-3 py-2 text-right text-xs text-muted-foreground tabular-nums">
                            {formatNumber(l.qty)} {l.unit}
                          </TableCell>
                          <TableCell className="px-3 py-2 text-right">
                            <MoneyText value={l.price} muted className="text-xs" />
                          </TableCell>
                          <TableCell className="px-3 py-2 text-right">
                            <MoneyText value={l.price * l.qty} className="text-sm font-semibold" />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {(() => {
                  const totals = totalsOf(selected);
                  return (
                    <div className="space-y-1.5 rounded-lg border border-border bg-card p-3.5 text-sm">
                      <SummaryRow label="Tiền hàng" value={formatVND(totals.subtotal)} />
                      {totals.discount > 0 && (
                        <SummaryRow label="Giảm giá" value={`− ${formatVND(totals.discount)}`} />
                      )}
                      {selected.vatPct > 0 && (
                        <SummaryRow
                          label={`VAT ${selected.vatPct}%`}
                          value={formatVND(totals.vat)}
                        />
                      )}
                      <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
                        <span className="font-semibold text-foreground">Tổng cộng</span>
                        <span className="text-lg font-semibold text-primary tabular-nums">
                          {formatVND(totals.total)}
                        </span>
                      </div>
                      <SummaryRow
                        label="Thanh toán"
                        value={selected.payment === "PAID" ? "Đã thanh toán" : "Công nợ"}
                        valueClass={
                          selected.payment === "PAID" ? "text-success" : "text-destructive"
                        }
                      />
                    </div>
                  );
                })()}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  {selected.status === "NEW" && selected.source === "WEB" && (
                    <>
                      <Button
                        variant="outline"
                        className="text-destructive"
                        onClick={() => setRejectTarget(selected)}
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                        Từ chối
                      </Button>
                      <Button onClick={() => setConfirmTarget(selected)}>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        Xác nhận đơn
                      </Button>
                    </>
                  )}
                  {selected.status !== "CANCELLED" && selected.status !== "NEW" && (
                    <Button
                      variant="outline"
                      className="text-destructive"
                      onClick={() => setCancelTarget(selected)}
                    >
                      Hủy đơn
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => void downloadInvoicePDF(selected)}
                  >
                    <Printer className="h-4 w-4" aria-hidden="true" />
                    Tải PDF
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={!!cancelTarget}
        onOpenChange={(v) => {
          if (!v) {
            setCancelTarget(null);
            setCancelReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hủy đơn hàng?</AlertDialogTitle>
            <AlertDialogDescription>
              Đơn <span className="font-mono font-semibold">#{cancelTarget?.code ?? ""}</span> sẽ bị
              hủy, hoàn lại tồn kho và hủy hóa đơn liên quan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Lý do hủy (tùy chọn)…"
            className="min-h-[72px]"
            maxLength={500}
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelMutation.isPending}>Không</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                cancelTarget &&
                cancelMutation.mutate({
                  orderId: cancelTarget.id,
                  reason: cancelReason.trim() || undefined,
                })
              }
              disabled={cancelMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancelMutation.isPending ? "Đang hủy…" : "Hủy đơn"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmTarget} onOpenChange={(v) => !v && setConfirmTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận đơn hàng?</AlertDialogTitle>
            <AlertDialogDescription>
              Đơn <span className="font-mono font-semibold">#{confirmTarget?.code ?? ""}</span> sẽ
              trừ tồn kho và phát hành hóa đơn ngay.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={confirmMutation.isPending}>Không</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmTarget && confirmMutation.mutate({ orderId: confirmTarget.id })}
              disabled={confirmMutation.isPending}
            >
              {confirmMutation.isPending ? "Đang xác nhận…" : "Xác nhận"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!rejectTarget}
        onOpenChange={(v) => {
          if (!v) {
            setRejectTarget(null);
            setRejectReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Từ chối đơn hàng?</AlertDialogTitle>
            <AlertDialogDescription>
              Đơn <span className="font-mono font-semibold">#{rejectTarget?.code ?? ""}</span> sẽ
              chuyển sang trạng thái đã hủy (không ảnh hưởng tồn kho).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Lý do từ chối (tùy chọn)…"
            className="min-h-[72px]"
            maxLength={500}
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rejectMutation.isPending}>Không</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                rejectTarget &&
                rejectMutation.mutate({
                  orderId: rejectTarget.id,
                  reason: rejectReason.trim() || undefined,
                })
              }
              disabled={rejectMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {rejectMutation.isPending ? "Đang từ chối…" : "Từ chối"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function statusBadge(s: OrderStatus) {
  if (s === "DONE") return <StatusBadge variant="done">Hoàn thành</StatusBadge>;
  if (s === "PROCESSING") return <StatusBadge variant="pending">Đang xử lý</StatusBadge>;
  if (s === "NEW") return <StatusBadge variant="info">Chờ xác nhận</StatusBadge>;
  return <StatusBadge variant="neutral">Đã hủy</StatusBadge>;
}

function buildColumns(
  onOpen: (id: number) => void,
  onCancel: (o: OrderDTO) => void,
  onConfirm: (o: OrderDTO) => void,
  onReject: (o: OrderDTO) => void,
): DataTableColumn<OrderDTO>[] {
  return [
    {
      key: "code",
      header: "Mã đơn",
      className: "whitespace-nowrap",
      sortAccessor: (r) => r.code,
      cell: (r) => (
        <button
          type="button"
          onClick={() => onOpen(r.id)}
          className="cursor-pointer font-mono text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {r.code}
        </button>
      ),
    },
    {
      key: "source",
      header: "Nguồn",
      className: "hidden xl:table-cell whitespace-nowrap",
      cell: (r) =>
        r.source === "WEB" ? (
          <StatusBadge variant="info">
            <Globe className="h-3 w-3" aria-hidden="true" />
            Web
          </StatusBadge>
        ) : (
          <span className="text-xs text-muted-foreground">Quầy</span>
        ),
    },
    {
      key: "customer",
      header: "Khách hàng",
      className: "max-w-[120px] sm:max-w-[200px] lg:max-w-[220px] xl:max-w-[260px]",
      sortAccessor: (r) => r.customerName,
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{r.customerName}</p>
          {r.customerPhone && (
            <p className="font-mono text-xs text-muted-foreground tabular-nums">
              {r.customerPhone}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "date",
      header: "Ngày",
      className: "hidden lg:table-cell whitespace-nowrap",
      sortAccessor: (r) => r.date,
      cell: (r) => (
        <span className="text-xs text-muted-foreground tabular-nums">{formatDate(r.date)}</span>
      ),
    },
    {
      key: "items",
      header: "Số SP",
      align: "right",
      className: "hidden xl:table-cell whitespace-nowrap",
      sortAccessor: (r) => totalsOf(r).itemCount,
      cell: (r) => (
        <span className="text-muted-foreground tabular-nums">
          {formatNumber(totalsOf(r).itemCount)}
        </span>
      ),
    },
    {
      key: "total",
      header: "Tổng tiền",
      align: "right",
      className: "whitespace-nowrap",
      sortAccessor: (r) => totalsOf(r).total,
      cell: (r) => <MoneyText value={totalsOf(r).total} className="text-sm font-semibold" />,
    },
    {
      key: "status",
      header: "Trạng thái",
      className: "hidden sm:table-cell whitespace-nowrap",
      cell: (r) => statusBadge(r.status),
    },
    {
      key: "payment",
      header: "Thanh toán",
      className: "hidden lg:table-cell whitespace-nowrap",
      cell: (r) =>
        r.payment === "PAID" ? (
          <StatusBadge variant="done">Đã trả</StatusBadge>
        ) : (
          <StatusBadge variant="danger">Nợ</StatusBadge>
        ),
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
              aria-label={`Thao tác đơn ${r.code}`}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onOpen(r.id)}>
              <Eye className="mr-2 h-4 w-4" aria-hidden="true" />
              Xem chi tiết
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void downloadInvoicePDF(r)}>
              <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
              Tải PDF
            </DropdownMenuItem>
            {r.status === "NEW" && r.source === "WEB" && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => onConfirm(r)}>
                  <Check className="mr-2 h-4 w-4 text-success" aria-hidden="true" />
                  Xác nhận đơn
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onReject(r)}
                >
                  <X className="mr-2 h-4 w-4" aria-hidden="true" />
                  Từ chối đơn
                </DropdownMenuItem>
              </>
            )}
            {r.status !== "CANCELLED" && r.status !== "NEW" && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onCancel(r)}
                >
                  <X className="mr-2 h-4 w-4" aria-hidden="true" />
                  Hủy đơn hàng
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];
}

function SummaryRow({
  label,
  value,
  valueClass,
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn("font-medium text-foreground tabular-nums", valueClass)}>{value}</span>
    </div>
  );
}
