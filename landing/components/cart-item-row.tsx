"use client";

import Image from "next/image";
import { Minus, Package, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatVND } from "@/lib/utils";
import type { CartItem } from "@/lib/cart";

export function CartItemRow({
  item,
  onUpdateQty,
  onRemove,
}: {
  item: CartItem;
  onUpdateQty: (productId: number, qty: number) => void;
  onRemove: (productId: number) => void;
}) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="grid grid-cols-[4rem_minmax(0,1fr)_2.5rem] gap-x-3 gap-y-3 border-b border-border py-4 last:border-0 sm:grid-cols-[4rem_minmax(0,1fr)_auto_auto_2.5rem] sm:items-center">
      <div className="relative h-16 w-16 overflow-hidden rounded-md border border-border bg-muted">
        {item.imageUrl && !imgError ? (
          <Image
            src={item.imageUrl}
            alt={item.name}
            fill
            unoptimized
            className="object-cover"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
            <Package className="h-5 w-5" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="min-w-0">
        <h3 className="line-clamp-2 text-sm font-medium text-foreground">{item.name}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
          {formatVND(item.price)} / {item.unit}
        </p>
      </div>

      <button
        type="button"
        className="col-start-3 row-start-1 flex h-9 w-9 cursor-pointer items-center justify-center justify-self-end rounded-md text-muted-foreground transition-colors duration-150 hover:bg-red-50 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-start-5"
        onClick={() => onRemove(item.productId)}
        aria-label={`Xóa ${item.name} khỏi giỏ`}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>

      <div className="col-span-3 col-start-1 flex items-center justify-between gap-3 sm:col-span-2 sm:col-start-3 sm:row-start-1">
        <div
          className="inline-flex items-center rounded-md border border-border bg-card"
          role="group"
          aria-label={`Số lượng ${item.name}`}
        >
          <button
            type="button"
            className="flex h-9 w-9 cursor-pointer items-center justify-center text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => onUpdateQty(item.productId, item.qty - 1)}
            aria-label={`Giảm số lượng ${item.name}`}
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <span
            className="w-9 text-center text-sm font-medium text-foreground tabular-nums"
            aria-hidden="true"
          >
            {item.qty}
          </span>
          <span className="sr-only" aria-live="polite">
            {`Số lượng ${item.name}: ${item.qty}`}
          </span>
          <button
            type="button"
            className="flex h-9 w-9 cursor-pointer items-center justify-center text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => onUpdateQty(item.productId, item.qty + 1)}
            aria-label={`Tăng số lượng ${item.name}`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="w-24 shrink-0 text-right text-sm font-semibold text-foreground tabular-nums">
          {formatVND(item.price * item.qty)}
        </div>
      </div>
    </div>
  );
}
