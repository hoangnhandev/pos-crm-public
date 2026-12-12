// Fetch ảnh (URL R2 nội bộ/public) → base64 + mime. Server-only.
// Dùng chung: getProductAdImage (manual /dang-bai) + generateAndPublishAd (auto-post).
// Fetch server-side tránh CORS browser + đỡ bytes qua wire đến client.
export async function fetchImageAsBase64(url: string): Promise<{ b64: string; mime: string }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Không tải được ảnh (${res.status}).`);
  const buf = Buffer.from(await res.arrayBuffer());
  const lower = url.toLowerCase();
  const mime = lower.endsWith(".png")
    ? "image/png"
    : lower.endsWith(".jpg") || lower.endsWith(".jpeg")
      ? "image/jpeg"
      : "image/webp";
  return { b64: buf.toString("base64"), mime };
}
