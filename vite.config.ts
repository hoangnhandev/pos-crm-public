// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
    serverFns: {
      disableCsrfMiddlewareWarning: true,
    },
  },
  // Override nitro preset: @lovable.dev/vite-tanstack-config mặc định bundle Cloudflare,
  // Dokku chạy Node nên ép sang node-server (xuất .output/server/index.mjs).
  // Phase 00 GATE A — fail thì eject sang raw TanStack Start vite config.
  // nitro type của @lovable.dev/vite-tanstack-config hẹp (không liệt kê routeRules),
  // nhưng runtime nitro chấp nhận. Cast để tsc yên + headers vẫn áp dụng (đã verify).
  nitro: {
    preset: "node-server",
    // Security headers (Phase 01 NF1). CSP strict — style-src 'unsafe-inline' cho Tailwind.
    // script-src 'unsafe-inline' cần cho TanStack Start SSR hydration.
    routeRules: {
      "/**": {
        headers: {
          "Content-Security-Policy":
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.r2.dev; connect-src 'self'; font-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
          // NOTE: giữ CSP string này đồng bộ với CSP_DIRECTIVES ở src/server/security.server.ts
          // (img-src phải có https://*.r2.dev cho ảnh sản phẩm public từ Cloudflare R2).
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "strict-origin-when-cross-origin",
          "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
        },
      },
    },
  } as { preset: string },
});
