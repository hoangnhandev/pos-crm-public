// Withly tool-calling capability probe (plan phase-01 step 0, [R1-arch GATE]).
// Verify router /chat/completions trả tool_calls khi gửi tools definition.
//   PASS  → phase-02 LLM function-calling path (loop tool_calls → dispatch).
//   FAIL  → phase-02 fallback manual keyword→tool dispatch.
// Run: `source .env && bun run scripts/probe-withly-tools.ts` (KHÔNG commit secret).
// Exit 0 = PASS, 1 = FAIL/ERROR.

const LLM_BASE_URL = (process.env.LLM_BASE_URL ?? "").replace(/\/+$/, "");
const LLM_API_KEY = process.env.LLM_API_KEY ?? "";
const LLM_CHAT_MODEL = process.env.LLM_CHAT_MODEL ?? "";

function fail(reason: string, detail?: unknown): never {
  console.error(`\n❌ FAIL — Withly KHÔNG support tool-calling (như dự kiến).`);
  console.error(`   Lý do: ${reason}`);
  if (detail !== undefined) console.error("   Chi tiết:", detail);
  console.error("   → phase-02 dùng fallback manual keyword→tool dispatch.");
  process.exit(1);
}

function pass(detail: unknown): never {
  console.log("\n✅ PASS — Withly HỖ TRỢ tool-calling.");
  console.log("   → phase-02 dùng LLM function-calling path (loop tool_calls → dispatch).");
  console.log("   Chi tiết:", detail);
  process.exit(0);
}

if (!LLM_BASE_URL || !LLM_API_KEY || !LLM_CHAT_MODEL) {
  fail("Thiếu env LLM_BASE_URL / LLM_API_KEY / LLM_CHAT_MODEL.");
}

// Tool definition OpenAI-compatible format.
const TOOLS = [
  {
    type: "function",
    function: {
      name: "get_time",
      description: "Lấy thời gian hiện tại.",
      parameters: { type: "object", properties: {} },
    },
  },
] as const;

const body = {
  model: LLM_CHAT_MODEL,
  stream: false,
  messages: [
    { role: "user", content: "What time is it now? You MUST use the get_time tool to answer." },
  ],
  tools: TOOLS,
  tool_choice: "auto",
};

const res = await fetch(`${LLM_BASE_URL}/chat/completions`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${LLM_API_KEY}` },
  body: JSON.stringify(body),
});

if (!res.ok) {
  const text = await res.text().catch(() => "");
  fail(`HTTP ${res.status} từ Withly router.`, text.slice(0, 300));
}

const json = (await res.json()) as {
  choices?: {
    message?: {
      tool_calls?: { id: string; function: { name: string; arguments: string } }[];
      content?: string;
    };
  }[];
};

const msg = json.choices?.[0]?.message;
const toolCalls = msg?.tool_calls;

if (!toolCalls || toolCalls.length === 0) {
  fail("Response KHÔNG có tool_calls (router strip field `tools` hoặc model ignore).", {
    content: msg?.content?.slice(0, 200),
  });
}

pass({
  model: LLM_CHAT_MODEL,
  toolCallCount: toolCalls.length,
  firstTool: toolCalls[0].function.name,
  arguments: toolCalls[0].function.arguments,
});
