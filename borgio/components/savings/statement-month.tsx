"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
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
import { totals, withBills, type Line, type MonthBase, type Said, type Use } from "@/lib/statements/spending";

export const MONTH_FIELDS = ["employment.net_monthly_income", "expenses.essential_monthly", "expenses.discretionary_monthly"] as const;
export type MonthField = (typeof MONTH_FIELDS)[number];
/** What the Passport says today. `verified` is a figure checked against a document: it isn't replaced unless they ask. */
export type CurrentFigures = Record<MonthField, { cents: number; verified: boolean } | null>;

const USES: Use[] = ["essential", "variable", "leave_out"];
const idOf = (f: MonthField) => `month-${f.replace(/\W/g, "-")}`;
const wholeEuros = (cents: number) => Math.round(cents / 100) * 100;

const INCOME = "employment.net_monthly_income";

/** A typical month from the statement, for the user to finish, check and take to the Passport (D45). */
export function StatementMonth({ month, current, debtsCents, said = {} }: { month: MonthBase; current: CurrentFigures; debtsCents: number; said?: Said }) {
  const { m, locale } = useI18n();
  const t = m.statementMonth;
  const router = useRouter();
  const spending = useMemo(() => withBills(month, said), [month, said]);
  const [uses, setUses] = useState<Partial<Record<string, Use>>>({});
  const [addExtra, setAddExtra] = useState(false);
  const [addOther, setAddOther] = useState(false);
  const [typed, setTyped] = useState<Partial<Record<MonthField, string>>>({});
  const [skipped, setSkipped] = useState<Partial<Record<MonthField, boolean>>>(() => ({
    // Ticked only when it's plain: not over a verified figure, nor when pay has just changed or stopped.
    [INCOME]: (current[INCOME]?.verified ?? false) || ["changed", "stopped"].includes(month.income.state),
  }));
  /** What has been saved already, so that trying again only sends the rest. */
  const stored = useRef<Partial<Record<MonthField, number>>>({});
  const [wrong, setWrong] = useState<MonthField | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [saved]);
  const eur = (c: number) => formatEUR(c, locale, { decimals: false });

  const sums = totals(spending, uses);
  const { income } = spending;
  const extras = (addExtra ? income.extraCents : 0) + (addOther ? income.otherCents : 0);
  const incomeCents = (income.cents ?? 0) + extras;
  // A figure that's still missing something isn't shown, and neither is a zero: it would replace a real one.
  const spent = (cents: number) => (sums.pending === 0 && cents > 0 ? wholeEuros(cents) : null);
  const worked: Record<MonthField, number | null> = {
    [INCOME]: incomeCents > 0 ? wholeEuros(incomeCents) : null,
    "expenses.essential_monthly": spent(sums.essential),
    "expenses.discretionary_monthly": spent(sums.variable),
  };
  const textOf = (f: MonthField) => typed[f] ?? (worked[f] === null ? "" : eur(worked[f]).replace(/\s?€/, ""));
  const waiting = (f: MonthField) => f !== INCOME && sums.pending > 0;
  const chosen = MONTH_FIELDS.filter((f) => !waiting(f) && !skipped[f] && (worked[f] !== null || typed[f]));

  function save() {
    const bad = chosen.find((f) => parseEuroInput(textOf(f)) === null);
    setWrong(bad ?? null);
    if (bad) return document.getElementById(`${idOf(bad)}-money`)?.focus();
    setFailed(false);
    start(async () => {
      for (const field of chosen) {
        const value = parseEuroInput(textOf(field))!;
        if (stored.current[field] === value) continue;
        const r = await updatePassportField({ key: field, value }).catch(() => ({ ok: false }));
        if (!r.ok) return setFailed(true);
        stored.current[field] = value;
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

  const list = (lines: Line[]) => lines.map((l) => ({ key: l.name ?? l.label, label: l.name ?? t.labels[l.label], cents: l.cents }));
  const answered = (use: Use) => spending.unplaced.filter((u) => uses[u.id] === use).map((u) => ({ key: u.id, label: t.asks[u.key].title, cents: u.cents }));
  const how: Record<MonthField, { key: string; label: string; cents: number }[]> = {
    [INCOME]: [...(income.cents === null ? [] : [{ key: "pay", label: t.pay, cents: income.cents }]), ...(addExtra ? [{ key: "extra", label: t.extraPay, cents: income.extraCents }] : []), ...(addOther ? [{ key: "other", label: t.otherIncome, cents: income.otherCents }] : [])],
    "expenses.essential_monthly": [...list(spending.essential), ...answered("essential")],
    "expenses.discretionary_monthly": [...list(spending.variable), ...answered("variable")],
  };
  const left = [...list(spending.leftOut), ...answered("leave_out")];
  const loans = spending.leftOut.find((l) => l.label === "loans")?.cents ?? 0;
  const monthName = (x: string | null) => formatMonth(x ?? spending.months[0], locale);
  const payNote = { steady: null, none: t.noPay, stopped: fmt(t.payStopped, { month: monthName(income.since) }), changed: fmt(t.payChanged, { month: monthName(income.since), amount: eur(income.cents ?? 0) }) }[income.state];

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
                      <span className="font-medium">{t.asks[u.key].title}</span>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {eur(u.cents)}
                        <span className="text-xs font-normal text-muted-foreground">{m.common.perMonth}</span>
                      </span>
                    </legend>
                    <p className="text-xs text-muted-foreground">{u.examples.length > 0 ? fmt(t.examples, { list: u.examples.join(", ") }) : t.asks[u.key].hint}</p>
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
              const isIncome = f === INCOME;
              return (
                <li key={f} className="space-y-2 py-3 first:pt-0 last:pb-0" data-figure={f}>
                  <div className="flex items-center gap-3">
                    <input id={id} type="checkbox" checked={chosen.includes(f)} disabled={waiting(f) || (worked[f] === null && !typed[f])} onChange={(e) => setSkipped({ ...skipped, [f]: !e.target.checked })} className="size-5 shrink-0 accent-[var(--primary)]" />
                    <label htmlFor={id} className="min-w-0 flex-1 font-medium">
                      {lookup(m, `fields.${f}`)}
                    </label>
                    {waiting(f) ? (
                      <span className="shrink-0 text-sm text-muted-foreground">{sums.pending === 1 ? t.missingOne : fmt(t.missing, { count: sums.pending })}</span>
                    ) : (
                      <div className="flex w-32 shrink-0 items-center gap-1.5">
                        <Input id={`${id}-money`} value={textOf(f)} inputMode="decimal" aria-label={lookup(m, `fields.${f}`)} aria-invalid={wrong === f} onChange={(e) => {
                          setTyped({ ...typed, [f]: e.target.value });
                          // Writing a figure is asking for it to be saved.
                          setSkipped({ ...skipped, [f]: false });
                        }} className="text-right font-semibold tabular-nums" />
                        <span aria-hidden>€</span>
                      </div>
                    )}
                  </div>
                  {wrong === f && <p role="alert" className="pl-8 text-sm text-destructive">{m.statementImport.badAmount}</p>}
                  <div className="space-y-1 pl-8 text-sm text-muted-foreground">
                    <p>
                      {now ? fmt(t.now, { amount: eur(now.cents) }) : t.nowEmpty} {now?.verified && <Badge variant="info">{m.confidence.document_verified}</Badge>}
                    </p>
                    {isIncome && now?.verified && <p>{t.verifiedNote}</p>}
                    {isIncome && payNote && <p className="text-foreground">{payNote}</p>}
                    {!isIncome && !waiting(f) && worked[f] === null && <p>{t.noneFound}</p>}
                    {isIncome && income.extraIn && income.extraCents > 0 && (
                      <label className="flex items-start gap-2 py-1 text-foreground">
                        <input type="checkbox" checked={addExtra} onChange={(e) => setAddExtra(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />
                        {fmt(t.addExtra, { month: monthName(income.extraIn), amount: eur(income.extraCents) })}
                      </label>
                    )}
                    {isIncome && income.otherCents > 0 && (
                      <label className="flex items-start gap-2 py-1 text-foreground">
                        <input type="checkbox" checked={addOther} onChange={(e) => setAddOther(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />
                        {fmt(t.addOther, { amount: eur(income.otherCents) })}
                      </label>
                    )}
                    {isIncome && income.single && (
                      <p>
                        {income.single.times === 1
                          ? fmt(t.singleIncome, { amount: eur(income.single.cents), month: monthName(income.single.month) })
                          : fmt(t.singleIncomes, { amount: eur(income.single.cents), count: income.single.times })}
                      </p>
                    )}
                    {how[f].length > 0 && !waiting(f) && (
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
          {loans > 1.05 * debtsCents && (
            <p className="pt-2 text-sm" data-testid="loans-check">
              {fmt(t.loansCheck, { loans: eur(loans), debts: eur(debtsCents) })}{" "}
              <Link href="/app/passport" className="font-medium text-primary underline underline-offset-4">{t.loansLink}</Link>
            </p>
          )}
        </CardContent>
      </Card>

      <div className="sticky bottom-16 z-20 -mx-4 space-y-2 border-t bg-background/95 px-4 py-3 backdrop-blur lg:bottom-0">
        {failed && <p role="alert" className="text-sm text-destructive">{t.saveError}</p>}
        <Button disabled={saving || sums.pending > 0 || chosen.length === 0} onClick={save} className="w-full sm:w-auto" data-testid="save-month">
          {saving ? m.common.saving : sums.pending > 0 ? (sums.pending === 1 ? t.pendingOne : fmt(t.pending, { count: sums.pending })) : chosen.length === 0 ? t.saveNone : t.save}
        </Button>
      </div>
    </div>
  );
}
