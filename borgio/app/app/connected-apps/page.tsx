import type { Metadata } from "next";
import { Building2, Car, CreditCard, Film, Music, Receipt, ShoppingBag, UtensilsCrossed, Zap, type LucideIcon } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/page-header";
import { AppInterestSwitch } from "@/components/savings/app-interest-switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {APPS.map(({ key, icon: Icon }) => (
          <li key={key}>
            <Card className="h-full gap-3" data-app={key}>
              <CardHeader className="flex-row items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <Icon aria-hidden className="size-5" />
                </span>
                <div className="min-w-0">
                  <CardTitle>{t.apps[key].name}</CardTitle>
                  <Badge variant="secondary" className="mt-1">{t.notConnected}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div>
                  <p className="font-medium">{t.dataFlow}</p>
                  <p className="text-muted-foreground">{t.apps[key].data}</p>
                </div>
                <div>
                  <p className="font-medium">{t.agentAction}</p>
                  <p className="text-muted-foreground">{t.apps[key].agent}</p>
                </div>
                <AppInterestSwitch appKey={key} initial={interest[key] ?? false} label={t.apps[key].name} />
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </PageContainer>
  );
}
