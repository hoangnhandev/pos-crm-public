// Admin server fns — audit log (read-only) + user mgmt. Phase 05.
// Mọi fn requireAdmin() (ADMIN-only). AuditLog append-only (KHÔNG có update/delete fn).
import { createServerFn } from "@tanstack/react-start";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db.server";
import { requireAdmin } from "@/server/auth-service.server";
import { logAudit } from "@/server/audit.server";
import {
  auditQuerySchema,
  updateUserRoleSchema,
  type AuditLogDTO,
  type AuditLogPage,
  type JsonValue,
  type UserDTO,
} from "@/lib/types";

export const getAuditLogs = createServerFn({ method: "GET" })
  .validator((raw: unknown) => auditQuerySchema.parse(raw))
  .handler(async ({ data }) => {
    await requireAdmin();
    const where: Prisma.AuditLogWhereInput = {};
    if (data.action) where.action = { contains: data.action };
    if (data.entity) where.entity = { contains: data.entity };
    if (data.userId) where.userId = data.userId;

    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: { user: { select: { username: true } } },
        orderBy: { createdAt: "desc" },
        skip: (data.page - 1) * data.pageSize,
        take: data.pageSize,
      }),
      prisma.auditLog.count({ where }),
    ]);

    const items: AuditLogDTO[] = rows.map((r) => ({
      id: r.id.toString(),
      userId: r.userId,
      username: r.user?.username ?? null,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      ip: r.ip,
      meta: (r.meta as JsonValue | null) ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
    return {
      items,
      total,
      page: data.page,
      pageSize: data.pageSize,
    } satisfies AuditLogPage;
  });

export const getUsers = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const rows = await prisma.user.findMany({
    select: { id: true, username: true, role: true, createdAt: true },
    orderBy: { id: "asc" },
  });
  return rows.map(
    (r): UserDTO => ({
      id: r.id,
      username: r.username,
      role: r.role,
      createdAt: r.createdAt.toISOString(),
    }),
  );
});

// Đổi vai trò user (ADMIN/STAFF). Admin-only (#49 compliance).
export const updateUserRole = createServerFn({ method: "POST" })
  .validator((raw: unknown) => updateUserRoleSchema.parse(raw))
  .handler(async ({ data }) => {
    const admin = await requireAdmin();
    const row = await prisma.user.update({
      where: { id: data.id },
      data: { role: data.role },
      select: { id: true, username: true, role: true, createdAt: true },
    });
    await logAudit({
      userId: admin.id,
      action: "update_user_role",
      entity: "User",
      entityId: String(row.id),
      meta: { after: data.role },
    });
    return {
      id: row.id,
      username: row.username,
      role: row.role,
      createdAt: row.createdAt.toISOString(),
    } satisfies UserDTO;
  });
