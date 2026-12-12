// Catalog CRUD server fns (Category + Unit) — client-callable. Phase 02+.
// DRY: category & unit cùng shape {name}, ref bởi Product. Auth = getCurrentUser() default-deny.
// Deactivate bị CHẶN nếu còn Product active tham chiếu (referential integrity).
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "@/server/db.server";
import { getCurrentUser } from "@/server/auth-service.server";
import { countActiveProductsByCatalog, type CatalogKind } from "@/server/catalog-service.server";
import { logAudit } from "@/server/audit.server";
import {
  categoryInputSchema,
  categoryUpdateSchema,
  unitInputSchema,
  unitUpdateSchema,
  idSchema,
  type CategoryDTO,
  type UnitDTO,
} from "@/lib/types";

// Throw Error có statusCode (client đọc message; HTTP code cho SSR/proxy).
function fail(statusCode: number, message: string): never {
  const err = new Error(message);
  (err as Error & { statusCode: number }).statusCode = statusCode;
  throw err;
}

// ===== Manageable getters (ALL incl. inactive — cho dialog quản lý) =====
// KHÁC getCategories/getUnits (active-only, cho product dropdown).
export const getManageableCategories = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  return prisma.category.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, active: true },
  }) as Promise<CategoryDTO[]>;
});

export const getManageableUnits = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  return prisma.unit.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, active: true },
  }) as Promise<UnitDTO[]>;
});

// ===== Generic write helpers (DRY — dùng cho cả category & unit) =====
// Inline ternary ở mỗi call site (KHÔNG union delegate) — TS không hợp nhất signature Prisma.
const SEL = { id: true, name: true, active: true } as const;
type CatalogRow = { id: number; name: string; active: boolean };

function auditEntity(kind: CatalogKind) {
  return kind === "category" ? "Category" : "Unit";
}

async function createCatalogRow(kind: CatalogKind, name: string): Promise<CatalogRow> {
  const user = await getCurrentUser();
  const row =
    kind === "category"
      ? await prisma.category.create({ data: { name }, select: SEL })
      : await prisma.unit.create({ data: { name }, select: SEL });
  await logAudit({
    userId: user.id,
    action: `create_${kind}`,
    entity: auditEntity(kind),
    entityId: String(row.id),
    meta: { name },
  });
  return row;
}

async function updateCatalogRow(kind: CatalogKind, id: number, name: string): Promise<CatalogRow> {
  const user = await getCurrentUser();
  const row =
    kind === "category"
      ? await prisma.category.update({ where: { id }, data: { name }, select: SEL })
      : await prisma.unit.update({ where: { id }, data: { name }, select: SEL });
  await logAudit({
    userId: user.id,
    action: `update_${kind}`,
    entity: auditEntity(kind),
    entityId: String(id),
    meta: { name },
  });
  return row;
}

// Deactivate: CHẶN nếu còn product active ref. Cho phép idempotent (đã ẩn → no-op).
// Lưu ý TOCTOU: count rồi update KHÔNG atomic — chấp nhận cho CRM 1 admin (giống pattern
// deactivateProduct). Race yêu cầu DB constraint, out of scope.
async function deactivateCatalogRow(kind: CatalogKind, id: number): Promise<{ ok: true }> {
  const user = await getCurrentUser();
  const row =
    kind === "category"
      ? await prisma.category.findUnique({ where: { id }, select: SEL })
      : await prisma.unit.findUnique({ where: { id }, select: SEL });
  if (!row) fail(404, "Không tìm thấy mục");
  if (row.active) {
    const used = await countActiveProductsByCatalog(kind, id);
    if (used > 0) {
      const label = kind === "category" ? "danh mục" : "đơn vị";
      fail(
        409,
        `Còn ${used} sản phẩm đang dùng ${label} "${row.name}". Vui lòng chuyển/ẩn sản phẩm trước.`,
      );
    }
    if (kind === "category") {
      await prisma.category.update({ where: { id }, data: { active: false } });
    } else {
      await prisma.unit.update({ where: { id }, data: { active: false } });
    }
    // Chỉ audit khi thực sự đổi state (tránh entry gây hiểu lầm khi no-op).
    await logAudit({
      userId: user.id,
      action: `deactivate_${kind}`,
      entity: auditEntity(kind),
      entityId: String(id),
      meta: { name: row.name },
    });
  }
  return { ok: true };
}

// Activate: re-activate (restore). Luôn an toàn. Pre-check tồn tại → 404 sạch (không P2025 thô).
async function activateCatalogRow(kind: CatalogKind, id: number): Promise<{ ok: true }> {
  const user = await getCurrentUser();
  const existing =
    kind === "category"
      ? await prisma.category.findUnique({ where: { id }, select: SEL })
      : await prisma.unit.findUnique({ where: { id }, select: SEL });
  if (!existing) fail(404, "Không tìm thấy mục");
  const row =
    kind === "category"
      ? await prisma.category.update({ where: { id }, data: { active: true }, select: SEL })
      : await prisma.unit.update({ where: { id }, data: { active: true }, select: SEL });
  await logAudit({
    userId: user.id,
    action: `activate_${kind}`,
    entity: auditEntity(kind),
    entityId: String(id),
    meta: { name: row.name },
  });
  return { ok: true };
}

// ===== Category — client-callable wrappers (validator ở builder chain) =====
export const createCategory = createServerFn({ method: "POST" })
  .validator((raw: unknown) => categoryInputSchema.parse(raw))
  .handler(async ({ data }) => createCatalogRow("category", data.name));

export const updateCategory = createServerFn({ method: "POST" })
  .validator((raw: unknown) => categoryUpdateSchema.parse(raw))
  .handler(async ({ data }) => updateCatalogRow("category", data.id, data.name));

export const deactivateCategory = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => deactivateCatalogRow("category", data.id));

export const activateCategory = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => activateCatalogRow("category", data.id));

// ===== Unit =====
export const createUnit = createServerFn({ method: "POST" })
  .validator((raw: unknown) => unitInputSchema.parse(raw))
  .handler(async ({ data }) => createCatalogRow("unit", data.name));

export const updateUnit = createServerFn({ method: "POST" })
  .validator((raw: unknown) => unitUpdateSchema.parse(raw))
  .handler(async ({ data }) => updateCatalogRow("unit", data.id, data.name));

export const deactivateUnit = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => deactivateCatalogRow("unit", data.id));

export const activateUnit = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => activateCatalogRow("unit", data.id));
