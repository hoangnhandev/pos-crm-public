// Customer CRUD server fns (createServerFn) — client-callable. Phase 03.
// Auth = getCurrentUser() đầu handler (default-deny). Schemas từ types.ts (client-safe).
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "@/server/db.server";
import { getCurrentUser } from "@/server/auth-service.server";
import { logAudit } from "@/server/audit.server";
import { normalizePhone, validatePhone, toCustomerDTO } from "@/server/customer-service.server";
import { customerInputSchema, customerUpdateSchema, idSchema, type CustomerDTO } from "@/lib/types";

export const getCustomers = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const rows = await prisma.customer.findMany({
    orderBy: { name: "asc" },
  });
  return rows.map(toCustomerDTO) as CustomerDTO[];
});

export const createCustomer = createServerFn({ method: "POST" })
  .validator((raw: unknown) => customerInputSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    const phoneWarn = validatePhone(data.phone);
    const row = await prisma.customer.create({
      data: {
        name: data.name,
        phone: normalizePhone(data.phone),
        address: data.address ?? null,
        note: data.note ?? null,
        tag: data.tag.toUpperCase() as "VIP" | "THUONG" | "LE",
      },
    });
    await logAudit({
      userId: user.id,
      action: "create_customer",
      entity: "Customer",
      entityId: String(row.id),
      meta: { name: row.name, phoneWarn },
    });
    return toCustomerDTO(row);
  });

export const updateCustomer = createServerFn({ method: "POST" })
  .validator((raw: unknown) => customerUpdateSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    const { id, ...patch } = data;
    const row = await prisma.customer.update({
      where: { id },
      data: {
        ...(patch.name !== undefined && { name: patch.name }),
        ...(patch.phone !== undefined && { phone: normalizePhone(patch.phone) }),
        ...(patch.address !== undefined && {
          address: patch.address ? patch.address : null,
        }),
        ...(patch.note !== undefined && { note: patch.note ? patch.note : null }),
        ...(patch.tag !== undefined && {
          tag: patch.tag.toUpperCase() as "VIP" | "THUONG" | "LE",
        }),
      },
    });
    await logAudit({
      userId: user.id,
      action: "update_customer",
      entity: "Customer",
      entityId: String(id),
    });
    return toCustomerDTO(row);
  });

export const deactivateCustomer = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    await prisma.customer.update({
      where: { id: data.id },
      data: { active: false },
    });
    await logAudit({
      userId: user.id,
      action: "deactivate_customer",
      entity: "Customer",
      entityId: String(data.id),
    });
    return { ok: true };
  });
