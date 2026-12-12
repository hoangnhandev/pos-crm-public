// Telegram bot notify — best-effort (KHÔNG block tick nếu fail). Server-only.
// Env TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID optional — thiếu = skip notify (KHÔNG crash).
// Msg luôn qua maskSecrets (KHÔNG leak secret — scenario #49). Binding: plan phase-03.
import { maskSecrets } from "./sanitize-error.server";

export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

// Gửi text tới chat_id (env). Sanitize + cap 4096 (Telegram limit). Timeout 10s (KHÔNG treo tick).
export async function sendTelegramMessage(text: string): Promise<{ ok: boolean; reason?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { ok: false, reason: "not-configured" };
  const safe = maskSecrets(text).slice(0, 4096);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: safe }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { ok: false, reason: `telegram-${res.status}` };
    return { ok: true };
  } catch {
    return { ok: false, reason: "network" };
  }
}
