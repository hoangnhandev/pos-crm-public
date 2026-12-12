// Seed admin + catalog + realistic 3-week demo dataset (Withly POS).
// Idempotent when run via `bun run db:seed`; `scripts/reset-demo-db.ts` calls `seedDemoData()`.
import { prisma } from "../src/server/db.server";
import { hashPassword } from "../src/lib/password.server";
import { generateOrderCode } from "../src/server/order-sequence.server";
import { generateInvoiceNumber } from "../src/server/invoice-service.server";

const CATEGORIES = [
  "Hải sản cấp đông",
  "Chế biến sẵn",
  "Thịt & Đồ lẩu",
  "Gia vị & Đồ uống",
] as const;

const UNITS = ["gói", "hộp", "chai", "khay", "kg"] as const;

export const DEMO_PRODUCTS: Array<{
  sku: string;
  name: string;
  category: (typeof CATEGORIES)[number];
  unit: (typeof UNITS)[number];
  costPrice: number;
  salePrice: number;
  imageUrl: string;
  initialQty: number;
  minStock: number;
}> = [
  {
    sku: "HS-CAHOI-500",
    name: "Cá hồi phi lê Na Uy 500g",
    category: "Hải sản cấp đông",
    unit: "khay",
    costPrice: 185000,
    salePrice: 245000,
    imageUrl: "/images/products/ca-hoi-phi-le.jpg",
    initialQty: 68,
    minStock: 10,
  },
  {
    sku: "HS-TOMSU-500",
    name: "Tôm sú sinh thái 500g",
    category: "Hải sản cấp đông",
    unit: "hộp",
    costPrice: 145000,
    salePrice: 195000,
    imageUrl: "/images/products/tom-su-sinh-thai.jpg",
    initialQty: 30,
    minStock: 12,
  },
  {
    sku: "HS-MUCONG-500",
    name: "Mực ống làm sạch 500g",
    category: "Hải sản cấp đông",
    unit: "gói",
    costPrice: 118000,
    salePrice: 165000,
    imageUrl: "/images/products/muc-ong-lam-sach.jpg",
    initialQty: 54,
    minStock: 10,
  },
  {
    sku: "CB-CHACA-500",
    name: "Chả cá thu chiên 500g",
    category: "Chế biến sẵn",
    unit: "gói",
    costPrice: 68000,
    salePrice: 98000,
    imageUrl: "/images/products/cha-ca-thu.jpg",
    initialQty: 18,
    minStock: 8,
  },
  {
    sku: "CB-CHAGIO-400",
    name: "Chả giò tôm thịt 400g",
    category: "Chế biến sẵn",
    unit: "hộp",
    costPrice: 48000,
    salePrice: 72000,
    imageUrl: "/images/products/cha-gio-tom-thit.jpg",
    initialQty: 72,
    minStock: 12,
  },
  {
    sku: "CB-HACAO-300",
    name: "Há cảo tôm tươi 300g",
    category: "Chế biến sẵn",
    unit: "gói",
    costPrice: 42000,
    salePrice: 65000,
    imageUrl: "/images/products/ha-cao-tom-tuoi.jpg",
    initialQty: 26,
    minStock: 10,
  },
  {
    sku: "TL-BOMY-500",
    name: "Ba chỉ bò Mỹ cắt lát 500g",
    category: "Thịt & Đồ lẩu",
    unit: "khay",
    costPrice: 112000,
    salePrice: 158000,
    imageUrl: "/images/products/bo-my-cat-lat.jpg",
    initialQty: 62,
    minStock: 10,
  },
  {
    sku: "TL-XUCXICH-500",
    name: "Xúc xích phô mai 500g",
    category: "Thịt & Đồ lẩu",
    unit: "gói",
    costPrice: 54000,
    salePrice: 82000,
    imageUrl: "/images/products/xuc-xich-pho-mai.jpg",
    initialQty: 66,
    minStock: 12,
  },
  {
    sku: "TL-VIENLAU-500",
    name: "Combo viên thả lẩu 500g",
    category: "Thịt & Đồ lẩu",
    unit: "gói",
    costPrice: 52000,
    salePrice: 79000,
    imageUrl: "/images/products/vien-tha-lau.jpg",
    initialQty: 74,
    minStock: 15,
  },
  {
    sku: "GV-MUOIOT-250",
    name: "Muối ớt xanh chấm hải sản 250ml",
    category: "Gia vị & Đồ uống",
    unit: "chai",
    costPrice: 20000,
    salePrice: 36000,
    imageUrl: "/images/products/muoi-ot-xanh.jpg",
    initialQty: 85,
    minStock: 15,
  },
  {
    sku: "GV-SOTME-300",
    name: "Nước sốt me chua ngọt 300ml",
    category: "Gia vị & Đồ uống",
    unit: "chai",
    costPrice: 24000,
    salePrice: 42000,
    imageUrl: "/images/products/sot-me-chua-ngot.jpg",
    initialQty: 64,
    minStock: 12,
  },
  {
    sku: "GV-OOLONG-500",
    name: "Trà Oolong nguyên chất 500ml",
    category: "Gia vị & Đồ uống",
    unit: "chai",
    costPrice: 15000,
    salePrice: 28000,
    imageUrl: "/images/products/tra-oolong-chai.jpg",
    initialQty: 96,
    minStock: 20,
  },
];

const DEMO_CUSTOMERS: Array<{
  name: string;
  phone: string;
  address: string;
  tag: "VIP" | "THUONG" | "LE";
  note?: string;
}> = [
  {
    name: "Bếp Cô Tư",
    phone: "0903812456",
    address: "42 Nguyễn Thị Thập, Quận 7, TP.HCM",
    tag: "VIP",
    note: "Lấy hàng định kỳ sáng thứ 2 và thứ 5",
  },
  {
    name: "Quán Lẩu Nướng An Nhiên",
    phone: "0918442710",
    address: "118 Lê Văn Sỹ, Phú Nhuận, TP.HCM",
    tag: "VIP",
    note: "Ưu tiên giao trước 10:00",
  },
  {
    name: "Cửa hàng Thực Phẩm Minh Tâm",
    phone: "0937654218",
    address: "205 Cộng Hòa, Tân Bình, TP.HCM",
    tag: "VIP",
    note: "Công nợ đối soát cuối tuần",
  },
  {
    name: "Chị Nguyễn Thu Hà",
    phone: "0982114509",
    address: "14 Phan Xích Long, Bình Thạnh, TP.HCM",
    tag: "THUONG",
  },
  {
    name: "Anh Trần Quốc Bảo",
    phone: "0909331824",
    address: "88 Hoàng Diệu 2, Thủ Đức, TP.HCM",
    tag: "THUONG",
  },
  {
    name: "Quán Ăn Gia Đình Hương Quê",
    phone: "0974550192",
    address: "312 Cách Mạng Tháng 8, Quận 10, TP.HCM",
    tag: "THUONG",
  },
  {
    name: "Chị Lê Thảo Vy",
    phone: "0912778340",
    address: "67 Nguyễn Đình Chiểu, Quận 3, TP.HCM",
    tag: "THUONG",
  },
];

function dateDaysAgo(days: number, hour = 10, minute = 15): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d;
}

export async function seedDemoData() {
  const adminPass = process.env.ADMIN_PASSWORD || "demo123456";

  // 1. Admin & Demo user
  const passwordHash = await hashPassword(adminPass);
  const adminUser = await prisma.user.upsert({
    where: { username: "admin" },
    create: { username: "admin", passwordHash, role: "ADMIN" },
    update: { passwordHash, role: "ADMIN" },
  });
  const demoHash = await hashPassword("demo123456");
  await prisma.user.upsert({
    where: { username: "demo@withly.vn" },
    create: { username: "demo@withly.vn", passwordHash: demoHash, role: "ADMIN" },
    update: { passwordHash: demoHash, role: "ADMIN" },
  });

  // 2. Sequences
  await prisma.orderSequence.upsert({
    where: { prefix: "DH" },
    create: { prefix: "DH", nextNumber: 1 },
    update: {},
  });

  // 3. Categories + Units
  const catMap = new Map<string, number>();
  for (const name of CATEGORIES) {
    const c = await prisma.category.upsert({
      where: { name },
      create: { name, active: true },
      update: { active: true },
    });
    catMap.set(name, c.id);
  }
  const unitMap = new Map<string, number>();
  for (const name of UNITS) {
    const u = await prisma.unit.upsert({
      where: { name },
      create: { name, active: true },
      update: { active: true },
    });
    unitMap.set(name, u.id);
  }

  // 4. Products + initial stock
  const productRecords: Array<{
    id: number;
    name: string;
    unit: string;
    salePrice: number;
    costPrice: number;
  }> = [];

  for (const p of DEMO_PRODUCTS) {
    const product = await prisma.product.upsert({
      where: { sku: p.sku },
      create: {
        sku: p.sku,
        name: p.name,
        categoryId: catMap.get(p.category)!,
        unitId: unitMap.get(p.unit)!,
        costPrice: p.costPrice,
        salePrice: p.salePrice,
        imageEmoji: null,
        imageUrl: p.imageUrl,
        minStock: p.minStock,
        active: true,
      },
      update: {
        name: p.name,
        categoryId: catMap.get(p.category)!,
        unitId: unitMap.get(p.unit)!,
        costPrice: p.costPrice,
        salePrice: p.salePrice,
        imageEmoji: null,
        imageUrl: p.imageUrl,
        minStock: p.minStock,
        active: true,
      },
    });
    const hasInitial = await prisma.inventoryMovement.findFirst({
      where: { productId: product.id, reason: "initial" },
    });
    if (!hasInitial) {
      await prisma.inventoryMovement.create({
        data: {
          productId: product.id,
          delta: p.initialQty,
          reason: "initial",
          createdAt: dateDaysAgo(21, 8, 0),
          createdBy: adminUser.id,
        },
      });
    }
    productRecords.push({
      id: product.id,
      name: product.name,
      unit: p.unit,
      salePrice: product.salePrice,
      costPrice: product.costPrice,
    });
  }

  // 5. Customers
  const WALKIN = "Khách lẻ";
  const walkIn =
    (await prisma.customer.findFirst({ where: { name: WALKIN } })) ??
    (await prisma.customer.create({
      data: { name: WALKIN, phone: "", tag: "LE", active: true },
    }));

  const namedCustomers = [];
  for (const c of DEMO_CUSTOMERS) {
    const existing = await prisma.customer.findFirst({ where: { name: c.name } });
    const row =
      existing ??
      (await prisma.customer.create({
        data: {
          name: c.name,
          phone: c.phone,
          address: c.address,
          tag: c.tag,
          note: c.note ?? null,
          active: true,
        },
      }));
    namedCustomers.push(row);
  }
  const allCustomers = [walkIn, ...namedCustomers];

  // 6. Orders across the past 21 days (including today, yesterday, web NEW, DEBT)
  const orderCount = await prisma.order.count();
  if (orderCount === 0) {
    type SeedOrderPlan = {
      daysAgo: number;
      hour: number;
      customerIdx: number;
      lines: Array<[number, number]>; // [productIndex, qty]
      status: "DONE" | "PROCESSING" | "NEW";
      source: "POS" | "WEB";
      payment: "PAID" | "DEBT";
      method: "CASH" | "TRANSFER";
      discount: number;
      vatPct: number;
      note?: string;
    };

    // Note: keep total sold of idx=3 (Chả cá thu, init 18) = 18 (out of stock),
    // idx=1 (Tôm sú, init 30) = 23 (stock 7 <= min 12), idx=5 (Há cảo, init 26) = 19 (stock 7 <= min 10).
    const orderPlans: SeedOrderPlan[] = [
      {
        daysAgo: 20,
        hour: 9,
        customerIdx: 1,
        lines: [
          [0, 2],
          [4, 3],
          [9, 2],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 20,
        hour: 15,
        customerIdx: 0,
        lines: [
          [6, 2],
          [8, 2],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 19,
        hour: 10,
        customerIdx: 2,
        lines: [
          [1, 3],
          [2, 2],
          [10, 2],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 20000,
        vatPct: 8,
      },
      {
        daysAgo: 18,
        hour: 11,
        customerIdx: 4,
        lines: [
          [3, 3],
          [5, 2],
          [11, 4],
        ],
        status: "DONE",
        source: "WEB",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 17,
        hour: 14,
        customerIdx: 3,
        lines: [
          [0, 3],
          [6, 3],
          [7, 4],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 50000,
        vatPct: 8,
      },
      {
        daysAgo: 16,
        hour: 9,
        customerIdx: 0,
        lines: [
          [4, 4],
          [11, 3],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 15,
        hour: 16,
        customerIdx: 5,
        lines: [
          [2, 3],
          [8, 3],
          [9, 2],
        ],
        status: "DONE",
        source: "WEB",
        payment: "PAID",
        method: "TRANSFER",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 14,
        hour: 10,
        customerIdx: 1,
        lines: [
          [1, 4],
          [3, 3],
          [5, 3],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 30000,
        vatPct: 0,
      },
      {
        daysAgo: 13,
        hour: 11,
        customerIdx: 6,
        lines: [
          [6, 4],
          [7, 3],
          [10, 3],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 12,
        hour: 15,
        customerIdx: 0,
        lines: [
          [0, 2],
          [4, 2],
          [11, 5],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 11,
        hour: 9,
        customerIdx: 2,
        lines: [
          [2, 4],
          [8, 4],
          [9, 3],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 25000,
        vatPct: 8,
      },
      {
        daysAgo: 10,
        hour: 13,
        customerIdx: 7,
        lines: [
          [1, 2],
          [5, 2],
          [10, 2],
        ],
        status: "DONE",
        source: "WEB",
        payment: "PAID",
        method: "TRANSFER",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 9,
        hour: 10,
        customerIdx: 3,
        lines: [
          [0, 4],
          [3, 4],
          [6, 3],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 40000,
        vatPct: 8,
      },
      {
        daysAgo: 8,
        hour: 16,
        customerIdx: 0,
        lines: [
          [4, 3],
          [7, 3],
          [11, 4],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 7,
        hour: 9,
        customerIdx: 1,
        lines: [
          [1, 3],
          [2, 3],
          [8, 2],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 6,
        hour: 11,
        customerIdx: 4,
        lines: [
          [0, 2],
          [5, 3],
          [9, 2],
        ],
        status: "DONE",
        source: "WEB",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 6,
        hour: 17,
        customerIdx: 0,
        lines: [
          [6, 2],
          [10, 2],
          [11, 3],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 5,
        hour: 10,
        customerIdx: 2,
        lines: [
          [3, 3],
          [7, 4],
          [8, 3],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 15000,
        vatPct: 0,
      },
      {
        daysAgo: 5,
        hour: 15,
        customerIdx: 6,
        lines: [
          [1, 3],
          [4, 2],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 4,
        hour: 9,
        customerIdx: 3,
        lines: [
          [0, 3],
          [2, 3],
          [5, 2],
        ],
        status: "PROCESSING",
        source: "POS",
        payment: "DEBT",
        method: "TRANSFER",
        discount: 0,
        vatPct: 8,
        note: "Đối soát công nợ cuối tuần",
      },
      {
        daysAgo: 4,
        hour: 14,
        customerIdx: 0,
        lines: [
          [6, 3],
          [9, 3],
          [11, 4],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 3,
        hour: 10,
        customerIdx: 5,
        lines: [
          [1, 2],
          [4, 3],
          [7, 2],
        ],
        status: "DONE",
        source: "WEB",
        payment: "PAID",
        method: "TRANSFER",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 3,
        hour: 16,
        customerIdx: 1,
        lines: [
          [0, 2],
          [3, 2],
          [8, 3],
        ],
        status: "PROCESSING",
        source: "POS",
        payment: "DEBT",
        method: "TRANSFER",
        discount: 20000,
        vatPct: 0,
        note: "Thanh toán khi giao đợt kế tiếp",
      },
      {
        daysAgo: 2,
        hour: 9,
        customerIdx: 7,
        lines: [
          [2, 2],
          [5, 2],
          [10, 2],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 2,
        hour: 15,
        customerIdx: 0,
        lines: [
          [6, 2],
          [7, 3],
          [11, 5],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 1,
        hour: 9,
        customerIdx: 2,
        lines: [
          [0, 3],
          [1, 3],
          [4, 4],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 30000,
        vatPct: 8,
      },
      {
        daysAgo: 1,
        hour: 13,
        customerIdx: 6,
        lines: [
          [2, 3],
          [8, 3],
          [9, 2],
        ],
        status: "DONE",
        source: "WEB",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 1,
        hour: 17,
        customerIdx: 0,
        lines: [
          [5, 3],
          [10, 3],
          [11, 4],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 0,
        hour: 8,
        customerIdx: 1,
        lines: [
          [0, 3],
          [3, 3],
          [6, 2],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 0,
        hour: 9,
        customerIdx: 0,
        lines: [
          [1, 3],
          [4, 3],
          [9, 2],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
      {
        daysAgo: 0,
        hour: 10,
        customerIdx: 3,
        lines: [
          [2, 2],
          [7, 4],
          [8, 3],
        ],
        status: "PROCESSING",
        source: "POS",
        payment: "DEBT",
        method: "TRANSFER",
        discount: 0,
        vatPct: 8,
        note: "Chờ kế toán chuyển khoản",
      },
      {
        daysAgo: 0,
        hour: 11,
        customerIdx: 4,
        lines: [
          [0, 2],
          [5, 2],
          [11, 3],
        ],
        status: "DONE",
        source: "POS",
        payment: "PAID",
        method: "TRANSFER",
        discount: 10000,
        vatPct: 0,
      },
      // 3 Web orders awaiting confirmation (NEW -> no stock movement, no invoice yet)
      {
        daysAgo: 0,
        hour: 11,
        customerIdx: 5,
        lines: [
          [0, 2],
          [4, 2],
          [9, 1],
        ],
        status: "NEW",
        source: "WEB",
        payment: "PAID",
        method: "TRANSFER",
        discount: 0,
        vatPct: 0,
        note: "Giao giờ trưa giúp mình",
      },
      {
        daysAgo: 0,
        hour: 12,
        customerIdx: 6,
        lines: [
          [6, 2],
          [8, 2],
          [10, 1],
        ],
        status: "NEW",
        source: "WEB",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
        note: "Gọi trước khi giao 15 phút",
      },
      {
        daysAgo: 1,
        hour: 18,
        customerIdx: 7,
        lines: [
          [2, 2],
          [7, 2],
          [11, 2],
        ],
        status: "NEW",
        source: "WEB",
        payment: "PAID",
        method: "CASH",
        discount: 0,
        vatPct: 0,
      },
    ];

    for (const plan of orderPlans) {
      const cust = allCustomers[plan.customerIdx] ?? walkIn;
      const orderDate = dateDaysAgo(plan.daysAgo, plan.hour, 15);
      const items = plan.lines.map(([pi, qty]) => {
        const prod = productRecords[pi];
        return {
          productId: prod.id,
          name: prod.name,
          unit: prod.unit,
          qty,
          price: prod.salePrice,
          costPrice: prod.costPrice,
        };
      });

      await prisma.$transaction(async (tx) => {
        const code = await generateOrderCode(tx);
        const order = await tx.order.create({
          data: {
            code,
            customerId: cust.id,
            date: orderDate,
            status: plan.status,
            source: plan.source,
            payment: plan.payment,
            paymentMethod: plan.method,
            discount: plan.discount,
            vatPct: plan.vatPct,
            note: plan.note ?? null,
            createdBy: plan.source === "POS" ? adminUser.id : null,
            webRequestId: plan.source === "WEB" ? crypto.randomUUID() : null,
            recipientName: plan.source === "WEB" ? cust.name : null,
            recipientPhone: plan.source === "WEB" ? cust.phone : null,
            deliveryAddress: plan.source === "WEB" ? cust.address : null,
            createdAt: orderDate,
            items: {
              create: items.map((i) => ({
                productId: i.productId,
                name: i.name,
                unit: i.unit,
                qty: i.qty,
                price: i.price,
                costPriceSnapshot: i.costPrice,
              })),
            },
          },
        });

        if (plan.status !== "NEW") {
          await tx.inventoryMovement.createMany({
            data: items.map((i) => ({
              productId: i.productId,
              delta: -i.qty,
              reason: "sale" as const,
              refType: "Order",
              refId: order.id,
              createdAt: orderDate,
              createdBy: adminUser.id,
            })),
          });

          const invoiceCode = await generateInvoiceNumber(tx);
          await tx.invoice.create({
            data: {
              code: invoiceCode,
              orderId: order.id,
              issuedAt: orderDate,
              status: "VALID",
              createdAt: orderDate,
            },
          });
        }
      });
    }
  }

  // 7. Transactions (INCOME / EXPENSE across 21 days)
  const txCount = await prisma.transaction.count();
  if (txCount === 0) {
    const demoTx: Array<{
      type: "INCOME" | "EXPENSE";
      category: string;
      amount: number;
      daysAgo: number;
      note?: string;
    }> = [
      {
        type: "EXPENSE",
        category: "Lương",
        amount: 14_500_000,
        daysAgo: 18,
        note: "Tạm ứng lương tháng",
      },
      {
        type: "EXPENSE",
        category: "Kho lạnh",
        amount: 2_800_000,
        daysAgo: 16,
        note: "Bảo dưỡng dàn lạnh kho -18°C",
      },
      {
        type: "INCOME",
        category: "Thu khách",
        amount: 4_200_000,
        daysAgo: 14,
        note: "Thu công nợ Bếp Cô Tư",
      },
      {
        type: "EXPENSE",
        category: "Bao bì",
        amount: 1_150_000,
        daysAgo: 12,
        note: "Thùng xốp, túi hút chân không, đá gel",
      },
      {
        type: "EXPENSE",
        category: "Vận chuyển",
        amount: 1_650_000,
        daysAgo: 10,
        note: "Cước giao hàng nội thành tuần 2",
      },
      {
        type: "EXPENSE",
        category: "Điện",
        amount: 2_350_000,
        daysAgo: 8,
        note: "Tiền điện kho & cửa hàng",
      },
      {
        type: "INCOME",
        category: "Thu khách",
        amount: 6_500_000,
        daysAgo: 6,
        note: "Thu công nợ Minh Tâm kỳ trước",
      },
      {
        type: "EXPENSE",
        category: "Thuế",
        amount: 2_100_000,
        daysAgo: 5,
        note: "Nộp thuế khoán tháng",
      },
      {
        type: "EXPENSE",
        category: "Vận chuyển",
        amount: 1_420_000,
        daysAgo: 3,
        note: "Giao hàng nhanh khu vực Quận 7 & Thủ Đức",
      },
      {
        type: "EXPENSE",
        category: "Bao bì",
        amount: 780_000,
        daysAgo: 2,
        note: "Bổ sung tem nhãn & túi giữ nhiệt",
      },
      {
        type: "INCOME",
        category: "Thu khách",
        amount: 3_100_000,
        daysAgo: 1,
        note: "Thu nợ Quán Lẩu Nướng An Nhiên",
      },
      {
        type: "EXPENSE",
        category: "Khác",
        amount: 450_000,
        daysAgo: 0,
        note: "Vật tư vệ sinh quầy POS",
      },
    ];

    for (const t of demoTx) {
      const dt = dateDaysAgo(t.daysAgo, 14, 0);
      await prisma.transaction.create({
        data: {
          type: t.type,
          category: t.category,
          amount: t.amount,
          date: dt,
          note: t.note ?? null,
          createdBy: adminUser.id,
          createdAt: dt,
        },
      });
    }
  }

  console.log("[seed] Withly POS demo dataset ready (12 products, 8 customers, orders & cashflow)");
}

const isMain = import.meta.main || process.argv[1]?.endsWith("seed.ts");
if (isMain) {
  seedDemoData()
    .catch((err) => {
      console.error("[seed] FAILED:", err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
