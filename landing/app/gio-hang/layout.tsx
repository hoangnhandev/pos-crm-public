import type { Metadata } from "next";

// Server Component layout — Chỉ mục đích export metadata robots noindex.
// Page bên trong vẫn 'use client' (cần localStorage) — Next.js merge metadata
// từ layout Server Component vào output HTML dù page con là client component.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function CartLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
