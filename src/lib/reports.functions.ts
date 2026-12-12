// Report server fns — dashboard KPI, P&L, revenue-by-day, expenses-by-category, VAT, debts. Phase 04.
// COGS = SUM(OrderItem.qty × costPriceSnapshot) (immune đổi giá). Revenue = sau giảm giá, ex-VAT.
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "@/server/db.server";
import { getCurrentUser } from "@/server/auth-service.server";
import { computeOrderTotals } from "@/lib/order-totals";
import {
  computePnL,
  hcmTodayStartUtc,
  hcmMonthStartUtc,
  hcmDaysAgoStartUtc,
  hcmDayKey,
  parseRangeUtc,
  getPreviousRange,
} from "@/server/report-service.server";
import {
  rangeSchema,
  revenueByDaySchema,
  type DashboardSummary,
  type PnLResult,
  type PnLComparisonDTO,
  type ExpenseByCategory,
  type RevenueByDay,
  type OutstandingDebt,
  type TopProductRow,
} from "@/lib/types";

type OrderWithItems = {
  discount: number;
  vatPct: number;
  items: { qty: number; price: number; costPriceSnapshot: number }[];
};

// Net revenue (sau giảm giá, ex-VAT) của 1 order.
function revenueOf(o: OrderWithItems): number {
  return computeOrderTotals({
    items: o.items.map((i) => ({ qty: i.qty, price: i.price })),
    discount: o.discount,
    vatPct: o.vatPct,
  }).afterDiscount;
}
// COGS thực tế (qty × costPriceSnapshot).
function cogsOf(o: OrderWithItems): number {
  return o.items.reduce((s, i) => s + i.qty * i.costPriceSnapshot, 0);
}

// KPI cards: doanh thu hôm nay / tháng, số đơn hôm nay, SP tồn thấp, công nợ.
export const getDashboardSummary = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const todayStart = hcmTodayStartUtc();
  const monthStart = hcmMonthStartUtc();
  const end = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

  const [todayPaid, monthPaid, ordersToday, products, movements, debtOrders] = await Promise.all([
    prisma.order.findMany({
      where: { date: { gte: todayStart, lt: end }, payment: "PAID" },
      include: { items: { select: { qty: true, price: true, costPriceSnapshot: true } } },
    }),
    prisma.order.findMany({
      where: { date: { gte: monthStart }, payment: "PAID", status: { not: "CANCELLED" } },
      include: { items: { select: { qty: true, price: true, costPriceSnapshot: true } } },
    }),
    prisma.order.count({ where: { date: { gte: todayStart, lt: end } } }),
    prisma.product.findMany({ where: { active: true }, select: { id: true, minStock: true } }),
    prisma.inventoryMovement.groupBy({ by: ["productId"], _sum: { delta: true } }),
    prisma.order.findMany({
      where: { payment: "DEBT", status: { not: "CANCELLED" } },
      include: { items: { select: { qty: true, price: true, costPriceSnapshot: true } } },
    }),
  ]);

  const stockMap = new Map(movements.map((m) => [m.productId, m._sum.delta ?? 0]));
  const lowStockCount = products.filter((p) => (stockMap.get(p.id) ?? 0) <= p.minStock).length;
  const outstandingDebt = debtOrders.reduce(
    (s, o) =>
      s +
      computeOrderTotals({
        items: o.items.map((i) => ({ qty: i.qty, price: i.price })),
        discount: o.discount,
        vatPct: o.vatPct,
      }).total,
    0,
  );

  const summary: DashboardSummary = {
    revenueToday: todayPaid.reduce((s, o) => s + revenueOf(o), 0),
    revenueMonth: monthPaid.reduce((s, o) => s + revenueOf(o), 0),
    ordersToday,
    lowStockCount,
    outstandingDebt,
  };
  return summary;
});

// P&L khoảng thời gian: revenue − COGS − expenses.
export const getPnL = createServerFn({ method: "GET" })
  .validator((raw: unknown) => rangeSchema.parse(raw))
  .handler(async ({ data }) => {
    await getCurrentUser();
    const { start, end } = parseRangeUtc(data.start, data.end);
    const paidOrders = await prisma.order.findMany({
      where: { date: { gte: start, lt: end }, payment: "PAID", status: { not: "CANCELLED" } },
      include: { items: { select: { qty: true, price: true, costPriceSnapshot: true } } },
    });
    const revenue = paidOrders.reduce((s, o) => s + revenueOf(o), 0);
    const cogs = paidOrders.reduce((s, o) => s + cogsOf(o), 0);
    const expenses = await prisma.transaction.aggregate({
      _sum: { amount: true },
      where: { type: "EXPENSE", date: { gte: start, lt: end } },
    });
    return computePnL(revenue, cogs, expenses._sum.amount ?? 0) satisfies PnLResult;
  });

// Doanh thu / COGS / lợi nhuận theo ngày (chart line). Buckets HCM day.
export const getRevenueByDay = createServerFn({ method: "GET" })
  .validator((raw: unknown) => revenueByDaySchema.parse(raw))
  .handler(async ({ data }) => {
    await getCurrentUser();
    let start: Date;
    let end: Date;

    if (data.start && data.end) {
      const parsed = parseRangeUtc(data.start, data.end);
      start = parsed.start;
      end = parsed.end;
    } else {
      const days = data.days;
      start = hcmDaysAgoStartUtc(days - 1);
      end = new Date(hcmTodayStartUtc().getTime() + 24 * 60 * 60 * 1000);
    }

    const orders = await prisma.order.findMany({
      where: { date: { gte: start, lt: end }, payment: "PAID", status: { not: "CANCELLED" } },
      include: { items: { select: { qty: true, price: true, costPriceSnapshot: true } } },
    });

    const buckets = new Map<string, { revenue: number; cogs: number }>();
    // Duyệt từng ngày từ start đến trước end theo calendar day HCM
    let cur = new Date(start.getTime());
    while (cur.getTime() < end.getTime()) {
      buckets.set(hcmDayKey(cur), { revenue: 0, cogs: 0 });
      cur = new Date(cur.getTime() + 24 * 60 * 60 * 1000);
    }

    for (const o of orders) {
      const b = buckets.get(hcmDayKey(o.date));
      if (b) {
        b.revenue += revenueOf(o);
        b.cogs += cogsOf(o);
      }
    }
    return [...buckets.entries()].map(([date, v]) => ({
      date,
      revenue: v.revenue,
      cogs: v.cogs,
      profit: v.revenue - v.cogs,
    })) satisfies RevenueByDay[];
  });

// Chi phí theo danh mục (chart pie).
export const getExpensesByCategory = createServerFn({ method: "GET" })
  .validator((raw: unknown) => rangeSchema.parse(raw))
  .handler(async ({ data }) => {
    await getCurrentUser();
    const { start, end } = parseRangeUtc(data.start, data.end);
    const groups = await prisma.transaction.groupBy({
      by: ["category"],
      _sum: { amount: true },
      where: { type: "EXPENSE", date: { gte: start, lt: end } },
    });
    return groups.map((g) => ({
      category: g.category,
      amount: g._sum.amount ?? 0,
    })) satisfies ExpenseByCategory[];
  });

// Báo cáo VAT khoảng thời gian (từ đơn đã bán, status !== CANCELLED).
export const getVatReport = createServerFn({ method: "GET" })
  .validator((raw: unknown) => rangeSchema.parse(raw))
  .handler(async ({ data }) => {
    await getCurrentUser();
    const { start, end } = parseRangeUtc(data.start, data.end);
    const orders = await prisma.order.findMany({
      where: { date: { gte: start, lt: end }, status: { not: "CANCELLED" } },
      include: { items: { select: { qty: true, price: true } } },
    });
    let totalVat = 0;
    let totalRevenue = 0;
    for (const o of orders) {
      const t = computeOrderTotals({
        items: o.items.map((i) => ({ qty: i.qty, price: i.price })),
        discount: o.discount,
        vatPct: o.vatPct,
      });
      totalVat += t.vat;
      totalRevenue += t.afterDiscount;
    }
    return { totalVat, totalRevenue, orderCount: orders.length };
  });

// Công nợ: đơn DEBT chưa thanh toán.
export const getOutstandingDebts = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const orders = await prisma.order.findMany({
    where: { payment: "DEBT", status: { not: "CANCELLED" } },
    include: {
      customer: true,
      items: { select: { qty: true, price: true } },
    },
    orderBy: { date: "desc" },
  });
  return orders.map((o) => ({
    orderId: o.id,
    orderCode: o.code,
    customerName: o.customer.name,
    date: o.date.toISOString(),
    total: computeOrderTotals({
      items: o.items.map((i) => ({ qty: i.qty, price: i.price })),
      discount: o.discount,
      vatPct: o.vatPct,
    }).total,
  })) satisfies OutstandingDebt[];
});

// P&L so sánh 2 kỳ (kỳ này vs kỳ trước)
export const getPnLComparison = createServerFn({ method: "GET" })
  .validator((raw: unknown) => rangeSchema.parse(raw))
  .handler(async ({ data }) => {
    await getCurrentUser();
    const prev = getPreviousRange(data.start, data.end);

    const currRange = parseRangeUtc(data.start, data.end);
    const prevRange = parseRangeUtc(prev.start, prev.end);

    const [currPaidOrders, prevPaidOrders, currExpenses, prevExpenses] = await Promise.all([
      prisma.order.findMany({
        where: { date: { gte: currRange.start, lt: currRange.end }, payment: "PAID", status: { not: "CANCELLED" } },
        include: { items: { select: { qty: true, price: true, costPriceSnapshot: true } } },
      }),
      prisma.order.findMany({
        where: { date: { gte: prevRange.start, lt: prevRange.end }, payment: "PAID", status: { not: "CANCELLED" } },
        include: { items: { select: { qty: true, price: true, costPriceSnapshot: true } } },
      }),
      prisma.transaction.aggregate({
        _sum: { amount: true },
        where: { type: "EXPENSE", date: { gte: currRange.start, lt: currRange.end } },
      }),
      prisma.transaction.aggregate({
        _sum: { amount: true },
        where: { type: "EXPENSE", date: { gte: prevRange.start, lt: prevRange.end } },
      }),
    ]);

    const currRev = currPaidOrders.reduce((s, o) => s + revenueOf(o), 0);
    const currCogs = currPaidOrders.reduce((s, o) => s + cogsOf(o), 0);
    const currExp = currExpenses._sum.amount ?? 0;
    const current = computePnL(currRev, currCogs, currExp);

    const prevRev = prevPaidOrders.reduce((s, o) => s + revenueOf(o), 0);
    const prevCogs = prevPaidOrders.reduce((s, o) => s + cogsOf(o), 0);
    const prevExp = prevExpenses._sum.amount ?? 0;
    const previous = computePnL(prevRev, prevCogs, prevExp);

    const calcDelta = (cur: number, pre: number): number | null => {
      if (pre === 0) return null;
      return ((cur - pre) / Math.abs(pre)) * 100;
    };

    const delta = {
      revenuePct: calcDelta(current.revenue, previous.revenue),
      cogsPct: calcDelta(current.cogs, previous.cogs),
      grossProfitPct: calcDelta(current.grossProfit, previous.grossProfit),
      marginDiff: current.margin - previous.margin,
      expensesPct: calcDelta(current.expenses, previous.expenses),
      netProfitPct: calcDelta(current.netProfit, previous.netProfit),
    };

    return {
      currentRange: { start: data.start, end: data.end },
      previousRange: prev,
      current,
      previous,
      delta,
    } satisfies PnLComparisonDTO;
  });

// Top sản phẩm theo doanh thu trong kỳ (đơn PAID, không hủy)
export const getTopProducts = createServerFn({ method: "GET" })
  .validator((raw: unknown) => rangeSchema.parse(raw))
  .handler(async ({ data }) => {
    await getCurrentUser();
    const { start, end } = parseRangeUtc(data.start, data.end);
    const orders = await prisma.order.findMany({
      where: { date: { gte: start, lt: end }, payment: "PAID", status: { not: "CANCELLED" } },
      include: {
        items: {
          include: {
            product: { select: { id: true, name: true, unit: { select: { name: true } } } },
          },
        },
      },
    });

    const productMap = new Map<
      number,
      { productId: number; name: string; unit: string; qty: number; revenue: number }
    >();
    let totalRevenuePeriod = 0;

    for (const o of orders) {
      const grossSubtotal = o.items.reduce((s, i) => s + i.qty * i.price, 0);
      const totals = computeOrderTotals({
        items: o.items.map((i) => ({ qty: i.qty, price: i.price })),
        discount: o.discount,
        vatPct: o.vatPct,
      });
      const orderNetRevenue = totals.afterDiscount; // ex-VAT
      totalRevenuePeriod += orderNetRevenue;

      for (const item of o.items) {
        // Phân bổ net revenue theo tỷ lệ gross
        const itemGross = item.qty * item.price;
        const itemNetRevenue = grossSubtotal > 0 ? (itemGross / grossSubtotal) * orderNetRevenue : 0;
        const pId = item.productId;
        const existing = productMap.get(pId);
        if (existing) {
          existing.qty += item.qty;
          existing.revenue += itemNetRevenue;
        } else {
          productMap.set(pId, {
            productId: pId,
            name: item.product.name,
            unit: item.product.unit.name,
            qty: item.qty,
            revenue: itemNetRevenue,
          });
        }
      }
    }

    const rows = [...productMap.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map((p) => ({
        ...p,
        revenue: Math.round(p.revenue),
        sharePct: totalRevenuePeriod > 0 ? (p.revenue / totalRevenuePeriod) * 100 : 0,
      })) satisfies TopProductRow[];

    return rows;
  });
