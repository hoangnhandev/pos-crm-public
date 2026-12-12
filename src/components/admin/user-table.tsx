import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { UserCog } from "lucide-react";

import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/common/status-badge";
import { formatDateTimeVi } from "@/lib/format";
import { qk } from "@/lib/query-keys";
import { getUsers, updateUserRole } from "@/lib/admin.functions";
import type { UserDTO } from "@/lib/types";

export function UserTable({ initial }: { initial: UserDTO[] }) {
  const qc = useQueryClient();
  const { data: users = [] } = useQuery({
    queryKey: qk.users,
    queryFn: getUsers,
    initialData: initial,
  });

  const roleMut = useMutation({
    mutationFn: updateUserRole,
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: qk.users });
      toast.success(
        `Đã đổi vai trò ${u.username} → ${u.role === "ADMIN" ? "Quản trị" : "Nhân viên"}`,
      );
    },
    onError: (e: Error) => toast.error(e?.message || "Không thể đổi vai trò"),
  });

  if (users.length === 0) {
    return (
      <EmptyState
        icon={UserCog}
        title="Chưa có người dùng"
        message="Chưa có tài khoản nào trong hệ thống."
      />
    );
  }

  const columns: DataTableColumn<UserDTO>[] = [
    {
      key: "username",
      header: "Tên đăng nhập",
      sortAccessor: (r) => r.username,
      cell: (r) => <span className="font-medium text-foreground">{r.username}</span>,
    },
    {
      key: "role",
      header: "Vai trò",
      cell: (r) => (
        <div className="flex items-center gap-2">
          <Select
            value={r.role}
            onValueChange={(role) =>
              role !== r.role &&
              roleMut.mutate({ data: { id: r.id, role: role as UserDTO["role"] } })
            }
          >
            <SelectTrigger className="h-8 w-full sm:w-40" aria-label={`Vai trò của ${r.username}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ADMIN">Quản trị (ADMIN)</SelectItem>
              <SelectItem value="STAFF">Nhân viên (STAFF)</SelectItem>
            </SelectContent>
          </Select>
          {r.role === "ADMIN" ? (
            <StatusBadge variant="done">Quản trị</StatusBadge>
          ) : (
            <StatusBadge variant="info">Nhân viên</StatusBadge>
          )}
        </div>
      ),
    },
    {
      key: "createdAt",
      header: "Tạo lúc",
      sortAccessor: (r) => r.createdAt,
      cell: (r) => (
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatDateTimeVi(r.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <DataTable<UserDTO>
      rowKey={(r) => String(r.id)}
      data={users}
      searchAccessor={(r) => r.username}
      searchPlaceholder="Tìm theo tên đăng nhập…"
      emptyMessage="Chưa có người dùng nào."
      columns={columns}
    />
  );
}
