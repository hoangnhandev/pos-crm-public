// Shared DTOs + zod input schemas (client-safe, KHÔNG server deps).
// Schemas ở đây để .functions.ts import vào .validator() (builder chain, giữ trong
// client stub) mà không leak module server-only.
import { z } from "zod";
const ALT_TEXT_MAX = 200;
const IMAGE_MAX_B64_CHARS = 7 * 1024 * 1024;

// ===== DTOs (adapter mock shape) =====
export type CategoryDTO = { id: number; name: string; active: boolean };
export type UnitDTO = { id: number; name: string; active: boolean };
export type ProductDTO = {
  id: number;
  sku: string;
  name: string;
  categoryId: number;
  category: string; // tên category (adapter)
  unitId: number;
  unit: string;
  costPrice: number;
  salePrice: number;
  imageEmoji: string | null;
  imageUrl: string | null; // ảnh thật (R2). null → fallback emoji.
  active: boolean;
  minStock: number;
};
export type StockLevel = {
  productId: number;
  name: string;
  sku: string;
  stock: number;
  minStock: number;
  unit: string;
};
export type MovementDTO = {
  id: number;
  productId: number;
  delta: number;
  reason: string;
  refType: string | null;
  refId: number | null;
  note: string | null;
  createdAt: string;
  createdBy: number | null;
  username: string | null;
};

// ===== Input schemas =====
// MIME ảnh (PNG/JPG/WebP) — single source, dùng cho cả product + ad image.
const imageMimeSchema = z.string().regex(/^image\/(png|jpe?g|webp)$/, "Chỉ chấp nhận PNG/JPG/WebP");

// imageB64 ↔ imageMime phải đi cùng nhau (server quyết định imageUrl, KHÔNG tin client).
const refineProductImage = (
  data: { imageB64?: string; imageMime?: string },
  ctx: z.RefinementCtx,
) => {
  if (!!data.imageB64 !== !!data.imageMime) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["imageB64"],
      message: "Thiếu MIME ảnh hoặc thừa MIME mà không có dữ liệu ảnh.",
    });
  }
};

// Shape dùng chung cho create + update (DRY — tránh .partial() trên ZodEffects).
const productShape = {
  sku: z.string().trim().min(1, "SKU không được trống").max(64),
  name: z.string().trim().min(1, "Tên không được trống").max(200),
  categoryId: z.number().int().positive(),
  unitId: z.number().int().positive(),
  costPrice: z.number().int().min(0), // 0 = chưa có vốn (warning #52, KHÔNG block)
  salePrice: z.number().int().positive("Giá bán phải > 0"),
  imageEmoji: z.string().max(16).nullable().optional(),
  imageB64: z.string().max(IMAGE_MAX_B64_CHARS).optional(),
  imageMime: imageMimeSchema.optional(),
  minStock: z.number().int().min(0).default(0),
};

export const productInputSchema = z.object(productShape).superRefine(refineProductImage);
export type ProductInput = z.infer<typeof productInputSchema>;

export const productUpdateSchema = z
  .object(productShape)
  .partial()
  .extend({ id: z.number().int().positive() })
  .superRefine(refineProductImage);

export const adjustmentSchema = z.object({
  productId: z.number().int().positive(),
  qty: z.number().int().positive("Số lượng phải > 0"),
  reason: z.enum(["Rã đông", "Hư hỏng", "Hao hụt", "Khác"]),
  note: z.string().max(500).optional(),
});

export const initialStockSchema = z.object({
  productId: z.number().int().positive(),
  qty: z.number().int().positive(),
});

export const idSchema = z.object({ id: z.number().int().positive() });

// Category & Unit CRUD input schemas (catalog management dialog). DRY — cùng shape.
export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "Tên không được trống").max(100),
});
export const categoryUpdateSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1, "Tên không được trống").max(100),
});
export const unitInputSchema = z.object({
  name: z.string().trim().min(1, "Tên không được trống").max(32),
});
export const unitUpdateSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1, "Tên không được trống").max(32),
});
export const movementQuerySchema = z.object({
  productId: z.number().int().positive(),
});

// ===== Phase 03: Customer / Order / Invoice DTOs =====
export type CustomerDTO = {
  id: number;
  name: string;
  phone: string;
  address: string | null;
  note: string | null;
  tag: "vip" | "thuong" | "le"; // lowercase client form; server maps to/from CustomerTag enum
  active: boolean;
};

export type OrderItemDTO = {
  id: number;
  productId: number;
  name: string;
  qty: number;
  unit: string;
  price: number; // salePrice snapshot
  costPriceSnapshot: number;
};

// Order + items + customer + invoice (dùng cho list + detail).
export type OrderDTO = {
  id: number;
  code: string;
  customerId: number;
  customerName: string;
  customerPhone: string;
  date: string; // ISO
  status: "NEW" | "PROCESSING" | "DONE" | "CANCELLED";
  source: "POS" | "WEB";
  payment: "PAID" | "DEBT";
  paymentMethod: "CASH" | "TRANSFER";
  discount: number;
  vatPct: number;
  note: string | null;
  items: OrderItemDTO[];
  invoiceCode: string | null;
  webRequestId: string | null;
  recipientName: string | null;
  recipientPhone: string | null;
  deliveryAddress: string | null;
};

// Invoice + order snapshot (dùng cho list + PDF).
export type InvoiceDTO = {
  id: number;
  code: string;
  orderId: number;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string | null;
  issuedAt: string; // ISO
  status: "VALID" | "VOID";
  voidedAt: string | null;
  voidReason: string | null;
  parentInvoiceId: number | null;
  total: number; // tổng tiền đơn (compute từ items + discount + vat)
};

// createOrder input. Client gửi {productId, qty} — server snapshot giá từ DB lock
// (KHÔNG tin price client). payment default PAID (POS = quầy). DEBT track Phase 04.
export const createOrderSchema = z.object({
  customerId: z.number().int().positive(),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        qty: z.number().int().positive("Số lượng phải > 0"),
        price: z.number().int().nonnegative().optional(),
      }),
    )
    .min(1, "Đơn hàng phải có ít nhất 1 mặt hàng"),
  payment: z.enum(["PAID", "DEBT"]).default("PAID"),
  paymentMethod: z
    .enum(["cash", "transfer"])
    .transform((v) => v.toUpperCase() as "CASH" | "TRANSFER"),
  vatPct: z.number().int().min(0).max(100).default(0),
  discount: z.number().int().min(0).default(0),
  note: z.string().trim().max(1000).optional(),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const cancelOrderSchema = z.object({
  orderId: z.number().int().positive(),
  reason: z.string().trim().max(500).optional(),
});

export const voidInvoiceSchema = z.object({
  invoiceId: z.number().int().positive(),
  reason: z.string().trim().min(1, "Lý do không được trống").max(500),
});

export const creditNoteSchema = z.object({
  parentInvoiceId: z.number().int().positive(),
  reason: z.string().trim().max(500).optional(),
});

export const customerInputSchema = z.object({
  name: z.string().trim().min(1, "Tên không được trống").max(200),
  phone: z.string().trim().max(32).default(""),
  address: z.string().trim().max(500).optional(),
  note: z.string().trim().max(500).optional(),
  tag: z.enum(["vip", "thuong", "le"]).default("thuong"),
});
export type CustomerInput = z.infer<typeof customerInputSchema>;

export const customerUpdateSchema = customerInputSchema
  .partial()
  .extend({ id: z.number().int().positive() });

// Lọc đơn/hóa đơn hiện làm client-side (don-hang/hoa-don). 1 admin, dữ liệu nhỏ → YAGNI server filter.

// ===== Phase 04: Money Flow / Reports =====
export type TransactionDTO = {
  id: number;
  type: "INCOME" | "EXPENSE";
  category: string;
  amount: number;
  refType: string | null;
  refId: number | null;
  note: string | null;
  date: string; // ISO
  createdBy: number;
  createdAt: string; // ISO
};

export type PnLResult = {
  revenue: number;
  cogs: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
  margin: number; // %
};

export type DashboardSummary = {
  revenueToday: number;
  revenueMonth: number;
  ordersToday: number;
  lowStockCount: number;
  outstandingDebt: number;
};

export type ExpenseByCategory = { category: string; amount: number };
export type RevenueByDay = { date: string; revenue: number; cogs: number; profit: number };
export type OutstandingDebt = {
  orderId: number;
  orderCode: string;
  customerName: string;
  date: string;
  total: number;
};

export const transactionInputSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]),
  category: z.string().trim().min(1, "Danh mục không được trống").max(64),
  amount: z.number().int().positive("Số tiền phải > 0"),
  date: z.string().min(1), // ISO (yyyy-mm-dd hoặc full)
  note: z.string().trim().max(500).optional(),
});
export type TransactionInput = z.infer<typeof transactionInputSchema>;
export const transactionUpdateSchema = transactionInputSchema
  .partial()
  .extend({ id: z.number().int().positive() });

// Range cho báo cáo (start/end ISO).
export const rangeSchema = z.object({
  start: z.string().min(1),
  end: z.string().min(1),
});
export const revenueByDaySchema = z.object({
  days: z.number().int().min(1).max(90).default(7),
  start: z.string().optional(),
  end: z.string().optional(),
});

// ===== Phase 05: Admin (audit log, user mgmt) =====
// JSON-safe (đệ quy) — TanStack createServerFn yêu cầu return type serialize được (no unknown).
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type AuditLogDTO = {
  id: string;
  userId: number | null;
  username: string | null;
  action: string;
  entity: string | null;
  entityId: string | null;
  ip: string | null;
  meta: JsonValue | null;
  createdAt: string;
};

export type UserDTO = {
  id: number;
  username: string;
  role: "ADMIN" | "STAFF";
  createdAt: string;
};

export type AuditLogPage = {
  items: AuditLogDTO[];
  total: number;
  page: number;
  pageSize: number;
};

export const updateUserRoleSchema = z.object({
  id: z.number().int().positive(),
  role: z.enum(["ADMIN", "STAFF"]),
});

export const auditQuerySchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
  action: z.string().trim().optional(),
  entity: z.string().trim().optional(),
  userId: z.number().int().positive().optional(),
});

// ===== Phase 06: Marketing — Facebook Ad Generator (Gemini + R2 + Buffer) =====
export type ChannelDTO = { id: string; name: string; service: string };
export type AdImageDTO = { imageB64: string; imageMime: string };

// Ad picker (trang /dang-bai): option dropdown + ảnh SP fetch server-side (tránh CORS R2).
export type ProductAdOption = { id: number; name: string; imageUrl: string | null };
export type ProductAdImage = { name: string; b64: string; mime: string };

// Phân biệt step fail để UI báo đúng (R2 vs Buffer). JsonValue-serializable.
export type PublishResult =
  | { ok: true; postId: string; dueAt?: string }
  | { ok: false; step: "r2" | "buffer"; message: string };

export const generateAdImageSchema = z.object({
  productB64: z.string().min(1).max(IMAGE_MAX_B64_CHARS),
  productMime: imageMimeSchema,
  templateB64: z.string().min(1).max(IMAGE_MAX_B64_CHARS),
  templateMime: imageMimeSchema,
  productName: z.string().trim().max(200).optional(), // tên SP hiển thị trên ảnh
  prompt: z.string().trim().min(1, "Prompt không được trống").max(2000),
});
export type GenerateAdImageInput = z.infer<typeof generateAdImageSchema>;

// customScheduled BẮT BUỘC dueAt — encode trong schema (single source), không cần handler check.
export const publishAdPostSchema = z
  .object({
    imageB64: z.string().min(1).max(IMAGE_MAX_B64_CHARS),
    imageMime: imageMimeSchema,
    caption: z.string().trim().min(1, "Caption không được trống").max(5000),
    channelId: z.string().min(1, "Chưa chọn kênh Facebook"),
    altText: z.string().trim().max(ALT_TEXT_MAX).optional(),
    mode: z.enum(["shareNow", "customScheduled"]),
    dueAt: z.string().datetime().optional(), // ISO UTC
  })
  .superRefine((val, ctx) => {
    if (val.mode === "customScheduled" && !val.dueAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Chưa chọn thời gian lên lịch",
        path: ["dueAt"],
      });
    }
  });
export type PublishAdPostInput = z.infer<typeof publishAdPostSchema>;

export const generateCaptionSchema = z.object({
  productB64: z.string().min(1).max(IMAGE_MAX_B64_CHARS),
  productMime: imageMimeSchema,
  productName: z.string().trim().max(200).optional(),
  prompt: z.string().trim().min(1).max(2000),
});
export type GenerateCaptionInput = z.infer<typeof generateCaptionSchema>;
export type CaptionDTO = { caption: string; altText: string };

// ===== Phase 06.1: Auto-Daily-Post — schedule CRUD + run history =====
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/; // HH:mm local (Asia/Ho_Chi_Minh)
export const scheduleInputSchema = z
  .object({
    id: z.number().int().optional(),
    channelId: z.string().min(1, "Chọn kênh Facebook"),
    prompt: z.string().trim().min(10, "Prompt tối thiểu 10 ký tự").max(2000),
    frequency: z.enum(["DAILY", "WEEKLY"]),
    daysOfWeek: z.array(z.number().int().min(0).max(6)), // 0=CN..6=T7
    times: z
      .array(z.string().regex(TIME_RE, "Giờ sai định dạng HH:mm"))
      .min(1, "Phải có ≥1 giờ")
      .max(4, "Tối đa 4 giờ/ngày"),
  })
  .refine((d) => d.frequency !== "WEEKLY" || d.daysOfWeek.length >= 1, {
    message: "WEEKLY cần ≥1 ngày trong tuần",
    path: ["daysOfWeek"],
  });
export type ScheduleInput = z.infer<typeof scheduleInputSchema>;

// DTO (client-safe, JSON-serializable) cho schedule + run.
export type ScheduleDTO = {
  id: number;
  channelId: string;
  prompt: string;
  frequency: "DAILY" | "WEEKLY";
  daysOfWeek: number[];
  times: string[];
  active: boolean;
  nextDueAt: string | null; // ISO
  lastRunAt: string | null; // ISO
  createdAt: string; // ISO
};
export type AutoPostRunStatus = "PENDING" | "SUCCESS" | "FAILED" | "SKIPPED";
export type AutoPostRunDTO = {
  id: string; // BigInt → string (JSON-safe)
  scheduleId: number;
  productId: number | null;
  productName: string | null;
  status: AutoPostRunStatus;
  postId: string | null;
  imageUrl: string | null;
  error: string | null;
  createdAt: string; // ISO
};

// ===== Storefront Phase P1: Public Products & Orders API =====
// PublicProductDTO — KHÔNG lộ costPrice/stock. Dùng cho GET /api/public/products.
export type PublicProductDTO = {
  id: number;
  name: string;
  price: number; // salePrice
  imageUrl: string | null;
  category: string | null;
  unit: string;
};

// webOrderInputSchema — input POST /api/public/orders. .strict() reject field lạ.
// requestId: UUID idempotency key (client sinh, gửi lại nguyên khi retry mạng).
// customerPhone: VN format bắt đầu 0, 9-14 số (regex ^0\d{8,13}$ → tổng 9-14 ký tự).
export const webOrderInputSchema = z
  .object({
    customerName: z.string().trim().min(1).max(100),
    customerPhone: z
      .string()
      .trim()
      .min(9)
      .max(15)
      .regex(/^0\d{8,13}$/, "Số điện thoại không hợp lệ"),
    address: z.string().trim().max(500).optional(),
    items: z
      .array(
        z.object({
          productId: z.number().int().positive(),
          qty: z.number().int().min(1).max(99),
        }),
      )
      .min(1)
      .max(20)
      .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, {
        message: "Sản phẩm bị trùng lặp trong đơn hàng",
      }),
    note: z.string().trim().max(500).optional(),
    requestId: z.string().uuid(),
  })
  .strict();
export type WebOrderInput = z.infer<typeof webOrderInputSchema>;

// ===== Storefront Phase P5: CRM web-order confirmation workflow =====
export const confirmWebOrderSchema = z.object({
  orderId: z.number().int().positive(),
});
export type ConfirmWebOrderInput = z.infer<typeof confirmWebOrderSchema>;

export const rejectWebOrderSchema = z.object({
  orderId: z.number().int().positive(),
  reason: z.string().trim().max(500).optional(),
});
export type RejectWebOrderInput = z.infer<typeof rejectWebOrderSchema>;

// ===== Cong no (Debt) & Bao cao (Report) DTOs & Schemas =====
export type DebtAgingBucketKey = "0-30" | "31-60" | "61-90" | ">90";

export type DebtAgingBucket = {
  bucket: DebtAgingBucketKey;
  amount: number;
  orderCount: number;
  customerCount: number;
};

export type DebtCustomerRow = {
  customerId: number;
  name: string;
  phone: string;
  address: string | null;
  active: boolean; // khách ngưng hoạt động vẫn nằm trong bảng tổng nợ (đánh dấu rõ)
  tag: "VIP" | "THUONG" | "LE";
  totalDebt: number;
  oldestOrderDate: string; // ISO
  ageDays: number;
  lastCollectionDate: string | null; // ISO
  unpaidOrderCount: number;
};

export type DebtLedgerDTO = {
  asOf: string; // ISO
  totalDebt: number;
  customerCount: number;
  overdueDebt: number;
  overdueCustomerCount: number;
  orderCount: number;
  aging: DebtAgingBucket[];
  customers: DebtCustomerRow[];
};

export type DebtCustomerOrderItem = {
  orderId: number;
  code: string;
  date: string;
  paymentMethod: "CASH" | "TRANSFER";
  total: number;
  ageDays: number;
};

export type DebtCustomerDetailDTO = {
  customerId: number;
  name: string;
  phone: string;
  address: string | null;
  active: boolean;
  tag: "VIP" | "THUONG" | "LE";
  totalDebt: number;
  oldestOrderDate: string | null;
  ageDays: number;
  lastCollectionDate: string | null;
  orders: DebtCustomerOrderItem[];
};

export const settleDebtSchema = z.object({
  orderIds: z.array(z.number().int().positive()).min(1, "Phải chọn ít nhất 1 đơn hàng"),
  date: z.string().min(1, "Ngày thu không được trống"),
  paymentMethod: z.enum(["CASH", "TRANSFER"]),
  note: z.string().max(500).optional(),
});
export type SettleDebtInput = z.infer<typeof settleDebtSchema>;

export type TopProductRow = {
  productId: number;
  name: string;
  unit: string;
  qty: number;
  revenue: number;
  sharePct: number;
};

export type PnLComparisonDTO = {
  currentRange: { start: string; end: string };
  previousRange: { start: string; end: string };
  current: PnLResult;
  previous: PnLResult;
  delta: {
    revenuePct: number | null;
    cogsPct: number | null;
    grossProfitPct: number | null;
    marginDiff: number; // percentage points difference
    expensesPct: number | null;
    netProfitPct: number | null;
  };
};
