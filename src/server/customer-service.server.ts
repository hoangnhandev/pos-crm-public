// Customer service — DTO adapter. Phase 03.
// normalizePhone/validatePhone tách sang src/lib/phone.ts (client-safe, DRY).
import type { Customer } from "@prisma/client";
import type { CustomerDTO } from "@/lib/types";

export { normalizePhone, validatePhone } from "@/lib/phone";

export function toCustomerDTO(row: Customer): CustomerDTO {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    address: row.address,
    note: row.note,
    tag: row.tag.toLowerCase() as "vip" | "thuong" | "le",
    active: row.active,
  };
}
