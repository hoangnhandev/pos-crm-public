import { StatCard, type StatCardProps } from "@/components/common/stat-card";
import { Skeleton } from "@/components/ui/skeleton";

interface KpiCardProps extends StatCardProps {
  loading?: boolean;
}

export function KpiCard({ loading, ...props }: KpiCardProps) {
  if (loading) {
    return (
      <div className="rounded-lg border border-border bg-card p-4">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="mt-2.5 h-6 w-28" />
        <Skeleton className="mt-2.5 h-3 w-20" />
      </div>
    );
  }
  return <StatCard {...props} />;
}
