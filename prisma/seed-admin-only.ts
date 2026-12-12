// Minimal seed: only admin user. For fresh DB reset.
import { prisma } from "../src/server/db.server";
import { hashPassword } from "../src/lib/password.server";

async function main() {
  const passwordHash = await hashPassword(process.env.ADMIN_PASSWORD || "dinhlunbaobang99");
  await prisma.user.upsert({
    where: { username: "admin" },
    update: { passwordHash },
    create: {
      username: "admin",
      passwordHash,
      role: "ADMIN",
    },
  });
  console.log("[seed-admin] admin user created/updated");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
