import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatVND } from "@/lib/format";
import type { ExpenseByCategory } from "@/lib/types";

const PALETTE = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--border)",
];

interface ExpensePieChartProps {
  data: ExpenseByCategory[];
}

export function ExpensePieChart({ data }: ExpensePieChartProps) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie
          data={data}
          dataKey="amount"
          nameKey="category"
          cx="50%"
          cy="50%"
          outerRadius={90}
          innerRadius={52}
          paddingAngle={2}
        >
          {data.map((entry, idx) => (
            <Cell
              key={entry.category}
              fill={PALETTE[idx % PALETTE.length]}
              stroke="var(--card)"
              strokeWidth={2}
            />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            borderRadius: 8,
            border: "1px solid var(--border)",
            backgroundColor: "var(--card)",
            fontSize: 12,
          }}
          formatter={(value: number, name: string) => [formatVND(value), name]}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
