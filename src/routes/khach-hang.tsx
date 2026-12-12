import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Crown, Eye, HandCoins, MoreHorizontal, Pencil, Phone, Plus, Trash2, Users } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { PageHeader } from "@/components/common/page-header";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { StatCard } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatNumber, formatVND } from "@/lib/format";
import { normalizePhone } from "@/lib/phone";
import { qk } from "@/lib/query-keys";
import {
  createCustomer,
  deactivateCustomer,
  getCustomers,
  updateCustomer,
} from "@/lib/customers.functions";
import { getDebtLedger } from "@/lib/debts.functions";
import type { CustomerDTO } from "@/lib/types";

export const Route = createFileRoute("/khach-hang")({
  head: () => ({ meta: [{ title: "Khách hàng — Hoàng Nhân POS CRM" }] }),
  loader: async () => await getCustomers(),
  component: CustomersPage,
});

type CustomerTag = "vip" | "thuong" | "le";

interface CustomerNote {
  date: string;
  content: string;
}

interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  tag: CustomerTag;
  note?: string;
  notes: CustomerNote[];
}

function dtoToView(c: CustomerDTO): Customer {
  const note = c.note ?? "";
  return {
    id: String(c.id),
    name: c.name,
    phone: c.phone,
    address: c.address ?? "",
    tag: c.tag,
    note: note || undefined,
    notes: note ? [{ date: new Date().toISOString().slice(0, 10), content: note }] : [],
  };
}

const TAG_FILTERS: Array<{ key: "all" | CustomerTag; label: string }> = [
  { key: "all", label: "Tất cả" },
  { key: "vip", label: "VIP" },
  { key: "thuong", label: "Thường" },
  { key: "le", label: "Khách lẻ" },
];

function CustomersPage() {
  const loaderData = Route.useLoaderData();
  const qc = useQueryClient();
  const [tag, setTag] = useState<"all" | CustomerTag>("all");
  const [openCreate, setOpenCreate] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingDeactivate, setPendingDeactivate] = useState<Customer | null>(null);

  const customersQ = useQuery({
    queryKey: qk.customers,
    queryFn: getCustomers,
    initialData: loaderData,
  });

  const debtsQ = useQuery({
    queryKey: qk.debts,
    queryFn: () => getDebtLedger(),
  });
  const debtCustomerMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const c of debtsQ.data?.customers ?? []) {
      map.set(c.customerId, c.totalDebt);
    }
    return map;
  }, [debtsQ.data]);

  const customers = useMemo(
    () => (customersQ.data ?? []).filter((c) => c.active).map(dtoToView),
    [customersQ.data],
  );

  const counts = useMemo(() => {
    return {
      all: customers.length,
      vip: customers.filter((c) => c.tag === "vip").length,
      thuong: customers.filter((c) => c.tag === "thuong").length,
      le: customers.filter((c) => c.tag === "le").length,
    };
  }, [customers]);

  const filtered = useMemo(
    () => (tag === "all" ? customers : customers.filter((c) => c.tag === tag)),
    [customers, tag],
  );

  const selected = customers.find((c) => c.id === selectedId) ?? null;

  const createMut = useMutation({
    mutationFn: createCustomer,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.customers });
      setOpenCreate(false);
      toast.success("Đã thêm khách hàng");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể thêm khách hàng")),
  });

  const updateMut = useMutation({
    mutationFn: updateCustomer,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.customers });
      setEditing(null);
      toast.success("Đã cập nhật khách hàng");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể cập nhật")),
  });

  const deactivateMut = useMutation({
    mutationFn: deactivateCustomer,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.customers });
      setPendingDeactivate(null);
      toast.success("Đã ẩn khách hàng");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể ẩn khách hàng")),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Khách hàng"
        description="Hồ sơ khách sỉ, khách quen và khách mua tại quầy."
        action={
          <Button size="sm" className="gap-1.5" onClick={() => setOpenCreate(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Thêm khách hàng
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Tổng khách hàng" value={formatNumber(counts.all)} />
        <StatCard label="Khách VIP" value={formatNumber(counts.vip)} tone="success" />
        <StatCard label="Khách thường" value={formatNumber(counts.thuong)} />
      </div>

      {customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Chưa có khách hàng"
          message="Thêm khách hàng đầu tiên để theo dõi đơn hàng và công nợ."
          actionLabel="Thêm khách hàng"
          onAction={() => setOpenCreate(true)}
        />
      ) : (
        <DataTable<Customer>
          rowKey={(r) => r.id}
          data={filtered}
          loading={customersQ.isLoading}
          error={customersQ.isError ? "Không tải được danh sách khách hàng." : null}
          onRetry={() => void customersQ.refetch()}
          tabs={TAG_FILTERS.map((f) => ({ key: f.key, label: f.label, count: counts[f.key] }))}
          activeTab={tag}
          onTabChange={(k) => setTag(k as "all" | CustomerTag)}
          searchAccessor={(r) => `${r.name} ${r.phone} ${r.address}`}
          searchPlaceholder="Tìm theo tên, SĐT, địa chỉ…"
          pageSize={10}
          selectable
          onRowClick={(r) => setSelectedId(r.id)}
          emptyMessage="Không có khách hàng nào trong nhóm này."
          columns={buildColumns(
            setSelectedId,
            (c) => setEditing(c),
            (c) => setPendingDeactivate(c),
          )}
        />
      )}

      <CustomerDialog
        open={openCreate}
        mode="create"
        onOpenChange={setOpenCreate}
        existingPhones={customers.map((c) => c.phone)}
        submitting={createMut.isPending}
        onSubmit={(v) => {
          void createMut.mutateAsync({ data: v });
        }}
      />
      <CustomerDialog
        open={!!editing}
        mode="edit"
        initial={editing}
        onOpenChange={(o) => !o && setEditing(null)}
        existingPhones={customers.filter((c) => c.id !== editing?.id).map((c) => c.phone)}
        submitting={updateMut.isPending}
        onSubmit={(v) => {
          if (editing) {
            void updateMut.mutateAsync({ data: { ...v, id: Number(editing.id) } });
          }
        }}
      />

      <CustomerSheet
        customer={selected}
        debtAmount={selected ? (debtCustomerMap.get(Number(selected.id)) ?? 0) : 0}
        open={!!selected}
        onOpenChange={(v) => !v && setSelectedId(null)}
        onEdit={(c) => {
          setSelectedId(null);
          setEditing(c);
        }}
      />

      <AlertDialog
        open={!!pendingDeactivate}
        onOpenChange={(v) => !v && setPendingDeactivate(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ẩn khách hàng?</AlertDialogTitle>
            <AlertDialogDescription>
              Khách hàng <strong>{pendingDeactivate?.name}</strong> sẽ bị ẩn khỏi danh sách hoạt
              động.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deactivateMut.isPending}>Hủy</AlertDialogCancel>
            <AlertDialogAction
              disabled={deactivateMut.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (pendingDeactivate) {
                  void deactivateMut.mutateAsync({ data: { id: Number(pendingDeactivate.id) } });
                }
              }}
            >
              {deactivateMut.isPending ? "Đang ẩn…" : "Xác nhận ẩn"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
}

function buildColumns(
  onOpen: (id: string) => void,
  onEdit: (c: Customer) => void,
  onDeactivate: (c: Customer) => void,
): DataTableColumn<Customer>[] {
  return [
    {
      key: "avatar",
      header: "Khách",
      className: "max-w-[170px] sm:max-w-[240px]",
      sortAccessor: (r) => r.name,
      cell: (r) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground ring-1 ring-primary/15">
            {initials(r.name) || "?"}
          </div>
          <button
            type="button"
            onClick={() => onOpen(r.id)}
            className="cursor-pointer truncate text-left font-medium text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {r.name}
          </button>
        </div>
      ),
    },
    {
      key: "phone",
      header: "SĐT",
      className: "whitespace-nowrap",
      cell: (r) => (
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          {r.phone || "—"}
        </span>
      ),
    },
    {
      key: "address",
      header: "Địa chỉ",
      className: "hidden xl:table-cell max-w-[240px]",
      cell: (r) => (
        <span className="line-clamp-1 text-xs text-muted-foreground">{r.address || "—"}</span>
      ),
    },
    {
      key: "tag",
      header: "Nhóm",
      className: "hidden sm:table-cell whitespace-nowrap",
      cell: (r) => {
        if (r.tag === "vip")
          return (
            <StatusBadge variant="info" className="gap-1">
              <Crown className="h-3 w-3" aria-hidden="true" /> VIP
            </StatusBadge>
          );
        if (r.tag === "thuong") return <StatusBadge variant="done">Thường</StatusBadge>;
        return <StatusBadge variant="neutral">Khách lẻ</StatusBadge>;
      },
    },
    {
      key: "actions",
      header: "",
      align: "right",
      className: "w-10 whitespace-nowrap",
      cell: (r) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Thao tác với ${r.name}`}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onOpen(r.id)}>
              <Eye className="mr-2 h-4 w-4" aria-hidden="true" />
              Xem hồ sơ
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onEdit(r)}>
              <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
              Chỉnh sửa
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => onDeactivate(r)}
            >
              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Ẩn khách hàng
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];
}

interface FormState {
  name: string;
  phone: string;
  address: string;
  note: string;
  tag: CustomerTag;
}

const EMPTY: FormState = {
  name: "",
  phone: "",
  address: "",
  note: "",
  tag: "thuong",
};

function toForm(c: Customer): FormState {
  return {
    name: c.name,
    phone: c.phone,
    address: c.address,
    note: c.note ?? "",
    tag: c.tag,
  };
}

function CustomerDialog({
  open,
  mode,
  initial,
  onOpenChange,
  existingPhones,
  submitting,
  onSubmit,
}: {
  open: boolean;
  mode: "create" | "edit";
  initial?: Customer | null;
  onOpenChange: (v: boolean) => void;
  existingPhones: string[];
  submitting: boolean;
  onSubmit: (v: {
    name: string;
    phone: string;
    tag: CustomerTag;
    address?: string;
    note?: string;
  }) => void;
}) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});

  useEffect(() => {
    if (open && mode === "edit" && initial) {
      setForm(toForm(initial));
      setErrors({});
    } else if (open && mode === "create") {
      setForm(EMPTY);
      setErrors({});
    }
  }, [open, mode, initial]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((p) => ({ ...p, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function validate(): boolean {
    const e: Partial<Record<keyof FormState, string>> = {};
    if (!form.name.trim()) e.name = "Tên không được để trống";
    else if (form.name.trim().length > 100) e.name = "Tên tối đa 100 ký tự";

    const phone = form.phone.trim();
    if (!phone) e.phone = "Số điện thoại không được để trống";
    else if (!/^0\d{9,10}$/.test(phone)) e.phone = "SĐT phải bắt đầu bằng 0 và có 10–11 số";
    else if (existingPhones.includes(normalizePhone(phone))) e.phone = "SĐT đã tồn tại";

    if (form.address.length > 200) e.address = "Địa chỉ tối đa 200 ký tự";
    if (form.note.length > 500) e.note = "Ghi chú tối đa 500 ký tự";

    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function submit() {
    if (!validate()) return;
    onSubmit({
      name: form.name.trim(),
      phone: form.phone.trim(),
      tag: form.tag,
      address: form.address.trim() || undefined,
      note: form.note.trim() || undefined,
    });
  }

  const isEdit = mode === "edit";

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) {
          setForm(EMPTY);
          setErrors({});
        }
      }}
    >
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Sửa khách hàng" : "Thêm khách hàng"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Cập nhật thông tin khách hàng."
              : "Nhập thông tin khách hàng mới để theo dõi đơn hàng và công nợ."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <Field id="cust-name" label="Tên khách hàng" error={errors.name} required>
            <Input
              id="cust-name"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              placeholder="VD: Chị Nguyễn Thu Hà…"
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field id="cust-phone" label="Số điện thoại" error={errors.phone} required>
              <Input
                id="cust-phone"
                value={form.phone}
                onChange={(e) => update("phone", e.target.value.replace(/[^\d]/g, ""))}
                placeholder="0912xxxxxx"
                inputMode="numeric"
                maxLength={11}
              />
            </Field>
            <Field id="cust-tag" label="Nhóm" required>
              <Select value={form.tag} onValueChange={(v) => update("tag", v as CustomerTag)}>
                <SelectTrigger id="cust-tag">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="vip">VIP</SelectItem>
                  <SelectItem value="thuong">Thường</SelectItem>
                  <SelectItem value="le">Khách lẻ</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field id="cust-addr" label="Địa chỉ" error={errors.address}>
            <Input
              id="cust-addr"
              value={form.address}
              onChange={(e) => update("address", e.target.value)}
              placeholder="VD: 123 Nguyễn Thị Thập, Q.7…"
            />
          </Field>

          <Field id="cust-note" label="Ghi chú" error={errors.note}>
            <Textarea
              id="cust-note"
              value={form.note}
              onChange={(e) => update("note", e.target.value)}
              placeholder="Ghi chú nội bộ về khách hàng…"
              rows={3}
            />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {isEdit ? "Lưu thay đổi" : "Lưu khách hàng"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  id,
  label,
  error,
  required,
  children,
}: {
  id?: string;
  label: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className="text-xs font-medium text-foreground">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

function CustomerSheet({
  customer,
  debtAmount = 0,
  open,
  onOpenChange,
  onEdit,
}: {
  customer: Customer | null;
  debtAmount?: number;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onEdit: (c: Customer) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {customer && (
          <>
            <SheetHeader className="space-y-3 text-left">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent text-base font-semibold text-accent-foreground ring-1 ring-primary/20">
                  {initials(customer.name) || "?"}
                </div>
                <div className="min-w-0 flex-1">
                  <SheetTitle className="flex items-center gap-2 text-base">
                    <span className="truncate">{customer.name}</span>
                    {customer.tag === "vip" && (
                      <StatusBadge variant="info" className="gap-1">
                        <Crown className="h-3 w-3" aria-hidden="true" /> VIP
                      </StatusBadge>
                    )}
                  </SheetTitle>
                  <SheetDescription className="flex items-center gap-1.5 text-xs tabular-nums">
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="font-mono">{customer.phone || "Không có SĐT"}</span>
                  </SheetDescription>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
                <span className="font-medium text-foreground">Địa chỉ: </span>
                <span className="text-muted-foreground">{customer.address || "—"}</span>
              </div>
            </SheetHeader>

            <Tabs defaultValue="notes" className="mt-5">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="notes">Ghi chú</TabsTrigger>
                <TabsTrigger value="info">Thông tin</TabsTrigger>
              </TabsList>

              <TabsContent value="notes" className="mt-4 space-y-2">
                {customer.notes.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    Chưa có ghi chú nào cho khách hàng này.
                  </p>
                ) : (
                  customer.notes.map((n, i) => (
                    <div key={i} className="rounded-lg border border-border bg-card p-3 text-sm">
                      <p className="text-foreground">{n.content}</p>
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        {formatDate(n.date)}
                      </p>
                    </div>
                  ))
                )}
              </TabsContent>

              <TabsContent value="info" className="mt-4">
                <dl className="divide-y divide-border rounded-lg border border-border bg-card text-sm">
                  <div className="flex justify-between px-3 py-2.5">
                    <dt className="text-muted-foreground">Phân nhóm</dt>
                    <dd className="font-medium text-foreground">
                      {customer.tag === "vip"
                        ? "VIP"
                        : customer.tag === "thuong"
                          ? "Thường"
                          : "Khách lẻ"}
                    </dd>
                  </div>
                  <div className="flex justify-between px-3 py-2.5">
                    <dt className="text-muted-foreground">Số điện thoại</dt>
                    <dd className="font-mono font-medium text-foreground tabular-nums">
                      {customer.phone || "—"}
                    </dd>
                  </div>
                  {debtAmount > 0 && (
                    <div className="flex items-center justify-between px-3 py-2.5">
                      <dt className="text-muted-foreground">Tổng nợ</dt>
                      <dd className="flex items-center gap-2">
                        <span className="font-bold text-warning tabular-nums">
                          {formatVND(debtAmount)}
                        </span>
                        <Link
                          to="/cong-no"
                          className="text-xs font-medium text-primary hover:underline"
                        >
                          Xem công nợ →
                        </Link>
                      </dd>
                    </div>
                  )}
                </dl>
                <Button className="mt-4 w-full gap-1.5" onClick={() => onEdit(customer)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Chỉnh sửa hồ sơ
                </Button>
              </TabsContent>
            </Tabs>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function errMsg(e: Error, fallback: string): string {
  return e?.message || fallback;
}
