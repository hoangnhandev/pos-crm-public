"use client";

import Link from "next/link";
import { ArrowRight, MessageCircle, Phone, ShoppingBag } from "lucide-react";

import { useCart } from "@/hooks/use-cart";
import { CartItemRow } from "@/components/cart-item-row";
import { Button } from "@/components/ui/button";
import { formatVND } from "@/lib/utils";
import { siteConfig } from "@/config/site";

export default function CartPage() {
  const { items, hydrated, updateItemQty, removeItem, total } = useCart();
  const zaloUrl = `https://zalo.me/${siteConfig.contact.zalo.replace(/\D/g, "")}`;
  const itemCount = items.reduce((sum, i) => sum + i.qty, 0);

  if (!hydrated) {
    return (
      <div
        className="mx-auto flex max-w-4xl flex-col items-center px-4 py-16 text-center"
        role="status"
      >
        <ShoppingBag
          className="h-10 w-10 animate-pulse text-muted-foreground/40"
          aria-hidden="true"
        />
        <p className="mt-3 text-sm text-muted-foreground">Đang tải giỏ hàng…</p>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center">
        <ShoppingBag className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
        <h1 className="mt-4 text-xl font-semibold text-foreground">Giỏ hàng đang trống</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Chọn sản phẩm từ cửa hàng để thêm vào giỏ hàng.
        </p>
        <Link href="/san-pham" className="mt-6">
          <Button>Xem sản phẩm</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Giỏ hàng</h1>
        <span className="text-sm text-muted-foreground tabular-nums">{itemCount} sản phẩm</span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Left: cart items */}
        <div className="self-start rounded-lg border border-border bg-card px-4">
          {items.map((item) => (
            <CartItemRow
              key={item.productId}
              item={item}
              onUpdateQty={updateItemQty}
              onRemove={removeItem}
            />
          ))}
        </div>

        {/* Right: summary */}
        <aside className="space-y-4">
          <div className="rounded-lg border border-border bg-card p-5">
            <h2 className="text-base font-semibold text-foreground">Tóm tắt đơn hàng</h2>
            <dl className="mt-4 space-y-2.5 border-b border-border pb-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Số lượng</dt>
                <dd className="font-medium text-foreground tabular-nums">{itemCount} sản phẩm</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Tạm tính</dt>
                <dd className="font-medium text-foreground tabular-nums">{formatVND(total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Giao hàng</dt>
                <dd className="text-xs text-muted-foreground">Xác nhận khi gọi</dd>
              </div>
            </dl>

            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-sm font-semibold text-foreground">Tổng cộng</span>
              <span className="text-xl font-bold text-primary tabular-nums">
                {formatVND(total)}
              </span>
            </div>

            <div className="mt-5 space-y-2">
              <Link href="/dat-hang" className="block">
                <Button size="lg" className="w-full gap-2">
                  Tiến hành đặt hàng
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
              <Link href="/san-pham" className="block">
                <Button variant="outline" className="w-full">
                  Tiếp tục chọn hàng
                </Button>
              </Link>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Hỗ trợ đặt nhanh</p>
            <div className="mt-2 flex flex-wrap gap-3">
              <a
                href={`tel:${siteConfig.contact.hotline.replace(/\s+/g, "")}`}
                className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline tabular-nums"
              >
                <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                {siteConfig.contact.hotline}
              </a>
              <a
                href={zaloUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Nhắn Zalo
              </a>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
