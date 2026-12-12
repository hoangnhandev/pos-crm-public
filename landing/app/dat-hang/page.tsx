"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/hooks/use-cart";
import { CheckoutForm } from "@/components/checkout-form";

export default function CheckoutPage() {
  const router = useRouter();
  const { items, hydrated, total } = useCart();

  useEffect(() => {
    if (hydrated && items.length === 0) {
      router.replace("/gio-hang");
    }
  }, [hydrated, items.length, router]);

  if (!hydrated || items.length === 0) {
    return <div className="mx-auto max-w-5xl px-4 py-10" />;
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Đặt hàng</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Điền thông tin nhận hàng — nhân viên {`Hoàng Nhân POS`} sẽ gọi xác nhận trước khi giao.
        </p>
      </div>
      <CheckoutForm items={items} total={total} />
    </div>
  );
}
