// Sanitize secret khỏi error message / text — KHÔNG leak key/Bearer/PAT/token.
// Dùng chung: marketing publishAdPost, telegram notify, AutoPostRun.error.
// Binding: scenario #49 CRITICAL (secret leak Telegram). Unit test phase 06.
export const SECRET_RE = /(Bearer|key|token|secret|password|api[-_]?key)\s*[:=]?\s*[^\s,]+/gi;

// Mask mọi secret pattern trong text → "<keyword>=***".
export function maskSecrets(text: string): string {
  return text.replace(SECRET_RE, "$1=***");
}

// Format error kèm ctx + mask secret + giới hạn độ dài (DB/Telegram field).
export function sanitizeError(e: unknown, ctx: string): string {
  const m = e instanceof Error ? e.message : String(e);
  return `${ctx} thất bại: ${maskSecrets(m).slice(0, 300)}`;
}
