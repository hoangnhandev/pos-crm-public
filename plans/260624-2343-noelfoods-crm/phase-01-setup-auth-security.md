# Phase 01 — Setup, Auth & Security Baseline

## Context Links

- Plan: [plan.md](./plan.md)
- Design: `plans/20260624-noelfoods-crm-brainstorm/brainstorm-summary.md`
- Scenarios: `plans/20260624-noelfoods-crm-brainstorm/scenario-report.md` (#1,2,3,4,8,9,28,34,35,36,37,38)
- Predict: `plans/20260624-noelfoods-crm-brainstorm/predict-report.md` (Recs 3,4,5,12)
- Docs output: `./docs/` (tạo ở phase này)

## Overview

- **Priority**: P1 (foundation — blocks all phases)
- **Status**: pending
- **Description**: Monorepo init, Prisma schema + migration, Postgres setup, Dokku prod app, login + seed 1 admin, security baseline (CSRF/CSP/helmet/rate-limit/session rotation), `/health`, init `./docs/`. Money utils (integer VND, vi-VN format).

## Key Insights

- **1 admin seeded**, KHÔNG register. Quên MK = Dokku CLI reset runbook (Phase 05).
- **Session**: cookie HttpOnly+Secure+SameSite=Lax, TTL 8h sliding, **rotation sau login** (chống session fixation).
- **CSRF double-submit**: SameSite=Lax KHÔNG đủ (predict Security). Token trong cookie + header `X-CSRF-Token` match.
- **CSP strict** + cấm `dangerouslySetInnerHTML` = chống XSS vector #1 (note khách).
- **DB role hardening**: app user non-superuser, INSERT-only trên `audit_logs`.
- **Folder structure Lovable-safe**: `/generated`+`/pages` regen OK, `/pos` FREEZE, `/services`+`/lib` viết tay, `/backend` Lovable KHÔNG đè.
- **Money**: integer VND (đồng) xuyên suốt, `BigInt` Prisma, `Intl.NumberFormat('vi-VN', {style:'currency',currency:'VND'})` FE.

## Requirements

### Functional

- F1: Login page `/login` (username + password), seed 1 admin qua migration/script.
- F2: Session cookie login, logout, 401 → redirect `/login?returnTo=`, 403 cho non-auth.
- F3: CSRF token endpoint `GET /api/auth/csrf` → set cookie + return token.
- F4: `/health` endpoint (DB ping + memory + uptime) cho UptimeRobot.
- F5: Money utils: format VND vi-VN, parse input VND → integer, arithmetic (add/sub/mul) KHÔNG float.

### Non-functional

- NF1: Argon2id (memory=19456 KiB, time=2, parallelism=1) password hashing.
- NF2: Rate-limit login 5/15ph/IP, log attempt.
- NF3: helmet CSP `default-src 'self'; script-src 'self'; object-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'`.
- NF4: CORS whitelist (chỉ FE origin), credentials true.
- NF5: TS strict, zod validate mọi input, try-catch error handling, file <200 dòng, kebab-case.
- NF6: DB user non-superuser, `GRANT SELECT,INSERT,UPDATE,DELETE` trên data tables, `GRANT INSERT ONLY` trên `audit_logs` (revoke UPDATE/DELETE).

## Architecture

### Data Flow — Login

```
Browser → POST /api/auth/login (zod body) → rate-limit check →
  argon2.verify(stored, input) → on OK:
    req.session.regenerate() [rotation]
    session.user_id = id, session.expires = +8h
    set CSRF cookie (double-submit)
    → 200 {ok:true}
  on fail: log attempt, 401 generic "Tài khoản hoặc mật khẩu không đúng"
```

### Folder Structure

```
/backend
  /src
    /routes          (auth.ts, health.ts)
    /middleware      (csrf.ts, auth-guard.ts, rate-limit.ts, error.ts)
    /lib             (prisma.ts, money.ts, env.ts)
    /schemas         (zod: auth.ts)
    server.ts
  prisma/schema.prisma  + migrations/
  package.json, tsconfig.json
/frontend
  /src
    /generated       (Lovable — regen OK)
    /pages           (regen OK, NGOẠI trừ pos)
    /services        (api-client viết TAY: http.ts, auth.ts)
    /pos             (FREEZE — phase 03)
    /lib             (money.ts, utils.ts, auth-context.tsx)
    main.tsx
  package.json, vite.config.ts
/docs
  code-standards.md, system-architecture.md, project-roadmap.md, codebase-summary.md
```

## Related Code Files

- **Create**: `backend/**`, `frontend/**`, `docs/**`, `.env.example`, `Dockerfile` (FE/BE), `app.json` (Dokku), `README.md`.
- **Modify**: none (greenfield).
- **Delete**: none.

## Implementation Steps

1. **Monorepo init**: `package.json` root (workspaces), `pnpm`/`npm`. Tạo `/backend`, `/frontend` skeletons. `.gitignore` (node_modules, .env, dist, prisma/\*.db).
2. **Backend skeleton**: Express + TS + tsx (dev). `server.ts` (<200 dòng). mount routes. error middleware chung.
3. **Prisma setup**: `schema.prisma` — datasource postgres, generator client. Tạo models `User`, `AuditLog` (full schema ở phase tương ứng, phase 01 chỉ User + AuditLog + base). Migration `init`.
4. **Postgres**: docker-compose.yml local (port 5432, volume, user non-superuser). Dokku: `dokku postgres:create noelfoods-db`, `dokku postgres:link`, set `DATABASE_URL`. DB role SQL script (GRANT/REVOKE).
5. **Money utils** `backend/src/lib/money.ts`: type `Vnd = number` (integer cents—đồng). `formatVnd(n)` → Intl vi-VN. `parseVnd(input)` → integer. `addVnd/subVnd/mulVnd` dùng integer math. Unit test.
6. **FE money utils** `frontend/src/lib/money.ts`: mirror format/parse. `<MoneyInput>` component (input có dấu chấm, parse→integer).
7. **Auth**: `argon2` hash. `express-session` (store = Prisma session hoặc memory cho MVP — YAGNI, 1 admin). seed admin script `backend/prisma/seed.ts` (username từ env `ADMIN_USERNAME`, password `ADMIN_BOOTSTRAP_PASSWORD` — KHÔNG commit secret).
8. **Login route** `POST /api/auth/login`: zod validate, rate-limit, argon2 verify, `req.session.regenerate()` (rotation), set TTL. `POST /api/auth/logout`. `GET /api/auth/me`.
9. **Auth guard middleware**: check `req.session.user_id`, 401 nếu thiếu. apply cho `/api/*` trừ login/csrf/health.
10. **CSRF double-submit middleware**: `GET /api/auth/csrf` set `csrf-token` cookie (HttpOnly=false, SameSite=Lax) + return token. Middleware đọc header `X-CSRF-Token`, compare với cookie. Exempt GET + login.
11. **helmet + CORS**: helmet với CSP strict. CORS whitelist `FRONTEND_ORIGIN` env, credentials true.
12. **/health endpoint**: check `prisma.$queryRaw\`SELECT 1\``, return `{status, db, memory:process.memoryUsage(), uptime}`. KHÔNG require auth.
13. **FE skeleton**: Vite + React + TS + Tailwind. Be Vietnam Pro font (`index.css` `@import` Google Fonts). shadcn/ui init. Tailwind config cam `#EA580C` primary. `<MoneyInput>`.
14. **FE auth**: login page `/login`, `services/auth.ts` (login/logout/me), `/services/http.ts` (fetch wrapper, auto-read CSRF cookie→header, 401→redirect). Auth context. Protected routes.
15. **Dokku prod**: `app.json`, `Dockerfile` BE (Node), `Dockerfile` FE (build static + serve via nginx hoặc BE static). `dokku apps:create noelfoods-crm`, link postgres, set env (`SESSION_SECRET`, `ADMIN_*`, `FRONTEND_ORIGIN`, `NODE_ENV=production`), Let's Encrypt `dokku letsencrypt:enable`.
16. **Docs**: `docs/code-standards.md` (TS strict, kebab-case, <200 dòng, modular, comments, try-catch), `docs/system-architecture.md`, `docs/project-roadmap.md` (5 phases), `docs/codebase-summary.md`.

## Todo List

- [ ] Monorepo + workspaces
- [ ] Backend skeleton + TS
- [ ] Prisma schema (User, AuditLog) + migration init
- [ ] Postgres docker-compose local + Dokku prod
- [ ] DB role hardening SQL (non-superuser, INSERT-only audit_logs)
- [ ] Money utils BE + FE + tests
- [ ] Seed admin script
- [ ] Login/logout/me routes
- [ ] Session rotation + TTL 8h sliding
- [ ] CSRF double-submit middleware
- [ ] Rate-limit login 5/15ph
- [ ] helmet CSP + CORS whitelist
- [ ] Auth guard middleware
- [ ] /health endpoint
- [ ] FE Vite+React+Tailwind+shadcn+Be Vietnam Pro
- [ ] FE login page + auth context + http client (CSRF header)
- [ ] Dokku deploy + Postgres link + Let's Encrypt
- [ ] ./docs/ 4 files

## Success Criteria (Acceptance Gates — từ scenario-report)

- [ ] **#36** Direct API call curl chưa auth → 401 (no schema leak)
- [ ] **#37** Brute force login 6th attempt/IP trong 15ph → 429
- [ ] **#38** Quên MK → runbook (Dokku CLI) documented (phase 05), seed bootstrap OK
- [ ] **#8/#34** CSP strict, cấm dangerouslySetInnerHTML, HttpOnly cookie — XSS note khách không execute
- [ ] **#35** CSRF: POST không header `X-CSRF-Token` → 403; có header match → OK
- [ ] **#1** `/dashboard` chưa login → redirect `/login?returnTo=/dashboard`
- [ ] **#2/#3** Session expire giữa form → 401 (draft localStorage phase 03); cookie clear → re-login flow
- [ ] `/health` trả 200 khi DB up, 503 khi DB down
- [ ] Money: `parseVnd("1.234.567")===1234567`, `formatVnd(1234567)==="1.234.567 ₫"`, KHÔNG float artifact
- [ ] DB user không superuser, `UPDATE audit_logs` → permission denied

## Risk Assessment

| Risk                           | Likelihood | Impact   | Sev      | Mitigation                                                         |
| ------------------------------ | ---------- | -------- | -------- | ------------------------------------------------------------------ |
| Session fixation               | Med        | High     | High     | `req.session.regenerate()` sau login                               |
| CSRF bypass                    | Low        | High     | High     | SameSite=Lax + double-submit token                                 |
| XSS qua note (phase sau)       | Med        | Critical | Critical | CSP strict + escape + cấm dangerouslySetInnerHTML (enforce review) |
| Lovable regen đè /services     | Med        | High     | High     | Folder structure, git, /services viết tay KHÔNG generate           |
| Seed secret commit             | Low        | Critical | Critical | env-only, .gitignore .env, không hardcode                          |
| Dokku Postgres plugin mismatch | Low        | Med      | Med      | Pin postgres version                                               |

## Security Considerations

- Argon2id params. Session cookie Secure (prod), HttpOnly, SameSite=Lax. Rotation + TTL. Rate-limit + log attempts. CSP strict. CORS whitelist. DB role least-privilege. Env secrets KHÔNG repo. `zod` mọi input.

## Next Steps

- → Phase 02 (Products & Inventory) cần Prisma schema + auth guard + money utils + folder structure.
- Phase 05 có thể bắt đầu partial (backup script) sau khi DB prod up.
