import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";

export interface StatCardProps {
  label: string;
  value: string;
  delta?: number | null; // % so với hôm qua / kỳ trước
  deltaLabel?: string;
  sparkline?: number[];
  hint?: string;
  tone?: "default" | "success" | "warning" | "danger";
  // Legacy optional props kept backward-compatible (never renders colored badge)
  icon?: LucideIcon;
  accent?: "orange" | "green" | "blue" | "red";
}

function MiniSparkline({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const w = 48;
  const h = 16;
  const pts = data
    .map((v, idx) => {
      const x = (idx / (data.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={w}
      height={h}
      className="flex-shrink-0 text-primary"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export function StatCard({
  label,
  value,
  delta,
  deltaLabel = "so với hôm qua",
  sparkline,
  hint,
  tone = "default",
  accent,
}: StatCardProps) {
  const resolvedTone =
    tone !== "default"
      ? tone
      : accent === "red"
        ? "danger"
        : accent === "green"
          ? "success"
          : "default";

  const valueColor =
    resolvedTone === "danger"
      ? "text-destructive"
      : resolvedTone === "warning"
        ? "text-warning"
        : resolvedTone === "success"
          ? "text-success"
          : "text-foreground";

  const hasDelta = delta !== undefined && delta !== null && Number.isFinite(delta);
  const positive = (delta ?? 0) >= 0;

  return (
    <Card className="rounded-lg border border-border bg-card shadow-none">
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
          {sparkline && sparkline.length >= 2 && <MiniSparkline data={sparkline} />}
        </div>
        <p className={cn("mt-1.5 text-xl font-semibold tracking-tight tabular-nums", valueColor)}>
          {value}
        </p>

        {(hasDelta || hint) && (
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            {hasDelta && (
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 font-medium tabular-nums",
                  positive ? "text-success" : "text-destructive",
                )}
              >
                {positive ? (
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                )}
                {positive ? "+" : ""}
                {(delta ?? 0).toFixed(1)}%
              </span>
            )}
            <span className="truncate text-muted-foreground">
              {hint ?? (hasDelta ? deltaLabel : "")}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
