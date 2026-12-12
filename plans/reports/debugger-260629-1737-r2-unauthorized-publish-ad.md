# Debug: R2 Unauthorized — Publish Ad Fail (260629 17:37)

> ✅ **RESOLVED 2026-06-29 (commit `ee8d804`)**: Không regenerate S3 token (Cloudflare không mint qua REST). Thay vào đó chuyển `r2.service.server.ts` sang **native R2 API + Cloudflare API token** (`R2_API_TOKEN`, quyền R2 Write), gỡ `@aws-sdk/client-s3`. Verified native upload + public URL 200 + health 200. **Pending: user click-test "Đăng ngay" toàn flow.**

## Symptom

Trang Đăng bài → **"Đăng ngay lên Facebook"** → lỗi: `upload ảnh: Upload ảnh thất bại: Unauthorized`.
Gen ảnh (Gemini) OK; chỉ bước publish fail ở R2 upload.

## Root cause (DEFINITIVE — credential, KHÔNG phải code)

R2 API token hiện tại bị R2 reject ở lớp auth (401). Creds set + đúng format nhưng R2 không nhận → token bị revoke / sai / hết hiệu lực.

**Evidence** — probe chạy CÙNG creds prod (local SDK, ListBuckets + PutObject):

```
[env] acct=set keyId=set secret=set bucket=noelfoods-crm-ads
[LIST_ERR] Unauthorized - Unauthorized   # ListBuckets cũng 401 → auth layer (không phải quyền bucket=403)
[PUT_ERR]  Unauthorized - Unauthorized
```

- Bucket `noelfoods-crm-ads` **tồn tại** (Cloudflare API list: đúng 1 bucket, đúng tên).
- `R2_ACCOUNT_ID=1a9e2…` đúng account (Hnhan03112000@gmail.com).
- → Token R2 (R2_ACCESS_KEY_ID + R2_SECRET_ACCESS_KEY) không hợp lệ.

**Flow**: `publishAdPost` (`src/lib/marketing.functions.ts:47`) → `uploadImage` (`src/server/r2.service.server.ts:20`) → S3Client PutObject → R2 401. Code đúng, **không cần sửa code để fix bug**.

## Fix (PENDING — user action trên Cloudflare)

1. Cloudflare dashboard → **R2** → **Manage R2 API Tokens** → **Create API token**.
2. Permission **Object Read & Write** · bucket `noelfoods-crm-ads` · account hiện tại (`1a9e2…`).
3. Copy **Access Key ID + Secret Access Key** (secret hiện 1 lần).
4. `ssh dokku-noelfoods config:set noelfoods-crm R2_ACCESS_KEY_ID="<new>" R2_SECRET_ACCESS_KEY="<new>"` → auto-restart app.
5. Retry **Đăng ngay**.

> `r2.service.server.ts` tạo S3Client **lúc module-load** (dòng 6-16) → `config:set` (auto-restart) BẮT BUỘC sau khi đổi creds (giống cơ chế `buffer-service` comment đã warn).

## Optional follow-ups (chưa làm — session sau)

- **(a) Code — message rõ hơn khi R2 401.** Hiện `"Unauthorized"` mơ hồ. Lưu ý: lỗi đến qua `PublishResult.message` (`{ok:false, step:"r2", message:"Upload ảnh thất bại: Unauthorized"}`) **KHÔNG qua throw** → `describeServerFnError` (`src/lib/server-fn-error.ts`, chỉ cover client throw) **không** chạm. Cần normalize server-side: trong `r2.service.server.ts` catch, nếu msg upstream chứa "unauthorized" → trả message gợi ý "R2 token không hợp lệ — check Cloudflare R2 API token".
- **(b) Doc — runbook §5 env table thiếu** các marketing var: `R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_BASE_URL, BUFFER_API_KEY, GEMINI_API_KEY`. Bổ sung.

## Security note

Lần debug đầu mask sai sep (`:` vs `=`, Dokku config dùng `:`) → 5 key (R2 access/secret, BUFFER_API_KEY, GEMINI_API_KEY) hiện plaintext trong transcript session. R2 token đang rotate (bước fix trên). **Đánh giá rotate Buffer/Gemini key.**

## Files tham chiếu

- `src/server/r2.service.server.ts` — R2 upload (đúng)
- `src/lib/marketing.functions.ts:47` — publishAdPost, catch R2 → `step:"r2"`
- `src/lib/server-fn-error.ts` — client error normalize (KHÔNG cover server-returned PublishResult)

## Unresolved

- Chưa rõ **tại sao** token invalid (user revoke nhầm / Cloudflare xoá / expire) → user check Cloudflare R2 token list.
- (a) + (b) optional chưa implement.
