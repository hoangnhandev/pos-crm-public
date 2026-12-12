// Dialog nhập kho (+) / xuất hàng điều chỉnh (−). Phase 02 — DB-backed.
// "in"  → recordInitialStock (positive, reason=initial).
// "out" → recordAdjustment (negative, reason Rã đông/Hư hỏng/Hao hụt/Khác + note).
// Lưu ý Phase 02: chưa có fn "nhập từ NCC" riêng → "in" tạm dùng initial (Phase 03 bổ sung receiving).
import { useState } from "react";
import { Check } from "lucide-react";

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
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import type { StockLevel } from "@/lib/types";

export type MovementMode = "in" | "out";

const ADJUST_REASONS = ["Rã đông", "Hư hỏng", "Hao hụt", "Khác"] as const;

export interface MovementValues {
  productId: number;
  qty: number;
  reason: string;
  note?: string;
}

export function MovementDialog({
  mode,
  products,
  submitting,
  onOpenChange,
  onSubmit,
}: {
  mode: MovementMode | null;
  products: StockLevel[];
  submitting?: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmit: (values: MovementValues) => Promise<void> | void;
}) {
  const [productId, setProductId] = useState<number | null>(null);
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState<string>("Hao hụt");
  const [note, setNote] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [errors, setErrors] = useState<{ product?: string; qty?: string }>({});

  const selected = products.find((p) => p.productId === productId) ?? null;
  const n = Number(qty);
  const validQty = qty !== "" && n > 0;
  const delta = validQty ? n : 0;
  // "in" cộng (+), "out" trừ (−, floor 0). Chỉ hiển thị khi đã chọn SP + qty hợp lệ.
  const newStock = selected
    ? mode === "in"
      ? selected.stock + delta
      : Math.max(0, selected.stock - delta)
    : 0;

  function reset() {
    setProductId(null);
    setQty("");
    setReason("Hao hụt");
    setNote("");
    setErrors({});
    setPickerOpen(false);
  }

  async function submit() {
    const e: typeof errors = {};
    if (!productId) e.product = "Vui lòng chọn sản phẩm";
    if (!validQty) e.qty = "Số lượng phải lớn hơn 0";
    else if (!Number.isInteger(n)) e.qty = "Số lượng phải là số nguyên";
    if (mode === "out" && selected && n > selected.stock)
      e.qty = `Tồn hiện tại chỉ còn ${selected.stock} ${selected.unit}`;
    setErrors(e);
    if (Object.keys(e).length > 0 || !mode || !productId) return;
    await onSubmit({ productId, qty: n, reason, note: note.trim() || undefined });
    reset();
  }

  const title = mode === "in" ? "Phiếu nhập kho" : "Phiếu điều chỉnh tồn";
  const verb = mode === "in" ? "tăng" : "giảm";

  return (
    <Dialog
      open={!!mode}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) reset();
      }}
    >
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === "in"
              ? "Ghi nhận hàng nhập về kho lạnh."
              : "Ghi nhận hao hụt / rã đông / hư hỏng (trừ tồn)."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-1.5">
            <Label className="text-xs font-medium text-foreground">
              Sản phẩm <span className="text-destructive">*</span>
            </Label>
            <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "flex h-10 w-full cursor-pointer items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    !selected && "text-muted-foreground",
                  )}
                >
                  {selected ? (
                    <span className="font-medium text-foreground">
                      {selected.sku} — {selected.name}
                    </span>
                  ) : (
                    "Chọn sản phẩm…"
                  )}
                  <span className="text-muted-foreground" aria-hidden="true">
                    ▾
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-[460px] max-w-[90vw] p-0" align="start">
                <Command>
                  <CommandInput placeholder="Tìm theo tên hoặc mã SP…" />
                  <CommandList>
                    <CommandEmpty>Không tìm thấy sản phẩm</CommandEmpty>
                    <CommandGroup>
                      {products.map((p) => (
                        <CommandItem
                          key={p.productId}
                          value={`${p.sku} ${p.name}`}
                          onSelect={() => {
                            setProductId(p.productId);
                            setPickerOpen(false);
                            setErrors((er) => ({ ...er, product: undefined }));
                          }}
                        >
                          <span className="font-mono text-xs font-semibold text-muted-foreground">
                            {p.sku}
                          </span>
                          <span className="ml-2 flex-1 text-foreground">{p.name}</span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            Tồn: {p.stock}
                          </span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            {errors.product && (
              <p className="text-xs font-medium text-destructive">{errors.product}</p>
            )}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="mov-qty" className="text-xs font-medium text-foreground">
              Số lượng <span className="text-destructive">*</span>
            </Label>
            <Input
              id="mov-qty"
              type="number"
              inputMode="numeric"
              value={qty}
              onChange={(e) => {
                setQty(e.target.value);
                setErrors((er) => ({ ...er, qty: undefined }));
              }}
              placeholder="0"
              className="tabular-nums"
            />
            {errors.qty && <p className="text-xs font-medium text-destructive">{errors.qty}</p>}
          </div>

          {mode === "out" && (
            <>
              <div className="grid gap-1.5">
                <Label className="text-xs font-medium text-foreground">
                  Lý do <span className="text-destructive">*</span>
                </Label>
                <Select value={reason} onValueChange={setReason}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ADJUST_REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="mov-note" className="text-xs font-medium text-foreground">
                  Ghi chú
                </Label>
                <Textarea
                  id="mov-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Hư hỏng do mất điện tủ lạnh…"
                  rows={3}
                />
              </div>
            </>
          )}

          {selected && validQty && (
            <div
              className={cn(
                "flex items-center gap-2 rounded-lg border p-3 text-sm",
                mode === "in"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-800",
              )}
            >
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Tồn của <span className="font-semibold">{selected.name}</span> sẽ {verb} từ{" "}
                <span className="font-semibold tabular-nums">{formatNumber(selected.stock)}</span> →{" "}
                <span className="font-semibold tabular-nums">{formatNumber(newStock)}</span>{" "}
                {selected.unit}
              </span>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {mode === "in" ? "Xác nhận nhập" : "Xác nhận điều chỉnh"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
