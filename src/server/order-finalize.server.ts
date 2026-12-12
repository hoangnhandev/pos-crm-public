// Order finalize — shared stock validate + movements + invoice + audit. Phase P0.
// Extracted từ pos.functions.ts (steps 4-8), tái dùng bởi confirmWebOrder (Phase 05).
//
// PRECONDITION (bắt buộc, caller đảm bảo TRƯỚC khi gọi):
//   - Đã lock các Product liên quan bằng SELECT ... FOR UPDATE, theo thứ tự ID
//     tăng dần (deterministic ascending), TRONG CÙNG transaction `tx` truyền vào.
//   - Đã lock/re-read Order (nếu Order đã tồn tại từ trước, ví dụ WEB confirm) và
//     revalidate trạng thái hợp lệ (status=NEW, source=WEB) NGAY TRƯỚC khi gọi.
//   - `items` là snapshot bất biến (price, costPriceSnapshot đã snapshot tại thời
//     điểm tạo đơn — KHÔNG đọc lại giá Product hiện tại).
//
// Hàm này KHÔNG tự lock gì cả — chỉ vận hành trên state đã được caller khóa.
import { Prisma } from "@prisma/client";
import { computeStockAtTx } from "@/server/inventory-service.server";
import { generateInvoiceNumber } from "@/server/invoice-service.server";
import { computeOrderTotals } from "@/lib/order-totals";

type FinalizeItem = {
  productId: number;
  qty: number;
  name: string; // snapshot tên (dùng cho thông báo lỗi tồn kho)
  price: number; // salePrice snapshot
  costPriceSnapshot: number;
};

export type FinalizeOrderInput = {
  orderId: number;
  items: FinalizeItem[];
  userId: number;
  discount: number;
  vatPct: number;
  action: "create_order" | "confirm_web_order";
  /** Audit meta bổ sung theo caller (vd priceOverrides từ POS). */
  extraAuditMeta?: Record<string, unknown>;
};

export type FinalizeOrderResult = {
  invoiceCode: string;
  total: number;
};

export async function finalizeOrder(
  tx: Prisma.TransactionClient,
  input: FinalizeOrderInput,
): Promise<FinalizeOrderResult> {
  const { orderId, items, userId, discount, vatPct, action, extraAuditMeta } = input;

  // Idempotent guard: 1 order → tối đa 1 hóa đơn gốc. Gọi lần 2 (double-confirm) → lỗi,
  // KHÔNG double-invoice.
  const existingInvoice = await tx.invoice.findFirst({
    where: { orderId },
    select: { id: true },
  });
  if (existingInvoice) {
    throw new Error("Đơn hàng đã có hóa đơn — không thể xác nhận lại");
  }

  // Validate tồn kho (compute-on-read trong tx — lock đã giữ từ precondition).
  for (const item of items) {
    const stock = await computeStockAtTx(tx, item.productId);
    if (item.qty > stock) {
      throw new Error(`Tồn kho không đủ: ${item.name} chỉ còn ${stock}`);
    }
  }

  const totals = computeOrderTotals({
    items: items.map((i) => ({ qty: i.qty, price: i.price })),
    discount,
    vatPct,
  });

  // InventoryMovement(-qty) per item (reason=sale, ref=Order).
  await tx.inventoryMovement.createMany({
    data: items.map((i) => ({
      productId: i.productId,
      delta: -i.qty,
      reason: "sale" as const,
      refType: "Order",
      refId: orderId,
      createdBy: userId,
    })),
  });

  // Invoice gap-free (FOR UPDATE InvoiceSequence).
  const invoiceCode = await generateInvoiceNumber(tx);
  await tx.invoice.create({
    data: {
      code: invoiceCode,
      orderId,
      issuedAt: new Date(),
      status: "VALID",
    },
  });

  await tx.order.update({
    where: { id: orderId },
    data: { status: "PROCESSING" },
  });

  await tx.auditLog.create({
    data: {
      userId,
      action,
      entity: "Order",
      entityId: String(orderId),
      meta: {
        invoiceCode,
        total: totals.total,
        ...extraAuditMeta,
      } as Prisma.InputJsonValue,
    },
  });

  return { invoiceCode, total: totals.total };
}
