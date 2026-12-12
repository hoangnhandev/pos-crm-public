# Phase 04 — Dashboard & Money Flow

## Context Links

- Plan: [plan.md](./plan.md)
- Phase 03: [phase-03-customers-orders-invoices.md](./phase-03-customers-orders-invoices.md)
- Scenarios: `scenario-report.md` (#8,15,18,25,40,43,53,57)
- Predict: `predict-report.md` (Rec 1)

## Overview

- **Priority**: P2
- **Status**: pending (blocked by Phase 03)
- **Description**: KPI cards (doanh thu hôm nay, lãi gộp, đơn chờ, SP sắp hết), recharts (line doanh thu 7 ngày, bar tồn theo nhóm), báo cáo lãi/lỗ (dùng costPriceSnapshot), dòng tiền nhập/xuất, warning hierarchy (đỏ/cam đậm/cam nhạt/xanh), empty states, dashboard code-split lazy.

## Key Insights

- **Lãi gộp = SUM(unitPrice - costPriceSnapshot)\*qty** từ order_items (snapshot, KHÔNG cost_price hiện tại) → chính xác lịch sử (scenario #40).
- **Doanh thu hôm nay**: SUM(order.total) WHERE status='completed' AND created_at theo Asia/Ho_Chi_Minh ngày.
- **SP sắp hết**: stock (compute-on-read) <= min_stock → badge đỏ (scenario #15).
- **Warning hierarchy** (brainstorm UX): Đỏ=critical (tồn<0/không thể, SP hết), Cam đậm=warning (sắp hết), Cam nhạt=info, Xanh=success.
- **Code-split lazy** (dashboard heavy charts): `React.lazy` + Suspense, bundle tách.
- **Empty states**: 0 SP / 0 đơn → CTA (scenario #15).
- **XSS qua note** (scenario #8): dashboard render KHÔNG dangerouslySetInnerHTML, escape tất cả.
- **Bán dưới vốn** (scenario #53): hiển thị đỏ, ghi nhận lỗ.
- Defer cache (predict Rec 1): nếu dashboard đo chậm (>2s) mới optimize — KISS, đo trước.

## Requirements

### Functional

- F1: Dashboard `/`: 4 KPI cards — Doanh thu hôm nay (VND), Lãi gộp hôm nay (VND), Đơn chờ (count), SP sắp hết (count).
- F2: Line chart doanh thu 7 ngày gần nhất (recharts).
- F3: Bar chart tồn kho theo nhóm/SP (top N + "còn lại").
- F4: Bảng "SP sắp hết" (name, stock, min_stock, badge đỏ).
- F5: Báo cáo lãi/lỗ: chọn khoảng ngày → tổng doanh thu, tổng vốn (snapshot), lãi gỗ, margin %. Filter theo SP/KH.
- F6: Dòng tiền: list transactions/movements tiền (nhập/xuất) theo ngày.
- F7: Báo cáo công nợ KH (outstanding) — DEFER (unresolved Q5). MVP skip hoặc basic.

### Non-functional

- NF1: Dashboard load < 2s (success metric). Code-split lazy charts.
- NF2: Integer VND format vi-VN. SUM nguyên đồng.
- NF3: Timezone Asia/Ho_Chi_Minh cho grouping ngày (UTC store).
- NF4: Empty states mọi widget. Escape HTML output (no dangerouslySetInnerHTML).
- NF5: Report query index, không timeout (scenario #18). EXPLAIN.

## Architecture

### Lãi Gộp Query (snapshot)

```sql
SELECT
  COALESCE(SUM(oi.qty * (oi.unit_price - oi.cost_price_snapshot)), 0)::bigint AS gross_profit,
  COALESCE(SUM(oi.qty * oi.unit_price), 0)::bigint AS revenue,
  COALESCE(SUM(oi.qty * oi.cost_price_snapshot), 0)::bigint AS cogs
FROM order_items oi
JOIN orders o ON o.id = oi.order_id
WHERE o.status = 'completed'
  AND o.created_at >= ${from} AND o.created_at < ${to}
  AND TIMEZONE('Asia/Ho_Chi_Minh', o.created_at)::date BETWEEN ${fromDate} AND ${toDate};
```

### Dashboard Data Flow

```
GET /api/dashboard/kpi?date=today → {revenue, grossProfit, pendingOrders, lowStockCount}
GET /api/dashboard/revenue?days=7 → [{date, total}, ...]
GET /api/dashboard/inventory-summary → [{productName, stock, minStock}, ...]
GET /api/reports/profit-loss?from=&to= → {revenue, cogs, grossProfit, margin}
```

## Related Code Files

- **Create (BE)**: `src/routes/dashboard.ts`, `src/routes/reports.ts`, `src/services/dashboard-service.ts`, `src/services/report-service.ts`, `src/schemas/report.ts`.
- **Create (FE)**: `src/pages/dashboard/` (lazy), `src/components/charts/` (revenue-line, inventory-bar), `src/components/kpi-card.tsx`, `src/services/dashboard.ts`, `src/services/reports.ts`.
- **Modify**: `server.ts`, router lazy.

## Implementation Steps

1. **dashboard-service** `getKpi(date)`: revenue today + grossProfit today (snapshot) + pendingOrders count + lowStockCount (stock<=min_stock via compute-on-read).
2. **dashboard-service** `getRevenue7d()`: GROUP BY date (Asia/Ho_Chi_Minh) SUM(total) completed 7 ngày.
3. **dashboard-service** `getInventorySummary()`: top N SP by stock + "còn lại" aggregate.
4. **report-service** `getProfitLoss(from, to, {productId?, customerId?})`: revenue/cogs/grossProfit/margin via snapshot query.
5. **report-service** `getCashFlow(from, to)`: dòng tiền movements tiền (nhập/xuất).
6. **routes** `/api/dashboard/*` + `/api/reports/*` auth+CSRF. EXPLAIN query plan, thêm index nếu slow.
7. **FE KPI cards**: 4 cards grid, MoneyInput format VND, icon cam NoelFoods.
8. **FE charts** recharts: RevenueLineChart (line cam), InventoryBarChart (bar cam/xanh). Escape data.
9. **FE "SP sắp hết"** table: badge đỏ if stock<=min_stock, click → product detail.
10. **FE báo cáo lãi/lỗ** page: date range picker, filter SP/KH, table + summary cards. Margin % (grossProfit/revenue).
11. **FE dòng tiền** page: list movements tiền theo ngày, color xanh (nhập)/đỏ (xuất).
12. **Empty states**: 0 SP/0 đơn → "Chưa có dữ liệu" + CTA link products/POS.
13. **Code-split**: `React.lazy(() => import('./pages/dashboard'))`, Suspense fallback skeleton.
14. **Timezone FE**: render date via `Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})`.
15. **XSS gate**: review dashboard KHÔNG dangerouslySetInnerHTML, dùng text node / escape lib.

## Todo List

- [ ] dashboard-service getKpi + getRevenue7d + getInventorySummary
- [ ] report-service getProfitLoss (snapshot) + getCashFlow
- [ ] routes /api/dashboard/_ + /api/reports/_
- [ ] Query EXPLAIN + index nếu cần (scenario #18)
- [ ] FE KPI cards (4) format VND
- [ ] FE RevenueLineChart recharts
- [ ] FE InventoryBarChart
- [ ] FE "SP sắp hết" table badge đỏ
- [ ] FE báo cáo lãi/lỗ (date range + filter + margin)
- [ ] FE dòng tiền list
- [ ] Empty states + CTA
- [ ] Code-split lazy dashboard + Suspense
- [ ] Timezone vi-VN render
- [ ] XSS gate review (no dangerouslySetInnerHTML)

## Success Criteria (Acceptance Gates)

- [ ] **#40** Lãi gộp dùng costPriceSnapshot, KHÔNG cost_price hiện tại → chính xác khi cost_price đổi sau
- [ ] **#43** SUM(lines) = revenue, lãi gộp nguyên đồng, chênh 0 (integer)
- [ ] **#15** 0 SP/0 đơn → empty state + CTA
- [ ] **#18** Báo cáo cả năm không timeout (<2s, EXPLAIN dùng index)
- [ ] **#25** Doanh thu hôm nay group đúng ngày Asia/Ho_Chi_Minh (đơn 23:59 vs 00:01 đúng ngày)
- [ ] **#8** Note khách render escape, KHÔNG execute script (CSP + no dangerouslySetInnerHTML)
- [ ] **#53** Bán dưới vốn → lãi gộp âm, hiển thị đỏ
- [ ] Dashboard load < 2s (lazy bundle)
- [ ] KPI cards đúng vs tính tay (snapshot)
- [ ] Warning hierarchy màu đúng (đỏ/cam đậm/cam nhạt/xanh)

## Risk Assessment

| Risk                            | Likelihood | Impact   | Sev      | Mitigation                    |
| ------------------------------- | ---------- | -------- | -------- | ----------------------------- |
| Lãi/lỗ sai (dùng cost hiện tại) | Low        | High     | High     | Snapshot query + review       |
| Dashboard slow                  | Med        | Med      | Med      | Index + EXPLAIN + lazy bundle |
| XSS dashboard                   | Low        | Critical | Critical | Escape + CSP + review gate    |
| Timezone sai ngày               | Med        | High     | High     | Asia/Ho_Chi_Minh group        |
| Float rounding                  | Low        | High     | High     | Integer VND throughout        |

## Security Considerations

- Auth + CSRF routes. Escape output (XSS). No dangerouslySetInnerHTML (review gate). Prisma parameterized. No PII leak in reports beyond KH name.

## Next Steps

- Phase 05 (ops/reliability) chạy song song — backup/monitoring không phụ thuộc dashboard.
- Future: VAT/thuế (P4 defer), AI (API sạch đã sẵn).
