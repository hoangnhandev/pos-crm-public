import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Grid2x2, Search } from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { MOBILE_MORE_NAV, MOBILE_PRIMARY_NAV } from "./nav-config";
import { UserMenu } from "./user-menu";

interface MobileBottomNavProps {
  onOpenCommand: () => void;
}

export function MobileBottomNav({ onOpenCommand }: MobileBottomNavProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [moreOpen, setMoreOpen] = useState(false);

  const isMoreActive = MOBILE_MORE_NAV.some((item) => item.to === pathname);

  return (
    <>
      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="grid h-14 grid-cols-5">
          {MOBILE_PRIMARY_NAV.map((item) => {
            const active = pathname === item.to;
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-full flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="Mở thêm danh mục"
              aria-expanded={moreOpen}
              className={cn(
                "flex h-full w-full cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                isMoreActive || moreOpen
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Grid2x2 className="h-4 w-4" aria-hidden="true" />
              <span>Thêm</span>
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="rounded-t-xl px-4 pb-6 pt-5 md:hidden">
          <SheetHeader className="mb-4 text-left">
            <SheetTitle className="text-base">Danh mục khác</SheetTitle>
            <SheetDescription className="sr-only">
              Các tính năng mở rộng và tài khoản người dùng
            </SheetDescription>
          </SheetHeader>

          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              onOpenCommand();
            }}
            className="mb-3 flex h-10 w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 text-sm text-muted-foreground hover:bg-muted"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>Tìm nhanh trang hoặc chức năng…</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            {MOBILE_MORE_NAV.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors duration-150",
                    active
                      ? "border-primary/30 bg-accent text-accent-foreground"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  <Icon
                    className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground")}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>

          <div className="mt-4 border-t border-border pt-3">
            <UserMenu />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
