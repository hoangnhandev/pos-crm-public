import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  ShieldCheck,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { ProductCard } from "@/components/product-card";
import { getProductsBuild } from "@/lib/api";
import { siteConfig } from "@/config/site";

export default async function HomePage() {
  const products = await getProductsBuild();
  const featured = products.slice(0, 8);

  // Build category tiles with real product thumbnail from catalog
  const categoryMap = new Map<string, { name: string; count: number; imageUrl: string | null }>();
  for (const p of products) {
    const cat = p.category ?? "Khác";
    const existing = categoryMap.get(cat);
    if (existing) {
      existing.count += 1;
      if (!existing.imageUrl && p.imageUrl) existing.imageUrl = p.imageUrl;
    } else {
      categoryMap.set(cat, { name: cat, count: 1, imageUrl: p.imageUrl });
    }
  }
  const categories = Array.from(categoryMap.values());
  const zaloUrl = `https://zalo.me/${siteConfig.contact.zalo.replace(/\D/g, "")}`;

  return (
    <div className="space-y-12 pb-12">
      {/* Hero — clean editorial split with real photograph and concrete promises */}
      <section className="border-b border-border bg-card">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 lg:grid-cols-12 lg:py-14">
          <div className="space-y-5 lg:col-span-6">
            <h1 className="text-balance text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Thực phẩm đông lạnh &amp; chế biến sẵn giao nhanh tận nhà
            </h1>
            <p className="max-w-lg text-base leading-relaxed text-muted-foreground">
              Đặt hàng trực tuyến trực tiếp từ kho {siteConfig.name} — bảo quản xuyên suốt ở -18°C,
              giá niêm yết minh bạch, xác nhận đơn nhanh chóng.
            </p>

            <ul className="grid grid-cols-1 gap-2.5 border-y border-border py-4 text-xs text-foreground sm:grid-cols-2">
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{siteConfig.contact.storagePromise}</span>
              </li>
              <li className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{siteConfig.contact.deliveryArea}</span>
              </li>
              <li className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>Mở cửa: {siteConfig.contact.hours}</span>
              </li>
              <li className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="tabular-nums">Hotline: {siteConfig.contact.hotline}</span>
              </li>
            </ul>

            <div className="flex flex-wrap items-center gap-3">
              <Link href="/san-pham">
                <Button size="lg" className="gap-2">
                  Xem toàn bộ sản phẩm
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
              <a href={zaloUrl} target="_blank" rel="noopener noreferrer">
                <Button size="lg" variant="outline" className="gap-2">
                  <MessageCircle className="h-4 w-4 text-primary" aria-hidden="true" />
                  Đặt qua Zalo
                </Button>
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border bg-muted">
              <Image
                src="/images/hero-banner.webp"
                alt="Sản phẩm hải sản và thực phẩm chế biến sẵn tại Hoàng Nhân POS"
                fill
                priority
                sizes="(max-width: 1023px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Shop by category */}
      {categories.length > 0 && (
        <section className="mx-auto max-w-6xl px-4">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Danh mục sản phẩm
            </h2>
            <Link
              href="/san-pham"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Tất cả
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {categories.map((cat) => (
              <Link
                key={cat.name}
                href={`/san-pham?cat=${encodeURIComponent(cat.name)}`}
                className="group flex items-center gap-3 rounded-lg border border-border bg-card p-3 transition-colors duration-150 hover:border-primary/50 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded-md border border-border bg-muted">
                  {cat.imageUrl ? (
                    <Image
                      src={cat.imageUrl}
                      alt={cat.name}
                      fill
                      unoptimized
                      className="object-cover transition-transform duration-200 ease-[var(--ease-out)] group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                      <Package className="h-5 w-5" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground group-hover:text-primary">
                    {cat.name}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">{cat.count} sản phẩm</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Featured products */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Sản phẩm nổi bật
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Chọn nhanh số lượng và thêm trực tiếp vào giỏ hàng.
            </p>
          </div>
          <Link
            href="/san-pham"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Xem tất cả
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
          {featured.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* Direct support & ordering bar (no fake testimonials) */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Cần đặt số lượng lớn hoặc giao hẹn giờ?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Liên hệ trực tiếp {siteConfig.name} qua hotline hoặc Zalo để được báo giá sỉ và sắp
              xếp xe giao lạnh.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <a href={`tel:${siteConfig.contact.hotline.replace(/\s+/g, "")}`}>
              <Button variant="outline" className="gap-2 tabular-nums">
                <Phone className="h-4 w-4 text-primary" aria-hidden="true" />
                {siteConfig.contact.hotline}
              </Button>
            </a>
            <a href={zaloUrl} target="_blank" rel="noopener noreferrer">
              <Button className="gap-2">
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                Nhắn Zalo
              </Button>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
