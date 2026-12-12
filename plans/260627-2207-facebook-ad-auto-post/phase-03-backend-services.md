# Phase 03 — Backend Services + Server Fns

## Context

- Phase 02 done (deps + env). Standards `docs/code-standards.md`: server-only import trong `.server.ts`; `createServerFn` trong `*.functions.ts`; import server-only **trong handler body**, KHÔNG builder chain; return `JsonValue`; `requireAdmin()` đầu handler.
- Buffer research: `plans/reports/researcher-260627-2135-buffer-graphql-api-research.md`

## Overview

- Priority: P1. Status: pending. Effort: 8h.
- 3 service server-only (gemini, r2, buffer) + 3 server fn (requireAdmin). Error message per-step.

## Key insights

- TanStack strip handler body khỏi client RPC stub → import `@/server/*` an toàn **trong handler body**. KHÔNG `.middleware([serverImport])`.
- Buffer `createPost` mode: `shareNow` (now) | `customScheduled` + `dueAt` (schedule). `schedulingType: automatic`.
- Buffer return union → parse `PostActionSuccess` vs `MutationError`/`LimitReachedError`.
- Gemini output: detect `output.type === 'image'`; nếu chỉ có text → safety refuse → throw rõ.

## Requirements

- `generateAdImage({productB64, productMime, templateB64, templateMime, prompt})` → `{ imageB64, imageMime }`.
- `uploadR2(b64, mime)` → `{ key, url }`. Key = uuid (không đoán được).
- `bufferCreatePost({channelId, text, imageUrl, altText, mode, dueAt?})` → `{ postId, dueAt } | { error }`.
- 3 server fn expose lên client, `requireAdmin()`, validator zod, try/catch, throw Error có `statusCode`.

## Architecture

```
src/server/r2.service.server.ts        uploadImage(b64,mime)→{key,url}
src/server/gemini-service.server.ts    generateAdImage(...)→{b64,mime}
src/server/buffer-service.server.ts    getChannels()→ChannelDTO[]; createPost(...)→result
src/lib/marketing.functions.ts         listBufferChannels|generateAdImage|publishAdPost (requireAdmin)
src/lib/types.ts                       +ChannelDTO, +AdImageDTO, +PublishResult (JsonValue)
```

## Related code files

- **Create**: `src/server/r2.service.server.ts`, `src/server/gemini-service.server.ts`, `src/server/buffer-service.server.ts`, `src/lib/marketing.functions.ts`.
- **Edit**: `src/lib/types.ts` (+DTOs).
- **Read**: `src/lib/products.functions.ts` (pattern), `src/server/auth-service.server.ts` (requireAdmin), `src/server/audit-service.server.ts` (logAudit).

## Implementation steps

1. **types.ts**: thêm `ChannelDTO { id, name, service }`, `AdImageDTO { imageB64, imageMime }`, `PublishResult { ok:true, postId, dueAt? } | { ok:false, step, message }` (JsonValue, discriminated union).
2. **r2.service.server.ts**:
   - `S3Client({ region:"auto", endpoint: \`https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com\`, credentials:{accessKeyId,secretAccessKey} })`.
   - `uploadImage(b64, mime)`: key=`crypto.randomUUID().${ext}`; `PutObject({ Bucket, Key, Body:Buffer.from(b64,'base64'), ContentType:mime })`; return `{ key, url: \`${R2_PUBLIC_BASE_URL}/${key}\` }`.
   - <80 dòng.
3. **gemini-service.server.ts**:
   - `GoogleGenAI({ apiKey: GEMINI_API_KEY })`.
   - `generateAdImage`: `ai.interactions.create({ model:'gemini-2.5-flash-image', response_modalities:['image'], input:[ {type:'text',text:prompt}, {type:'image',data:productB64,mime_type:productMime}, {type:'image',data:templateB64,mime_type:templateMime} ] })`.
   - Tìm `output.type==='image'` → `{b64:output.data, mime:output.mime_type}`. Không có → throw Error("AI không tạo được ảnh (có thể do safety filter) — đổi prompt").
   - <80 dòng.
4. **buffer-service.server.ts**:
   - `GraphQLClient('https://api.buffer.com', { headers:{ Authorization:\`Bearer ${BUFFER_API_KEY}\` } })`.
   - `getChannels()`: query `account { organizations { id } }` → `channels(input:{organizationId}) { id name service }` → filter `service==='facebook'`.
   - `createPost({channelId,text,imageUrl,altText,mode,dueAt})`: mutation `createPost(input:{ channelId, text, schedulingType:"automatic", mode, dueAt, assets:{ images:[{ url:imageUrl, thumbnailUrl:imageUrl, metadata:{ altText } }] } }) { ...on PostActionSuccess { post { id dueAt } } ...on MutationError { message } }`. Parse union.
   - <120 dòng.
5. **marketing.functions.ts** (3 fn, tất cả `requireAdmin()` đầu handler):
   - `listBufferChannels` = `createServerFn({method:'GET'}).handler(...)` → `buffer.getChannels()`.
   - `generateAdImage` = `.validator(z.object({productB64:z.string(),productMime:z.string(),templateB64:z.string(),templateMime:z.string(),prompt:z.string().min(1).max(2000)})).handler(...)` → `gemini.generateAdImage(data)`.
   - `publishAdPost` = `.validator(z.object({imageB64,imageMime,caption:z.string().min(1).max(5000),channelId:z.string(),altText:z.string().max(300),mode:z.enum(['shareNow','customScheduled']),dueAt:z.string().datetime().optional()})).handler(...)`:
     - try: `r2.uploadImage` → `buffer.createPost` → `logAudit({action:'buffer_publish', ...})` → return `{ok:true,postId,dueAt}`.
     - catch per-step: R2 fail → `{ok:false,step:'r2',message}`; Buffer fail → `{ok:false,step:'buffer',message}`. KHÔNG log secret.
   - <150 dòng.
6. Typecheck: `bunx tsc --noEmit`.

## Todo list

- [ ] types.ts DTOs
- [ ] r2.service.server.ts
- [ ] gemini-service.server.ts
- [ ] buffer-service.server.ts
- [ ] marketing.functions.ts (3 fn)
- [ ] logAudit publish
- [ ] tsc --noEmit exit 0

## Success criteria

- 3 service file <200 dòng mỗi file, server-only (`.server.ts`).
- 3 server fn `requireAdmin()`, validator zod, return JsonValue.
- Error per-step (R2 vs Buffer vs Gemini) phân biệt được.
- `bunx tsc --noEmit` exit 0.

## Risk assessment

| Risk                                 | Severity | Mitigation                                                 |
| ------------------------------------ | -------- | ---------------------------------------------------------- |
| Gemini safety refuse (text thay ảnh) | High     | Detect thiếu image part → throw rõ                         |
| Buffer union parse sai               | Med      | Parse đủ PostActionSuccess/MutationError/LimitReachedError |
| Sync ~20-30s                         | Med      | Server fn OK trong 60s; UI loading ở Phase 04              |
| Secret leak qua error message        | Med      | Sanitize message, KHÔNG include key/Authorization          |

## Security

- Mọi fn `requireAdmin()` (default-deny). STAFF chặn.
- Validator zod chặn input (size/length qua max). Base64 size cap server: validate `imageB64.length` < ~11M (~8MB ảnh).
- `logAudit()` action `buffer_publish` ( KHÔNG log image base64, chỉ log channelId + mode + success/fail).

## Next steps

- → Phase 04 (frontend page + navbar).
