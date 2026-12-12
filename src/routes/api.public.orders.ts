// POST /api/public/orders — đặt hàng công khai từ storefront. Phase P1.
// KHÔNG auth. CORS exact-allowlist (strict — bắt buộc Origin hợp lệ, không cho no-Origin
// như GET products, vì đây là mutation). Rate-limit + strict Zod validate.
// Tạo Order{source:WEB, status:NEW} — KHÔNG trừ tồn/xuất hóa đơn (staff confirm sau, Phase 05).
import { createFileRoute } from "@tanstack/react-router";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db.server";
import {
  handleOptions,
  validateOrigin,
  corsJsonResponse,
  extractClientIP,
  checkRateLimit,
} from "@/server/public-api.server";
import { resolveCustomer, normalizePhone } from "@/server/customer-resolution.server";
import { generateOrderCode } from "@/server/order-sequence.server";
import { webOrderInputSchema } from "@/lib/types";
import { sendTelegramMessage } from "@/server/telegram-service.server";

const RATE_LIMIT_MAX = 5; // req/phút/IP — POST mutation, thấp hơn GET
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_BODY_BYTES = 8 * 1024; // 8KB — chặn payload abuse trước khi parse JSON

type OrderCreationResult = { orderCode: string; isNew: boolean };

async function findExistingByRequestId(requestId: string): Promise<string | null> {
  const existing = await prisma.order.findUnique({
    where: { webRequestId: requestId },
    select: { code: true },
  });
  return existing?.code ?? null;
}

async function createWebOrder(input: {
  customerName: string;
  customerPhone: string;
  address?: string;
  items: { productId: number; qty: number }[];
  note?: string;
  requestId: string;
}): Promise<OrderCreationResult> {
  return prisma.$transaction(async (tx) => {
    // 1. Idempotency re-check TRONG tx (đóng race giữa pre-check và create).
    const existingInTx = await tx.order.findUnique({
      where: { webRequestId: input.requestId },
      select: { code: true },
    });
    if (existingInTx) {
      return { orderCode: existingInTx.code, isNew: false };
    }

    // 2. Resolve customer (0/1/>1 match logic — cùng tx với order creation).
    const customerId = await resolveCustomer(tx, {
      name: input.customerName,
      phone: input.customerPhone,
      address: input.address,
    });

    // 3. Snapshot products từ DB — sort ID tăng dần (nhất quán với POS/confirm lock order,
    // dù ở đây chưa cần lock FOR UPDATE vì order NEW chưa trừ tồn/khóa gì).
    const productIds = [...new Set(input.items.map((i) => i.productId))].sort((a, b) => a - b);
    const products = await tx.product.findMany({
      where: { id: { in: productIds } },
      include: { unit: true },
    });
    const prodMap = new Map(products.map((p) => [p.id, p]));
    for (const item of input.items) {
      const p = prodMap.get(item.productId);
      if (!p) throw new Error(`Sản phẩm không tồn tại: id ${item.productId}`);
      if (!p.active) throw new Error(`Sản phẩm không còn kinh doanh: ${p.name}`);
    }

    // 4. Generate order code (OrderSequence FOR UPDATE — gap-free, dùng chung POS).
    const code = await generateOrderCode(tx);

    // 5. Create Order{source:WEB, status:NEW, createdBy:null} + OrderItems snapshot.
    const normalizedPhone = normalizePhone(input.customerPhone);
    await tx.order.create({
      data: {
        code,
        customerId,
        date: new Date(),
        status: "NEW",
        source: "WEB",
        payment: "DEBT",
        paymentMethod: "CASH",
        discount: 0,
        vatPct: 0,
        note: input.note ?? null,
        createdBy: null,
        webRequestId: input.requestId,
        recipientName: input.customerName,
        recipientPhone: normalizedPhone,
        deliveryAddress: input.address ?? null,
        items: {
          create: input.items.map((item) => {
            const p = prodMap.get(item.productId)!;
            return {
              productId: item.productId,
              name: p.name,
              qty: item.qty,
              unit: p.unit.name,
              price: p.salePrice,
              costPriceSnapshot: p.costPrice,
            };
          }),
        },
      },
    });

    return { orderCode: code, isNew: true };
  });
}

export const Route = createFileRoute("/api/public/orders")({
  server: {
    handlers: {
      OPTIONS: async ({ request }) => handleOptions(request),
      POST: async ({ request }) => {
        // CORS strict: mutation PHẢI có Origin hợp lệ (không cho no-Origin như GET products).
        const origin = validateOrigin(request);
        if (!origin) {
          return new Response(null, { status: 403 });
        }

        const ip = extractClientIP(request);
        const { allowed } = checkRateLimit(
          ip,
          "public-orders-post",
          RATE_LIMIT_MAX,
          RATE_LIMIT_WINDOW_MS,
        );
        if (!allowed) {
          return corsJsonResponse(origin, 429, { error: "Quá nhiều yêu cầu, thử lại sau" });
        }

        // Body size cap TRƯỚC KHI parse JSON (chặn payload abuse).
        const contentLength = request.headers.get("content-length");
        if (contentLength && Number(contentLength) > MAX_BODY_BYTES) {
          return corsJsonResponse(origin, 413, { error: "Payload quá lớn" });
        }
        const rawText = await request.text();
        if (new TextEncoder().encode(rawText).length > MAX_BODY_BYTES) {
          return corsJsonResponse(origin, 413, { error: "Payload quá lớn" });
        }

        let rawBody: unknown;
        try {
          rawBody = JSON.parse(rawText);
        } catch {
          return corsJsonResponse(origin, 400, { error: "Body không hợp lệ (JSON parse lỗi)" });
        }

        const parsed = webOrderInputSchema.safeParse(rawBody);
        if (!parsed.success) {
          return corsJsonResponse(origin, 400, {
            error: "Dữ liệu không hợp lệ",
            issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })),
          });
        }
        const data = parsed.data;

        // Idempotency pre-check cho phép retry an toàn sau mất response. KHÔNG lộ PII trong response.
        const preExisting = await findExistingByRequestId(data.requestId);
        if (preExisting) {
          return corsJsonResponse(origin, 200, { ok: true, orderCode: preExisting });
        }

        let result: OrderCreationResult;
        try {
          result = await createWebOrder({
            customerName: data.customerName,
            customerPhone: data.customerPhone,
            address: data.address,
            items: data.items,
            note: data.note,
            requestId: data.requestId,
          });
        } catch (err) {
          // Unique constraint race trên webRequestId (2 request đồng thời cùng requestId):
          // 1 thắng insert, cái còn lại catch P2002 → re-query trả cùng orderCode.
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            const raceCode = await findExistingByRequestId(data.requestId);
            if (raceCode) {
              return corsJsonResponse(origin, 200, { ok: true, orderCode: raceCode });
            }
          }
          const message = err instanceof Error ? err.message : "Không tạo được đơn hàng";
          return corsJsonResponse(origin, 400, { error: message });
        }

        // Post-commit Telegram notify — bounded (10s trong sendTelegramMessage), awaited,
        // KHÔNG rollback order nếu fail. Log failure, KHÔNG log raw PII ngoài code đơn.
        try {
          const notifyResult = await sendTelegramMessage(
            `Đơn hàng web mới: ${result.orderCode}\nKhách: ${data.customerName}\nSĐT: ${data.customerPhone}`,
          );
          if (!notifyResult.ok) {
            console.error(
              `[web-order] Telegram notify failed for ${result.orderCode}: ${notifyResult.reason}`,
            );
          }
        } catch (err) {
          console.error(`[web-order] Telegram notify threw for ${result.orderCode}:`, err);
        }

        return corsJsonResponse(origin, 200, { ok: true, orderCode: result.orderCode });
      },
    },
  },
});
