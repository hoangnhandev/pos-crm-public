"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  CART_STORAGE_KEY,
  getCart,
  addToCart as addToCartStorage,
  updateQty as updateQtyStorage,
  removeFromCart as removeFromCartStorage,
  clearCart as clearCartStorage,
  getCartTotal,
  getCartCount,
  type CartItem,
} from "@/lib/cart";
import type { PublicProduct } from "@/lib/types";

const subscribeCart = (callback: () => void) => {
  const onStorage = (e: StorageEvent) => {
    if (e.key === CART_STORAGE_KEY || e.key === null) callback();
  };
  window.addEventListener("withly:cart-updated", callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("withly:cart-updated", callback);
    window.removeEventListener("storage", onStorage);
  };
};

const getRawCartSnapshot = () => {
  try {
    return window.localStorage.getItem(CART_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
};

const getServerSnapshot = () => "__SSR__";

/**
 * Hook quản lý cart state qua useSyncExternalStore (tránh SSR/hydration mismatch).
 */
export function useCart() {
  const snapshot = useSyncExternalStore(subscribeCart, getRawCartSnapshot, getServerSnapshot);
  const hydrated = snapshot !== "__SSR__";

  const items: CartItem[] = useMemo(() => {
    if (!hydrated) return [];
    return getCart();
  }, [hydrated, snapshot]);

  const addItem = useCallback((product: PublicProduct, qty = 1) => {
    addToCartStorage(product, qty);
  }, []);

  const updateItemQty = useCallback((productId: number, qty: number) => {
    updateQtyStorage(productId, qty);
  }, []);

  const removeItem = useCallback((productId: number) => {
    removeFromCartStorage(productId);
  }, []);

  const clear = useCallback(() => {
    clearCartStorage();
  }, []);

  return {
    items,
    hydrated,
    addItem,
    updateItemQty,
    removeItem,
    clear,
    total: getCartTotal(items),
    count: getCartCount(items),
  };
}
