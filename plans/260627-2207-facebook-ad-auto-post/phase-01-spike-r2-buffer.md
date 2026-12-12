# Phase 01 — Spike R2→Buffer (DE-RISK GATE)

## Context

- Predict Critical #5: R2 public URL Buffer không fetch được → toàn feature gãy.
- Design: `plans/reports/brainstormer-260627-2124-facebook-ad-auto-post.md`
- Buffer research §4 (createPost assets.images[].url): `plans/reports/researcher-260627-2135-buffer-graphql-api-research.md`

## Overview

- Priority: P0 (gate). Status: pending. Effort: 2h.
- Verify Buffer `createPost` chấp nhận ảnh từ R2 public URL TRƯỚC khi build UI/backend đầy đủ. Nếu fail → dừng plan, đổi host.

## Key insights

- Buffer KHÔNG upload ảnh, chỉ nhận `assets.images[].url` (public, Buffer server-side fetch).
- R2 cần public access: r2.dev subdomain HOẶC custom domain. Private bucket → Buffer 404.
- Spike dùng 1 ảnh mẫu cố định, KHÔNG cần Gemini (chỉ test R2→Buffer).

## Requirements

- R2 bucket public (dev). 1 ảnh mẫu upload được.
- Buffer PAT + 1 channel (FB Page test). Buffer `createPost` trả `PostActionSuccess` với asset `source`/`thumbnail` khớp ảnh.
- **Lưu ý**: `mode: shareNow` sẽ ĐĂNG THẬT lên FB. Dùng FB Page test HOẶC chấp nhận 1 post test. Hoặc spike chỉ verify mutation KHÔNG reject URL (dù post lên page test).

## Architecture

```
scripts/spike-r2-buffer.ts (tsx standalone):
  1. load env (dotenv hoặc process.env khi chạy qua bun/tsx)
  2. S3Client(endpoint: R2) → PutObject(ảnh mẫu) → url = R2_PUBLIC_BASE_URL/key
  3. graphql-request Buffer createPost(channelId, text, assets.images[{url, thumbnailUrl:url, metadata:{altText}}], mode:shareNow)
  4. log result: PostActionSuccess.post.id | MutationError.message
```

## Related code files

- **Create**: `scripts/spike-r2-buffer.ts` (xoá sau khi pass, hoặc giữ làm reference).
- **Read**: `.env` (R2*\* + BUFFER*\*), sample image `public/` hoặc generate 1 png.

## Implementation steps

1. Setup R2: tạo bucket → enable public (r2.dev) → ghi `R2_PUBLIC_BASE_URL` → tạo R2 API token (Access Key + Secret). Đổ vào `.env`.
2. Setup Buffer: tạo account → connect FB Page test → Settings/API generate PAT → query `channels` lấy `channelId` FB. Đổ `BUFFER_API_KEY`, `BUFFER_CHANNEL_ID` vào `.env`.
3. Viết `scripts/spike-r2-buffer.ts`:
   - Đọc 1 ảnh mẫu thành base64/buffer.
   - Upload R2 (`@aws-sdk/client-s3`, `region: "auto"`, `endpoint: https://<account>.r2.cloudflarestorage.com`).
   - In ra public URL → `curl -I` verify 200 + content-type image.
   - Gọi Buffer `createPost` (graphql-request, Bearer).
   - In kết quả union (`PostActionSuccess` | `MutationError` | `LimitReachedError`).
4. Run `bun run scripts/spike-r2-buffer.ts` (hoặc `bunx tsx`).
5. Verify trên FB Page test: ảnh hiện đúng.

## Todo list

- [ ] R2 bucket + public + credentials
- [ ] Buffer account + FB Page test + PAT + channelId
- [ ] scripts/spike-r2-buffer.ts
- [ ] curl verify R2 URL 200 image
- [ ] Buffer createPost success
- [ ] Ảnh hiện trên FB Page test

## Success criteria (GATE)

- R2 public URL trả 200 + content-type image khi `curl`.
- Buffer `createPost` trả `PostActionSuccess` (không `Invalid image URL` / `MutationError`).
- Ảnh hiển thị đúng trên FB Page test.
- → **PASS**: tiếp Phase 02. **FAIL**: đổi host (imgbb free API 1-call, hoặc Cloudinary), re-spike.

## Risk assessment

| Risk                           | Severity | Mitigation                         |
| ------------------------------ | -------- | ---------------------------------- |
| R2 bucket private → Buffer 404 | High     | Enable public r2.dev/custom domain |
| Buffer free plan limit         | Med      | Dùng page test, xoá post sau spike |
| Đăng nhầm page production      | Med      | Page test riêng                    |

## Security

- R2 Secret + Buffer PAT chỉ trong `.env` (KHÔNG commit). Script không log secret.
- Spike script xoá hoặc gitignore sau khi pass.

## Next steps

- PASS → Phase 02 (env + deps chính thức).
- FAIL → brainstorm đổi host.
