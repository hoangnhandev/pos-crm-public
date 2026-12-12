---
title: "Facebook AI Ad Generator — Implementation Plan"
description: "Tạo ảnh quảng cáo bằng Gemini (Nano Banana) + upload Cloudflare R2 + đăng/lên lịch Facebook Page qua Buffer native scheduling. TanStack Start server fns, KHÔNG DB/cron."
status: done
priority: P2
effort: 24h
branch: main
tags: [marketing, facebook, buffer, gemini, r2, ai-image, tanstack-start]
created: 2026-06-27
plan-dir: 260627-2207-facebook-ad-auto-post
blockedBy: []
blocks: []
---

# Facebook AI Ad Generator — Implementation Plan

## Overview

Feature tạo ảnh quảng cáo sản phẩm bằng Google Gemini (Nano Banana) → upload Cloudflare R2 → đăng/lên lịch Facebook Page qua Buffer API. **Hướng A: Buffer native scheduling** — không DB queue, không cron, không recovery. Single-admin CRM, `requireAdmin()` mọi fn.

## Context (read these first)

- Design: `plans/reports/brainstormer-260627-2124-facebook-ad-auto-post.md`
- Scenario: `plans/reports/scenario-260627-2124-facebook-ad-auto-post.md`
- Predict (verdict CAUTION → đã chọn A): `plans/reports/predict-260627-2124-facebook-ad-auto-post.md`
- Buffer research: `plans/reports/researcher-260627-2135-buffer-graphql-api-research.md`
- Code standards: `docs/code-standards.md`

## Decisions locked

- **AI**: Gemini `gemini-2.5-flash-image` (Nano Banana) qua `@google/genai`. Input multimodal: prompt text + 2 ảnh (base64). `response_modalities:['image']`.
- **Image host**: Cloudflare R2 (S3-compatible, `@aws-sdk/client-s3`). URL persistent.
- **Publish**: Buffer GraphQL `https://api.buffer.com` — `createPost` với `mode: shareNow` (đăng ngay) | `mode: customScheduled` + `dueAt` (lên lịch).
- **Storage**: KHÔNG DB. Fire-and-forget. Ảnh R2 persistent.
- **Auth**: `requireAdmin()` (admin-only, STAFF chặn).

## Data flow

```
Admin /dang-bai
 → upload ảnh SP + ảnh template (base64) + prompt + caption + mode(now/schedule)
 → generateAdImage [Gemini] → base64 output
 → preview → regenerate
 → publishAdPost:
     1. upload R2 → public URL
     2. Buffer createPost(mode, dueAt?, imageUrl, caption, altText)
 → toast success/fail
```

## Phases

| #   | Phase                            | Status  | Effort | File                                |
| --- | -------------------------------- | ------- | ------ | ----------------------------------- |
| 01  | Spike R2→Buffer (de-risk GATE)   | done ✅ | 2h     | phase-01-spike-r2-buffer.md         |
| 02  | Env + Deps + R2/Buffer setup     | done ✅ | 2h     | phase-02-env-deps-setup.md          |
| 03  | Backend services + server fns    | done ✅ | 8h     | phase-03-backend-services.md        |
| 04  | Frontend page + navbar item      | done ✅ | 8h     | phase-04-frontend-page-ui.md        |
| 05  | Integration test + polish + docs | done ✅ | 4h     | phase-05-integration-test-polish.md |

Order strict **01→05**. **Phase 01 là GATE**: nếu R2→Buffer fetch fail → dừng, xét lại host (imgbb/Cloudinary).

## Dependencies

- Cross-plan: **none** (feature additive; chỉ share `src/components/layout/app-shell.tsx` — additive NAV item).
- Phase 02 needs Phase 01 pass. Phase 03 needs 02. Phase 04 needs 03. Phase 05 needs 04.

## Key risks (from predict, mitigated trong phases)

| Risk                        | Phase mitigate                            |
| --------------------------- | ----------------------------------------- |
| R2 URL Buffer không fetch   | 01 spike (gate)                           |
| Sync request ~30s timeout   | 04 loading UI + timeout rộng; 05 verify   |
| Gemini safety refuse → text | 03 detect thiếu image part                |
| API key leak                | 02/03 `.server.ts` only, không log secret |
| Base64 lớn memory DoS       | 04 client size cap; 03 server cap         |

## Out of scope (YAGNI)

DB history · queue/cron · template library · multi-channel batch · webhook · analytics · edit ảnh sau gen · retry UI.

## Docs impact (Phase 05)

Update `docs/codebase-summary.md`, `docs/project-changelog.md`, `docs/system-architecture.md` (Phase 06-style entry cho marketing module).

## Validation

- `bunx tsc --noEmit` exit 0.
- `bun run build` → `.output/server/index.mjs`.
- E2e: gen + "Đăng ngay" → post hiện trên FB; gen + "Lên lịch" → hiện trong Buffer queue đúng `dueAt`.
