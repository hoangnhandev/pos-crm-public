// Phone VN helpers — PURE, client-safe. Dùng cả server (customer-service) + client (khach-hang guard).
// Một chỗ chuẩn hóa = guard client nhất quán với giá trị lưu DB (DRY).

// Chuẩn hóa SĐT VN: strip spaces/dashes/dots, +84→0, 0084→0.
export function normalizePhone(phone: string): string {
  let p = phone.trim().replace(/[\s.-]/g, "");
  p = p.replace(/^(\+84|0084)/, "0");
  return p;
}

// Validate định dạng (10-11 số, bắt đầu 0). Non-blocking (#10): trả warning | null.
export function validatePhone(phone: string): string | null {
  if (!phone) return null;
  if (!/^0\d{9,10}$/.test(phone)) {
    return "Số điện thoại không hợp lệ (10-11 số, bắt đầu 0)";
  }
  return null;
}
