import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ADMIN_NAV, PRIMARY_NAV, SECONDARY_NAV } from "@/components/app-shell/nav-items";
import { PageContainer } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { signOut } from "@/features/auth/actions";
import { requireViewer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";

export default async function MorePage() {
  const [{ m }, viewer] = await Promise.all([getI18n(), requireViewer("/app/more")]);
  const items = [PRIMARY_NAV[4], ...SECONDARY_NAV, ...(viewer.role === "admin" ? [ADMIN_NAV] : [])];
  return (
    <PageContainer>
      <h1 className="text-2xl font-semibold">{m.nav.more}</h1>
      <Card className="gap-0 py-0">
        <ul className="divide-y">
          {items.map((i) => (
            <li key={i.href}>
              <Link href={i.href} className="flex items-center gap-3 px-4 py-4 hover:bg-muted">
                <i.icon aria-hidden className="size-5 text-primary" />
                <span className="flex-1 font-medium">{i.label(m)}</span>
                <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <form action={signOut}>
        <Button type="submit" variant="outline" className="w-full">
          {viewer.isDemo ? m.demo.exit : m.nav.signOut}
        </Button>
      </form>
    </PageContainer>
  );
}
