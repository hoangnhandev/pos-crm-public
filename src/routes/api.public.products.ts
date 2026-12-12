// GET /api/public/products — catalog công khai cho landing storefront. Phase P1.
// KHÔNG auth. CORS exact-allowlist (nhưng cho phép no-Origin request — build-time SSG fetch).
// KHÔNG lộ costPrice/stock — chỉ id/name/price/imageUrl/category/unit.
import { createFileRoute } from "@tanstack/react-router";
import { prisma } from "@/server/db.server";
import {
  handleOptions,
  validateOrigin,
  corsJsonResponse,
  extractClientIP,
  checkRateLimit,
} from "@/server/public-api.server";
import type { PublicProductDTO } from "@/lib/types";

const RATE_LIMIT_MAX = 30; // req/phút/IP
const RATE_LIMIT_WINDOW_MS = 60_000;

export const Route = createFileRoute("/api/public/products")({
  server: {
    handlers: {
      OPTIONS: async ({ request }) => handleOptions(request),
      GET: async ({ request }) => {
        // origin=null cho phép (build-time SSG fetch không có Origin header — an toàn vì
        // đây là read-only, không side-effect). Origin có mặt nhưng không match allowlist
        // vẫn được xử lý (browser tự chặn hiển thị nếu JS gọi từ domain lạ), nhưng ta vẫn
        // trả CORS headers CHỈ khi origin hợp lệ.
        const origin = validateOrigin(request);
        const hasOriginHeader = request.headers.has("origin");
        if (hasOriginHeader && !origin) {
          return new Response(null, { status: 403 });
        }

        const ip = extractClientIP(request);
        const { allowed } = checkRateLimit(
          ip,
          "public-products-get",
          RATE_LIMIT_MAX,
          RATE_LIMIT_WINDOW_MS,
        );
        if (!allowed) {
          return corsJsonResponse(origin, 429, { error: "Quá nhiều yêu cầu, thử lại sau" });
        }

        const products = await prisma.product.findMany({
          where: { active: true },
          select: {
            id: true,
            name: true,
            salePrice: true,
            imageUrl: true,
            category: { select: { name: true } },
            unit: { select: { name: true } },
          },
          orderBy: { name: "asc" },
        });

        const dto: PublicProductDTO[] = products.map((p) => ({
          id: p.id,
          name: p.name,
          price: p.salePrice,
          imageUrl: p.imageUrl,
          category: p.category?.name ?? null,
          unit: p.unit.name,
        }));

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
        };
        if (origin) {
          Object.assign(headers, {
            "Access-Control-Allow-Origin": origin,
            Vary: "Origin",
          });
        }
        return new Response(JSON.stringify(dto), { status: 200, headers });
      },
    },
  },
});
