// Inventory service — append-only (INSERT only). Phase 02 NF2.
// Tồn = compute-on-read SUM(delta). KHÔNG có method update/delete movement.
import { Prisma, type MovementReason } from "@prisma/client";
import { prisma } from "./db.server";

// Tồn hiện tại của 1 product = SUM(delta).
export async function getCurrentStock(productId: number): Promise<number> {
  const agg = await prisma.inventoryMovement.aggregate({
    where: { productId },
    _sum: { delta: true },
  });
  return agg._sum.delta ?? 0;
}

// Tồn tại thời điểm trong $transaction (cho createOrder atomic #6/#11).
// Đọc trên tx client → thấy state đã lock, compute-on-read nhất quán.
export async function computeStockAtTx(
  tx: Prisma.TransactionClient,
  productId: number,
): Promise<number> {
  const agg = await tx.inventoryMovement.aggregate({
    where: { productId },
    _sum: { delta: true },
  });
  return agg._sum.delta ?? 0;
}

// Append-only INSERT. Validate delta âm không vượt tồn (hao hụt/rã đông).
export async function recordMovement(input: {
  productId: number;
  delta: number;
  reason: MovementReason;
  refType?: string | null;
  refId?: number | null;
  note?: string | null;
  createdBy?: number | null;
}) {
  if (input.delta < 0) {
    const stock = await getCurrentStock(input.productId);
    if (Math.abs(input.delta) > stock) {
      throw new Error(`Không thể trừ ${Math.abs(input.delta)}, chỉ còn ${stock} trong kho`);
    }
  }
  return prisma.inventoryMovement.create({ data: input });
}
