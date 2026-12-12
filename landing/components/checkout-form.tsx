"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { MessageCircle, Phone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatVND } from "@/lib/utils";
import { type CartItem } from "@/lib/cart";
import { cartFingerprint, getOrCreateRequestId, rotateRequestId } from "@/lib/request-id";
import { API_URL } from "@/lib/api";
import { siteConfig } from "@/config/site";

const PHONE_RE = /^0\d{8,13}$/;
const ORDER_CODE_KEY = "withly_order_code";

type FormState = {
  customerName: string;
  customerPhone: string;
  address: string;
  note: string;
};

export function CheckoutForm({ items, total }: { items: CartItem[]; total: number }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>({
    customerName: "",
    customerPhone: "",
    address: "",
    note: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fingerprint = useMemo(() => cartFingerprint(items), [items]);
  const zaloUrl = `https://zalo.me/${siteConfig.contact.zalo.replace(/\D/g, "")}`;

  function validate(): string | null {
    if (form.customerName.trim().length === 0) return "Vui lòng nhập họ tên người nhận.";
    if (!PHONE_RE.test(form.customerPhone.trim()))
      return "Số điện thoại chưa hợp lệ (bắt đầu bằng 0, gồm 9–14 số).";
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setSubmitting(true);

    const requestId = getOrCreateRequestId(fingerprint);

    try {
      const res = await fetch(`${API_URL}/api/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: form.customerName.trim(),
          customerPhone: form.customerPhone.trim(),
          address: form.address.trim() || undefined,
          note: form.note.trim() || undefined,
          items: items.map((i) => ({ productId: i.productId, qty: i.qty })),
          requestId,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as { ok: true; orderCode: string };
        try {
          window.sessionStorage.setItem(ORDER_CODE_KEY, data.orderCode);
        } catch {
          // ignore
        }
        rotateRequestId();
        router.push("/dat-hang/thanh-cong");
        return;
      }

      const errData = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(errData?.error ?? "Đặt hàng không thành công. Vui lòng thử lại.");
    } catch {
      setError("Lỗi kết nối. Vui lòng kiểm tra mạng và thử lại — đơn sẽ không bị trùng.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]"
    >
      {/* Left: Guest checkout fields */}
      <div className="space-y-4">
        <div className="rounded-lg border border-border bg-card p-5">
          <h2 className="text-base font-semibold text-foreground">Thông tin nhận hàng</h2>
          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="checkout-name"
                className="mb-1.5 block text-xs font-medium text-foreground"
              >
                Họ và tên <span className="text-destructive">*</span>
              </label>
              <Input
                id="checkout-name"
                name="name"
                autoComplete="name"
                required
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                placeholder="Nguyễn Văn An…"
              />
            </div>

            <div>
              <label
                htmlFor="checkout-phone"
                className="mb-1.5 block text-xs font-medium text-foreground"
              >
                Số điện thoại <span className="text-destructive">*</span>
              </label>
              <Input
                id="checkout-phone"
                name="tel"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                value={form.customerPhone}
                onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                placeholder="0912345678…"
              />
            </div>

            <div>
              <label
                htmlFor="checkout-address"
                className="mb-1.5 block text-xs font-medium text-foreground"
              >
                Địa chỉ giao hàng
              </label>
              <Input
                id="checkout-address"
                name="street-address"
                autoComplete="street-address"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Số nhà, đường, phường/xã…"
              />
            </div>

            <div>
              <label
                htmlFor="checkout-note"
                className="mb-1.5 block text-xs font-medium text-foreground"
              >
                Ghi chú giao hàng (tùy chọn)
              </label>
              <Input
                id="checkout-note"
                name="note"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="Khung giờ nhận hàng, yêu cầu đóng gói…"
              />
            </div>
          </div>
        </div>

        {/* Zalo / phone fallback */}
        <div className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Không tiện điền biểu mẫu?</p>
          <p className="mt-1">Đặt trực tiếp qua điện thoại hoặc Zalo với cửa hàng:</p>
          <div className="mt-2.5 flex flex-wrap gap-3">
            <a
              href={`tel:${siteConfig.contact.hotline.replace(/\s+/g, "")}`}
              className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline tabular-nums"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Gọi {siteConfig.contact.hotline}
            </a>
            <a
              href={zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Đặt qua Zalo
            </a>
          </div>
        </div>
      </div>

      {/* Right: Order summary */}
      <aside className="space-y-4">
        <div className="rounded-lg border border-border bg-card p-5">
          <h2 className="text-base font-semibold text-foreground">Đơn hàng của bạn</h2>
          <ul className="mt-3 divide-y divide-border text-sm">
            {items.map((item) => (
              <li key={item.productId} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{item.name}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {item.qty} {item.unit} × {formatVND(item.price)}
                  </p>
                </div>
                <span className="shrink-0 font-medium text-foreground tabular-nums">
                  {formatVND(item.price * item.qty)}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex items-baseline justify-between border-t border-border pt-3">
            <span className="text-sm font-semibold text-foreground">Tổng cộng</span>
            <span className="text-xl font-bold text-primary tabular-nums">{formatVND(total)}</span>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-md border border-destructive/30 bg-red-50 p-3 text-xs text-destructive"
            >
              {error}
            </p>
          )}

          <Button type="submit" size="lg" className="mt-5 w-full" disabled={submitting}>
            {submitting ? "Đang gửi đơn…" : "Xác nhận đặt hàng"}
          </Button>
          <p className="mt-2.5 text-center text-xs text-muted-foreground">
            Thanh toán khi nhận hàng hoặc chuyển khoản khi xác nhận.
          </p>
        </div>
      </aside>
    </form>
  );
}
