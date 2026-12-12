# Phase 04 — Dashboard & Money Flow

## Context Links

- Design: `plans/260625-noelfoods-crm-brainstorm/brainstorm-summary.md` (P&L, Data Model Transaction)
- Research 2: `plans/260625-noelfoods-crm/research/researcher-02-domain-patterns.md` §9 (P&L aggregation), §10 (Transaction schema)
- Scenario gates: #18,#25,#43,#51,#57
- Codebase: `src/routes/index.tsx` (dashboard), `src/routes/dong-tien.tsx` (money flow), `recharts` đã dep

## Overview

- **Priority**: P2
- **Status**: ✅ done
- **Effort**: 14h
- **Mô tả**: Transaction (income/expense). P&L = revenue − COGS(costPriceSnapshot) − expenses. COGS đông lạnh/điện (category). VAT flag. Dashboard aggregation Prisma `groupBy`/`aggregate` + index createdAt. recharts loaders (skeleton). staleTime 30s. Connect `index` + `dong-tien`.

## Key Insights

- Revenue = SUM(order total paid) period. Order.total KHÔNG lưu field (drift risk #55) → compute-on-read `SUM(OrderItem.qty × price)`.
- COGS = SUM(OrderItem.qty × costPriceSnapshot) — immune đổi giá (#40 feature).
- Gross = Revenue − COGS. Net = Gross − expenses (Transaction expense).
- Prisma KHÔNG support `SUM(qty × cost)` trực tiếp → fetch OrderItems + reduce JS (research 2 §9). Verify performance index.
- Expenses đông lạnh/điện = Transaction `category` (COGS-Đông lạnh, COGS-Điện, Lương, Thuế, Khác).
- VAT: tính trên invoice khi cần (kê khai), flag `vatPct` trên Order (snapshot Phase 03).
- Dashboard index `(createdAt)` cho range query; `groupBy`/`aggregate` Prisma (KHÔNG fetch-all + reduce).
- staleTime 30s (chốt từ unresolved Q) — balance freshness vs DB load. Manual refetch button.
- Timezone: lưu UTC, render Asia/Ho_Chi_Minh (#25).

## Requirements

### Functional

- F1: CRUD Transaction (income/expense): `createTransaction`, `getTransactions` (filter type/date/category), `updateTransaction`, `deleteTransaction` (cho phép — không phải append-only như movement; nhưng AuditLog).
- F2: `getP&L(startDate, endDate)` → `{revenue, cogs, grossProfit, expenses, netProfit, margin}`.
- F3: `getExpensesByCategory(startDate, endDate)` → `[{category, amount}]` cho pie chart.
- F4: `getRevenueByDay(startDate, endDate)` → `[{date, revenue, cogs, profit}]` cho line chart.
- F5: `getDashboardSummary()` → KPI cards: revenue today/this month, orders count, low-stock count, outstanding debt (DEBT orders).
- F6: VAT report: `getVatReport(startDate, endDate)` → total VAT thu từ invoices valid.
- F7: Debt report (công nợ): `getOutstandingDebts()` → orders DEBT chưa thanh toán.

### Non-functional

- NF1: Money Int VND. Rounding nguyên đồng (#43).
- NF2: Prisma aggregate/groupBy (KHÔNG fetch-all reduce trừ COGS qty×cost).
- NF3: Index `(createdAt)`/`(date)` cho range query.
- NF4: staleTime 30s TanStack Query; manual refetch.
- NF5: Timezone: query by UTC, render `Asia/Ho_Chi_Minh` (date-fns-tz).
- NF6: `<200 dòng/file` — tách `transactions.ts` (CRUD), `reports.ts` (P&L/summary), `report-service.ts` (pure compute).
- NF7: recharts lazy/dynamic nếu bundle phình.
- NF8: skeleton loaders khi aggregate chậm.

## Architecture

```
index.tsx (dashboard)
  ├─ loader: getDashboardSummary (KPI cards)
  ├─ TanStack Query ["summary"], staleTime 30s
  └─ recharts: RevenueByDay line + ExpensesByCategory pie
dong-tien.tsx (money flow)
  ├─ loader: getTransactions (filter)
  ├─ CRUD Transaction form
  └─ P&L summary card (period selector)
reports (P&L/COGS/VAT) — getDashboardSummary/getP&L/getVatReport
  └─ Prisma aggregate/groupBy Order/OrderItem/Transaction
```

## Related Code Files

**Modify**:

- `prisma/schema.prisma` — append Transaction, enum TransactionType. Migration 4.
- `src/routes/index.tsx` — loader getDashboardSummary; KPI cards; recharts (revenue line + expense pie); skeleton; period selector (today/week/month).
- `src/routes/dong-tien.tsx` — loader getTransactions; CRUD form; P&L card; category filter.
- `src/lib/types.ts` — append: `TransactionDTO`, `PnLResult`, `DashboardSummary`, `ExpenseByCategory`, `RevenueByDay`.
- `src/lib/query-keys.ts` — append `["transactions"]`, `["summary"]`, `["pnl", range]`, `["vat", range]`.

**Create**:

- `src/server/transactions.ts` — server fns: `getTransactions`, `createTransaction`, `updateTransaction`, `deleteTransaction`
- `src/server/reports.ts` — `getDashboardSummary`, `getPnL`, `getExpensesByCategory`, `getRevenueByDay`, `getVatReport`, `getOutstandingDebts`
- `src/server/report-service.ts` — pure: `computePnL(revenue, cogs, expenses)`, `formatCurrencyVi`, `rangeToUtc(start, end, tz)`
- `src/lib/format.ts` — extend: `formatVnd(int)`, `formatDateVi(date)`, `formatDateTimeVi` (timezone Asia/Ho_Chi_Minh)
- `src/components/charts/revenue-line-chart.tsx` — recharts line (revenue/cogs/profit)
- `src/components/charts/expense-pie-chart.tsx` — recharts pie (by category)
- `src/components/dashboard/kpi-card.tsx` — KPI card component
- `src/components/dashboard/period-selector.tsx` — today/week/month/custom range

## Implementation Steps

1. **Migration 4** `bunx prisma migrate dev --name transactions_money_flow`:
   ```prisma
   model Transaction {
     id Int @id @default(autoincrement())
     type TransactionType
     category String  // "COGS-Đông lạnh", "COGS-Điện", "Lương", "Thuế", "Khác", "Thu khách"
     amount Int  // VND (positive income, negative expense hoặc tách theo type)
     refType String?; refId Int?
     note String?
     date DateTime
     createdBy Int; user User @relation(fields:[createdBy],references:[id])
     createdAt DateTime @default(now())
     @@index([date]) @@index([type]) @@index([createdAt])
   }
   enum TransactionType { INCOME EXPENSE }
   ```
   **Note**: amount convention — expense lưu positive, compute P&L trừ. Hoặc negative expense (research 2 §9). Chốt: positive cả 2, P&L tính theo type (consistent với type enum).
2. **Shared types + format** `src/lib/types.ts`, `src/lib/format.ts`: `formatVnd(n)` → `1.234.567₫`; `formatDateVi` dùng date-fns + tz `Asia/Ho_Chi_Minh`.
3. **report-service.ts** pure:
   ```typescript
   export const computePnL = (revenue: number, cogs: number, expenses: number) => ({
     revenue,
     cogs,
     grossProfit: revenue - cogs,
     expenses,
     netProfit: revenue - cogs - expenses,
     margin: revenue > 0 ? ((revenue - cogs) / revenue) * 100 : 0,
   });
   export const rangeToUtc = (start: Date, end: Date) => {
     /* chuyển local Asia/HCM sang UTC range */
   };
   ```
4. **transactions.ts CRUD** (`.middleware([withAuth])`): validator (amount>0, category non-empty, type enum, date); AuditLog on create/update/delete.
5. **reports.ts** (research 2 §9):
   ```typescript
   export const getPnL = createServerFn({ method: "GET" })
     .middleware([withAuth])
     .handler(async ({ data }) => {
       const { start, end } = rangeToUtc(data.start, data.end);
       // Revenue: paid orders period (compute total từ items)
       const paidOrders = await prisma.order.findMany({
         where: { payment: "PAID", date: { gte: start, lte: end } },
         include: { items: { select: { qty: true, price: true, costPriceSnapshot: true } } },
       });
       const revenue = paidOrders.reduce(
         (s, o) => s + o.items.reduce((ss, i) => ss + i.qty * i.price, 0),
         0,
       );
       // COGS: SUM(qty × costPriceSnapshot)
       const cogs = paidOrders.reduce(
         (s, o) => s + o.items.reduce((ss, i) => ss + i.qty * i.costPriceSnapshot, 0),
         0,
       );
       // Expenses
       const expenses = await prisma.transaction.aggregate({
         _sum: { amount: true },
         where: { type: "EXPENSE", date: { gte: start, lte: end } },
       });
       return computePnL(revenue, cogs, expenses._sum.amount ?? 0);
     });
   // getDashboardSummary: today revenue, month revenue, orders count today, low-stock count, outstanding debt
   // getExpensesByCategory: groupBy category
   // getRevenueByDay: groupBy date (truncate day)
   // getVatReport: SUM invoice VAT (compute từ order vatPct × total)
   // getOutstandingDebts: orders DEBT
   ```
   **Perf**: index `(date)`/`(createdAt)`; nếu OrderItem lớn → aggregate Prisma `_sum:{ qty:true, costPriceSnapshot:true }` KHÔNG đủ (cần qty×cost) → fetch+reduce. Monitor timeout (#18).
6. **recharts components**: `revenue-line-chart.tsx` (LineChart revenue/cogs/profit by day), `expense-pie-chart.tsx` (PieChart category). Dynamic import nếu bundle phình.
7. **KPI cards** `kpi-card.tsx`: revenue today/month, orders count, low-stock, outstanding debt. Click → drill-down route.
8. **index.tsx wiring**:
   - `loader: getDashboardSummary` + `getRevenueByDay(7ngày)` + `getExpensesByCategory(tháng)`.
   - `useQuery({ queryKey:["summary"], queryFn:getDashboardSummary, staleTime:30000 })`; skeleton khi loading.
   - Period selector (today/week/month) → refetch.
   - Manual refetch button.
9. **dong-tien.tsx wiring**:
   - `loader: getTransactions(filter)`.
   - CRUD form (type, category, amount, date, note); category suggestions (datalist).
   - P&L card (period selector → `getPnL`).
10. **Timezone**: query range convert local→UTC; render `formatDateVi` Asia/Ho_Chi_Minh (#25). Test đơn 23:59 vs 00:01 đúng ngày report.
11. **staleTime 30s** verified; manual refetch; KHÔNG auto-poll quá dồn DB.

## Todo List

- [x] Migration 4 (Transaction)
- [x] src/lib/types.ts append DTOs + PnL
- [x] src/lib/format.ts formatVnd + formatDateVi (tz)
- [x] src/server/report-service.ts pure compute
- [x] src/server/transactions.ts CRUD
- [x] src/server/reports.ts (summary, PnL, by-category, by-day, VAT, debts)
- [x] src/components/charts/revenue-line-chart.tsx
- [x] src/components/charts/expense-pie-chart.tsx
- [x] src/components/dashboard/kpi-card.tsx + period-selector.tsx
- [x] src/routes/index.tsx wiring (loader, Query staleTime 30s, charts, skeleton)
- [x] src/routes/dong-tien.tsx wiring (CRUD, P&L card)
- [x] Timezone UTC/HCM test

## Success Criteria (Scenario Gates)

- **#18**: Báo cáo P&L cả năm + all SP → aggregate Prisma, không timeout. Test perf (EXPLAIN dùng index).
- **#25**: Đơn 23:59 vs 00:01 → đúng ngày report (Asia/Ho_Chi_Minh).
- **#43**: VND rounding nguyên đồng — revenue/COGS/profit consistent (no float drift).
- **#51**: Data retention — policy doc note (Phase 05 archive).
- **#57**: Outstanding debt (DEBT orders) hiển thị đúng, báo cáo công nợ.
- P&L = revenue − COGS − expenses đúng (reconcile: revenue = SUM paid order totals; COGS = SUM qty×snapshot).
- KPI cards load (<500ms với dữ liệu mẫu); skeleton mượt.
- staleTime 30s verified — không spam DB; manual refetch hoạt động.
- recharts render VN label đúng (tiếng Việt dấu).

## Risk Assessment

| Risk                               | Sev | Likelihood | Mitigation                                                                           |
| ---------------------------------- | --- | ---------- | ------------------------------------------------------------------------------------ |
| P&L query chậm (OrderItem lớn #18) | Med | Med        | index (date); aggregate Prisma; chunk; monitor timeout; cache                        |
| qty×cost reduce JS N+1             | Med | Med        | fetch chỉ qty/cost fields (select minimal); evaluate raw SQL SUM(qty\*cost) nếu chậm |
| staleTime 30s stale data           | Low | High       | manual refetch button; acceptable cho dashboard (KHÔNG real-time critical)           |
| Timezone off-by-one                | Med | Med        | rangeToUtc helper; test 23:59/00:01 boundary                                         |
| recharts bundle phình              | Low | Med        | dynamic import                                                                       |

## Security Considerations

- Mọi server fn `.middleware([withAuth])` (Phase 01).
- P&L/transaction data nhạy cảm (tài chính) — KHÔNG leak qua error message.
- escapeHtml render category/note (XSS #8).
- AuditLog mọi transaction CRUD (#49 compliance — who/when/before/after tiền).
- createdBy = context.user.id.
- VAT report pháp lý — accuracy quan trọng (reconcile vs invoices).

## Next Steps

- Phase 04 pass → Phase 05 (ops: deploy, backup, AuditLog display, role mgmt).
- AuditLog display route `cai-dat` (Phase 05) đọc AuditLog table.
- Archive policy (>2 năm) — Phase 05 hoặc backlog.
- Real-time dashboard (WebSocket/SSE) — YAGNI giờ, staleTime 30s đủ.
