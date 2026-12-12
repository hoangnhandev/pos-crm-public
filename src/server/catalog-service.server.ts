// Catalog service — referential integrity check cho Category & Unit. Phase 02+.
// Product.categoryId/unitId NOT NULL, no cascade → KHÔNG cho ẩn nếu còn product active.
import { prisma } from "./db.server";

// Kind định nghĩa 2 thực thể có cấu trúc giống nhau (DRY): cả 2 chỉ là {name} ref bởi Product.
export type CatalogKind = "category" | "unit";

// Đếm số product active đang tham chiếu category/unit. >0 → block deactivate.
export async function countActiveProductsByCatalog(kind: CatalogKind, id: number): Promise<number> {
  const where = kind === "category" ? { categoryId: id } : { unitId: id };
  return prisma.product.count({ where: { ...where, active: true } });
}
