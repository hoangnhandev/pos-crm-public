import { cn } from "@/lib/utils";

export type StatusVariant = "pending" | "done" | "danger" | "info" | "neutral";

const STYLES: Record<StatusVariant, { badge: string; dot: string }> = {
  pending: {
    badge: "bg-amber-50 text-amber-800 ring-amber-200/80",
    dot: "bg-warning",
  },
  done: {
    badge: "bg-emerald-50 text-emerald-800 ring-emerald-200/80",
    dot: "bg-success",
  },
  danger: {
    badge: "bg-red-50 text-red-700 ring-red-200/80",
    dot: "bg-destructive",
  },
  info: {
    badge: "bg-accent text-accent-foreground ring-primary/20",
    dot: "bg-primary",
  },
  neutral: {
    badge: "bg-muted text-muted-foreground ring-border",
    dot: "bg-muted-foreground",
  },
};

interface StatusBadgeProps {
  variant?: StatusVariant;
  children: React.ReactNode;
  className?: string;
}

export function StatusBadge({ variant = "neutral", children, className }: StatusBadgeProps) {
  const s = STYLES[variant];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        s.badge,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full flex-shrink-0", s.dot)} aria-hidden="true" />
      {children}
    </span>
  );
}
