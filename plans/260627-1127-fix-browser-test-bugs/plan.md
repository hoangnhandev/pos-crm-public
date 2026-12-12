---
title: "Fix 2 bug từ browser-test report"
status: completed
priority: high
created: 2026-06-27
completed: 2026-06-27
plan-dir: 260627-1127-fix-browser-test-bugs
blockedBy: []
blocks: []
---

# Plan — Fix 2 bug từ browser-test report (NoelFoods CRM)

## Context

Browser-test full-app (27/06/2026) tìm 2 bug. Cần fix cả 2 rồi re-test.
Báo cáo: `.claude/browser-test/reports/2026-06-27/noelfoods-crm-full-app/report.md`

- **BUG-1 (HIGH)** — Tag khách hàng (VIP/Thường/Khách lẻ) KHÔNG persist: chọn VIP bị bỏ, UI luôn "Thường", summary "Khách VIP" luôn 0. Root cause: schema `Customer` thiếu field `tag`; `create/updateCustomer` không lưu; `khach-hang.tsx:126` derive tag từ tên (không bao giờ "vip"); `submit()` line 527 bỏ tag khỏi payload.
- **BUG-2 (MEDIUM)** — P&L không auto-refresh sau CRUD giao dịch (stale đến F5). Root cause: `dong-tien.tsx` 3 mutation invalidate `qk.transactions`+`qk.summary` nhưng thiếu `qk.pnl`.

## Phases

| Phase                                                       | Trạng thái | Mô tả                                                 |
| ----------------------------------------------------------- | ---------- | ----------------------------------------------------- |
| [phase-01-fix-customer-tag](./phase-01-fix-customer-tag.md) | done       | Thêm field `tag` (enum) + migration + wire toàn stack |
| [phase-02-fix-pnl-refresh](./phase-02-fix-pnl-refresh.md)   | done       | Invalidate `qk.pnlAll` ở 3 mutation giao dịch         |
| [phase-03-retest-verify](./phase-03-retest-verify.md)       | done       | Compile + re-test browser 2 bug                       |

**Completion summary (2026-06-27):**

- BUG-1: Customer tag persist fully functional (DB enum + migration + full-stack wiring). Browser verified: VIP→DB VIP + summary count; edit→LE; backward compat OK.
- BUG-2: P&L auto-refresh after transaction CRUD (invalidate qk.pnlAll). Browser verified: create/edit/delete transactions update P&L live (no F5).
- Build: PASS (bun run build exit 0). Re-test both bugs PASS. No regression. Code review APPROVED (0 Critical).

## Key insights

- App dùng Prisma enum SCREAMING (OrderStatus PROCESSING/DONE, PaymentStatus PAID/DEBT) → `CustomerTag { VIP THUONG LE }` nhất quán.
- `qk.pnl = (range) => ["pnl", range]` → partial-match prefix `["pnl"]` refetch mọi range.
- DB container `noelfoods-db` đang chạy; migrate qua `bun run db:migrate:dev`.
- 2 bug độc lập → 2 phase tách bạch, làm song song được.

## Key dependencies

- Phase 01 chạm DB schema (migration) — rủi ro cao nhất.
- Phase 02 pure frontend (query invalidation) — rủi ro thấp.
- Phase 03 phụ thuộc cả 2.

## Verification tóm tắt

- Compile: `bun run build` / tsc không lỗi.
- BUG-1: tạo KH chọn VIP → list hiển thị VIP + summary VIP=1 + DB `Customer.tag='VIP'`.
- BUG-2: CRUD giao dịch → P&L Chi phí/Lợi nhuận ròng update ngay (không F5).

## Out of scope

- OBS-1 (void hóa đơn không reverse stock) — cần confirm nghiệp vụ, scope riêng.
- User CRUD (read-only) — feature riêng.
- Cleanup test data cũ (Customer#1, Order#1...).
- Commit (hỏi user sau khi test pass).
