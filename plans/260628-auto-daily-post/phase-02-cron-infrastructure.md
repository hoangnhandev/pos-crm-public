# Phase 02 — Cron Infrastructure (generic endpoint + CRON_TOKEN + advisory lock)

## Context Links

- Spec: `plans/reports/brainstorm-260628-auto-daily-post.md` §2 Cron hạ tầng
- Research: `plans/reports/researcher-260628-cron-timing-telegram.md` §1-2 (nitro node-server, advisory lock multi-instance)
- Scenarios CRITICAL: #3 (scanner no-auth), #2/#36 (token leak)
- Entry: `src/server.ts` (nitro fetch handler, server-side)
- Code standards: `docs/code-standards.md` Security checklist

## Overview

- **Priority:** P1 (CRITICAL security)
- **Status:** pending
- **Effort:** 3h
- Route pattern generic `/api/cron/<job>` + auth helper + advisory lock helper. Dokku cron:add config.

## Key Insights

- **TanStack Start route file** = `src/routes/api.cron.$job.ts` (dynamic `$job`) HOẶC 1 route per job `api.cron.auto-post.ts`. **Chốt: 1 route per job** (KISS, file rõ ràng, dễ audit; job list: `auto-post`, tương lai `cleanup-audit`). Pattern auth/lock dùng chung = service.
- **GET → 404/405** (chỉ POST, scenario #38). TanStack `createServerFn({method:"POST"})` tự chặn GET; nhưng route-level muốn 404 tĩnh thì thêm loader GET return 404. **Chốt: server fn POST-only, route expose POST.** TanStrip handles method.
- **CRON_TOKEN** constant-time `crypto.timingSafeEqual` — KHÔNG `===`. Compare hash hoặc equal-length buffer.
- **Advisory lock** `pg_try_advisory_xact_lock` qua `$queryRaw` Prisma — key = hash int64 của job name. Lock release khi txn commit/rollback. **Không block 2 schedule pick cùng SP** (cross-schedule race — mitigate ở phase 04 dedup-in-txn).
- Dokku cron dùng `http://localhost:$PORT` (single-instance, scenario #26).
- Route return JSON `{ ok, processed, job }` — KHÔNG render HTML.

## Requirements

### FR

- Helper `verifyCronToken(headerValue)` constant-time, throw 401 nếu sai/thiếu.
- Helper `withAdvisoryLock(jobName, fn)` — `pg_try_advisory_xact_lock(hash)` → run fn trong txn → commit. Throw nếu không lấy được lock (return 200 skip, KHÔNG 500).
- Route `POST /api/cron/auto-post` gọi helper → (phase 04 fill tick logic).
- GET `/api/cron/auto-post` → 404/405 (tanstack method guard).
- `.env.example` thêm `CRON_TOKEN=` (random ≥32 bytes).

### NFR

- Endpoint <50ms khi no-op (lock fail/ko due).
- KHÔNG log token bao giờ (log chỉ `job=auto-post processed=N`).
- Constant-time compare (không timing leak).

## Interfaces

### Consumes

- `src/server/db.server.ts` (`prisma` instance cho `$queryRaw`/`$executeRaw`/transaction).
- Env `CRON_TOKEN`.

### Produces

- `src/server/cron-auth.server.ts`:
  ```ts
  export function verifyCronToken(headerValue: string | null | undefined): void; // throw 401
  export function safeEqual(a: string, b: string): boolean; // constant-time
  ```
- `src/server/advisory-lock.server.ts`:
  ```ts
  export function hashJobKey(jobName: string): bigint; // int64 stable
  export async function withAdvisoryLock<T>(
    jobName: string,
    fn: () => Promise<T>,
  ): Promise<T | null>; // null = lock not acquired
  ```
- `src/routes/api.cron.auto-post.ts` (TanStack API route — return JSON).

```ts
// Pseudocode: tick handler shell (phase 04 fill body)
import { createServerFn } from "@tanstack/react-start";
import { verifyCronToken } from "@/server/cron-auth.server";
import { withAdvisoryLock } from "@/server/advisory-lock.server";

export const cronAutoPost = createServerFn({ method: "POST" }).handler(async ({ request }) => {
  verifyCronToken(request.headers.get("x-cron-token"));
  const result = await withAdvisoryLock("auto-post-tick", async () => {
    return await runAutoPostTick(); // phase 04
  });
  return {
    ok: true,
    job: "auto-post",
    processed: result?.processed ?? 0,
    skipped: result === null,
  };
});
```

```ts
// Pseudocode: constant-time compare
import crypto from "node:crypto";
export function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb); // hash → equal length, no length leak
}
export function verifyCronToken(headerValue: string | null | undefined): void {
  const expected = process.env.CRON_TOKEN;
  if (!expected || !headerValue || !safeEqual(headerValue, expected)) {
    const e = new Error("Unauthorized");
    (e as any).statusCode = 401;
    throw e;
  }
}
```

```ts
// Pseudocode: advisory lock
import crypto from "node:crypto";
import { prisma } from "./db.server";
export function hashJobKey(jobName: string): bigint {
  const buf = crypto.createHash("sha1").update(jobName).digest();
  return buf.readBigInt64BE(0); // int64
}
export async function withAdvisoryLock<T>(
  jobName: string,
  fn: () => Promise<T>,
): Promise<T | null> {
  const key = hashJobKey(jobName);
  return await prisma.$transaction(async (tx) => {
    const [{ locked }] = await tx.$queryRaw<
      [{ locked: boolean }]
    >`SELECT pg_try_advisory_xact_lock(${key}) AS locked`;
    if (!locked) return null;
    return await fn();
  });
}
```

## Related Code Files

- **Create:** `src/server/cron-auth.server.ts`, `src/server/advisory-lock.server.ts`, `src/routes/api.cron.auto-post.ts`
- **Modify:** `.env.example` (+CRON_TOKEN), `docs/system-architecture.md` (Ops + External Integrations note Dokku cron)
- **Delete:** none

## Implementation Steps

1. Tạo `src/server/cron-auth.server.ts` — `safeEqual` + `verifyCronToken` (pseudocode trên).
2. Tạo `src/server/advisory-lock.server.ts` — `hashJobKey` + `withAdvisoryLock` (pseudocode trên). Test `$queryRaw` template literal Prisma (param escape).
3. Tạo `src/routes/api.cron.auto-post.ts` — TanStack createServerFn POST-only, gọi `verifyCronToken` + `withAdvisoryLock`, body `runAutoPostTick()` (placeholder return `{processed:0}` đến phase 04).
4. Thêm `.env.example` entry `CRON_TOKEN=` + comment "random ≥32 bytes, dùng chung mọi cron endpoint".
5. Viết Dokku cron:add command vào phase docs (KHÔNG tự chạy — admin deploy):
   ```bash
   dokku cron:add crm "* * * * *" "curl -fsS -X POST http://localhost:\$PORT/api/cron/auto-post -H \"X-Cron-Token: \$CRON_TOKEN\""
   ```
6. Verify GET `/api/cron/auto-post` → 405 (TanStack POST-only) hoặc 404.

## Todo List

- [ ] cron-auth.server.ts (safeEqual + verifyCronToken)
- [ ] advisory-lock.server.ts (hashJobKey + withAdvisoryLock)
- [ ] api.cron.auto-post.ts (shell, body placeholder)
- [ ] .env.example + docs note Dokku cron
- [ ] Verify GET blocked, POST no-token 401, wrong-token 401

## Success Criteria

- POST `/api/cron/auto-post` sai/không token → 401, msg generic "Unauthorized" (no leak).
- GET → 405/404.
- 2 tick song song → 1 acquire lock (return `{processed:N}`), 1 return `{processed:0, skipped:true}`.
- `bunx tsc --noEmit` exit 0.
- KHÔNG có dòng log nào chứa `CRON_TOKEN` value.

## Risk Assessment

| Risk                                                | Sev      | Mitigation                                                           |
| --------------------------------------------------- | -------- | -------------------------------------------------------------------- |
| Token leak vào log (console.error request)          | Critical | Chỉ log `job` + `processed`, KHÔNG log headers.                      |
| `pg_try_advisory_xact_lock` sai cú pháp `$queryRaw` | Medium   | Test raw SQL trực tiếp `psql` trước.                                 |
| Dokku cron KHÔNG resolve `$PORT`                    | High     | Dùng `http://localhost:$PORT` + test `dokku cron:report` sau deploy. |
| Single-instance assume sai (multi-instance)         | Medium   | Advisory lock PG-cover cross-instance anyway (researcher note).      |

## Security Considerations

- **CRON_TOKEN secret ≥32 bytes random**, env only, rotate = đổi env + restart.
- Constant-time compare (no timing oracle).
- POST-only (GET → search engine index blocked).
- Endpoint KHÔNG requireAdmin (cron no session) — token là auth duy nhất. KHÔNG nhầm lẫn với schedule mutation fns (phase 05 requireAdmin).
- Rate-limit IP optional (scenario #3) — defer, KISS (token đủ mạnh).

## Next Steps

- Phase 04 fill `runAutoPostTick()` body trong route này.
- Pattern tái dùng: tương lai `/api/cron/cleanup-audit` copy structure, đổi job name + body.
