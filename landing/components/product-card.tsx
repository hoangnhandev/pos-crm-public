"use client";

import Image from "next/image";
import * as Dialog from "@radix-ui/react-dialog";
import { Minus, Package, Plus, ShoppingCart, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatVND } from "@/lib/utils";
import type { PublicProduct } from "@/lib/types";
import { addToCart, getCart, updateQty } from "@/lib/cart";
import { siteConfig } from "@/config/site";

export function ProductCard({ product }: { product: PublicProduct }) {
  const [qty, setQty] = useState(0);
  const [imgError, setImgError] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const sync = () => {
      const found = getCart().find((i) => i.productId === product.id);
      setQty(found?.qty ?? 0);
    };
    sync();
    window.addEventListener("withly:cart-updated", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("withly:cart-updated", sync);
      window.removeEventListener("storage", sync);
    };
  }, [product.id]);

  function handleAdd() {
    addToCart(product, 1);
  }

  function handleChangeQty(next: number) {
    updateQty(product.id, next);
  }

  return (
    <>
      <Card className="group flex flex-col overflow-hidden transition-colors duration-150 hover:border-primary/40">
        <button
          type="button"
          onClick={(e) => {
            lastTriggerRef.current = e.currentTarget;
            setDetailOpen(true);
          }}
          aria-label={`Xem chi tiết ${product.name}`}
          className="relative aspect-square w-full cursor-pointer overflow-hidden bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {product.imageUrl && !imgError ? (
            <Image
              src={product.imageUrl}
              alt={product.name}
              fill
              unoptimized
              sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw"
              className="object-cover transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-[1.02]"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center text-muted-foreground">
              <Package className="h-6 w-6" aria-hidden="true" />
              <span className="line-clamp-2 text-xs font-medium">{product.name}</span>
            </div>
          )}
        </button>

        <CardContent className="flex flex-1 flex-col gap-1.5 p-3.5">
          {product.category && (
            <span className="text-xs font-medium text-muted-foreground">{product.category}</span>
          )}
          <button
            type="button"
            onClick={(e) => {
              lastTriggerRef.current = e.currentTarget;
              setDetailOpen(true);
            }}
            className="line-clamp-2 min-h-[2.5rem] cursor-pointer text-left text-sm font-medium text-foreground hover:text-primary focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {product.name}
          </button>

          <div className="mt-auto flex items-baseline gap-1 pt-1">
            <span className="text-base font-semibold text-primary tabular-nums">
              {formatVND(product.price)}
            </span>
            <span className="text-xs text-muted-foreground">/ {product.unit}</span>
          </div>

          <div className="pt-2">
            {qty === 0 ? (
              <Button size="sm" className="h-9 w-full" onClick={handleAdd}>
                <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                Thêm vào giỏ
              </Button>
            ) : (
              <div
                className="flex h-9 items-center justify-between rounded-lg border border-primary/40 bg-accent px-1"
                role="group"
                aria-label={`Số lượng ${product.name}`}
              >
                <button
                  type="button"
                  onClick={() => handleChangeQty(qty - 1)}
                  aria-label={`Giảm số lượng ${product.name}`}
                  className="flex h-7 w-8 cursor-pointer items-center justify-center rounded-md text-accent-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="text-xs font-semibold text-accent-foreground tabular-nums">
                  {qty} {product.unit}
                </span>
                <button
                  type="button"
                  onClick={() => handleChangeQty(qty + 1)}
                  aria-label={`Tăng số lượng ${product.name}`}
                  className="flex h-7 w-8 cursor-pointer items-center justify-center rounded-md text-accent-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
          <span className="sr-only" aria-live="polite">
            {qty > 0 ? `${product.name}: ${qty} trong giỏ hàng` : ""}
          </span>
        </CardContent>
      </Card>

      {/* Product quick-view modal (Radix Dialog for Esc, focus trap & focus restore) */}
      <Dialog.Root open={detailOpen} onOpenChange={setDetailOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40 backdrop-blur-[1px]" />
          <Dialog.Content
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              lastTriggerRef.current?.focus();
            }}
            className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-xl border border-border bg-card shadow-lg focus-visible:outline-none"
          >
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Đóng chi tiết sản phẩm"
                className="absolute right-3 top-3 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-md bg-card/90 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </Dialog.Close>

            <div className="grid sm:grid-cols-2">
              <div className="relative aspect-square w-full bg-muted">
                {product.imageUrl && !imgError ? (
                  <Image
                    src={product.imageUrl}
                    alt={product.name}
                    fill
                    unoptimized
                    className="object-cover"
                    onError={() => setImgError(true)}
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-muted-foreground">
                    <Package className="h-8 w-8" aria-hidden="true" />
                    <span className="text-xs font-medium">{product.name}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-col p-5">
                {product.category && (
                  <span className="text-xs font-medium text-primary">{product.category}</span>
                )}
                <Dialog.Title className="mt-1 text-base font-semibold text-foreground">
                  {product.name}
                </Dialog.Title>
                <Dialog.Description className="sr-only">
                  Thông tin chi tiết sản phẩm {product.name}, giá {formatVND(product.price)} mỗi{" "}
                  {product.unit}.
                </Dialog.Description>
                <p className="mt-2 text-xl font-bold text-primary tabular-nums">
                  {formatVND(product.price)}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    / {product.unit}
                  </span>
                </p>

                <ul className="mt-4 space-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
                  <li>{siteConfig.contact.storagePromise}</li>
                  <li>{siteConfig.contact.deliveryArea}</li>
                  <li>Đặt hàng trực tuyến hoặc gọi {siteConfig.contact.hotline}</li>
                </ul>

                <div className="mt-auto pt-5">
                  {qty === 0 ? (
                    <Button className="w-full" onClick={handleAdd}>
                      <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                      Thêm vào giỏ hàng
                    </Button>
                  ) : (
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 flex-1 items-center justify-between rounded-lg border border-primary/40 bg-accent px-1.5">
                        <button
                          type="button"
                          onClick={() => handleChangeQty(qty - 1)}
                          aria-label="Giảm số lượng"
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-accent-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span className="text-sm font-semibold text-accent-foreground tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleChangeQty(qty + 1)}
                          aria-label="Tăng số lượng"
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-accent-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                      <Dialog.Close asChild>
                        <Button variant="outline">Xong</Button>
                      </Dialog.Close>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
