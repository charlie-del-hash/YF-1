import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/page-header";
import { StatementImport } from "@/components/savings/statement-import";
import type { MonthField } from "@/components/savings/statement-month";
import { getPassport } from "@/features/passport/queries";
import { getRecurringCosts } from "@/features/savings/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { numberField } from "@/lib/passport/fields";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.statementImport.title };
}

/** The file is read in the browser (D44): this page only sends down the bills already on the list and four figures to compare. */
export default async function StatementImportPage() {
  const viewer = await requireOnboardedViewer("/app/savings/import");
  const [{ m }, costs, passport] = await Promise.all([getI18n(), getRecurringCosts(), getPassport(viewer.id)]);
  const known = costs.filter((c) => c.status !== "cancelled").map(({ name, category, amountCents, frequency }) => ({ name, category, amountCents, frequency }));
  const figure = (key: MonthField) => {
    const cents = numberField(passport, key);
    return cents === undefined ? null : { cents, verified: passport[key]!.confidence !== "self_reported" };
  };
  const current = { "employment.net_monthly_income": figure("employment.net_monthly_income"), "expenses.essential_monthly": figure("expenses.essential_monthly"), "expenses.discretionary_monthly": figure("expenses.discretionary_monthly") };
  return (
    <PageContainer className="max-w-2xl">
      <Link href="/app/savings" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline">
        <ArrowLeft aria-hidden className="size-4" />
        {m.savings.title}
      </Link>
      <PageHeader title={m.statementImport.title} description={m.statementImport.subtitle} />
      <StatementImport known={known} current={current} debtsCents={numberField(passport, "debts.monthly_payments") ?? 0} sample={viewer.isDemo} />
    </PageContainer>
  );
}
