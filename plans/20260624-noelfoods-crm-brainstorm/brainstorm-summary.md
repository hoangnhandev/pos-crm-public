# NoelFoods CRM — Brainstorm Summary

> Output của Multi-Persona Debate (Architect / Security / Performance / UX / Devil's Advocate).
> Verdict tổng thể: **CAUTION → GO** sau khi resolve các issues.
> Ngày: 2026-06-24.

## 1. Problem Statement

Chủ kho hàng đông lạnh (cá viên chiên, ...) cần CRM quản lí: hàng hóa + tồn kho, dòng tiền (nhập/xuất/lãi/lỗ), khách hàng, dashboard/analyze, hóa đơn + đơn hàng. Sẵn sàng tích hợp AI sau này. Tiếng Việt, brand NoelFoods, tông cam. 1 admin (chính chủ kho, là dev).

## 2. Decisions Locked

| Quyết định   | Lựa chọn                                 | Lý do                                                                                           |
| ------------ | ---------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Build vs Buy | **BUILD riêng**                          | Chủ kho là dev → maintain ~0, sở hữu data, workflow đặc thù                                     |
| Database     | **PostgreSQL**                           | DECIMAL/NUMERIC strict cho dòng tiền, CHECK constraint mạnh, JSONB linh hoạt (Architect khuyên) |
| Giá vốn      | **Cố định/SP + snapshot vào order_item** | Đơn giản, đúng tài chính: lãi/lỗ lịch sử không sai khi cost_price đổi sau                       |
| Backend      | **Node + Express + TS + Prisma**         | KISS, 1 admin, modular, type-safe tiền VND                                                      |
| Frontend     | **React (Lovable generate)**             | shadcn/ui + Tailwind, desktop-first                                                             |
| Auth         | **Session cookie + argon2 + rate-limit** | 1 admin, KHÔNG JWT/framework phức tạp (YAGNI)                                                   |
| Deploy       | **Dokku trên Contabo VPS**               | DB container riêng, subdomain + HTTPS, memory limit                                             |
| Money        | **Integer VND (đồng)**                   | Tránh float; hoặc DECIMAL(18,0)                                                                 |

## 3. Approaches Evaluated

- **Build vs KiotViet/Sapo**: Devil's Advocate flag — SaaS VN ~200-500k/tháng có sẵn kho+hóa đơn+thuế+multi-user. Bạn chọn BUILD (dev, sở hữu data). Build thắng khi: workflow đặc thù, sở hữu data 100%, maintain 0 cost.
- **MySQL vs PostgreSQL**: MySQL đủ (YAGNI) nhưng Postgres strict hơn cho tài chính → chọn Postgres.
- **FIFO vs AVCO vs Fixed-cost**: chọn fixed-cost (đơn giản nhất), +snapshot để chính xác.
- **Backend riêng vs Supabase**: Devil's Advocate đề xuất Supabase MVP, nhưng bạn có Dokku + là dev → backend riêng kiểm soát toàn bộ, mở rộng AI/thuế dễ.

## 4. Final Recommended Solution

### Techstack

- **Frontend**: React 18 + Vite + TypeScript + Tailwind + shadcn/ui + recharts. Font **Be Vietnam Pro**. Primary cam `#EA580C`. Locale `vi-VN`, VND.
- **Backend**: Node.js + Express + TypeScript + Prisma + PostgreSQL.
- **Auth**: `express-session` (cookie HttpOnly, Secure, SameSite=Lax) + `argon2` + `express-rate-limit`.
- **Deploy**: Dokku (git push), subdomain riêng, Let's Encrypt HTTPS, PostgreSQL service link riêng, memory limit container.

### Data Model (core entities)

```
users            (id, username, password_hash, created_at)            -- seed 1 admin
products         (id, name, sku, unit, stock_quantity, cost_price, sell_price, min_stock)
customers        (id, name, phone, address, note)
inventory_movements (id, product_id, delta +/-, reason, ref_type, ref_id, created_at)  -- append-only
orders           (id, customer_id FK, status, total, created_at)
order_items      (id, order_id, product_id, qty, unit_price, cost_price_snapshot)      -- snapshot lãi/lỗ
invoices         (id, order_id, number, issued_at, total)            -- immutable sau phát hành
transactions     (id, type in/out, amount, category, ref_type, ref_id, note, created_at)
```

Quan hệ: order 1—n order_items n—1 products; order 1—1 invoice; movement.ref & transaction.ref → order/invoice/manual.

### Inventory logic

- `stock_quantity` trên products = cache (running balance).
- Mọi thay đổi ghi `inventory_movements` (append-only) trong cùng transaction update cache.
- Reconcile job (cron) so sánh cache vs SUM(movements), cảnh báo drift.

### MVP Scope (phased)

- **P0 Setup**: repo monorepo (or 2 repo), Prisma schema + migration, Dokku app + Postgres service, auth login + seed admin, rate-limit, HTTPS.
- **P1 Sản phẩm + Tồn kho**: CRUD products, nhập/xuất kho (movements), cảnh báo tồn thấp, báo cáo tồn.
- **P2 Khách hàng + Đơn hàng + Hóa đơn**: CRUD customers, POS tạo đơn nhanh (combobox khách + grid SP + auto-fill giá), tạo hóa đơn A5 PDF (jsPDF/react-to-print), in/tải.
- **P3 Dashboard + Dòng tiền**: KPI cards (doanh thu hôm nay, lãi gộp, đơn chờ, SP sắp hết), charts (doanh thu 7 ngày, tồn theo nhóm), báo cáo lãi/lỗ, dòng tiền nhập/xuất.
- **P4 (sau)**: Thuế (VAT field + tính thuế), AI (chỉ cần API sạch + data sạch — không architect thêm hôm nay).

## 5. Security & Reliability

- Auth: argon2id + session cookie + rate-limit login (5/15ph) + force-change password lần đầu.
- HTTPS bắt buộc (Let's Encrypt), CORS strict (whitelist domain), server-side validation (Zod).
- Hóa đơn **immutable** sau phát hành (cấm edit/delete, chỉ void + audit). Hash chain hoặc versioning.
- **Backup daily**: `pg_dump` → encrypted → offsite (R2/S3), test restore hàng tháng. 3-2-1.
- Dokku: DB container cô lập, KHÔNG share credentials với app khác, network-isolate.
- Money: integer VND, KHÔNG float.

## 6. Risk Summary

| Rủi ro                                | Mức  | Giảm thiểu                                     |
| ------------------------------------- | ---- | ---------------------------------------------- |
| Giá vốn cố định quên cập → sai lãi/lỗ | MED  | Snapshot cost_price vào order_item lúc bán     |
| Lovable regenerate mất custom logic   | MED  | Tách service layer khỏi UI, git, hand-edit POS |
| VPS chia sẻ RAM → MySQL/PG OOM        | MED  | Memory limit container + monitor docker stats  |
| Lateral movement giữa app trên VPS    | HIGH | DB container cô lập, network segment           |
| Mất data dòng tiền                    | HIGH | Backup daily offsite + test restore            |
| PII khách (Nghị định 13/2023)         | MED  | Đánh giá pháp lý, cân nhắc mã hóa at-rest      |

## 7. Lovable Prompt Direction (từ UX persona)

- Brand: "orange/amber primary (#EA580C), warm professional, frozen-food logistics, desktop-first dashboard".
- Stack: shadcn/ui + Tailwind, sidebar trái + topbar, grid 12-col, font Be Vietnam Pro.
- Components: 4 KPI stat cards + line chart + bar chart + bảng "SP sắp hết" badge đỏ; data table sortable/paginated; form bán hàng 2 cột; number input VND format `1.234.567 ₫`.
- UI labels 100% tiếng Việt. Locale vi-VN, VND.
- Hệ màu cảnh báo: Đỏ=critical, Cam đậm=warning, Cam nhạt=info, Xanh=success.

## 8. Persona Debate Verdict

- **Architect**: GO+CAUTION (Postgres > MySQL, event-sourcing-lite inventory, tách service layer).
- **Security**: CAUTION (3 risks HIGH: isolation, invoice immutability, backup).
- **Performance**: GO (không blocker, chỉ memory limit MySQL/PG trên VPS chia sẻ).
- **UX**: GO (IA rõ, POS cần hand-edit, PDF riêng).
- **Devil's Advocate**: CAUTION (2 giả định sai đã resolve: giá vốn + build-vs-buy).

## 9. Success Metrics

- Tạo đơn < 30s (5 thao tác).
- Dashboard load < 2s.
- Lãi/lỗ chênh ≤ 0₫ vs tính tay (snapshot cost_price).
- Backup restore test pass hàng tháng.
- 0 hóa đơn bị edit/xóa sau phát hành.

## 10. Next Steps

1. Approve design này.
2. (Optional) `/ck:plan` để tạo implementation plan chi tiết theo phases P0-P3.
3. Lovable prompt hoàn chỉnh (sẽ cung cấp sau khi approve).

## 11. Unresolved Questions

- Hóa đơn: chỉ nội bộ hay cần hóa đơn điện tử thuế (e-invoice) cho cơ quan thuế? (MVP: nội bộ.)
- Cần xuất Excel báo cáo hay chỉ xem app + PDF? (MVP: PDF.)
- Nhiều chi nhánh/kho sau này? (MVP: 1 kho.)
- Thanh toán: chỉ tiền mặt/ck hay cần quẹt thẻ/QR? (MVP: tiền mặt/ck.)
