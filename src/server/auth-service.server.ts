// Auth service — pure functions: session CRUD + rate-limit + current user. Phase 01.
// Tách khỏi server fns (auth.functions.ts) để test + <200 dòng/file (NF6).
import crypto from "node:crypto";
import { getCookie } from "@tanstack/react-start/server";
import type { User } from "@prisma/client";
import { prisma } from "./db.server";
import { SESSION_COOKIE } from "./cookies.server";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000; // 15 phút
const RATE_MAX = 5; // max 5 lần/cửa sổ

export type SafeUser = Omit<User, "passwordHash">;
export type VerifiedSession = { user: SafeUser };

// Default-deny helper: đọc cookie → verify session → trả user HOẶC throw 401.
// Gọi ở đầu handler của mọi server fn cần auth (thay middleware, tránh leak client).
export async function getCurrentUser(): Promise<SafeUser> {
  const token = getCookie(SESSION_COOKIE) ?? null;
  const session = await verifySession(token);
  if (!session) {
    const err = new Error("Unauthorized");
    (err as Error & { statusCode: number }).statusCode = 401;
    throw err;
  }
  return session.user;
}

// Role guard cho admin-only fns (void invoice, credit note, user mgmt...). Phase 05.
// Default-deny + role check — KHÔNG tin client. Gọi thay getCurrentUser() ở fns admin.
export async function requireAdmin(): Promise<SafeUser> {
  const user = await getCurrentUser();
  if (user.role !== "ADMIN") {
    const err = new Error("Forbidden");
    (err as Error & { statusCode: number }).statusCode = 403;
    throw err;
  }
  return user;
}

// ===== Session =====
export async function createSession(userId: number, ip: string | null): Promise<string> {
  const token = crypto.randomBytes(32).toString("base64url"); // 256-bit (NF3)
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await prisma.session.create({ data: { token, userId, expiresAt, ip } });
  return token;
}

export async function verifySession(token: string | null): Promise<VerifiedSession | null> {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { token },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt < new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  const { passwordHash: _omit, ...safe } = session.user;
  return { user: safe };
}

export async function revokeSession(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { token } });
}

export async function revokeAllSessions(userId: number): Promise<number> {
  const r = await prisma.session.deleteMany({ where: { userId } });
  return r.count;
}

// ===== Rate limit (persistent qua restart — LoginAttempt table) =====
// upsert race-safe nhờ @@unique([ip, username, windowStart]).
export async function checkRateLimit(ip: string, username: string) {
  const windowStart = new Date(Math.floor(Date.now() / RATE_WINDOW_MS) * RATE_WINDOW_MS);
  // Dọn cửa sổ cũ.
  await prisma.loginAttempt.deleteMany({
    where: { windowStart: { lt: windowStart } },
  });
  const attempt = await prisma.loginAttempt.upsert({
    where: { ip_username_windowStart: { ip, username, windowStart } },
    create: { ip, username, windowStart, count: 1 },
    update: { count: { increment: 1 } },
  });
  if (attempt.count >= RATE_MAX) {
    return {
      allowed: false as const,
      remaining: 0,
      retryAfter: attempt.windowStart.getTime() + RATE_WINDOW_MS - Date.now(),
    };
  }
  return { allowed: true as const, remaining: RATE_MAX - attempt.count };
}

export async function resetRateLimit(ip: string, username: string): Promise<void> {
  await prisma.loginAttempt.deleteMany({ where: { ip, username } });
}
