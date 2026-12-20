import {
  Ellipsis,
  House,
  IdCard,
  LayoutDashboard,
  Lock,
  MessageCircle,
  PiggyBank,
  Plug,
  ScrollText,
  Settings,
  Shield,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { Messages } from "@/lib/i18n";

export type NavItem = { href: string; label: (m: Messages) => string; icon: LucideIcon; exact?: boolean };

export const PRIMARY_NAV: NavItem[] = [
  { href: "/app", label: (m) => m.nav.home, icon: LayoutDashboard, exact: true },
  { href: "/app/chat", label: (m) => m.nav.chat, icon: MessageCircle },
  { href: "/app/passport", label: (m) => m.nav.passport, icon: IdCard },
  { href: "/app/mortgage", label: (m) => m.nav.mortgage, icon: House },
  { href: "/app/savings", label: (m) => m.nav.savings, icon: PiggyBank },
];

export const SECONDARY_NAV: NavItem[] = [
  { href: "/app/connected-apps", label: (m) => m.nav.connectedApps, icon: Plug },
  { href: "/app/investments", label: (m) => m.nav.investments, icon: TrendingUp },
  { href: "/app/insurance", label: (m) => m.nav.insurance, icon: Shield },
  { href: "/app/audit", label: (m) => m.nav.audit, icon: ScrollText },
  { href: "/app/settings", label: (m) => m.nav.settings, icon: Settings },
];

export const ADMIN_NAV: NavItem = { href: "/admin", label: (m) => m.nav.admin, icon: Lock };

/** Mobile bottom bar: four primaries plus "More". */
export const MOBILE_TABS: NavItem[] = [
  PRIMARY_NAV[0],
  PRIMARY_NAV[1],
  PRIMARY_NAV[2],
  PRIMARY_NAV[3],
  { href: "/app/more", label: (m) => m.nav.more, icon: Ellipsis },
];

export function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
