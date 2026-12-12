// Normalize lỗi server-fn (TanStack createServerFn) cho UI client.
// Proxy nginx/Dokku mặc định trả HTML (413/5xx) hoặc fetch fail mạng → throw raw HTML/string
// xấu, hiển thị vào Alert khó hiểu. Convert → message tiếng Việt thân thiện. DRY (dùng mọi catch).
// Khác server-side sanitizer: src/server/sanitize-error.server.ts (mask secret trước khi gửi client).

const RE_HTML_PAGE = /<!doctype|<html|<head>|<center>nginx/i;

/** 413 — vượt `client_max_body_size` nginx (mặc định 1MB; ad-gen gửi 2 ảnh base64 ~21MB). */
function isPayloadTooLarge(lower: string): boolean {
  return (
    lower.includes("413") ||
    lower.includes("request entity too large") ||
    lower.includes("payload too large")
  );
}

/** Response là trang HTML → lỗi proxy/gateway (502/504…), KHÔNG phải lỗi nghiệp vụ app. */
function isHtmlPage(raw: string): boolean {
  return RE_HTML_PAGE.test(raw);
}

/** Fetch fail mạng (CORS / connection reset / DNS) — không tới được server. */
function isNetworkError(lower: string): boolean {
  return (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed") ||
    lower.includes("err_connection") ||
    lower.includes("err_name_not_resolved")
  );
}

/**
 * Mô tả lỗi server-fn thân thiện cho người dùng.
 * Thứ tự: 413 → trang HTML/proxy → mạng → giữ nguyên message app (đã tiếng Việt, cụ thể).
 */
export function describeServerFnError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  const lower = raw.toLowerCase();

  if (isPayloadTooLarge(lower))
    return "Dữ liệu gửi lên quá lớn (413). Giảm kích thước ảnh rồi thử lại, hoặc liên hệ nâng giới hạn server.";
  if (isHtmlPage(raw))
    return "Máy chủ/proxy trả về phản hồi lỗi (gateway). Thử lại sau, hoặc kiểm tra trạng thái server.";
  if (isNetworkError(lower))
    return "Không kết nối được tới máy chủ (lỗi mạng). Kiểm tra kết nối rồi thử lại.";

  return raw; // message app ném ra — giữ nguyên (đã tiếng Việt, cụ thể ngữ cảnh)
}
