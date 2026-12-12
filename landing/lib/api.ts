import type { PublicProduct } from "@/lib/types";

const DEFAULT_API_URL = "https://pos-crm-template.withly.org";

// Next.js requires an absolute URL while rendering the static export at build time.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL).replace(/\/$/, "");

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Build-time product fetch — bounded retry (3 lần, 2s backoff tăng dần).
 * Fail/empty sau retry → THROW → build FAILS → Cloudflare Pages giữ deployment cũ
 * (an toàn, không bao giờ deploy grid rỗng).
 */
export async function getProductsBuild(): Promise<PublicProduct[]> {
  const MAX_RETRIES = 3;
  const BACKOFF_MS = 2000;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(`${API_URL}/api/public/products`);
      if (!res.ok) throw new Error(`API ${res.status}`);
      const data = (await res.json()) as unknown;
      if (!Array.isArray(data) || data.length === 0) {
        throw new Error("Empty product list — refusing to build empty grid");
      }
      return data as PublicProduct[];
    } catch (e) {
      lastError = e as Error;
      if (attempt < MAX_RETRIES - 1) await sleep(BACKOFF_MS * (attempt + 1));
    }
  }

  throw new Error(
    `Build-time product fetch failed after ${MAX_RETRIES} retries: ${lastError?.message}`,
  );
}

/**
 * Runtime client fetch — graceful failure. null = giữ nguyên dữ liệu static hiện có
 * (KHÔNG BAO GIỜ làm trống grid khi fetch runtime lỗi).
 */
export async function getProductsClient(): Promise<PublicProduct[] | null> {
  try {
    const res = await fetch(`${API_URL}/api/public/products`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data)) return null;
    return data as PublicProduct[];
  } catch {
    return null;
  }
}
