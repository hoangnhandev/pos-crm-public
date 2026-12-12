// PII masking + log wrapper. [R7-sec] raw SĐT KHÔNG bao giờ log ở bất kỳ sink nào.
// maskPii: SĐT VN (0xx...) + email local part. logBot: wrapper ép mask mọi output.
// Plan phase-04 F4. Riêng biệt vs sanitize-error.maskSecrets (secret masking) — compose cả 2.
import crypto from "node:crypto";

// SĐT VN 9-11 số bắt đầu 0 → first4***last4. Email local part → first1***@domain.
export function maskPii(text: string): string {
  return text
    .replace(/\b0\d{8,10}\b/g, (m) => m.slice(0, 4) + "***" + m.slice(-4))
    .replace(/([a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, "$1***@$2");
}

// Hash PSID (opaque, không PII nhưng hash cho audit correlation — nhất quán #11.2).
export function hashPsid(psid: string): string {
  return crypto.createHash("sha256").update(psid).digest("hex").slice(0, 8);
}

type Level = "info" | "warn" | "error";

function maskValue(v: unknown): string {
  if (typeof v === "string") return maskPii(v);
  try {
    return maskPii(JSON.stringify(v));
  } catch {
    return maskPii(String(v));
  }
}

// Wrapper ép mask — DÙNG THAY console.log/error raw khi log chứa message content.
export function logBot(level: Level, msg: string, ...rest: unknown[]): void {
  const maskedMsg = maskPii(msg);
  const maskedRest = rest.map(maskValue);
  if (level === "error") console.error(maskedMsg, ...maskedRest);
  else if (level === "warn") console.warn(maskedMsg, ...maskedRest);
  else console.log(maskedMsg, ...maskedRest);
}
