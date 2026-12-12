import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDownCircle,
  ArrowRight,
  ArrowUpCircle,
  Download,
  Eye,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

import { PageHeader } from "@/components/common/page-header";
import { StatCard } from "@/components/common/stat-card";
import { DateInputVi } from "@/components/common/date-input-vi";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { cn } from "@/lib/utils";
import { formatDateVi, formatVND } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import {
  createTransaction,
  deleteTransaction,
  getTransactions,
  updateTransaction,
} from "@/lib/transactions.functions";
import { getPnL } from "@/lib/reports.functions";
import type { TransactionDTO } from "@/lib/types";

export const Route = createFileRoute("/dong-tien")({
  head: () => ({ meta: [{ title: "Dòng tiền — Hoàng Nhân POS CRM" }] }),
  loader: async () => {
    const transactions = await getTransactions();
    return { transactions };
  },
  component: CashflowPage,
});

const CATEGORY_SUGGESTIONS = [
  "Lương",
  "Điện",
  "Kho lạnh",
  "Bao bì",
  "Vận chuyển",
  "Thuế",
  "Thu khách",
  "Khác",
];

function CashflowPage() {
  const loaderData = Route.useLoaderData();
  const qc = useQueryClient();

  const txQ = useQuery({
    queryKey: qk.transactions,
    queryFn: getTransactions,
    initialData: loaderData.transactions,
  });

  const transactions = txQ.data ?? [];

  // P&L range (default = current month)
  const today = new Date();
  const monthStart = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
  const [pnlStart, setPnlStart] = useState(monthStart);
  const [pnlEnd, setPnlEnd] = useState(toISODate(today));
  const pnlRange = `${pnlStart}_${pnlEnd}`;
  const { data: pnl } = useQuery({
    queryKey: qk.pnl(pnlRange),
    queryFn: () => getPnL({ data: { start: pnlStart, end: pnlEnd } }),
  });

  const [typeFilter, setTypeFilter] = useState<"all" | "INCOME" | "EXPENSE">("all");
  const [openCreate, setOpenCreate] = useState(false);
  const [detailTxn, setDetailTxn] = useState<TransactionDTO | null>(null);
  const [editing, setEditing] = useState<TransactionDTO | null>(null);
  const [deleting, setDeleting] = useState<TransactionDTO | null>(null);

  const createMut = useMutation({
    mutationFn: createTransaction,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.transactions });
      qc.invalidateQueries({ queryKey: qk.summary });
      qc.invalidateQueries({ queryKey: qk.pnlAll });
      setOpenCreate(false);
      toast.success("Đã thêm giao dịch");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể thêm giao dịch")),
  });
  const updateMut = useMutation({
    mutationFn: updateTransaction,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.transactions });
      qc.invalidateQueries({ queryKey: qk.summary });
      qc.invalidateQueries({ queryKey: qk.pnlAll });
      setEditing(null);
      toast.success("Đã cập nhật giao dịch");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể cập nhật")),
  });
  const deleteMut = useMutation({
    mutationFn: deleteTransaction,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.transactions });
      qc.invalidateQueries({ queryKey: qk.summary });
      qc.invalidateQueries({ queryKey: qk.pnlAll });
      setDeleting(null);
      setDetailTxn(null);
      toast.success("Đã xóa giao dịch");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể xóa giao dịch")),
  });

  const summary = useMemo(() => {
    let thu = 0;
    let chi = 0;
    for (const t of transactions) {
      if (t.type === "INCOME") thu += t.amount;
      else chi += t.amount;
    }
    return { thu, chi, rong: thu - chi };
  }, [transactions]);

  const filteredTxns = useMemo(() => {
    if (typeFilter === "all") return transactions;
    return transactions.filter((t) => t.type === typeFilter);
  }, [transactions, typeFilter]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dòng tiền"
        description="Sổ thu chi tiền mặt và chuyển khoản ngoài bán hàng."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled className="gap-1.5">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Xuất báo cáo
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => setOpenCreate(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Thêm giao dịch
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Tổng tiền thu" value={formatVND(summary.thu)} tone="success" />
        <StatCard label="Tổng tiền chi" value={formatVND(summary.chi)} tone="danger" />
        <StatCard
          label="Dòng tiền ròng"
          value={formatVND(summary.rong)}
          tone={summary.rong >= 0 ? "success" : "danger"}
        />
      </div>

      <div className="space-y-4">
        {/* Lean P&L summary strip with link to /bao-cao */}
        <Card className="rounded-lg border border-border bg-card p-3 shadow-none">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-foreground">Lợi nhuận ròng kỳ này:</span>
              <span
                className={cn(
                  "font-bold tabular-nums",
                  (pnl?.netProfit ?? 0) >= 0 ? "text-success" : "text-destructive",
                )}
              >
                {(pnl?.netProfit ?? 0) < 0 ? "−" : ""} {formatVND(Math.abs(pnl?.netProfit ?? 0))}
              </span>
              <span className="text-muted-foreground">
                ({formatDateVi(pnlStart)} → {formatDateVi(pnlEnd)})
              </span>
            </div>
            <Link
              to="/bao-cao"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Xem báo cáo đầy đủ
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>

        {/* Transactions DataTable */}
        <DataTable<TransactionDTO>
          rowKey={(r) => String(r.id)}
          data={filteredTxns}
          loading={txQ.isLoading}
          error={txQ.isError ? "Không tải được danh sách giao dịch." : null}
          onRetry={() => void txQ.refetch()}
          tabs={[
            { key: "all", label: "Tất cả", count: transactions.length },
            {
              key: "INCOME",
              label: "Khoản thu",
              count: transactions.filter((t) => t.type === "INCOME").length,
            },
            {
              key: "EXPENSE",
              label: "Khoản chi",
              count: transactions.filter((t) => t.type === "EXPENSE").length,
            },
          ]}
          activeTab={typeFilter}
          onTabChange={(k) => setTypeFilter(k as "all" | "INCOME" | "EXPENSE")}
          searchAccessor={(r) => `${r.category} ${r.note ?? ""}`}
          searchPlaceholder="Tìm theo danh mục hoặc ghi chú…"
          pageSize={10}
          selectable
          onRowClick={(t) => setDetailTxn(t)}
          emptyMessage={
            typeFilter === "all"
              ? "Chưa có giao dịch nào. Bấm “Thêm giao dịch” để bắt đầu."
              : "Không có giao dịch nào khớp bộ lọc."
          }
          columns={buildColumns(setDetailTxn, setEditing, setDeleting)}
        />
      </div>

      {/* Transaction detail Sheet */}
      <Sheet open={!!detailTxn} onOpenChange={(o) => !o && setDetailTxn(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {detailTxn && (
            <>
              <SheetHeader className="text-left">
                <SheetTitle className="flex items-center gap-2">
                  <span>{detailTxn.category}</span>
                  <StatusBadge variant={detailTxn.type === "INCOME" ? "done" : "danger"}>
                    {detailTxn.type === "INCOME" ? "Thu" : "Chi"}
                  </StatusBadge>
                </SheetTitle>
                <SheetDescription className="tabular-nums">
                  Ngày ghi nhận: {formatDateVi(detailTxn.date)}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-5 space-y-4">
                <dl className="divide-y divide-border rounded-lg border border-border bg-card text-sm">
                  <div className="flex justify-between px-3 py-2.5">
                    <dt className="text-muted-foreground">Số tiền</dt>
                    <dd
                      className={cn(
                        "font-semibold tabular-nums",
                        detailTxn.type === "INCOME" ? "text-success" : "text-destructive",
                      )}
                    >
                      {detailTxn.type === "INCOME" ? "+" : "−"} {formatVND(detailTxn.amount)}
                    </dd>
                  </div>
                  <div className="flex justify-between px-3 py-2.5">
                    <dt className="text-muted-foreground">Danh mục</dt>
                    <dd className="font-medium text-foreground">{detailTxn.category}</dd>
                  </div>
                  <div className="px-3 py-2.5">
                    <dt className="text-muted-foreground">Ghi chú</dt>
                    <dd className="mt-1 text-foreground">{detailTxn.note || "—"}</dd>
                  </div>
                </dl>

                <div className="flex gap-2">
                  <Button
                    className="flex-1 gap-1.5"
                    onClick={() => {
                      const target = detailTxn;
                      setDetailTxn(null);
                      setEditing(target);
                    }}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Chỉnh sửa
                  </Button>
                  <Button
                    variant="outline"
                    className="gap-1.5 text-destructive hover:text-destructive"
                    onClick={() => setDeleting(detailTxn)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Xóa
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <TransactionFormDialog
        open={openCreate}
        submitting={createMut.isPending}
        onOpenChange={setOpenCreate}
        onSubmit={(v) => {
          void createMut.mutateAsync({ data: v });
        }}
      />
      <TransactionFormDialog
        open={!!editing}
        initial={editing}
        submitting={updateMut.isPending}
        onOpenChange={(o) => !o && setEditing(null)}
        onSubmit={(v) => {
          if (editing) void updateMut.mutateAsync({ data: { ...v, id: editing.id } });
        }}
      />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xóa giao dịch?</AlertDialogTitle>
            <AlertDialogDescription>
              Giao dịch “{deleting?.category}” ({formatVND(deleting?.amount ?? 0)}) sẽ bị xóa vĩnh
              viễn và ghi vào nhật ký hệ thống.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMut.isPending}>Hủy</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleting) void deleteMut.mutateAsync({ data: { id: deleting.id } });
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMut.isPending ? "Đang xóa…" : "Xóa"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PnlRow({
  label,
  value,
  valueRaw,
  tone,
  muted,
  strong,
}: {
  label: string;
  value?: number;
  valueRaw?: string;
  tone?: "pos" | "neg";
  muted?: boolean;
  strong?: boolean;
}) {
  const display = valueRaw ?? (value !== undefined ? formatVND(value) : "—");
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 tabular-nums",
          strong ? "text-base font-semibold" : "text-sm font-semibold",
          tone === "pos" && "text-success",
          tone === "neg" && "text-destructive",
          muted && "text-muted-foreground",
          !tone && !muted && "text-foreground",
        )}
      >
        {display}
      </p>
    </div>
  );
}

type TxnFormValues = {
  type: "INCOME" | "EXPENSE";
  category: string;
  amount: number;
  date: string;
  note?: string;
};

function TransactionFormDialog({
  open,
  initial,
  submitting,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  initial?: TransactionDTO | null;
  submitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: TxnFormValues) => void;
}) {
  const isEdit = !!initial;
  const [type, setType] = useState<"INCOME" | "EXPENSE">(initial?.type ?? "EXPENSE");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [date, setDate] = useState(
    initial ? toISODate(new Date(initial.date)) : toISODate(new Date()),
  );
  const [note, setNote] = useState(initial?.note ?? "");

  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setType(initial?.type ?? "EXPENSE");
      setCategory(initial?.category ?? "");
      setAmount(initial ? String(initial.amount) : "");
      setDate(initial ? toISODate(new Date(initial.date)) : toISODate(new Date()));
      setNote(initial?.note ?? "");
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amt = Math.floor(Number(amount) || 0);
    if (amt <= 0) {
      toast.error("Số tiền phải lớn hơn 0");
      return;
    }
    if (!category.trim()) {
      toast.error("Danh mục không được trống");
      return;
    }
    onSubmit({
      type,
      category: category.trim(),
      amount: amt,
      date,
      note: note.trim() || undefined,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Sửa giao dịch" : "Thêm giao dịch"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label className="text-xs font-medium text-foreground">Loại giao dịch</Label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(["INCOME", "EXPENSE"] as const).map((t) => {
                const active = type === t;
                const isIn = t === "INCOME";
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={cn(
                      "flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? isIn
                          ? "border-success/40 bg-emerald-50 text-success"
                          : "border-destructive/40 bg-red-50 text-destructive"
                        : "border-border bg-card text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {isIn ? (
                      <ArrowDownCircle className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
                    )}
                    {isIn ? "Thu" : "Chi"}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <Label htmlFor="txn-category" className="text-xs font-medium text-foreground">
              Danh mục
            </Label>
            <Input
              id="txn-category"
              list="txn-categories"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="VD: Lương, Điện, Thu khách…"
              className="mt-1.5"
              required
            />
            <datalist id="txn-categories">
              {CATEGORY_SUGGESTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="txn-amount" className="text-xs font-medium text-foreground">
                Số tiền (₫)
              </Label>
              <Input
                id="txn-amount"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="mt-1.5 text-right tabular-nums"
                required
              />
            </div>
            <div>
              <Label htmlFor="txn-date" className="text-xs font-medium text-foreground">
                Ngày
              </Label>
              <DateInputVi
                id="txn-date"
                value={date}
                onChange={setDate}
                className="mt-1.5 w-full"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="txn-note" className="text-xs font-medium text-foreground">
              Ghi chú (tùy chọn)
            </Label>
            <Textarea
              id="txn-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Mô tả thêm…"
              className="mt-1.5 min-h-[70px]"
              rows={2}
            />
          </div>

          {type === "INCOME" && (
            <div className="rounded-md bg-muted/60 p-2.5 text-[11px] leading-relaxed text-muted-foreground border border-border">
              Lưu ý: Khoản thu tại đây chỉ ghi sổ quỹ tiền mặt/chuyển khoản, không đánh dấu đơn hàng là đã thanh toán. Để thu nợ đơn hàng, vui lòng sử dụng tính năng <Link to="/cong-no" className="font-semibold text-primary underline">Thu nợ tại trang Công nợ</Link>.
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Đang lưu…" : isEdit ? "Lưu thay đổi" : "Thêm giao dịch"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function buildColumns(
  onView: (t: TransactionDTO) => void,
  onEdit: (t: TransactionDTO) => void,
  onDelete: (t: TransactionDTO) => void,
): DataTableColumn<TransactionDTO>[] {
  return [
    {
      key: "date",
      header: "Ngày",
      className: "hidden sm:table-cell whitespace-nowrap",
      sortAccessor: (r) => r.date,
      cell: (r) => (
        <span className="text-xs text-muted-foreground tabular-nums">{formatDateVi(r.date)}</span>
      ),
    },
    {
      key: "type",
      header: "Loại",
      className: "whitespace-nowrap",
      cell: (r) => {
        const isIn = r.type === "INCOME";
        return <StatusBadge variant={isIn ? "done" : "danger"}>{isIn ? "Thu" : "Chi"}</StatusBadge>;
      },
    },
    {
      key: "category",
      header: "Danh mục",
      className: "max-w-[115px] sm:max-w-[260px]",
      sortAccessor: (r) => r.category,
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{r.category}</p>
          {r.note && <p className="truncate text-xs text-muted-foreground">{r.note}</p>}
        </div>
      ),
    },
    {
      key: "amount",
      header: "Số tiền",
      align: "right",
      className: "whitespace-nowrap",
      sortAccessor: (r) => r.amount,
      cell: (r) => {
        const isIn = r.type === "INCOME";
        return (
          <span
            className={cn(
              "text-sm font-semibold tabular-nums",
              isIn ? "text-success" : "text-destructive",
            )}
          >
            {isIn ? "+" : "−"} {formatVND(r.amount)}
          </span>
        );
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
              aria-label={`Thao tác giao dịch ${r.category}`}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onView(r)}>
              <Eye className="mr-2 h-4 w-4" aria-hidden="true" />
              Xem chi tiết
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onEdit(r)}>
              <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
              Chỉnh sửa
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => onDelete(r)}
            >
              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Xóa giao dịch
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];
}

function toISODate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function errMsg(e: Error, fallback: string): string {
  return e?.message || fallback;
}
