"use client";

import { useSyncExternalStore } from "react";
import { CART_STORAGE_KEY, getCartCount } from "@/lib/cart";

const subscribe = (callback: () => void) => {
  const onStorage = (e: StorageEvent) => {
    if (e.key === CART_STORAGE_KEY || e.key === null) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("withly:cart-updated", callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("withly:cart-updated", callback);
  };
};

const getSnapshot = () => getCartCount();
const getServerSnapshot = () => 0;

/** Đọc số lượng item trong cart (localStorage) qua useSyncExternalStore. */
export function useCartCount(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
