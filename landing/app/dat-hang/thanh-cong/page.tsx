"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Phone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { clearCart } from "@/lib/cart";

const ORDER_CODE_KEY = "withly_order_code";

export default function OrderSuccessPage() {
  const [orderCode, setOrderCode] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const timer = window.setTimeout(() => {
      try {
        const code = window.sessionStorage.getItem(ORDER_CODE_KEY);
        setOrderCode(code);
        if (code) {
          window.sessionStorage.removeItem(ORDER_CODE_KEY);
          clearCart();
        }
      } catch {
        setOrderCode(null);
      } finally {
        setReady(true);
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  if (!ready) return <div className="mx-auto max-w-md px-4 py-16" />;

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-success">
        <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground">
        Đặt hàng thành công
      </h1>

      {orderCode ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Mã đơn hàng của bạn:{" "}
          <span className="font-mono font-semibold text-primary">{orderCode}</span>
        </p>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          Đơn hàng đã được ghi nhận. Chúng tôi sẽ liên hệ xác nhận trong thời gian sớm nhất.
        </p>
      )}

      <p className="mt-4 text-sm text-muted-foreground">
        Nhân viên {siteConfig.name} sẽ gọi xác nhận qua số điện thoại bạn vừa cung cấp. Cần hỗ trợ
        gấp, vui lòng liên hệ hotline:
      </p>
      <a
        href={`tel:${siteConfig.contact.hotline.replace(/\s+/g, "")}`}
        className="mt-2 inline-flex items-center gap-2 font-semibold text-primary hover:underline tabular-nums"
      >
        <Phone className="h-4 w-4" aria-hidden="true" />
        {siteConfig.contact.hotline}
      </a>

      <Link href="/san-pham" className="mt-8">
        <Button>Tiếp tục mua sắm</Button>
      </Link>
    </div>
  );
}
