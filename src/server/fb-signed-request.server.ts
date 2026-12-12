// FB signed_request parser — data-deletion callback (#11.1).
// Format: "<sigBase64url>.<payloadBase64url>". HMAC-SHA256 verify TRƯỚC parse payload
// (chống inject JSON). base64url (URL-safe), KHÔNG base64 standard. Plan phase-06.
import crypto from "node:crypto";

export interface ParsedSignedRequest {
  valid: boolean;
  userId?: string; // PSID cần xóa
  raw?: Record<string, unknown>;
}

function base64urlDecode(input: string): Buffer {
  // base64url → thêm padding cho base64 chuẩn.
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  return Buffer.from(input + pad, "base64url");
}

// Verify HMAC trên payloadB64 (RAW base64url string — KHÔNG decode trước sign, theo FB spec).
export function parseSignedRequest(sr: string, appSecret: string): ParsedSignedRequest {
  if (!appSecret || !sr || !sr.includes(".")) return { valid: false };
  const [sigB64, payloadB64] = sr.split(".");
  if (!sigB64 || !payloadB64) return { valid: false };
  const sig = base64urlDecode(sigB64);
  const expected = crypto.createHmac("sha256", appSecret).update(payloadB64, "utf8").digest();
  if (sig.length !== expected.length || !crypto.timingSafeEqual(sig, expected)) {
    return { valid: false };
  }
  try {
    const payload = JSON.parse(base64urlDecode(payloadB64).toString("utf8")) as Record<
      string,
      unknown
    >;
    return {
      valid: true,
      userId: typeof payload.user_id === "string" ? payload.user_id : undefined,
      raw: payload,
    };
  } catch {
    return { valid: false };
  }
}
