// Invoice list/void/credit-note server fns (createServerFn) — client-callable. Phase 03.
// Immutable: KHÔNG edit/delete. Void (mark + reason + audit). Credit note = invoice mới parentInvoiceId.
import { createServerFn } from "@tanstack/react-start";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db.server";
import { getCurrentUser, requireAdmin } from "@/server/auth-service.server";
import { logAudit } from "@/server/audit.server";
import { generateInvoiceNumber, toInvoiceDTO } from "@/server/invoice-service.server";
import { idSchema, voidInvoiceSchema, creditNoteSchema, type InvoiceDTO } from "@/lib/types";

export const getInvoices = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const rows = await prisma.invoice.findMany({
    include: { order: { include: { customer: true, items: true } } },
    orderBy: { issuedAt: "desc" },
  });
  return rows.map(toInvoiceDTO) as InvoiceDTO[];
});

export const getInvoice = createServerFn({ method: "GET" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => {
    await getCurrentUser();
    const row = await prisma.invoice.findUnique({
      where: { id: data.id },
      include: { order: { include: { customer: true, items: true } } },
    });
    if (!row) throw new Error("Không tìm thấy hóa đơn");
    return toInvoiceDTO(row);
  });

// Void hóa đơn (immutable — KHÔNG delete, mark VOID + reason + audit). #20.
export const voidInvoice = createServerFn({ method: "POST" })
  .validator((raw: unknown) => voidInvoiceSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await requireAdmin();
    const row = await prisma.invoice.findUniqueOrThrow({
      where: { id: data.invoiceId },
    });
    if (row.status === "VOID") throw new Error("Hóa đơn đã hủy");
    await prisma.invoice.update({
      where: { id: data.invoiceId },
      data: {
        status: "VOID",
        voidedAt: new Date(),
        voidReason: data.reason,
      },
    });
    await logAudit({
      userId: user.id,
      action: "void_invoice",
      entity: "Invoice",
      entityId: String(row.id),
      meta: { code: row.code, reason: data.reason },
    });
    return { ok: true };
  });

// Credit note: invoice mới parentInvoiceId → gốc (điều chỉnh giảm). Số gap-free mới. #54.
export const createCreditNote = createServerFn({ method: "POST" })
  .validator((raw: unknown) => creditNoteSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await requireAdmin();
    return prisma.$transaction(async (tx) => {
      const parent = await tx.invoice.findUniqueOrThrow({
        where: { id: data.parentInvoiceId },
        include: { order: true },
      });
      // Chỉ điều chỉnh trên hóa đơn gốc (parentInvoiceId null) còn VALID (#20/F10 integrity).
      if (parent.status === "VOID") {
        throw new Error("Không thể xuất điều chỉnh cho hóa đơn đã hủy");
      }
      if (parent.parentInvoiceId !== null) {
        throw new Error("Chỉ xuất điều chỉnh giảm trên hóa đơn gốc");
      }
      const code = await generateInvoiceNumber(tx);
      const credit = await tx.invoice.create({
        data: {
          code,
          orderId: parent.orderId,
          parentInvoiceId: parent.id,
          issuedAt: new Date(),
          status: "VALID",
          voidReason: data.reason ?? null,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "create_credit_note",
          entity: "Invoice",
          entityId: String(credit.id),
          meta: {
            parentInvoiceId: parent.id,
            parentCode: parent.code,
          } as Prisma.InputJsonValue,
        },
      });
      return { ok: true, invoiceId: credit.id, code };
    });
  });
