import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ChevronsUpDown, LogOut, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { UserRole } from "@prisma/client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getSession, logout } from "@/lib/auth.functions";
import { qk } from "@/lib/query-keys";
import { cn } from "@/lib/utils";

function roleLabel(role: UserRole | undefined): string {
  return role === "ADMIN" ? "Quản trị viên" : "Nhân viên";
}

interface UserMenuProps {
  collapsed?: boolean;
}

export function UserMenu({ collapsed = false }: UserMenuProps) {
  const queryClient = useQueryClient();
  const router = useRouter();

  const { data } = useQuery({ queryKey: qk.session, queryFn: () => getSession() });
  const user = data?.user ?? null;

  const logoutMutation = useMutation({
    mutationFn: () => logout({}),
    onSuccess: async () => {
      await queryClient.clear();
      await router.invalidate();
      window.location.href = "/login";
    },
    onError: () => {
      toast.error("Đăng xuất thất bại. Vui lòng thử lại.");
    },
  });

  const displayName = user?.username ?? "Quản trị";
  const initial = (user?.username?.[0] ?? "W").toUpperCase();
  const loggingOut = logoutMutation.isPending;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Menu tài khoản"
          className={cn(
            "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            collapsed && "justify-center px-1",
          )}
        >
          <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary ring-1 ring-primary/20">
            {initial}
          </div>
          {!collapsed && (
            <>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-xs font-medium text-foreground">{displayName}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {user ? roleLabel(user.role) : "Tài khoản"}
                </p>
              </div>
              <ChevronsUpDown
                className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent side={collapsed ? "right" : "top"} align="start" className="w-56">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="truncate text-sm font-medium text-foreground">{displayName}</span>
          <span className="text-xs font-normal text-muted-foreground">
            {user ? roleLabel(user.role) : "Tài khoản"}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="cursor-pointer text-destructive focus:text-destructive"
          disabled={loggingOut}
          onClick={() => logoutMutation.mutate()}
        >
          {loggingOut ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
          )}
          Đăng xuất
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
