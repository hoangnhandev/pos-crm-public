// Security helpers: CSRF origin check, HTML escape, CSP, token compare. Phase 01 NF1/NF4/NF5.
// (Lấy IP qua getRequestIP từ @tanstack/react-start/server.)
import crypto from "node:crypto";

// CSRF: origin/Referer phải khớp host app (NF4). Bỏ double-submit (YAGNI post-debate).
export function checkCSRFOrigin(request: Request): void {
  if (request.method === "GET" || request.method === "HEAD") return;
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const host = request.headers.get("host");
  if (!host) return; // không có host → không thể check, cho qua (request nội bộ)
  const allowed = [`https://${host}`, `http://${host}`, host];
  const target = origin ?? referer;
  if (target && !allowed.some((a) => target.startsWith(a))) {
    throw new Error("CSRF: origin không hợp lệ");
  }
}

// Escape HTML khi render user input thủ công (NF5). React tự escape mặc định —
// chỉ dùng khi build HTML string raw.
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Constant-time token compare cho session (tránh timing leak).
export function safeEqualTokens(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

// CSP strict (NF1). style-src 'unsafe-inline' vì Tailwind runtime inject style.
// script-src 'unsafe-inline' cần cho TanStack Start SSR hydration (inline bootstrap scripts).
// img-src thêm https://*.r2.dev cho ảnh sản phẩm public từ Cloudflare R2 (pub-<hash>.r2.dev).
// TODO: upgrade to nonce-based CSP khi có middleware support (Phase 05+ hardening).
export const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://*.r2.dev",
  "connect-src 'self'",
  "font-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join("; ");
