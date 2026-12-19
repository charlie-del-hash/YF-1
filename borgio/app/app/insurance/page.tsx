import type { Metadata } from "next";
import { Building2, HeartPulse, House, PiggyBank, ShieldAlert, type LucideIcon } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPassport } from "@/features/passport/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { coverageGaps } from "@/lib/calculators/readiness";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.insurance.title };
}

const OFFERS: { key: "home" | "life" | "broker" | "savings"; icon: LucideIcon }[] = [
  { key: "home", icon: House },
  { key: "life", icon: HeartPulse },
  { key: "broker", icon: Building2 },
  { key: "savings", icon: PiggyBank },
];

export default async function InsurancePage() {
  const viewer = await requireOnboardedViewer("/app/insurance");
  const [{ m }, fields] = await Promise.all([getI18n(), getPassport(viewer.id)]);
  const t = m.insurance;
  const gaps = coverageGaps(fields);
  return (
    <PageContainer>
      <PageHeader title={t.title} description={t.subtitle} />
      <Card>
        <CardHeader>
          <CardTitle>{t.gapsTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          {gaps.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.gapsEmpty}</p>
          ) : (
            <ul className="space-y-3" data-testid="coverage-gaps">
              {gaps.map((g) => (
                <li key={g.kind} className="flex gap-3">
                  <ShieldAlert aria-hidden className={g.severity === "high" ? "mt-0.5 size-5 shrink-0 text-destructive" : "mt-0.5 size-5 shrink-0 text-warning"} />
                  <div className="space-y-1">
                    <Badge variant={g.severity === "high" ? "destructive" : g.severity === "medium" ? "warning" : "secondary"}>{t.severity[g.severity]}</Badge>
                    <p className="text-sm">{t.gaps[g.kind]}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <section aria-labelledby="market" className="space-y-3">
        <h2 id="market" className="text-lg font-semibold">{t.marketTitle}</h2>
        <p className="text-sm text-muted-foreground">{t.commission}</p>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {OFFERS.map(({ key, icon: Icon }) => (
            <li key={key}>
              <Card className="h-full gap-3 border-dashed" data-offer={key}>
                <CardHeader>
                  <Badge variant="outline" className="mb-1">{t.partnerLabel}</Badge>
                  <CardTitle className="flex items-center gap-2">
                    <Icon aria-hidden className="size-4 text-primary" />
                    {t.offers[key].title}
                  </CardTitle>
                  <CardDescription>{t.offers[key].body}</CardDescription>
                </CardHeader>
                <CardContent>
                  <details className="text-sm">
                    <summary className="cursor-pointer font-medium text-primary underline-offset-4 hover:underline">{t.howItWorks}</summary>
                    <p className="mt-2 text-muted-foreground">{t.howItWorksBody}</p>
                    <p className="mt-2 text-xs text-muted-foreground">{m.common.comingPhase2}</p>
                  </details>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </PageContainer>
  );
}
