# Code Standards — NoelFoods CRM

Nguyên tắc: **YAGNI · KISS · DRY**. Tuân thủ nghiêm.

## Cấu trúc thư mục

| Đường dẫn                | Mục đích                                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| `src/routes/*.tsx`       | File-based routes (TanStack Router). Import server fn CHỈ từ `*.functions.ts`.                      |
| `src/lib/*.functions.ts` | `createServerFn` (client-callable). TanStack strip handler khỏi client stub.                        |
| `src/lib/*.server.ts`    | Module server-only (prisma, services). Shaken khỏi client bundle.                                   |
| `src/server/*.server.ts` | Infra server (db, auth-service, audit, security, cookies). Không import trực tiếp từ client/routes. |
| `src/components/`        | UI components (shadcn/ui + custom).                                                                 |
| `prisma/`                | Schema + migrations + seed.                                                                         |

### Quy tắc TanStack Start (BUỘC — import-protection)

- `createServerFn` phải nằm trong `*.functions.ts`.
- Mọi import server-only (`@/server/*`, `@/lib/*.server.ts`) **chỉ dùng trong handler BODY**, KHÔNG trong builder chain (`.middleware([...])`, `.validator()`). TanStack strip handler body khỏi client RPC stub; builder chain KHÔNG strip → leak.
- Auth check = `getCurrentUser()` ở đầu handler (default-deny), KHÔNG dùng middleware-value import.
- **Gọi client-side**: server fn có `.validator()` → gọi `fn({ data: {...} })` (KHÔNG `fn({...})`). Server fn GET không validator → gọi bare `fn()`. (Ref: `login.tsx:58`, `hang-hoa.tsx`, `ton-kho.tsx`.)

## Quy ước code

- **File name**: kebab-case, tự mô tả. Dài OK (grep-friendly).
- **File size**: <200 dòng/module. Vượt → tách theo concern.
- **Money**: `Int` VND đồng (KHÔNG float). Snapshot giá tại OrderItem.
- **TypeScript**: `strict: true`. Không `any` trừ边界 Prisma JSON (`as Prisma.InputJsonValue`).
- **Error handling**: `try/catch` ở server fn handler; log qua `logAudit()` cho action nhạy cảm; throw `Error` có `statusCode` cho HTTP code.
- **Naming**: component PascalCase, fn/hook camelCase, constant UPPER_SNAKE, file kebab-case.

## Security checklist

- [ ] Mọi server fn nhạy cảm gọi `getCurrentUser()` (default-deny).
- [ ] User input render → React tự escape; KHÔNG `dangerouslySetInnerHTML` (trừ library đã audit).
- [ ] Money Int, không float.
- [ ] Tồn kho = append-only `InventoryMovement`, compute-on-read.
- [ ] Hóa đơn immutable + void + credit note + số gap-free.
- [ ] `.env` KHÔNG commit (gitignore). Secret ≥64 bytes.
- [ ] Cookie HttpOnly + Secure (prod) + SameSite=Lax.
- [ ] CSP headers (nitro routeRules) có mặt.

## Testing

- Typecheck: `bunx tsc --noEmit` (exit 0).
- Build: `bun run build` → `.output/server/index.mjs`.
- Smoke: `node .output/server/index.mjs` → `curl /health` 200, `curl /` (no session) → 307 `/login`.
- DB: `bun run db:migrate:dev` + `bun run db:seed`.

## Ops / Deploy

- Admin-only fns: gọi `requireAdmin()` thay `getCurrentUser()` (ref `src/server/auth-service.server.ts`).
- Server fn returns: PHẢI TanStack-serializable (KHÔNG `unknown` / class instance) → dùng `JsonValue` type (ref `src/lib/types.ts`).
- Runbooks: `docs/deploy-runbook.md` (Dokku), `docs/backup-runbook.md` (GPG + offsite + cron).
