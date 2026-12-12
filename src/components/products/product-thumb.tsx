import { useState } from "react";
import { Package } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProductDTO } from "@/lib/types";

interface ProductThumbProps {
  product: Pick<ProductDTO, "imageUrl"> & { name?: string; imageEmoji?: string | null };
  size?: number;
  showNameFallback?: boolean;
  className?: string;
}

export function ProductThumb({
  product,
  size = 40,
  showNameFallback = false,
  className,
}: ProductThumbProps) {
  const [failed, setFailed] = useState(false);

  if (product.imageUrl && !failed) {
    return (
      <img
        src={product.imageUrl}
        alt={product.name ?? ""}
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
        className={cn("h-full w-full object-cover", className)}
      />
    );
  }

  return (
    <div
      className={cn(
        "flex h-full w-full flex-col items-center justify-center gap-1 bg-muted px-1 text-center text-muted-foreground",
        className,
      )}
    >
      <Package className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
      {showNameFallback && product.name && (
        <span className="line-clamp-2 text-xs font-medium leading-tight">{product.name}</span>
      )}
    </div>
  );
}
