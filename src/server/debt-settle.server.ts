// Settle-debt core — toàn bộ validate + update có điều kiện + INCOME + audit nằm trong 1 transaction.
// Tách khỏi server fn để unit-test double-submit bằng fake tx client (không cần DB thật).
import type { Prisma } from "@prisma/client";
import { computeOrderTotals } from "@/lib/order-totals";
import { parseRangeUtc } from "@/server/report-service.server";
import type { SettleDebtInput } from "@/lib/types";

export type SettleDebtResult = {
  ok: true;
  collected: number;
  customerName: string;
  orderCount: number;
};

// Chạy bên trong prisma.$transaction: ném lỗi bất kỳ → rollback toàn bộ (không double PAID / double INCOME / audit mồ côi).
export async function settleDebtInTx(
  tx: Prisma.TransactionClient,
  data: SettleDebtInput,
  actorUserId: number,
): Promise<SettleDebtResult> {
  // 1. Fetch target orders trong tx (thấy trạng thái mới nhất tại thời điểm thu)
  const orders = await tx.order.findMany({
    where: { id: { in: data.orderIds } },
    include: {
      customer: true,
      items: { select: { qty: true, price: true } },
    },
  });

  if (orders.length !== data.orderIds.length) {
    throw new Error("Một số đơn hàng không tồn tại");
  }

  // 2. Cùng 1 khách, không đơn hủy (thông báo rõ trước khi chạm sổ thu)
  const firstCustId = orders[0].customerId;
  for (const o of orders) {
    if (o.customerId !== firstCustId) {
      throw new Error("Các đơn thanh toán phải thuộc cùng một khách hàng");
    }
    if (o.status === "CANCELLED") {
      throw new Error(`Đơn ${o.code} đã bị hủy, không thể thu nợ`);
    }
  }

  const { start: txnDate } = parseRangeUtc(data.date, data.date);
  const methodNote = data.paymentMethod === "CASH" ? "Tiền mặt" : "Chuyển khoản";
  let totalCollected = 0;

  for (const order of orders) {
    const orderTotal = computeOrderTotals({
      items: order.items.map((i) => ({ qty: i.qty, price: i.price })),
      discount: order.discount,
      vatPct: order.vatPct,
    }).total;
    totalCollected += orderTotal;

    // 3. Update CÓ ĐIỀU KIỆN: chỉ đơn DEBT chưa hủy. count !== 1 → submit song song đã thu
    //    đơn này → ném lỗi rollback cả transaction (an toàn double-submit).
    const updated = await tx.order.updateMany({
      where: { id: order.id, payment: "DEBT", status: { not: "CANCELLED" } },
      data: { payment: "PAID" },
    });
    if (updated.count !== 1) {
      throw new Error(`Đơn ${order.code} đã được thanh toán hoặc không phải công nợ`);
    }

    // 4. Ghi sổ thu INCOME "Thu khách" (trong cùng tx — rollback cùng đơn)
    await tx.transaction.create({
      data: {
        type: "INCOME",
        category: "Thu khách",
        amount: orderTotal,
        refType: "Order",
        refId: order.id,
        date: txnDate,
        note: [`Thu nợ đơn ${order.code} (${methodNote})`, data.note?.trim()]
          .filter(Boolean)
          .join(" — "),
        createdBy: actorUserId,
      },
    });

    // 5. Audit trong cùng tx, ghi actor userId (trước đây thiếu userId → actor null)
    await tx.auditLog.create({
      data: {
        userId: actorUserId,
        action: "collect_debt",
        entity: "Order",
        entityId: String(order.id),
        ip: null,
        meta: {
          orderCode: order.code,
          amount: orderTotal,
          paymentMethod: data.paymentMethod,
          customerName: order.customer.name,
        },
      },
    });
  }

  return {
    ok: true,
    collected: totalCollected,
    customerName: orders[0].customer.name,
    orderCount: orders.length,
  };
}
