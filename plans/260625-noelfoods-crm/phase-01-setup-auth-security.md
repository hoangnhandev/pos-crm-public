# Phase 01 — Setup, Auth & Security Baseline

## Context Links

- Design: `plans/260625-noelfoods-crm-brainstorm/brainstorm-summary.md` (Auth & Security, Decisions Locked)
- Research 1: `plans/260625-noelfoods-crm/research/researcher-01-tanstack-backend.md` §1 (middleware), §2 (cookie), §3 (router guard), §7 (argon2 Bun)
- Research 2: `plans/260625-noelfoods-crm/research/researcher-02-domain-patterns.md` §6 (AuditLog), §7 (rate-limit), §8 (session)
- Scenario gates: `plans/20260624-noelfoods-crm-brainstorm/scenario-report.md` #1,#2,#8,#34,#35,#36,#37,#38
- Codebase: `src/lib/auth.functions.ts` (mock creds), `src/start.ts` (errorMiddleware), `src/routes/__root.tsx` (client-only isPublic check), `src/routes/login.tsx`, `src/lib/lovable-error-reporting.ts`

## Overview

- **Priority**: P1
- **Status**: pending (blocked by Phase 00)
- **Effort**: 20h
- **Mô tả**: Thay mock creds (`admin`/`noelfoods`) bằng argon2id + sessions table. Default-deny auth middleware (mọi server fn phải auth trừ `loginAdmin`). CSRF origin check. CSP strict. Router guard `beforeLoad`. Seed admin. `/health`. Cut Lovable error reporting prod. Self-host Be Vietnam Pro. Setup `docs/`.

## Key Insights

- `src/lib/auth.functions.ts` hiện: mock creds, `.inputValidator` (API cũ), trả `{ok:true}` KHÔNG setCookie → 0 bảo mật. Toàn bộ replace.
- `src/start.ts` có `errorMiddleware` dùng `createMiddleware().server()` + `requestMiddleware: [errorMiddleware]`. **Pattern auth middleware y hệt** → thêm `authMiddleware` vào array, wrap mỗi server fn.
- `src/routes/__root.tsx` `RootComponent` check `isPublic = pathname === "/login"` **client-only** (Scenario #36 bypass trivial) → thêm `beforeLoad` server-side guard.
- `reportLovableError` leak third-party → disable prod, local log thay.
- Google Fonts `<link>` trong `__root.tsx` head → leak IP người dùng → self-host Be Vietnam Pro (tải woff2, `@font-face`).
- API TanStack Start: research dùng `.middleware([...])` + `.inputValidator`/`.validator`. Verify API chính thức qua context7 trước khi code (API đang đổi).

## Requirements

### Functional

- F1: Login form `/login` → POST `loginAdmin` → verify argon2id, create Session, setCookie HttpOnly+Secure+SameSite=Lax.
- F2: Mọi server fn (trừ `loginAdmin`, `getSession`, health) yêu cầu session hợp lệ (default-deny).
- F3: Rate-limit 5 attempts/15ph per IP+username (Postgres LoginAttempt, persistent qua restart).
- F4: Logout revoke session (delete row). Revoke-all-devices (cai-dat).
- F5: `getSession()` trả `{user}` hoặc `{user:null}`. Router `beforeLoad` redirect `/login` khi null.
- F6: `/health` endpoint (200 + DB ping + uptime), KHÔNG auth.
- F7: Seed 1 admin: `bun run db:seed` đọc `ADMIN_PASSWORD` env, hash argon2id.
- F8: Draft localStorage TTL 4h (chuẩn bị cho POS Phase 03 — scaffold helper `src/lib/draft-storage.ts`).

### Non-functional

- NF1: CSP strict (h3 headers): `default-src 'self'`, `script-src 'self'`, `style-src 'self' 'unsafe-inline'` (Tailwind cần), `img-src 'self' data:`, `connect-src 'self'`, `font-src 'self'`. CẤM `dangerouslySetInnerHTML` (grep).
- NF2: Argon2id: memoryCost 65536, timeCost 3, parallelism 2 (OWASP).
- NF3: Session token `crypto.randomBytes(32).toString("base64url")`, expiresAt 7 ngày.
- NF4: CSRF = origin/Referer header check + SameSite=Lax (KHÔNG double-submit — dư thừa post-debate).
- NF5: Escape mọi user input render (tên KH, địa chỉ, SĐT, note).
- NF6: `<200 dòng/file`. Tách service (`src/server/auth-service.ts`) khỏi server fns (`src/server/auth.ts`).

## Architecture

```
Router beforeLoad → getSession() server fn
  ├─ /login: skip (publicMiddleware)
  └─ else: no user → redirect /login?returnTo=
loginAdmin (POST, publicMiddleware)
  └─ checkRateLimit → verifyPassword(argon2id) → createSession → setCookie
authMiddleware (default-deny) wrap MỌI server fn nhạy cảm
  └─ getCookie nf_session → Session.findUnique → attach context.user
```

**Cookie same-request read issue** (research 1 §2): login setCookie xong KHÔNG đọc lại trong cùng request — return session data trong response, client redirect, request sau đọc cookie OK.

## Related Code Files

**Modify**:

- `src/lib/auth.functions.ts` — **toàn bộ replace**: `loginAdmin` (argon2id + session + cookie), `getSession`, `logout`, `revokeAllSessions`. Move sang `src/server/auth.ts`.
- `src/start.ts` — thêm `authMiddleware`, `publicMiddleware` vào `requestMiddleware` array; export `withAuth`/`withPublic` cho server fns wrap.
- `src/routes/__root.tsx` — thêm `beforeLoad` server guard; disable/remove `reportLovableError`; self-host Be Vietnam Pro (`links` → local woff2).
- `src/routes/login.tsx` — call `loginAdmin` mới, handle rate-limit error VN, redirect sau login.
- `src/lib/lovable-error-reporting.ts` — disable prod (env check), local `console.error`/file log.
- `prisma/schema.prisma` — append AuditLog (Phase 01 dùng cho login events).
- `package.json` — deps: `argon2` (KHÔNG cần — dùng `Bun.password`), thêm self-host font assets.
- `.env.example` — note `SESSION_SECRET` ≥64 bytes, `ADMIN_PASSWORD`.

**Create**:

- `src/server/auth.ts` — server fns: `loginAdmin`, `getSession`, `logout`, `revokeAllSessions`
- `src/server/auth-service.ts` — pure functions: `hashPassword`, `verifyPassword` (Bun.password argon2id), `createSession`, `verifySession`, `checkRateLimit`, `resetRateLimit`, `getRateLimitStatus`
- `src/server/middleware.ts` — `authMiddleware`, `publicMiddleware`, `requireRole(role)` helper (role-ready)
- `src/server/security.ts` — `checkCSRFOrigin(request)`, `setSecurityHeaders` (CSP), `getClientIP(request)`, `escapeHtml`
- `src/lib/password.ts` — thin wrapper `hashPassword`/`verifyPassword` (re-export Bun.password, không phụ thuộc runtime nếu sau này đổi)
- `src/lib/draft-storage.ts` — draft localStorage TTL helper (get/set/clear with expiry, dùng cho POS Phase 03)
- `prisma/seed.ts` — seed admin: hash `ADMIN_PASSWORD` env, upsert User{username:"admin", role:ADMIN}, seed "Khách lẻ" Customer (Phase 03 sẽ reference — tạo sẵn optional)
- `src/routes/__root.tsx` font: `public/fonts/be-vietnam-pro-*.woff2` + CSS `@font-face`
- `src/server/health.ts` — `/health` server fn hoặc nitro route (DB ping `SELECT 1`)
- `docs/code-standards.md` — standards (file size, naming, error handling, security checklist)
- `docs/system-architecture.md` — diagram + data flow (copy từ brainstorm-summary mermaid)

**Delete**:

- Mock creds trong `auth.functions.ts` (`MOCK_USER`, `MOCK_PASS`) — removed khi rewrite.

## Implementation Steps

1. **Verify TanStack Start middleware API** qua context7 (`@tanstack/react-start` middleware, createServerFn `.middleware`/`.validator`) — API đang đổi, pin pattern.
2. **Password hashing** `src/lib/password.ts`:
   ```typescript
   export const hashPassword = (p: string) =>
     Bun.password.hash(p, {
       algorithm: "argon2id",
       memoryCost: 65536,
       timeCost: 3,
       parallelism: 2,
     });
   export const verifyPassword = (p: string, h: string) => Bun.password.verify(p, h, "argon2id");
   export const timingSafeEqualStr = (a: string, b: string) => {
     const ba = Buffer.from(a),
       bb = Buffer.from(b);
     return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
   };
   ```
3. **Auth service** `src/server/auth-service.ts` (research 2 §7,§8 patterns): `checkRateLimit(ip,username)` (window 15ph, max 5), `createSession(userId,ip)`, `verifySession(token)`, `revokeSession`, `revokeAllSessions`. Reset rate-limit on success login.
4. **Middleware** `src/server/middleware.ts`:
   - `authMiddleware = createMiddleware().server(async ({ next }) => { token=getCookie("nf_session"); user=await verifySession(token); if(!user) return new Response("Unauthorized",{status:401}); return next({ context:{user} }); })`
   - `publicMiddleware` = passthrough.
   - `requireRole(role)` = compose với authMiddleware, check `context.user.role`.
5. **start.ts**: `requestMiddleware: [errorMiddleware, authMiddleware]`? **KHÔNG** — auth phải per-fn (whitelist login), KHÔNG global deny (vì login public). Pattern: export `withAuth`/`withPublic` từ start.ts, mỗi server fn `.middleware([withAuth])`. Verify pattern research 1 §1.
6. **Server fns** `src/server/auth.ts`:
   ```typescript
   export const loginAdmin = createServerFn({ method: "POST" })
     .middleware([withPublic])
     .validator(loginSchema.parse)
     .handler(async ({ data, request }) => {
       const ip = getClientIP(request);
       const rl = await checkRateLimit(ip, data.username);
       if (!rl.allowed) return { ok: false, error: "rate_limited", retryAfter: rl.retryAfter };
       await checkCSRFOrigin(request); // CSRF
       const user = await prisma.user.findUnique({ where: { username: data.username } });
       if (!user || !(await verifyPassword(data.password, user.passwordHash)))
         return { ok: false, error: "invalid" };
       const token = await createSession(user.id, ip);
       setCookie("nf_session", token, {
         httpOnly: true,
         secure: prod,
         sameSite: "lax",
         path: "/",
         maxAge: 7 * 86400,
       });
       await resetRateLimit(ip, data.username);
       return { ok: true };
     });
   export const getSession = createServerFn({ method: "GET" })
     .middleware([withPublic])
     .handler(/* verifySession cookie → {user|null} */);
   export const logout = createServerFn({ method: "POST" })
     .middleware([withAuth])
     .handler(/* revokeSession, deleteCookie */);
   ```
7. **Router guard** `src/routes/__root.tsx`: thêm `beforeLoad: async ({ location }) => { if (location.pathname === "/login") return; const { user } = await getSession(); if (!user) throw redirect({ to:"/login", search:{ redirect: location.href } }); }` trên root HOẶC wrapper route. Giữ `isPublic` check cho layout shell.
8. **CSP + security headers** `src/server/security.ts`: `setSecurityHeaders` set trên response (hoặc nitro routeRules). CSP strict (NF1). Test Tailwind/style không vỡ.
9. **Self-host Be Vietnam Pro**: tải `BeVietnamPro-Regular.woff2` + `-Bold.woff2` (Google Fonts → file), đặt `public/fonts/`, thêm `@font-face` trong `styles.css`, xóa Google Fonts `<link>` trong `__root.tsx` head.
10. **Disable reportLovableError prod**: `src/lib/lovable-error-reporting.ts` — `if (process.env.NODE_ENV === "production") { console.error(...); return; }`. Hoặc thay bằng local logger `src/lib/error-logger.ts` (file `logs/error.log` rotate).
11. **Seed admin** `prisma/seed.ts`:
    ```typescript
    const adminPass = process.env.ADMIN_PASSWORD;
    if (!adminPass || adminPass.length < 8)
      throw new Error("ADMIN_PASSWORD env required (min 8 chars)");
    await prisma.user.upsert({
      where: { username: "admin" },
      create: { username: "admin", passwordHash: await hashPassword(adminPass), role: "ADMIN" },
      update: {},
    });
    ```
    `bun run db:seed` (local + Dokku `dokku run`).
12. **`/health`** `src/server/health.ts`: server fn `GET /health` hoặc nitro route → `{ status:"ok", db: await prisma.$queryRaw\`SELECT 1\`, uptime: process.uptime() }`. Public (no auth) cho monitoring.
13. **Draft storage helper** `src/lib/draft-storage.ts`: `getDraft(key)`, `setDraft(key, val, ttlMs)`, `clearDraft(key)` with JSON + expiry timestamp. TTL default 4h.
14. **docs/**: tạo `docs/code-standards.md` (naming, file size, error handling, security: escape/CSP/auth-required), `docs/system-architecture.md` (mermaid từ brainstorm).
15. **Escape helper** + grep audit: `escapeHtml` cho mọi render user input. Grep `dangerouslySetInnerHTML` → 0 (or justified).

## Todo List

- [ ] Verify TanStack Start middleware API (context7)
- [ ] src/lib/password.ts (argon2id Bun)
- [ ] src/server/auth-service.ts (rate-limit, session, verify)
- [ ] src/server/middleware.ts (authMiddleware default-deny, withAuth/withPublic)
- [ ] src/start.ts export withAuth/withPublic
- [ ] src/server/auth.ts (loginAdmin, getSession, logout, revokeAll)
- [ ] src/server/security.ts (CSRF origin, CSP headers, getClientIP, escapeHtml)
- [ ] src/routes/\_\_root.tsx beforeLoad guard + self-host font + disable reportLovableError
- [ ] src/routes/login.tsx call new loginAdmin, rate-limit UX
- [ ] src/lib/lovable-error-reporting.ts disable prod
- [ ] public/fonts/be-vietnam-pro woff2 + @font-face
- [ ] prisma/seed.ts admin (env ADMIN_PASSWORD)
- [ ] src/server/health.ts /health
- [ ] src/lib/draft-storage.ts TTL helper
- [ ] docs/code-standards.md + docs/system-architecture.md
- [ ] Grep dangerouslySetInnerHTML = 0

## Success Criteria (Scenario Gates)

- **#1**: Truy cập `/dashboard` chưa login → redirect `/login?redirect=/dashboard`. ✓ beforeLoad guard.
- **#2**: Session hết hạn → `getSession` null → modal re-login, draft còn (localStorage TTL helper). ✓ (full POS test Phase 03).
- **#8/#34**: XSS qua note → escape + CSP. Grep `dangerouslySetInnerHTML` = 0, CSP header có mặt.
- **#35**: CSRF POST tạo đơn → origin check block cross-site. ✓ (test manual curl với sai origin).
- **#36**: Direct curl `/api`-style server fn không auth → 401. ✓ (loginAdmin/session除外).
- **#37**: Brute force 6 lần → rate-limit block, return `rate_limited` + retryAfter. ✓.
- **#38**: Admin quên pass → Dokku CLI reset documented (`dokku run ... bun run scripts/reset-admin.ts`).
- Cookie set HttpOnly+Secure+SameSite=Lax (verify DevTools).
- `bun run db:seed` tạo admin, login thành công.
- `/health` 200 + DB ping OK.
- Mock creds (`admin`/`noelfoods`) KHÔNG còn trong codebase (grep = 0).

## Risk Assessment

| Risk                                                 | Sev  | Likelihood | Mitigation                                                                                                                                                                        |
| ---------------------------------------------------- | ---- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cookie read-after-set same request (research 1 §2)   | Med  | High       | return session trong login response, client redirect; KHÔNG đọc lại cùng req                                                                                                      |
| TanStack Start middleware API đổi từ research        | Med  | Med        | context7 verify trước code; pattern `.middleware([withAuth])`                                                                                                                     |
| CSP strict vỡ Tailwind/style                         | Med  | Med        | `'unsafe-inline'` cho style-src (Tailwind runtime cần); test dev+prod                                                                                                             |
| Argon2 Bun vs node runtime mismatch (prod chạy node) | High | Low        | prod = nitro node preset (Phase 00 verified) → Bun.password cần Bun runtime. **CHECK**: nếu prod node (KHÔNG bun) → fallback `@node-rs/argon2`. Verify Phase 00 Procfile runtime. |
| Rate-limit LoginAttempt race (concurrent login)      | Low  | Low        | unique constraint `@@unique([ip,username,windowStart])` + retry                                                                                                                   |

## Security Considerations

- **argon2id** (KHÔNG bcrypt/MD5). memoryCost 64MB — tune nếu VPS RAM thiếu.
- `timingSafeEqual` username (tránh user-enumeration timing).
- Session token 256-bit random, HttpOnly (JS không đọc), Secure (HTTPS only), SameSite=Lax (CSRF).
- `SESSION_SECRET` ≥64 bytes, Dokku `config:set`, KHÔNG git. Rotation = DELETE sessions (re-login all).
- CSRF: SameSite=Lax + origin/Referer check (bỏ double-submit YAGNI).
- CSP: cấm inline script, cấm `dangerouslySetInnerHTML`, font/img self-host.
- PII (Scenario #48): SĐT/địa chỉ KH — escape render, không log full, backup encrypt Phase 05.
- `/health` không leak schema (không DB error detail public).
- Admin recovery Dokku CLI documented (Scenario #38).

## Next Steps

- Phase 01 pass → Phase 02 (products/inventory) dùng `withAuth` middleware pattern.
- Verify prod runtime là Bun hay node (Procfile) — quyết định argon2 Bun vs @node-rs/argon2. **Flag unresolved**.
- `src/lib/draft-storage.ts` sẵn sàng cho POS Phase 03.
