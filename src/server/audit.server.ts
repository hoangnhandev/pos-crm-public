// Audit log helper — append-only (Phase 01). Dùng cho login/logout + Phase 02-04 actions.
// Best-effort: lỗi ghi audit KHÔNG làm fail nghiệp vụ chính.
import { type Prisma } from "@prisma/client";
import { prisma } from "./db.server";

type AuditInput = {
  userId?: number | null;
  action: string; // vd: "login_success", "logout", "create_order"
  entity?: string | null; // vd: "Order"
  entityId?: string | null;
  ip?: string | null;
  meta?: Record<string, unknown> | null;
};

export async function logAudit(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        action: input.action,
        entity: input.entity ?? null,
        entityId: input.entityId ?? null,
        ip: input.ip ?? null,
        meta: (input.meta ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  } catch (e) {
    console.error("[audit] log failed:", e);
  }
}
