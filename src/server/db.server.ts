// Prisma client singleton + driver adapter (Prisma 7).
// Tránh multi-instance khi HMR / nhiều worker. Mọi server fn import `prisma`.
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL chưa set (env var bắt buộc).");
  }
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({
    adapter,
    // Prod: chỉ log error. Dev: log query + error để debug.
    log: process.env.NODE_ENV === "production" ? ["error"] : ["query", "error", "warn"],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
