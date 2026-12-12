import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Eye,
  EyeOff,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { PageHeader } from "@/components/common/page-header";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { StatusBadge, type StatusVariant } from "@/components/common/status-badge";
import { MoneyText } from "@/components/common/money-text";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import { STOCK_STATUS_LABEL, stockStatus, type StockStatus } from "@/lib/stock-status";
import {
  createProduct,
  deactivateProduct,
  deleteProduct,
  getCategories,
  getInactiveProducts,
  getProducts,
  getUnits,
  reactivateProduct,
  updateProduct,
} from "@/lib/products.functions";
import { getStockLevels } from "@/lib/inventory.functions";
import type { ProductDTO } from "@/lib/types";
import { ProductFormDialog } from "@/components/products/product-form-dialog";
import { ProductThumb } from "@/components/products/product-thumb";
import { CatalogManageDialog } from "@/components/catalog/catalog-manage-dialog";

export const Route = createFileRoute("/hang-hoa")({
  head: () => ({ meta: [{ title: "Hàng hóa — Hoàng Nhân POS CRM" }] }),
  loader: async () => {
    const [products, inactiveProducts, categories, units, stock] = await Promise.all([
      getProducts(),
      getInactiveProducts(),
      getCategories(),
      getUnits(),
      getStockLevels(),
    ]);
    return { products, inactiveProducts, categories, units, stock };
  },
  component: ProductsPage,
});

function ProductsPage() {
  const loaderData = Route.useLoaderData();
  const qc = useQueryClient();
  const [view, setView] = useState<"active" | "inactive">("active");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [openCreate, setOpenCreate] = useState(false);
  const [openCatalog, setOpenCatalog] = useState(false);
  const [editing, setEditing] = useState<ProductDTO | null>(null);
  const [detailProduct, setDetailProduct] = useState<ProductDTO | null>(null);
  const [pendingDeactivate, setPendingDeactivate] = useState<ProductDTO | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ProductDTO | null>(null);

  const productsQ = useQuery({
    queryKey: qk.products,
    queryFn: getProducts,
    initialData: loaderData.products,
  });
  const inactiveQ = useQuery({
    queryKey: qk.inactiveProducts,
    queryFn: getInactiveProducts,
    initialData: loaderData.inactiveProducts,
  });
  const categoriesQ = useQuery({
    queryKey: qk.categories,
    queryFn: getCategories,
    initialData: loaderData.categories,
  });
  const unitsQ = useQuery({
    queryKey: qk.units,
    queryFn: getUnits,
    initialData: loaderData.units,
  });
  const stockQ = useQuery({
    queryKey: qk.stock,
    queryFn: getStockLevels,
    initialData: loaderData.stock,
  });

  const products = productsQ.data ?? [];
  const inactiveProducts = inactiveQ.data ?? [];
  const categories = categoriesQ.data ?? [];
  const units = unitsQ.data ?? [];
  const stockLevels = stockQ.data ?? [];

  const stockMap = useMemo(
    () => new Map(stockLevels.map((s) => [s.productId, s.stock])),
    [stockLevels],
  );

  const source = view === "active" ? products : inactiveProducts;
  const filtered = useMemo(
    () => (categoryFilter === "all" ? source : source.filter((p) => p.category === categoryFilter)),
    [source, categoryFilter],
  );

  const createMut = useMutation({
    mutationFn: createProduct,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.products });
      qc.invalidateQueries({ queryKey: qk.stock });
      setOpenCreate(false);
      toast.success("Đã thêm sản phẩm");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể thêm sản phẩm")),
  });
  const updateMut = useMutation({
    mutationFn: updateProduct,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.products });
      setEditing(null);
      toast.success("Đã cập nhật sản phẩm");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể cập nhật")),
  });
  const deactivateMut = useMutation({
    mutationFn: deactivateProduct,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.products });
      qc.invalidateQueries({ queryKey: qk.inactiveProducts });
      qc.invalidateQueries({ queryKey: qk.stock });
      setDetailProduct(null);
      toast.success("Đã ẩn sản phẩm");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể ẩn sản phẩm")),
  });
  const reactivateMut = useMutation({
    mutationFn: reactivateProduct,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.products });
      qc.invalidateQueries({ queryKey: qk.inactiveProducts });
      qc.invalidateQueries({ queryKey: qk.stock });
      setDetailProduct(null);
      toast.success("Đã khôi phục sản phẩm");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể khôi phục")),
  });
  const deleteMut = useMutation({
    mutationFn: deleteProduct,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.inactiveProducts });
      qc.invalidateQueries({ queryKey: qk.products });
      setDetailProduct(null);
      toast.success("Đã xóa sản phẩm");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể xóa")),
  });

  async function handleBulkToggle(rows: ProductDTO[], clear: () => void) {
    try {
      await Promise.all(
        rows.map((r) =>
          view === "active"
            ? deactivateProduct({ data: { id: r.id } })
            : reactivateProduct({ data: { id: r.id } }),
        ),
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.products }),
        qc.invalidateQueries({ queryKey: qk.inactiveProducts }),
        qc.invalidateQueries({ queryKey: qk.stock }),
      ]);
      clear();
      toast.success(
        view === "active"
          ? `Đã ẩn ${rows.length} sản phẩm`
          : `Đã khôi phục ${rows.length} sản phẩm`,
      );
    } catch {
      toast.error("Có lỗi khi cập nhật hàng loạt.");
    }
  }

  const chips = [
    { key: "all", label: "Tất cả" },
    ...categories.map((c) => ({ key: c.name, label: c.name })),
  ];

  const filterChips = (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((f) => {
        const active = categoryFilter === f.key;
        return (
          <button
            key={f.key}
            type="button"
            onClick={() => setCategoryFilter(f.key)}
            className={cn(
              "cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "border-primary bg-accent text-accent-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {f.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Hàng hóa"
        description="Danh mục sản phẩm, giá bán và định mức tồn kho."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setOpenCatalog(true)}
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              Danh mục &amp; ĐVT
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => setOpenCreate(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Thêm sản phẩm
            </Button>
          </div>
        }
      />

      <DataTable<ProductDTO>
        rowKey={(r) => String(r.id)}
        data={filtered}
        loading={productsQ.isLoading || inactiveQ.isLoading}
        error={productsQ.isError ? "Không tải được danh sách sản phẩm." : null}
        onRetry={() => void productsQ.refetch()}
        tabs={[
          { key: "active", label: "Đang bán", count: products.length },
          { key: "inactive", label: "Đã ẩn", count: inactiveProducts.length },
        ]}
        activeTab={view}
        onTabChange={(k) => setView(k as "active" | "inactive")}
        filters={filterChips}
        searchAccessor={(r) => `${r.sku} ${r.name} ${r.category}`}
        searchPlaceholder="Tìm theo tên hoặc mã SP…"
        pageSize={10}
        selectable
        bulkActions={(rows, clear) => (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2.5 text-xs"
            onClick={() => void handleBulkToggle(rows, clear)}
          >
            {view === "active" ? "Ẩn đã chọn" : "Khôi phục đã chọn"}
          </Button>
        )}
        onRowClick={(row) => setDetailProduct(row)}
        emptyMessage={
          categoryFilter !== "all"
            ? "Không có sản phẩm nào trong danh mục này."
            : view === "active"
              ? "Chưa có sản phẩm nào. Bấm “Thêm sản phẩm” để bắt đầu."
              : "Chưa có sản phẩm nào bị ẩn."
        }
        columns={buildColumns({
          view,
          onView: (p) => setDetailProduct(p),
          onDeactivate: (p) => setPendingDeactivate(p),
          onReactivate: (p) => reactivateMut.mutate({ data: { id: p.id } }),
          onDelete: (p) => setPendingDelete(p),
          onEdit: (p) => setEditing(p),
          stockMap,
        })}
      />

      {/* Detail Side Panel */}
      <Sheet open={!!detailProduct} onOpenChange={(o) => !o && setDetailProduct(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {detailProduct && (
            <>
              <SheetHeader className="text-left">
                <SheetTitle>{detailProduct.name}</SheetTitle>
                <SheetDescription className="font-mono text-xs">
                  SKU: {detailProduct.sku} · {detailProduct.category}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-5 space-y-4">
                <div className="aspect-[4/3] w-full overflow-hidden rounded-lg border border-border bg-muted">
                  <ProductThumb product={detailProduct} size={360} showNameFallback />
                </div>

                <dl className="divide-y divide-border rounded-lg border border-border bg-card text-sm">
                  <DetailRow label="Đơn vị tính" value={detailProduct.unit} />
                  <DetailRow
                    label="Giá vốn"
                    value={<MoneyText value={detailProduct.costPrice} muted />}
                  />
                  <DetailRow
                    label="Giá bán"
                    value={<MoneyText value={detailProduct.salePrice} />}
                  />
                  <DetailRow
                    label="Biên lãi gộp"
                    value={
                      detailProduct.salePrice > 0
                        ? `${(
                            ((detailProduct.salePrice - detailProduct.costPrice) /
                              detailProduct.salePrice) *
                            100
                          ).toFixed(1)}%`
                        : "—"
                    }
                  />
                  <DetailRow
                    label="Tồn kho hiện tại"
                    value={`${formatNumber(stockMap.get(detailProduct.id) ?? 0)} ${detailProduct.unit}`}
                  />
                  <DetailRow
                    label="Tồn tối thiểu"
                    value={`${formatNumber(detailProduct.minStock)} ${detailProduct.unit}`}
                  />
                </dl>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    className="flex-1 gap-1.5"
                    onClick={() => {
                      const target = detailProduct;
                      setDetailProduct(null);
                      setEditing(target);
                    }}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    Chỉnh sửa
                  </Button>
                  {view === "active" ? (
                    <Button variant="outline" onClick={() => setPendingDeactivate(detailProduct)}>
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                      Ẩn SP
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      onClick={() => reactivateMut.mutate({ data: { id: detailProduct.id } })}
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Khôi phục
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <ProductFormDialog
        open={openCreate}
        mode="create"
        categories={categories}
        units={units}
        submitting={createMut.isPending}
        onOpenChange={setOpenCreate}
        onSubmit={(v) => {
          void createMut.mutateAsync({ data: v });
        }}
      />
      <ProductFormDialog
        open={!!editing}
        mode="edit"
        initial={editing}
        categories={categories}
        units={units}
        submitting={updateMut.isPending}
        onOpenChange={(o) => !o && setEditing(null)}
        onSubmit={(v) => {
          if (editing) void updateMut.mutateAsync({ data: { ...v, id: editing.id } });
        }}
      />

      <CatalogManageDialog open={openCatalog} onOpenChange={setOpenCatalog} />

      <AlertDialog
        open={!!pendingDeactivate}
        onOpenChange={(o) => !o && setPendingDeactivate(null)}
      >
        <AlertDialogContent className="sm:max-w-[420px]">
          <AlertDialogHeader>
            <AlertDialogTitle>Ẩn sản phẩm?</AlertDialogTitle>
            <AlertDialogDescription>
              Sản phẩm <strong>{pendingDeactivate?.name}</strong> (mã{" "}
              <strong>{pendingDeactivate?.sku}</strong>) sẽ bị ẩn khỏi danh mục bán. Bạn có thể khôi
              phục lại trong tab “Đã ẩn”.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deactivateMut.isPending}
              onClick={() => {
                if (pendingDeactivate) {
                  deactivateMut.mutate({ data: { id: pendingDeactivate.id } });
                  setPendingDeactivate(null);
                }
              }}
            >
              Xác nhận ẩn
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!pendingDelete} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent className="sm:max-w-[460px]">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive">Xóa vĩnh viễn?</AlertDialogTitle>
            <AlertDialogDescription>
              Sản phẩm <strong>{pendingDelete?.name}</strong> (mã{" "}
              <strong>{pendingDelete?.sku}</strong>) sẽ bị xóa khỏi cơ sở dữ liệu và không thể hoàn
              tác. Chỉ xóa được khi sản phẩm chưa phát sinh đơn hàng hoặc phiếu kho.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMut.isPending}
              onClick={() => {
                if (pendingDelete) {
                  deleteMut.mutate({ data: { id: pendingDelete.id } });
                  setPendingDelete(null);
                }
              }}
            >
              {deleteMut.isPending ? "Đang xóa…" : "Xóa vĩnh viễn"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-3 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium text-foreground tabular-nums">{value}</dd>
    </div>
  );
}

function buildColumns(opts: {
  view: "active" | "inactive";
  onView: (p: ProductDTO) => void;
  onDeactivate: (p: ProductDTO) => void;
  onReactivate: (p: ProductDTO) => void;
  onDelete: (p: ProductDTO) => void;
  onEdit: (p: ProductDTO) => void;
  stockMap: Map<number, number>;
}): DataTableColumn<ProductDTO>[] {
  const { view, onView, onDeactivate, onReactivate, onDelete, onEdit, stockMap } = opts;

  return [
    {
      key: "image",
      header: "Ảnh",
      className: "hidden sm:table-cell w-12",
      cell: (r) => (
        <div className="h-9 w-9 overflow-hidden rounded-md border border-border bg-muted">
          <ProductThumb product={r} size={36} />
        </div>
      ),
    },
    {
      key: "sku",
      header: "Mã SP",
      className: "hidden md:table-cell whitespace-nowrap",
      sortAccessor: (r) => r.sku,
      cell: (r) => (
        <span className="font-mono text-xs font-medium text-muted-foreground">{r.sku}</span>
      ),
    },
    {
      key: "name",
      header: "Tên sản phẩm",
      className: "max-w-[140px] sm:max-w-[220px] xl:max-w-[280px]",
      sortAccessor: (r) => r.name,
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{r.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            <span className="font-mono md:hidden">{r.sku} · </span>
            {r.category}
          </p>
        </div>
      ),
    },
    {
      key: "unit",
      header: "ĐVT",
      className: "hidden xl:table-cell whitespace-nowrap",
      cell: (r) => <span className="text-muted-foreground">{r.unit}</span>,
    },
    {
      key: "costPrice",
      header: "Giá vốn",
      align: "right",
      className: "hidden xl:table-cell whitespace-nowrap",
      sortAccessor: (r) => r.costPrice,
      cell: (r) => <MoneyText value={r.costPrice} muted className="text-sm" />,
    },
    {
      key: "salePrice",
      header: "Giá bán",
      align: "right",
      className: "whitespace-nowrap",
      sortAccessor: (r) => r.salePrice,
      cell: (r) => <MoneyText value={r.salePrice} className="text-sm" />,
    },
    ...(view === "active"
      ? [
          {
            key: "stock" as const,
            header: "Tồn",
            align: "right" as const,
            className: "whitespace-nowrap",
            sortAccessor: (r: ProductDTO) => stockMap.get(r.id) ?? 0,
            cell: (r: ProductDTO) => (
              <span className="font-medium text-foreground tabular-nums">
                {formatNumber(stockMap.get(r.id) ?? 0)}
              </span>
            ),
          },
          {
            key: "status" as const,
            header: "Trạng thái",
            className: "hidden lg:table-cell whitespace-nowrap",
            cell: (r: ProductDTO) => {
              const s = stockStatus(stockMap.get(r.id) ?? 0, r.minStock);
              const variant: Record<StockStatus, StatusVariant> = {
                ok: "done",
                low: "pending",
                out: "danger",
              };
              return <StatusBadge variant={variant[s]}>{STOCK_STATUS_LABEL[s]}</StatusBadge>;
            },
          },
        ]
      : []),
    {
      key: "actions",
      header: "",
      align: "right",
      className: "w-8 sm:w-10 whitespace-nowrap",
      cell: (r) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Thao tác với ${r.name}`}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onView(r)}>
              <Eye className="mr-2 h-4 w-4" aria-hidden="true" />
              Xem chi tiết
            </DropdownMenuItem>
            {view === "active" ? (
              <>
                <DropdownMenuItem onClick={() => onEdit(r)}>
                  <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                  Chỉnh sửa
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onDeactivate(r)}
                >
                  <EyeOff className="mr-2 h-4 w-4" aria-hidden="true" />
                  Ẩn sản phẩm
                </DropdownMenuItem>
              </>
            ) : (
              <>
                <DropdownMenuItem onClick={() => onReactivate(r)}>
                  <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
                  Khôi phục
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => onDelete(r)}
                >
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  Xóa vĩnh viễn
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];
}

function errMsg(e: Error, fallback: string): string {
  const msg = e?.message ?? "";
  if (/unique|already exists|P2002/i.test(msg)) return "Mã SP đã tồn tại";
  return msg || fallback;
}
