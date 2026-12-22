import type { Metadata } from "next";
import { Building2, Car, ChevronDown, CreditCard, Film, Music, Receipt, ShoppingBag, UtensilsCrossed, Zap, type LucideIcon } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/page-header";
import { AppInterestSwitch } from "@/components/savings/app-interest-switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { getConnectedApps } from "@/features/savings/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.connectedApps.title };
}

const APPS: { key: "bank_psd2" | "payroll" | "uber" | "glovo" | "amazon" | "netflix" | "spotify" | "utilities"; icon: LucideIcon }[] = [
  { key: "bank_psd2", icon: Building2 },
  { key: "payroll", icon: Receipt },
  { key: "uber", icon: Car },
  { key: "glovo", icon: UtensilsCrossed },
  { key: "amazon", icon: ShoppingBag },
  { key: "netflix", icon: Film },
  { key: "spotify", icon: Music },
  { key: "utilities", icon: Zap },
];

export default async function ConnectedAppsPage() {
  await requireOnboardedViewer("/app/connected-apps");
  const [{ m }, interest] = await Promise.all([getI18n(), getConnectedApps()]);
  const t = m.connectedApps;
  return (
    <PageContainer>
      <PageHeader title={t.title} description={t.subtitle} />
      <Alert variant="info">
        <CreditCard aria-hidden />
        <AlertDescription>{t.consentNote}</AlertDescription>
      </Alert>
      <Card>
        <CardContent>
          <ul className="divide-y">
            {APPS.map(({ key, icon: Icon }) => (
              <li key={key} className="py-3 first:pt-0 last:pb-0" data-app={key}>
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                    <Icon aria-hidden className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <AppInterestSwitch appKey={key} initial={interest[key] ?? false} name={t.apps[key].name} />
                  </div>
                </div>
                <details className="group pl-12 text-sm">
                  <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1 text-primary [&::-webkit-details-marker]:hidden">
                    {t.what}
                    <span className="sr-only">: {t.apps[key].name}</span>
                    <ChevronDown aria-hidden className="size-3.5 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                  </summary>
                  <p className="pb-1 text-muted-foreground">
                    {t.apps[key].data} {t.apps[key].agent}
                  </p>
                </details>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
