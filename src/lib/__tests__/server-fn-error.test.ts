// Unit: describeServerFnError — proxy/nginx trả HTML (413/5xx) hoặc fail mạng → message VN.
// Tách khỏi sanitize-error.server (server-side mask secret). #413 Đăng bài.
import { describe, it, expect } from "bun:test";
import { describeServerFnError } from "@/lib/server-fn-error";

describe("describeServerFnError", () => {
  // Lỗi thực tế user báo: trang HTML mặc định của nginx khi 413.
  const NGINX_413 =
    "<html> <head><title>413 Request Entity Too Large</title></head> <body> <center><h1>413 Request Entity Too Large</h1></center> <hr><center>nginx</center> </body> </html>";

  it("413 nginx HTML → thông báo giảm ảnh", () => {
    const m = describeServerFnError(new Error(NGINX_413));
    expect(m).toContain("413");
    expect(m).toContain("ảnh");
    expect(m).not.toContain("<html"); // KHÔNG leak HTML thô
  });

  it("'Request Entity Too Large' (text) → message 413", () => {
    expect(describeServerFnError(new Error("Request Entity Too Large"))).toContain("413");
  });

  it("HTML gateway (502, không có 413) → message gateway", () => {
    const m = describeServerFnError(
      new Error("<html><head><title>502 Bad Gateway</title></head><body>nginx</body></html>"),
    );
    expect(m).toContain("gateway");
  });

  it("lỗi mạng → message mạng", () => {
    expect(describeServerFnError(new Error("Failed to fetch"))).toContain("mạng");
  });

  it("message app tiếng Việt → giữ nguyên", () => {
    const app = "Không tải được ảnh sản phẩm — nhập thủ công.";
    expect(describeServerFnError(new Error(app))).toBe(app);
  });

  it("non-Error input → vẫn xử lý được", () => {
    expect(describeServerFnError("413 too large")).toContain("413");
    expect(describeServerFnError("Failed to fetch")).toContain("mạng");
  });
});
