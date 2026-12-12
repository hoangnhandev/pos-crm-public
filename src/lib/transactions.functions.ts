// Transaction CRUD server fns (income/expense). Phase 04. Auth = getCurrentUser().
// Transaction KHÔNG append-only (cho phép update/delete) nhưng AuditLog mọi thay đổi.
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "@/server/db.server";
import { getCurrentUser, requireAdmin } from "@/server/auth-service.server";
import { logAudit } from "@/server/audit.server";
import { toTransactionDTO } from "@/server/report-service.server";
import {
  transactionInputSchema,
  transactionUpdateSchema,
  idSchema,
  type TransactionDTO,
} from "@/lib/types";

export const getTransactions = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const rows = await prisma.transaction.findMany({ orderBy: { date: "desc" } });
  return rows.map(toTransactionDTO) as TransactionDTO[];
});

export const createTransaction = createServerFn({ method: "POST" })
  .validator((raw: unknown) => transactionInputSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    const row = await prisma.transaction.create({
      data: {
        type: data.type,
        category: data.category,
        amount: data.amount,
        date: new Date(data.date),
        note: data.note ?? null,
        createdBy: user.id,
      },
    });
    await logAudit({
      userId: user.id,
      action: "create_transaction",
      entity: "Transaction",
      entityId: String(row.id),
      meta: { type: row.type, amount: row.amount, category: row.category },
    });
    return toTransactionDTO(row);
  });

export const updateTransaction = createServerFn({ method: "POST" })
  .validator((raw: unknown) => transactionUpdateSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    const { id, date, ...patch } = data;
    const row = await prisma.transaction.update({
      where: { id },
      data: {
        ...(patch.type !== undefined && { type: patch.type }),
        ...(patch.category !== undefined && { category: patch.category }),
        ...(patch.amount !== undefined && { amount: patch.amount }),
        ...(patch.note !== undefined && { note: patch.note ?? null }),
        ...(date !== undefined && { date: new Date(date) }),
      },
    });
    await logAudit({
      userId: user.id,
      action: "update_transaction",
      entity: "Transaction",
      entityId: String(id),
    });
    return toTransactionDTO(row);
  });

export const deleteTransaction = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await requireAdmin();
    await prisma.transaction.delete({ where: { id: data.id } });
    await logAudit({
      userId: user.id,
      action: "delete_transaction",
      entity: "Transaction",
      entityId: String(data.id),
    });
    return { ok: true };
  });
