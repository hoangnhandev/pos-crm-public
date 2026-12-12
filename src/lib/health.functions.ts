// Health check server fn (createServerFn) — client-callable. Phase 01 F6.
// Nằm ở src/lib/ (không phải src/server/) vì import-protection. Xem src/lib/auth.ts.
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "@/server/db.server";

export type HealthStatus = {
  status: "ok" | "degraded";
  db: "ok" | "error";
  uptime: number;
};

export const healthCheck = createServerFn({ method: "GET" }).handler(
  async (): Promise<HealthStatus> => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: "ok", db: "ok", uptime: process.uptime() };
    } catch {
      return { status: "degraded", db: "error", uptime: process.uptime() };
    }
  },
);
