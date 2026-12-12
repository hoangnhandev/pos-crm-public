// Reset admin password từ env ADMIN_PASSWORD (Scenario #38 — admin quên pass).
// Chạy: `DATABASE_URL=... ADMIN_PASSWORD=... bun run scripts/reset-admin.ts`
// Dokku: `dokku run withly-crm bun run scripts/reset-admin.ts` (set ADMIN_PASSWORD config trước).
import { prisma } from "../src/server/db.server";
import { hashPassword } from "../src/lib/password.server";

async function main() {
  const adminPass = process.env.ADMIN_PASSWORD;
  if (!adminPass || adminPass.length < 8) {
    throw new Error("ADMIN_PASSWORD env required (min 8 chars) — set trước khi chạy reset.");
  }
  const passwordHash = await hashPassword(adminPass);
  const user = await prisma.user.upsert({
    where: { username: "admin" },
    create: { username: "admin", passwordHash, role: "ADMIN" },
    update: { passwordHash },
  });
  // Revoke mọi session cũ → buộc re-login với pass mới.
  const revoked = await prisma.session.deleteMany({ where: { userId: user.id } });
  console.log(`[reset-admin] OK — admin password reset, ${revoked.count} sessions revoked`);
}

main()
  .catch((err) => {
    console.error("[reset-admin] FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
