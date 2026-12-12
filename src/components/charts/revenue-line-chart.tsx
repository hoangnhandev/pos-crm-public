import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatVND } from "@/lib/format";
import type { RevenueByDay } from "@/lib/types";

function shortDay(date: string): string {
  return date.slice(0, 5); // dd/mm
}

interface RevenueLineChartProps {
  data: RevenueByDay[];
}

export function RevenueLineChart({ data }: RevenueLineChartProps) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ left: -8, right: 12, top: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={shortDay}
          tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v: number) =>
            v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}tr` : `${Math.round(v / 1_000)}k`
          }
        />
        <Tooltip
          contentStyle={{
            borderRadius: 8,
            border: "1px solid var(--border)",
            backgroundColor: "var(--card)",
            fontSize: 12,
          }}
          labelStyle={{ color: "var(--foreground)", fontWeight: 600 }}
          formatter={(value: number, name: string) => {
            const label =
              name === "revenue" ? "Doanh thu" : name === "cogs" ? "Giá vốn" : "Lợi nhuận";
            return [formatVND(value), label];
          }}
        />
        <Line
          type="monotone"
          dataKey="revenue"
          stroke="var(--chart-1)"
          strokeWidth={2.5}
          dot={{ r: 2.5, fill: "var(--chart-1)", strokeWidth: 1.5, stroke: "var(--card)" }}
          activeDot={{ r: 4.5, fill: "var(--chart-1)", strokeWidth: 2, stroke: "var(--card)" }}
          name="Doanh thu"
        />
        <Line
          type="monotone"
          dataKey="cogs"
          stroke="var(--chart-4)"
          strokeWidth={1.75}
          strokeDasharray="4 4"
          dot={false}
          name="Giá vốn"
        />
        <Line
          type="monotone"
          dataKey="profit"
          stroke="var(--chart-2)"
          strokeWidth={2}
          dot={false}
          name="Lợi nhuận"
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
