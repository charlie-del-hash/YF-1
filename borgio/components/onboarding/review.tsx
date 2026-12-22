import { CircleHelp } from "lucide-react";
import { FieldEditor } from "@/components/passport/field-editor";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import { formatEUR } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";
import { formatFieldValue } from "@/lib/missions/present";
import { doubts, type Doubt } from "@/lib/passport/doubts";
import type { PassportFields } from "@/lib/passport/fields";
import { ONBOARDING, applicableSteps } from "@/lib/passport/onboarding";
import { FinishButton, NameEditor, ReviewHeading } from "./review-actions";

/**
 * The last step of onboarding: every answer, as understood, next to a way to
 * fix it (DECISIONS.md D38). Answers that don't seem to fit together get a
 * question beside them; it never blocks.
 */
export function OnboardingReview({ name, fields, m, locale }: { name: string | null; fields: PassportFields; m: Messages; locale: Locale }) {
  const questions = doubts(fields);
  return (
    <div className="space-y-4 rounded-2xl bg-card p-4 shadow-xs" data-testid="onboarding-review">
      <div className="space-y-1">
        <ReviewHeading>{m.onboarding.reviewTitle}</ReviewHeading>
        <p className="text-sm text-muted-foreground">{m.onboarding.reviewBody}</p>
      </div>
      <ul className="divide-y">
        {applicableSteps(fields).map((i) => {
          const { id } = ONBOARDING[i];
          const rec = id === "name" ? undefined : fields[id];
          const display = id === "name" ? name : rec ? formatFieldValue(id, rec.value, m, locale) : null;
          const asked = questions.filter((d) => d.field === id);
          return (
            <li key={id} className="flex flex-wrap items-center gap-x-3 py-2" data-review={id}>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-muted-foreground">{id === "name" ? m.settings.nameLabel : lookup(m, `fields.${id}`)}</p>
                <p className={display ? "font-medium tabular-nums" : "text-muted-foreground"}>{display ?? m.onboarding.reviewSkipped}</p>
              </div>
              {id === "name" ? <NameEditor current={name} /> : <FieldEditor field={id} current={rec?.value} display={display ?? ""} describedBy={asked.length ? `doubt-${id}` : undefined} />}
              {asked.length > 0 && (
                <div id={`doubt-${id}`} className="w-full space-y-1">
                  {asked.map((d) => (
                    <p key={d.kind} className="flex gap-2 rounded-lg bg-warning-soft p-2 text-sm" data-doubt={d.kind}>
                      <CircleHelp aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
                      {doubtText(d, m, locale)}
                    </p>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <FinishButton />
    </div>
  );
}

function doubtText(d: Doubt, m: Messages, locale: Locale): string {
  const money = (cents: number) => formatEUR(cents, locale);
  const t = m.onboarding.doubts;
  switch (d.kind) {
    case "small_monthly":
      return fmt(t.small_monthly, { amount: money(d.params.amount) });
    case "small_savings":
      return fmt(t.small_savings, { amount: money(d.params.amount), thousands: money(d.params.amount * 1000) });
    case "yearly_income":
      return fmt(t.yearly_income, { amount: money(d.params.amount) });
    case "overspending":
      return fmt(t.overspending, { spending: money(d.params.spending), income: money(d.params.income) });
    case "tenure_longer_than_career":
      return fmt(t.tenure_longer_than_career, { months: d.params.months, age: d.params.age });
    case "low_home_price":
      return fmt(t.low_home_price, { price: money(d.params.price) });
  }
}
