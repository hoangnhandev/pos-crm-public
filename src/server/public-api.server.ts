// Public API infra — CORS exact-allowlist, IP extraction, in-memory rate limit. Phase P1.
// Dùng cho /api/public/* (products, orders) — endpoint KHÔNG auth, public internet-facing.
//
// CORS: allowlist CHÍNH XÁC (KHÔNG wildcard *.pages.dev). Origin hợp lệ → echo lại đúng
// origin đó trong Access-Control-Allow-Origin (KHÔNG '*' — cần credentials-safe dù hiện
// chưa dùng cookie). Mọi response (bao gồm lỗi) cho origin hợp lệ đều PHẢI có CORS headers,
// nếu không browser sẽ chặn hiển thị lỗi phía client.

const ALLOWED_METHODS = "GET, POST, OPTIONS";
const ALLOWED_HEADERS = "Content-Type";
const MAX_AGE = "86400"; // 24h — giảm preflight request

function getAllowedOrigins(): string[] {
  const raw = process.env.PUBLIC_ALLOWED_ORIGINS ?? "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Kiểm tra Origin header khớp EXACT với allowlist (PUBLIC_ALLOWED_ORIGINS env, comma-separated).
 * Trả về origin đã match (để echo lại) hoặc null nếu không hợp lệ / thiếu allowlist config.
 * Thiếu env = reject-all (fail-closed).
 */
export function validateOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  const allowed = getAllowedOrigins();
  return allowed.includes(origin) ? origin : null;
}

/** CORS headers cho 1 origin đã validate. */
export function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": ALLOWED_METHODS,
    "Access-Control-Allow-Headers": ALLOWED_HEADERS,
    "Access-Control-Max-Age": MAX_AGE,
    Vary: "Origin",
  };
}

/**
 * Xử lý preflight OPTIONS request.
 * Origin hợp lệ → 204 + CORS headers. Origin không hợp lệ → 403, KHÔNG có CORS headers
 * (browser sẽ tự chặn — không cần custom message vì preflight response không hiển thị cho JS).
 */
export function handleOptions(request: Request): Response {
  const origin = validateOrigin(request);
  if (!origin) {
    return new Response(null, { status: 403 });
  }
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

/**
 * Wrap 1 JSON response: nếu origin hợp lệ, đính CORS headers vào (kể cả response lỗi).
 * origin=null (không có Origin header hoặc không match allowlist) → response không CORS
 * headers, browser sẽ tự chặn phía client (an toàn — không leak field).
 */
export function corsJsonResponse(origin: string | null, status: number, body: unknown): Response {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) Object.assign(headers, corsHeaders(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

/**
 * IP client extraction — thứ tự ưu tiên:
 *   1. CF-Connecting-IP (Cloudflare set, tin cậy khi origin firewall chỉ chấp nhận CF IPs)
 *   2. X-Forwarded-For — CHỈ lấy giá trị ĐẦU (first hop qua reverse proxy tin cậy duy nhất).
 *      KHÔNG BAO GIỜ lấy giá trị cuối (client-controlled trong multi-proxy chain).
 *   3. "unknown" — fallback khi không có header nào (direct connection không proxy).
 *
 * VẬN HÀNH: Dokku phía sau Cloudflare PHẢI firewall origin chỉ nhận traffic từ CF IP range
 * (hoặc dùng Cloudflare Authenticated Origin Pull) để CF-Connecting-IP không bị giả mạo.
 * Xem docs/deploy-runbook.md.
 */
export function extractClientIP(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }

  return "unknown";
}

// ===== Rate limiter cho public API =====

type RateEntry = { count: number; windowStart: number };

const rateLimitStore = new Map<string, RateEntry>();
const MAX_STORE_ENTRIES = 10_000;

/**
 * Kiểm tra + tăng counter rate-limit cho 1 key (thường là `${ip}:${routeKey}`).
 * Sliding-window đơn giản: reset counter khi qua windowMs.
 * Rate limit giới hạn các request lặp lại tới public API.
 */
export function checkRateLimit(
  ip: string,
  routeKey: string,
  max: number,
  windowMs: number,
): { allowed: boolean } {
  const key = `${ip}:${routeKey}`;
  const now = Date.now();

  // Prune định kỳ khi store phình to (tránh unbounded memory growth, single-instance OK).
  if (rateLimitStore.size > MAX_STORE_ENTRIES) {
    for (const [k, v] of rateLimitStore) {
      if (now - v.windowStart > windowMs) rateLimitStore.delete(k);
    }
  }

  const entry = rateLimitStore.get(key);
  if (!entry || now - entry.windowStart > windowMs) {
    rateLimitStore.set(key, { count: 1, windowStart: now });
    return { allowed: true };
  }

  if (entry.count >= max) {
    return { allowed: false };
  }

  entry.count += 1;
  return { allowed: true };
}
