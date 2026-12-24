"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { ADMIN_NAV, MOBILE_TABS, PRIMARY_NAV, SECONDARY_NAV, isActive, type NavItem } from "./nav-items";

function SideLink({ item }: { item: NavItem }) {
  const pathname = usePathname();
  const { m } = useI18n();
  const active = isActive(pathname, item);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
        active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <item.icon aria-hidden className="size-4" />
      {item.label(m)}
    </Link>
  );
}

export function SidebarNav({ isAdmin }: { isAdmin: boolean }) {
  const { m } = useI18n();
  return (
    <nav aria-label={m.nav.mainNav} className="flex flex-col gap-1">
      {PRIMARY_NAV.map((i) => (
        <SideLink key={i.href} item={i} />
      ))}
      <div className="my-2 border-t" />
      {SECONDARY_NAV.map((i) => (
        <SideLink key={i.href} item={i} />
      ))}
      {isAdmin && <SideLink item={ADMIN_NAV} />}
    </nav>
  );
}

export function BottomTabs() {
  const pathname = usePathname();
  const { m } = useI18n();
  return (
    <nav
      aria-label={m.nav.mainNav}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="grid grid-cols-5">
        {MOBILE_TABS.map((item) => {
          const active =
            isActive(pathname, item) ||
            (item.href === "/app/more" && [...SECONDARY_NAV, PRIMARY_NAV[4]].some((s) => isActive(pathname, s)));
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <item.icon aria-hidden className={cn("size-5", active && "stroke-[2.4]")} />
                {item.label(m)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
