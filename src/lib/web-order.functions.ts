// CRM web-order workflow — confirm/reject đơn NEW+WEB từ storefront. Phase P5.
// confirmWebOrder: lock sản phẩm thứ tự tăng dần (giống POS) → lock+revalidate Order →
// finalizeOrder (dùng snapshot OrderItem bất biến, KHÔNG đọc lại giá Product hiện tại).
// rejectWebOrder: chỉ lock Order (không cần lock sản phẩm — không có stock operation).
import { createServerFn } from "@tanstack/react-start";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db.server";
import { getCurrentUser } from "@/server/auth-service.server";
import { finalizeOrder } from "@/server/order-finalize.server";
import { confirmWebOrderSchema, rejectWebOrderSchema } from "@/lib/types";

export const confirmWebOrder = createServerFn({ method: "POST" })
  .validator((raw: unknown) => confirmWebOrderSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();

    // Preliminary read (ngoài tx) — chỉ để lấy productIds cần lock. Trạng thái sẽ được
    // revalidate LẠI trong tx sau khi lock (có thể đã đổi giữa preliminary read và lock).
    const preview = await prisma.order.findUnique({
      where: { id: data.orderId },
      include: { items: true },
    });
    if (!preview) throw new Error("Đơn hàng không tồn tại");

    const productIds = [...new Set(preview.items.map((i) => i.productId))].sort((a, b) => a - b);

    return prisma.$transaction(async (tx) => {
      // 1. Lock sản phẩm thứ tự tăng dần — GIỐNG POS (tránh deadlock khi 2 flow chạy
      // đồng thời trên các sản phẩm chung).
      if (productIds.length > 0) {
        await tx.$queryRaw`SELECT id FROM "Product" WHERE id IN (${Prisma.join(productIds)}) ORDER BY id FOR UPDATE`;
      }

      // 2. Lock Order TRƯỚC khi đọc lại (tránh TOCTOU — đọc sau khi lock đảm bảo thấy
      // state mới nhất, không phải state có thể stale từ trước khi lock được giữ).
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${data.orderId} FOR UPDATE`;
      const order = await tx.order.findUniqueOrThrow({
        where: { id: data.orderId },
        include: { items: true },
      });

      // 3. Revalidate: chỉ xác nhận đơn NEW + WEB (có thể admin khác đã confirm/reject
      // giữa lúc preliminary read và lúc lock này).
      if (order.status !== "NEW" || order.source !== "WEB") {
        throw new Error("Đơn không ở trạng thái chờ xác nhận");
      }

      // 4. finalizeOrder — precondition: sản phẩm đã lock ở bước 1. Tính từ OrderItem
      // snapshot bất biến (price/costPriceSnapshot tại thời điểm khách đặt), KHÔNG đọc
      // lại giá Product hiện tại.
      const { invoiceCode, total } = await finalizeOrder(tx, {
        orderId: order.id,
        items: order.items.map((i) => ({
          productId: i.productId,
          qty: i.qty,
          name: i.name,
          price: i.price,
          costPriceSnapshot: i.costPriceSnapshot,
        })),
        userId: user.id,
        discount: order.discount,
        vatPct: order.vatPct,
        action: "confirm_web_order",
      });

      return { ok: true, invoiceCode, total };
    });
  });

export const rejectWebOrder = createServerFn({ method: "POST" })
  .validator((raw: unknown) => rejectWebOrderSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();

    return prisma.$transaction(async (tx) => {
      // Chỉ cần lock Order — reject KHÔNG động tới tồn kho/hóa đơn.
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${data.orderId} FOR UPDATE`;
      const order = await tx.order.findUniqueOrThrow({ where: { id: data.orderId } });

      if (order.status !== "NEW" || order.source !== "WEB") {
        throw new Error("Đơn không ở trạng thái chờ xác nhận");
      }

      await tx.order.update({
        where: { id: order.id },
        data: { status: "CANCELLED" },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "reject_web_order",
          entity: "Order",
          entityId: String(order.id),
          meta: {
            reason: data.reason ?? null,
          } as Prisma.InputJsonValue,
        },
      });

      return { ok: true };
    });
  });
