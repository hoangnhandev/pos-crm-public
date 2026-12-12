// E2E test auto-post trên prod. Run: dokku run noelfoods-crm node scripts/auto-post-e2e.mjs <mode>
// Modes: status | seed | check | cleanup
// Inline node -e KHÔNG dùng được (Dokku bashenv eval break parens) → script file.
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
// Prisma 7: cần driver adapter (giống db.server.ts). KHÔNG new PrismaClient() trần.
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const mode = process.argv[2] || "status";

// Fetch LIVE facebook channel từ Buffer (giống buffer-service getChannels). Env BUFFER_CHANNEL_ID có thể stale.
async function getBufferFacebookChannel() {
  const key = process.env.BUFFER_API_KEY;
  const gql = async (query, variables) => {
    const res = await fetch("https://api.buffer.com", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ query, variables }),
    });
    return await res.json();
  };
  const orgRes = await gql(`query { account { organizations { id } } }`);
  const orgs = orgRes.data?.account?.organizations ?? [];
  for (const org of orgs) {
    const chRes = await gql(
      `query($orgId: OrganizationId!) { channels(input: { organizationId: $orgId }) { id name service } }`,
      { orgId: org.id },
    );
    const fb = (chRes.data?.channels ?? []).find((c) => c.service === "facebook");
    if (fb) return fb;
  }
  return null;
}

if (mode === "status") {
  const products = await prisma.product.findMany({
    where: { active: true, imageUrl: { not: null } },
    select: { id: true, name: true },
  });
  console.log("products_with_image:", products.length, JSON.stringify(products));
  console.log(
    "schedules:",
    await prisma.autoPostSchedule.count(),
    "| runs:",
    await prisma.autoPostRun.count(),
  );
  console.log("BUFFER_CHANNEL_ID:", process.env.BUFFER_CHANNEL_ID || "(none)");
  console.log(
    "GEMINI:",
    process.env.GEMINI_API_KEY ? "set" : "MISSING",
    "| BUFFER:",
    process.env.BUFFER_API_KEY ? "set" : "MISSING",
    "| TEMPLATE:",
    process.env.AUTO_POST_TEMPLATE_URL || "(default-asset)",
  );
} else if (mode === "seed") {
  // Fetch LIVE facebook channel (env BUFFER_CHANNEL_ID có thể stale → "Channel not found").
  const channel = await getBufferFacebookChannel();
  if (!channel) {
    console.error("Không tìm thấy facebook channel nào trên Buffer");
    process.exit(1);
  }
  console.log("CHANNEL:", channel.id, channel.name);
  // Luôn tạo SP test MỚI (sku timestamp) — tránh dedup exclude SP test cũ có run FAILED.
  const cat = await prisma.category.findFirst();
  const unit = await prisma.unit.findFirst();
  if (!cat || !unit) {
    console.error("Cần seed Category + Unit trước");
    process.exit(1);
  }
  const product = await prisma.product.create({
    data: {
      sku: "E2E-TEST-" + Date.now(),
      name: "Sản phẩm test E2E",
      categoryId: cat.id,
      unitId: unit.id,
      costPrice: 50000,
      salePrice: 80000,
      imageUrl: "https://manage.noelfoods.store/noel-foods-ads-product-template.png",
      active: true,
      minStock: 0,
    },
  });
  console.log("PRODUCT:", product.id, product.name);
  const nextDueAt = new Date(Date.now() - 30_000); // 30s trước → due now, trong grace 15ph
  const sch = await prisma.autoPostSchedule.create({
    data: {
      channelId: channel.id,
      prompt:
        "Banner quảng cáo sản phẩm tươi ngon hấp dẫn, phong cách sang trọng, nhấn mạnh chất lượng và giá ưu đãi",
      frequency: "DAILY",
      daysOfWeek: [],
      times: ["23:59"],
      nextDueAt,
      active: true,
      createdBy: 1,
    },
  });
  console.log("SEEDED schedule #" + sch.id, "due:", nextDueAt.toISOString());
  console.log("TRIGGERING tick (fetch endpoint — Gemini gen + R2 + Buffer ~10-20s)...");
  const res = await fetch("https://manage.noelfoods.store/api/cron/auto-post", {
    method: "POST",
    headers: { "X-Cron-Token": process.env.CRON_TOKEN },
    signal: AbortSignal.timeout(120_000),
  });
  console.log("tick HTTP", res.status, await res.text());
} else if (mode === "check") {
  const runs = await prisma.autoPostRun.findMany({
    orderBy: { createdAt: "desc" },
    take: 5,
    include: { product: { select: { name: true } } },
  });
  console.log("RECENT_RUNS:");
  for (const r of runs)
    console.log(
      `  #${r.id} [${r.status}] SP="${r.product?.name ?? r.productId}" postId=${r.postId ?? "-"} img=${r.imageUrl ? "yes" : "-"} err=${r.error?.slice(0, 120) ?? "-"} at=${r.createdAt.toISOString()}`,
    );
  const schs = await prisma.autoPostSchedule.findMany({ orderBy: { createdAt: "desc" }, take: 3 });
  console.log("SCHEDULES:");
  for (const s of schs)
    console.log(
      `  #${s.id} active=${s.active} next=${s.nextDueAt?.toISOString()} last=${s.lastRunAt?.toISOString()}`,
    );
} else if (mode === "cleanup") {
  const d = await prisma.autoPostSchedule.deleteMany({});
  const dp = await prisma.product.deleteMany({ where: { sku: { startsWith: "E2E-TEST-" } } });
  console.log(
    "deleted schedules:",
    d.count,
    "| deleted E2E test products:",
    dp.count,
    "(runs giữ lại history)",
  );
}

await prisma.$disconnect();
