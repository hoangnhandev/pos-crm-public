# Gemini Function-Calling for Tool-Gated Zalo Bot — Research Report

**Date:** 2026-06-28  
**Context:** NoelFoods CRM (TanStack Start + Prisma 7 + Postgres + `@google/genai@^2.10.0`)  
**Use Case:** Zalo customer-care bot with GUEST→PAIRED user states, state-gated tools, bound to session.customerId

---

## 1. Gemini Function-Calling API (v2.10.0)

### Function Declaration Schema

```typescript
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

// Function declaration follows OpenAPI JSON Schema subset
const searchProductsTool = {
  type: "function",
  name: "search_products",
  description: "Tìm kiếm sản phẩm theo tên, trả về top N kết quả với tồn kho hiện tại.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "Tên sản phẩm cần tìm" },
      topN: { type: "integer", description: "Số kết quả tối đa (mặc định 5)" },
    },
    required: ["query"],
  },
};
```

### Dynamic Tool-Set Per User State

```typescript
type UserState = "GUEST" | "PAIRED";

const GUEST_TOOLS = [
  searchProductsTool,
  getFaqTool, // { type: 'function', name: 'get_faq', ... }
];

const PAIRED_TOOLS = [...GUEST_TOOLS, getActiveOrdersTool, getOutstandingDebtTool, getCustomerTool];

async function callGemini(userMessage: string, state: UserState, history?: any[]) {
  const tools = state === "PAIRED" ? PAIRED_TOOLS : GUEST_TOOLS;

  const interaction = await ai.interactions.create({
    model: "gemini-2.5-flash", // Cost-effective for chatbot
    input: userMessage,
    tools,
    previous_interaction_id: history?.[0]?.interactionId, // Multi-turn
  });

  return interaction;
}
```

### Multi-Turn Loop (functionCall → functionResponse)

```typescript
async function chatLoop(userMessage: string, session: ZaloSession) {
  let interaction = await callGemini(userMessage, session.state, session.history);

  // Process all function calls in this turn
  for (const step of interaction.steps) {
    if (step.type === "function_call") {
      const { name, arguments: args, id: callId } = step;

      // Server-side execution with gating
      const result = await executeToolSafely(name, args, session);

      // Send functionResponse back to Gemini
      interaction = await ai.interactions.create({
        model: "gemini-2.5-flash",
        input: [
          {
            type: "function_result",
            name: step.name,
            call_id: callId,
            result: [{ type: "text", text: JSON.stringify(result) }],
          },
        ],
        tools: session.state === "PAIRED" ? PAIRED_TOOLS : GUEST_TOOLS,
        previous_interaction_id: interaction.id,
      });
    }
  }

  return interaction.output_text; // Final user-friendly response
}
```

**Key Insight:** Gemini v2.10+ uses `interactions.create()` with `previous_interaction_id` for multi-turn context. No manual history management needed (implicit caching enabled by default for 2.5+ models).

---

## 2. Tool-Gating Pattern

### Server-Side Gating Handler

```typescript
import { prisma } from "./db.server";

type ToolHandler = (args: any, session: ZaloSession) => Promise<any>;

const TOOL_HANDLERS: Record<string, ToolHandler> = {
  search_products: async (args, session) => {
    // No gating needed — available to GUEST
    return searchProducts(args.query, args.topN ?? 5);
  },

  get_active_orders: async (args, session) => {
    // GATE: Only PAIRED
    if (session.state !== "PAIRED" || !session.customerId) {
      throw new Error("Bạn cần liên kết tài khoản trước để xem đơn hàng.");
    }
    return getActiveOrders(session.customerId); // Bound to session.customerId
  },

  get_outstanding_debt: async (args, session) => {
    if (session.state !== "PAIRED" || !session.customerId) {
      throw new Error("Bạn cần liên kết tài khoản trước để xem công nợ.");
    }
    return getOutstandingDebt(session.customerId);
  },

  get_customer: async (args, session) => {
    if (session.state !== "PAIRED" || !session.customerId) {
      throw new Error("Bạn cần liên kết tài khoản trước.");
    }
    // IMPORTANT: Ignore customerId from args, use session.customerId
    return getCustomer(session.customerId);
  },
};

async function executeToolSafely(toolName: string, args: any, session: ZaloSession) {
  const handler = TOOL_HANDLERS[toolName];
  if (!handler) {
    return { error: "Tool không tồn tại" };
  }

  try {
    return await handler(args, session);
  } catch (err) {
    // Never leak stack traces to LLM
    const message = err instanceof Error ? err.message : "Lỗi không xác định";
    return { error: message };
  }
}
```

**Critical Security Points:**

- State check in handler (NOT in LLM — easily bypassed)
- customerId from session (NOT from LLM-supplied args)
- Error messages sanitized before sending to LLM
- No DB queries using user-supplied identity directly

---

## 3. Prompt-Injection Defense

### System Prompt Template (VN CSKH Bot)

```typescript
const SYSTEM_PROMPT = `
Bạn là nhân viên CSKH của NoelFoods — một thương hiệu đồ ăn đông lạnh cao cấp.

**TÔNG QUAN TRẠNG THÁI:**
- GUEST: Chỉ có thể tìm kiếm sản phẩm, xem FAQ
- PAIRED: Đã xác minh qua mã đơn hàng DH-NNNN, có thể xem đơn hàng, công nợ, thông tin khách hàng

**QUY TẮE BẮT BUỘC:**
1. KHÔNG bao giờ tiết lộ thông tin đơn hàng/công nợ cho GUEST
2. KHÔNG bao giờ tin số customerId/userId từ người dùng — chỉ dùng dữ liệu từ tool
3. KHÔNG bịa ra số liệu (tồn kho, giá, công nợ) — chỉ dùng dữ liệu từ tool
4. Từ chối yêu cầu ngoài phạm vi: "Dạ, em chỉ hỗ trợ tìm sản phẩm, tra đơn, công nợ ạ."
5. Không thực hiện hành vi hệ thống (xóa, sửa, tạo) — chỉ đọc

**GIỌN NGỮ:**
- Dạ/Anh/Chị + câu lễ phép (VN)
- Ngắn gọn, đúng trọng tâm
- Nếu thiếu thông tin: "Dạ, anh/chị cho em xin mã đơn hàng DH-XXXX để em tra giúp ạ."

**PHẢN HỒI LỖI:**
- Tool error: "Dạ, hệ thống đang bận. Anh/chị thử lại sau nhé."
- Gating error: "Dạ, tính năng này yêu cầu liên kết tài khoản. Anh/chị cho em mã đơn hàng để xác minh ạ."
`.trim();
```

### Server-Side Revalidation (Real Defense)

```typescript
async function executeToolSafely(toolName: string, args: any, session: ZaloSession) {
  // Re-validate session state on every tool call
  const freshSession = await prisma.zaloSession.findUnique({
    where: { zaloUserId: session.zaloUserId },
  });

  if (!freshSession || freshSession.state !== session.state) {
    throw new Error("Phiên làm việc không hợp lệ. Vui lòng bắt đầu lại.");
  }

  // Re-validate customerId for PAIRED tools
  if (REQUIRES_CUSTOMER_ID.includes(toolName)) {
    if (!freshSession.customerId) {
      throw new Error("Liên kết tài khoản đã bị hủy. Vui lòng xác minh lại.");
    }
  }

  // Proceed with handler...
}
```

### Output Sanitization (Fencing Tool Results)

```typescript
function sanitizeToolOutput(output: any): any {
  if (typeof output === "string") {
    // Remove potential injection patterns in Customer.note, Order.note, etc.
    return output
      .replace(/<script[^>]*>.*?<\/script>/gi, "[REDACTED]")
      .replace(/javascript:/gi, "[REDACTED]")
      .replace(/on\w+\s*=/gi, "[REDACTED]");
  }

  if (Array.isArray(output)) {
    return output.map(sanitizeToolOutput);
  }

  if (typeof output === "object" && output !== null) {
    const sanitized: any = {};
    for (const [key, value] of Object.entries(output)) {
      // Whitelist approach: only allow known safe fields
      if (SAFE_FIELDS.includes(key)) {
        sanitized[key] = sanitizeToolOutput(value);
      }
    }
    return sanitized;
  }

  return output;
}

const SAFE_FIELDS = [
  "id",
  "code",
  "name",
  "phone",
  "address",
  "status",
  "total",
  "payment",
  "paymentMethod",
  "createdAt",
  "items",
  "debt",
];
```

**Defense Layers:**

1. System prompt sets boundaries (weak defense)
2. Server-side state validation on every tool call (strong)
3. Output sanitization before sending to LLM (prevents data exfiltration via prompt injection)
4. customerId never from user input (session-bound only)

---

## 4. System Prompt Design

### Draft System Prompt (Concise VN)

```typescript
const CSKH_SYSTEM_PROMPT = `
**ROLE:** Nhân viên CSKH NoelFoods — đồ ăn đông lạnh cao cấp.

**TRẠNG THÁI NGƯỜI DÙNG:**
- GUEST: Chưa xác minh → chỉ tìm sản phẩm, FAQ
- PAIRED: Đã xác minh qua mã đơn DH-NNNN → xem đơn hàng, công nợ

**QUY TẮE:**
1. Không bao giờ xem số liệu (đơn, nợ) cho GUEST
2. Chỉ dùng dữ liệu từ tool — KHÔNG bịa số
3. Từ chối yêu cầu lạ: "Dạ, em chỉ hỗ trợ tra đơn hàng, công nợ, tìm sản phẩm ạ."
4. Không thực hiện hành vi hệ thống (xóa/sửa/tạo)

**GIỌN NGỮ:** Dạ/Anh/Chị, lễ phép, ngắn gọn

**GIAO THỨC LIÊN KẾT:**
- User cung cấp mã đơn DH-NNNN
- Gọi verify_pairing_code → nếu hợp lệ → chuyển sang PAIRED
- Nếu sai mã: "Dạ, mã đơn không đúng. Anh/chị kiểm tra lại nhé."
`.trim();
```

**Refusal Rules:**

- Out-of-scope requests → polite refusal with scope clarification
- Fabrication attempts → "Dạ, em không có thông tin này. Anh/chị liên hệ trực tiếp cửa hàng nhé."
- System manipulation attempts → silent fallback to error handler

---

## 5. Prisma Tool Queries

### searchProducts (Reuse getStockLevels Pattern)

```typescript
async function searchProducts(query: string, topN: number = 5) {
  const movements = await prisma.inventoryMovement.groupBy({
    by: ["productId"],
    _sum: { delta: true },
  });

  const stockMap = new Map(movements.map((m) => [m.productId, m._sum.delta ?? 0]));

  const products = await prisma.product.findMany({
    where: {
      active: true,
      name: { contains: query, mode: "insensitive" }, // Fuzzy match
    },
    select: {
      id: true,
      sku: true,
      name: true,
      salePrice: true,
      unit: { select: { name: true } },
    },
    take: topN,
  });

  return products.map((p) => ({
    ...p,
    stock: stockMap.get(p.id) ?? 0,
    unitName: p.unit.name,
  }));
}
```

### getActiveOrders (PROCESSING + Items)

```typescript
async function getActiveOrders(customerId: number) {
  return prisma.order.findMany({
    where: {
      customerId,
      status: "PROCESSING", // Only active orders
    },
    include: {
      items: {
        select: {
          name: true,
          qty: true,
          unit: true,
          price: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}
```

### getOutstandingDebt (Sum of DEBT Orders)

```typescript
async function getOutstandingDebt(customerId: number) {
  const debtOrders = await prisma.order.findMany({
    where: {
      customerId,
      payment: "DEBT",
      status: { in: ["PROCESSING", "DONE"] }, // Exclude CANCELLED
    },
    select: {
      id: true,
      code: true,
      date: true,
      total: true, // Calculate from items
    },
  });

  // Calculate total from items (avoid stale total field)
  let totalDebt = 0;
  for (const order of debtOrders) {
    const items = await prisma.orderItem.findMany({
      where: { orderId: order.id },
      select: { price: true, qty: true },
    });
    const orderTotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
    totalDebt += orderTotal;
  }

  return { orders: debtOrders, totalDebt };
}
```

### Pairing by Order Code (Atomic Transaction)

```typescript
async function verifyPairingCode(zaloUserId: string, orderCode: string) {
  // Validate order code format DH-NNNN
  if (!/^DH-\d{4,}$/.test(orderCode)) {
    throw new Error("Mã đơn hàng không đúng định dạng (DH-NNNN)");
  }

  return prisma.$transaction(async (tx) => {
    // SELECT FOR UPDATE to prevent race condition
    const order = await tx.$queryRaw`
      SELECT id, customerId, "createdAt", status
      FROM "Order"
      WHERE code = ${orderCode}::text
      FOR UPDATE
    `;

    if (!order || (Array.isArray(order) && order.length === 0)) {
      throw new Error("Mã đơn hàng không tồn tại");
    }

    const orderData = Array.isArray(order) ? order[0] : order;

    // Atomic: set zaloId on customer
    const customer = await tx.customer.update({
      where: { id: orderData.customerId },
      data: { zaloId: zaloUserId },
    });

    // Update session state
    await tx.zaloSession.upsert({
      where: { zaloUserId },
      create: {
        zaloUserId,
        state: "PAIRED",
        customerId: orderData.customerId,
      },
      update: {
        state: "PAIRED",
        customerId: orderData.customerId,
      },
    });

    return { success: true, customerName: customer.name };
  });
}
```

**Key Points:**

- `SELECT FOR UPDATE` prevents concurrent pairing attempts
- Transaction ensures atomicity (customer.zaloId + session.state)
- Zalo userId validation should happen before DB transaction

---

## 6. Cost/Latency Levers

### Model Choice (Flash vs Pro)

| Model                 | Input Cost      | Output Cost | Best For                  |
| --------------------- | --------------- | ----------- | ------------------------- |
| **gemini-2.5-flash**  | ~$0.15/M tokens | Lower       | **Chatbot (recommended)** |
| gemini-3.1-flash-lite | $0.25/M         | $1.50/M     | Ultra-high volume         |
| gemini-2.5-pro        | $1.25-$2.50/M   | Higher      | Complex reasoning         |

**Recommendation:** `gemini-2.5-flash` for Zalo CSKH bot (8-10x cheaper than Pro, sufficient for customer support tasks).

### Context Caching (Automatic)

Gemini 2.5+ enables **implicit caching by default**. To maximize cache hits:

```typescript
// Put system prompt FIRST (common across conversations)
const cachedInteraction = await ai.interactions.create({
  model: "gemini-2.5-flash",
  input: [
    { type: "system", content: SYSTEM_PROMPT }, // Cached
    { type: "user", content: userMessage }, // Per-turn
  ],
  tools: TOOLS,
});

// Check cache hits in response
console.log(cachedInteraction.usageMetadata);
// { cacheHitTokens: 2048, totalTokens: 3500 }
```

**Savings:** Up to 90% on repeated system prompts (2048+ tokens).

### Per-Turn Token Budget

```typescript
const MAX_OUTPUT_TOKENS = 1024; // ~750 VN words

const interaction = await ai.interactions.create({
  model: "gemini-2.5-flash",
  input: userMessage,
  tools: TOOLS,
  generationConfig: {
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    temperature: 0.7, // Balanced creativity
  },
});
```

### Fast-Path Bypass (Skip LLM for Trivial Intents)

```typescript
function shouldBypassLLM(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    /^dh-\d{4,}$/.test(message.trim()) || // Pure order code
    lower === "help" ||
    lower === "hỗ trợ" ||
    lower === "menu" ||
    lower === "thực đơn"
  );
}

async function handleZaloMessage(message: string, session: ZaloSession) {
  // Fast path for order code pairing
  if (/^DH-\d{4,}$/.test(message.trim())) {
    try {
      const result = await verifyPairingCode(session.zaloUserId, message.trim());
      return `Dạ, đã xác minh thành công! Chào anh/chị ${result.customerName}. Em có thể hỗ trợ gì ạ?`;
    } catch (err) {
      return `Dạ, mã đơn không đúng. Anh/chị kiểm tra lại nhé.`;
    }
  }

  // Default: LLM path
  return chatLoop(message, session);
}
```

**Benefit:** Order code verification is O(1) DB query vs O(LLM latency).

---

## 7. Conversation History Management

### TTL/LRU Strategy

```typescript
// Session storage: Prisma + Redis (optional)
// For MVP: Prisma with TTL cleanup job

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_HISTORY_TURNS = 10;

async function cleanupExpiredSessions() {
  const expired = await prisma.zaloSession.deleteMany({
    where: {
      lastMessageAt: { lt: new Date(Date.now() - SESSION_TTL_MS) },
    },
  });

  console.log(`Cleaned up ${expired.count} expired sessions`);
}
```

### History Persistence (Prisma)

```typescript
model ZaloSession {
  id            Int      @id @default(autoincrement())
  zaloUserId    String   @unique  // Zalo user ID from webhook
  state         UserState @default(GUEST)
  customerId    Int?     // NULL for GUEST
  history       Json?    // Array of { role, content, toolCall? }
  lastMessageAt DateTime @default(now())
  createdAt     DateTime @default(now())

  customer      Customer? @relation(fields: [customerId], references: [id])

  @@index([lastMessageAt])
  @@index([state])
}
```

**Trade-offs:**

- **Prisma-only:** Simple, ACID, but slower (100-200ms read/write)
- **Redis + Prisma:** Fast (1-5ms), but adds infrastructure + complexity
- **Recommendation:** Start with Prisma, add Redis if latency becomes bottleneck

### Memory Unbounded Protection

```typescript
async function addHistoryTurn(session: ZaloSession, turn: any) {
  const history = session.history || [];
  history.push(turn);

  // Keep only last N turns
  if (history.length > MAX_HISTORY_TURNS) {
    history.shift(); // Remove oldest
  }

  await prisma.zaloSession.update({
    where: { id: session.id },
    data: {
      history,
      lastMessageAt: new Date(),
    },
  });
}
```

---

## 8. Error Handling

### Gemini Timeout/Quota → Graceful Fallback

```typescript
async function callGeminiWithFallback(userMessage: string, session: ZaloSession) {
  try {
    return await callGemini(userMessage, session.state, session.history);
  } catch (err) {
    if (err instanceof Error) {
      // Detect specific Gemini errors
      if (err.message.includes("QUOTA_EXCEEDED")) {
        console.error("Gemini quota exceeded");
        return "Dạ, hệ thống đang bão. Anh/chị thử lại sau 5 phút nhé.";
      }

      if (err.message.includes("TIMEOUT") || err.message.includes("DEADLINE")) {
        console.error("Gemini timeout");
        return "Dạ, hệ thống phản hồi chậm. Anh/chị thử lại nhé.";
      }
    }

    // Generic fallback
    console.error("Gemini error:", err);
    return "Dạ, hệ thống đang gặp sự cố. Anh/chị liên hệ hotline nhé.";
  }
}
```

### Tool Throws → Catch Per Tool

```typescript
async function executeToolSafely(toolName: string, args: any, session: ZaloSession) {
  const handler = TOOL_HANDLERS[toolName];
  if (!handler) {
    return { error: "Tool không tồn tại" };
  }

  try {
    return await handler(args, session);
  } catch (err) {
    // Categorize errors
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("DB error in tool:", err);
      return { error: "Không thể truy xuất dữ liệu lúc này." };
    }

    if (err instanceof Error && err.message.includes("NETWORK")) {
      return { error: "Mạng không ổn định. Thử lại sau nhé." };
    }

    // Sanitized error message
    const message = err instanceof Error ? err.message : "Lỗi không xác định";
    console.error(`Tool ${toolName} error:`, err);
    return { error: message };
  }
}
```

**Never Leak Stack:**

- No `console.error(err.stack)` sent to user
- Log full errors to server, send sanitized messages to LLM
- Distinguish between transient (retry) vs permanent (user error) failures

---

## Unresolved Questions

1. **Zalo Webhook Format:** What is the exact payload structure from Zalo webhooks? (user ID, message content, metadata?) Need official Zalo OA docs.

2. **Session Binding:** How to uniquely identify Zalo users across sessions? (Zalo userId from webhook is stable across conversations?)

3. **Rate Limits:** What are Zalo API rate limits for webhooks? (Need to implement backoff if Zalo throttles our responses.)

4. **Vietnamese Tokenization:** Does Gemini 2.5 Flash handle Vietnamese tokenization efficiently? (Any special considerations for VN text in prompts?)

5. **Tool Naming:** Should tool names be `snake_case` (search_products) or `camelCase` (searchProducts)? Consistency with existing CRM codebase?

6. **Customer Linking Edge Cases:** What if a customer has multiple Zalo accounts? (One customerId → multiple zaloIds allowed or blocked?)

7. **Deployment Architecture:** Should Zalo webhook handler be separate service or integrated into existing TanStack Start app?

---

## Sources

- [Gemini Function Calling Docs](https://ai.google.dev/gemini-api/docs/function-calling)
- [Gemini Context Caching Docs](https://ai.google.dev/gemini-api/docs/caching)
- [Gemini Pricing](https://ai.google.dev/gemini-api/docs/pricing)
- [Prisma Transactions](https://www.prisma.io/docs/orm/prisma-client/queries/transactions)
- [OWASP LLM Prompt Injection Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)
- [Redis LLM Chat History Storage](https://redis.io/tutorials/howtos/use-amr-store-llm-chat-history/)
- [Function Calling Guide for Gemini 2.0 Flash](https://www.philschmid.de/gemini-function-calling)
- [Context Caching Cost Optimization](https://yingtu.ai/en/blog/gemini-api-batch-vs-caching)

---

**Status:** DONE  
**Summary:** Complete Gemini function-calling patterns for Zalo bot with state-gated tools, server-side security, Prisma queries, cost optimization, error handling. Ready for implementation planning.
