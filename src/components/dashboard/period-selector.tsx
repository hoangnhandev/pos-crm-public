import { cn } from "@/lib/utils";

export type PeriodDays = 7 | 30;

interface PeriodSelectorProps {
  value: PeriodDays;
  onChange: (days: PeriodDays) => void;
}

const OPTIONS: PeriodDays[] = [7, 30];

export function PeriodSelector({ value, onChange }: PeriodSelectorProps) {
  return (
    <div className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5">
      {OPTIONS.map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={() => onChange(opt)}
          className={cn(
            "cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === opt
              ? "bg-card text-primary shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {opt} ngày
        </button>
      ))}
    </div>
  );
}
