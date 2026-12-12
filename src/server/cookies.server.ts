// Cookie helpers. Middleware chỉ có Web `request` → đọc cookie thủ công.
// Set cookie qua TanStack `setCookie` (handler có h3 event). Phase 01 NF3.
export const SESSION_COOKIE = "nf_session";
export const SESSION_TTL_DEFAULT = 7 * 24 * 60 * 60; // 7 ngày (giây)
export const SESSION_TTL_REMEMBER = 30 * 24 * 60 * 60; // 30 ngày khi "ghi nhớ"

export const isProd = process.env.NODE_ENV === "production";

// Đọc session token từ Web Request (parse Cookie header).
export function readSessionToken(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === SESSION_COOKIE) {
      try {
        return decodeURIComponent(v);
      } catch {
        return v;
      }
    }
  }
  return null;
}

export const sessionCookieOptions = (maxAgeSec: number) => ({
  httpOnly: true, // JS không đọc được
  secure: isProd, // HTTPS only ở prod
  sameSite: "lax" as const, // CSRF
  path: "/",
  maxAge: maxAgeSec,
});
