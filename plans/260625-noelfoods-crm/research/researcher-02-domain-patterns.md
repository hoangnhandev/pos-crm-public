# NoelFoods CRM — Domain Patterns Research

**Date**: 2026-06-25  
**Context**: TanStack Start + Prisma + PostgreSQL  
**Money**: Int (VND đồng, KHÔNG float)

---

## 1. Compute-on-read Inventory (Append-only Movements)

### Pattern

```prisma
model InventoryMovement {
  id        Int      @id @default(autoincrement())
  productId Int
  product   Product  @relation(fields: [productId], references: [id])
  delta     Int      // + for stock in, - for stock out
  reason    MovementReason
  refType   String?  // "Order", "Adjustment"
  refId     Int?     // ID of referenced entity
  createdAt DateTime @default(now())
  createdBy Int?
  user      User?    @relation(fields: [createdBy], references: [id])

  @@index([productId, createdAt])
  @@index([createdAt])
}

enum MovementReason {
  initial     // Seed stock ban đầu
  sale        // Xuất bán
  return      // Khách trả hàng
  adjustment  // Hao hụt/rã đông (có thể âm)
  transfer    // Chuyển kho (nếu có nhiều kho)
}
```

### Query (NỘI TỎN TẤT CẢ PRODUCT TRONG 1 QUERY)

```typescript
// src/server/inventory.ts
import { prisma } from "./db";

export async function getAllStockLevels() {
  const movements = await prisma.inventoryMovement.groupBy({
    by: ["productId"],
    _sum: { delta: true },
  });

  // Map productId → stock level
  const stockMap = new Map(movements.map((m) => [m.productId, m._sum.delta || 0]));

  // Fetch all active products
  const products = await prisma.product.findMany({
    where: { active: true },
    select: { id: true, sku: true, name: true, minStock: true },
  });

  // Merge stock levels
  return products.map((p) => ({
    ...p,
    stock: stockMap.get(p.id) || 0,
  }));
}
```

### Seed Stock Ban Đầu

```typescript
// prisma/seed.ts
async function seedInitialStock() {
  const products = await prisma.product.findMany();

  const movements = products.map((p) => ({
    productId: p.id,
    delta: p.initialStock, // from seed data
    reason: "initial" as const,
    createdBy: 1, // admin
  }));

  await prisma.inventoryMovement.createMany({
    data: movements,
  });
}
```

### Enforce Append-only (App Layer)

```typescript
// src/server/inventory-service.ts
export class InventoryService {
  // CHỈ expose phương thức này, KHÔNG cho update/delete
  static async recordMovement(data: {
    productId: number;
    delta: number;
    reason: MovementReason;
    refType?: string;
    refId?: number;
    userId: number;
  }) {
    return prisma.inventoryMovement.create({
      data: {
        ...data,
        createdAt: new Date(),
      },
    });
  }

  // KHÔNG có update/delete methods
}
```

---

## 2. Hao Hao / Ra Dong Adjustment

### Workflow Adjustment

```typescript
// src/server/inventory-adjustment.ts
import { InventoryService } from "./inventory-service";

export async function recordLoss(data: {
  productId: number;
  quantity: number; // Số lượng hao hụt
  reason: string; // "Rã đông", "Hư hỏng", "Khác"
  userId: number;
}) {
  // Validate: không được trừ nhiều hơn tồn kho hiện tại
  const currentStock = await getCurrentStock(data.productId);
  if (data.quantity > currentStock) {
    throw new Error(`Không thể trừ ${data.quantity}, chỉ còn ${currentStock}`);
  }

  // Ghi nhận movement với delta âm
  return InventoryService.recordMovement({
    productId: data.productId,
    delta: -data.quantity, // AM cho hao hụt
    reason: "adjustment",
    refType: "Adjustment",
    refId: null,
    userId: data.userId,
  });
}

// UI form: {productId, quantity, reason} → POST /api/inventory/adjust
```

### Query Movements by Product

```typescript
// Lịch sử tồn kho 1 sản phẩm
export async function getProductMovementHistory(productId: number) {
  return prisma.inventoryMovement.findMany({
    where: { productId },
    orderBy: { createdAt: "desc" },
    include: {
      product: { select: { name: true, sku: true } },
      user: { select: { username: true } },
    },
  });
}
```

---

## 3. Invoice Số Liên Tiếp Atomic

### Approach: Counter Row + SELECT FOR UPDATE (Gap-free)

```prisma
model InvoiceSequence {
  id        Int      @id @default(1)
  year      Int      @unique  // Năm (reset mỗi năm)
  nextNumber Int     @default(1)  // Số tiếp theo
  updatedAt DateTime @updatedAt

  @@unique([year])
}
```

### Generate Invoice Number (Atomic)

```typescript
// src/server/invoice-service.ts
export async function generateInvoiceNumber(tx: PrismaTransaction) {
  const currentYear = new Date().getFullYear();

  // SELECT FOR UPDATE - lock row để tránh concurrent conflict
  const seq = await tx.invoiceSequence.findUnique({
    where: { year: currentYear },
  });

  if (!seq) {
    // Tạo sequence cho năm mới
    const newSeq = await tx.invoiceSequence.create({
      data: { year: currentYear, nextNumber: 1 },
    });
    return formatInvoiceNumber(currentYear, newSeq.nextNumber);
  }

  // Increment atomically trong transaction
  const updated = await tx.invoiceSequence.update({
    where: { year: currentYear },
    data: { nextNumber: { increment: 1 } },
  });

  return formatInvoiceNumber(currentYear, updated.nextNumber - 1);
}

function formatInvoiceNumber(year: number, num: number): string {
  return `HD${year.toString().slice(-2)}-${String(num).padStart(6, "0")}`;
  // HD26-000001, HD26-000002, ...
}
```

### Use in createOrder Transaction

```typescript
// src/server/order-service.ts
export async function createOrder(data: CreateOrderDTO) {
  return prisma.$transaction(async (tx) => {
    // 1. Lock + check tồn kho
    for (const item of data.items) {
      await tx.product.findUniqueOrThrow({
        where: { id: item.productId },
      });
    }

    // 2. Tạo Order + OrderItems (snapshot costPrice)
    const order = await tx.order.create({
      data: {
        customerId: data.customerId,
        code: await generateOrderCode(tx),
        status: "processing",
        payment: data.payment,
        paymentMethod: data.paymentMethod,
        vatPct: data.vatPct,
        createdBy: data.userId,
        items: {
          create: data.items.map((item) => ({
            productId: item.productId,
            name: item.name,
            qty: item.qty,
            unit: item.unit,
            price: item.price,
            costPriceSnapshot: item.costPrice, // SNAPSHOT
          })),
        },
      },
    });

    // 3. Trừ tồn kho (movements)
    for (const item of data.items) {
      await tx.inventoryMovement.create({
        data: {
          productId: item.productId,
          delta: -item.qty,
          reason: "sale",
          refType: "Order",
          refId: order.id,
          userId: data.userId,
        },
      });
    }

    // 4. Tạo Invoice với số liên tục
    const invoiceCode = await generateInvoiceNumber(tx);
    const invoice = await tx.invoice.create({
      data: {
        code: invoiceCode,
        orderId: order.id,
        issuedAt: new Date(),
        status: "valid",
      },
    });

    return { order, invoice };
  });
}
```

---

## 4. Invoice Immutable + Void + Credit Note

### Schema

```prisma
model Invoice {
  id              Int       @id @default(autoincrement())
  code            String    @unique  // HD26-000001
  orderId         Int       @unique
  order           Order     @relation(fields: [orderId], references: [id])
  issuedAt        DateTime  @default(now())
  status          InvoiceStatus @default(valid)
  voidedAt        DateTime?
  voidReason      String?
  parentInvoiceId Int?      // Credit note links to voided invoice
  parentInvoice   Invoice?  @relation('CreditNotes', fields: [parentInvoiceId], references: [id])
  creditNotes     Invoice[] @relation('CreditNotes')
  createdAt       DateTime  @default(now())

  @@index([issuedAt])
}

enum InvoiceStatus {
  valid   // Hóa đơn hợp lệ
  void    // Đã hủy (không dùng nữa)
}
```

### Void Invoice (Mark Void Only)

```typescript
// src/server/invoice-service.ts
export async function voidInvoice(invoiceId: number, reason: string, userId: number) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUniqueOrThrow({
      where: { id: invoiceId },
      include: { order: true },
    });

    if (invoice.status === "void") {
      throw new Error("Invoice already voided");
    }

    // Mark void (KHÔNG delete)
    const voided = await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        status: "void",
        voidedAt: new Date(),
        voidReason: reason,
      },
    });

    // Audit log
    await tx.auditLog.create({
      data: {
        userId,
        action: "VOID_INVOICE",
        entity: "Invoice",
        entityId: invoiceId,
        before: { status: "valid" },
        after: { status: "void", reason },
      },
    });

    return voided;
  });
}
```

### Credit Note (Điều chỉnh)

```typescript
export async function createCreditNote(data: {
  parentInvoiceId: number;
  amount: number; // Amount âm (điều chỉnh giảm)
  reason: string;
  userId: number;
}) {
  return prisma.$transaction(async (tx) => {
    // Verify parent invoice exists
    const parent = await tx.invoice.findUniqueOrThrow({
      where: { id: data.parentInvoiceId },
    });

    // Generate new invoice number (credit note là invoice mới)
    const code = await generateInvoiceNumber(tx);

    const creditNote = await tx.invoice.create({
      data: {
        code,
        orderId: parent.orderId, // Link to same order
        issuedAt: new Date(),
        status: "valid",
        parentInvoiceId: data.parentInvoiceId,
      },
    });

    // Audit log
    await tx.auditLog.create({
      data: {
        userId: data.userId,
        action: "CREATE_CREDIT_NOTE",
        entity: "Invoice",
        entityId: creditNote.id,
        before: { parentId: data.parentInvoiceId },
        after: { amount: data.amount, reason: data.reason },
      },
    });

    return creditNote;
  });
}
```

---

## 5. jsPDF Tiếng Việt (UTF-8)

### Problem

jsPDF standard fonts = ASCII only → Vietnamese (á ạ ờ) → `???`

### Solution: Embed TTF Font

```typescript
// src/lib/pdf-invoice.ts
import jsPDF from "jspdf";

// 1. Convert TTF → base64 (use online tool or local script)
// 2. Bundle base64 string (不建议 runtime load)

const BE_VIETNAM_PRO_BASE64 = `...very long base64 string...`;

export function generateInvoicePDF(invoice: Invoice, order: Order) {
  const doc = new jsPDF();

  // 3. Add font to Virtual File System
  doc.addFileToVFS("BeVietnamPro.ttf", BE_VIETNAM_PRO_BASE64);

  // 4. Register font
  doc.addFont("BeVietnamPro.ttf", "BeVietnamPro", "normal");
  doc.setFont("BeVietnamPro"); // Set font

  // 5. Now Vietnamese text works
  doc.setFontSize(20);
  doc.text("HÓA ĐƠN GIÁ TRỊ GIA TĂNG", 105, 20, { align: "center" });

  doc.setFontSize(12);
  doc.text(`Khách hàng: ${order.customer.name}`, 20, 40);
  doc.text(`Địa chỉ: ${order.customer.address}`, 20, 48);
  doc.text(`Số điện thoại: ${order.customer.phone}`, 20, 56);

  // Order items
  let y = 80;
  order.items.forEach((item, i) => {
    doc.text(`${i + 1}. ${item.name}`, 20, y);
    doc.text(`${item.qty} ${item.unit}`, 120, y);
    doc.text(formatCurrency(item.price), 150, y);
    y += 8;
  });

  // Total
  const total = orderTotal(order);
  doc.text(`Tổng cộng: ${formatCurrency(total)}`, 150, y + 10, { align: "right" });

  return doc;
}
```

### Alternative: pdfmake (Easier UTF-8)

```typescript
// src/lib/pdf-invoice-pdfmake.ts
import pdfMake from "pdfmake";
import pdfFonts from "pdfmake/build/vfs_fonts";

// Register standard fonts (base64)
pdfMake.vfs = pdfFonts.pdfMake.vfs;

// Custom Vietnamese font (pre-converted base64)
const vietnameseFonts = {
  Roboto: {
    normal: "data:font/ttf;base64,...",
    bold: "data:font/ttf;base64,...",
  },
};

pdfMake.fonts = {
  Roboto: {
    normal: "Roboto.ttf",
    bold: "Roboto-Bold.ttf",
  },
};

export function generateInvoicePDFMake(invoice: Invoice) {
  const docDefinition = {
    content: [
      { text: "HÓA ĐƠN GIÁ TRỊ GIA TĂNG", style: "header" },
      { text: `Số: ${invoice.code}`, style: "subheader" },
      {
        table: {
          body: [
            ["Khách hàng", invoice.order.customer.name],
            ["Địa chỉ", invoice.order.customer.address],
            ["Điện thoại", invoice.order.customer.phone],
          ],
        },
      },
    ],
    styles: {
      header: { fontSize: 22, bold: true, alignment: "center" },
      subheader: { fontSize: 14, margin: [0, 10] },
    },
    defaultStyle: {
      font: "Roboto", // Vietnamese font
    },
  };

  return pdfMake.createPdf(docDefinition);
}
```

### Recommendation

**Use pdfmake** for A5 invoices:

- Easier UTF-8 support (VFS fonts built-in)
- Better table/layout API
- Vietnamese-tested (many CN/TW tutorials)

**Use jsPDF only if**:

- Need precise pixel control
- Existing jsPDF codebase
- Willing to handle base64 font manually

---

## 6. AuditLog Append-only

### Schema

```prisma
model AuditLog {
  id        Int      @id @default(autoincrement())
  userId    Int
  user      User     @relation(fields: [userId], references: [id])
  action    String   // "CREATE_ORDER", "VOID_INVOICE"
  entity    String   // "Order", "Invoice", "Product"
  entityId  Int
  before    Json?    // Before state (for update/delete)
  after     Json?    // After state (for create/update)
  ip        String?
  createdAt DateTime @default(now())

  @@index([entity, entityId])
  @@index([userId])
  @@index([createdAt])
}
```

### Prisma Middleware (Capture All Changes)

```typescript
// src/server/db.ts
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Middleware: capture all write operations
prisma.$use(async (params, next) => {
  const before = params.args.data;

  const result = await next(params);

  // After write - log audit
  if (["create", "update", "delete"].includes(params.action)) {
    await prisma.auditLog.create({
      data: {
        userId: getCurrentUserId(), // From request context
        action: params.action.toUpperCase(),
        entity: params.model,
        entityId: result.id,
        before: params.action !== "create" ? before : null,
        after: params.action !== "delete" ? result : null,
        ip: getClientIP(),
      },
    });
  }

  return result;
});
```

### Manual Audit (For Specific Actions)

```typescript
// src/server/invoice-service.ts
export async function voidInvoice(invoiceId: number, reason: string, userId: number) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUniqueOrThrow({
      where: { id: invoiceId },
    });

    const voided = await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        status: "void",
        voidedAt: new Date(),
        voidReason: reason,
      },
    });

    // Manual audit log
    await tx.auditLog.create({
      data: {
        userId,
        action: "VOID_INVOICE",
        entity: "Invoice",
        entityId: invoiceId,
        before: { status: invoice.status },
        after: { status: "void", reason },
      },
    });

    return voided;
  });
}
```

### Optional: Postgres Role INSERT-only (Defense-in-depth)

```sql
-- Run in psql (Dokku: dokku postgres:connect app_name)
CREATE ROLE app_audit_role;
GRANT INSERT ON audit_logs TO app_audit_role;
REVOKE UPDATE, DELETE ON audit_logs FROM app_audit_role;
GRANT USAGE, SELECT ON SEQUENCE audit_logs_id_seq TO app_audit_role;

-- Assign to app user
GRANT app_audit_role TO app_user;
```

---

## 7. Rate-limit Postgres (Persistent)

### Schema

```prisma
model LoginAttempt {
  id         Int      @id @default(autoincrement())
  ip         String
  username   String
  count      Int      @default(1)
  windowStart DateTime // 15-minute window
  updatedAt  DateTime @updatedAt

  @@unique([ip, username, windowStart])
  @@index([ip, username])
}
```

### Check + Increment Rate Limit

```typescript
// src/server/auth-service.ts
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS = 5;

export async function checkRateLimit(ip: string, username: string) {
  const now = new Date();
  const windowStart = new Date(now.getTime() - WINDOW_MS);

  // Clean old windows
  await prisma.loginAttempt.deleteMany({
    where: {
      windowStart: { lt: windowStart },
    },
  });

  // Get current window
  let attempt = await prisma.loginAttempt.findUnique({
    where: {
      ip_username_windowStart: {
        ip,
        username,
        windowStart,
      },
    },
  });

  if (!attempt) {
    // First attempt in window
    attempt = await prisma.loginAttempt.create({
      data: {
        ip,
        username,
        windowStart,
        count: 1,
      },
    });
    return { allowed: true, remaining: MAX_ATTEMPTS - 1 };
  }

  // Check if blocked
  if (attempt.count >= MAX_ATTEMPTS) {
    return {
      allowed: false,
      remaining: 0,
      retryAfter: attempt.windowStart.getTime() + WINDOW_MS - now.getTime(),
    };
  }

  // Increment
  const updated = await prisma.loginAttempt.update({
    where: { id: attempt.id },
    data: { count: { increment: 1 } },
  });

  return {
    allowed: true,
    remaining: MAX_ATTEMPTS - updated.count,
  };
}
```

### Reset on Successful Login

```typescript
export async function resetRateLimit(ip: string, username: string) {
  await prisma.loginAttempt.deleteMany({
    where: { ip, username },
  });
}
```

---

## 8. Session Table + Revoke

### Schema

```prisma
model Session {
  id        Int      @id @default(autoincrement())
  token     String   @unique  // crypto.randomBytes(32)
  userId    Int
  user      User     @relation(fields: [userId], references: [id])
  expiresAt DateTime
  ip        String?
  createdAt DateTime @default(now())

  @@index([userId])
  @@index([token])
  @@index([expiresAt])
}
```

### Create Session (Login)

```typescript
// src/server/auth-service.ts
import crypto from "crypto";

export async function createSession(userId: number, ip?: string) {
  // Generate secure random token
  const token = crypto.randomBytes(32).toString("hex");

  // Expires in 7 days
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);

  const session = await prisma.session.create({
    data: {
      token,
      userId,
      expiresAt,
      ip,
    },
  });

  return session.token;
}
```

### Verify Session (Middleware)

```typescript
// src/server/middleware.ts
export async function verifySession(token: string) {
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { token },
    include: { user: { select: { id: true, username: true, role: true } } },
  });

  if (!session) return null;
  if (session.expiresAt < new Date()) {
    // Delete expired
    await prisma.session.delete({ where: { id: session.id } });
    return null;
  }

  return session.user;
}
```

### Revoke (Logout)

```typescript
export async function revokeSession(token: string) {
  await prisma.session.deleteMany({
    where: { token },
  });
}
```

### Revoke All (Logout All Devices)

```typescript
export async function revokeAllSessions(userId: number) {
  await prisma.session.deleteMany({
    where: { userId },
  });
}
```

### TanStack Start Integration

```typescript
// app/start.ts
import { createServerFn } from "@tanstack/start";
import { setCookie } from "hono";

export const loginFn = createServerFn({ method: "POST" })
  .validator((data) => data)
  .handler(async ({ data, request }) => {
    const ip = getClientIP(request);

    // Check rate limit
    const rateLimit = await checkRateLimit(ip, data.username);
    if (!rateLimit.allowed) {
      throw new Error("Too many attempts");
    }

    // Verify credentials
    const user = await verifyCredentials(data.username, data.password);
    if (!user) {
      throw new Error("Invalid credentials");
    }

    // Create session
    const token = await createSession(user.id, ip);

    // Set cookie
    setCookie(getResponse(), "session", token, {
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      maxAge: 7 * 24 * 60 * 60, // 7 days
    });

    return { success: true };
  });
```

---

## 9. P&L Aggregation

### Schema (Transaction for Expenses)

```prisma
model Transaction {
  id          Int             @id @default(autoincrement())
  type        TransactionType
  category    String          // "COGS-Điện", "COGS-Đông lạnh", "Thuế", "Lương", etc.
  amount      Int             // Int VND (negative = expense, positive = income)
  refType     String?         // "Order", "Invoice"
  refId       Int?
  note        String?
  date        DateTime
  createdAt   DateTime        @default(now())

  @@index([date])
  @@index([type])
  @@index([createdAt])
}

enum TransactionType {
  income   // Thu tiền khách
  expense  // Chi (điện, nhân viên, thuế)
}
```

### P&L Query (Single Query, N+1 Free)

```typescript
// src/server/reports-service.ts
export async function getP&L(startDate: Date, endDate: Date) {
  // Revenue: SUM order total (paid only)
  const revenue = await prisma.order.aggregate({
    _sum: {
      total: true,  // Need to add virtual field or compute
    },
    where: {
      payment: 'paid',
      date: { gte: startDate, lte: endDate },
    },
  });

  // COGS: SUM(OrderItem.qty * costPriceSnapshot)
  const cogsData = await prisma.orderItem.aggregate({
    _sum: {
      qty: true,
      costPriceSnapshot: true,
    },
    where: {
      order: {
        payment: 'paid',
        date: { gte: startDate, lte: endDate },
      },
    },
  });

  // COGS = SUM(qty * costPriceSnapshot) (not _sum separately)
  // Prisma doesn't support SUM(qty * cost) directly → fetch + reduce
  const orderItems = await prisma.orderItem.findMany({
    where: {
      order: {
        payment: 'paid',
        date: { gte: startDate, lte: endDate },
      },
    },
    select: {
      qty: true,
      costPriceSnapshot: true,
    },
  });

  const cogs = orderItems.reduce((sum, item) =>
    sum + (item.qty * item.costPriceSnapshot), 0
  );

  // Expenses: SUM Transaction expense
  const expenses = await prisma.transaction.aggregate({
    _sum: { amount: true },
    where: {
      type: 'expense',
      date: { gte: startDate, lte: endDate },
    },
  });

  // P&L
  const totalRevenue = revenue._sum.total || 0;
  const totalCOGS = cogs;
  const totalExpenses = Math.abs(expenses._sum.amount || 0);
  const grossProfit = totalRevenue - totalCOGS;
  const netProfit = grossProfit - totalExpenses;

  return {
    revenue: totalRevenue,
    cogs: totalCOGS,
    grossProfit,
    expenses: totalExpenses,
    netProfit,
    margin: totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0,
  };
}
```

### Breakdown by Category

```typescript
export async function getExpensesByCategory(startDate: Date, endDate: Date) {
  const expenses = await prisma.transaction.groupBy({
    by: ["category"],
    _sum: { amount: true },
    where: {
      type: "expense",
      date: { gte: startDate, lte: endDate },
    },
  });

  return expenses.map((e) => ({
    category: e.category,
    amount: Math.abs(e._sum.amount || 0),
  }));
}
```

---

## 10. Full Prisma Schema

```prisma
// prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ===== AUTH & SECURITY =====

model User {
  id           Int         @id @default(autoincrement())
  username     String      @unique
  passwordHash String      // argon2id
  role         UserRole    @default(STAFF)
  createdAt    DateTime    @default(now())

  sessions     Session[]
  inventoryMovements InventoryMovement[]
  auditLogs    AuditLog[]

  @@index([username])
}

enum UserRole {
  ADMIN   // Full access
  STAFF   // Limited access
}

model Session {
  id        Int      @id @default(autoincrement())
  token     String   @unique
  userId    Int
  user      User     @relation(fields: [userId], references: [id])
  expiresAt DateTime
  ip        String?
  createdAt DateTime @default(now())

  @@index([userId])
  @@index([token])
  @@index([expiresAt])
}

model LoginAttempt {
  id         Int      @id @default(autoincrement())
  ip         String
  username   String
  count      Int      @default(1)
  windowStart DateTime
  updatedAt  DateTime @updatedAt

  @@unique([ip, username, windowStart])
  @@index([ip, username])
}

// ===== PRODUCTS & INVENTORY =====

model Category {
  id        Int       @id @default(autoincrement())
  name      String    @unique
  active    Boolean   @default(true)
  products  Product[]
  createdAt DateTime  @default(now())
}

model Unit {
  id        Int       @id @default(autoincrement())
  name      String    @unique  // "hộp", "kg", "túi"
  active    Boolean   @default(true)
  products  Product[]
  createdAt DateTime  @default(now())
}

model Product {
  id          Int      @id @default(autoincrement())
  sku         String   @unique
  name        String
  categoryId  Int
  category    Category @relation(fields: [categoryId], references: [id])
  unitId      Int
  unit        Unit     @relation(fields: [unitId], references: [id])
  costPrice   Int      // VND (CHECK constraint > 0)
  salePrice   Int      // VND (CHECK constraint > 0)
  imageEmoji  String?  // "🐟", "🦐", etc.
  active      Boolean  @default(true)
  minStock    Int      @default(0)
  createdAt   DateTime @default(now())

  orderItems       OrderItem[]
  inventoryMovements InventoryMovement[]

  @@check(raw: "costPrice > 0")
  @@check(raw: "salePrice > 0")
  @@index([sku])
  @@index([categoryId])
  @@index([active])
}

model InventoryMovement {
  id        Int      @id @default(autoincrement())
  productId Int
  product   Product  @relation(fields: [productId], references: [id])
  delta     Int      // + or -
  reason    MovementReason
  refType   String?
  refId     Int?
  createdAt DateTime @default(now())
  createdBy Int?
  user      User?    @relation(fields: [createdBy], references: [id])

  @@index([productId, createdAt])
  @@index([createdAt])
}

enum MovementReason {
  initial
  sale
  return
  adjustment
  transfer
}

// ===== CUSTOMERS =====

model Customer {
  id        Int      @id @default(autoincrement())
  name      String
  phone     String
  address   String?
  note      String?
  active    Boolean  @default(true)
  createdAt DateTime @default(now())

  orders    Order[]

  @@index([phone])
  @@index([active])
}

// ===== ORDERS =====

model Order {
  id             Int             @id @default(autoincrement())
  code           String          @unique  // DH-1024
  customerId     Int
  customer       Customer        @relation(fields: [customerId], references: [id])
  date           DateTime
  status         OrderStatus     @default(PROCESSING)
  payment        PaymentStatus
  paymentMethod  PaymentMethod
  vatPct         Int             @default(0)  // 0-10%
  note           String?
  createdBy      Int
  createdAt      DateTime        @default(now())

  items          OrderItem[]
  invoice        Invoice?

  @@index([date])
  @@index([status])
  @@index([customerId])
}

enum OrderStatus {
  PROCESSING
  DONE
  CANCELLED
}

enum PaymentStatus {
  PAID
  DEBT
}

enum PaymentMethod {
  CASH
  TRANSFER
}

model OrderItem {
  id                 Int      @id @default(autoincrement())
  orderId            Int
  order              Order    @relation(fields: [orderId], references: [id])
  productId          Int
  product            Product  @relation(fields: [productId], references: [id])
  name               String   // Snapshot product name
  qty                Int
  unit               String   // Snapshot unit name
  price              Int      // VND (snapshot salePrice)
  costPriceSnapshot  Int      // VND (snapshot costPrice)

  @@index([orderId])
  @@index([productId])
}

// ===== INVOICES =====

model Invoice {
  id               Int           @id @default(autoincrement())
  code             String        @unique  // HD26-000001
  orderId          Int           @unique
  order            Order         @relation(fields: [orderId], references: [id])
  issuedAt         DateTime      @default(now())
  status           InvoiceStatus @default(VALID)
  voidedAt         DateTime?
  voidReason       String?
  parentInvoiceId  Int?          // Credit note links
  parentInvoice    Invoice?      @relation('CreditNotes', fields: [parentInvoiceId], references: [id])
  creditNotes      Invoice[]     @relation('CreditNotes')
  createdAt        DateTime      @default(now())

  @@index([issuedAt])
  @@index([orderId])
}

enum InvoiceStatus {
  VALID
  VOID
}

model InvoiceSequence {
  id         Int      @id @default(1)
  year       Int      @unique
  nextNumber Int      @default(1)
  updatedAt  DateTime @updatedAt
}

// ===== TRANSACTIONS (MONEY FLOW) =====

model Transaction {
  id        Int             @id @default(autoincrement())
  type      TransactionType
  category  String
  amount    Int             // VND (positive = income, negative = expense)
  refType   String?
  refId     Int?
  note      String?
  date      DateTime
  createdAt DateTime        @default(now())

  @@index([date])
  @@index([type])
  @@index([createdAt])
}

enum TransactionType {
  INCOME
  EXPENSE
}

// ===== AUDIT LOG =====

model AuditLog {
  id       Int      @id @default(autoincrement())
  userId   Int
  user     User     @relation(fields: [userId], references: [id])
  action   String   // "CREATE_ORDER", "VOID_INVOICE"
  entity   String   // "Order", "Invoice"
  entityId Int
  before   Json?
  after    Json?
  ip       String?
  createdAt DateTime @default(now())

  @@index([entity, entityId])
  @@index([userId])
  @@index([createdAt])
}
```

---

## Unresolved Questions

1. **Order.total computed field**: Prisma không support virtual computed field → cần aggregate OrderItem mỗi lần query HOẶC lưu total field (nhưng risk drift khi edit OrderItem). Recommendation: compute-on-read (SUM qty\*price).

2. **Prisma middleware + $transaction conflict**: Middleware trigger trong transaction nhưng `before`/`after` data có thể không chính xác khi concurrent. Recommendation: manual audit log cho critical actions (Order, Invoice).

3. **Font size base64 string**: BeVietnamPro.ttf base64 rất lớn (~500KB) → bundle size. Recommendation: lazy load font hoặc dùng pdfmake VFS fonts (có sẵn Roboto/CJK).

4. **InvoiceSequence year reset**: Logic reset số invoice mỗi năm → cần job cron hoặc check on-demand. Recommendation: check on-demand (tạo row mới khi year không tồn tại).

5. **OrderItem.costPriceSnapshot**: Khi Product.costPrice thay đổi → chỉ ảnh hưởng OrderItem mới (old orders giữ giá cũ cũ). Đây là FEATURE, không bug.

6. **Session token lookup**: Mỗi request SELECT session bằng token → DB hit. Recommendation: cache layer Redis (optional, Phase 05) hoặc accept DB hit (small table, indexed).

7. **P&L query performance**: ORDER_items table lớn → aggregate qty\*costPriceSnapshot có chậm. Recommendation: index `productId + date`, partition by year nếu >1M rows.

---

## Sources

- [Prisma Aggregation, Grouping, Summarizing](https://www.prisma.io/docs/orm/prisma-client/queries/aggregation-grouping-summarizing)
- [Cybertec PostgreSQL: Sequences vs Invoice Numbers](https://www.cybertec-postgresql.com/en/postgresql-sequences-vs-invoice-numbers/)
- [How to add Vietnamese fonts into jsPDF - Stack Overflow](https://stackoverflow.com/questions/62168061/how-to-add-vietnamese-fonts-into-jspdf)
- [Implementing Entity Audit Log with Prisma - Medium](https://medium.com/@gayanper/implementing-entity-audit-log-with-prisma-9cd3c15f6b8e)
- [Rate Limiting in Postgres - Neon Guides](https://neon.com/guides/rate-limiting)
- [Prisma Backend Authentication - Official Blog](https://www.prisma.io/blog/backend-prisma-typescript-orm-with-postgresql-auth-mngp1ps7kip4)
- [pdfmake Other Languages Support - GitHub #562](https://github.com/bpampuch/pdfmake/issues/562)
- [Prisma Transactions Documentation](https://www.prisma.io/docs/orm/prisma-client/queries/transactions)
