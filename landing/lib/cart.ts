// Cart localStorage — CHỈ chứa product data (id/name/price/unit/imageUrl/qty).
// KHÔNG BAO GIỜ chứa PII (checkout gửi trực tiếp lên API, không lưu local). Phase P2/P3.
// Versioned key: parse lỗi / version mismatch → clear + start fresh (an toàn khi đổi schema).
import type { PublicProduct } from "@/lib/types";

export const CART_STORAGE_KEY = "nf_cart_v1";
const CART_VERSION = 1;
const CART_TTL_MS = 4 * 60 * 60 * 1000; // 4h — giỏ hàng tự hết hạn (giá có thể đã đổi)
const MAX_QTY = 99;

export type CartItem = {
  productId: number;
  name: string;
  price: number;
  unit: string;
  imageUrl: string | null;
  qty: number;
};

type CartState = { version: number; items: CartItem[]; updatedAt: number };

function emptyCart(): CartState {
  return { version: CART_VERSION, items: [], updatedAt: Date.now() };
}

function readCart(): CartState {
  if (typeof window === "undefined") return emptyCart();
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return emptyCart();
    const parsed = JSON.parse(raw) as Partial<CartState>;
    if (parsed.version !== CART_VERSION || !Array.isArray(parsed.items)) {
      return emptyCart(); // version mismatch / hỏng cấu trúc → clear an toàn
    }
    if (typeof parsed.updatedAt === "number" && Date.now() - parsed.updatedAt > CART_TTL_MS) {
      return emptyCart(); // TTL hết hạn
    }
    return {
      version: CART_VERSION,
      items: parsed.items,
      updatedAt: parsed.updatedAt ?? Date.now(),
    };
  } catch {
    return emptyCart(); // parse error → clear an toàn (KHÔNG crash)
  }
}

function writeCart(items: CartItem[]): void {
  if (typeof window === "undefined") return;
  const state: CartState = { version: CART_VERSION, items, updatedAt: Date.now() };
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // localStorage unavailable (private mode/quota) — graceful no-op, KHÔNG crash.
  }
  window.dispatchEvent(new Event("withly:cart-updated"));
}

export function getCart(): CartItem[] {
  return readCart().items;
}

export function getCartCount(items?: CartItem[]): number {
  const list = items ?? getCart();
  return list.reduce((sum, i) => sum + i.qty, 0);
}

export function getCartTotal(items?: CartItem[]): number {
  const list = items ?? getCart();
  return list.reduce((sum, i) => sum + i.price * i.qty, 0);
}

export function addToCart(product: PublicProduct, qty: number): void {
  const items = getCart();
  const existing = items.find((i) => i.productId === product.id);
  if (existing) {
    existing.qty = Math.min(MAX_QTY, existing.qty + qty);
  } else {
    items.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      unit: product.unit,
      imageUrl: product.imageUrl,
      qty: Math.min(MAX_QTY, qty),
    });
  }
  writeCart(items);
}

export function updateQty(productId: number, qty: number): void {
  const items = getCart();
  if (qty <= 0) {
    writeCart(items.filter((i) => i.productId !== productId));
    return;
  }
  const item = items.find((i) => i.productId === productId);
  if (item) item.qty = Math.min(MAX_QTY, qty);
  writeCart(items);
}

export function removeFromCart(productId: number): void {
  writeCart(getCart().filter((i) => i.productId !== productId));
}

export function clearCart(): void {
  writeCart([]);
}
