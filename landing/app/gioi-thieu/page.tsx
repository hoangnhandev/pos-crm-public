import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Giới thiệu",
  description: `Thông tin cửa hàng trực tuyến và quy trình bảo quản lạnh của ${siteConfig.name}.`,
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">
        Giới thiệu {siteConfig.name}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Cửa hàng trực tuyến chuyên cung cấp hải sản cấp đông và thực phẩm chế biến sẵn.
      </p>

      <div className="mt-8 grid items-center gap-8 lg:grid-cols-12">
        <div className="space-y-5 text-sm leading-relaxed text-foreground lg:col-span-6">
          <p className="text-muted-foreground">
            {siteConfig.name} phục vụ cả khách hàng hộ gia đình và các bếp ăn, quán ăn tại{" "}
            {siteConfig.contact.address}. Toàn bộ đơn hàng được đồng bộ trực tiếp với hệ thống kho
            lạnh để đảm bảo tình trạng hàng hóa và đơn giá minh bạch.
          </p>

          <div>
            <h2 className="text-base font-semibold text-foreground">Cam kết vận hành</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-muted-foreground">
              <li>{siteConfig.contact.storagePromise}</li>
              <li>{siteConfig.contact.deliveryArea}</li>
              <li>Giờ phục vụ {siteConfig.contact.hours}</li>
              <li>Đổi trả miễn phí trong 24 giờ nếu sản phẩm không đạt chất lượng</li>
            </ul>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/san-pham">
              <Button className="gap-2">
                Xem danh mục sản phẩm
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
            <a href={`tel:${siteConfig.contact.hotline.replace(/\s+/g, "")}`}>
              <Button variant="outline" className="tabular-nums">
                Hotline: {siteConfig.contact.hotline}
              </Button>
            </a>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border bg-muted">
            <Image
              src="/images/hero-banner.webp"
              alt={`Sản phẩm tại ${siteConfig.name}`}
              fill
              sizes="(max-width: 1023px) 100vw, 50vw"
              className="object-cover"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
