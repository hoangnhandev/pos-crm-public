# Deploy Runbook — NoelFoods CRM

TanStack Start (nitro `node-server`) + Prisma 7 + PostgreSQL (Dokku). Mục tiêu: `git push dokku main` → build → HTTPS.

## 1. Chuẩn bị VPS (1 lần)

```bash
# Trên VPS (đã cài Dokku)
dokku apps:create noelfoods-crm
dokku postgres:create noelfoods-db          # Postgres 16
dokku postgres:link noelfoods-db noelfoods-crm   # → tự set DATABASE_URL
# Pin version Postgres (#46): dokku postgres:create noelfoods-db --image-version 16

dokku config:set noelfoods-crm NODE_ENV=production
dokku config:set noelfoods-crm SESSION_SECRET="$(openssl rand -base64 64)"   # ≥64 bytes
dokku config:set noelfoods-crm ADMIN_PASSWORD="<khẩu mạnh ≥8>"               # cho lần seed đầu
```

Procfile (đã scaffold Phase 00): `web: node .output/server/index.mjs`. Buildpack Node (bun runtime tuỳ chọn — argon2 qua `@node-rs/argon2` chạy node).

### 1.1 Giới hạn upload nginx — tránh 413 (bắt buộc cho trang Đăng bài)

Trang Đăng bài gửi ảnh dạng **base64 trong JSON** qua server-fn (Gemini tạo ảnh / publish / caption). 2 ảnh × 8MB → base64 ×4/3 ≈ **payload ~21MB+**. nginx Dokku mặc định `client_max_body_size = 1MB` → trả **`413 Request Entity Too Large`** trước khi tới app (nút "Tạo ảnh quảng cáo" / "Đăng"). Phải nâng (1 lần, **persist qua mọi deploy**):

```bash
dokku nginx:set noelfoods-crm client-max-body-size 32m   # 32m = dư 2×8MB base64 + overhead
dokku proxy:build-config noelfoods-crm                    # rebuild + reload nginx
```

> Tên app `noelfoods-crm` — thay bằng tên app Dokku thực tế (`dokku apps:list`). Nếu có proxy nginx/Caddy ngoài đứng trước Dokku (terminate TLS) → cũng set `client_max_body_size 32m` ở layer đó, nếu không 413 vẫn tái diễn.

## 2. Deploy

```bash
git remote add dokku dokku@<vps>:noelfoods-crm
git push dokku main:main
```

Post-deploy:

```bash
dokku run noelfoods-crm npx prisma migrate deploy        # áp migration còn thiếu
DATABASE_URL=<...> ADMIN_PASSWORD=<...> dokku run noelfoods-crm npx tsx prisma/seed.ts
dokku letsencrypt:enable noelfoods-crm
curl -fsS https://<domain>/health   # → 200
```

> Smoke: `/health` 200 (public, không auth); `/` → 307 `/login` (auth guard). Cookie HttpOnly+Secure prod.

## 3. Cập nhật phiên bản / rollback

- Migrate atomic, backward-compatible (#22): deploy migration TRƯỚC code phụ thuộc. Dokku rolling restart = zero-downtime.
- Migration fail giữa chừng (#32): `dokku run noelfoods-crm npx prisma migrate resolve --rolled-back`, sửa, redeploy.
- Rollback image: `dokku ps:rollback noelfoods-crm` (image trước). Fallback: `git revert` + redeploy.
- OOM auto-restart (#30): `dokku resource:limit noelfoods-crm memory=512m` (Dokku tự restart khi crash).

## 4. Reset admin (quên pass #38)

```bash
dokku config:set noelfoods-crm ADMIN_PASSWORD="<khẩu mới>"
dokku run noelfoods-crm npx tsx scripts/reset-admin.ts   # hash argon2id + revoke toàn bộ session
unset ADMIN_PASSWORD trong config sau khi xong (nếu muốn).
```

## 5. Env bắt buộc

| Var                             | Mục đích                              |
| ------------------------------- | ------------------------------------- |
| `DATABASE_URL`                  | postgres:link (auto)                  |
| `SESSION_SECRET`                | sign session cookie (≥64 bytes)       |
| `ADMIN_PASSWORD`                | seed/reset admin (chỉ khi seed/reset) |
| `NODE_ENV`                      | `production`                          |
| `BACKUP_GPG_RECIPIENT`          | mã hóa backup (xem backup-runbook)    |
| `RESEND_API_KEY`, `ALERT_EMAIL` | email alert                           |

KHÔNG commit secret. Không log secret.

## 6. Postgres tuning (optional)

```bash
dokku postgres:config noelfoods-db shared_buffers=256MB work_mem=4MB
# Bật pg_stat_statements để monitor slow query (#18).
```
