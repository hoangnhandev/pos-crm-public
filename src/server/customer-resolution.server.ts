// Customer resolution cho web order — Customer.phone KHÔNG unique trong schema hiện tại.
// KHÔNG BAO GIỜ dùng Prisma upsert theo phone (risk destructive identity overwrite). Phase P1.
import { Prisma } from "@prisma/client";

/**
 * Chuẩn hóa số điện thoại VN: trim khoảng trắng, +84 → 0.
 * Không tự thêm số 0 nếu thiếu — validate format đã xảy ra ở webOrderInputSchema (Zod).
 */
export function normalizePhone(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, "");
  if (trimmed.startsWith("+84")) return "0" + trimmed.slice(3);
  if (trimmed.startsWith("84") && trimmed.length > 9) return "0" + trimmed.slice(2);
  return trimmed;
}

export type ResolveCustomerInput = {
  name: string;
  phone: string; // đã normalize trước khi gọi (hoặc gọi normalizePhone trong hàm)
  address?: string;
};

/**
 * Resolve Customer cho đơn web — logic 0/1/>1 match theo phone (KHÔNG unique):
 *   0 match  → tạo Customer mới, tag='LE' (khách lẻ/vãng lai qua web)
 *   1 match  → tái dùng customer đó. Chỉ update address NẾU customer.address đang
 *              null/rỗng VÀ address được cung cấp. KHÔNG BAO GIỜ overwrite name hiện có
 *              (tránh sai identity nếu trùng SĐT nhưng khác người), KHÔNG overwrite
 *              address đã có sẵn.
 *   >1 match → ambiguous, tạo Customer mới (an toàn hơn merge nhầm identity).
 *
 * PHẢI gọi trong transaction `tx` (dùng chung tx với order creation — atomic).
 */
export async function resolveCustomer(
  tx: Prisma.TransactionClient,
  input: ResolveCustomerInput,
): Promise<number> {
  const phone = normalizePhone(input.phone);

  const matches = await tx.customer.findMany({
    where: { phone, active: true },
    take: 2,
    select: { id: true, name: true, address: true },
  });

  if (matches.length === 1) {
    const existing = matches[0];
    if ((!existing.address || existing.address.trim() === "") && input.address) {
      await tx.customer.update({
        where: { id: existing.id },
        data: { address: input.address },
      });
    }
    return existing.id;
  }

  // 0 hoặc >1 match → tạo mới (KHÔNG merge identity ambiguous).
  const created = await tx.customer.create({
    data: {
      name: input.name,
      phone,
      address: input.address ?? null,
      tag: "LE",
    },
    select: { id: true },
  });
  return created.id;
}
