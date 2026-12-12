// Product CRUD server fns (createServerFn) — client-callable. Phase 02.
// Auth = getCurrentUser() ở đầu handler (default-deny). Schemas từ types.ts (client-safe).
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "@/server/db.server";
import { getCurrentUser, requireAdmin } from "@/server/auth-service.server";
import { uploadImage } from "@/server/r2.service.server";
import { fetchImageAsBase64 } from "@/server/image-fetch.server";
import { toProductDTO } from "@/server/product-service.server";
import { logAudit } from "@/server/audit.server";
import {
  productInputSchema,
  productUpdateSchema,
  idSchema,
  type CategoryDTO,
  type ProductDTO,
  type UnitDTO,
  type ProductAdOption,
  type ProductAdImage,
} from "@/lib/types";

export const getProducts = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const rows = await prisma.product.findMany({
    where: { active: true },
    include: { category: true, unit: true },
    orderBy: { name: "asc" },
  });
  return rows.map(toProductDTO) as ProductDTO[];
});

export const getCategories = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const rows = await prisma.category.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
  });
  return rows as CategoryDTO[];
});

export const getUnits = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const rows = await prisma.unit.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
  });
  return rows as UnitDTO[];
});

export const createProduct = createServerFn({ method: "POST" })
  .validator((raw: unknown) => productInputSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    // imageB64/imageMime KHÔNG phải field Prisma → destructure ra, server upload R2 rồi set imageUrl.
    const { imageB64, imageMime, ...rest } = data;
    const imageUrl =
      imageB64 && imageMime ? (await uploadImage(imageB64, imageMime, "products")).url : null;
    const row = await prisma.product.create({
      data: { ...rest, imageEmoji: rest.imageEmoji ?? null, imageUrl },
      include: { category: true, unit: true },
    });
    await logAudit({
      userId: user.id,
      action: "create_product",
      entity: "Product",
      entityId: String(row.id),
      meta: { sku: row.sku, imageUrl: !!imageUrl },
    });
    return toProductDTO(row);
  });

export const updateProduct = createServerFn({ method: "POST" })
  .validator((raw: unknown) => productUpdateSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    // imageB64/imageMime tách khỏi patch (không phải field Prisma). Có ảnh mới → upload + đè imageUrl;
    // không gửi → imageUrl cũ giữ nguyên.
    const { id, imageB64, imageMime, ...patch } = data;
    let imageUrl: string | undefined;
    if (imageB64 && imageMime) {
      imageUrl = (await uploadImage(imageB64, imageMime, "products")).url;
    }
    const row = await prisma.product.update({
      where: { id },
      data: { ...patch, ...(imageUrl !== undefined ? { imageUrl } : {}) },
      include: { category: true, unit: true },
    });
    await logAudit({
      userId: user.id,
      action: "update_product",
      entity: "Product",
      entityId: String(id),
      meta: { ...(imageUrl !== undefined ? { imageUrl: !!imageUrl } : {}) },
    });
    return toProductDTO(row);
  });

export const getInactiveProducts = createServerFn({ method: "GET" }).handler(async () => {
  await getCurrentUser();
  const rows = await prisma.product.findMany({
    where: { active: false },
    include: { category: true, unit: true },
    orderBy: { name: "asc" },
  });
  return rows.map(toProductDTO) as ProductDTO[];
});

export const deactivateProduct = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    await prisma.product.update({
      where: { id: data.id },
      data: { active: false },
    });
    await logAudit({
      userId: user.id,
      action: "deactivate_product",
      entity: "Product",
      entityId: String(data.id),
    });
    return { ok: true };
  });

export const reactivateProduct = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    await prisma.product.update({
      where: { id: data.id },
      data: { active: true },
    });
    await logAudit({
      userId: user.id,
      action: "reactivate_product",
      entity: "Product",
      entityId: String(data.id),
    });
    return { ok: true };
  });

// Hard delete — chỉ cho phép khi SP chưa có giao dịch (order items / stock movements).
// Nếu đã có, reject để bảo toàn integrity lịch sử.
export const deleteProduct = createServerFn({ method: "POST" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await getCurrentUser();
    const [orderCount, movementCount] = await Promise.all([
      prisma.orderItem.count({ where: { productId: data.id } }),
      prisma.inventoryMovement.count({ where: { productId: data.id } }),
    ]);
    if (orderCount > 0 || movementCount > 0) {
      throw new Error(
        `Không thể xóa — SP đã có ${orderCount} đơn hàng, ${movementCount} giao dịch tồn kho. Vui lòng ẩn thay vì xóa.`,
      );
    }
    await prisma.product.delete({ where: { id: data.id } });
    await logAudit({
      userId: user.id,
      action: "delete_product",
      entity: "Product",
      entityId: String(data.id),
    });
    return { ok: true };
  });

// ===== Ad picker (trang /dang-bai) — admin-only =====
// List active SP gọn ({id,name,imageUrl}) cho dropdown. KHÔNG gửi base64 cho tất cả (nặng).
export const listProductsForAds = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const rows = await prisma.product.findMany({
    where: { active: true },
    select: { id: true, name: true, imageUrl: true },
    orderBy: { name: "asc" },
  });
  return rows as ProductAdOption[];
});

// Fetch ảnh SP (server→R2 nội bộ, tránh CORS browser fetch bytes) → base64 cho ad-generator.
// SP chưa có ảnh → throw (UI toast + fallback nhập tay).
export const getProductAdImage = createServerFn({ method: "GET" })
  .validator((raw: unknown) => idSchema.parse(raw))
  .handler(async ({ data }) => {
    await requireAdmin();
    const p = await prisma.product.findUnique({
      where: { id: data.id },
      select: { name: true, imageUrl: true },
    });
    if (!p?.imageUrl) {
      throw new Error("Sản phẩm chưa có ảnh — upload ảnh ở trang Hàng hóa.");
    }
    const { b64, mime } = await fetchImageAsBase64(p.imageUrl);
    return { name: p.name, b64, mime } satisfies ProductAdImage;
  });
