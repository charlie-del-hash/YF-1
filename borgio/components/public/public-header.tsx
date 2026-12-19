import Link from "next/link";
import { BrandMark, BrandName } from "@/components/brand";
import { LanguageSwitch } from "@/components/language-switch";
import { DemoButton } from "@/components/public/demo-button";
import { Button } from "@/components/ui/button";
import { getViewer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";

export async function PublicHeader() {
  const [{ m }, viewer] = await Promise.all([getI18n(), getViewer()]);
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
        <Link href="/" className="flex items-center gap-2 rounded-md">
          <BrandMark />
          <BrandName />
        </Link>
        <nav aria-label={m.nav.mainNav} className="ml-auto flex items-center gap-1">
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <Link href="/pricing">{m.nav.pricing}</Link>
          </Button>
          <LanguageSwitch compact />
          {viewer ? (
            <Button asChild size="sm">
              <Link href="/app">{m.nav.missionControl}</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href="/login">{m.nav.signIn}</Link>
              </Button>
              <DemoButton size="sm" className="hidden sm:flex" />
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
