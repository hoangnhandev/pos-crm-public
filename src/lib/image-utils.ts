// Image helpers thuần (client-safe) — đọc file→base64, validate mime/size.
// Dùng chung: marketing (ad-generator) + catalog (product-form). Phase 03 (DRY).
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

export type Img = { b64: string; mime: string };

// Đọc Blob/File → base64 (strip data-url prefix) + mime.
export function readImage(blob: Blob): Promise<Img> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error("Không đọc được file."));
    r.onload = () => {
      const url = String(r.result ?? "");
      resolve({ b64: url.slice(url.indexOf(",") + 1), mime: blob.type || "image/png" });
    };
    r.readAsDataURL(blob);
  });
}

// Validate file ảnh (mime + size). Trả message lỗi HOẶC null. Dùng chung product/template.
export function validateImageFile(file: File): string | null {
  if (!(IMAGE_MIME as readonly string[]).includes(file.type)) return "Chỉ chấp nhận PNG/JPG/WebP.";
  if (file.size > IMAGE_MAX_BYTES)
    return `Ảnh quá lớn (>8MB): ${(file.size / 1024 / 1024).toFixed(1)}MB`;
  return null;
}
