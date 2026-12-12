// Reset LOCAL database ONLY and populate clean 3-week Withly POS demo data.
// Safety guard: refuses to run unless DATABASE_URL points to localhost / 127.0.0.1.
import { prisma } from "../src/server/db.server";
import { seedDemoData } from "../prisma/seed";

function assertLocalDatabase() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error("DATABASE_URL is not set.");
  }
  const parsed = new URL(rawUrl);
  if (!["localhost", "127.0.0.1"].includes(parsed.hostname)) {
    throw new Error(
      `REFUSED: reset-demo-db only runs against localhost/127.0.0.1 (got ${parsed.hostname}).`,
    );
  }
}

async function main() {
  assertLocalDatabase();
  console.log("[reset-demo-db] Clearing local dev tables...");

  await prisma.autoPostRun.deleteMany();
  await prisma.autoPostSchedule.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.orderSequence.deleteMany();
  await prisma.invoiceSequence.deleteMany();
  await prisma.inventoryMovement.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.unit.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.session.deleteMany();
  await prisma.loginAttempt.deleteMany();

  await seedDemoData();
  console.log("[reset-demo-db] Done.");
}

main()
  .catch((err) => {
    console.error("[reset-demo-db] FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
