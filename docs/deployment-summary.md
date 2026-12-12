# Deployment Summary — NoelFoods CRM

## Production URLs

| URL                              | Target                 | Status            |
| -------------------------------- | ---------------------- | ----------------- |
| `https://manage.noelfoods.store` | CRM app (Dokku on VPS) | ✅ Live           |
| `https://www.noelfoods.store`    | Landing page (Vercel)  | ✅ Live           |
| `https://noelfoods.store`        | Root domain → Vercel   | ✅ DNS configured |

## Pending Action

**Vercel redirect for `/manage` path:**

Add in Vercel Dashboard → Landing page project → Settings → Redirects:

- **Source:** `/manage/:path*`
- **Destination:** `https://manage.noelfoods.store/:path*`

Or add to `vercel.json` in landing page repo:

```json
{
  "redirects": [
    { "source": "/manage", "destination": "https://manage.noelfoods.store" },
    { "source": "/manage/:path*", "destination": "https://manage.noelfoods.store/:path*" }
  ]
}
```

## Infrastructure

### VPS (Contabo)

- **Host:** `contabo_withlyvn` (213.136.79.25)
- **OS:** Ubuntu 24.04.4 LTS
- **Resources:** 4 cores, 7.8GB RAM, 145GB disk
- **Dokku:** 0.38.0
- **PostgreSQL:** 18.3 (Dokku plugin)

### Dokku App

- **App name:** `noelfoods-crm`
- **Domain:** `manage.noelfoods.store`
- **Database:** `noelfoods-db` (linked)
- **SSL:** Let's Encrypt (auto-renewal via cron)
- **Port:** 5000 (Dokku default)

### DNS (Cloudflare)

| Record                   | Type  | Value                  | Proxy |
| ------------------------ | ----- | ---------------------- | ----- |
| `noelfoods.store`        | A     | `76.76.21.21` (Vercel) | No    |
| `www.noelfoods.store`    | CNAME | Vercel DNS             | Yes   |
| `manage.noelfoods.store` | A     | `213.136.79.25` (VPS)  | Yes   |

### Credentials

- **Admin login:** `admin` / `dinhlunbaobang99`
- **SSH:** `ssh contabo_withlyvn` (key: `~/.ssh/contabo_withly_vn`)
- **Dokku SSH:** `dokku-noelfoods` alias in `~/.ssh/config`

## Deployment Flow

```bash
# Deploy to production
git push dokku main

# Run migrations (if needed)
ssh contabo_withlyvn "sudo dokku run noelfoods-crm npx prisma migrate deploy"

# Seed admin only (fresh DB)
ssh contabo_withlyvn "sudo dokku run noelfoods-crm npx tsx prisma/seed-admin-only.ts"

# Reset DB (caution!)
ssh contabo_withlyvn bash << 'EOF'
sudo dokku postgres:unlink noelfoods-db noelfoods-crm
sudo dokku postgres:destroy noelfoods-db --force
sudo dokku postgres:create noelfoods-db
sudo dokku postgres:link noelfoods-db noelfoods-crm
EOF
# Then run migrations + seed
```

## Key Files

| File                        | Purpose                              |
| --------------------------- | ------------------------------------ |
| `Procfile`                  | `web: node .output/server/index.mjs` |
| `prisma/seed-admin-only.ts` | Minimal seed (admin only)            |
| `prisma/seed.ts`            | Full seed (demo data)                |
| `vite.config.ts`            | CSP headers config                   |

## CSP Configuration

TanStack Start requires `'unsafe-inline'` for SSR hydration scripts.

```typescript
// vite.config.ts
"Content-Security-Policy":
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; ..."
```

## Troubleshooting

### Login page white screen

- Check CSP headers: must include `script-src 'self' 'unsafe-inline'`
- Fix: update `vite.config.ts` routeRules

### 502 Bad Gateway

- Check container port matches Dokku proxy port (default 5000)
- `sudo dokku config:set noelfoods-crm PORT=5000`
- `sudo dokku ps:restart noelfoods-crm`

### Prisma client not generated

- Add `postinstall: "prisma generate"` to `package.json` scripts
- Or run manually: `sudo dokku run noelfoods-crm npx prisma generate`

---

**Last updated:** 2026-06-25
