import type { Metadata } from "next";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Chính sách",
  description: `Chính sách giao hàng, đổi trả và bảo mật thông tin tại ${siteConfig.name}.`,
};

export default function PolicyPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Chính sách cửa hàng</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Quy định giao nhận, đổi trả và bảo mật thông tin khách hàng tại {siteConfig.name}.
      </p>

      <div className="mt-6 space-y-6 rounded-lg border border-border bg-card p-6 text-sm leading-relaxed text-muted-foreground">
        <section>
          <h2 className="text-base font-semibold text-foreground">1. Giao hàng</h2>
          <p className="mt-1.5">
            Đơn hàng đặt trực tuyến được nhân viên xác nhận qua điện thoại trong giờ làm việc (
            {siteConfig.contact.hours}). {siteConfig.contact.deliveryArea} với thùng giữ nhiệt tiêu
            chuẩn -18°C.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold text-foreground">2. Kiểm hàng &amp; Đổi trả</h2>
          <p className="mt-1.5">
            Quý khách kiểm tra tình trạng đóng gói và số lượng ngay khi nhận. Sản phẩm lỗi, rã đông
            hoặc giao sai quy cách sẽ được đổi mới hoặc hoàn tiền 100% trong vòng 24 giờ.
          </p>
        </section>

        <section>
          <h2 className="text-base font-semibold text-foreground">3. Bảo mật thông tin</h2>
          <p className="mt-1.5">
            Họ tên, số điện thoại và địa chỉ giao hàng chỉ được dùng để xử lý đơn hàng của bạn.{" "}
            {siteConfig.name} không chia sẻ dữ liệu khách hàng cho bên thứ ba.
          </p>
        </section>

        <p className="border-t border-border pt-4 text-xs">
          Cần hỗ trợ thêm? Gọi hotline{" "}
          <a
            href={`tel:${siteConfig.contact.hotline.replace(/\s+/g, "")}`}
            className="font-semibold text-primary hover:underline tabular-nums"
          >
            {siteConfig.contact.hotline}
          </a>
          .
        </p>
      </div>
    </div>
  );
}
