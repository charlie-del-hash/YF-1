import Link from "next/link";
import { LogOut } from "lucide-react";
import { BrandMark, BrandName } from "@/components/brand";
import { LanguageSwitch } from "@/components/language-switch";
import { Button } from "@/components/ui/button";
import { signOut } from "@/features/auth/actions";
import type { Viewer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { MissionTicker } from "@/components/missions/mission-ticker";
import { hasActiveMissions } from "@/features/missions/queries";
import { DemoBanner } from "./demo-banner";
import { BottomTabs, SidebarNav } from "./nav-links";

export async function AppShell({ viewer, children }: { viewer: Viewer; children: React.ReactNode }) {
  const [{ m }, active] = await Promise.all([getI18n(), hasActiveMissions()]);
  return (
    <div className="flex min-h-dvh flex-col">
      <MissionTicker active={active} paused={viewer.agentsPaused} />
      {viewer.isDemo && <DemoBanner />}
      <div className="flex flex-1">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-6 border-r bg-card p-4 lg:flex">
          <Link href="/app" className="flex items-center gap-2 rounded-md px-1">
            <BrandMark />
            <BrandName />
          </Link>
          <SidebarNav isAdmin={viewer.role === "admin"} />
          <div className="mt-auto grid gap-2">
            <p className="truncate px-1 text-sm text-muted-foreground" title={viewer.email ?? undefined}>
              {viewer.displayName ?? viewer.email}
            </p>
            <div className="flex items-center justify-between gap-2">
              <LanguageSwitch compact />
              <form action={signOut}>
                <Button type="submit" variant="ghost" size="sm">
                  <LogOut />
                  {viewer.isDemo ? m.demo.exit : m.nav.signOut}
                </Button>
              </form>
            </div>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur lg:hidden">
            <Link href="/app" className="flex items-center gap-2 rounded-md">
              <BrandMark className="size-7" />
              <BrandName className="text-base" />
            </Link>
            <div className="ml-auto">
              <LanguageSwitch compact />
            </div>
          </header>
          <main id="main" className="flex-1 pb-24 lg:pb-8">
            {children}
          </main>
        </div>
      </div>
      <BottomTabs />
    </div>
  );
}
