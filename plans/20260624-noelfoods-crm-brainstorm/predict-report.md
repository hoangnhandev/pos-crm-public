# NoelFoods CRM — Prediction Report (ck:predict)

> Multi-Persona Pre-Analysis: Architect / Security / Performance / UX / Devil's Advocate.
> Stress-test design đã chốt + validate mitigations, tìm gaps trước khi implement.
> Source: brainstorm-summary.md + scenario-report.md. Ngày: 2026-06-24.

## Verdict: **CAUTION → GO** (no STOP triggers)

Thiết kế vững. Devil's Advocate đã **right-size cho 1 admin**: cut 4 mitigations SaaS-grade (cache/reconcile, at-rest PII encrypt, idempotency flow, audit hash chain). Security điền 4 gaps thật (CSRF token, CSP header, monitoring, rollback). Resolve các refinements dưới → GO tự tin.

---

## Agreements (5 personas đồng thuận)

- **Atomic Prisma `$transaction`** cho order + items + movements + audit → KHÔNG cần distributed saga (YAGNI, 1 DB instance).
- **Integer VND + cost_price snapshot** vào order_item → đúng tiền, đúng vốn lịch sử.
- **Invoice immutable** + void + credit note + audit append-only → pattern tài chính chuẩn.
- **Row lock `SELECT ... FOR UPDATE`** cho concurrent xuất kho → tồn kho không âm.
- **Session cookie + argon2 + rate-limit** cho 1 admin (KHÔNG JWT — YAGNI).
- **Backup offsite encrypted** = last line khi VPS root compromise.
- **jsPDF phải nhúng font TTF Be Vietnam Pro** (dấu tiếng Việt) + preview trước in.
- **AI-ready = KHÔNG làm gì hôm nay** ngoài API sạch + data sạch.
- **Row lock > optimistic version** cho tải 1 admin (đơn giản, chính xác).

---

## Conflicts & Resolutions

| Topic                                     | Architect                           | Security                             | Perf                 | UX                | Devil's Advocate                            | ✅ Resolution                                                                                                                                                                                             |
| ----------------------------------------- | ----------------------------------- | ------------------------------------ | -------------------- | ----------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **stock_quantity cache + reconcile cron** | Giữ cache txn, reconcile alert-only | —                                    | cache OK             | —                 | **CẮT**, compute-on-read SUM(movements)     | **CẮT cache + reconcile**. Compute `SUM(delta) GROUP BY product` on-read, index `(product_id, created_at)`. Single source of truth, **zero drift**. Defer cache tới khi dashboard đo chậm. (KISS win lớn) |
| **PII at-rest encryption**                | CẮT column, disk/backup only        | SKIP, backup+retention               | —                    | —                 | CẮT (value≈0, key cùng server)              | **SKIP at-rest**. Encrypt backup offsite + retention policy + access log + soft-delete/purge. (Nghị định 13 đáp ứng qua chính sách, không qua column-encrypt)                                             |
| **Idempotency key (order)**               | Giữ UUID unique                     | Giữ (#10)                            | —                    | —                 | CẮT (disable btn + UNIQUE ref đủ)           | **Nhẹ**: disable button client + `UNIQUE` constraint trên natural ref. KHÔNG key flow hệ thống.                                                                                                           |
| **Audit hash chain**                      | —                                   | skip, DB role INSERT-only            | —                    | —                 | CẮT (plain append)                          | **Plain append-only + DB role hardening** (app INSERT-only, revoke UPDATE/DELETE trên audit_logs). No hash.                                                                                               |
| **CSRF**                                  | —                                   | SameSite=Lax KHÔNG đủ, +CSRF token   | —                    | —                 | —                                           | **SameSite=Lax + CSRF token double-submit** (header `X-CSRF-Token` cho API JSON).                                                                                                                         |
| **CSP header**                            | —                                   | strict bắt buộc (XSS note #1 vector) | —                    | —                 | —                                           | **helmet CSP** `default-src 'self'; script-src 'self'; object-src 'none'` + CẤM `dangerouslySetInnerHTML`.                                                                                                |
| **Lovable folder + POS**                  | /generated vs /services tách        | —                                    | —                    | Freeze POS module | Throwaway post-MVP                          | **Adopt folder** (xem Recommendations) + **freeze POS** khỏi regeneration, hand-edit keyboard trong `pos-shortcuts.ts`.                                                                                   |
| **Monitoring/ops (thiếu)**                | —                                   | reset script policy                  | monitor docker stats | —                 | **ADD** logging/alert/rollback/staging/disk | **ADD**: health endpoint, UptimeRobot/monitor, backup-fail alert, disk alert, migration test local, rollback runbook.                                                                                     |
| **Single-admin lockout**                  | Dokku CLI reset                     | reset script no-secret + log         | —                    | —                 | Mất VPS = lock-out vĩnh viễn                | **Reset runbook** (env, không secret trong repo, log) + **offline sealed procedure**. Residual risk CHẤP NHẬN (tradeoff 1 admin).                                                                         |

---

## Risk Summary (post-refinement)

| Risk                                    | Severity     | Mitigation                                           |
| --------------------------------------- | ------------ | ---------------------------------------------------- |
| Race xuất kho concurrent                | **Critical** | `SELECT FOR UPDATE` row lock trong transaction       |
| Crash giữa order/invoice/movement/audit | **Critical** | Prisma `$transaction` atomic rollback                |
| Invoice bị sửa/xóa                      | **Critical** | Immutable + DB role + audit append-only              |
| XSS qua note khách                      | **Critical** | CSP strict + escape + cấm dangerouslySetInnerHTML    |
| CSRF                                    | High         | SameSite=Lax + CSRF token double-submit              |
| VPS root compromise                     | High         | Backup offsite encrypted + monitoring                |
| Backup fail silent                      | High         | Healthcheck + alert + restore test hằng tháng        |
| Lovable regen phá POS/service           | High         | Folder structure + freeze POS + git                  |
| Quên mật khẩu / mất VPS (1 admin)       | High         | Reset runbook + offline procedure; residual accepted |
| Disk full                               | Medium       | Disk alert + log/backup retention                    |
| Migration fail                          | Medium       | Test local trước prod + rollback runbook             |
| Inventory cache drift                   | ~~High~~     | **ELIMINATED** — compute-on-read, không thể drift    |

---

## Recommendations (final — constraints cho /ck:plan)

1. **Inventory compute-on-read**: bỏ cột `stock_quantity` + reconcile cron. Tồn kho = `SUM(delta)` từ `inventory_movements`. Index `(product_id, created_at)`. Defer cache tới khi đo dashboard chậm.
2. **PII**: SKIP at-rest column encryption. Encrypt backup offsite (pg_dump→gpg→R2) + retention policy + access log + soft-delete/purge mechanism.
3. **Security gaps (ADD)**: CSRF token double-submit (header) + CSP strict (helmet) + cấm `dangerouslySetInnerHTML` + server validation (zod) + session rotation sau login.
4. **DB role hardening**: app user INSERT-only trên `audit_logs` (revoke UPDATE/DELETE).
5. **Monitoring (ADD)**: `/health` endpoint + UptimeRobot + backup-fail alert + disk usage alert + `docker stats`/`pg_stat_statements`.
6. **Folder structure (Lovable-safe)**:
   ```
   /backend                 (Express+Prisma — Lovable KHÔNG đè)
   /frontend/src
     /generated             (Lovable regenerate Ở ĐÂY)
     /services              (API client — VIẾT TAY, không generate)
     /pages                 (UI — có thể regenerate, NGOẠI trừ POS)
     /pos                   (FREEZE — hand-edit keyboard, không regenerate)
   ```
7. **Migration/rollback**: test migration local/staging trước prod. Rollback runbook document. Maintenance window (downtime 30s) thay zero-downtime phức tạp (1 admin OK).
8. **jsPDF**: nhúng Be Vietnam Pro TTF + preview trước in + fallback chữ đỏ khi font fail.
9. **Double-submit guard (nhẹ)**: disable button client + `UNIQUE` constraint order ref. Không key flow.
10. **Single-admin recovery**: document `docs/security-runbook.md` (reset qua Dokku CLI, dùng env, log). Offline sealed procedure backup. Chấp nhận residual lockout risk.
11. **Atomic transaction scope**: order + order_items + inventory_movements + audit_logs trong 1 `$transaction`. Batch `createMany` order_items nếu N lớn.
12. **Postgres tuning (VPS chia sẻ)**: `shared_buffers` fixed theo RAM, memory limit container Dokku (`memory: 1g`), DB user riêng (không superuser), network segment.

---

## STOP Triggers: KHÔNG

Chỉ STOP nếu implementation: (a) bỏ CSRF token mà giữ cookie auth, (b) render note khách bằng `dangerouslySetInnerHTML`, (c) commit reset script có secret, (d) reintroduce stock cache drift. Cả 4 tránh được.

---

## Unresolved (cho user quyết trước/sau plan)

1. **khách lẻ (walk-in)**: cần KH "Khách lẻ" mặc định trong POS? (recommend: CÓ)
2. **Soft-delete vs hard-purge KH** theo Nghị định 13 (retention N năm?)
3. **Staging env**: tách app Dokku staging hay test local đủ cho 1 admin?
4. **Monitor channel**: Telegram/email cho alert (backup-fail, disk, lockout)?

## Next Steps

- `/ck:plan` → attach Recommendations 1-12 làm constraints cho planner.
- `/ck:cook` → CAUTION items (CSRF/CSP/transaction/POS) làm acceptance gates.
- Update `brainstorm-summary.md` Inventory + PII + Monitoring sections theo refinements này khi plan.
