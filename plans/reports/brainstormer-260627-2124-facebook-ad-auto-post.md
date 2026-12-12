# Brainstorm: Facebook AI Ad Generator + Queue

**Date:** 2026-06-27 · **Status:** DESIGN AGREED (pending impl plan) · **Verdict:** GO

## Problem

Tính năng tạo ảnh quảng cáo sản phẩm bằng AI (Nano Banana / Gemini) + apply template mẫu, rồi đăng/auto-đăng lên Facebook Page qua Buffer. Thêm item navbar + trang mới trong NoelFoods CRM (TanStack Start + React 19 + Prisma/Postgres).

## Decisions (locked)

| Yếu tố      | Chọn                                                                     |
| ----------- | ------------------------------------------------------------------------ |
| AI model    | Google Gemini `gemini-2.5-flash-image` (Nano Banana) qua `@google/genai` |
| Kênh đăng   | Buffer GraphQL API (`https://api.buffer.com`, PAT Bearer)                |
| Image host  | Cloudflare R2 (S3-compatible, `@aws-sdk/client-s3`)                      |
| Queue       | Prisma/Postgres — bảng `AdPost` (DB-queue, KHÔNG dùng Buffer queue)      |
| Flush       | Manual (nút Đăng) + Cron có per-post `scheduledAt`                       |
| Buffer mode | Luôn `shareNow` lúc publish (queue sống trong DB mình)                   |
| Auth        | `requireAdmin()` (single-admin CRM)                                      |

## Key honest findings

1. **Buffer KHÔNG upload ảnh** — chỉ nhận `assets.images[].url` (URL công khai). Gemini chỉ trả base64 → **bắt buộc host ảnh** → chọn R2.
2. **Buffer không có mode "draft" trên API** (chỉ shareNow/addToQueue/customScheduled…) → user chọn DB-queue riêng để kiểm soát hoàn toàn + né giới hạn free plan (Buffer chỉ thấy post lúc publish).
3. Cron + DB flush cần chống double-post → atomic `queued→sending` (FOR UPDATE).

## Architecture

```
Admin /dang-bai
  → upload ảnh SP + template + prompt + caption
  → generateAdImage (Gemini, multimodal in: text+2 ảnh, response_modalities:image) → base64
  → preview → chọn "Đăng ngay" | "Lưu queue(+scheduledAt?)"
  → upload R2 → public URL
  → tạo AdPost row (status=queued)
     - Đăng ngay → flush row ngay (Buffer shareNow) → sent
     - Queue     → đợi Manual nút Đăng / Cron (scheduledAt due) → flush → sent
Flush: FOR UPDATE queued(due) → sending → Buffer createPost → sent|failed
```

## DB schema

```prisma
model AdPost {
  id           Int          @id @default(autoincrement())
  channelId    String
  caption      String
  imageKey     String
  imageUrl     String
  status       AdPostStatus @default(queued)
  scheduledAt  DateTime?
  bufferPostId String?
  errorMessage String?
  sentAt       DateTime?
  createdById  Int
  createdBy    User         @relation(fields: [createdById], references: [id])
  createdAt    DateTime     @default(now())
  updatedAt    DateTime     @updatedAt
  @@index([status, scheduledAt])
}
enum AdPostStatus { queued sending sent failed }
```

## Files

**New:** `prisma/schema.prisma`(+model/enum)+migration · `src/routes/dang-bai.tsx` · `src/components/marketing/ad-generator-form.tsx` · `src/components/marketing/ad-queue-table.tsx` · `src/lib/marketing.functions.ts` · `src/server/gemini-service.server.ts` · `src/server/r2.service.server.ts` · `src/server/buffer-service.server.ts` · `src/server/adpost-service.server.ts` · `scripts/flush-buffer-queue.ts`
**Edit:** `src/components/layout/app-shell.tsx` (+nav) · `.env.example` (+env)

## Env

`GEMINI_API_KEY` · `BUFFER_API_KEY` · `BUFFER_CHANNEL_ID` · `R2_ACCOUNT_ID` · `R2_ACCESS_KEY_ID` · `R2_SECRET_ACCESS_KEY` · `R2_BUCKET` · `R2_PUBLIC_BASE_URL`

## Deps

`@google/genai` · `graphql-request` + `graphql` · `@aws-sdk/client-s3`

## Risks

- Cron chồng → double-post → atomic status flip (FOR UPDATE).
- "Đăng ngay" ~20s → OK trong 60s nginx; UI loading rõ.
- Buffer reject R2 URL → public bucket/custom domain + log retry.
- Model id Gemini (preview id đổi) → verify lúc impl.
- Ảnh AI trên FB → note UI, gợi ý hashtag AI.

## Out of scope (YAGNI)

Template library · multi-channel batch · webhook trạng thái Buffer · analytics · edit ảnh sau gen.

## Unresolved questions

- Cron interval cụ thể (mỗi 5/15/30 min)? — quyết lúc impl.
- R2 public domain dùng r2.dev hay custom domain? — tùy setup user.
- Có log ảnh "Đăng ngay" vào DB (status=sent) hay fire-forget? — design hiện log luôn (audit rẻ).
