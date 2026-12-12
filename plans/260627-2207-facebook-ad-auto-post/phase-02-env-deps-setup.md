# Phase 02 — Env + Deps + Setup

## Context

- Phase 01 PASS (R2→Buffer fetch ok).
- Standards: secret `.env` KHÔNG commit, ≥64 bytes; server-only import trong `.server.ts`.

## Overview

- Priority: P1. Status: pending. Effort: 2h.
- Cài deps, định nghĩa env, verify load server-side. Setup R2 bucket production + Buffer channel chính thức.

## Requirements

- 4 deps cài: `@google/genai`, `graphql-request`, `graphql`, `@aws-sdk/client-s3`.
- 8 env var trong `.env` + `.env.example`.
- R2 bucket prod public; Buffer channel FB chính thức.

## Architecture

Config đọc env trực tiếp `process.env` trong `.server.ts` (theo pattern `src/server/db.server.ts`). KHÔNG central config module (KISS).

## Related code files

- **Edit**: `package.json` (deps), `.env`, `.env.example`.
- **Read**: `src/server/db.server.ts` (pattern env read).

## Env vars

```bash
# .env (+ mirror .env.example với giá trị placeholder)
GEMINI_API_KEY=...              # Google AI Studio
BUFFER_API_KEY=...              # Buffer PAT (publish.buffer.com/settings/api)
BUFFER_CHANNEL_ID=...           # FB Page channel id (query channels)
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=...
R2_PUBLIC_BASE_URL=...          # https://pub-xxx.r2.dev hoặc custom domain (KHÔNG trailing slash)
```

## Implementation steps

1. `bun add @google/genai graphql-request graphql @aws-sdk/client-s3`.
2. Thêm 8 env vào `.env` (giá trị thật) + `.env.example` (placeholder).
3. Verify `.gitignore` đã ignore `.env` (có sẵn).
4. R2 prod: bucket public, ghi `R2_PUBLIC_BASE_URL`.
5. Buffer: query `channels` lấy `BUFFER_CHANNEL_ID` FB chính thức.
6. Smoke: `bunx tsx -e "console.log(process.env.GEMINI_API_KEY?.slice(0,4))"` chạy server-side OK.

## Todo list

- [ ] bun add 4 deps
- [ ] .env + .env.example 8 vars
- [ ] R2 bucket prod public
- [ ] Buffer channelId FB chính thức
- [ ] verify env load server-side

## Success criteria

- `package.json` có 4 deps, `bun install` sạch.
- `.env.example` có 8 var (placeholder), `.env` có giá trị thật, KHÔNG commit `.env`.
- `bunx tsc --noEmit` exit 0 (deps có type).

## Risk assessment

| Risk                           | Severity | Mitigation                                    |
| ------------------------------ | -------- | --------------------------------------------- |
| `.env` lỡ commit               | High     | Verify .gitignore; secret rotate nếu lỡ       |
| Buffer channel id sai          | Med      | Query channels verify service=facebook        |
| @aws-sdk/client-s3 nặng bundle | Low      | Server-only (.server.ts) → shaken khỏi client |

## Security

- Secret chỉ `.env`. Buffer PAT account-wide → bảo mật cao, rotate định kỳ.
- KHÔNG log secret trong error/audit.

## Next steps

- → Phase 03 (backend services + server fns).
