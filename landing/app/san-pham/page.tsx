import { Suspense } from "react";
import type { Metadata } from "next";
import { ProductGrid } from "@/components/product-grid";
import { JsonLd } from "@/components/json-ld";
import { getProductsBuild } from "@/lib/api";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Sản phẩm",
  description: "Danh mục thực phẩm đông lạnh, hải sản và đồ chế biến sẵn tại Hoàng Nhân POS.",
};

export default async function ProductsPage() {
  const products = await getProductsBuild();

  const itemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: products.map((p, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      item: {
        "@type": "Product",
        name: p.name,
        url: `${siteConfig.url}/san-pham`,
        image: p.imageUrl ?? undefined,
        category: p.category ?? undefined,
        offers: {
          "@type": "Offer",
          price: p.price,
          priceCurrency: "VND",
          availability: "https://schema.org/InStock",
        },
      },
    })),
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <JsonLd data={itemListJsonLd} />
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Sản phẩm</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Chọn mặt hàng và số lượng cần đặt — hỗ trợ giao nhanh trong ngày.
        </p>
      </div>
      <Suspense fallback={<div className="h-64 rounded-lg border border-border bg-card" />}>
        <ProductGrid initialProducts={products} />
      </Suspense>
    </div>
  );
}
