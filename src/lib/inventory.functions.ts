// Inventory server fns (createServerFn) — stock levels, movements, adjustments. Phase 02.
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "@/server/db.server";
import { getCurrentUser } from "@/server/auth-service.server";
import { recordMovement } from "@/server/inventory-service.server";
import { logAudit } from "@/server/audit.server";
import {
  adjustmentSchema,
  initialStockSchema,
  movementQuerySchema,
  type MovementDTO,
  type StockLevel,
} from "@/lib/types";

// Tồn kho compute-on-read: groupBy productId SUM(delta) + products.
export const getStockLevels = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const movements = await prisma.inventoryMovement.groupBy({
    by: ["productId"],
    _sum: { delta: true },
  });
  const stockMap = new Map(movements.map((m) => [m.productId, m._sum.delta ?? 0]));
  const products = await prisma.product.findMany({
    where: { active: true },
    select: {
      id: true,
      sku: true,
      name: true,
      minStock: true,
      unit: { select: { name: true } },
    },
  });
  return products.map(
    (p) =>
      ({
        productId: p.id,
        name: p.name,
        sku: p.sku,
        stock: stockMap.get(p.id) ?? 0,
        minStock: p.minStock,
        unit: p.unit.name,
      }) satisfies StockLevel,
  );
});

// Lịch sử movement 1 product (mới nhất, max 100).
export const getProductMovements = createServerFn({ method: "GET" })
  .validator((raw: unknown) => movementQuerySchema.parse(raw))
  .handler(async ({ data }) => {
    await getCurrentUser();
    const rows = await prisma.inventoryMovement.findMany({
      where: { productId: data.productId },
      include: { user: { select: { username: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(
      (r) =>
        ({
          id: r.id,
          productId: r.productId,
          delta: r.delta,
          reason: r.reason,
          refType: r.refType,
          refId: r.refId,
          note: r.note,
          createdAt: r.createdAt.toISOString(),
          createdBy: r.createdBy,
          username: r.user?.username ?? null,
        }) satisfies MovementDTO,
    );
  });

// Hao hụt / rã đông / hư hỏng: delta âm, validate không vượt tồn.
export const recordAdjustment = createServerFn({ method: "POST" })
  .validator((raw: unknown) => adjustmentSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    const mv = await recordMovement({
      productId: data.productId,
      delta: -data.qty,
      reason: "adjustment",
      refType: "Adjustment",
      note: `${data.reason}${data.note ? ": " + data.note : ""}`,
      createdBy: user.id,
    });
    await logAudit({
      userId: user.id,
      action: "adjust_stock",
      entity: "Product",
      entityId: String(data.productId),
      meta: { delta: -data.qty, reason: data.reason },
    });
    return { ok: true, movementId: mv.id };
  });

// Nhập kho ban đầu.
export const recordInitialStock = createServerFn({ method: "POST" })
  .validator((raw: unknown) => initialStockSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    const mv = await recordMovement({
      productId: data.productId,
      delta: data.qty,
      reason: "initial",
      createdBy: user.id,
    });
    return { ok: true, movementId: mv.id };
  });
