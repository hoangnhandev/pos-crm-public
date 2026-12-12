// Product adapter: Prisma row → DTO (mock shape). Phase 02.
import type { Product } from "@prisma/client";
import type { ProductDTO } from "@/lib/types";

type ProductRow = Product & {
  category: { name: string };
  unit: { name: string };
};

// Map Prisma row (include category/unit) → ProductDTO khớp mock shape.
export function toProductDTO(row: ProductRow): ProductDTO {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    categoryId: row.categoryId,
    category: row.category.name,
    unitId: row.unitId,
    unit: row.unit.name,
    costPrice: row.costPrice,
    salePrice: row.salePrice,
    imageEmoji: row.imageEmoji,
    imageUrl: row.imageUrl,
    active: row.active,
    minStock: row.minStock,
  };
}
