import type { Metadata } from "next";

// Server Component layout — cover /dat-hang VÀ /dat-hang/thanh-cong (nested route
// tự động kế thừa layout của route cha). Chỉ mục đích export metadata robots noindex.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
