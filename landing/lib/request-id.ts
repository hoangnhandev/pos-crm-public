// RequestId (idempotency key) — sessionStorage, fingerprint-based rotation. Phase P3.
// Cùng requestId khi network retry (ambiguous timeout) → server trả cùng orderCode.
// Rotate khi: (a) order thành công, (b) cart thay đổi (fingerprint mismatch).
import type { CartItem } from "@/lib/cart";

const REQUEST_ID_KEY = "nf_request_id";
const REQUEST_FP_KEY = "nf_request_cart_fp";

function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  // Fallback cực hiếm (browser cũ không có crypto.randomUUID) — vẫn đủ ngẫu nhiên cho idempotency key.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Fingerprint xác định (deterministic) từ cart — sort theo productId để ổn định. */
export function cartFingerprint(items: CartItem[]): string {
  return items
    .map((i) => ({ id: i.productId, qty: i.qty }))
    .sort((a, b) => a.id - b.id)
    .map((i) => `${i.id}:${i.qty}`)
    .join(",");
}

/**
 * Lấy requestId hiện có (nếu fingerprint khớp — retry scenario) hoặc tạo mới
 * (fingerprint đổi hoặc chưa có — rotate).
 */
export function getOrCreateRequestId(fingerprint: string): string {
  if (typeof window === "undefined") return uuid();

  try {
    const existingId = window.sessionStorage.getItem(REQUEST_ID_KEY);
    const existingFp = window.sessionStorage.getItem(REQUEST_FP_KEY);

    if (existingId && existingFp === fingerprint) {
      return existingId; // retry scenario — giữ nguyên requestId
    }

    const newId = uuid();
    window.sessionStorage.setItem(REQUEST_ID_KEY, newId);
    window.sessionStorage.setItem(REQUEST_FP_KEY, fingerprint);
    return newId;
  } catch {
    return uuid(); // sessionStorage unavailable — vẫn hoạt động, chỉ mất tính năng retry-reuse
  }
}

/** Rotate requestId sau khi order thành công — lần checkout tiếp theo dùng UUID mới. */
export function rotateRequestId(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(REQUEST_ID_KEY);
    window.sessionStorage.removeItem(REQUEST_FP_KEY);
  } catch {
    // no-op
  }
}
