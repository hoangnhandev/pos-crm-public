# TanStack Start Backend Research — NoelFoods CRM

**Versions pinned:**

- `@tanstack/react-start`: `^1.168.26` (current)
- `@tanstack/react-router`: `^1.170.16`
- `nitro`: `3.0.260603-beta` → **PIN EXACT, watch stable release**
- React: `19.2.0`
- bun: latest

## 1. Auth Middleware Default-Deny Pattern

**Pattern:** `createMiddleware().server()` chain in `start.ts` requestMiddleware array

```typescript
// src/start.ts
import { createStart, createMiddleware } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";

const authMiddleware = createMiddleware().server(async ({ next }) => {
  const sessionToken = getCookie("nf_session");

  if (!sessionToken) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Verify session in DB
  const session = await prisma.session.findUnique({
    where: { token: sessionToken },
    include: { user: { select: { id: true, role: true } } },
  });

  if (!session || session.expiresAt < new Date()) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Attach user to context for downstream handlers
  return await next({ context: { user: session.user } });
});

// Whitelist middleware (no auth required)
const publicMiddleware = createMiddleware().server(async ({ next }) => {
  return next();
});

// Export for use in server functions
export const { withAuth, withPublic } = createStart(() => ({
  requestMiddleware: [authMiddleware, publicMiddleware],
}));
```

**Whitelist pattern in server functions:**

```typescript
// src/server/auth.ts
export const loginAdmin = createServerFn({ method: "POST" })
  .middleware([publicMiddleware]) // Skip auth check
  .handler(async ({ data }) => {
    /* ... */
  });

export const getProducts = createServerFn({ method: "GET" })
  .middleware([authMiddleware]) // Require auth
  .handler(async ({ context }) => {
    // context.user available here
  });
```

**Sources:**

- [TanStack Start Middleware Guide](https://tanstack.com/start/v0/docs/framework/react/guide/middleware)
- [Protect server functions with auth middleware](https://dev.to/hirotoshioi/how-to-protect-server-functions-with-auth-middleware-in-tanstack-start-opj)
- [WorkOS TanStack Start auth guide](https://workos.com/blog/tanstack-start-authentication-guide)

## 2. Cookie Get/Set in Server Functions

**API:** `@tanstack/react-start/server` → `getCookie()`, `setCookie()`

```typescript
import { createServerFn } from "@tanstack/react-start";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import { randomBytes } from "crypto";

export const loginAdmin = createServerFn({ method: "POST" }).handler(async ({ data }) => {
  // Verify credentials (argon2id)
  const isValid = await verifyPassword(data.username, data.password);

  if (!isValid) {
    return { ok: false };
  }

  // Generate secure session token
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  // Save to DB
  await prisma.session.create({
    data: {
      token,
      userId: user.id,
      expiresAt,
      ip: getClientIP(), // From headers
    },
  });

  // Set HttpOnly+Secure+SameSite cookie
  setCookie("nf_session", token, {
    httpOnly: true,
    secure: true, // Production only (HTTPS)
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60, // 7 days
  });

  return { ok: true };
});

// Read cookie in other server functions
export const getSession = createServerFn({ method: "GET" }).handler(async () => {
  const token = getCookie("nf_session");

  if (!token) {
    return { user: null };
  }

  const session = await prisma.session.findUnique({
    where: { token },
    include: { user: { select: { id: true, username: true, role: true } } },
  });

  if (!session || session.expiresAt < new Date()) {
    return { user: null };
  }

  return { user: session.user };
});
```

**Known issue:** Cannot read cookie in same request after setting it (async nature)

**Sources:**

- [Authentication Server Primitives](https://tanstack.com/start/v0/docs/framework/react/guide/authentication-server-primitives)
- [setCookie/getCookie missing docs #698](https://github.com/TanStack/tanstack.com/issues/698)
- [Cookie read after set issue #5615](https://github.com/TanStack/router/issues/5615)

## 3. Router Guard `beforeLoad`

**Pattern:** `createFileRoute` with `beforeLoad` → call `getSession()` → `throw redirect()`

```typescript
// src/routes/__root.tsx
import { createFileRoute, redirect } from "@tanstack/react-router";
import { getSession } from "../lib/auth.functions";

export const Route = createFileRoute("/")({
  beforeLoad: async ({ location }) => {
    // Skip auth for public routes
    if (location.pathname === "/login") {
      return;
    }

    const { user } = await getSession();

    if (!user) {
      throw redirect({
        to: "/login",
        search: { redirect: location.href },
      });
    }
  },
  component: RootComponent,
});
```

**Route-specific guard:**

```typescript
// src/routes/dashboard.tsx
import { createFileRoute, redirect } from "@tanstack/react-router";
import { getSession } from "../lib/auth.functions";

export const Route = createFileRoute("/dashboard")({
  beforeLoad: async () => {
    const { user } = await getSession();

    if (!user || user.role !== "admin") {
      throw redirect({ to: "/unauthorized" });
    }
  },
  component: DashboardComponent,
});
```

**Sources:**

- [Authenticated Routes Guide](https://tanstack.com/router/latest/docs/guide/authenticated-routes)
- [How to setup authentication](https://tanstack.com/router/v1/docs/how-to/setup-authentication)
- [redirect function API](https://tanstack.com/router/v1/docs/api/router/redirectFunction)
- [Handle protected routes except login](https://github.com/TanStack/router/discussions/1265)

## 4. Nitro Node Preset (Override Cloudflare Default)

**Risk:** `@lovable.dev/vite-tanstack-config` bundles nitro with Cloudflare preset (default)

**Solution:** Override in `vite.config.ts`

```typescript
// vite.config.ts
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  nitro: {
    preset: "node-server", // Override Cloudflare default
  },
});
```

**Build output:** `.output/server/index.mjs`

**Alternative:** Eject `@lovable.dev/vite-tanstack-config` → use raw TanStack Start vite config (last resort)

**Verification:** Phase 00 smoke test:

```bash
bun run build
node .output/server/index.mjs  # Should start server
curl http://localhost:3000/login  # Should return 200
```

**Sources:**

- [Nitro Config - preset option](https://nitro.build/config)
- [Nitro Cloudflare preset](https://nitro.build/deploy/providers/cloudflare)
- [Custom Nitro config post vinxi→vite #4404](https://github.com/TanStack/router/issues/4404)

## 5. Dokku Node Deploy

**Procfile:** `Procfile: web: node .output/server/index.mjs`

```yaml
# Procfile
web: node .output/server/index.mjs
```

**Build:** Use Node.js buildpack (default)

```bash
# Push to Dokku
git remote add dokku dokku@your-vps:noelfoods-crm
git push dokku main:main

# Set env vars
dokku config:set noelfoods-crm DATABASE_URL="postgresql://..."
dokku config:set noelfoods-crm SESSION_SECRET="$(openssl rand -base64 64)"
dokku config:set noelfoods-crm ADMIN_PASSWORD_HASH="..."

# Link Postgres
dokku postgres:link noelfoods-db noelfoods-crm

# Run migrations
dokku run noelfoods-crm bun run db:migrate

# SSL (Let's Encrypt)
dokku letsencrypt:enable noelfoods-crm
```

**Source:** `.output/server/index.mjs` entry point

**Alternative:** Bun runtime (faster, but requires custom buildpack)

**Sources:**

- [Nitro Heroku deploy](https://nitro.build/deploy/providers/heroku)
- [Dokku buildpack deployment](https://dokku.com/docs~v0.21.4/deployment/methods/buildpacks/)

## 6. Prisma in Server Functions

**Singleton pattern** (avoid multiple instances HMR):

```typescript
// src/server/db.ts
import { PrismaClient } from "@prisma/client";

const prismaClientSingleton = () => {
  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error"] : ["error"],
  });
};

declare global {
  var prisma: PrismaClient | undefined;
}

const prisma = global.prisma ?? prismaClientSingleton();

if (process.env.NODE_ENV !== "production") {
  global.prisma = prisma;
}

export { prisma };
```

**Transaction with FOR UPDATE:**

```typescript
import { prisma } from "../server/db";

export const createOrder = createServerFn({ method: "POST" }).handler(async ({ data }) => {
  const { customerId, items, payment, vatPct } = data;

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Lock products for update (prevent race conditions)
      const productIds = items.map((item) => item.productId);
      const products = await tx.$queryRaw<Array<{ id: number; stock: number }>>`
          SELECT id, stock FROM products
          WHERE id = ANY(${productIds})
          FOR UPDATE
        `;

      // Validate stock
      for (const item of items) {
        const product = products.find((p) => p.id === item.productId);
        if (!product || product.stock < item.qty) {
          throw new Error(`Insufficient stock for product ${item.productId}`);
        }
      }

      // Create order
      const order = await tx.order.create({
        data: {
          customerId,
          date: new Date(),
          payment,
          vatPct,
          items: {
            create: items.map((item) => ({
              productId: item.productId,
              name: item.name,
              qty: item.qty,
              unit: item.unit,
              price: item.price,
              costPriceSnapshot: item.costPrice, // Critical for P&L
            })),
          },
        },
      });

      // Create inventory movements
      await tx.inventoryMovement.createMany({
        data: items.map((item) => ({
          productId: item.productId,
          delta: -item.qty,
          reason: "sale",
          refType: "order",
          refId: order.id,
        })),
      });

      // Create invoice
      await tx.invoice.create({
        data: {
          orderId: order.id,
          code: generateInvoiceCode(), // Sequential number
          issuedAt: new Date(),
          status: "valid",
        },
      });

      return order;
    });

    return { ok: true, orderId: result.id };
  } catch (error) {
    console.error("Order creation failed:", error);
    return { ok: false, error: error.message };
  }
});
```

**Sources:**

- [Prisma with TanStack Start guide](https://www.prisma.io/docs/guides/frameworks/tanstack-start)
- [Singleton Prisma Client pattern](https://www.linkedin.com/pulse/singleton-prisma-client-one-connection-rule-them-all-yash-patil-kdmkf)
- [Multiple Prisma Client instances issue](https://github.com/prisma/prisma/discussions/4399)
- [Prisma raw queries](https://www.prisma.io/docs/orm/prisma-client/using-raw-sql/raw-queries)
- [SELECT FOR UPDATE with Prisma](https://www.youtube.com/watch?v=jdOr-W_bi-E)

## 7. Argon2 in Bun

**Recommended:** `Bun.password.hash()` (built-in, fast)

```typescript
// src/lib/password.ts

// Hash password with Argon2id (default)
export async function hashPassword(password: string): Promise<string> {
  return await Bun.password.hash(password, {
    algorithm: "argon2id",
    memoryCost: 65536, // 64 MB
    timeCost: 3,
    parallelism: 2,
  });
}

// Verify password
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return await Bun.password.verify(password, hash, "argon2id");
}
```

**Alternative:** `@node-rs/argon2` (npm package, cross-platform)

```bash
bun add @node-rs/argon2
```

```typescript
import { argon2id } from "@node-rs/argon2";

export async function hashPassword(password: string): Promise<string> {
  return await argon2id.hash(password, {
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 2,
    outputLen: 32,
  });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return await argon2id.verify(hash, password);
}
```

**Pin version:** `@node-rs/argon2@^1.10.2` (if using npm package)

**Sources:**

- [Bun password hashing guide](https://bun.com/docs/guides/util/hash-a-password)
- [Bun crypto.argon2 API](https://bun.com/reference/node/crypto/argon2)
- [@node-rs/argon2 npm](https://npmx.dev/package/@node-rs/argon2)
- [Best Node hashing 2024 Reddit](https://www.reddit.com/r/node/comments/19czlh9/best_nodejs_hashing_algorithm_for_auth_in_2024/)

## 8. Nitro Version Strategy

**Current:** `nitro: 3.0.260603-beta`

**Status (June 2026):** Nitro v3 in beta since March 2026, breaking changes intentional

**Risk:** Beta → potential breaking changes before stable

**Strategy:**

1. **PIN EXACT** `3.0.260603-beta` in `package.json` (no caret)
2. **Phase 00 smoke test:** Verify Node preset, build, run on Dokku
3. **Watch stable release:** Monitor [GitHub releases](https://github.com/nitrojs/nitro/releases)
4. **Upgrade path:** When stable releases → test in dev → plan migration

**Breaking changes in v3:**

- Dropped Node 16 support (OK, we use Node 18+)
- Removed app config functionality (check if TanStack Start uses this)
- Changed default caching behavior (verify session storage)

**Sources:**

- [Nitro v3 beta announcement](https://nitro.build/blog/v3-beta)
- [Nitro v3 releases](https://github.com/nitrojs/nitro/releases)

## Unresolved Questions & Risks

1. **`@lovable.dev/vite-tanstack-config` override:** Does preset override work? Or need eject?
   - **Mitigation:** Phase 00 smoke test immediately

2. **Cookie same request read:** Cannot read cookie after setting in same request
   - **Impact:** Session check requires separate request or different pattern
   - **Workaround:** Return session data in login response, check on next request

3. **Argon2 Bun vs npm:** Which to choose?
   - **Recommendation:** Bun native (faster, integrated)
   - **Fallback:** `@node-rs/argon2` if switching runtimes later

4. **Nitro beta stability:** Breaking changes before stable
   - **Mitigation:** Pin exact version + smoke test + rollback plan

5. **Prisma connection pooling:** Dokku Postgres shared with other apps?
   - **Impact:** Connection pool sizing may need adjustment
   - **Check:** `connection_limit` in DATABASE_URL

6. **Session timeout during POS input:** User inactive between forms
   - **Mitigation:** Draft localStorage TTL 4h + warning 5min before timeout

## Implementation Priority

**Phase 00 (Infra bootstrap):**

- Nitro Node preset smoke test
- Dokku deploy verification
- Build output check

**Phase 01 (Auth):**

- Auth middleware default-deny
- Argon2id password hashing
- Session table + cookie get/set
- Router guard beforeLoad
- Rate-limit Postgres

**Phase 02-05:** Server functions + Prisma integration per feature

## Next Steps

1. Review this research with team
2. Create Phase 00 implementation plan (nitro smoke test)
3. Begin implementation with TanStack Start docs as primary reference
