// Debt server functions — getDebtLedger, getDebtCustomerDetail, settleDebt
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "@/server/db.server";
import { getCurrentUser } from "@/server/auth-service.server";
import { settleDebtInTx } from "@/server/debt-settle.server";
import { computeOrderTotals } from "@/lib/order-totals";
import {
  calculateAgeDays,
  getAgingBucket,
  hcmTodayStartUtc,
  isOverdue,
} from "@/server/report-service.server";
import {
  idSchema,
  settleDebtSchema,
  type DebtAgingBucket,
  type DebtCustomerDetailDTO,
  type DebtCustomerRow,
  type DebtLedgerDTO,
} from "@/lib/types";

export const getDebtLedger = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const asOfDate = hcmTodayStartUtc();
  const asOfIso = asOfDate.toISOString();

  // DEBT, non-cancelled orders — kể cả khách ngưng hoạt động (nợ không được biến mất khỏi tổng)
  const orders = await prisma.order.findMany({
    where: {
      payment: "DEBT",
      status: { not: "CANCELLED" },
    },
    include: {
      customer: true,
      items: { select: { qty: true, price: true } },
    },
    orderBy: { date: "asc" },
  });

  // Unique customer IDs with DEBT orders
  const customerIds = [...new Set(orders.map((o) => o.customerId))];
  const orderIds = orders.map((o) => o.id);

  // Fetch recent collections ("Thu khách" INCOME) for these customers/orders
  const recentCollections = await prisma.transaction.findMany({
    where: {
      type: "INCOME",
      category: "Thu khách",
      OR: [
        { refType: "Customer", refId: { in: customerIds } },
        { refType: "Order", refId: { in: orderIds } },
      ],
    },
    select: { refType: true, refId: true, date: true },
    orderBy: { date: "desc" },
  });

  // Create lookup for latest collection date per customer
  const latestCollectionByCustomer = new Map<number, string>();
  for (const col of recentCollections) {
    if (col.refType === "Customer" && col.refId) {
      if (!latestCollectionByCustomer.has(col.refId)) {
        latestCollectionByCustomer.set(col.refId, col.date.toISOString());
      }
    } else if (col.refType === "Order" && col.refId) {
      const order = orders.find((o) => o.id === col.refId);
      if (order && !latestCollectionByCustomer.has(order.customerId)) {
        latestCollectionByCustomer.set(order.customerId, col.date.toISOString());
      }
    }
  }

  // Calculate order totals & ageDays
  const orderData = orders.map((o) => {
    const total = computeOrderTotals({
      items: o.items.map((i) => ({ qty: i.qty, price: i.price })),
      discount: o.discount,
      vatPct: o.vatPct,
    }).total;
    const age = calculateAgeDays(o.date, asOfDate);
    const bucket = getAgingBucket(age);
    const overdue = isOverdue(age);
    return {
      order: o,
      total,
      age,
      bucket,
      overdue,
    };
  });

  const totalDebt = orderData.reduce((s, o) => s + o.total, 0);
  const overdueDebt = orderData.filter((o) => o.overdue).reduce((s, o) => s + o.total, 0);

  // Group by customer
  const customerMap = new Map<
    number,
    {
      customer: (typeof orders)[0]["customer"];
      orders: typeof orderData;
    }
  >();

  for (const item of orderData) {
    const cId = item.order.customerId;
    const existing = customerMap.get(cId);
    if (existing) {
      existing.orders.push(item);
    } else {
      customerMap.set(cId, { customer: item.order.customer, orders: [item] });
    }
  }

  const customerRows: DebtCustomerRow[] = [];
  let overdueCustomerCount = 0;

  for (const [cId, group] of customerMap.entries()) {
    const custDebt = group.orders.reduce((s, o) => s + o.total, 0);
    // Oldest order
    const oldest = group.orders.reduce((prev, curr) => (curr.order.date < prev.order.date ? curr : prev));
    const hasOverdue = group.orders.some((o) => o.overdue);
    if (hasOverdue) overdueCustomerCount++;

    customerRows.push({
      customerId: cId,
      name: group.customer.name,
      phone: group.customer.phone,
      address: group.customer.address,
      active: group.customer.active,
      tag: group.customer.tag,
      totalDebt: custDebt,
      oldestOrderDate: oldest.order.date.toISOString(),
      ageDays: oldest.age,
      lastCollectionDate: latestCollectionByCustomer.get(cId) ?? null,
      unpaidOrderCount: group.orders.length,
    });
  }

  // Default sort: oldest debt desc (nợ lâu nhất lên trước)
  customerRows.sort((a, b) => b.ageDays - a.ageDays);

  // Aging summary (0-30, 31-60, 61-90, >90)
  const bucketsKeyList: DebtAgingBucket["bucket"][] = ["0-30", "31-60", "61-90", ">90"];
  const aging: DebtAgingBucket[] = bucketsKeyList.map((bucketKey) => {
    const matching = orderData.filter((o) => o.bucket === bucketKey);
    const amount = matching.reduce((s, o) => s + o.total, 0);
    const custIds = new Set(matching.map((o) => o.order.customerId));
    return {
      bucket: bucketKey,
      amount,
      orderCount: matching.length,
      customerCount: custIds.size,
    };
  });

  return {
    asOf: asOfIso,
    totalDebt,
    customerCount: customerMap.size,
    overdueDebt,
    overdueCustomerCount,
    orderCount: orders.length,
    aging,
    customers: customerRows,
  } satisfies DebtLedgerDTO;
});

export const getDebtCustomerDetail = createServerFn({ method: "GET" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => {
    await getCurrentUser();
    const asOfDate = hcmTodayStartUtc();

    const customer = await prisma.customer.findUnique({
      where: { id: data.id },
      include: {
        orders: {
          where: { payment: "DEBT", status: { not: "CANCELLED" } },
          include: { items: { select: { qty: true, price: true } } },
          orderBy: { date: "asc" },
        },
      },
    });

    if (!customer) {
      throw new Error("Không tìm thấy khách hàng");
    }

    const orderIds = customer.orders.map((o) => o.id);
    const recentCollection = await prisma.transaction.findFirst({
      where: {
        type: "INCOME",
        category: "Thu khách",
        OR: [
          { refType: "Customer", refId: customer.id },
          { refType: "Order", refId: { in: orderIds } },
        ],
      },
      orderBy: { date: "desc" },
      select: { date: true },
    });

    const items = customer.orders.map((o) => {
      const total = computeOrderTotals({
        items: o.items.map((i) => ({ qty: i.qty, price: i.price })),
        discount: o.discount,
        vatPct: o.vatPct,
      }).total;
      const ageDays = calculateAgeDays(o.date, asOfDate);
      return {
        orderId: o.id,
        code: o.code,
        date: o.date.toISOString(),
        paymentMethod: o.paymentMethod,
        total,
        ageDays,
      };
    });

    const totalDebt = items.reduce((s, i) => s + i.total, 0);
    const oldest = items.length > 0 ? items[0] : null;

    return {
      customerId: customer.id,
      name: customer.name,
      phone: customer.phone,
      address: customer.address,
      active: customer.active,
      tag: customer.tag,
      totalDebt,
      oldestOrderDate: oldest ? oldest.date : null,
      ageDays: oldest ? oldest.ageDays : 0,
      lastCollectionDate: recentCollection ? recentCollection.date.toISOString() : null,
      orders: items,
    } satisfies DebtCustomerDetailDTO;
  });

export const settleDebt = createServerFn({ method: "POST" })
  .validator((raw: unknown) => settleDebtSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();

    // Toàn bộ check + update có điều kiện + INCOME + audit chạy trong 1 transaction
    // (settleDebtInTx) — double-submit song song sẽ rollback, không thu 2 lần.
    return prisma.$transaction((tx) => settleDebtInTx(tx, data, user.id));
  });
