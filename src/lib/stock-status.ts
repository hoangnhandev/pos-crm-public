// Trạng thái tồn kho: compute thuần từ (stock, minStock). Dùng chung hang-hoa + ton-kho.
// Zero drift — stock luôn lấy từ InventoryMovement (compute-on-read), KHÔNG lưu field trên Product.
export type StockStatus = "ok" | "low" | "out";

export function stockStatus(stock: number, minStock: number): StockStatus {
  if (stock <= 0) return "out";
  if (stock < minStock) return "low";
  return "ok";
}

export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  ok: "Đang bán",
  low: "Sắp hết",
  out: "Hết hàng",
};
