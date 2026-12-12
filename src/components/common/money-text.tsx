import { cn } from "@/lib/utils";
import { formatVND } from "@/lib/format";

interface MoneyTextProps {
  value: number;
  className?: string;
  muted?: boolean;
}

export function MoneyText({ value, className, muted }: MoneyTextProps) {
  return (
    <span
      className={cn(
        "tabular-nums font-medium",
        muted ? "text-muted-foreground" : "text-foreground",
        className,
      )}
    >
      {formatVND(value)}
    </span>
  );
}
