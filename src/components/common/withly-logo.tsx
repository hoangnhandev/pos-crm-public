import { cn } from "@/lib/utils";

interface WithlyLogoProps {
  iconOnly?: boolean;
  subtitle?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function WithlyLogo({
  iconOnly = false,
  subtitle,
  size = "md",
  className,
}: WithlyLogoProps) {
  const boxSize = size === "sm" ? "h-7 w-7" : size === "lg" ? "h-10 w-10" : "h-8 w-8";
  const textSize = size === "sm" ? "text-sm" : size === "lg" ? "text-lg" : "text-base";

  return (
    <div className={cn("inline-flex items-center gap-2.5", className)} translate="no">
      <svg
        viewBox="0 0 100 100"
        fill="none"
        className={cn("flex-shrink-0", boxSize)}
        aria-hidden="true"
      >
        <rect x="0.00" y="0.00" width="100.00" height="100.00" rx="22.00" ry="22.00" fill="#0C2440" />
        <polygon points="17.30,18.40 28.10,18.40 28.10,49.10 42.40,35.50 48.90,42.60 28.10,62.40 28.10,80.90 17.30,80.90" fill="#FFFFFF" />
        <polygon points="81.60,26.20 81.60,80.85 70.90,80.85 46.20,55.00 53.20,46.50 70.90,63.40 70.90,30.50" fill="#33868E" />
      </svg>
      {!iconOnly && (
        <div className="flex flex-col leading-none">
          <span className={cn("font-semibold tracking-tight text-foreground", textSize)}>
            Hoàng Nhân POS
          </span>
          {subtitle && (
            <span className="mt-0.5 text-xs font-medium text-muted-foreground">{subtitle}</span>
          )}
        </div>
      )}
    </div>
  );
}
