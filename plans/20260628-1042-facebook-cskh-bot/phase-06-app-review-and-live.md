# Phase 06 — App Review & Live Mode

## Context Links

- Overview: [plan.md](../plan.md)
- Design: `plans/reports/brainstormer-260628-1042-facebook-cskh-bot.md` §11 (App Review)
- FB platform: `plans/reports/researcher-260628-1016-facebook-messenger-bot.md` §2 (permissions + review), §3 (24h window), §9 (gotchas)
- Standards: `docs/code-standards.md` (Server Route public)

## Overview

- Priority: P1
- Status: pending
- Effort: 3h (code) + user time (screencast + submit + chờ review 1-3 ngày)
- Mô tả: Code privacy policy route public + data-deletion Server Route. Setup keep-alive cron. User quay screencast + submit App Review → Live Mode.

## Key Insights

- **App Review require**: `pages_messaging` + `pages_manage_metadata` Advanced Access. Review time 1-3 ngày (có thể kéo 1-3 tuần nếu cần Business Verification).
- **[R8-sec CRITICAL] Privacy story KHÔNG "no data stored"** — persist `Customer.facebookPsid` (PSID = pseudonymous PII theo FB/GDPR) + SĐT user-provided pair flow. **Khai báo Withly LLM = data processor** (nhận customer order data DTO để query intent, KHÔNG raw SĐT). App Review data handling trả "shared with LLM processor for query intent" KHÔNG "no sharing" (perjury nếu false). Story chính xác: "Phone used server-side only to resolve customer; never sent to LLM/external. Withly = data processor cho customer order data."
- **[R12-arch]** App Review còn require: Business Verification (MST NoelFoods), domain verified trong Business Manager, Privacy Policy + Terms of Service trên domain verified. Plan code 2 route nhưng KHÔNG đủ — user phải chuẩn bị MST + domain verify trước submit.
- Bot **ephemeral message** (no-store ring buffer) + **read-only** = story sạch cho phần "message data".
- **Privacy Policy URL** phải public HTTPS. Route `/chinh-sach-bao-mat` static VN.
- **Data Deletion URL** = Server Route POST `/facebook/data-deletion` parse `signed_request` (FB format) → return `{url, confirmation_code}`. Xóa `Customer.facebookPsid` (revoke pairing).
- `signed_request` FB = `HMAC-SHA256(base64url payload)` với APP_SECRET, format `<sig>.<payload>`.
- **[R3-sec] Admin revoke pairing** = `UPDATE Customer SET facebookPsid=NULL WHERE id=?` (note admin dùng psql/CRM UI MVP, KHÔNG build UI riêng). Audit log `bot.pair_revoked`.
- **Keep-alive cron** = warmup sau deploy + health monitor (KHÔNG phải "chống cold start" — Dokku always-on). Add Dokku healthcheck restart container nếu `/health` fail.
- Message Tags deprecated 10/02/2026 → KHÔNG rely, chỉ 24h window.

## Requirements

### Functional

- F1: Route public `/chinh-sach-bao-mat` render privacy policy VN (static content).
- F2: Server Route POST `/facebook/data-deletion` parse signed_request → return confirmation JSON.
- F3: Keep-alive cron hit `/health` mỗi 5 phút (cron server hoặc external uptime monitor).
- F4: Dokku nginx `x-buffering off` (giảm webhook buffer delay).
- F5: App Review checklist doc (user thao tác FB Dashboard).

### Non-functional

- Privacy policy route HTTPS public (Dokku + Let's Encrypt đã có). Data-deletion response <5s. File <200 dòng.

## Interfaces

**Consumes:**

- `src/bot/config.ts` (`botConfig.appSecret`) — verify signed_request.
- `src/routes/health.tsx` (đã có `/health`).

**Produces:**

- `src/routes/chinh-sach-bao-mat.tsx` — public route render privacy policy VN.
- `src/routes/facebook/data-deletion.ts` — Server Route POST handler.
- `src/server/fb-signed-request.server.ts` — `parseSignedRequest(sr, appSecret)`.
- `docs/bot-app-review-checklist.md` — user guide submit App Review.

## Architecture

### Privacy Policy route — [R8-sec] disclosure chính xác

```
GET /chinh-sach-bao-mat
  → render static VN markdown/JSX:
    - Thu thập: PSID (Page-Scoped ID, opaque FB identifier) + SĐT user-provided trong pair flow.
    - Mục đích: tra cứu đơn hàng/nợ CSKH (read-only).
    - Chia sẻ: [R8-sec] Withly LLM = data processor — nhận customer order data DTO
      (KHÔNG raw SĐT; phone server-side only resolve customerId). KHÔNG bán/chia sẻ third-party khác.
    - Lưu bao lâu: PSID persist đến khi khách yêu cầu xóa; SĐT KHÔNG lưu riêng (chỉ query CRM record);
      tin nhắn ephemeral (in-memory TTL, KHÔNG persist DB).
    - Quyền khách: yêu cầu xóa qua data-deletion callback hoặc liên hệ shop.
    - Liên hệ: admin SĐT/email.
```

### Data Deletion flow

```
POST /facebook/data-deletion
  body: { signed_request: "sig.payload" }  (form-urlencoded hoặc json)
  parsed = parseSignedRequest(signed_request, APP_SECRET)
  if !parsed.valid → 401
  user_id = parsed.user_id   // PSID cần xóa

  // Vì bot only persist Customer.facebookPsid → xóa trường đó
  await prisma.customer.updateMany({
    where: { facebookPsid: user_id },
    data: { facebookPsid: null }
  })
  logAudit({action:"bot.fb_data_deletion", entity:"Customer", entityId:user_id})

  // Return confirmation (FB format)
  return Response.json({
    url: `${APP_URL}/chinh-sach-bao-mat?deleted=${confirmation_code}`,
    confirmation_code
  })
```

### signed_request parse

```
parseSignedRequest(sr, appSecret):
  [sigB64, payloadB64] = sr.split(".")
  sig = base64urlDecode(sigB64)
  expected = HMAC-SHA256(appSecret, payloadB64)   // KHÔNG decode payload trước sign
  if !timingSafeEqual(sig, expected) → {valid:false}
  payload = JSON.parse(base64urlDecode(payloadB64))
  return {valid:true, user_id: payload.user_id, ...}
```

### Keep-alive

```
Crontab server (hoặc external uptime monitor như UptimeRobot):
  */5 * * * * curl -fsS https://withly-crm.example.com/health > /dev/null
```

## Related Code Files

### Modify

- (Dokku nginx config — lệnh `dokku nginx:set`, không file code)

### Create

- `src/routes/chinh-sach-bao-mat.tsx` — public privacy policy VN.
- `src/routes/facebook/data-deletion.ts` — Server Route POST.
- `src/server/fb-signed-request.server.ts` — parseSignedRequest.
- `docs/bot-app-review-checklist.md` — user submit guide.
- (cron: external, không file repo)

### Delete

- (không)

## Implementation Steps

1. **fb-signed-request.server.ts**: implement `parseSignedRequest` per Architecture. base64url decode (KHÔNG base64 standard — FB dùng URL-safe). Verify HMAC trước khi parse payload.
2. **chinh-sach-bao-mat.tsx**: route public (KHÔNG auth). Render privacy policy VN JSX. **[R8-sec]** Nội dung chính xác per Architecture (disclose Withly LLM = data processor, SĐT server-side only, KHÔNG "no sharing"). **[R12-arch]** Verify policy trên domain verified trong Business Manager.
3. **data-deletion.ts**: Server Route POST. Parse `signed_request` (hỗ trợ cả form-urlencoded `signed_request=...` và json). `parseSignedRequest` → null Customer.facebookPsid → return confirmation JSON per FB format. Log audit.
4. **app-review-checklist.md** `docs/`:
   - Setup FB App: Business type, add Messenger product.
   - Generate Page Access Token (Page admin).
   - Webhook subscribe field `messages` (+ `messaging_postbacks` optional).
   - Permission request: `pages_messaging` + `pages_manage_metadata` Advanced Access.
   - Privacy Policy URL: `https://<domain>/chinh-sach-bao-mat`.
   - Data Deletion URL: `https://<domain>/facebook/data-deletion`.
   - Screencast checklist: Login flow + grant permission + nhắn Page (guest hỏi giá + pair + tra cứu đơn) + cURL Send API example.
   - **[R8-sec]** Data handling answers (how collect/use/retain/share): trả ĐÚNG — disclose Withly LLM = data processor; KHÔNG "no sharing" (perjury nếu false). Copy từ privacy policy verbatim.
   - **[R12-arch]** Business Verification: upload MST NoelFoods (đăng ký kinh doanh). Domain `manage.noelfoods.store` verified trong Business Manager (DNS TXT). Terms of Service route `/dieu-khoan` (nếu chưa có — thêm nếu review yêu cầu). Note: review có thể kéo 1-3 tuần nếu Business Verification needed.
   - **[R3-sec] Admin revoke pairing** (MVP, KHÔNG build UI): hướng dẫn admin `psql -c "UPDATE Customer SET facebookPsid=NULL WHERE id=<X>"` + AuditLog note. Tài liệu `docs/bot-runbook.md` (R14-arch).
   - Submit → chờ 1-3 ngày (hoặc 1-3 tuần nếu Business Verification) → Live Mode toggle.
5. **Keep-alive**: hướng dẫn user setup cron server hoặc UptimeRobot hit `/health` mỗi 5p. Verify `/health` 200.
6. **Dokku nginx**: `dokku nginx:set withly-crm x-buffering off` → rebuild nginx config.
7. `bunx tsc --noEmit` + `bun run build` exit 0. Smoke: `curl /chinh-sach-bao-mat` 200, `curl -X POST /facebook/data-deletion -d "signed_request=<gen>"` → confirmation JSON (gen signed_request test bằng script).

## Todo List

- [ ] `fb-signed-request.server.ts` parseSignedRequest + HMAC verify
- [ ] `routes/chinh-sach-bao-mat.tsx` privacy policy VN public
- [ ] `routes/facebook/data-deletion.ts` Server Route
- [ ] `docs/bot-app-review-checklist.md` user guide
- [ ] Cron keep-alive `/health` mỗi 5p (user setup)
- [ ] `dokku nginx:set x-buffering off`
- [ ] `bunx tsc --noEmit` + `bun run build` exit 0
- [ ] **USER**: submit App Review → Live Mode (sau phase 05 all green)

## Success Criteria

- [ ] `GET /chinh-sach-bao-mat` → 200 public (KHÔNG redirect login).
- [ ] `POST /facebook/data-deletion` với signed_request đúng → null `Customer.facebookPsid` + return `{url, confirmation_code}` JSON.
- [ ] signed_request sai HMAC → 401.
- [ ] Audit log ghi action `bot.fb_data_deletion`.
- [ ] App Review pass (user confirm) → Live Mode ON → khách thật nhắn → bot reply.
- [ ] Keep-alive: `/health` uptime >99% (UptimeRobot verify).
- [ ] After Live: khách mới nhắn Page → bot phản hồi trong <10s (cold start tránh qua cron).

## Risk Assessment

| Scenario #   | Risk                                                                                         | Sev          | Mitigation                                                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **R8-sec**   | "No data stored" FALSE → App Review reject hoặc perjury (PSID persist + SĐT→Withly external) | **Critical** | Privacy story chính xác: Withly = data processor, SĐT server-side only; data handling trả "shared with LLM processor" KHÔNG "no sharing" |
| **R12-arch** | App Review reject do thiếu Business Verification (MST) + domain verified + ToS               | High         | Checklist: upload MST, domain verify DNS TXT, ToS route `/dieu-khoan`; note review có thể 1-3 tuần                                       |
| #11.1        | Data deletion callback fail → App Review reject                                              | **Critical** | `parseSignedRequest` test kỹ (HMAC + base64url); return đúng FB format `{url, confirmation_code}`; test bằng signed_request gen script   |
| #10.5        | Webhook thiếu subscribe sau Live → bot chết im                                               | **Critical** | Checklist verify subscription `messages` field; smoke test msg thật ngay sau Live                                                        |
| #7.5         | APP_SECRET sai → ALL webhook 401 → bot chết                                                  | **Critical** | Smoke test HMAC deploy; alert spike 401; checklist verify APP_SECRET từ FB Dashboard                                                     |
| #10.4        | FB App suspended (violation policy)                                                          | High         | Monitor webhook log 401/4xx spike; screencast tuân policy (no spam, 24h window)                                                          |
| **R3-sec**   | Mạo danh SĐT không có revoke path                                                            | Medium       | Admin revoke = `UPDATE Customer SET facebookPsid=NULL` (psql/CRM UI MVP); document runbook; OTP phase sau                                |
| —            | Screencast không rõ ràng → reject                                                            | Medium       | Checklist chi tiết; user quay đủ flow (login + msg + curl)                                                                               |
| —            | Cold start webhook timeout                                                                   | Medium       | Keep-alive cron 5p + `x-buffering off` + Dokku healthcheck restart                                                                       |
| #3.4         | 24h window hết → Send API reject                                                             | Low          | `isWithin24h` wire (phase-04); log + bỏ; KHÔNG proactive outreach                                                                        |

## Security Considerations

- **[R8-sec] Privacy story CHÍNH XÁC** — KHÔNG "no data stored". PSID persist + SĐT→Withly (data processor). Disclosure đầy đủ trong privacy policy + App Review data handling. Perjury nếu khai sai.
- **Data deletion = compliance bắt buộc** (GDPR-like, FB require). Parse signed_request đúng (base64url KHÔNG base64 standard). HMAC verify TRƯỚC parse payload (chống inject JSON).
- Privacy policy phải KHÔNG yêu cầu login (public) — FB crawler truy cập được.
- Data-deletion route KHÔNG auth user (FB gọi server-to-server, verify qua signed_request).
- `null Customer.facebookPsid` = revoke pairing. KHÔNG xóa Customer record (vẫn là data CRM business, không phải data FB). Story: "we delete only the FB identifier mapping, your order history is CRM business data".
- **[R3-sec] Admin revoke** = `UPDATE Customer SET facebookPsid=NULL WHERE id=?` (MVP psql/CRM UI, KHÔNG build UI riêng). AuditLog `bot.pair_revoked`.
- Audit log data-deletion để prove compliance.
- Keep-alive cron KHÔNG expose internal endpoint — hit `/health` public (đã có, return 200 không sensitive).
- Sau Live: monitor Send API 401 spike (token revoked) → alert admin ngay.

## Next Steps

- Sau Live: monitor 1-2 tuần. Nếu spam/abuse → bật allowlist (gate `processMessage` check PSID whitelist) — out of scope MVP.
- Plan Zalo bot (`20260628-0020-zalo-customer-care-bot`) unblock: reuse `src/bot/` core, chỉ thêm `channels/zalo-personal.adapter.ts` + worker process.
- Optional OTP pairing (nếu SĐT-only risk quá cao sau Live) — phase sau.
