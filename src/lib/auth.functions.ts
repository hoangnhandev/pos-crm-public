// Server fns auth (createServerFn) — client-callable. Phase 01 F1/F4/F5.
// File `.functions.ts` + mọi server-only import nằm trong handler BODY (TanStack
// strip handler khỏi client RPC stub). KHÔNG import middleware-value (sẽ leak).
// Auth check = getCurrentUser() ở đầu handler (default-deny, tương đương middleware).
import { createServerFn } from "@tanstack/react-start";
import {
  setCookie,
  deleteCookie,
  getCookie,
  getRequest,
  getRequestIP,
} from "@tanstack/react-start/server";
import { z } from "zod";
import { prisma } from "@/server/db.server";
import {
  SESSION_COOKIE,
  SESSION_TTL_DEFAULT,
  SESSION_TTL_REMEMBER,
  sessionCookieOptions,
} from "@/server/cookies.server";
import {
  checkRateLimit,
  resetRateLimit,
  createSession,
  verifySession,
  revokeSession,
  revokeAllSessions,
  getCurrentUser,
} from "@/server/auth-service.server";
import { checkCSRFOrigin } from "@/server/security.server";
import { verifyPassword } from "@/lib/password.server";
import { logAudit } from "@/server/audit.server";

const loginSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(8).max(256),
  remember: z.boolean().optional(),
});

export type LoginResult =
  | { ok: true }
  | { ok: false; error: "invalid" | "rate_limited"; retryAfter?: number };

// POST /login → verify argon2id + tạo session + setCookie HttpOnly+Secure+SameSite=Lax.
export const loginAdmin = createServerFn({ method: "POST" })
  .validator((raw: unknown) => loginSchema.parse(raw))
  .handler(async ({ data }): Promise<LoginResult> => {
    const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
    const rl = await checkRateLimit(ip, data.username);
    if (!rl.allowed) {
      return { ok: false, error: "rate_limited", retryAfter: rl.retryAfter };
    }
    checkCSRFOrigin(getRequest());

    const user = await prisma.user.findUnique({
      where: { username: data.username },
    });
    const valid = user ? await verifyPassword(data.password, user.passwordHash) : false;
    if (!user || !valid) {
      await logAudit({ userId: user?.id ?? null, action: "login_failed", ip });
      return { ok: false, error: "invalid" };
    }

    const token = await createSession(user.id, ip);
    const maxAge = data.remember ? SESSION_TTL_REMEMBER : SESSION_TTL_DEFAULT;
    setCookie(SESSION_COOKIE, token, sessionCookieOptions(maxAge));
    await resetRateLimit(ip, data.username);
    await logAudit({ userId: user.id, action: "login_success", ip });
    return { ok: true };
  });

// GET demo mode flag (chỉ bật nút demo trên /login khi DEMO_MODE=true, không lộ thông tin đăng nhập).
export const getDemoMode = createServerFn({ method: "GET" }).handler(async () => {
  return { demoMode: process.env.DEMO_MODE === "true" };
});

// POST loginDemo — chỉ hoạt động khi DEMO_MODE=true.
export const loginDemo = createServerFn({ method: "POST" }).handler(
  async (): Promise<LoginResult> => {
    if (process.env.DEMO_MODE !== "true") {
      return { ok: false, error: "invalid" };
    }
    const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
    checkCSRFOrigin(getRequest());

    const user = await prisma.user.findUnique({ where: { username: "demo@withly.vn" } });
    if (!user) {
      return { ok: false, error: "invalid" };
    }

    const token = await createSession(user.id, ip);
    setCookie(SESSION_COOKIE, token, sessionCookieOptions(SESSION_TTL_DEFAULT));
    await logAudit({ userId: user.id, action: "login_demo", ip });
    return { ok: true };
  },
);

// GET session hiện tại — public (router beforeLoad dùng để guard).
export const getSession = createServerFn({ method: "GET" }).handler(async () => {
  const token = getCookie(SESSION_COOKIE) ?? null;
  const session = await verifySession(token);
  return session ? { user: session.user } : { user: null };
});

// POST logout — revoke session hiện tại, xóa cookie.
export const logout = createServerFn({ method: "POST" }).handler(async () => {
  const user = await getCurrentUser();
  const token = getCookie(SESSION_COOKIE) ?? null;
  if (token) await revokeSession(token);
  deleteCookie(SESSION_COOKIE, { path: "/" });
  await logAudit({
    userId: user.id,
    action: "logout",
    ip: getRequestIP({ xForwardedFor: true }) ?? null,
  });
  return { ok: true };
});

// POST revoke-all — đăng xuất mọi thiết bị (trang cài đặt).
export const revokeAllDevices = createServerFn({ method: "POST" }).handler(async () => {
  const user = await getCurrentUser();
  const revoked = await revokeAllSessions(user.id);
  await logAudit({ userId: user.id, action: "revoke_all_sessions" });
  return { ok: true, revoked };
});
