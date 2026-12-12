// Order totals — PURE, client-safe. Dùng cho POS (live), PDF (invoice), server (createOrder).
// Một chỗ tính = nhất quán (#43/#55 rounding, subtotal/discount/vat/total).
export type OrderTotals = {
  subtotal: number;
  discount: number;
  afterDiscount: number;
  vat: number;
  total: number;
  itemCount: number;
};

// discount clamp 0..subtotal. VAT = round(afterDiscount × vatPct / 100). Money Int VND.
export function computeOrderTotals(input: {
  items: { qty: number; price: number }[];
  discount: number;
  vatPct: number;
}): OrderTotals {
  const subtotal = input.items.reduce((s, i) => s + i.qty * i.price, 0);
  const discount = Math.max(0, Math.min(subtotal, input.discount));
  const afterDiscount = subtotal - discount;
  const vat = Math.round((afterDiscount * Math.max(0, input.vatPct)) / 100);
  const total = afterDiscount + vat;
  const itemCount = input.items.reduce((s, i) => s + i.qty, 0);
  return { subtotal, discount, afterDiscount, vat, total, itemCount };
}
