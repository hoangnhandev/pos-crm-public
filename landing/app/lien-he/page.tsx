import type { Metadata } from "next";
import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";

import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Liên hệ",
  description: `Liên hệ ${siteConfig.name} — hotline, Zalo, địa chỉ và giờ mở cửa.`,
};

export default function ContactPage() {
  const mapQuery = encodeURIComponent(siteConfig.contact.address);
  const zaloUrl = `https://zalo.me/${siteConfig.contact.zalo.replace(/\D/g, "")}`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Liên hệ</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Hỗ trợ đặt hàng, tư vấn báo giá sỉ và tiếp nhận phản hồi trong giờ làm việc.
      </p>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="divide-y divide-border rounded-lg border border-border bg-card px-5">
          <div className="flex items-center gap-3 py-4">
            <Phone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs text-muted-foreground">Hotline</p>
              <a
                href={`tel:${siteConfig.contact.hotline.replace(/\s+/g, "")}`}
                className="text-sm font-semibold text-foreground hover:text-primary tabular-nums"
              >
                {siteConfig.contact.hotline}
              </a>
            </div>
          </div>

          <div className="flex items-center gap-3 py-4">
            <MessageCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs text-muted-foreground">Zalo đặt hàng nhanh</p>
              <a
                href={zaloUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-semibold text-foreground hover:text-primary tabular-nums"
              >
                {siteConfig.contact.hotline}
              </a>
            </div>
          </div>

          <div className="flex items-center gap-3 py-4">
            <Mail className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs text-muted-foreground">Email</p>
              <a
                href={`mailto:${siteConfig.contact.email}`}
                className="text-sm font-semibold text-foreground hover:text-primary"
              >
                {siteConfig.contact.email}
              </a>
            </div>
          </div>

          <div className="flex items-center gap-3 py-4">
            <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs text-muted-foreground">Khu vực kho &amp; giao hàng</p>
              <p className="text-sm font-semibold text-foreground">{siteConfig.contact.address}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 py-4">
            <Clock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs text-muted-foreground">Giờ mở cửa</p>
              <p className="text-sm font-semibold text-foreground">{siteConfig.contact.hours}</p>
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-border bg-muted">
          <iframe
            title={`Bản đồ ${siteConfig.name}`}
            src={`https://www.google.com/maps?q=${mapQuery}&output=embed`}
            className="h-full min-h-80 w-full border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      </div>
    </div>
  );
}
