// Invoice service — số gap-free (FOR UPDATE InvoiceSequence) + DTO adapter. Phase 03.
import { Prisma } from "@prisma/client";
import type { InvoiceDTO } from "@/lib/types";
import { computeOrderTotals } from "@/lib/order-totals";

type InvoiceRow = Prisma.InvoiceGetPayload<{
  include: { order: { include: { customer: true; items: true } } };
}>;

// Format HDYY-NNNNNN (vd: HD26-000001).
export function formatInvoiceNumber(year: number, num: number): string {
  return `HD${String(year).slice(-2)}-${String(num).padStart(6, "0")}`;
}

// Số hóa đơn gap-free: SELECT FOR UPDATE InvoiceSequence trong tx (#42).
// 2 tx concurrent → FOR UPDATE serialize → 2 số liên tiếp, KHÔNG gap.
export async function generateInvoiceNumber(tx: Prisma.TransactionClient): Promise<string> {
  const year = new Date().getFullYear();
  const rows = await tx.$queryRaw<{ id: number; nextNumber: number }[]>`
    SELECT id, "nextNumber" FROM "InvoiceSequence" WHERE year = ${year} FOR UPDATE
  `;
  if (rows.length === 0) {
    // Hóa đơn đầu năm: số = 1, next = 2.
    await tx.invoiceSequence.create({ data: { year, nextNumber: 2 } });
    return formatInvoiceNumber(year, 1);
  }
  const current = rows[0].nextNumber;
  await tx.invoiceSequence.update({
    where: { id: rows[0].id },
    data: { nextNumber: current + 1 },
  });
  return formatInvoiceNumber(year, current);
}

export function toInvoiceDTO(row: InvoiceRow): InvoiceDTO {
  return {
    id: row.id,
    code: row.code,
    orderId: row.orderId,
    orderCode: row.order.code,
    customerName: row.order.customer.name,
    customerPhone: row.order.customer.phone,
    customerAddress: row.order.customer.address,
    issuedAt: row.issuedAt.toISOString(),
    status: row.status,
    voidedAt: row.voidedAt?.toISOString() ?? null,
    voidReason: row.voidReason,
    parentInvoiceId: row.parentInvoiceId,
    total: computeOrderTotals({
      items: row.order.items.map((i) => ({ qty: i.qty, price: i.price })),
      discount: row.order.discount,
      vatPct: row.order.vatPct,
    }).total,
  };
}
