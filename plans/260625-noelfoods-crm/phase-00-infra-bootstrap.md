# Phase 00 — Infra Bootstrap (GATE)

## Context Links

- Design: `plans/260625-noelfoods-crm-brainstorm/brainstorm-summary.md` (Architecture, Phases 00)
- Research 1 (TanStack backend): `plans/260625-noelfoods-crm/research/researcher-01-tanstack-backend.md` §4 (nitro preset), §5 (Dokku), §8 (version strategy)
- Research 2 (Domain): `plans/260625-noelfoods-crm/research/researcher-02-domain-patterns.md` §10 (Prisma schema)
- Codebase: `vite.config.ts`, `src/server.ts`, `bunfig.toml`, `package.json`

## Overview

- **Priority**: P1 (BLOCKER cho toàn plan)
- **Status**: pending
- **Effort**: 8h
- **Mô tả**: Cắt Lovable config block override (nếu chặn), pin nitro Node preset, smoke test build→run→`/login` 200 (**GATE** — fail thì re-evaluate framework). Link Dokku Postgres. Prisma init + migration 1 (User+Session+LoginAttempt). Env files. `pg_dump` baseline.

## Key Insights

- `package.json` đã pin `nitro: "3.0.260603-beta"` (no caret) + `@lovable.dev/vite-tanstack-config: "2.5.3"`. Lovable config bundles nitro với **Cloudflare preset default** → phải override sang `node-server`.
- `vite.config.ts` hiện: `defineConfig({ tanstackStart: { server: { entry: "server" } } })`. Comment trong file nói "additional config via `defineConfig({ vite: {...}, ... })`" — **CHƯA rõ nitro preset override có được accept** → test đầu tiên.
- `src/server/` dir KHÔNG tồn tại → tạo. `src/lib/` chứa mock + auth.functions.ts (mock creds).
- `bunfig.toml` đã có supply-chain guard (minimumReleaseAge 24h) + exclude Lovable packages → ĐỪNG thêm prisma/nitro vào exclude (để guard check).
- KHÔNG có `docs/`, `prisma/`, `.env.example` → tạo mới.

## Requirements

### Functional

- F1: App build thành công với nitro **node-server** preset (`.output/server/index.mjs` tồn tại).
- F2: `node .output/server/index.mjs` start server, `curl /login` → 200.
- F3: Dokku Postgres link được, `DATABASE_URL` set trong env.
- F4: Prisma client + migration 1 tạo được 3 tables (User, Session, LoginAttempt).
- F5: `bun run db:migrate` + `bun run db:seed` chạy được (seed tạo 0 record ở phase này — admin seed ở Phase 01).
- F6: `pg_dump` cron baseline chạy được manual.

### Non-functional

- NF1: `.env.example` commit, `.env` gitignored, KHÔNG leak secrets.
- NF2: Rollback: Dokku có image trước đó (auto), Prisma migrate có down (migrate resolve).
- NF3: `<200 dòng/file`.

## Architecture

```
vite.config.ts (override nitro node-server)
  └─ build → .output/server/index.mjs (nitro node preset)
       └─ server.ts (SSR entry, errorMiddleware) ← start.ts requestMiddleware
            └─ src/server/db.ts (Prisma singleton)
                 └─ PostgreSQL (Dokku postgres:link)
```

Prisma schema Phase 00 chỉ 3 models (auth). Phases sau append models (migrations rải rác).

## Related Code Files

**Modify**:

- `vite.config.ts` — thêm `nitro: { preset: "node-server" }` override
- `package.json` — thêm scripts `db:migrate`, `db:seed`, `db:generate`, `db:studio`; thêm deps `prisma`, `@prisma/client` (devDep prisma)
- `.gitignore` — thêm `/prisma/migrations/dev.db`, `.env`, `.output/`, `node_modules/` (nếu thiếu)

**Create**:

- `prisma/schema.prisma` — User + Session + LoginAttempt (3 models Phase 00)
- `prisma/seed.ts` — skeleton (empty/giả, admin real ở Phase 01)
- `src/server/db.ts` — Prisma singleton (globalThis pattern, tránh HMR multi-instance)
- `.env.example` — `DATABASE_URL=`, `SESSION_SECRET=`, `ADMIN_PASSWORD=`
- `scripts/backup-db.sh` — pg_dump baseline (gpg placeholder Phase 05)
- `.dockerignore` / `Procfile` — Procfile: `web: node .output/server/index.mjs`

**Delete**: (không — chỉ disable Lovable ở Phase 01)

## Implementation Steps

1. **Test override nitro preset** (gate-thexit):
   - Edit `vite.config.ts` thêm `nitro: { preset: "node-server" }` (theo research 1 §4).
   - `bun run build` → check `.output/server/index.mjs` tồn tại.
   - `node .output/server/index.mjs &` → `curl -sI localhost:3000/login` → 200? **GATE A**.
   - Nếu fail: try eject — thay `defineConfig` từ `@lovable.dev/vite-tanstack-config` bằng raw `@tanstack/react-start/plugin` + `viteReact` + `tailwindcss` (last resort). Document quyết định.
2. **Pin nitro exact** (đã có `3.0.260603-beta` no-caret — verify lại, KHÔNG thêm `^`).
3. **Add Prisma**:
   - `bun add @prisma/client` + `bun add -d prisma`
   - `bunx prisma init --datasource-provider postgresql` (tạo `prisma/schema.prisma` + `.env` stub)
   - Edit `prisma/schema.prisma`: datasource postgresql env DATABASE_URL; 3 models (User, Session, LoginAttempt) per research 2 §10.
4. **Dokku Postgres link**:
   - Trên VPS: `dokku postgres:create noelfoods-db` (nếu chưa) → `dokku postgres:link noelfoods-db noelfoods-crm` → copy `DATABASE_URL`.
   - Local `.env`: `DATABASE_URL="postgresql://..."`.
5. **Migration 1**:
   - `bunx prisma migrate dev --name init_auth` → tạo `prisma/migrations/<ts>_init_auth/` + generate client.
   - Verify tables: `bunx prisma db pull` hoặc `psql` inspect.
6. **Prisma singleton** `src/server/db.ts` (research 1 §6 pattern): globalThis cache, log `["error"]` prod / `["query","error"]` dev.
7. **Scripts** in package.json:
   ```json
   "db:generate": "prisma generate",
   "db:migrate": "prisma migrate deploy",
   "db:migrate:dev": "prisma migrate dev",
   "db:seed": "bun run prisma/seed.ts",
   "db:studio": "prisma studio",
   "start": "node .output/server/index.mjs"
   ```
8. **Env files**:
   - `.env.example`: `DATABASE_URL=`, `SESSION_SECRET=`, `ADMIN_PASSWORD=`, `NODE_ENV=development`.
   - `.env` (local, gitignore): real values. `SESSION_SECRET=$(openssl rand -base64 64)`.
9. **pg_dump baseline** `scripts/backup-db.sh`:
   ```bash
   #!/usr/bin/env bash
   set -euo pipefail
   TS=$(date -u +%Y%m%dT%H%M%SZ)
   pg_dump "$DATABASE_URL" | gzip > "backups/nf-$Ts.sql.gz"
   # GPG encrypt Phase 05
   ```
   `chmod +x`, test manual, verify restore-able (`gunzip | psql` test db).
10. **Verify `bunfig.toml` excludes** — KHÔNG thêm prisma/nitro (để guard supply-chain check). Lovable đã exclude.
11. **Procfile** root: `web: node .output/server/index.mjs`.

## Todo List

- [ ] Edit vite.config.ts thêm nitro node-server preset
- [ ] **GATE A**: build + run + curl /login = 200 (nếu fail → eject hoặc escalate)
- [ ] Pin nitro exact verified
- [ ] Add prisma + @prisma/client deps
- [ ] prisma init + schema 3 models
- [ ] Dokku postgres:link + DATABASE_URL
- [ ] Migration 1 (init_auth) + generate
- [ ] src/server/db.ts singleton
- [ ] package.json scripts (db:\*)
- [ ] .env.example + .env + gitignore
- [ ] scripts/backup-db.sh + test restore
- [ ] Procfile

## Success Criteria (Scenario Gates)

- **GATE A (framework)**: `bun run build` → `node .output/server/index.mjs` → `curl -sI localhost:3000/login` trả `200 OK`. **Nếu fail: STOP, re-evaluate TanStack Start vs eject vs framework switch.**
- Migration 1 apply sạch (Scenario #22 zero-downtime — note cho Phase 05).
- Prisma client generate, `import { prisma } from "./server/db"` không lỗi type.
- `pg_dump` baseline file tồn tại, `gunzip | head` đọc được SQL (Scenario #13 consistent dump — dùng default snapshot).
- `.env.example` commit, `git status` không thấy `.env` (Scenario #48 PII).

## Risk Assessment

| Risk                                             | Sev  | Likelihood | Mitigation                                               |
| ------------------------------------------------ | ---- | ---------- | -------------------------------------------------------- |
| Lovable config chặn nitro preset override        | High | Med        | Test GATE A đầu; fallback eject raw config               |
| nitro 3.0 beta breaking change build             | High | Low        | pin exact + smoke test; Dokku rollback image             |
| Prisma migration fail giữa chừng                 | High | Low (#32)  | `migrate resolve --rolled-back`; schema consistent check |
| Dokku Postgres share pool cạn kiệt               | Med  | Med        | confirm isolation; `connection_limit` tune               |
| `bunfig` supply-chain guard block prisma install | Low  | Low        | guard chỉ skip versions <24h, không block package        |

## Security Considerations

- `.env` gitignore (Scenario #48 PII). Verify `git status` clean trước commit.
- `SESSION_SECRET` ≥64 bytes, sinh `openssl rand -base64 64` (Phase 01 dùng).
- KHÔNG commit `DATABASE_URL` thật. `.env.example` placeholder only.
- pg_dump output chứa PII → Phase 05 gpg encrypt; Phase 00 để ở `backups/` (gitignore).

## Next Steps

- Phase 00 GATE A pass → Phase 01 (auth).
- Nếu GATE A fail → escalate: thử eject Lovable config → nếu vẫn fail → debate framework switch (KISS: có thể raw Vite + TanStack Start plugin, KHÔNG Express).
- Output cho Phase 01: `src/server/db.ts` sẵn sàng, schema có User/Session/LoginAttempt.
