// TanStack Query keys tập trung (Phase 02). Tránh duplicate/sai key giữa routes.
export const qk = {
  products: ["products"] as const,
  inactiveProducts: ["products", "inactive"] as const, // hàng đã ẩn — trang Hàng hóa tab "Đã ẩn"
  categories: ["categories"] as const,
  categoriesAll: ["categories", "all"] as const, // manageable (incl. inactive) — dialog quản lý
  units: ["units"] as const,
  unitsAll: ["units", "all"] as const, // manageable (incl. inactive) — dialog quản lý
  stock: ["stock"] as const,
  movements: (productId: number) => ["movements", productId] as const,
  customers: ["customers"] as const,
  orders: ["orders"] as const,
  // Danh sách nợ (shape khác OrderDTO đầy đủ) — KHÔNG dùng chung key qk.orders, nếu không
  // Tổng quan đọc nhầm cache từ Dòng tiền và crash (o.items undefined). Prefix "orders" để
  // invalidate qk.orders vẫn làm mới cả danh sách nợ.
  outstandingDebts: ["orders", "outstanding-debts"] as const,
  invoices: ["invoices"] as const,
  transactions: ["transactions"] as const,
  summary: ["summary"] as const,
  pnl: (range: string) => ["pnl", range] as const,
  pnlComparison: (range: string) => ["pnl-comparison", range] as const,
  pnlAll: ["pnl"] as const, // prefix — invalidate P&L mọi range sau CRUD giao dịch (BUG-2)
  revenueByDay: (days: number) => ["revenue-by-day", days] as const,
  revenueByDayRange: (range: string) => ["revenue-by-day-range", range] as const,
  topProducts: (range: string) => ["top-products", range] as const,
  expensesByCategory: (range: string) => ["expenses-by-category", range] as const,
  debts: ["debts"] as const,
  debtCustomer: (customerId: number) => ["debts", "customer", customerId] as const,
  users: ["users"] as const,
  audit: (params: string) => ["audit", params] as const,
  session: ["session"] as const,
};
