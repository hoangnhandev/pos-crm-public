// CRON endpoint auth — constant-time token compare (no timing leak).
// CRON_TOKEN env only, KHÔNG log bao giờ. Token = auth duy nhất cho cron (no session).
// Binding: scenario #2,#36 CRITICAL (token leak), GET→404 (#38).
import crypto from "node:crypto";

// Constant-time string compare qua SHA256 (equal-length digest → no length leak).
export function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// Verify X-Cron-Token header vs CRON_TOKEN env. Return boolean — route quyết 401 Response.
// Missing env config HOẶC missing header → deny (KHÔNG leak lý do cụ thể).
export function verifyCronToken(headerValue: string | null | undefined): boolean {
  const expected = process.env.CRON_TOKEN;
  if (!expected || !headerValue) return false;
  return safeEqual(headerValue, expected);
}
