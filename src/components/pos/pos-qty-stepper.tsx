import { Minus, Plus } from "lucide-react";

export function QtyStepper({
  value,
  onChange,
  itemLabel = "sản phẩm",
}: {
  value: number;
  onChange: (v: number) => void;
  itemLabel?: string;
}) {
  return (
    <div className="inline-flex items-center rounded-md border border-border bg-card">
      <button
        type="button"
        onClick={() => onChange(value - 1)}
        aria-label={`Giảm số lượng ${itemLabel}`}
        className="flex h-8 w-8 cursor-pointer items-center justify-center text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
        aria-label={`Số lượng ${itemLabel}`}
        className="h-8 w-10 border-x border-border bg-transparent text-center text-xs font-semibold text-foreground tabular-nums focus-visible:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      />
      <button
        type="button"
        onClick={() => onChange(value + 1)}
        aria-label={`Tăng số lượng ${itemLabel}`}
        className="flex h-8 w-8 cursor-pointer items-center justify-center text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
