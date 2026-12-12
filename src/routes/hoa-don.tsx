import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, FileText, MoreHorizontal, Printer, XCircle } from "lucide-react";

import { PageHeader } from "@/components/common/page-header";
import { WithlyLogo } from "@/components/common/withly-logo";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate, formatNumber, formatVND, formatPhoneVi, formatVndInWords } from "@/lib/format";
import { computeOrderTotals } from "@/lib/order-totals";
import { qk } from "@/lib/query-keys";
import { downloadInvoicePDF } from "@/lib/pdf-invoice";
import { STORE_INFO } from "@/lib/store-info";
import { getInvoices, voidInvoice, createCreditNote } from "@/lib/invoices.functions";
import { getOrder } from "@/lib/orders.functions";
import type { InvoiceDTO, OrderDTO } from "@/lib/types";

export const Route = createFileRoute("/hoa-don")({
  head: () => ({ meta: [{ title: "Hóa đơn — Hoàng Nhân POS CRM" }] }),
  loader: async () => await getInvoices(),
  component: InvoicesPage,
});

type InvoiceFilter = "all" | "valid" | "void";

function InvoicesPage() {
  const loaderData = Route.useLoaderData();
  const qc = useQueryClient();

  const invoicesQ = useQuery({
    queryKey: qk.invoices,
    queryFn: getInvoices,
    initialData: loaderData,
  });

  const invoices = invoicesQ.data ?? [];
  const [filter, setFilter] = useState<InvoiceFilter>("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const counts = useMemo(() => {
    const valid = invoices.filter((i) => i.status === "VALID").length;
    const voided = invoices.filter((i) => i.status === "VOID").length;
    return { all: invoices.length, valid, void: voided };
  }, [invoices]);

  const filtered = useMemo(() => {
    return invoices.filter((inv) => {
      if (filter === "all") return true;
      if (filter === "void") return inv.status === "VOID";
      return inv.status === "VALID";
    });
  }, [invoices, filter]);

  const selected = invoices.find((i) => i.id === selectedId) ?? null;

  const voidMutation = useMutation({
    mutationFn: (input: { invoiceId: number; reason: string }) => voidInvoice({ data: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.invoices });
      toast.success("Đã hủy hóa đơn.");
      setSelectedId(null);
    },
    onError: (err: unknown) => {
      toast.error(`Lỗi: ${err instanceof Error ? err.message : "Lỗi hủy hóa đơn"}`);
    },
  });

  const creditMutation = useMutation({
    mutationFn: (parentInvoiceId: number) => createCreditNote({ data: { parentInvoiceId } }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: qk.invoices });
      toast.success(`Đã tạo hóa đơn điều chỉnh giảm ${res.code}.`);
    },
    onError: (err: unknown) => {
      toast.error(`Lỗi: ${err instanceof Error ? err.message : "Lỗi tạo hóa đơn điều chỉnh"}`);
    },
  });

  return (
    <>
      <PageHeader title="Hóa đơn" description="Hóa đơn bán hàng và chứng từ đã phát hành." />

      <DataTable<InvoiceDTO>
        rowKey={(r) => String(r.id)}
        data={filtered}
        loading={invoicesQ.isLoading}
        error={invoicesQ.isError ? "Không tải được danh sách hóa đơn." : null}
        onRetry={() => void invoicesQ.refetch()}
        tabs={[
          { key: "all", label: "Tất cả", count: counts.all },
          { key: "valid", label: "Hợp lệ", count: counts.valid },
          { key: "void", label: "Đã hủy", count: counts.void },
        ]}
        activeTab={filter}
        onTabChange={(k) => setFilter(k as InvoiceFilter)}
        searchAccessor={(r) => `${r.code} ${r.orderCode} ${r.customerName} ${r.customerPhone}`}
        searchPlaceholder="Tìm số HĐ, mã đơn, khách hàng…"
        pageSize={10}
        selectable
        onRowClick={(r) => setSelectedId(r.id)}
        emptyMessage={
          filter === "all" ? "Chưa có hóa đơn nào." : "Không có hóa đơn nào khớp bộ lọc."
        }
        columns={buildColumns(setSelectedId)}
      />

      <InvoicePreviewSheet
        invoice={selected}
        open={!!selected}
        onOpenChange={(v) => !v && setSelectedId(null)}
        voiding={voidMutation.isPending}
        crediting={creditMutation.isPending}
        onVoid={(reason) => selected && voidMutation.mutate({ invoiceId: selected.id, reason })}
        onCredit={() => selected && creditMutation.mutate(selected.id)}
      />
    </>
  );
}

function buildColumns(onOpen: (id: number) => void): DataTableColumn<InvoiceDTO>[] {
  return [
    {
      key: "code",
      header: "Số HĐ",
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
      key: "order",
      header: "Mã đơn",
      className: "hidden xl:table-cell whitespace-nowrap",
      cell: (r) => <span className="font-mono text-xs text-muted-foreground">{r.orderCode}</span>,
    },
    {
      key: "customer",
      header: "Khách hàng",
      className: "max-w-[96px] sm:max-w-[200px] lg:max-w-[220px] xl:max-w-[260px]",
      sortAccessor: (r) => r.customerName,
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{r.customerName}</p>
          {r.customerPhone && (
            <p className="truncate font-mono text-xs text-muted-foreground tabular-nums">
              {formatPhoneVi(r.customerPhone)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "date",
      header: "Ngày phát hành",
      className: "hidden lg:table-cell whitespace-nowrap",
      sortAccessor: (r) => r.issuedAt,
      cell: (r) => (
        <span className="text-xs text-muted-foreground tabular-nums">{formatDate(r.issuedAt)}</span>
      ),
    },
    {
      key: "total",
      header: "Tổng tiền",
      align: "right",
      className: "whitespace-nowrap",
      sortAccessor: (r) => r.total,
      cell: (r) => (
        <span className="text-sm font-semibold text-foreground tabular-nums">
          {formatVND(r.total)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Trạng thái",
      className: "hidden sm:table-cell whitespace-nowrap",
      cell: (r) => {
        if (r.status === "VOID") return <StatusBadge variant="neutral">Đã hủy</StatusBadge>;
        if (r.parentInvoiceId !== null)
          return <StatusBadge variant="info">Điều chỉnh giảm</StatusBadge>;
        return <StatusBadge variant="done">Hợp lệ</StatusBadge>;
      },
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
              aria-label={`Thao tác hóa đơn ${r.code}`}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onOpen(r.id)}>
              <Eye className="mr-2 h-4 w-4" aria-hidden="true" />
              Xem hóa đơn
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={async () => {
                try {
                  const order = await getOrder({ data: { id: r.orderId } });
                  await downloadInvoicePDF(order, r);
                } catch (err) {
                  toast.error(`Lỗi: ${err instanceof Error ? err.message : "Không tải được PDF"}`);
                }
              }}
            >
              <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
              In / Tải PDF
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];
}

function InvoicePreviewSheet({
  invoice,
  open,
  onOpenChange,
  voiding,
  crediting,
  onVoid,
  onCredit,
}: {
  invoice: InvoiceDTO | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  voiding: boolean;
  crediting: boolean;
  onVoid: (reason: string) => void;
  onCredit: () => void;
}) {
  const orderQ = useQuery({
    queryKey: ["order", invoice?.orderId],
    queryFn: () => getOrder({ data: { id: invoice!.orderId } }),
    enabled: !!invoice,
  });
  const order = orderQ.data ?? null;

  const [voidOpen, setVoidOpen] = useState(false);
  const [reason, setReason] = useState("");

  function confirmVoid() {
    const trimmed = reason.trim();
    if (!trimmed) {
      toast.error("Vui lòng nhập lý do hủy hóa đơn.");
      return;
    }
    onVoid(trimmed);
    setReason("");
    setVoidOpen(false);
  }

  async function handlePrint() {
    if (!invoice) return;
    try {
      const od = order ?? (await orderQ.refetch()).data;
      if (!od) throw new Error("Chưa tải xong đơn hàng");
      await downloadInvoicePDF(od, invoice);
    } catch (err) {
      toast.error(`Lỗi: ${err instanceof Error ? err.message : "Không tải được PDF"}`);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        {invoice && (
          <>
            <SheetHeader className="text-left">
              <SheetTitle className="flex flex-wrap items-center gap-2">
                <span className="font-mono">{invoice.code}</span>
                {invoice.status === "VOID" ? (
                  <StatusBadge variant="neutral">Đã hủy</StatusBadge>
                ) : invoice.parentInvoiceId !== null ? (
                  <StatusBadge variant="info">Điều chỉnh giảm</StatusBadge>
                ) : (
                  <StatusBadge variant="done">Hợp lệ</StatusBadge>
                )}
              </SheetTitle>
              <SheetDescription className="tabular-nums">
                Đơn {invoice.orderCode} · Phát hành {formatDate(invoice.issuedAt)}
              </SheetDescription>
            </SheetHeader>

            <div className="mt-4 flex flex-wrap gap-2">
              {invoice.status === "VALID" && invoice.parentInvoiceId === null && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={crediting}
                    onClick={onCredit}
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    {crediting ? "Đang tạo…" : "Hóa đơn điều chỉnh"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 text-destructive hover:text-destructive"
                    onClick={() => setVoidOpen(true)}
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Hủy hóa đơn
                  </Button>
                </>
              )}
              <Button
                size="sm"
                className="ml-auto gap-1.5"
                onClick={handlePrint}
                disabled={orderQ.isLoading}
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                In / Tải PDF
              </Button>
            </div>

            <div className="mt-5 rounded-lg border border-border bg-muted/40 p-4">
              {order ? (
                <InvoicePaper invoice={invoice} order={order} />
              ) : (
                <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
                  Đang tải hóa đơn…
                </div>
              )}
            </div>
          </>
        )}
      </SheetContent>

      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogTitle>Hủy hóa đơn {invoice?.code}</DialogTitle>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              Hóa đơn sau khi hủy không thể hoàn tác. Vui lòng nhập lý do hủy (bắt buộc).
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="void-reason">Lý do hủy</Label>
              <Input
                id="void-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="VD: Sai thông tin khách hàng…"
                autoFocus
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setVoidOpen(false);
                setReason("");
              }}
              disabled={voiding}
            >
              Hủy bỏ
            </Button>
            <Button
              variant="destructive"
              disabled={voiding || !reason.trim()}
              onClick={confirmVoid}
            >
              {voiding ? "Đang hủy…" : "Xác nhận hủy"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Sheet>
  );
}

function InvoicePaper({ invoice, order }: { invoice: InvoiceDTO; order: OrderDTO }) {
  const totals = computeOrderTotals({
    items: order.items.map((i) => ({ qty: i.qty, price: i.price })),
    discount: order.discount,
    vatPct: order.vatPct,
  });
  const isVoid = invoice.status === "VOID";
  const isCredit = invoice.parentInvoiceId !== null;
  const isDebt = order.payment === "DEBT";

  return (
    <div className="relative rounded-lg border border-border bg-card p-6 text-foreground">
      {isVoid && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rotate-[-18deg] rounded border-4 border-destructive/60 px-5 py-1.5 text-2xl font-bold tracking-widest text-destructive/60">
            ĐÃ HỦY
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-primary pb-4">
        <div>
          <WithlyLogo size="sm" subtitle={STORE_INFO.subtitle} />
          <p className="mt-2 text-xs text-muted-foreground">
            {STORE_INFO.address} · Hotline: {STORE_INFO.hotline}
          </p>
        </div>
        <div className="text-right">
          <h2 className="text-sm font-bold uppercase tracking-wide text-foreground">
            {isCredit ? "Hóa đơn điều chỉnh giảm" : "Hóa đơn bán hàng"}
          </h2>
          <p className="mt-0.5 font-mono text-sm font-semibold text-primary">{invoice.code}</p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {formatDate(invoice.issuedAt)} · Đơn {invoice.orderCode}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4 rounded-md bg-muted/50 p-3 text-xs">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Khách hàng
          </p>
          <p className="mt-0.5 text-sm font-semibold text-foreground">{invoice.customerName}</p>
          {invoice.customerPhone && (
            <p className="mt-0.5 text-muted-foreground tabular-nums">
              SĐT {formatPhoneVi(invoice.customerPhone)}
            </p>
          )}
          {invoice.customerAddress && (
            <p className="mt-0.5 text-muted-foreground">{invoice.customerAddress}</p>
          )}
        </div>
        <div className="text-right">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Thanh toán
          </p>
          <div className="mt-1 inline-block border border-foreground px-2 py-0.5 font-semibold text-foreground">
            {isDebt ? "Còn công nợ" : "Đã thanh toán"}
          </div>
          <p className="mt-1 text-muted-foreground">
            {order.paymentMethod === "CASH" ? "Tiền mặt" : "Chuyển khoản"}
          </p>
          {isDebt && (
            <p className="mt-0.5 font-semibold text-primary tabular-nums">
              {formatVND(totals.total)}
            </p>
          )}
        </div>
      </div>

      {order.note && order.note.trim() && (
        <p className="mt-3 text-xs text-muted-foreground">
          <strong className="text-foreground">Ghi chú:</strong> {order.note.trim()}
        </p>
      )}

      {order.source === "WEB" &&
        (order.recipientName || order.recipientPhone || order.deliveryAddress) && (
          <div className="mt-3 rounded border border-border/80 bg-muted/30 p-2 text-xs">
            <span className="font-semibold text-muted-foreground">Giao hàng: </span>
            <span className="text-foreground">
              {order.recipientName && `${order.recipientName} `}
              {order.recipientPhone && `(${formatPhoneVi(order.recipientPhone)}) `}
              {order.deliveryAddress && `— ${order.deliveryAddress}`}
            </span>
          </div>
        )}

      <table className="mt-4 w-full border-collapse text-xs">
        <thead>
          <tr className="border-y border-border bg-muted/50 text-xs text-muted-foreground">
            <th className="w-8 px-1.5 py-1.5 text-left font-medium">#</th>
            <th className="px-1.5 py-1.5 text-left font-medium">Sản phẩm</th>
            <th className="px-1.5 py-1.5 text-right font-medium">SL</th>
            <th className="px-1.5 py-1.5 text-right font-medium">Đơn giá</th>
            <th className="px-1.5 py-1.5 text-right font-medium">Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((l, i) => (
            <tr key={i} className="border-b border-border/60">
              <td className="px-1.5 py-1.5 text-muted-foreground tabular-nums">{i + 1}</td>
              <td className="px-1.5 py-1.5 font-medium text-foreground">{l.name}</td>
              <td className="px-1.5 py-1.5 text-right text-muted-foreground tabular-nums">
                {formatNumber(l.qty)} {l.unit}
              </td>
              <td className="px-1.5 py-1.5 text-right text-muted-foreground tabular-nums">
                {formatVND(l.price)}
              </td>
              <td className="px-1.5 py-1.5 text-right font-medium text-foreground tabular-nums">
                {formatVND(l.price * l.qty)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-4 ml-auto w-full max-w-[280px] space-y-1 text-xs">
        <div className="flex justify-between text-muted-foreground">
          <span>Tiền hàng</span>
          <span className="tabular-nums">{formatVND(totals.subtotal)}</span>
        </div>
        {totals.discount > 0 && (
          <div className="flex justify-between text-muted-foreground">
            <span>Giảm giá</span>
            <span className="tabular-nums">−{formatVND(totals.discount)}</span>
          </div>
        )}
        {(order.vatPct > 0 || totals.vat > 0) && (
          <div className="flex justify-between text-muted-foreground">
            <span>VAT {order.vatPct}%</span>
            <span className="tabular-nums">{formatVND(totals.vat)}</span>
          </div>
        )}
        <div className="mt-1.5 flex items-center justify-between border-t-2 border-primary pt-1.5">
          <span className="text-sm font-semibold text-foreground">Tổng cộng</span>
          <span className="text-base font-bold text-primary tabular-nums">
            {formatVND(totals.total)}
          </span>
        </div>
        <p className="mt-2 text-left text-[11px] leading-relaxed text-muted-foreground">
          <strong className="font-semibold text-foreground">Bằng chữ: </strong>
          {formatVndInWords(totals.total)}
        </p>
      </div>

      {isVoid && invoice.voidedAt && (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
          <p>
            <span className="font-semibold">Đã hủy:</span> {formatDate(invoice.voidedAt)}
          </p>
          {invoice.voidReason && (
            <p>
              <span className="font-semibold">Lý do:</span> {invoice.voidReason}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
