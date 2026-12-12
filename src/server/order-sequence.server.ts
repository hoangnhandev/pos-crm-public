// Order code sequence — gap-free (FOR UPDATE OrderSequence). Phase P0.
// Dùng chung POS + WEB (thay generateOrderCode count+1 cũ, racy dưới tải đồng thời).
import { Prisma } from "@prisma/client";

// Mã đơn DH-N: SELECT FOR UPDATE OrderSequence(prefix='DH') trong tx → serialize
// 2 tx concurrent → 2 số liên tiếp, KHÔNG gap, KHÔNG trùng. Fail-fast nếu thiếu row
// (migration phải init sẵn — KHÔNG fallback count/timestamp).
export async function generateOrderCode(tx: Prisma.TransactionClient): Promise<string> {
  const rows = await tx.$queryRaw<{ id: number; nextNumber: number }[]>`
    SELECT id, "nextNumber" FROM "OrderSequence" WHERE prefix = 'DH' FOR UPDATE
  `;
  if (rows.length === 0) {
    throw new Error("OrderSequence chưa được khởi tạo (migration thiếu init row 'DH')");
  }
  const current = rows[0].nextNumber;
  await tx.orderSequence.update({
    where: { id: rows[0].id },
    data: { nextNumber: current + 1 },
  });
  return `DH-${current}`;
}
