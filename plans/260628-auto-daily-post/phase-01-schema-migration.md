# Phase 01 — Schema Migration (AutoPostSchedule + AutoPostRun + enums)

## Context Links

- Spec: `plans/reports/brainstorm-260628-auto-daily-post.md` §1 DB schema
- Overview: `plans/260628-auto-daily-post/plan.md` (Global Constraints binding)
- Current Product model: `prisma/schema.prisma:106-127` (có `imageUrl`, `active`)
- AuditLog pattern: `prisma/schema.prisma:63-78`

## Overview

- **Priority:** P2
- **Status:** pending
- **Effort:** 2h
- Thêm 2 model + 2 enum + Product relation. Migration Prisma 7.

## Key Insights

- Enum `AutoPostRunStatus` PHẢI có **4 giá trị** `PENDING/SUCCESS/FAILED/SKIPPED` — PENDING cho orphan-safe pattern (scenario #12 CRITICAL).
- **`AutoPostRun.productId` nullable (`Int?`)** — SKIPPED khi hết SP ảnh KHÔNG có productId hợp lệ (phase 04 chốt). Relation `Product?` optional.
- `AutoPostRun.productId` KHÔNG cascade-delete (giữ history khi admin xóa schedule — scenario #21). Nhưng `scheduleId` cascade (xóa schedule → xóa Run của nó). Quyết: **giữ Run lịch sử** = KHÔNG cascade productId, chỉ `scheduleId` cascade.
  - Reconcile: brainstorm nói `onDelete:Cascade` cho scheduleId (OK, xóa schedule → xóa runs của schedule đó). Scenario #21 "giữ Run" áp dụng khi **xóa Product** → KHÔNG cascade productId. → `Product.relation` không đặt onDelete (default `RESTRICT` lỗi) → đặt `onDelete: NoAction` + app không cho xóa SP có Run, HOẶC cascade. **Chốt: `onDelete: Cascade` cho scheduleId; Product relation KHÔNG cascade (RESTRICT) — xóa SP có Run sẽ bị chặn (an toàn, admin phải void trước).** Phần này implementer note.
- Index dedup `[productId, createdAt]` + `[scheduleId, createdAt]` + Schedule `[active, nextDueAt]`.
- `times` JSON `String[]` HH:mm local (Asia/Ho_Chi_Minh), `daysOfWeek` `Int[]` 0=CN..6=T7.

## Requirements

### FR

- Tạo `enum AutoPostFrequency { DAILY WEEKLY }`.
- Tạo `enum AutoPostRunStatus { PENDING SUCCESS FAILED SKIPPED }`.
- Tạo `model AutoPostSchedule` per spec.
- Tạo `model AutoPostRun` per spec (BigInt id).
- Thêm `Product.runs AutoPostRun[]` relation.
- Chạy `prisma migrate dev --name add_auto_post` thành công, `prisma generate` OK.

### NFR

- Migration idempotent (migrate up only, không destructive).
- Schema pass `bunx prisma validate`.

## Interfaces

### Consumes

- `prisma/schema.prisma` hiện tại (Product, AuditLog, enum patterns).

### Produces

- Prisma types: `AutoPostSchedule`, `AutoPostRun`, `AutoPostFrequency`, `AutoPostRunStatus` (sau `prisma generate`).
- Migration file `prisma/migrations/<ts>_add_auto_post/migration.sql`.

```prisma
enum AutoPostFrequency { DAILY WEEKLY }
enum AutoPostRunStatus { PENDING SUCCESS FAILED SKIPPED }

model AutoPostSchedule {
  id         Int               @id @default(autoincrement())
  channelId  String
  prompt     String
  frequency  AutoPostFrequency
  daysOfWeek Int[]
  times      String[]
  active     Boolean           @default(true)
  nextDueAt  DateTime?
  lastRunAt  DateTime?
  createdBy  Int
  user       User              @relation(fields: [createdBy], references: [id])
  createdAt  DateTime          @default(now())
  runs       AutoPostRun[]
  @@index([active, nextDueAt])
}

model AutoPostRun {
  id         BigInt            @id @default(autoincrement())
  scheduleId Int
  schedule   AutoPostSchedule  @relation(fields: [scheduleId], references: [id], onDelete: Cascade)
  productId  Int?              // nullable cho SKIPPED (hết SP ảnh — phase 04)
  product    Product?          @relation(fields: [productId], references: [id])
  status     AutoPostRunStatus
  postId     String?
  imageUrl   String?
  error      String?
  createdAt  DateTime          @default(now())
  @@index([scheduleId, createdAt])
  @@index([productId, createdAt])
}
```

## Related Code Files

- **Modify:** `prisma/schema.prisma` (+enum +2 model +Product.relation +User.back-relation optional)
- **Create:** `prisma/migrations/<ts>_add_auto_post/migration.sql` (qua `prisma migrate dev`)
- **Delete:** none

## Implementation Steps

1. Đọc `prisma/schema.prisma` section Marketing/Phase 06 comment, thêm block `// ===== AUTO-POST (Phase 06.1) =====`.
2. Thêm 2 enum + 2 model (verbatim Interfaces block trên).
3. Thêm `runs AutoPostRun[]` vào `model Product` (sau `orderItems`).
4. (Optional) Thêm `autoPostSchedules AutoPostSchedule[]` vào `model User` nếu muốn FK type-safety; nếu KHÔNG cần relation 2-chieu thì bỏ `user User @relation(...)` khỏi Schedule — **chốt: giữ FK `createdBy Int` KHÔNG relation 2-chieu** (KISS, giảm coupling, audit pattern dùng `userId Int?` không bắt buộc relation). → Bỏ dòng `user` khỏi model + User back-relation.
5. Source `.env` rồi `bunx prisma migrate dev --name add_auto_post --create-only` (xem SQL) → apply.
6. `bunx prisma generate` → verify types sinh ra.
7. `bunx prisma validate`.

## Todo List

- [ ] Thêm enum + model vào schema.prisma
- [ ] Thêm Product.runs relation
- [ ] prisma migrate dev --name add_auto_post
- [ ] prisma generate + validate

## Success Criteria

- `bunx prisma validate` exit 0.
- Migration apply sạch trên DB dev.
- `import { AutoPostSchedule } from "@prisma/client"` resolve (tsc).

## Risk Assessment

| Risk                                                     | Sev    | Mitigation                                                             |
| -------------------------------------------------------- | ------ | ---------------------------------------------------------------------- |
| Migration fail trên prod (column `times Int[]` PG array) | Medium | Test trên dev trước; Postgres原生 hỗ trợ `Int[]` (Prisma map `_int4`). |
| Product relation circular                                | Low    | FK đơn chiều (chốt bước 4).                                            |

## Security Considerations

- `error String?` sẽ chứa sanitize msg (KHÔNG raw secret) — phase 03+04 enforce `sanitize()` trước khi ghi.
- `prompt` có thể chứa PII (scenario #46) — UI cảnh báo phase 05, KHÔNG block.

## Next Steps

- Phase 02 (cron infra) + 03 (DRY service) có thể bắt đầu song song khi migration apply xong.
