import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/format";
import { WithlyLogo } from "@/components/common/withly-logo";
import { CommandPalette } from "./command-palette";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { SidebarNav } from "./sidebar-nav";
import { UserMenu } from "./user-menu";

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [today, setToday] = useState<string>("");

  useEffect(() => {
    setToday(formatDate(new Date()));
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1279px)");
    setCollapsed(mq.matches);
    const handler = (e: MediaQueryListEvent) => setCollapsed(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Chuyển tới nội dung chính
      </a>

      {/* Slim collapsible desktop sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-150 md:flex",
          collapsed ? "w-[64px]" : "w-[224px]",
        )}
      >
        <div
          className={cn(
            "flex h-14 items-center border-b border-sidebar-border px-3",
            collapsed && "justify-center px-0",
          )}
        >
          <Link
            to="/"
            aria-label="Hoàng Nhân POS CRM"
            className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <WithlyLogo iconOnly={collapsed} subtitle="CRM" size="sm" />
          </Link>
        </div>

        <SidebarNav collapsed={collapsed} />

        <div className="space-y-1.5 border-t border-sidebar-border p-2.5">
          <UserMenu collapsed={collapsed} />
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
            title={collapsed ? "Mở rộng" : "Thu gọn"}
            className={cn(
              "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              collapsed && "justify-center px-0",
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                <span>Thu gọn</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main workspace column */}
      <div
        className={cn(
          "flex min-h-screen min-w-0 flex-1 flex-col overflow-x-hidden transition-[margin-left] duration-150",
          collapsed ? "md:ml-[64px]" : "md:ml-[224px]",
        )}
      >
        {/* Slim topbar — no duplicated page title */}
        <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-border bg-card/90 px-4 backdrop-blur md:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              aria-label="Hoàng Nhân POS CRM"
              className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
            >
              <WithlyLogo size="sm" />
            </Link>

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden h-8 w-64 cursor-pointer items-center justify-between rounded-md border border-border bg-background px-2.5 text-xs text-muted-foreground transition-colors duration-150 hover:border-foreground/20 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:inline-flex"
            >
              <span className="flex items-center gap-2">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tìm nhanh…</span>
              </span>
              <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-sans text-xs font-medium text-muted-foreground">
                Ctrl&nbsp;K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Tìm nhanh"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
            {today && (
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                Hôm nay · <span className="text-foreground">{today}</span>
              </span>
            )}
          </div>
        </header>

        <main
          id="main-content"
          className="flex-1 min-w-0 overflow-x-hidden px-4 pb-20 pt-4 md:px-6 md:pb-6 md:pt-5"
        >
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>

      <MobileBottomNav onOpenCommand={() => setCommandOpen(true)} />
      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
    </div>
  );
}
