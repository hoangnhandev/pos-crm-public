import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Format số VND: 72000 → "72.000 ₫" */
export function formatVND(amount: number): string {
  const formatted = new Intl.NumberFormat("vi-VN").format(Math.round(amount || 0));
  return `${formatted}\u00A0₫`;
}
