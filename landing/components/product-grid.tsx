"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PackageSearch, Search } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ProductCard } from "@/components/product-card";
import { getProductsClient } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { PublicProduct } from "@/lib/types";

export function ProductGrid({ initialProducts }: { initialProducts: PublicProduct[] }) {
  const searchParams = useSearchParams();
  const initialCat = searchParams.get("cat");
  const initialQ = searchParams.get("q") ?? "";

  const [products, setProducts] = useState<PublicProduct[]>(initialProducts);
  const [search, setSearch] = useState(initialQ);
  const [category, setCategory] = useState<string | null>(initialCat);
  const paramKey = `${initialQ}|${initialCat ?? ""}`;
  const [lastParamKey, setLastParamKey] = useState(paramKey);

  if (paramKey !== lastParamKey) {
    setLastParamKey(paramKey);
    setSearch(initialQ);
    setCategory(initialCat);
  }

  useEffect(() => {
    getProductsClient().then((fresh) => {
      if (fresh) setProducts(fresh);
    });
  }, []);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      if (p.category) map.set(p.category, (map.get(p.category) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b, "vi"));
  }, [products]);

  const filtered = useMemo(() => {
    const searchNormalized = search.trim().toLowerCase().normalize("NFC");
    return products.filter((p) => {
      const matchesSearch =
        !searchNormalized || p.name.toLowerCase().normalize("NFC").includes(searchNormalized);
      const matchesCategory = !category || p.category === category;
      return matchesSearch && matchesCategory;
    });
  }, [products, search, category]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[224px_minmax(0,1fr)]">
      {/* Desktop category sidebar */}
      <aside className="hidden lg:block" aria-label="Danh mục sản phẩm">
        <div className="sticky top-20 rounded-lg border border-border bg-card p-3">
          <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Danh mục
          </p>
          <ul className="space-y-0.5">
            <li>
              <button
                type="button"
                onClick={() => setCategory(null)}
                className={cn(
                  "flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  category === null
                    ? "bg-accent font-medium text-accent-foreground"
                    : "text-foreground hover:bg-muted",
                )}
              >
                <span>Tất cả</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {products.length}
                </span>
              </button>
            </li>
            {categoryCounts.map(([cat, count]) => (
              <li key={cat}>
                <button
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    category === cat
                      ? "bg-accent font-medium text-accent-foreground"
                      : "text-foreground hover:bg-muted",
                  )}
                >
                  <span className="truncate">{cat}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      {/* Main listing area */}
      <div className="min-w-0 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Tìm sản phẩm"
              placeholder="Tìm sản phẩm theo tên…"
              className="h-9 pl-9"
            />
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            Hiển thị {filtered.length} sản phẩm
          </span>
        </div>

        {/* Mobile category filter chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden">
          <button
            type="button"
            onClick={() => setCategory(null)}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors duration-150",
              category === null
                ? "border-primary bg-accent text-accent-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            Tất cả
          </button>
          {categoryCounts.map(([cat]) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                "cursor-pointer whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors duration-150",
                category === cat
                  ? "border-primary bg-accent text-accent-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted",
              )}
            >
              {cat}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card px-6 py-12 text-center">
            <PackageSearch className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-foreground">
              Không tìm thấy sản phẩm phù hợp
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Thử từ khóa khác hoặc xem toàn bộ danh mục.
            </p>
            {(search || category) && (
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setSearch("");
                  setCategory(null);
                }}
              >
                Xóa bộ lọc
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
            {filtered.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
