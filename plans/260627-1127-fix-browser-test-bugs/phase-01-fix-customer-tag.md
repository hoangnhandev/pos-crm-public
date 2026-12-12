# Phase 01 — Fix BUG-1: Tag khách hàng không persist

**Priority:** HIGH | **Status:** completed | **Risk:** CAO (DB migration) | **Completed:** 2026-06-27

## Overview

Thêm field `tag` (Prisma enum) vào Customer + wire qua toàn stack để tag VIP/Thường/Khách lẻ được lưu và hiển thị đúng.

## Key insights

- App dùng Prisma enum SCREAMING (OrderStatus/PaymentStatus) → `CustomerTag { VIP THUONG LE }`.
- Client dùng lowercase ("vip"/"thuong"/"le") → cần map ở server boundary (toCustomerDTO + create/update).
- Existing rows (Customer#1) → default THUONG.
- `khach-hang.tsx` đã có `type CustomerTag = "vip"|"thuong"|"le"`, TAG_LABEL, form Select, TAG_FILTERS — chỉ thiếu wiring.

## Requirements

- Chọn Tag khi tạo/sửa khách → lưu DB → hiển thị đúng ở list + summary + filter.
- Default tag = "thuong".
- Backward-compatible: KH hiện có → THUONG.

## Related code files

**Modify:**

- `prisma/schema.prisma` — thêm enum + field
- `src/lib/types.ts` — CustomerDTO += tag; customerInputSchema += tag
- `src/server/customer-service.server.ts` — toCustomerDTO map enum→lowercase
- `src/lib/customers.functions.ts` — create/update save tag
- `src/routes/khach-hang.tsx` — dtoToView đọc tag; submit truyền tag

**Create:**

- `prisma/migrations/<ts>_add_customer_tag/migration.sql` (qua db:migrate:dev)

## Implementation steps

1. **schema.prisma**: thêm
   ```prisma
   enum CustomerTag { VIP THUONG LE }
   ```
   vào `model Customer`: `tag CustomerTag @default(THUONG)`
2. **Migration**: `bun run db:migrate:dev --name add_customer_tag` (DB container đang chạy). Verify migration.sql có `CREATE TYPE` + `ALTER TABLE "Customer" ADD COLUMN`.
3. **types.ts**:
   - `CustomerDTO` += `tag: "vip" | "thuong" | "le"`
   - `customerInputSchema` += `tag: z.enum(["vip","thuong","le"]).default("thuong")`
   - (`customerUpdateSchema` = input.partial()+id → tự nhận tag optional)
4. **customer-service.server.ts** `toCustomerDTO`: += `tag: row.tag.toLowerCase() as "vip"|"thuong"|"le"`
5. **customers.functions.ts**:
   - `createCustomer` data += `tag: (data.tag ?? "thuong").toUpperCase()`
   - `updateCustomer` += `...(patch.tag !== undefined && { tag: patch.tag.toUpperCase() })`
6. **khach-hang.tsx**:
   - `dtoToView` line 126: thay `tag: /^khách lẻ/i...` → `tag: c.tag`
   - `onSubmit` signature (line 486) += `tag: "vip"|"thuong"|"le"`
   - `submit()` (line 527): payload += `tag: form.tag`

## Todo

- [x] Thêm enum + field schema
- [x] Chạy migration, verify SQL
- [x] types.ts: DTO + schema
- [x] customer-service toCustomerDTO
- [x] customers.functions create/update
- [x] khach-hang: dtoToView + submit
- [x] Compile check (tsc)

## Success criteria

- `bun run build` không lỗi type.
- Tạo KH chọn VIP → DB `Customer.tag='VIP'`, list hiển thị VIP, summary "Khách VIP"=1.
- Edit KH sang "Khách lẻ" → DB `tag='LE'`, filter "Khách lẻ" hiện KH đó.
- KH cũ (Customer#1) → tag THUONG (default migration).

## Risk assessment

- **Migration fail**: DB container phải chạy (đang OK). Nếu migrate lỗi → rollback migration, sửa schema, chạy lại.
- **Type mismatch** enum SCREAMING vs lowercase: map kỹ ở server boundary, test từng path.
- **Zod enum vs Prisma enum**: zod dùng lowercase ["vip"...], prisma dùng SCREAMING — map ở functions.ts.

## Security

- tag validate qua zod enum (chỉ 3 giá trị) → không injection.
- create/update vẫn qua getCurrentUser() auth (default-deny).

## Next steps

- Phase 02 (P&L refresh) — độc lập, làm song song.
- Phase 03 re-test sau khi cả 2 xong.

**Completion note (2026-06-27):** Done. Schema enum+field added, migration created & applied, full-stack wired (DTO/schema/service/functions/UI). Compile PASS. Browser verified: create VIP→DB VIP + summary count=1; edit→LE; backward compat KH cũ=THUONG.
