// Dialog quản lý Category + Unit (CRUD). Tabs 2 thực thể. Tự fetch manageable data (enabled khi mở).
import { useQuery } from "@tanstack/react-query";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CatalogEntityPanel } from "./catalog-entity-panel";
import { qk } from "@/lib/query-keys";
import { getManageableCategories, getManageableUnits } from "@/lib/catalog.functions";

export function CatalogManageDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  // Fetch ALL (incl. inactive) chỉ khi dialog mở — tránh load thỡ khi đóng.
  const { data: categories = [] } = useQuery({
    queryKey: qk.categoriesAll,
    queryFn: getManageableCategories,
    enabled: open,
  });
  const { data: units = [] } = useQuery({
    queryKey: qk.unitsAll,
    queryFn: getManageableUnits,
    enabled: open,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Quản lý danh mục &amp; đơn vị</DialogTitle>
          <DialogDescription>
            Thêm, sửa, ẩn hoặc kích hoạt danh mục / đơn vị hàng hóa. Mục đang có sản phẩm sẽ không
            ẩn được.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="category" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="category">Danh mục</TabsTrigger>
            <TabsTrigger value="unit">Đơn vị</TabsTrigger>
          </TabsList>
          <TabsContent value="category" className="mt-4">
            <CatalogEntityPanel kind="category" rows={categories} />
          </TabsContent>
          <TabsContent value="unit" className="mt-4">
            <CatalogEntityPanel kind="unit" rows={units} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
