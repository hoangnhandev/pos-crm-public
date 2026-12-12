import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, HandCoins, Search, X } from "lucide-react";

import { PageHeader } from "@/components/common/page-header";
import { StatCard } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { EmptyState } from "@/components/common/empty-state";
import { DateInputVi } from "@/components/common/date-input-vi";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { formatDateVi, formatVND } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import {
  getDebtCustomerDetail,
  getDebtLedger,
  settleDebt,
} from "@/lib/debts.functions";
import type {
  DebtAgingBucketKey,
  DebtCustomerDetailDTO,
  DebtCustomerOrderItem,
  DebtCustomerRow,
  DebtLedgerDTO,
} from "@/lib/types";

export const Route = createFileRoute("/cong-no")({
  head: () => ({
    meta: [
      { title: "Công nợ — Hoàng Nhân POS CRM" },
      { name: "description", content: "Theo dõi tổng nợ, tuổi nợ từng khách và thu hồi công nợ." },
    ],
  }),
  loader: async () => await getDebtLedger(),
  component: DebtPage,
});

function toISODate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getAvatarInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length === 0) return "KH";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

function DebtPage() {
  const initialData = Route.useLoaderData();
  const qc = useQueryClient();

  const { data: ledger, isLoading, isError, refetch } = useQuery<DebtLedgerDTO>({
    queryKey: qk.debts,
    queryFn: () => getDebtLedger(),
    initialData,
  });

  // Client-side search and filters
  const [search, setSearch] = useState("");
  const [selectedTag, setSelectedTag] = useState<"ALL" | "VIP" | "THUONG" | "LE">("ALL");
  const [selectedAging, setSelectedAging] = useState<"ALL" | "OVERDUE" | DebtAgingBucketKey>("ALL");

  // Sheet detail
  const [activeCustomerId, setActiveCustomerId] = useState<number | null>(null);

  // Settle Dialog
  const [settleCustomer, setSettleCustomer] = useState<{
    id: number;
    name: string;
    phone: string;
    tag: string;
  } | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<number[]>([]);
  const [settleDate, setSettleDate] = useState(() => toISODate(new Date()));
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER">("TRANSFER");
  const [note, setNote] = useState("");
  // Chi tiết đơn dùng trong dialog Thu nợ khi mở thẳng từ bảng (không qua Sheet)
  const [settleDetail, setSettleDetail] = useState<DebtCustomerDetailDTO | null>(null);

  // Customer Detail Query for Sheet
  const { data: customerDetail, isLoading: isDetailLoading } = useQuery({
    queryKey: activeCustomerId ? qk.debtCustomer(activeCustomerId) : ["debts", "none"],
    queryFn: () => (activeCustomerId ? getDebtCustomerDetail({ data: { id: activeCustomerId } }) : null),
    enabled: !!activeCustomerId,
  });

  const settleMut = useMutation({
    mutationFn: settleDebt,
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: qk.debts });
      qc.invalidateQueries({ queryKey: qk.orders });
      qc.invalidateQueries({ queryKey: qk.summary });
      qc.invalidateQueries({ queryKey: qk.transactions });
      qc.invalidateQueries({ queryKey: qk.pnlAll });
      if (activeCustomerId) {
        qc.invalidateQueries({ queryKey: qk.debtCustomer(activeCustomerId) });
      }
      setSettleCustomer(null);
      setSettleDetail(null);
      setSelectedOrderIds([]);
      setNote("");
      toast.success(`Đã thu nợ ${res.customerName} — ${formatVND(res.collected)}`);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Không thể thực hiện thu nợ");
    },
  });

  // Helper to open settle dialog
  const openSettleDialog = (
    customer: { id: number; name: string; phone: string; tag: string },
    preselectedOrderIds?: number[],
  ) => {
    setSettleCustomer(customer);
    setSettleDate(toISODate(new Date()));
    setPaymentMethod("TRANSFER");
    setNote("");
    if (preselectedOrderIds && preselectedOrderIds.length > 0) {
      setSelectedOrderIds(preselectedOrderIds);
    } else {
      // Mở từ bảng: tự fetch danh sách đơn cho dialog (query Sheet không chạy)
      void getDebtCustomerDetail({ data: { id: customer.id } }).then((dt) => {
        setSettleDetail(dt);
        setSelectedOrderIds(dt.orders.map((o) => o.orderId));
      });
    }
  };

  const customers = ledger?.customers ?? [];

  // Dialog dùng chi tiết của Sheet nếu cùng khách, ngược lại dùng settleDetail (fetch riêng)
  const dialogDetail =
    customerDetail && customerDetail.customerId === settleCustomer?.id
      ? customerDetail
      : settleDetail && settleDetail.customerId === settleCustomer?.id
        ? settleDetail
        : null;

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      // Search by name or phone
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matchName = c.name.toLowerCase().includes(q);
        const matchPhone = c.phone.toLowerCase().includes(q);
        if (!matchName && !matchPhone) return false;
      }
      // Tag filter
      if (selectedTag !== "ALL" && c.tag !== selectedTag) {
        return false;
      }
      // Aging filter
      if (selectedAging !== "ALL") {
        if (selectedAging === "OVERDUE") {
          if (c.ageDays <= 30) return false;
        } else if (selectedAging === "0-30") {
          if (c.ageDays > 30) return false;
        } else if (selectedAging === "31-60") {
          if (c.ageDays <= 30 || c.ageDays > 60) return false;
        } else if (selectedAging === "61-90") {
          if (c.ageDays <= 60 || c.ageDays > 90) return false;
        } else if (selectedAging === ">90") {
          if (c.ageDays <= 90) return false;
        }
      }
      return true;
    });
  }, [customers, search, selectedTag, selectedAging]);

  // AsOf formatted date
  const asOfFormatted = ledger?.asOf ? formatDateVi(ledger.asOf) : formatDateVi(new Date());

  // Empty state check (when no customer owes anything)
  const isGlobalEmpty = !isLoading && customers.length === 0;

  return (
    <div className="space-y-5 pb-8 sm:pb-0">
      <PageHeader
        title="Công nợ"
        description="Theo dõi tổng nợ, tuổi nợ từng khách và thu hồi công nợ."
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Tổng nợ phải thu"
          value={formatVND(ledger?.totalDebt ?? 0)}
          hint={ledger?.orderCount ? `${ledger.orderCount} đơn chưa thanh toán` : "Không có đơn ghi nợ"}
          tone={ledger && ledger.totalDebt > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Số khách đang nợ"
          value={String(ledger?.customerCount ?? 0)}
          hint={
            ledger && ledger.customerCount > 0
              ? `${customers.filter((c) => c.tag === "VIP").length} VIP · ${customers.filter((c) => c.tag === "THUONG").length} Thường`
              : undefined
          }
        />
        <StatCard
          label="Nợ quá hạn"
          value={formatVND(ledger?.overdueDebt ?? 0)}
          hint={
            ledger && ledger.overdueCustomerCount > 0
              ? `${ledger.overdueCustomerCount} khách · đơn quá 30 ngày`
              : "0 khách · đơn quá 30 ngày"
          }
          tone={ledger && ledger.overdueDebt > 0 ? "danger" : "default"}
        />
      </div>

      {isGlobalEmpty ? (
        <Card className="rounded-lg border border-border bg-card p-12 text-center shadow-none">
          <EmptyState
            icon={HandCoins}
            title="Không có khách nào đang nợ"
            message="Khi bán ghi nợ, đơn chưa thanh toán sẽ xuất hiện tại đây để theo dõi tuổi nợ và thu hồi."
          />
        </Card>
      ) : (
        <>
          {/* Card Tuổi nợ theo đơn */}
          <Card className="rounded-lg border border-border bg-card shadow-none">
            <div className="flex flex-wrap items-center justify-between border-b border-border px-4 py-3 text-xs text-muted-foreground">
              <h2 className="text-sm font-semibold text-foreground">Tuổi nợ theo đơn</h2>
              <span>Tính đến hết ngày {asOfFormatted} · mốc quá hạn &gt; 30 ngày</span>
            </div>
            <CardContent className="p-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {(ledger?.aging ?? []).map((bucket) => {
                  const pct =
                    ledger && ledger.totalDebt > 0
                      ? ((bucket.amount / ledger.totalDebt) * 100).toFixed(1)
                      : "0.0";
                  const isSelected = selectedAging === bucket.bucket;

                  // Label for bucket
                  const labelMap: Record<DebtAgingBucketKey, string> = {
                    "0-30": "0–30 ngày",
                    "31-60": "31–60 ngày",
                    "61-90": "61–90 ngày",
                    ">90": "Trên 90 ngày",
                  };

                  const barColors: Record<DebtAgingBucketKey, string> = {
                    "0-30": "bg-[#15803D]",
                    "31-60": "bg-[#B45309]",
                    "61-90": "bg-[#DC2626]",
                    ">90": "bg-[#991B1B]",
                  };

                  return (
                    <button
                      type="button"
                      key={bucket.bucket}
                      onClick={() =>
                        setSelectedAging((prev) => (prev === bucket.bucket ? "ALL" : bucket.bucket))
                      }
                      className={cn(
                        "flex flex-col justify-between rounded-lg border p-3 text-left transition-colors",
                        isSelected
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "border-border bg-card hover:bg-muted/40",
                      )}
                    >
                      <div className="flex items-center justify-between text-xs font-medium text-foreground">
                        <span>{labelMap[bucket.bucket]}</span>
                        {isSelected && <span className="text-[10px] text-primary font-semibold">Đang lọc</span>}
                      </div>
                      <div className="mt-2 text-base font-bold tabular-nums text-foreground">
                        {formatVND(bucket.amount)}
                      </div>
                      {/* Bar indicator */}
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn("h-full rounded-full transition-all", barColors[bucket.bucket])}
                          style={{ width: `${Math.min(100, Math.max(0, parseFloat(pct)))}%` }}
                        />
                      </div>
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        {bucket.orderCount} đơn · {bucket.customerCount} khách · {pct}%
                      </p>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Panel Table & Filters */}
          <Card className="rounded-lg border border-border bg-card shadow-none">
            <div className="space-y-3 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Tìm theo tên hoặc số điện thoại…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-8 text-xs"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  <span>{filteredCustomers.length} khách</span>
                </div>
              </div>

              {/* Filter Chips */}
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border">
                <div className="flex flex-wrap items-center gap-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedTag("ALL")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedTag === "ALL"
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Tất cả nhóm
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTag("VIP")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedTag === "VIP"
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    VIP
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTag("THUONG")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedTag === "THUONG"
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Thường
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTag("LE")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedTag === "LE"
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Lẻ
                  </button>
                </div>

                <div className="h-4 w-px bg-border hidden sm:block" />

                <div className="flex flex-wrap items-center gap-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedAging("ALL")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedAging === "ALL"
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Mọi tuổi nợ
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedAging("OVERDUE")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedAging === "OVERDUE"
                        ? "bg-destructive text-destructive-foreground"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Quá hạn (&gt;30)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedAging("0-30")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedAging === "0-30"
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    0–30
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedAging("31-60")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedAging === "31-60"
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    31–60
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedAging("61-90")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedAging === "61-90"
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    61–90
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedAging(">90")}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedAging === ">90"
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:text-foreground",
                    )}
                  >
                    &gt;90
                  </button>
                </div>
              </div>
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto border-t border-border">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-xs font-medium text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-4 py-2.5">Khách hàng</th>
                    <th className="px-4 py-2.5">Nhóm</th>
                    <th className="px-4 py-2.5 text-right">Tổng nợ</th>
                    <th className="px-4 py-2.5">Đơn nợ cũ nhất</th>
                    <th className="px-4 py-2.5">Tuổi nợ</th>
                    <th className="px-4 py-2.5">Lần thu gần nhất</th>
                    <th className="px-4 py-2.5">Đơn nợ</th>
                    <th className="px-4 py-2.5 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-sm text-muted-foreground">
                        Không có khách nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    filteredCustomers.map((cust) => {
                      const tagBadge =
                        cust.tag === "VIP"
                          ? { variant: "info" as const, label: "VIP" }
                          : cust.tag === "THUONG"
                            ? { variant: "neutral" as const, label: "Thường" }
                            : { variant: "neutral" as const, label: "Lẻ" };

                      const ageBadge =
                        cust.ageDays > 60
                          ? { variant: "danger" as const, label: `${cust.ageDays} ngày` }
                          : cust.ageDays > 30
                            ? { variant: "pending" as const, label: `${cust.ageDays} ngày` }
                            : { variant: "done" as const, label: `${cust.ageDays} ngày` };

                      return (
                        <tr
                          key={cust.customerId}
                          onClick={() => setActiveCustomerId(cust.customerId)}
                          className="cursor-pointer hover:bg-muted/40 transition-colors"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={cn(
                                  "flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold",
                                  cust.tag === "VIP"
                                    ? "bg-teal-50 text-teal-800 border border-teal-200"
                                    : "bg-muted text-muted-foreground",
                                )}
                              >
                                {getAvatarInitials(cust.name)}
                              </span>
                              <div>
                                <div className="font-medium text-foreground">
                                  {cust.name}
                                  {!cust.active && (
                                    <StatusBadge variant="neutral" className="ml-1.5">
                                      Ngưng hoạt động
                                    </StatusBadge>
                                  )}
                                </div>
                                <div className="text-xs text-muted-foreground tabular-nums">
                                  {cust.phone}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge variant={tagBadge.variant}>{tagBadge.label}</StatusBadge>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-warning tabular-nums">
                            {formatVND(cust.totalDebt)}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                            {formatDateVi(cust.oldestOrderDate)}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge variant={ageBadge.variant}>{ageBadge.label}</StatusBadge>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                            {cust.lastCollectionDate ? formatDateVi(cust.lastCollectionDate) : "—"}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {cust.unpaidOrderCount} đơn
                          </td>
                          <td
                            className="px-4 py-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-primary hover:text-primary hover:bg-primary/10"
                              onClick={() =>
                                openSettleDialog({
                                  id: cust.customerId,
                                  name: cust.name,
                                  phone: cust.phone,
                                  tag: cust.tag,
                                })
                              }
                            >
                              Thu nợ
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="block sm:hidden divide-y divide-border border-t border-border">
              {filteredCustomers.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  Không có khách nào khớp bộ lọc.
                </div>
              ) : (
                filteredCustomers.map((cust) => {
                  const tagBadge =
                    cust.tag === "VIP"
                      ? { variant: "info" as const, label: "VIP" }
                      : cust.tag === "THUONG"
                        ? { variant: "neutral" as const, label: "Thường" }
                        : { variant: "neutral" as const, label: "Lẻ" };

                  const ageBadge =
                    cust.ageDays > 60
                      ? { variant: "danger" as const, label: `${cust.ageDays} ngày` }
                      : cust.ageDays > 30
                        ? { variant: "pending" as const, label: `${cust.ageDays} ngày` }
                        : { variant: "done" as const, label: `${cust.ageDays} ngày` };

                  return (
                    <div
                      key={cust.customerId}
                      onClick={() => setActiveCustomerId(cust.customerId)}
                      className="p-4 space-y-3 active:bg-muted/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold",
                              cust.tag === "VIP"
                                ? "bg-teal-50 text-teal-800 border border-teal-200"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            {getAvatarInitials(cust.name)}
                          </span>
                          <div>
                            <div className="font-medium text-foreground text-sm">
                              {cust.name}
                              {!cust.active && (
                                <StatusBadge variant="neutral" className="ml-1.5">
                                  Ngưng hoạt động
                                </StatusBadge>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {cust.phone}
                            </div>
                          </div>
                        </div>
                        <div className="text-sm font-semibold text-warning tabular-nums">
                          {formatVND(cust.totalDebt)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <StatusBadge variant={tagBadge.variant}>{tagBadge.label}</StatusBadge>
                        <StatusBadge variant={ageBadge.variant}>{ageBadge.label}</StatusBadge>
                        <span>Đơn cũ nhất: {formatDateVi(cust.oldestOrderDate)}</span>
                      </div>

                      <div className="flex justify-end pt-1" onClick={(e) => e.stopPropagation()}>
                        <Button
                          size="sm"
                          className="h-8 text-xs gap-1"
                          onClick={() =>
                            openSettleDialog({
                              id: cust.customerId,
                              name: cust.name,
                              phone: cust.phone,
                              tag: cust.tag,
                            })
                          }
                        >
                          Thu nợ
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </>
      )}

      {/* Customer Debt Detail Sheet */}
      <Sheet open={!!activeCustomerId} onOpenChange={(o) => !o && setActiveCustomerId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {customerDetail && (
            <div className="space-y-5">
              <SheetHeader className="text-left">
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold",
                      customerDetail.tag === "VIP"
                        ? "bg-teal-50 text-teal-800 border border-teal-200"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {getAvatarInitials(customerDetail.name)}
                  </span>
                  <div>
                    <SheetTitle className="flex flex-wrap items-center gap-1.5 text-base font-semibold">
                      {customerDetail.name}
                      {!customerDetail.active && (
                        <StatusBadge variant="neutral">Ngưng hoạt động</StatusBadge>
                      )}
                    </SheetTitle>
                    <SheetDescription className="text-xs text-muted-foreground">
                      {customerDetail.phone}
                      {customerDetail.address ? ` · ${customerDetail.address}` : ""}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <dl className="divide-y divide-border rounded-lg border border-border bg-card text-xs">
                <div className="flex justify-between px-3 py-2.5">
                  <dt className="text-muted-foreground">Nhóm</dt>
                  <dd>
                    <StatusBadge variant={customerDetail.tag === "VIP" ? "info" : "neutral"}>
                      {customerDetail.tag === "VIP" ? "VIP" : customerDetail.tag === "THUONG" ? "Thường" : "Lẻ"}
                    </StatusBadge>
                  </dd>
                </div>
                <div className="flex justify-between px-3 py-2.5">
                  <dt className="text-muted-foreground">Tổng nợ</dt>
                  <dd className="font-semibold text-warning tabular-nums">
                    {formatVND(customerDetail.totalDebt)}
                  </dd>
                </div>
                <div className="flex justify-between px-3 py-2.5">
                  <dt className="text-muted-foreground">Đơn nợ cũ nhất</dt>
                  <dd className="tabular-nums">
                    {customerDetail.oldestOrderDate ? formatDateVi(customerDetail.oldestOrderDate) : "—"}
                  </dd>
                </div>
                <div className="flex justify-between px-3 py-2.5">
                  <dt className="text-muted-foreground">Tuổi nợ</dt>
                  <dd>
                    <StatusBadge
                      variant={
                        customerDetail.ageDays > 60
                          ? "danger"
                          : customerDetail.ageDays > 30
                            ? "pending"
                            : "done"
                      }
                    >
                      {customerDetail.ageDays} ngày
                    </StatusBadge>
                  </dd>
                </div>
                <div className="flex justify-between px-3 py-2.5">
                  <dt className="text-muted-foreground">Lần thu gần nhất</dt>
                  <dd className="tabular-nums">
                    {customerDetail.lastCollectionDate
                      ? formatDateVi(customerDetail.lastCollectionDate)
                      : "—"}
                  </dd>
                </div>
              </dl>

              {/* Order List */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Đơn chưa thanh toán ({customerDetail.orders.length})
                </h3>
                <div className="space-y-2">
                  {customerDetail.orders.map((ord) => (
                    <div
                      key={ord.orderId}
                      className="flex items-center justify-between rounded-lg border border-border bg-card p-3 text-xs"
                    >
                      <div>
                        <div className="font-mono font-semibold text-primary">{ord.code}</div>
                        <div className="mt-0.5 text-muted-foreground tabular-nums">
                          {formatDateVi(ord.date)} · {ord.paymentMethod === "CASH" ? "Tiền mặt" : "Chuyển khoản"} · {ord.ageDays} ngày
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-semibold text-warning tabular-nums">
                          {formatVND(ord.total)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {customerDetail.totalDebt > 0 && (
                <div className="pt-2">
                  <Button
                    className="w-full"
                    onClick={() => {
                      const cId = customerDetail.customerId;
                      const cName = customerDetail.name;
                      const cPhone = customerDetail.phone;
                      const cTag = customerDetail.tag;
                      const allOrderIds = customerDetail.orders.map((o) => o.orderId);
                      setActiveCustomerId(null);
                      openSettleDialog(
                        { id: cId, name: cName, phone: cPhone, tag: cTag },
                        allOrderIds,
                      );
                    }}
                  >
                    Thu hết {formatVND(customerDetail.totalDebt)}
                  </Button>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Settle Debt Dialog */}
      <Dialog
        open={!!settleCustomer}
        onOpenChange={(o) => {
          if (!o) {
            setSettleCustomer(null);
            setSettleDetail(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          {settleCustomer && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (selectedOrderIds.length === 0) {
                  toast.error("Vui lòng chọn ít nhất 1 đơn hàng để thu nợ");
                  return;
                }
                settleMut.mutate({
                  data: {
                    orderIds: selectedOrderIds,
                    date: settleDate,
                    paymentMethod,
                    note: note.trim() || undefined,
                  },
                });
              }}
              className="space-y-4"
            >
              <DialogHeader>
                <DialogTitle>Thu nợ</DialogTitle>
                <DialogDescription className="text-xs">
                  {settleCustomer.name} · {settleCustomer.tag === "VIP" ? "VIP" : settleCustomer.tag === "THUONG" ? "Thường" : "Lẻ"} · {settleCustomer.phone}
                </DialogDescription>
              </DialogHeader>

              {/* Order selection */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Đơn sẽ thu hết</Label>
                <div className="max-h-48 overflow-y-auto space-y-1.5 rounded-md border border-border p-2">
                  {/* Fetch detail if not already loaded or render selected */}
                  {dialogDetail ? (
                    dialogDetail.orders.map((ord) => {
                      const checked = selectedOrderIds.includes(ord.orderId);
                      return (
                        <label
                          key={ord.orderId}
                          className="flex items-center justify-between gap-2 rounded p-1.5 hover:bg-muted/50 cursor-pointer text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedOrderIds((prev) => [...prev, ord.orderId]);
                                } else {
                                  setSelectedOrderIds((prev) =>
                                    prev.filter((id) => id !== ord.orderId),
                                  );
                                }
                              }}
                              className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                            />
                            <div>
                              <div className="font-mono font-semibold text-primary">{ord.code}</div>
                              <div className="text-[11px] text-muted-foreground tabular-nums">
                                {formatDateVi(ord.date)} · {ord.ageDays} ngày
                              </div>
                            </div>
                          </div>
                          <div className="font-medium text-warning tabular-nums">
                            {formatVND(ord.total)}
                          </div>
                        </label>
                      );
                    })
                  ) : (
                    <div className="p-2 text-center text-xs text-muted-foreground">
                      Đang tải danh sách đơn…
                    </div>
                  )}
                </div>
              </div>

              {/* Total collection calculation */}
              {dialogDetail && (
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
                  <span className="font-medium text-muted-foreground">Tổng thu</span>
                  <span className="text-sm font-bold tabular-nums text-foreground">
                    {formatVND(
                      dialogDetail.orders
                        .filter((o) => selectedOrderIds.includes(o.orderId))
                        .reduce((s, o) => s + o.total, 0),
                    )}
                  </span>
                </div>
              )}

              {/* Payment Method */}
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Hình thức</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("CASH")}
                    className={cn(
                      "flex items-center justify-center rounded-md border py-2 text-xs font-medium transition-colors",
                      paymentMethod === "CASH"
                        ? "border-primary bg-primary/10 text-primary font-semibold"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/40",
                    )}
                  >
                    Tiền mặt
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("TRANSFER")}
                    className={cn(
                      "flex items-center justify-center rounded-md border py-2 text-xs font-medium transition-colors",
                      paymentMethod === "TRANSFER"
                        ? "border-primary bg-primary/10 text-primary font-semibold"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/40",
                    )}
                  >
                    Chuyển khoản
                  </button>
                </div>
              </div>

              {/* Collection date */}
              <div className="space-y-1.5">
                <Label htmlFor="settle-date" className="text-xs font-medium">
                  Ngày thu
                </Label>
                <DateInputVi
                  id="settle-date"
                  value={settleDate}
                  onChange={setSettleDate}
                  className="w-full text-xs"
                />
              </div>

              {/* Note */}
              <div className="space-y-1.5">
                <Label htmlFor="settle-note" className="text-xs font-medium">
                  Ghi chú
                </Label>
                <Textarea
                  id="settle-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ví dụ: khách chuyển khoản Vietcombank…"
                  className="text-xs min-h-[60px]"
                />
              </div>

              {/* Explanatory notice */}
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Phiên bản này thu hết số tiền của từng đơn đã chọn. Hệ thống ghi sổ thu danh mục “Thu khách” và đánh dấu đơn là Đã thanh toán. Khoản thu này không tính vào doanh thu P&amp;L (doanh thu đã ghi theo ngày đơn).
              </p>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSettleCustomer(null)}
                  disabled={settleMut.isPending}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  disabled={settleMut.isPending || selectedOrderIds.length === 0}
                >
                  {settleMut.isPending ? "Đang xử lý…" : "Xác nhận thu nợ"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
