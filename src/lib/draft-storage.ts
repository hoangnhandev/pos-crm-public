// Draft localStorage TTL helper — scaffold cho POS (Phase 03). Auto-expire.
// Default 4h. Khi session hết hạn, draft POS còn (localStorage độc lập cookie).
const DEFAULT_TTL_MS = 4 * 60 * 60 * 1000; // 4 giờ

type Envelope<T> = { v: T; exp: number };

export function getDraft<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const env = JSON.parse(raw) as Envelope<T>;
    if (Date.now() > env.exp) {
      window.localStorage.removeItem(key);
      return null;
    }
    return env.v;
  } catch {
    return null;
  }
}

export function setDraft<T>(key: string, value: T, ttlMs = DEFAULT_TTL_MS): void {
  if (typeof window === "undefined") return;
  const env: Envelope<T> = { v: value, exp: Date.now() + ttlMs };
  window.localStorage.setItem(key, JSON.stringify(env));
}

export function clearDraft(key: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(key);
}
