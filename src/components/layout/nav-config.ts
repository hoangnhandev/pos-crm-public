import {
  LayoutDashboard,
  Package,
  Warehouse,
  ShoppingCart,
  ReceiptText,
  FileText,
  Users,
  Wallet,
  Settings,
  HandCoins,
  LineChart,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  shortcut?: string;
}

export interface NavGroup {
  label?: string;
  items: readonly NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    items: [{ to: "/", label: "Tổng quan", icon: LayoutDashboard }],
  },
  {
    label: "Bán hàng",
    items: [
      { to: "/ban-hang", label: "Bán hàng", icon: ShoppingCart },
      { to: "/don-hang", label: "Đơn hàng", icon: ReceiptText },
      { to: "/hoa-don", label: "Hóa đơn", icon: FileText },
    ],
  },
  {
    label: "Kho",
    items: [
      { to: "/hang-hoa", label: "Hàng hóa", icon: Package },
      { to: "/ton-kho", label: "Tồn kho", icon: Warehouse },
    ],
  },
  {
    label: "Khách hàng",
    items: [
      { to: "/khach-hang", label: "Khách hàng", icon: Users },
      { to: "/cong-no", label: "Công nợ", icon: HandCoins },
    ],
  },
  {
    label: "Tài chính",
    items: [
      { to: "/dong-tien", label: "Dòng tiền", icon: Wallet },
      { to: "/bao-cao", label: "Báo cáo", icon: LineChart },
    ],
  },
  {
    label: "Cài đặt",
    items: [{ to: "/cai-dat", label: "Cài đặt", icon: Settings }],
  },
] as const;

export const NAV: readonly NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export const MOBILE_PRIMARY_NAV: readonly NavItem[] = [
  { to: "/ban-hang", label: "Bán hàng", icon: ShoppingCart },
  { to: "/don-hang", label: "Đơn hàng", icon: ReceiptText },
  { to: "/hang-hoa", label: "Hàng hóa", icon: Package },
  { to: "/", label: "Tổng quan", icon: LayoutDashboard },
];

export const MOBILE_MORE_NAV: readonly NavItem[] = [
  { to: "/hoa-don", label: "Hóa đơn", icon: FileText },
  { to: "/ton-kho", label: "Tồn kho", icon: Warehouse },
  { to: "/khach-hang", label: "Khách hàng", icon: Users },
  { to: "/cong-no", label: "Công nợ", icon: HandCoins },
  { to: "/dong-tien", label: "Dòng tiền", icon: Wallet },
  { to: "/bao-cao", label: "Báo cáo", icon: LineChart },
  { to: "/cai-dat", label: "Cài đặt", icon: Settings },
];

export function getTitle(pathname: string) {
  const match = NAV.find((n) => n.to === pathname);
  return match?.label ?? "Hoàng Nhân POS CRM";
}
