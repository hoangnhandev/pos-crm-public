// Seed units (đơn vị) cho form tạo/sửa sản phẩm. Idempotent upsert.
// An toàn cho production: chỉ seed Unit, KHÔNG tạo sample products/inventory/admin.
// Local:  npm run db:seed:units
// Prod:   ssh contabo_withly_vn dokku run withly-crm npm run db:seed:units
import { prisma } from "../src/server/db.server";

const UNITS = ["g", "kg", "hộp", "túi", "gói", "cái"];

async function main() {
  for (const name of UNITS) {
    await prisma.unit.upsert({
      where: { name },
      create: { name },
      update: {},
    });
  }
  console.log(`[seed-units] ${UNITS.length} units upserted: ${UNITS.join(", ")}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
