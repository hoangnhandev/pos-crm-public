// Dedupe FB message id (mid) — TTL 5p, cap 10k (FIFO evict).
// Chống FB resend duplicate event → double reply (#3.1) + replay attack (#8.2).
// In-memory (restart = mất, acceptable). Plan phase-03 F4.

const seen = new Map<string, number>(); // mid → expiresAt (ms)
const TTL_MS = 5 * 60 * 1000;
const CAP = 10000;

export function hasMid(mid: string): boolean {
  const exp = seen.get(mid);
  if (exp === undefined) return false;
  if (Date.now() > exp) {
    seen.delete(mid); // lazy expire
    return false;
  }
  return true;
}

export function markMid(mid: string): void {
  seen.set(mid, Date.now() + TTL_MS);
  if (seen.size > CAP) {
    // FIFO evict oldest (Map preserves insertion order).
    const oldest = seen.keys().next().value;
    if (oldest !== undefined) seen.delete(oldest);
  }
}
