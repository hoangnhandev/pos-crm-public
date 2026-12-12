// Data migration (one-off, idempotent) — chuẩn hóa Product.name về NFC.
// Nguyên nhân: một số tên SP được nhập ở dạng NFD (ký tự gốc + dấu tổ hợp riêng,
// VD "Ô" + dấu sắc = U+00D4 + U+0301) trong khi phần lớn ở NFC (ký tự dựng sẵn,
// VD "Ố" = U+1ED0). Hai dạng hiển thị giống hệt nhau nhưng KHÔNG khớp byte-for-byte,
// khiến search (Prisma `contains` / JS `includes`) bỏ sót sản phẩm dù tên đúng.
//
// Script CHỈ update row có name lệch NFD → NFC (so sánh trước, bỏ qua nếu đã đúng).
// Chạy lại nhiều lần an toàn (idempotent) — row đã NFC sẽ không bị match/update lại.
//
// Cách chạy: DATABASE_URL=... node prisma/normalize-product-names.mjs [--dry-run]
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

async function main() {
  const dryRun = process.argv.includes("--dry-run");

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL chưa set.");
  }
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  const rows = await prisma.product.findMany({ select: { id: true, name: true } });

  const toFix = rows
    .map((r) => ({ id: r.id, oldName: r.name, newName: r.name.normalize("NFC") }))
    .filter((r) => r.oldName !== r.newName);

  console.log(`Tổng ${rows.length} sản phẩm, ${toFix.length} cần chuẩn hóa NFC.`);
  for (const r of toFix) {
    console.log(`  #${r.id}: "${r.oldName}" → "${r.newName}"`);
  }

  if (dryRun) {
    console.log("(--dry-run) Không update gì. Chạy lại không có flag để áp dụng.");
    await prisma.$disconnect();
    return;
  }

  for (const r of toFix) {
    await prisma.product.update({ where: { id: r.id }, data: { name: r.newName } });
  }
  console.log(`Đã chuẩn hóa ${toFix.length} sản phẩm.`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
