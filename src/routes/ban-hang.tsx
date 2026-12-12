import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Eye, Printer, Search, ShoppingBag, Trash2 } from "lucide-react";

import { PageHeader } from "@/components/common/page-header";
import { WithlyLogo } from "@/components/common/withly-logo";
import { ProductThumb } from "@/components/products/product-thumb";
import { MoneyText } from "@/components/common/money-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ScrollArea } from "@/components/ui/scroll-area";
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
import { formatNumber, formatVND, formatDate } from "@/lib/format";
import { computeOrderTotals } from "@/lib/order-totals";
import { qk } from "@/lib/query-keys";
import { getDraft, setDraft, clearDraft } from "@/lib/draft-storage";
import { downloadInvoicePDF } from "@/lib/pdf-invoice";
import { getProducts } from "@/lib/products.functions";
import { getStockLevels } from "@/lib/inventory.functions";
import { getCustomers } from "@/lib/customers.functions";
import { createOrder } from "@/lib/pos.functions";
import { getOrder } from "@/lib/orders.functions";

import { POSCustomerSelector } from "@/components/pos/pos-customer-selector";
import { POSProductCard, type POSProduct } from "@/components/pos/pos-product-card";
import { QtyStepper } from "@/components/pos/pos-qty-stepper";

type OrderLine = { productId: number; qty: number; price?: number };
type DraftState = {
  customerId: number;
  lines: OrderLine[];
  discount: string;
  vatOn: boolean;
  vatPct: string;
  paymentMethod: "cash" | "transfer";
};
const POS_DRAFT_KEY = "pos-cart";
const WALKIN_NAME = "Khách lẻ";

export const Route = createFileRoute("/ban-hang")({
  head: () => ({ meta: [{ title: "Bán hàng — Hoàng Nhân POS CRM" }] }),
  loader: async () => {
    const [products, stock, customers] = await Promise.all([
      getProducts(),
      getStockLevels(),
      getCustomers(),
    ]);
    return { products, stock, customers };
  },
  component: POSPage,
});

function POSPage() {
  const loaderData = Route.useLoaderData();
  const qc = useQueryClient();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const productsQ = useQuery({
    queryKey: qk.products,
    queryFn: getProducts,
    initialData: loaderData.products,
  });
  const stockQ = useQuery({
    queryKey: qk.stock,
    queryFn: getStockLevels,
    initialData: loaderData.stock,
  });
  const customersQ = useQuery({
    queryKey: qk.customers,
    queryFn: getCustomers,
    initialData: loaderData.customers,
  });

  const posProducts: POSProduct[] = useMemo(() => {
    const stockMap = new Map((stockQ.data ?? []).map((s) => [s.productId, s.stock]));
    return (productsQ.data ?? []).map((p) => ({
      ...p,
      stock: stockMap.get(p.id) ?? 0,
    }));
  }, [productsQ.data, stockQ.data]);

  const productById = useMemo(() => {
    const map = new Map<number, POSProduct>();
    for (const p of posProducts) map.set(p.id, p);
    return map;
  }, [posProducts]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of posProducts) {
      if (p.category) set.add(p.category);
    }
    return ["Tất cả", ...Array.from(set)];
  }, [posProducts]);

  const customers = customersQ.data ?? [];
  const walkInId = customers.find((c) => c.name === WALKIN_NAME)?.id ?? customers[0]?.id ?? 0;

  const [customerId, setCustomerId] = useState<number>(walkInId);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Tất cả");
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [discount, setDiscount] = useState("");
  const [vatOn, setVatOn] = useState(false);
  const [vatPct, setVatPct] = useState("8");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "transfer">("cash");
  const [orderNo, setOrderNo] = useState("DH-NHAP");
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  useEffect(() => {
    setOrderNo(`DH-${new Date().getFullYear()}-${Math.floor(Math.random() * 9000 + 1000)}`);
  }, []);

  // Restore draft once
  useEffect(() => {
    const draft = getDraft<DraftState>(POS_DRAFT_KEY);
    if (draft) {
      const exists = customers.some((c) => c.id === draft.customerId);
      setCustomerId(exists ? draft.customerId : walkInId);
      setLines(draft.lines);
      setDiscount(draft.discount);
      setVatOn(draft.vatOn);
      setVatPct(draft.vatPct);
      setPaymentMethod(draft.paymentMethod);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setDraft<DraftState>(POS_DRAFT_KEY, {
      customerId,
      lines,
      discount,
      vatOn,
      vatPct,
      paymentMethod,
    });
  }, [customerId, lines, discount, vatOn, vatPct, paymentMethod]);

  const customer = customers.find((c) => c.id === customerId) ?? customers[0];

  const qtyByProductId = useMemo(() => {
    const m = new Map<number, number>();
    for (const l of lines) m.set(l.productId, l.qty);
    return m;
  }, [lines]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase().normalize("NFC");
    return posProducts.filter((p) => {
      const matchCat = selectedCategory === "Tất cả" || p.category === selectedCategory;
      const matchSearch =
        !q || p.sku.toLowerCase().includes(q) || p.name.toLowerCase().normalize("NFC").includes(q);
      return matchCat && matchSearch;
    });
  }, [search, selectedCategory, posProducts]);

  function addProduct(p: POSProduct) {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.productId === p.id);
      if (idx === -1) return [...prev, { productId: p.id, qty: 1 }];
      const next = [...prev];
      next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
      return next;
    });
  }
  function setQty(productId: number, qty: number) {
    setLines((prev) =>
      prev
        .map((l) => (l.productId === productId ? { ...l, qty: Math.max(0, qty) } : l))
        .filter((l) => l.qty > 0),
    );
  }
  function setPrice(productId: number, price: number | undefined) {
    setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, price } : l)));
  }
  function removeLine(productId: number) {
    setLines((prev) => prev.filter((l) => l.productId !== productId));
  }
  function resetOrder() {
    setLines([]);
    setDiscount("");
  }

  const totals = computeOrderTotals({
    items: lines.map((l) => ({
      qty: l.qty,
      price: l.price ?? productById.get(l.productId)?.salePrice ?? 0,
    })),
    discount: Math.max(0, Number(discount) || 0),
    vatPct: vatOn ? Number(vatPct) || 0 : 0,
  });

  const hasOverStock = useMemo(() => {
    return lines.some((l) => {
      const p = productById.get(l.productId);
      return p ? l.qty > p.stock : false;
    });
  }, [lines, productById]);

  const createMutation = useMutation({
    mutationFn: (input: {
      customerId: number;
      items: OrderLine[];
      paymentMethod: "cash" | "transfer";
      vatPct: number;
      discount: number;
    }) =>
      createOrder({
        data: {
          customerId: input.customerId,
          items: input.items,
          payment: "PAID",
          paymentMethod: input.paymentMethod,
          vatPct: input.vatPct,
          discount: input.discount,
        },
      }),
    onSuccess: async (res) => {
      qc.invalidateQueries({ queryKey: qk.stock });
      qc.invalidateQueries({ queryKey: qk.orders });
      qc.invalidateQueries({ queryKey: qk.invoices });
      qc.invalidateQueries({ queryKey: qk.summary });
      clearDraft(POS_DRAFT_KEY);
      resetOrder();
      setMobileCartOpen(false);
      toast.success(`Thanh toán thành công — ${res.invoiceCode}`);
      try {
        const order = await getOrder({ data: { id: res.orderId } });
        await downloadInvoicePDF(order);
      } catch {
        toast.info("Đơn đã tạo. Có thể tải PDF từ mục Hóa đơn.");
      }
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Lỗi tạo đơn";
      if (/unauthorized/i.test(msg)) {
        toast.error("Phiên hết hạn — đăng nhập lại. Giỏ hàng đã được giữ lại.");
      } else {
        toast.error(`Lỗi: ${msg}`);
      }
    },
  });

  const creating = createMutation.isPending;

  function handleCreateOrder() {
    const finalCustomerId = customer?.id ?? customerId;
    if (creating || lines.length === 0 || !finalCustomerId || hasOverStock) return;
    createMutation.mutate({
      customerId: finalCustomerId,
      items: lines,
      paymentMethod,
      vatPct: vatOn ? Number(vatPct) || 0 : 0,
      discount: Math.max(0, Number(discount) || 0),
    });
  }

  // Keyboard shortcuts: F2 focus search, F9 pay
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "F2") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === "F9") {
        e.preventDefault();
        if (!receiptOpen) {
          handleCreateOrder();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const cartPanelContent = (
    <div className="flex h-full flex-col">
      {/* Customer picker */}
      <div className="border-b border-border p-3">
        <POSCustomerSelector
          customers={customers}
          value={customer}
          onChange={(c) => setCustomerId(c.id)}
        />
      </div>

      {/* Cart header */}
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground tabular-nums">
          Giỏ hàng ({totals.itemCount} SP)
        </span>
        {lines.length > 0 && (
          <button
            type="button"
            onClick={resetOrder}
            className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Xóa tất cả
          </button>
        )}
      </div>

      {/* Scrollable cart lines */}
      <ScrollArea className="min-h-0 flex-1">
        {lines.length === 0 ? (
          <div className="flex h-44 flex-col items-center justify-center px-4 text-center">
            <ShoppingBag className="h-6 w-6 text-muted-foreground/60" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-foreground">Chưa có sản phẩm nào</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Chọn sản phẩm bên trái để thêm vào đơn hàng.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border px-3">
            {lines.map((l) => {
              const p = productById.get(l.productId);
              if (!p) return null;
              const currentPrice = l.price ?? p.salePrice;
              const lineTotal = currentPrice * l.qty;
              const over = l.qty > p.stock;

              return (
                <li key={l.productId} className="py-2.5">
                  <div className="flex items-start gap-2.5">
                    <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-md border border-border bg-muted">
                      <ProductThumb product={p} size={40} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="line-clamp-1 text-sm font-medium text-foreground">{p.name}</p>
                        <button
                          type="button"
                          onClick={() => removeLine(l.productId)}
                          aria-label={`Xóa ${p.name} khỏi giỏ`}
                          className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      {over && (
                        <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-warning">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          Vượt tồn kho (còn {p.stock})
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <QtyStepper
                          value={l.qty}
                          onChange={(v) => setQty(l.productId, v)}
                          itemLabel={p.name}
                        />
                        <div className="flex items-center gap-2">
                          <Input
                            type="number"
                            value={l.price ?? p.salePrice}
                            aria-label={`Đơn giá ${p.name}`}
                            onChange={(e) => {
                              const val = e.target.value;
                              setPrice(
                                l.productId,
                                val === "" ? undefined : Math.max(0, Number(val)),
                              );
                            }}
                            className={cn(
                              "h-8 w-24 px-2 text-right text-xs font-medium tabular-nums",
                              l.price !== undefined &&
                                l.price !== p.salePrice &&
                                "border-primary text-primary",
                            )}
                          />
                          <MoneyText
                            value={lineTotal}
                            className="w-24 text-right text-sm font-semibold"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </ScrollArea>

      {/* Checkout footer */}
      <div className="space-y-3 border-t border-border bg-muted/20 p-3">
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Tạm tính</span>
            <MoneyText value={totals.subtotal} className="text-sm" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="pos-discount" className="text-muted-foreground">
              Giảm giá (₫)
            </label>
            <Input
              id="pos-discount"
              type="number"
              inputMode="numeric"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              placeholder="0"
              className="h-8 w-32 bg-card text-right text-xs tabular-nums"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">VAT</span>
              <Switch checked={vatOn} onCheckedChange={setVatOn} aria-label="Bật thuế VAT" />
              {vatOn && (
                <div className="flex items-center gap-1">
                  <Input
                    type="number"
                    value={vatPct}
                    aria-label="Phần trăm VAT"
                    onChange={(e) => setVatPct(e.target.value)}
                    className="h-7 w-14 bg-card px-2 text-right text-xs tabular-nums"
                  />
                  <span className="text-xs text-muted-foreground">%</span>
                </div>
              )}
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatVND(totals.vat)}
            </span>
          </div>
        </div>

        <div className="flex items-baseline justify-between border-t border-border pt-2.5">
          <span className="text-sm font-semibold text-foreground">Tổng thanh toán</span>
          <span className="text-2xl font-semibold tracking-tight text-primary tabular-nums">
            {formatVND(totals.total)}
          </span>
        </div>

        <RadioGroup
          value={paymentMethod}
          onValueChange={(v) => setPaymentMethod(v as typeof paymentMethod)}
          className="grid grid-cols-2 gap-2"
        >
          <PayOption value="cash" current={paymentMethod} label="Tiền mặt" />
          <PayOption value="transfer" current={paymentMethod} label="Chuyển khoản" />
        </RadioGroup>

        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => setReceiptOpen(true)}
            disabled={lines.length === 0}
            aria-label="Xem trước hóa đơn"
            className="px-3"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="lg"
            className="flex-1 gap-2 font-semibold"
            disabled={lines.length === 0 || creating || hasOverStock}
            onClick={handleCreateOrder}
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            {creating ? "Đang thanh toán…" : hasOverStock ? "Vượt tồn kho" : "Thanh toán (F9)"}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col lg:h-[calc(100vh-5.5rem)]">
      <PageHeader
        title="Bán hàng"
        description="Tạo đơn nhanh tại quầy — F2 tìm sản phẩm, F9 thanh toán."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setReceiptOpen(true)}
            disabled={lines.length === 0}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Xem hóa đơn
          </Button>
        }
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_420px]">
        {/* LEFT — Search + Category tabs + Product Grid */}
        <div className="flex min-h-0 flex-col gap-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={searchInputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Tìm sản phẩm theo mã hoặc tên"
              placeholder="Tìm sản phẩm theo tên hoặc mã SKU…"
              className="h-10 bg-card pl-9 pr-14 text-sm"
            />
            <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground sm:inline-block">
              F2
            </kbd>
          </div>

          {/* Category filter tabs */}
          <div
            role="tablist"
            aria-label="Lọc theo danh mục"
            className="flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    "cursor-pointer whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* Product grid */}
          <div className="min-h-0 flex-1 rounded-lg border border-border bg-card p-3 lg:overflow-y-auto">
            {filteredProducts.length === 0 ? (
              <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
                Không tìm thấy sản phẩm phù hợp.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                {filteredProducts.map((p) => (
                  <POSProductCard
                    key={p.id}
                    product={p}
                    qtyInCart={qtyByProductId.get(p.id) ?? 0}
                    onAdd={() => addProduct(p)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT — Desktop permanent Cart */}
        <aside
          aria-label="Giỏ hàng hiện tại"
          className="hidden min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-card lg:flex"
        >
          {cartPanelContent}
        </aside>
      </div>

      {/* Mobile sticky bottom cart bar (above MobileBottomNav) */}
      <div className="fixed inset-x-0 bottom-14 z-20 border-t border-border bg-card/95 px-4 py-2.5 shadow-sm backdrop-blur lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground tabular-nums">
              {totals.itemCount > 0 ? `${totals.itemCount} sản phẩm` : "Giỏ hàng trống"}
            </p>
            <p className="text-base font-semibold text-primary tabular-nums">
              {formatVND(totals.total)}
            </p>
          </div>
          <Button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="gap-2 font-semibold"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            Giỏ hàng {totals.itemCount > 0 ? `(${totals.itemCount})` : ""}
          </Button>
        </div>
      </div>

      {/* Mobile cart sheet */}
      <Sheet open={mobileCartOpen} onOpenChange={setMobileCartOpen}>
        <SheetContent side="bottom" className="flex h-[85vh] flex-col rounded-t-xl p-0 lg:hidden">
          <SheetHeader className="border-b border-border px-4 py-3 text-left">
            <SheetTitle className="text-base">Đơn hàng hiện tại</SheetTitle>
            <SheetDescription className="sr-only">
              Chi tiết giỏ hàng và thanh toán trên di động
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1">{cartPanelContent}</div>
        </SheetContent>
      </Sheet>

      {/* On-demand receipt preview dialog */}
      <Dialog open={receiptOpen} onOpenChange={setReceiptOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Xem trước hóa đơn</DialogTitle>
            <DialogDescription>Phiếu tạm tính trước khi xuất hóa đơn chính thức.</DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border border-dashed border-border bg-muted/30 p-4 font-mono text-xs text-foreground">
            <div className="flex items-center justify-between border-b border-dashed border-border pb-3">
              <WithlyLogo size="sm" subtitle="Hóa đơn bán hàng" />
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatDate(new Date())}
              </span>
            </div>

            <div className="mt-3 space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Mã tạm:</span>
                <span className="font-semibold">{orderNo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Khách hàng:</span>
                <span className="truncate font-medium">{customer?.name ?? "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Thanh toán:</span>
                <span>{paymentMethod === "cash" ? "Tiền mặt" : "Chuyển khoản"}</span>
              </div>
            </div>

            <table className="mt-3 w-full border-t border-dashed border-border pt-2">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1.5 text-left font-normal">SP</th>
                  <th className="py-1.5 text-center font-normal">SL</th>
                  <th className="py-1.5 text-right font-normal">T.Tiền</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => {
                  const p = productById.get(l.productId);
                  if (!p) return null;
                  const currentPrice = l.price ?? p.salePrice;
                  return (
                    <tr key={l.productId}>
                      <td className="py-1 pr-2">{p.name}</td>
                      <td className="py-1 text-center tabular-nums">{l.qty}</td>
                      <td className="py-1 text-right tabular-nums">
                        {formatNumber(currentPrice * l.qty)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="mt-3 space-y-1 border-t border-dashed border-border pt-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tạm tính</span>
                <span className="tabular-nums">{formatVND(totals.subtotal)}</span>
              </div>
              {totals.discount > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Giảm giá</span>
                  <span className="tabular-nums">− {formatVND(totals.discount)}</span>
                </div>
              )}
              {totals.vat > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">VAT {vatPct}%</span>
                  <span className="tabular-nums">{formatVND(totals.vat)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-dashed border-border pt-2 text-sm font-bold text-primary">
                <span>TỔNG CỘNG</span>
                <span className="tabular-nums">{formatVND(totals.total)}</span>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiptOpen(false)}>
              Đóng
            </Button>
            <Button
              disabled={lines.length === 0 || creating || hasOverStock}
              onClick={() => {
                setReceiptOpen(false);
                handleCreateOrder();
              }}
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Thanh toán &amp; In
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PayOption({
  value,
  current,
  label,
}: {
  value: "cash" | "transfer";
  current: string;
  label: string;
}) {
  const active = value === current;
  return (
    <Label
      className={cn(
        "flex h-9 cursor-pointer items-center justify-center rounded-md border text-xs font-medium transition-colors duration-150",
        active
          ? "border-primary bg-accent text-accent-foreground"
          : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <RadioGroupItem value={value} className="sr-only" />
      {label}
    </Label>
  );
}
