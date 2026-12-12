import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Package,
  RefreshCw,
  ShoppingCart,
} from "lucide-react";

import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { MoneyText } from "@/components/common/money-text";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RevenueLineChart } from "@/components/charts/revenue-line-chart";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { PeriodSelector, type PeriodDays } from "@/components/dashboard/period-selector";
import { formatDate, formatDateIsoVi, formatNumber, formatVND } from "@/lib/format";
import { computeOrderTotals } from "@/lib/order-totals";
import { qk } from "@/lib/query-keys";
import { getDashboardSummary, getRevenueByDay } from "@/lib/reports.functions";
import { getOrders } from "@/lib/orders.functions";
import { getStockLevels } from "@/lib/inventory.functions";
import type { OrderDTO } from "@/lib/types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tổng quan — Hoàng Nhân POS CRM" },
      {
        name: "description",
        content: "Bảng điều khiển tổng quan kinh doanh Hoàng Nhân POS CRM.",
      },
    ],
  }),
  loader: async () => {
    const [summary, revenue, orders, stock] = await Promise.all([
      getDashboardSummary(),
      getRevenueByDay({ data: { days: 7 } }),
      getOrders(),
      getStockLevels(),
    ]);
    return { summary, revenue, orders, stock };
  },
  component: Dashboard,
});

function Dashboard() {
  const loaderData = Route.useLoaderData();
  const [period, setPeriod] = useState<PeriodDays>(7);

  const summaryQ = useQuery({
    queryKey: qk.summary,
    queryFn: getDashboardSummary,
    initialData: loaderData.summary,
    staleTime: 30_000,
  });
  const revenueQ = useQuery({
    queryKey: qk.revenueByDay(period),
    queryFn: () => getRevenueByDay({ data: { days: period } }),
    initialData: period === 7 ? loaderData.revenue : undefined,
    staleTime: 30_000,
  });
  const ordersQ = useQuery({
    queryKey: qk.orders,
    queryFn: getOrders,
    initialData: loaderData.orders,
    staleTime: 30_000,
  });
  const stockQ = useQuery({
    queryKey: qk.stock,
    queryFn: getStockLevels,
    initialData: loaderData.stock,
    staleTime: 30_000,
  });

  const revenueData = revenueQ.data ?? [];
  const totalRevenuePeriod = revenueData.reduce((s, d) => s + d.revenue, 0);
  const sparkline = useMemo(() => revenueData.map((d) => d.revenue), [revenueData]);

  // Delta % doanh thu hôm nay so với hôm qua (dựa trên 2 điểm cuối của series theo ngày)
  const deltaVsYesterday = useMemo(() => {
    if (revenueData.length < 2) return null;
    const yesterdayRev = revenueData[revenueData.length - 2]?.revenue ?? 0;
    const todayRev = revenueData[revenueData.length - 1]?.revenue ?? 0;
    if (yesterdayRev <= 0) return null;
    return ((todayRev - yesterdayRev) / yesterdayRev) * 100;
  }, [revenueData]);

  const orders = ordersQ.data ?? [];
  const stockLevels = stockQ.data ?? [];

  const {
    ordersSparkline,
    ordersDeltaVsYesterday,
    weekRevenueDelta,
    debtSparkline,
    debtDeltaVsPrior,
  } = useMemo(() => {
    const dayKey = (d: Date | string) => formatDateIsoVi(d);

    // Wall-clock Asia/Ho_Chi_Minh (UTC+7, không DST) để tính lùi ngày đồng nhất giữa SSR và client
    const HCM_OFFSET_MS = 7 * 60 * 60 * 1000;
    const nowWall = new Date(Date.now() + HCM_OFFSET_MS);
    const todayStartUtc = new Date(
      Date.UTC(nowWall.getUTCFullYear(), nowWall.getUTCMonth(), nowWall.getUTCDate()) -
        HCM_OFFSET_MS,
    );

    const days7: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(todayStartUtc.getTime() - i * 86400000);
      days7.push(dayKey(dt));
    }
    const prevDays7 = new Set<string>();
    for (let i = 13; i >= 7; i--) {
      const dt = new Date(todayStartUtc.getTime() - i * 86400000);
      prevDays7.add(dayKey(dt));
    }
    const currDays7Set = new Set(days7);

    const orderCountMap = new Map<string, number>();
    const debtAmtMap = new Map<string, number>();
    let currWeekRev = 0;
    let prevWeekRev = 0;
    let currWeekDebt = 0;
    let prevWeekDebt = 0;

    for (const o of orders) {
      if (o.status === "CANCELLED") continue;
      const k = dayKey(o.date);
      orderCountMap.set(k, (orderCountMap.get(k) ?? 0) + 1);
      const tot = computeOrderTotals({
        items: o.items.map((i) => ({ qty: i.qty, price: i.price })),
        discount: o.discount,
        vatPct: o.vatPct,
      }).total;

      if (o.payment === "DEBT") {
        debtAmtMap.set(k, (debtAmtMap.get(k) ?? 0) + tot);
        if (currDays7Set.has(k)) currWeekDebt += tot;
        else if (prevDays7.has(k)) prevWeekDebt += tot;
      } else {
        if (currDays7Set.has(k)) currWeekRev += tot;
        else if (prevDays7.has(k)) prevWeekRev += tot;
      }
    }

    const counts7 = days7.map((k) => orderCountMap.get(k) ?? 0);
    const todayOrders = counts7[counts7.length - 1] ?? 0;
    const yesterdayOrders = counts7[counts7.length - 2] ?? 0;
    const ordersDelta =
      yesterdayOrders > 0 ? ((todayOrders - yesterdayOrders) / yesterdayOrders) * 100 : null;
    const weekDelta = prevWeekRev > 0 ? ((currWeekRev - prevWeekRev) / prevWeekRev) * 100 : null;
    const debtDelta =
      prevWeekDebt > 0 ? ((currWeekDebt - prevWeekDebt) / prevWeekDebt) * 100 : null;

    return {
      ordersSparkline: counts7,
      ordersDeltaVsYesterday: ordersDelta,
      weekRevenueDelta: weekDelta,
      debtSparkline: days7.map((k) => debtAmtMap.get(k) ?? 0),
      debtDeltaVsPrior: debtDelta,
    };
  }, [orders]);

  const pendingWebOrders = useMemo(
    () => orders.filter((o) => o.status === "NEW" && o.source === "WEB"),
    [orders],
  );
  const debtOrders = useMemo(
    () => orders.filter((o) => o.payment === "DEBT" && o.status !== "CANCELLED"),
    [orders],
  );
  const lowStockItems = useMemo(
    () => stockLevels.filter((s) => s.stock <= s.minStock),
    [stockLevels],
  );
  const outOfStockCount = useMemo(
    () => stockLevels.filter((s) => s.stock <= 0).length,
    [stockLevels],
  );
  const recentOrders = useMemo(() => orders.slice(0, 8), [orders]);

  const hasError = summaryQ.isError || revenueQ.isError || ordersQ.isError;
  const attentionTotal = pendingWebOrders.length + debtOrders.length + lowStockItems.length;

  function refetchAll() {
    void Promise.all([summaryQ.refetch(), revenueQ.refetch(), ordersQ.refetch(), stockQ.refetch()]);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tổng quan"
        description="Tình hình kinh doanh và đầu việc cần xử lý."
        action={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={refetchAll}
              disabled={summaryQ.isFetching || revenueQ.isFetching}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${summaryQ.isFetching ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Làm mới
            </Button>
            <Button asChild size="sm">
              <Link to="/ban-hang">
                <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                Bán hàng
              </Link>
            </Button>
          </div>
        }
      />

      {hasError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-red-50 px-4 py-2.5 text-sm text-destructive"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            Không tải được đầy đủ số liệu mới nhất.
          </span>
          <Button variant="outline" size="sm" onClick={refetchAll}>
            Thử lại
          </Button>
        </div>
      )}

      {/* Compact KPI row — no colored icon badges */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <KpiCard
          label="Doanh thu hôm nay"
          value={formatVND(summaryQ.data?.revenueToday ?? 0)}
          delta={deltaVsYesterday}
          deltaLabel="so với hôm qua"
          sparkline={sparkline}
          loading={summaryQ.isLoading}
        />
        <KpiCard
          label="Doanh thu tháng này"
          value={formatVND(summaryQ.data?.revenueMonth ?? 0)}
          delta={weekRevenueDelta}
          deltaLabel="7 ngày qua"
          hint={weekRevenueDelta === null ? "đã thanh toán" : undefined}
          sparkline={sparkline}
          loading={summaryQ.isLoading}
        />
        <KpiCard
          label="Đơn hôm nay"
          value={formatNumber(summaryQ.data?.ordersToday ?? 0)}
          delta={ordersDeltaVsYesterday}
          deltaLabel="so với hôm qua"
          hint={ordersDeltaVsYesterday === null ? "POS & Web" : undefined}
          sparkline={ordersSparkline}
          loading={summaryQ.isLoading}
        />
        <KpiCard
          label="Công nợ chưa thu"
          value={formatVND(summaryQ.data?.outstandingDebt ?? 0)}
          delta={debtDeltaVsPrior}
          deltaLabel={`${debtOrders.length} đơn đang nợ`}
          hint={debtDeltaVsPrior === null ? `${debtOrders.length} đơn đang nợ` : undefined}
          sparkline={debtSparkline}
          tone={(summaryQ.data?.outstandingDebt ?? 0) > 0 ? "warning" : "default"}
          loading={summaryQ.isLoading}
        />
        <KpiCard
          label="Tồn kho thấp"
          value={formatNumber(summaryQ.data?.lowStockCount ?? 0)}
          hint={
            outOfStockCount > 0
              ? `${outOfStockCount} hết hàng / ${stockLevels.length} SP`
              : `trên ${stockLevels.length} sản phẩm`
          }
          tone={(summaryQ.data?.lowStockCount ?? 0) > 0 ? "danger" : "default"}
          loading={summaryQ.isLoading}
        />
      </div>

      {/* Main row: Revenue chart (2 cols) + Needs attention (1 col) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="rounded-lg border border-border bg-card shadow-none lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border px-4 py-3">
            <div>
              <CardTitle className="text-base font-semibold text-foreground">
                Doanh thu {period} ngày qua
              </CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                Tổng thu:{" "}
                <span className="font-medium text-foreground">{formatVND(totalRevenuePeriod)}</span>
              </p>
            </div>
            <PeriodSelector value={period} onChange={setPeriod} />
          </CardHeader>
          <CardContent className="p-4">
            {revenueQ.isLoading ? (
              <Skeleton className="h-[260px] w-full rounded-md" />
            ) : revenueData.length === 0 || totalRevenuePeriod === 0 ? (
              <div className="flex h-[180px] flex-col items-center justify-center rounded-md border border-dashed border-border bg-muted/20 px-4 text-center">
                <p className="text-sm font-medium text-foreground">
                  Chưa có doanh thu trong kỳ này
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Tạo đơn tại quầy hoặc xác nhận đơn đặt hàng online để xem biểu đồ.
                </p>
              </div>
            ) : (
              <RevenueLineChart data={revenueData} />
            )}
          </CardContent>
        </Card>

        {/* Needs attention list */}
        <Card className="flex flex-col rounded-lg border border-border bg-card shadow-none">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border px-4 py-3">
            <CardTitle className="text-base font-semibold text-foreground">Cần xử lý</CardTitle>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
              {attentionTotal}
            </span>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col divide-y divide-border p-0">
            {attentionTotal === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4 py-8 text-center">
                <CheckCircle2 className="h-6 w-6 text-success" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-foreground">Mọi đầu việc đã ổn</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Không có đơn chờ duyệt, tồn kho thấp hay công nợ quá hạn.
                </p>
              </div>
            ) : (
              <>
                <AttentionSection
                  title="Đơn web chờ xác nhận"
                  count={pendingWebOrders.length}
                  to="/don-hang"
                  badgeVariant="info"
                  emptyLabel="Không có đơn mới"
                  items={pendingWebOrders.slice(0, 3).map((o) => ({
                    id: String(o.id),
                    primary: `${o.code} · ${o.recipientName ?? o.customerName}`,
                    secondary: formatVND(orderTotal(o)),
                  }))}
                />
                <AttentionSection
                  title="Đơn chưa thanh toán"
                  count={debtOrders.length}
                  to="/cong-no"
                  badgeVariant="pending"
                  emptyLabel="Không có công nợ"
                  items={debtOrders.slice(0, 3).map((o) => ({
                    id: String(o.id),
                    primary: `${o.code} · ${o.customerName}`,
                    secondary: formatVND(orderTotal(o)),
                  }))}
                />
                <AttentionSection
                  title="Sản phẩm tồn kho thấp"
                  count={lowStockItems.length}
                  to="/ton-kho"
                  badgeVariant="danger"
                  emptyLabel="Kho đủ hàng"
                  items={lowStockItems.slice(0, 3).map((s) => ({
                    id: String(s.productId),
                    primary: s.name,
                    secondary: `Còn ${formatNumber(s.stock)} ${s.unit}`,
                  }))}
                />
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent orders table */}
      <Card className="overflow-hidden rounded-lg border border-border bg-card shadow-none">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-border px-4 py-3">
          <div>
            <CardTitle className="text-base font-semibold text-foreground">
              Đơn hàng gần đây
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {recentOrders.length} đơn mới nhất từ quầy POS và cửa hàng online
            </p>
          </div>
          <Link
            to="/don-hang"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Xem tất cả
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </CardHeader>

        {recentOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
            <Package className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <p className="mt-2 text-sm text-muted-foreground">Chưa có đơn hàng nào.</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="border-border bg-muted/50 hover:bg-muted/50">
                <TableHead className="h-9 px-3 text-xs font-medium text-muted-foreground">
                  Mã đơn
                </TableHead>
                <TableHead className="h-9 px-3 text-xs font-medium text-muted-foreground">
                  Khách hàng
                </TableHead>
                <TableHead className="hidden h-9 px-3 text-xs font-medium text-muted-foreground sm:table-cell">
                  Nguồn
                </TableHead>
                <TableHead className="hidden h-9 px-3 text-xs font-medium text-muted-foreground md:table-cell">
                  Ngày
                </TableHead>
                <TableHead className="h-9 px-3 text-xs font-medium text-muted-foreground">
                  Trạng thái
                </TableHead>
                <TableHead className="h-9 px-3 text-right text-xs font-medium text-muted-foreground">
                  Tổng tiền
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentOrders.map((o) => (
                <TableRow key={o.id} className="border-border hover:bg-muted/40">
                  <TableCell className="px-3 py-2.5 font-mono text-xs font-semibold text-foreground">
                    {o.code}
                  </TableCell>
                  <TableCell className="px-3 py-2.5 text-sm font-medium text-foreground">
                    {o.customerName}
                  </TableCell>
                  <TableCell className="hidden px-3 py-2.5 text-xs text-muted-foreground sm:table-cell">
                    {o.source === "WEB" ? "Online" : "Tại quầy"}
                  </TableCell>
                  <TableCell className="hidden px-3 py-2.5 text-xs text-muted-foreground tabular-nums md:table-cell">
                    {formatDate(o.date)}
                  </TableCell>
                  <TableCell className="px-3 py-2.5">{orderStatusBadge(o.status)}</TableCell>
                  <TableCell className="px-3 py-2.5 text-right tabular-nums">
                    <MoneyText value={orderTotal(o)} className="text-sm font-semibold" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}

function orderTotal(o: OrderDTO): number {
  return computeOrderTotals({
    items: o.items.map((i) => ({ qty: i.qty, price: i.price })),
    discount: o.discount,
    vatPct: o.vatPct,
  }).total;
}

function orderStatusBadge(status: OrderDTO["status"]) {
  if (status === "DONE") return <StatusBadge variant="done">Hoàn thành</StatusBadge>;
  if (status === "PROCESSING") return <StatusBadge variant="pending">Đang xử lý</StatusBadge>;
  if (status === "NEW") return <StatusBadge variant="info">Chờ xác nhận</StatusBadge>;
  return <StatusBadge variant="neutral">Đã hủy</StatusBadge>;
}

function AttentionSection({
  title,
  count,
  to,
  badgeVariant,
  emptyLabel,
  items,
}: {
  title: string;
  count: number;
  to: string;
  badgeVariant: "info" | "pending" | "danger";
  emptyLabel: string;
  items: Array<{ id: string; primary: string; secondary: string }>;
}) {
  return (
    <div className="px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-foreground">{title}</span>
          <StatusBadge variant={count > 0 ? badgeVariant : "neutral"}>{count}</StatusBadge>
        </div>
        <Link
          to={to}
          className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Xử lý
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="mt-1.5 text-xs text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-muted-foreground">{item.primary}</span>
              <span className="flex-shrink-0 font-medium text-foreground tabular-nums">
                {item.secondary}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
