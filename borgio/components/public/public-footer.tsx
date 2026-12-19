import Link from "next/link";
import { APP_NAME } from "@/lib/config";
import { getI18n } from "@/lib/i18n/server";

export async function PublicFooter() {
  const { m } = await getI18n();
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground">
        <p className="max-w-3xl">{m.landing.disclaimer}</p>
        <nav aria-label={m.legal.navLabel} className="flex flex-wrap gap-x-5 gap-y-2">
          <Link className="underline-offset-4 hover:underline" href="/pricing">{m.nav.pricing}</Link>
          <Link className="underline-offset-4 hover:underline" href="/legal/privacy">{m.legal.privacyTitle}</Link>
          <Link className="underline-offset-4 hover:underline" href="/legal/terms">{m.legal.termsTitle}</Link>
          <Link className="underline-offset-4 hover:underline" href="/legal/cookies">{m.legal.cookiesTitle}</Link>
          <Link className="underline-offset-4 hover:underline" href="/legal/disclaimer">{m.legal.disclaimerTitle}</Link>
        </nav>
        <p>© {new Date().getFullYear()} {APP_NAME}</p>
      </div>
    </footer>
  );
}
