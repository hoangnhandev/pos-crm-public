# Phase 05 — Integration Test + Polish + Docs

## Context

- Phase 04 done (UI). Scenario risks: `plans/reports/scenario-260627-2124-facebook-ad-auto-post.md` (Critical/High).
- Testing standards `docs/code-standards.md`: typecheck + build + smoke.

## Overview

- Priority: P1. Status: pending. Effort: 4h.
- E2e verify 2 mode, error handling, timeout, docs update.

## Key insights

- Test trên FB Page test (không phải page prod) để tránh post rác.
- Gemini safety refuse / R2 fail / Buffer reject → verify UI báo đúng step.
- Docs impact: minor (thêm 1 module marketing).

## Requirements

- E2e "Đăng ngay": gen → preview → publish → ảnh hiện FB.
- E2e "Lên lịch": gen → preview → schedule → Buffer queue đúng dueAt (UTC).
- Error cases: Gemini refuse, R2 down, Buffer reject URL, key sai, size >cap.
- Timeout: tổng < 60s.
- Docs: codebase-summary + changelog + system-architecture entry.

## Architecture

N/A (test + polish).

## Related code files

- **Read/verify**: toàn `src/{routes,lib,server,components}/...marketing...`.
- **Edit docs**: `docs/codebase-summary.md`, `docs/project-changelog.md`, `docs/system-architecture.md`.
- **Cleanup**: xoá `scripts/spike-r2-buffer.ts` (Phase 01) hoặc gitignore.

## Implementation steps

1. **Build**: `bun run build` → `.output/server/index.mjs`. Smoke `node .output/server/index.mjs` → `curl /health` 200.
2. **E2e mode now**: login admin → /dang-bai → upload 2 ảnh + prompt + caption + mode "Đăng ngay" → Tạo ảnh (verify preview) → Đăng → toast success → check FB Page test có ảnh.
3. **E2e mode schedule**: mode "Lên lịch" + dueAt (5 phút sau) → Đăng → Buffer queue có post dueAt đúng (verify qua Buffer UI hoặc query `posts`).
4. **Error cases** (manual/giả lập):
   - Prompt rỗng → validate chặn.
   - File >8MB / sai MIME → chặn.
   - GEMINI_API_KEY sai → error rõ "kiểm tra API key".
   - Prompt trigger safety → "AI không tạo được ảnh — đổi prompt".
   - BUFFER_API_KEY sai / channel sai → error step "buffer".
5. **Timeout**: đo tổng thời gian gen+publish (mục tiêu <60s). Nếu vượt → note, xét async (out of scope).
6. **Alt text**: default từ caption/prompt nếu để trống.
7. **Cleanup R2 orphan**: nếu Buffer fail sau R2 upload → ảnh orphan. Note (YAGNI: không auto-cleanup v1, document manual).
8. **Docs**:
   - `docs/codebase-summary.md`: thêm mục "Marketing Module (Facebook Ad Generator)" — list file mới.
   - `docs/project-changelog.md`: entry "feat(marketing): AI ad generator → R2 → Buffer Facebook".
   - `docs/system-architecture.md`: thêm external integrations (Gemini/R2/Buffer).
9. Commit (conventional `feat(marketing): ...`), KHÔNG ref AI.

## Todo list

- [ ] build + smoke /health 200
- [ ] E2e "Đăng ngay" → ảnh FB
- [ ] E2e "Lên lịch" → Buffer queue đúng dueAt
- [ ] error cases (validate/safety/key/size)
- [ ] timeout đo <60s
- [ ] alt text default
- [ ] docs (summary/changelog/architecture)
- [ ] cleanup spike script
- [ ] commit

## Success criteria

- 2 mode E2e pass trên FB Page test.
- Error cases báo đúng step, KHÔNG crash, KHÔNG leak secret.
- Build sạch, /health 200.
- Docs cập nhật 3 file.
- Commit gọn, conventional, không ref AI.

## Risk assessment

| Risk                                  | Severity | Mitigation                                            |
| ------------------------------------- | -------- | ----------------------------------------------------- |
| Schedule timezone lệch (post sai giờ) | High     | Verify dueAt lưu UTC, Buffer hiển thị đúng giờ HCM    |
| Buffer free plan limit khi test nhiều | Low      | Xoá post test sau verify                              |
| Timeout >60s trên mạng chậm           | Med      | Đo; note; async nếu tái diễn                          |
| Orphan R2 object khi fail             | Low      | Document manual cleanup; lifecycle rule R2 (optional) |

## Security

- Verify secret KHÔNG xuất hiện trong build output / error toast / audit log.
- Test STAFF bị chặn /dang-bai (fn throw 403).

## Next steps

- Ship. Deploy Dokku (ref `docs/deploy-runbook.md`), set env prod (GEMINI/BUFFER/R2).
- Optional follow-up (YAGNI sau): DB history, retry UI, multi-channel, template library.
