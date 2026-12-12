import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/chinh-sach-bao-mat")({
  head: () => ({
    meta: [{ title: "Chính sách bảo mật — Hoàng Nhân POS" }, { name: "robots", content: "noindex" }],
  }),
  component: PrivacyPolicyPage,
});

function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 text-sm leading-relaxed text-foreground">
      <h1 className="text-xl font-semibold tracking-tight">Chính sách bảo mật</h1>
      <p className="mt-3 text-muted-foreground">
        Chính sách này mô tả cách Hoàng Nhân POS thu thập và xử lý thông tin cần thiết để xác nhận đơn
        hàng và vận hành hệ thống bán hàng.
      </p>

      <h2 className="mt-6 text-base font-semibold">Thông tin thu thập</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
        <li>Họ tên, số điện thoại và địa chỉ giao hàng khi khách hàng đặt đơn trực tuyến.</li>
        <li>Thông tin đơn hàng, hóa đơn và lịch sử giao dịch phục vụ quản lý bán hàng.</li>
      </ul>

      <h2 className="mt-6 text-base font-semibold">Mục đích sử dụng</h2>
      <p className="mt-2 text-muted-foreground">
        Thông tin chỉ dùng để xác nhận đơn hàng, giao hàng, phát hành chứng từ và hỗ trợ chăm sóc
        khách hàng. Chúng tôi không bán hoặc chia sẻ thông tin cá nhân cho bên thứ ba ngoài mục đích
        vận hành đơn hàng.
      </p>

      <h2 className="mt-6 text-base font-semibold">Liên hệ</h2>
      <p className="mt-2 text-muted-foreground">
        Mọi yêu cầu chỉnh sửa hoặc xóa thông tin liên hệ, vui lòng liên hệ quản trị viên Hoàng Nhân POS.
      </p>
    </div>
  );
}
