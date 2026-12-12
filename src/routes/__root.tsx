import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  redirect,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AppShell } from "../components/layout/app-shell";
import { Toaster } from "@/components/ui/sonner";
import { getSession } from "@/lib/auth.functions";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Không tìm thấy trang</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Trang bạn truy cập không tồn tại hoặc đã bị di chuyển.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Về tổng quan
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Trang không tải được
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Đã có lỗi xảy ra. Vui lòng thử lại hoặc quay về tổng quan.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Thử lại
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Về tổng quan
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Hoàng Nhân POS CRM — Hệ thống quản trị nội bộ" },
      { name: "description", content: "Hệ thống quản trị bán lẻ và chăm sóc khách hàng Hoàng Nhân POS CRM." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Hoàng Nhân POS CRM — Hệ thống quản trị nội bộ" },
      { property: "og:description", content: "Hệ thống quản trị bán lẻ và chăm sóc khách hàng Hoàng Nhân POS CRM." },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://pos-crm-template.withly.org/og-image.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Hoàng Nhân POS CRM — Hệ thống quản trị nội bộ" },
      { name: "twitter:description", content: "Hệ thống quản trị bán lẻ và chăm sóc khách hàng Hoàng Nhân POS CRM." },
      { name: "twitter:image", content: "https://pos-crm-template.withly.org/og-image.png" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      // Favicon SVG & ICO & Apple Touch Icon — monogram W của Hoàng Nhân POS, màu Deep Teal.
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16x16.png" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      // Be Vietnam Pro self-host qua fontsource (router.tsx) — bỏ Google Fonts link.
    ],
  }),
  beforeLoad: async ({ location }) => {
    // Server-side guard (Scenario #36): route nào cũng verify session trừ public & static assets.
    const PUBLIC_PATHS = [
      "/login",
      "/health",
      "/chinh-sach-bao-mat",
      "/api/public/products",
      "/api/public/orders",
      "/favicon.ico",
      "/favicon.svg",
      "/favicon-32x32.png",
      "/favicon-16x16.png",
      "/apple-touch-icon.png",
      "/icon-192.png",
      "/icon-512.png",
      "/icon-192-maskable.png",
      "/icon-512-maskable.png",
      "/og-image.png",
      "/robots.txt",
    ];
    if (PUBLIC_PATHS.includes(location.pathname)) return;
    const { user } = await getSession();
    if (!user) {
      throw redirect({
        to: "/login",
        search: { redirect: location.pathname },
      });
    }
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isNavigating = useRouterState({ select: (s) => s.status === "pending" || s.isLoading });
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const isPublic = pathname === "/login";

  return (
    <QueryClientProvider client={queryClient}>
      {mounted && isNavigating && (
        <div
          role="progressbar"
          aria-label="Đang tải trang"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-primary/20"
        >
          <div className="h-full w-1/3 bg-primary animate-[route-progress_1.1s_ease-in-out_infinite]" />
        </div>
      )}
      {isPublic ? (
        <Outlet />
      ) : (
        <AppShell>
          <Outlet />
        </AppShell>
      )}
      <Toaster richColors closeButton position="bottom-right" />
    </QueryClientProvider>
  );
}
