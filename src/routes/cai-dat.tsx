import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { LogOut, ScrollText, Store, Users } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/common/page-header";
import { AuditLogTable } from "@/components/admin/audit-log-table";
import { UserTable } from "@/components/admin/user-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { getAuditLogs, getUsers } from "@/lib/admin.functions";
import { revokeAllDevices } from "@/lib/auth.functions";

export const Route = createFileRoute("/cai-dat")({
  head: () => ({ meta: [{ title: "Cài đặt — Hoàng Nhân POS CRM" }] }),
  loader: async () => {
    const [users, audit] = await Promise.all([getUsers(), getAuditLogs({ data: { page: 1 } })]);
    return { users, audit };
  },
  component: SettingsPage,
});

type SettingsSection = "store" | "users" | "audit";

const SECTIONS: Array<{ key: SettingsSection; label: string; icon: typeof Store }> = [
  { key: "store", label: "Cửa hàng & Phiên", icon: Store },
  { key: "users", label: "Người dùng & Quyền", icon: Users },
  { key: "audit", label: "Nhật ký hoạt động", icon: ScrollText },
];

function SettingsPage() {
  const { users, audit } = Route.useLoaderData();
  const [section, setSection] = useState<SettingsSection>("store");
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const revokeMut = useMutation({
    mutationFn: () => revokeAllDevices({}),
    onSuccess: (res) => {
      setConfirmRevoke(false);
      toast.success(`Đã đăng xuất ${res.revoked} phiên đăng nhập trên các thiết bị khác.`);
    },
    onError: () => toast.error("Không thể đăng xuất thiết bị."),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Cài đặt"
        description="Cấu hình cửa hàng, phân quyền người dùng và nhật ký hệ thống."
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-[216px_minmax(0,1fr)]">
        {/* Left sub-nav */}
        <nav aria-label="Danh mục cài đặt" className="flex gap-1 overflow-x-auto md:flex-col">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.key;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setSection(s.key)}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-md px-3 py-2 text-left text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 flex-shrink-0",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                  aria-hidden="true"
                />
                <span>{s.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right content panel */}
        <div className="min-w-0 space-y-4">
          {section === "store" && (
            <>
              <Card className="rounded-lg border border-border bg-card shadow-none">
                <CardHeader className="border-b border-border px-4 py-3">
                  <CardTitle className="text-base font-semibold">Thông tin cửa hàng</CardTitle>
                  <CardDescription className="text-xs">
                    Thông tin hiển thị trên hóa đơn bán hàng và chứng từ nội bộ.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4">
                  <dl className="divide-y divide-border text-sm">
                    <div className="flex flex-wrap justify-between gap-2 py-2.5">
                      <dt className="text-muted-foreground">Thương hiệu</dt>
                      <dd className="font-medium text-foreground">Hoàng Nhân POS</dd>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 py-2.5">
                      <dt className="text-muted-foreground">Đơn vị tiền tệ</dt>
                      <dd className="font-medium text-foreground">VND (₫)</dd>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 py-2.5">
                      <dt className="text-muted-foreground">Múi giờ</dt>
                      <dd className="font-medium text-foreground">Asia/Ho_Chi_Minh (UTC+7)</dd>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 py-2.5">
                      <dt className="text-muted-foreground">Định dạng ngày</dt>
                      <dd className="font-medium text-foreground tabular-nums">dd/mm/yyyy</dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>

              <Card className="rounded-lg border border-border bg-card shadow-none">
                <CardHeader className="border-b border-border px-4 py-3">
                  <CardTitle className="text-base font-semibold">Bảo mật phiên đăng nhập</CardTitle>
                  <CardDescription className="text-xs">
                    Thu hồi toàn bộ phiên đăng nhập trên các trình duyệt và thiết bị khác.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <p className="text-sm text-muted-foreground">
                    Các thiết bị đang đăng nhập sẽ phải xác thực lại mật khẩu.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 text-destructive hover:text-destructive"
                    onClick={() => setConfirmRevoke(true)}
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Đăng xuất mọi thiết bị
                  </Button>
                </CardContent>
              </Card>
            </>
          )}

          {section === "users" && <UserTable initial={users} />}

          {section === "audit" && <AuditLogTable initial={audit} />}
        </div>
      </div>

      <AlertDialog open={confirmRevoke} onOpenChange={setConfirmRevoke}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Đăng xuất tất cả thiết bị?</AlertDialogTitle>
            <AlertDialogDescription>
              Mọi phiên đăng nhập hiện tại của tài khoản sẽ bị thu hồi.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokeMut.isPending}>Hủy</AlertDialogCancel>
            <AlertDialogAction
              disabled={revokeMut.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => revokeMut.mutate()}
            >
              {revokeMut.isPending ? "Đang xử lý…" : "Xác nhận đăng xuất"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
