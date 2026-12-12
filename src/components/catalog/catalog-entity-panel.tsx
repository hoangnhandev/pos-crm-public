// Reusable panel: list + inline add/edit + deactivate/activate. Dùng cho cả Category & Unit (DRY).
// kind='category' → danh mục, kind='unit' → đơn vị. Mutations invalidate products để refresh display.
import { useState } from "react";
import { Check, Pencil, Plus, Power, Tags, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/common/status-badge";
import { EmptyState } from "@/components/common/empty-state";
import { qk } from "@/lib/query-keys";
import type { CategoryDTO, UnitDTO } from "@/lib/types";
import {
  createCategory,
  updateCategory,
  deactivateCategory,
  activateCategory,
  createUnit,
  updateUnit,
  deactivateUnit,
  activateUnit,
} from "@/lib/catalog.functions";

export type CatalogKind = "category" | "unit";
type Row = CategoryDTO | UnitDTO;

const LABEL: Record<CatalogKind, { sing: string; field: string; max: number }> = {
  category: { sing: "danh mục", field: "Tên danh mục", max: 100 },
  unit: { sing: "đơn vị", field: "Tên đơn vị", max: 32 },
};

function fnsFor(kind: CatalogKind) {
  return kind === "category"
    ? {
        create: createCategory,
        update: updateCategory,
        off: deactivateCategory,
        on: activateCategory,
      }
    : { create: createUnit, update: updateUnit, off: deactivateUnit, on: activateUnit };
}

// P2002 (unique) → "Tên đã tồn tại"; còn lại fallback VN.
function errMsg(e: Error, fallback: string): string {
  const m = e?.message ?? "";
  if (/unique|already exists|P2002/i.test(m)) return "Tên đã tồn tại";
  return m || fallback;
}

export function CatalogEntityPanel({ kind, rows }: { kind: CatalogKind; rows: Row[] }) {
  const qc = useQueryClient();
  const fns = fnsFor(kind);
  const t = LABEL[kind];
  const [newName, setNewName] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: qk.categories }); // active-only: dropdown + chip
    qc.invalidateQueries({ queryKey: qk.categoriesAll }); // dialog list
    qc.invalidateQueries({ queryKey: qk.units });
    qc.invalidateQueries({ queryKey: qk.unitsAll });
    qc.invalidateQueries({ queryKey: qk.products }); // refresh tên category/unit trên bảng SP
  };

  const createMut = useMutation({
    mutationFn: fns.create,
    onSuccess: () => {
      invalidate();
      setNewName("");
      toast.success(`Đã thêm ${t.sing}`);
    },
    onError: (e: Error) => toast.error(errMsg(e, `Không thể thêm ${t.sing}`)),
  });
  const updateMut = useMutation({
    mutationFn: fns.update,
    onSuccess: () => {
      invalidate();
      setEditId(null);
      toast.success("Đã cập nhật");
    },
    onError: (e: Error) => toast.error(errMsg(e, "Không thể cập nhật")),
  });
  const offMut = useMutation({
    mutationFn: fns.off,
    onSuccess: () => {
      invalidate();
      toast.success(`Đã ẩn ${t.sing}`);
    },
    onError: (e: Error) => toast.error(errMsg(e, `Không thể ẩn ${t.sing}`)),
  });
  const onMut = useMutation({
    mutationFn: fns.on,
    onSuccess: () => {
      invalidate();
      toast.success(`Đã kích hoạt ${t.sing}`);
    },
    onError: (e: Error) => toast.error(errMsg(e, `Không thể kích hoạt`)),
  });

  function submitCreate() {
    const name = newName.trim();
    if (!name) return;
    void createMut.mutateAsync({ data: { name } });
  }

  function startEdit(r: Row) {
    setEditId(r.id);
    setEditName(r.name);
  }
  function saveEdit(id: number) {
    const name = editName.trim();
    if (!name) return;
    void updateMut.mutateAsync({ data: { id, name } });
  }

  return (
    <div className="space-y-3">
      {/* Add row */}
      <div className="flex gap-2">
        <Input
          value={newName}
          maxLength={t.max}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submitCreate()}
          placeholder={t.field}
        />
        <Button
          className="gap-1.5"
          onClick={submitCreate}
          disabled={createMut.isPending || !newName.trim()}
        >
          <Plus className="h-4 w-4" /> Thêm
        </Button>
      </div>

      {/* List */}
      {rows.length === 0 ? (
        <EmptyState
          icon={Tags}
          title={`Chưa có ${t.sing} nào`}
          message={`Thêm ${t.sing} đầu tiên ở trên.`}
        />
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {rows.map((r) => {
            const editing = editId === r.id;
            return (
              <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                {editing ? (
                  <>
                    <Input
                      value={editName}
                      maxLength={t.max}
                      autoFocus
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveEdit(r.id);
                        if (e.key === "Escape") setEditId(null);
                      }}
                      className="h-8"
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Lưu thay đổi"
                      className="h-8 w-8 text-success"
                      disabled={updateMut.isPending}
                      onClick={() => saveEdit(r.id)}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Hủy sửa"
                      className="h-8 w-8 text-muted-foreground"
                      onClick={() => setEditId(null)}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 text-sm font-medium text-foreground">{r.name}</span>
                    {!r.active && <StatusBadge variant="neutral">Đã ẩn</StatusBadge>}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Sửa ${r.name}`}
                      className="h-8 w-8 text-muted-foreground hover:text-primary"
                      onClick={() => startEdit(r)}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    {r.active ? (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Ẩn ${r.name}`}
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        disabled={offMut.isPending}
                        onClick={() => offMut.mutate({ data: { id: r.id } })}
                        title={`Ẩn ${t.sing}`}
                      >
                        <Power className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    ) : (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Kích hoạt ${r.name}`}
                        className="h-8 w-8 text-success"
                        disabled={onMut.isPending}
                        onClick={() => onMut.mutate({ data: { id: r.id } })}
                        title={`Kích hoạt ${t.sing}`}
                      >
                        <Power className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
