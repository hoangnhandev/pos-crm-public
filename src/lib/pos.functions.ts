// POS createOrder — atomic $transaction. Phase 03 CORE.
// SELECT FOR UPDATE product → validate stock → Order + OrderItems(snapshot) +
// InventoryMovement(-qty) + Invoice(gap-free) + AuditLog. Tx NGẮN (NF2). Crash → rollback (#23).
import { createServerFn } from "@tanstack/react-start";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db.server";
import { getCurrentUser } from "@/server/auth-service.server";
import { generateOrderCode } from "@/server/order-sequence.server";
import { finalizeOrder } from "@/server/order-finalize.server";
import { computeOrderTotals } from "@/lib/order-totals";
import { createOrderSchema } from "@/lib/types";

type Snapshot = {
  productId: number;
  qty: number;
  name: string;
  unit: string;
  price: number; // salePrice snapshot
  costPrice: number; // costPrice snapshot (#40)
};

export const createOrder = createServerFn({ method: "POST" })
  .validator((raw: unknown) => createOrderSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    return prisma.$transaction(async (tx) => {
      // Thứ tự lock deterministic tăng dần theo ID — khớp confirmWebOrder (Phase 05),
      // tránh deadlock khi POS và web-confirm chạy đồng thời trên các sản phẩm chung.
      const ids = [...new Set(data.items.map((i) => i.productId))].sort((a, b) => a - b);

      // 1. SELECT FOR UPDATE products — acquire row locks (chống race #11).
      // Lock giữ tới COMMIT → bảo vệ findMany (bước 2) trong cùng tx. KHÔNG xóa bước này.
      await tx.$queryRaw`SELECT id FROM "Product" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;

      // 2. Đọc snapshot products + unit (trong tx, lock vẫn giữ). KHÔNG tin client.
      const products = await tx.product.findMany({
        where: { id: { in: ids } },
        include: { unit: true },
      });
      const prodMap = new Map(products.map((p) => [p.id, p]));
      for (const item of data.items) {
        if (!prodMap.has(item.productId)) {
          throw new Error(`Sản phẩm không tồn tại: id ${item.productId}`);
        }
      }

      // 3. Tính snapshot giá (compute price/costPrice tại thời điểm bán). Stock
      // validate đã chuyển vào finalizeOrder (dùng chung với web-confirm).
      const snapshots: Snapshot[] = data.items.map((item) => {
        const p = prodMap.get(item.productId)!;
        const finalPrice = item.price !== undefined ? item.price : p.salePrice;
        return {
          productId: item.productId,
          qty: item.qty,
          name: p.name,
          unit: p.unit.name,
          price: finalPrice,
          costPrice: p.costPrice,
        };
      });

      // 4. Tính total + validate discount (snapshot price, không tin client).
      const totals = computeOrderTotals({
        items: snapshots.map((s) => ({ qty: s.qty, price: s.price })),
        discount: data.discount,
        vatPct: data.vatPct,
      });
      if (data.discount > totals.subtotal) {
        throw new Error(`Giảm giá vượt tổng tiền hàng (${totals.subtotal}₫)`);
      }

      // 5. Insert Order + OrderItems (snapshot name/unit/price/costPriceSnapshot).
      const code = await generateOrderCode(tx);
      const order = await tx.order.create({
        data: {
          code,
          customerId: data.customerId,
          date: new Date(),
          status: "PROCESSING",
          source: "POS",
          payment: data.payment,
          paymentMethod: data.paymentMethod,
          discount: totals.discount,
          vatPct: data.vatPct,
          note: data.note ?? null,
          createdBy: user.id,
          items: {
            create: snapshots.map((s) => ({
              productId: s.productId,
              name: s.name,
              qty: s.qty,
              unit: s.unit,
              price: s.price,
              costPriceSnapshot: s.costPrice,
            })),
          },
        },
      });

      // 6-9. Validate tồn kho + InventoryMovement + Invoice gap-free + AuditLog
      // (finalizeOrder — dùng chung với confirmWebOrder, precondition: products đã lock ở bước 1).
      const priceOverrides = snapshots
        .filter((s) => s.price !== prodMap.get(s.productId)!.salePrice)
        .map((s) => ({
          productId: s.productId,
          name: s.name,
          originalPrice: prodMap.get(s.productId)!.salePrice,
          customPrice: s.price,
          belowCost: s.price < s.costPrice,
        }));

      const { invoiceCode, total } = await finalizeOrder(tx, {
        orderId: order.id,
        items: snapshots.map((s) => ({
          productId: s.productId,
          qty: s.qty,
          name: s.name,
          price: s.price,
          costPriceSnapshot: s.costPrice,
        })),
        userId: user.id,
        discount: totals.discount,
        vatPct: data.vatPct,
        action: "create_order",
        extraAuditMeta: {
          orderCode: code,
          priceOverrides: priceOverrides.length > 0 ? priceOverrides : undefined,
        },
      });

      return {
        ok: true,
        orderId: order.id,
        orderCode: code,
        invoiceCode,
        total,
      };
    });
  });
