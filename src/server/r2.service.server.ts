// Cloudflare R2 upload — server-only. Dùng NATIVE R2 API (Cloudflare API token, Bearer)
// thay vì S3-compatible API. Lý do: R2 S3 token (Access Key+Secret) bị reject 401 và Cloudflare
// không expose endpoint mint S3 token qua REST (chỉ dashboard) → chuyển sang native API +
// API token (quyền R2 Write). Gỡ luôn dep @aws-sdk/client-s3 (chỉ file này dùng).
// Bucket bật public (r2.dev) để Buffer fetch ảnh = R2_PUBLIC_BASE_URL.
//
// [GOTCHA] R2_API_TOKEN phải là token ACCOUNT-LEVEL "Workers R2 Storage Write" (scope account).
// Token OBJECT-LEVEL "Object Read & Write" (scope bucket) sẽ bị REST API reject 401
// {"code":10000,"Authentication Error"} → chỉ supported bởi S3-compatible API (SigV4), không REST.
// Ref: https://developers.cloudflare.com/r2/platform/troubleshooting/
import crypto from "node:crypto";

const R2_API_TOKEN = process.env.R2_API_TOKEN!;
const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID!;
const R2_BUCKET = process.env.R2_BUCKET!;
const R2_PUBLIC_BASE_URL = (process.env.R2_PUBLIC_BASE_URL ?? "").replace(/\/+$/, "");

// Native R2 "Upload Object": PUT .../objects/{key}, body = raw bytes. encodeURIComponent(key)
// để R2 decode đúng key có prefix "/" (vd ads/uuid.png). Đã verify end-to-end (upload + public URL 200).
const r2ObjectEndpoint = (key: string) =>
  `https://api.cloudflare.com/client/v4/accounts/${R2_ACCOUNT_ID}/r2/buckets/${R2_BUCKET}/objects/${encodeURIComponent(
    key,
  )}`;

// Upload ảnh base64 → R2 (native API), trả public URL persistent. Key = uuid (không đoán được).
// prefix: "ads" (mặc định, backward-compat) hoặc "products".
export async function uploadImage(
  b64: string,
  mime: string,
  prefix: "ads" | "products" = "ads",
): Promise<{ key: string; url: string }> {
  const ext = mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "webp";
  const key = `${prefix}/${crypto.randomUUID()}.${ext}`;
  const res = await fetch(r2ObjectEndpoint(key), {
    method: "PUT",
    headers: { Authorization: `Bearer ${R2_API_TOKEN}`, "Content-Type": mime },
    body: Buffer.from(b64, "base64"),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`R2 upload ${res.status}: ${detail.slice(0, 160)}`);
  }
  return { key, url: `${R2_PUBLIC_BASE_URL}/${key}` };
}
