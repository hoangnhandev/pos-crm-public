import { Plus } from "lucide-react";
import { ProductThumb } from "@/components/products/product-thumb";
import { formatVND } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProductDTO } from "@/lib/types";

export type POSProduct = ProductDTO & { stock: number };

interface POSProductCardProps {
  product: POSProduct;
  qtyInCart?: number;
  onAdd: () => void;
}

export function POSProductCard({ product, qtyInCart = 0, onAdd }: POSProductCardProps) {
  const lowStock = product.stock <= product.minStock;
  const outOfStock = product.stock <= 0;

  return (
    <button
      type="button"
      onClick={onAdd}
      disabled={outOfStock}
      aria-label={`Thêm ${product.name} vào đơn`}
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-lg border bg-card text-left transition-[border-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        qtyInCart > 0
          ? "border-primary ring-1 ring-primary/30"
          : "border-border hover:border-primary/50",
        outOfStock ? "cursor-not-allowed opacity-50 active:scale-100" : "cursor-pointer",
      )}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        <ProductThumb
          product={product}
          size={180}
          showNameFallback
          className="transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-[1.02]"
        />
        <span
          className={cn(
            "absolute right-2 top-2 rounded px-1.5 py-0.5 text-xs font-medium tabular-nums shadow-xs",
            outOfStock
              ? "bg-red-50 text-red-700 ring-1 ring-red-200"
              : lowStock
                ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                : "bg-card/90 text-foreground ring-1 ring-border",
          )}
        >
          {outOfStock ? "Hết" : `Tồn ${product.stock}`}
        </span>
        {qtyInCart > 0 && (
          <span className="absolute left-2 top-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular-nums">
            {qtyInCart}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-2.5">
        <p className="line-clamp-2 text-xs font-medium leading-snug text-foreground">
          {product.name}
        </p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {product.category} · {product.unit}
        </p>
        <div className="mt-auto flex items-center justify-between pt-2">
          <span className="text-sm font-semibold text-primary tabular-nums">
            {formatVND(product.salePrice)}
          </span>
          <span
            className="flex h-6 w-6 items-center justify-center rounded-md bg-accent text-accent-foreground transition-colors duration-150 group-hover:bg-primary group-hover:text-primary-foreground"
            aria-hidden="true"
          >
            <Plus className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </button>
  );
}
