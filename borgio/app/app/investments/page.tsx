import type { Metadata } from "next";
import { ScenarioSimulator } from "@/components/investments/scenario-simulator";
import { PageContainer, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getPassport } from "@/features/passport/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { fmt, lookup } from "@/lib/i18n";
import { formatEUR } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { numberField, stringField } from "@/lib/passport/fields";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.investments.title };
}

export default async function InvestmentsPage() {
  const viewer = await requireOnboardedViewer("/app/investments");
  const [{ m, locale }, fields] = await Promise.all([getI18n(), getPassport(viewer.id)]);
  const t = m.investments;
  const portfolio = numberField(fields, "investments.portfolio_value");
  const pension = numberField(fields, "investments.pension_value");
  const risk = stringField(fields, "risk.tolerance") as "low" | "medium" | "high" | undefined;
  const horizon = numberField(fields, "risk.horizon_years");
  const dash = m.passport.empty;
  return (
    <PageContainer>
      <PageHeader title={t.title} description={t.subtitle} />
      <Card>
        <CardHeader>
          <CardTitle>{t.snapshot}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">{t.portfolio}</dt><dd className="font-semibold tabular-nums">{portfolio !== undefined ? formatEUR(portfolio, locale) : dash}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t.pension}</dt><dd className="font-semibold tabular-nums">{pension !== undefined ? formatEUR(pension, locale) : dash}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t.risk}</dt><dd className="font-semibold">{risk ? lookup(m, `options.${risk}`) : dash}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t.horizon}</dt><dd className="font-semibold">{horizon !== undefined ? fmt(m.common.years, { n: horizon }) : dash}</dd></div>
          </dl>
          {risk && <p className="text-sm text-muted-foreground">{t.riskExplain[risk]}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.simTitle}</CardTitle>
        </CardHeader>
        <CardContent>
          <ScenarioSimulator initialCents={portfolio ?? 0} />
        </CardContent>
      </Card>
      <Alert variant="info">
        <AlertDescription>
          {m.common.notAdvice} {t.regulated}
        </AlertDescription>
      </Alert>
    </PageContainer>
  );
}
