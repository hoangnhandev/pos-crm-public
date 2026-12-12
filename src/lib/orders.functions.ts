// Order list/detail/cancel server fns (createServerFn) — client-callable. Phase 03.
// cancelOrder = $tx đảo movement (+qty, return) + void invoice + audit (KHÔNG xóa #19).
import { createServerFn } from "@tanstack/react-start";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db.server";
import { getCurrentUser } from "@/server/auth-service.server";
import { toOrderDTO } from "@/server/order-service.server";
import { idSchema, cancelOrderSchema, type OrderDTO } from "@/lib/types";

export const getOrders = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const rows = await prisma.order.findMany({
    include: { items: true, customer: true, invoices: true },
    orderBy: { date: "desc" },
  });
  return rows.map(toOrderDTO) as OrderDTO[];
});

export const getOrder = createServerFn({ method: "GET" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => {
    await getCurrentUser();
    const row = await prisma.order.findUnique({
      where: { id: data.id },
      include: { items: true, customer: true, invoices: true },
    });
    if (!row) throw new Error("Không tìm thấy đơn hàng");
    return toOrderDTO(row);
  });

// Hủy đơn đã trừ tồn → đảo movement (+qty, reason=return) + void invoice + audit (#19).
export const cancelOrder = createServerFn({ method: "POST" })
  .validator((raw: unknown) => cancelOrderSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    return prisma.$transaction(async (tx) => {
      const order = await tx.order.findUniqueOrThrow({
        where: { id: data.orderId },
        include: { items: true, invoices: true },
      });
      if (order.status === "CANCELLED") throw new Error("Đơn hàng đã hủy");

      // Đơn NEW (web chờ xác nhận) chưa có movement/invoice — finalizeOrder chưa
      // từng chạy. Chỉ cần chuyển CANCELLED + audit, KHÔNG đảo movement/void invoice.
      if (order.status !== "NEW") {
        // Đảo movement (+qty) — KHÔNG xóa movement cũ (append-only).
        await tx.inventoryMovement.createMany({
          data: order.items.map((i) => ({
            productId: i.productId,
            delta: i.qty,
            reason: "return" as const,
            refType: "Order",
            refId: order.id,
            createdBy: user.id,
          })),
        });
        // Void hóa đơn gốc (parentInvoiceId null) nếu còn VALID.
        const primary = order.invoices.find((i) => i.parentInvoiceId === null);
        if (primary && primary.status === "VALID") {
          await tx.invoice.update({
            where: { id: primary.id },
            data: {
              status: "VOID",
              voidedAt: new Date(),
              voidReason: data.reason ?? "Hủy đơn",
            },
          });
        }
      }

      await tx.order.update({
        where: { id: order.id },
        data: { status: "CANCELLED" },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "cancel_order",
          entity: "Order",
          entityId: String(order.id),
          meta: {
            before: order.status,
            after: "CANCELLED",
          } as Prisma.InputJsonValue,
        },
      });
      return { ok: true };
    });
  });
