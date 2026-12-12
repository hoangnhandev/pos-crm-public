# Phase 03 — DRY Service + Telegram (extract generateAndPublishAd, refactor publishAdPost, telegram-service)

## Context Links

- Spec: `plans/reports/brainstorm-260628-auto-daily-post.md` §3 Pipeline DRY, §6 Telegram
- Current pipeline: `src/lib/marketing.functions.ts:44-85` (publishAdPost: R2→Buffer + sanitize)
- Services: `src/server/buffer-service.server.ts` (createPost), `src/server/r2.service.server.ts` (uploadImage), `src/server/gemini-service.server.ts` (generateAdImage), `src/server/llm-service.server.ts` (generateCaption)
- Scenarios CRITICAL: #49 (sanitize secret leak Telegram)
- Product image fetch: `src/lib/products.functions.ts` `getProductAdImage` (R2 nội bộ → base64)

## Overview

- **Priority:** P2
- **Status:** pending
- **Effort:** 3h
- Extract `generateAndPublishAd` service dùng chung (manual + auto). Refactor `publishAdPost` gọi nó. Thêm `telegram-service` notify. Export `sanitize` chung.

## Key Insights

- **DRY**: hiện `publishAdPost` chứa R2+Buffer+sanitize inline. Extract ra service nhận `{channelId, productId, prompt}` (auto dùng productId, manual dùng imageB64 đã preview). **Khác input**: manual có `imageB64` preview sẵn (đã duyệt); auto gen mới từ productId+prompt.
  - **Chốt service signature** dùng `productId` (auto path) + optional `imageB64/mime` (manual path override). Nếu `imageB64` có → skip Gemini gen, dùng luôn; nếu không → fetch product image R2 → Gemini gen.
- **Caption gen mới mỗi lần** (auto) — gọi `generateCaption` (LLM) luôn; manual có thể pass caption đã gen OR re-gen. **Chốt: service luôn re-gen caption từ productId** (đảm bảo tươi, DRY). Manual form sẽ KHÔNG dùng service nếu đã gen caption riêng → giữ `publishAdPost` manual path như cũ cho caption (DRY ở R2+Buffer portion). **Refine: service tách 2 fn:**
  - `publishAdToBuffer({channelId, imageUrl, caption, altText, mode, dueAt})` — R2-skip (đã có url) → Buffer only (cho manual đã upload preview).
  - `generateAndPublishAd({channelId, productId, prompt})` — full pipeline: fetch product R2 → Gemini gen ảnh → upload R2 (ads prefix) → gen caption LLM → publishAdToBuffer. (auto path).
  - → `publishAdPost` manual refactor: upload preview b64 → publishAdToBuffer. DRY ở Buffer portion.
- **Sanitize export chung**: hiện `sanitize` private trong marketing.functions. Move ra `src/server/sanitize-error.server.ts` (dùng cho Telegram + Run.error + manual).
- **Telegram**: `fetch sendMessage`, best-effort (KHÔNG block post nếu fail). Env `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` optional — nếu thiếu, log warn + skip notify (KHÔNG crash tick).
- **Telegram bot chưa tạo** = deploy blocker (unresolved #1). Phase này code với env optional; mock test nếu thiếu.

## Requirements

### FR

- `src/server/auto-post-service.server.ts` export `generateAndPublishAd({channelId, productId, prompt})` → `{ok, postId?, imageUrl?, error?, step?}`.
- Refactor `publishAdPost` (marketing.functions) dùng shared Buffer portion (KHÔNG break existing UI).
- `src/server/telegram-service.server.ts` export `sendTelegramMessage(text)` (best-effort, sanitize, cap 4096).
- `src/server/sanitize-error.server.ts` export `sanitizeError(e, ctx)` (reuse regex marketing + test regex).

### NFR

- Service <200 dòng/file.
- Telegram timeout 10s (KHÔNG treo tick).
- Sanitize test: `Bearer xxx`, `key=xxx`, `token:xxx`, `secret=xxx` → `***`.

## Interfaces

### Consumes

- `getProductAdImage(productId)` từ `src/lib/products.functions.ts` (fetch R2 nội bộ → base64).
- `uploadImage(b64, mime, prefix)` `src/server/r2.service.server.ts`.
- `generateAdImage(args)` `src/server/gemini-service.server.ts`.
- `generateCaption(args)` `src/server/llm-service.server.ts`.
- `createPost(args)` `src/server/buffer-service.server.ts`.
- Env: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.

### Produces

- `src/server/sanitize-error.server.ts`:
  ```ts
  export function sanitizeError(e: unknown, ctx: string): string; // ${ctx} thất bại: <masked>.slice(0,300)
  ```
- `src/server/auto-post-service.server.ts`:
  ```ts
  type PublishArgs = {
    channelId: string;
    imageUrl: string;
    caption: string;
    altText?: string;
    mode: "shareNow" | "customScheduled";
    dueAt?: string;
  };
  export async function publishAdToBuffer(
    a: PublishArgs,
  ): Promise<
    { ok: true; postId: string; dueAt?: string } | { ok: false; step: "buffer"; message: string }
  >;
  type GenerateArgs = { channelId: string; productId: number; prompt: string };
  export async function generateAndPublishAd(
    a: GenerateArgs,
  ): Promise<
    | { ok: true; postId: string; imageUrl: string }
    | { ok: false; step: "gemini" | "r2" | "caption" | "buffer"; message: string }
  >;
  ```
- `src/server/telegram-service.server.ts`:
  ```ts
  export async function sendTelegramMessage(
    text: string,
  ): Promise<{ ok: boolean; reason?: string }>;
  export function isTelegramConfigured(): boolean; // check env presence
  ```

```ts
// Pseudocode: generateAndPublishAd (auto path)
export async function generateAndPublishAd({ channelId, productId, prompt }) {
  // 1) fetch product image (R2 internal → b64)
  let imgB64: string, mime: string;
  try {
    ({ b64: imgB64, mime } = await getProductAdImageBase(productId));
  } catch (e) {
    return { ok: false, step: "r2", message: sanitizeError(e, "Lấy ảnh SP") };
  }
  // 2) Gemini gen ad image
  let gen;
  try {
    gen = await generateAdImage({ prompt, productImageB64: imgB64, productImageMime: mime });
  } catch (e) {
    return { ok: false, step: "gemini", message: sanitizeError(e, "Gemini gen ảnh") };
  }
  // 3) upload R2 (ads prefix)
  let url;
  try {
    url = (await uploadImage(gen.b64, gen.mime, "ads")).url;
  } catch (e) {
    return { ok: false, step: "r2", message: sanitizeError(e, "Upload ảnh") };
  }
  // 4) caption LLM
  let cap;
  try {
    cap = await generateCaption({ imageUrl: url, productName: gen.productName, prompt });
  } catch (e) {
    return { ok: false, step: "caption", message: sanitizeError(e, "Sinh caption") };
  }
  // 5) Buffer publish
  const pub = await publishAdToBuffer({
    channelId,
    imageUrl: url,
    caption: cap.text,
    altText: cap.altText,
    mode: "shareNow",
  });
  return pub.ok ? { ok: true, postId: pub.postId, imageUrl: url } : pub;
}
```

```ts
// Pseudocode: telegram send (best-effort, sanitize)
export async function sendTelegramMessage(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN,
    chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { ok: false, reason: "not-configured" };
  const safe = sanitizeForTelegram(text).slice(0, 4096);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: safe }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, reason: `telegram-${res.status}` };
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: "network" };
  }
}
function sanitizeForTelegram(text: string): string {
  return text.replace(
    /(Bearer|key|token|secret|password|api[-_]?key)\s*[:=]?\s*[^\s,]+/gi,
    "$1=***",
  );
}
```

```ts
// Pseudocode: sanitizeError (shared, replace marketing private fn)
const SECRET_RE = /(Bearer|key|token|secret|password|api[-_]?key)\s*[:=]?\s*[^\s,]+/gi;
export function sanitizeError(e: unknown, ctx: string): string {
  const m = e instanceof Error ? e.message : String(e);
  return `${ctx} thất bại: ${m.replace(SECRET_RE, "$1=***").slice(0, 300)}`;
}
```

## Related Code Files

- **Create:** `src/server/sanitize-error.server.ts`, `src/server/auto-post-service.server.ts`, `src/server/telegram-service.server.ts`
- **Modify:** `src/lib/marketing.functions.ts` (refactor `publishAdPost` dùng `publishAdToBuffer` + import `sanitizeError`; xóa private `sanitize`), `src/lib/types.ts` (+`GenerateAndPublishResult` type nếu cần)
- **Delete:** none

## Implementation Steps

1. Tạo `src/server/sanitize-error.server.ts` (pseudocode trên) — export `sanitizeError` + `SECRET_RE` (export regex cho test).
2. Tạo `src/server/auto-post-service.server.ts`:
   - `publishAdToBuffer(args)` — wrap `createPost` try/catch return union (refactor từ marketing.functions:55-79).
   - `generateAndPublishAd(args)` — pipeline 5 bước (pseudocode trên). Cần helper `getProductAdImageBase(productId)` — check `products.functions.ts` có sẵn hay phải extract; nếu private thì expose qua `products.server.ts` HOẶC duplicate nhỏ (KISS — fetch R2 nội bộ ít code).
3. Refactor `src/lib/marketing.functions.ts` `publishAdPost`:
   - Upload R2 inline (như cũ) → gọi `publishAdToBuffer({channelId, imageUrl:url, caption, altText, mode, dueAt})`.
   - Xóa private `sanitize`, import `sanitizeError`.
   - Audit log giữ nguyên.
4. Tạo `src/server/telegram-service.server.ts` (pseudocode trên) — `sendTelegramMessage` + `isTelegramConfigured` + `sanitizeForTelegram` (private).
5. `.env.example` + `.env` thêm `TELEGRAM_BOT_TOKEN=`, `TELEGRAM_CHAT_ID=` (comment "chưa có = Telegram skip, KHÔNG crash").
6. Verify manual `/dang-bai` publish vẫn hoạt động (regression).

## Todo List

- [ ] sanitize-error.server.ts (shared)
- [ ] auto-post-service.server.ts (publishAdToBuffer + generateAndPublishAd)
- [ ] Refactor marketing.functions publishAdPost
- [ ] telegram-service.server.ts
- [ ] .env.example +TELEGRAM\_\*
- [ ] Regression manual publish OK

## Success Criteria

- Manual `/dang-bai` publish → post lên Buffer OK (KHÔNG regression).
- `generateAndPublishAd({channelId, productId, prompt})` với SP có ảnh → trả `{ok:true, postId, imageUrl}`.
- SP không ảnh / Gemini fail → `{ok:false, step, message}` (sanitize, no secret).
- `sendTelegramMessage("test Bearer abc123")` → msg Telegram nhận "test Bearer=\*\*\*" (HOẶC skip nếu env thiếu, log warn).
- `bunx tsc --noEmit` exit 0.

## Risk Assessment

| Risk                                     | Sev                     | Mitigation                                                                           |
| ---------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------ |
| Telegram bot chưa tạo                    | Medium (deploy blocker) | Env optional, code skip+log; blocker chỉ khi deploy thật.                            |
| getProductAdImage base64 logic duplicate | Low                     | Extract ra `products.server.ts` shared helper.                                       |
| Refactor break manual publish            | High                    | Regression test bắt buộc bước 6.                                                     |
| Gemini re-gen mỗi fire chậm (5-15s)      | Medium                  | Tick async fire-and-forget OK; advisory lock short txn (phase 04 tách txn pipeline). |

## Security Considerations

- `sanitizeError` regex phải cover `Bearer|key|token|secret|password|api[-_]?key` (scenario #49 CRITICAL) — unit test phase 06.
- Telegram msg KHÔNG chứa raw `BUFFER_API_KEY`/`GEMINI_API_KEY` — luôn qua sanitize.
- `TELEGRAM_BOT_TOKEN` env only, KHÔNG log.
- `chat_id` từ env (KHÔNG user-input — scenario locked).

## Next Steps

- Phase 04 dùng `generateAndPublishAd` + `sendTelegramMessage` trong tick logic.
