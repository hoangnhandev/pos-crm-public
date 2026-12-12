// Order service — DTO adapter (toOrderDTO/toOrderItemDTO). Phase 03.
// (computeOrderTotals đã tách sang src/lib/order-totals.ts — client-safe, DRY.)
// (generateOrderCode đã tách sang src/server/order-sequence.server.ts — Phase P0.)
import { Prisma, type OrderItem } from "@prisma/client";
import type { OrderDTO, OrderItemDTO } from "@/lib/types";

// Order row include items + customer + invoices (1 order → N invoice, credit note).
type OrderRow = Prisma.OrderGetPayload<{
  include: { items: true; customer: true; invoices: true };
}>;

export function toOrderItemDTO(row: OrderItem): OrderItemDTO {
  return {
    id: row.id,
    productId: row.productId,
    name: row.name,
    qty: row.qty,
    unit: row.unit,
    price: row.price,
    costPriceSnapshot: row.costPriceSnapshot,
  };
}

// Hóa đơn gốc = invoice có parentInvoiceId null (credit note có parent).
export function toOrderDTO(row: OrderRow): OrderDTO {
  const primary = row.invoices.find((i) => i.parentInvoiceId === null) ?? null;
  return {
    id: row.id,
    code: row.code,
    customerId: row.customerId,
    customerName: row.customer.name,
    customerPhone: row.customer.phone,
    date: row.date.toISOString(),
    status: row.status,
    source: row.source,
    payment: row.payment,
    paymentMethod: row.paymentMethod,
    discount: row.discount,
    vatPct: row.vatPct,
    note: row.note,
    items: row.items.map(toOrderItemDTO),
    invoiceCode: primary?.code ?? null,
    webRequestId: row.webRequestId,
    recipientName: row.recipientName,
    recipientPhone: row.recipientPhone,
    deliveryAddress: row.deliveryAddress,
  };
}
