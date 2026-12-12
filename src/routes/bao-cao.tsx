import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, LineChart, PieChart } from "lucide-react";

import { PageHeader } from "@/components/common/page-header";
import { DateInputVi } from "@/components/common/date-input-vi";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RevenueLineChart } from "@/components/charts/revenue-line-chart";
import { ExpensePieChart } from "@/components/charts/expense-pie-chart";
import { cn } from "@/lib/utils";
import { formatDateVi, formatVND } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import {
  getExpensesByCategory,
  getPnLComparison,
  getRevenueByDay,
  getTopProducts,
} from "@/lib/reports.functions";
import type { ExpenseByCategory, PnLComparisonDTO, RevenueByDay, TopProductRow } from "@/lib/types";

type PresetType = "today" | "week" | "month" | "custom";

function toISODate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const Route = createFileRoute("/bao-cao")({
  head: () => ({
    meta: [
      { title: "Báo cáo — Hoàng Nhân POS CRM" },
      { name: "description", content: "Doanh thu, giá vốn, chi phí vận hành và lợi nhuận ròng theo kỳ." },
    ],
  }),
  loader: async () => {
    const today = new Date();
    const monthStart = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
    const todayStr = toISODate(today);
    const [pnlComp, expenses, revenueDay, topProducts] = await Promise.all([
      getPnLComparison({ data: { start: monthStart, end: todayStr } }),
      getExpensesByCategory({ data: { start: monthStart, end: todayStr } }),
      getRevenueByDay({ data: { start: monthStart, end: todayStr } }),
      getTopProducts({ data: { start: monthStart, end: todayStr } }),
    ]);
    return { pnlComp, expenses, revenueDay, topProducts, defaultRange: { start: monthStart, end: todayStr } };
  },
  component: ReportPage,
});

function ReportPage() {
  const loaderData = Route.useLoaderData();

  const [preset, setPreset] = useState<PresetType>("month");
  const [startDate, setStartDate] = useState(loaderData.defaultRange.start);
  const [endDate, setEndDate] = useState(loaderData.defaultRange.end);

  const rangeKey = `${startDate}_${endDate}`;

  // Queries
  const pnlQ = useQuery({
    queryKey: qk.pnlComparison(rangeKey),
    queryFn: () => getPnLComparison({ data: { start: startDate, end: endDate } }),
    initialData: rangeKey === `${loaderData.defaultRange.start}_${loaderData.defaultRange.end}` ? loaderData.pnlComp : undefined,
  });

  const expQ = useQuery({
    queryKey: qk.expensesByCategory(rangeKey),
    queryFn: () => getExpensesByCategory({ data: { start: startDate, end: endDate } }),
    initialData: rangeKey === `${loaderData.defaultRange.start}_${loaderData.defaultRange.end}` ? loaderData.expenses : undefined,
  });

  const revDayQ = useQuery({
    queryKey: qk.revenueByDayRange(rangeKey),
    queryFn: () => getRevenueByDay({ data: { start: startDate, end: endDate } }),
    initialData: rangeKey === `${loaderData.defaultRange.start}_${loaderData.defaultRange.end}` ? loaderData.revenueDay : undefined,
  });

  const topQ = useQuery({
    queryKey: qk.topProducts(rangeKey),
    queryFn: () => getTopProducts({ data: { start: startDate, end: endDate } }),
    initialData: rangeKey === `${loaderData.defaultRange.start}_${loaderData.defaultRange.end}` ? loaderData.topProducts : undefined,
  });

  const pnl = pnlQ.data;
  const expenses = expQ.data ?? [];
  const revenueDay = revDayQ.data ?? [];
  const topProducts = topQ.data ?? [];

  // Preset click handler
  const handlePreset = (type: PresetType) => {
    setPreset(type);
    const today = new Date();
    const endStr = toISODate(today);
    setEndDate(endStr);

    if (type === "today") {
      setStartDate(endStr);
    } else if (type === "week") {
      const start = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000);
      setStartDate(toISODate(start));
    } else if (type === "month") {
      const monthStart = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`;
      setStartDate(monthStart);
    }
  };

  // Subtitle explaining previous period
  const prevPeriodSubtitle = useMemo(() => {
    if (!pnl) return "";
    const pStart = formatDateVi(pnl.previousRange.start);
    const pEnd = formatDateVi(pnl.previousRange.end);
    let desc = `So với kỳ trước (${pStart}–${pEnd}). `;
    if (preset === "month") {
      desc = `So với cùng kỳ tháng trước (${pStart}–${pEnd}). `;
    }
    return (
      desc +
      "Doanh thu = đơn đã thanh toán, sau giảm giá, chưa gồm VAT. Chi phí = sổ chi vận hành, không gồm giá vốn."
    );
  }, [pnl, preset]);

  // Delta formatter
  const renderDelta = (pct: number | null, isMarginDiff = false) => {
    if (pct === null) return <span className="text-muted-foreground">—</span>;
    if (isMarginDiff) {
      const val = pct;
      const formatted = (val >= 0 ? "+" : "") + val.toFixed(1) + " điểm";
      return (
        <span
          className={cn(
            "tabular-nums text-xs font-medium",
            val > 0 ? "text-success" : val < 0 ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {formatted}
        </span>
      );
    }

    const formatted = (pct >= 0 ? "+" : "") + pct.toFixed(1) + "%";
    return (
      <span
        className={cn(
          "tabular-nums text-xs font-medium",
          pct > 0 ? "text-success" : pct < 0 ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {formatted}
      </span>
    );
  };

  return (
    <div className="space-y-5 pb-8 sm:pb-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">Báo cáo</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Doanh thu, giá vốn, chi phí vận hành và lợi nhuận ròng theo kỳ.
          </p>
        </div>

        {/* Period Selector */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-md border border-border bg-muted/50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => handlePreset("today")}
              className={cn(
                "rounded px-2.5 py-1 font-medium transition-colors",
                preset === "today" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Hôm nay
            </button>
            <button
              type="button"
              onClick={() => handlePreset("week")}
              className={cn(
                "rounded px-2.5 py-1 font-medium transition-colors",
                preset === "week" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Tuần này
            </button>
            <button
              type="button"
              onClick={() => handlePreset("month")}
              className={cn(
                "rounded px-2.5 py-1 font-medium transition-colors",
                preset === "month" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Tháng này
            </button>
            <button
              type="button"
              onClick={() => setPreset("custom")}
              className={cn(
                "rounded px-2.5 py-1 font-medium transition-colors",
                preset === "custom" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Tùy chọn
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <DateInputVi
              value={startDate}
              max={endDate}
              onChange={(d) => {
                setStartDate(d);
                setPreset("custom");
              }}
              ariaLabel="Ngày bắt đầu"
              className="h-8 w-[124px] text-xs"
            />
            <span className="text-muted-foreground">→</span>
            <DateInputVi
              value={endDate}
              min={startDate}
              onChange={(d) => {
                setEndDate(d);
                setPreset("custom");
              }}
              ariaLabel="Ngày kết thúc"
              className="h-8 w-[124px] text-xs"
            />
          </div>
        </div>
      </div>

      {/* P&L Statement Card */}
      <Card className="rounded-lg border border-border bg-card shadow-none">
        <CardHeader className="border-b border-border px-4 py-3">
          <CardTitle className="text-base font-semibold text-foreground">Báo cáo lãi lỗ</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">{prevPeriodSubtitle}</p>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/30 text-xs font-medium text-muted-foreground border-b border-border">
              <tr>
                <th className="px-4 py-2.5">Khoản mục</th>
                <th className="px-4 py-2.5 text-right">Kỳ này</th>
                <th className="px-4 py-2.5 text-right hidden sm:table-cell text-muted-foreground">Kỳ trước</th>
                <th className="px-4 py-2.5 text-right">Biến động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {/* Doanh thu */}
              <tr className="hover:bg-muted/20">
                <td className="px-4 py-2.5 font-medium text-foreground">Doanh thu</td>
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-foreground">
                  {formatVND(pnl?.current.revenue ?? 0)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground hidden sm:table-cell">
                  {formatVND(pnl?.previous.revenue ?? 0)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {renderDelta(pnl?.delta.revenuePct ?? null)}
                </td>
              </tr>

              {/* Giá vốn */}
              <tr className="hover:bg-muted/20 text-muted-foreground">
                <td className="px-4 py-2 pl-8 text-xs">Giá vốn hàng bán</td>
                <td className="px-4 py-2 text-right tabular-nums text-xs">
                  {formatVND(pnl?.current.cogs ?? 0)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-xs hidden sm:table-cell">
                  {formatVND(pnl?.previous.cogs ?? 0)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-xs">
                  {renderDelta(pnl?.delta.cogsPct ?? null)}
                </td>
              </tr>

              {/* Lãi gộp */}
              <tr className="bg-muted/30 font-medium">
                <td className="px-4 py-2.5 text-foreground">Lãi gộp</td>
                <td
                  className={cn(
                    "px-4 py-2.5 text-right tabular-nums font-semibold",
                    (pnl?.current.grossProfit ?? 0) >= 0 ? "text-success" : "text-destructive",
                  )}
                >
                  {formatVND(pnl?.current.grossProfit ?? 0)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground hidden sm:table-cell">
                  {formatVND(pnl?.previous.grossProfit ?? 0)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {renderDelta(pnl?.delta.grossProfitPct ?? null)}
                </td>
              </tr>

              {/* Biên lãi gộp */}
              <tr className="text-xs text-muted-foreground hover:bg-muted/20">
                <td className="px-4 py-2">Biên lãi gộp</td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {pnl ? `${pnl.current.margin.toFixed(1)}%` : "—"}
                </td>
                <td className="px-4 py-2 text-right tabular-nums hidden sm:table-cell">
                  {pnl ? `${pnl.previous.margin.toFixed(1)}%` : "—"}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {renderDelta(pnl?.delta.marginDiff ?? null, true)}
                </td>
              </tr>

              {/* Chi phí vận hành Header */}
              <tr className="text-xs font-semibold text-foreground bg-muted/10">
                <td colSpan={4} className="px-4 py-2">
                  Chi phí vận hành
                </td>
              </tr>

              {/* Chi phí từng loại */}
              {expenses.map((exp) => (
                <tr key={exp.category} className="text-xs text-muted-foreground hover:bg-muted/20">
                  <td className="px-4 py-1.5 pl-8">{exp.category}</td>
                  <td className="px-4 py-1.5 text-right tabular-nums">{formatVND(exp.amount)}</td>
                  <td className="px-4 py-1.5 text-right tabular-nums hidden sm:table-cell">—</td>
                  <td className="px-4 py-1.5 text-right tabular-nums">—</td>
                </tr>
              ))}

              {/* Tổng chi phí vận hành */}
              <tr className="bg-muted/30 font-medium">
                <td className="px-4 py-2.5 text-foreground">Tổng chi phí vận hành</td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-foreground">
                  {formatVND(pnl?.current.expenses ?? 0)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground hidden sm:table-cell">
                  {formatVND(pnl?.previous.expenses ?? 0)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {renderDelta(pnl?.delta.expensesPct ?? null)}
                </td>
              </tr>

              {/* Lợi nhuận ròng */}
              <tr className="border-t-2 border-border bg-card font-bold text-base">
                <td className="px-4 py-3 text-foreground">Lợi nhuận ròng</td>
                <td
                  className={cn(
                    "px-4 py-3 text-right tabular-nums",
                    (pnl?.current.netProfit ?? 0) >= 0 ? "text-success" : "text-destructive",
                  )}
                >
                  {(pnl?.current.netProfit ?? 0) < 0 ? "−" : ""}{" "}
                  {formatVND(Math.abs(pnl?.current.netProfit ?? 0))}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-muted-foreground hidden sm:table-cell text-sm font-normal">
                  {(pnl?.previous.netProfit ?? 0) < 0 ? "−" : ""}{" "}
                  {formatVND(Math.abs(pnl?.previous.netProfit ?? 0))}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-sm font-normal">
                  {renderDelta(pnl?.delta.netProfitPct ?? null)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {/* Grid Charts: Doanh thu theo ngày + Cơ cấu chi phí */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Doanh thu theo ngày */}
        <Card className="rounded-lg border border-border bg-card shadow-none">
          <CardHeader className="border-b border-border px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold text-foreground">
                Doanh thu theo ngày
              </CardTitle>
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-teal-600" />
                  Doanh thu
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-slate-500" />
                  Giá vốn
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  Lãi gộp
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-4">
            {revenueDay.length === 0 ? (
              <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">
                Không có dữ liệu trong kỳ.
              </div>
            ) : (
              <RevenueLineChart data={revenueDay} />
            )}
          </CardContent>
        </Card>

        {/* Cơ cấu chi phí */}
        <Card className="rounded-lg border border-border bg-card shadow-none">
          <CardHeader className="border-b border-border px-4 py-3">
            <CardTitle className="text-sm font-semibold text-foreground">Cơ cấu chi phí</CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            {expenses.length === 0 ? (
              <div className="flex h-56 items-center justify-center text-xs text-muted-foreground">
                Không có chi phí vận hành trong kỳ.
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-around">
                <div className="w-full sm:w-1/2">
                  <ExpensePieChart data={expenses} />
                </div>
                <div className="w-full sm:w-1/2 space-y-1.5 text-xs">
                  {expenses.map((exp, idx) => {
                    const totalExp = pnl?.current.expenses ?? 1;
                    const pct = ((exp.amount / totalExp) * 100).toFixed(1);
                    return (
                      <div key={exp.category} className="flex items-center justify-between">
                        <span className="text-muted-foreground">{exp.category}</span>
                        <span className="font-medium tabular-nums text-foreground">
                          {formatVND(exp.amount)} · {pct}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Top sản phẩm theo doanh thu (ẩn nếu không có dữ liệu) */}
      {topProducts.length > 0 && (
        <Card className="rounded-lg border border-border bg-card shadow-none">
          <CardHeader className="border-b border-border px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold text-foreground">
                Top sản phẩm theo doanh thu
              </CardTitle>
              <span className="text-[11px] text-muted-foreground">
                Đơn đã thanh toán trong kỳ, sau giảm giá (phân bổ theo dòng)
              </span>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/30 text-xs font-medium text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-4 py-2.5 w-10">#</th>
                  <th className="px-4 py-2.5">Sản phẩm</th>
                  <th className="px-4 py-2.5 text-right">Số lượng</th>
                  <th className="px-4 py-2.5 text-right">Doanh thu</th>
                  <th className="px-4 py-2.5 text-right hidden sm:table-cell">Tỷ trọng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {topProducts.map((p, idx) => (
                  <tr key={p.productId} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5 text-xs text-muted-foreground font-mono">{idx + 1}</td>
                    <td className="px-4 py-2.5 font-medium text-foreground">{p.name}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs text-muted-foreground">
                      {p.qty} {p.unit}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-foreground">
                      {formatVND(p.revenue)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs text-muted-foreground hidden sm:table-cell">
                      {p.sharePct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
