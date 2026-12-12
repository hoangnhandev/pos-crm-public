export const siteConfig = {
  name: "Hoàng Nhân POS Demo Store",
  shortName: "Hoàng Nhân POS",
  url: "https://pos-crm-template-store.withly.org",
  description:
    "Cửa hàng demo Hoàng Nhân POS — Hệ thống bán lẻ đa ngành, đồng bộ đơn hàng và quản lý tồn kho tức thời.",
  ogImage: "/images/og-image.png",

  contact: {
    hotline: "0867 184 631",
    zalo: "0867184631",
    email: "support@withly.vn",
    address: "Khu vực Quận 7, TP. Hồ Chí Minh",
    hours: "8:00 – 20:00 (Hằng ngày)",
    deliveryArea: "Giao nhanh nội thành TP.HCM trong 2 giờ",
    storagePromise: "Bảo quản kho lạnh -18°C xuyên suốt",
  },

  nav: [
    { label: "Trang chủ", href: "/" },
    { label: "Sản phẩm", href: "/san-pham" },
    { label: "Giới thiệu", href: "/gioi-thieu" },
    { label: "Liên hệ", href: "/lien-he" },
  ],

  footerLinks: [
    { label: "Sản phẩm", href: "/san-pham" },
    { label: "Chính sách giao hàng & đổi trả", href: "/chinh-sach" },
    { label: "Giới thiệu", href: "/gioi-thieu" },
    { label: "Liên hệ", href: "/lien-he" },
  ],
} as const;

export type SiteConfig = typeof siteConfig;
