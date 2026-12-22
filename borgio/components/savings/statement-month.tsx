"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { updatePassportField } from "@/features/passport/actions";
import { fmt, lookup } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { formatEUR, formatMonth } from "@/lib/i18n/format";
import { parseEuroInput } from "@/lib/i18n/parse";
import { totals, type Ask, type Line, type Spending, type Use } from "@/lib/statements/spending";

export const MONTH_FIELDS = ["employment.net_monthly_income", "expenses.essential_monthly", "expenses.discretionary_monthly"] as const;
export type MonthField = (typeof MONTH_FIELDS)[number];
/** What the Passport says today. `verified` is a figure checked against a document: it isn't replaced unless they ask. */
export type CurrentFigures = Record<MonthField, { cents: number; verified: boolean } | null>;

const USES: Use[] = ["essential", "variable", "leave_out"];
const idOf = (f: MonthField) => `month-${f.replace(/\W/g, "-")}`;
const wholeEuros = (cents: number) => Math.round(cents / 100) * 100;

/** What the user already said about a bill when saving it: how they call it, and whether it's essential. */
export type Said = Partial<Record<string, { name: string; use: Use }>>;

/** A typical month from the statement, for the user to finish, check and take to the Passport (D45). */
export function StatementMonth({ spending, current, said = {} }: { spending: Spending; current: CurrentFigures; said?: Said }) {
  const { m, locale } = useI18n();
  const t = m.statementMonth;
  const router = useRouter();
  const [uses, setUses] = useState<Partial<Record<string, Use>>>(() => Object.fromEntries(Object.entries(said).map(([id, s]) => [id, s?.use])));
  const titleOf = (u: Ask) => said[u.id]?.name ?? t.asks[u.key].title;
  const [addOther, setAddOther] = useState(false);
  const [typed, setTyped] = useState<Partial<Record<MonthField, string>>>({});
  const [skipped, setSkipped] = useState<Partial<Record<MonthField, boolean>>>(() => ({ "employment.net_monthly_income": current["employment.net_monthly_income"]?.verified ?? false }));
  const [wrong, setWrong] = useState<MonthField | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [saved]);
  const eur = (c: number) => formatEUR(c, locale, { decimals: false });

  const sums = totals(spending, uses);
  const { income } = spending;
  const incomeCents = income.cents === null && !addOther ? null : (income.cents ?? 0) + (addOther ? income.otherCents : 0);
  const worked: Record<MonthField, number | null> = {
    "employment.net_monthly_income": incomeCents === null ? null : wholeEuros(incomeCents),
    "expenses.essential_monthly": wholeEuros(sums.essential),
    "expenses.discretionary_monthly": wholeEuros(sums.variable),
  };
  const textOf = (f: MonthField) => typed[f] ?? (worked[f] === null ? "" : eur(worked[f]).replace(/\s?€/, ""));
  const chosen = MONTH_FIELDS.filter((f) => !skipped[f] && (worked[f] !== null || typed[f]));
  const blocked = sums.pending > 0 && chosen.some((f) => f !== "employment.net_monthly_income");

  function save() {
    const bad = chosen.find((f) => parseEuroInput(textOf(f)) === null);
    setWrong(bad ?? null);
    if (bad) return document.getElementById(`${idOf(bad)}-money`)?.focus();
    setFailed(false);
    start(async () => {
      for (const field of chosen) {
        const r = await updatePassportField({ key: field, value: parseEuroInput(textOf(field))! }).catch(() => ({ ok: false }));
        if (!r.ok) return setFailed(true);
      }
      setSaved(true);
      router.refresh();
    });
  }

  if (saved)
    return (
      <Card data-testid="month-saved">
        <CardHeader>
          <h2 ref={heading} tabIndex={-1} className="flex scroll-mt-20 items-center gap-2 font-semibold outline-none">
            <CheckCircle2 aria-hidden className="size-5 text-success" />
            {t.saved}
          </h2>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{t.savedBody}</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/app/mortgage">{t.toMortgage}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/app/passport">{t.toPassport}</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );

  const list = (lines: Line[]) => lines.map((l) => ({ key: l.label, label: t.labels[l.label], cents: l.cents }));
  const answered = (use: Use) => spending.unplaced.filter((u) => uses[u.id] === use).map((u) => ({ key: u.id, label: titleOf(u), cents: u.cents }));
  const how: Record<MonthField, { key: string; label: string; cents: number }[]> = {
    "employment.net_monthly_income": [...(income.cents === null ? [] : [{ key: "pay", label: t.pay, cents: income.cents }]), ...(addOther ? [{ key: "other", label: t.otherIncome, cents: income.otherCents }] : [])],
    "expenses.essential_monthly": [...list(spending.essential), ...answered("essential")],
    "expenses.discretionary_monthly": [...list(spending.variable), ...answered("variable")],
  };
  const left = [...list(spending.leftOut), ...answered("leave_out")];

  return (
    <div className="space-y-4" data-testid="statement-month">
      <div className="space-y-1">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 text-lg font-semibold outline-none">{t.title}</h2>
        <p className="text-sm text-muted-foreground">{fmt(t.period, { count: spending.months.length, from: formatMonth(spending.months[0], locale), to: formatMonth(spending.months.at(-1)!, locale) })}</p>
      </div>

      {spending.unplaced.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t.askTitle}</CardTitle>
            <p className="text-sm text-muted-foreground">{t.askBody}</p>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {spending.unplaced.map((u) => (
                <li key={u.id} className="py-3 first:pt-0 last:pb-0" data-ask={u.key}>
                  <fieldset className="space-y-2">
                    <legend className="flex w-full items-baseline justify-between gap-3">
                      <span className="font-medium">{titleOf(u)}</span>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {eur(u.cents)}
                        <span className="text-xs font-normal text-muted-foreground">{m.common.perMonth}</span>
                      </span>
                    </legend>
                    <p className="text-xs text-muted-foreground">{u.examples.length > 0 && !said[u.id] ? fmt(t.examples, { list: u.examples.join(", ") }) : t.asks[u.key].hint}</p>
                    <div className="grid grid-cols-3 gap-2">
                      {USES.map((use) => (
                        <label key={use} className="flex min-h-10 cursor-pointer items-center justify-center rounded-md border bg-card px-2 text-center text-sm has-checked:border-primary has-checked:bg-accent has-checked:font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring">
                          <input type="radio" name={`ask-${u.id}`} value={use} checked={uses[u.id] === use} onChange={() => setUses({ ...uses, [u.id]: use })} className="sr-only" />
                          {t.uses[use]}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t.figuresTitle}</CardTitle>
          <p className="text-sm text-muted-foreground">{t.figuresBody}</p>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {MONTH_FIELDS.map((f) => {
              const id = idOf(f);
              const now = current[f];
              const isIncome = f === "employment.net_monthly_income";
              return (
                <li key={f} className="space-y-2 py-3 first:pt-0 last:pb-0" data-figure={f}>
                  <div className="flex items-center gap-3">
                    <input id={id} type="checkbox" checked={!skipped[f] && (worked[f] !== null || Boolean(typed[f]))} disabled={worked[f] === null && !typed[f]} onChange={(e) => setSkipped({ ...skipped, [f]: !e.target.checked })} className="size-5 shrink-0 accent-[var(--primary)]" />
                    <label htmlFor={id} className="min-w-0 flex-1 font-medium">
                      {lookup(m, `fields.${f}`)}
                    </label>
                    <div className="flex w-32 shrink-0 items-center gap-1.5">
                      <Input id={`${id}-money`} value={textOf(f)} inputMode="decimal" aria-label={lookup(m, `fields.${f}`)} aria-invalid={wrong === f} onChange={(e) => setTyped({ ...typed, [f]: e.target.value })} className="text-right font-semibold tabular-nums" />
                      <span aria-hidden>€</span>
                    </div>
                  </div>
                  {wrong === f && <p role="alert" className="pl-8 text-sm text-destructive">{m.statementImport.badAmount}</p>}
                  <div className="space-y-1 pl-8 text-sm text-muted-foreground">
                    <p>
                      {now ? fmt(t.now, { amount: eur(now.cents) }) : t.nowEmpty} {now?.verified && <Badge variant="info">{m.confidence.document_verified}</Badge>}
                    </p>
                    {isIncome && now?.verified && <p>{t.verifiedNote}</p>}
                    {isIncome && income.cents === null && <p>{t.noPay}</p>}
                    {isIncome && income.extraIn && <p>{fmt(t.extra, { month: formatMonth(income.extraIn, locale) })}</p>}
                    {isIncome && income.otherCents > 0 && (
                      <label className="flex items-start gap-2 py-1 text-foreground">
                        <input type="checkbox" checked={addOther} onChange={(e) => setAddOther(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />
                        {fmt(t.addOther, { amount: eur(income.otherCents) })}
                      </label>
                    )}
                    {how[f].length > 0 && (
                      <details className="group">
                        <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1 text-primary [&::-webkit-details-marker]:hidden">
                          {t.how}
                          <span className="sr-only">: {lookup(m, `fields.${f}`)}</span>
                          <ChevronDown aria-hidden className="size-3.5 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                        </summary>
                        <dl className="space-y-0.5 pb-1">
                          {how[f].map((l) => (
                            <div key={l.key} className="flex justify-between gap-3">
                              <dt>{l.label}</dt>
                              <dd className="tabular-nums">{formatEUR(l.cents, locale)}</dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {left.length > 0 && <p className="border-t pt-3 text-sm text-muted-foreground">{fmt(t.leftOut, { list: left.map((l) => `${l.label} (${eur(l.cents)})`).join(", ") })}</p>}
        </CardContent>
      </Card>

      <div className="sticky bottom-16 z-20 -mx-4 space-y-2 border-t bg-background/95 px-4 py-3 backdrop-blur lg:bottom-0">
        {failed && <p role="alert" className="text-sm text-destructive">{t.saveError}</p>}
        <Button disabled={saving || blocked || chosen.length === 0} onClick={save} className="w-full sm:w-auto" data-testid="save-month">
          {saving ? m.common.saving : blocked ? (sums.pending === 1 ? t.pendingOne : fmt(t.pending, { count: sums.pending })) : chosen.length === 0 ? t.saveNone : t.save}
        </Button>
      </div>
    </div>
  );
}
