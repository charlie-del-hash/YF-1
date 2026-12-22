"use client";

import { useMemo, useState } from "react";
import { ChevronDown, RotateCcw } from "lucide-react";
import { affordability, assessPurchase } from "@/lib/calculators/affordability";
import { withAssumptions } from "@/lib/calculators/assumptions";
import { compareFixedVariable } from "@/lib/calculators/mortgage";
import { OTHER_COSTS, TAX_AS_OF, TRANSFER_TAX, type Region } from "@/lib/calculators/purchase-costs";
import { fmt, lookup } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { formatDate, formatEUR, formatPercent } from "@/lib/i18n/format";
import { REGIONS } from "@/lib/passport/fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Explain } from "@/components/ui/explain";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

export type SimulatorInitial = {
  priceCents: number;
  savingsCents: number;
  incomeCents: number;
  debtsCents: number;
  termYears: number;
  reserveCents: number;
  maxTermYears: number;
  /** From the Passport: we take it that they buy where they live, and they can change it. */
  region: Region | null;
};

type State = {
  price: number;
  savings: number;
  income: number;
  debts: number;
  term: number;
  fixedRate: number;
  euribor: number;
  spread: number;
  /** Null: not chosen yet, so a flat share is counted. "own": they set that share themselves, as `costsRate`. */
  region: Region | "own" | null;
  costsRate: number;
};

function fromInitial(i: SimulatorInitial): State {
  const a = withAssumptions();
  return {
    price: i.priceCents / 100,
    savings: i.savingsCents / 100,
    income: i.incomeCents / 100,
    debts: i.debtsCents / 100,
    term: i.termYears,
    fixedRate: a.fixedRate * 100,
    euribor: a.euribor12m * 100,
    spread: a.variableSpread * 100,
    region: i.region,
    costsRate: a.purchaseCostsRate * 100,
  };
}

function Control({
  id,
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
  hint,
  children,
}: {
  id: string;
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  hint?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <output htmlFor={id} className="text-sm font-semibold tabular-nums">
          {display}
        </output>
      </div>
      <Slider
        id={id}
        aria-label={label}
        value={[Math.min(max, Math.max(min, value))]}
        min={min}
        max={max}
        step={step}
        onValueChange={([v]) => onChange(v)}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {children}
    </div>
  );
}

function DtiBar({ dti, cap, stretch }: { dti: number; cap: number; stretch: number }) {
  const pct = Math.min(100, (dti / 0.6) * 100);
  return (
    <div className="relative h-3 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      <div
        className={cn("h-full rounded-full", dti <= cap ? "bg-success" : dti <= stretch ? "bg-warning" : "bg-destructive")}
        style={{ width: `${pct}%` }}
      />
      <span className="absolute inset-y-0 w-px bg-foreground/60" style={{ left: `${(cap / 0.6) * 100}%` }} />
      <span className="absolute inset-y-0 w-px bg-foreground/60" style={{ left: `${(stretch / 0.6) * 100}%` }} />
    </div>
  );
}

export function MortgageSimulator({ initial }: { initial: SimulatorInitial }) {
  const { m, locale } = useI18n();
  const t = m.mortgage;
  const [s, setS] = useState<State>(() => fromInitial(initial));
  const set = (k: Exclude<keyof State, "region">) => (v: number) => setS((prev) => ({ ...prev, [k]: v }));
  const eur = (c: number) => formatEUR(c, locale);
  /** Totals over decades: cents would claim a precision they don't have. */
  const whole = (c: number) => formatEUR(Math.round(c / 100) * 100, locale);
  const pct = (x: number, d = 1) => formatPercent(x, locale, d);

  const calc = useMemo(() => {
    const a = withAssumptions({
      fixedRate: s.fixedRate / 100,
      euribor12m: s.euribor / 100,
      variableSpread: s.spread / 100,
      region: s.region === "own" ? null : s.region,
      ...(s.region === "own" && { purchaseCostsRate: s.costsRate / 100 }),
    });
    const base = {
      netMonthlyIncomeCents: Math.round(s.income * 100),
      monthlyDebtCents: Math.round(s.debts * 100),
      availableSavingsCents: Math.round(s.savings * 100),
      annualRate: a.fixedRate,
      termYears: s.term,
      assumptions: a,
    };
    const assessment = assessPurchase({ ...base, priceCents: Math.round(s.price * 100) });
    return { a, assessment, aff: affordability(base), compare: compareFixedVariable(assessment.loanCents, s.term, a) };
  }, [s]);

  const { a, assessment: r, aff, compare } = calc;
  const verdict = r.verdict === "ready" ? t.verdictReady : r.verdict === "stretch" ? t.verdictStretch : t.verdictNotYet;

  const region = a.region;
  const regionName = region ? lookup(m, `options.${region}`) : null;
  // What stands in the way. Never "you have the cash" next to a verdict of no.
  const obstacle =
    r.cashGapCents > 0
      ? fmt(t.short, { gap: eur(r.cashGapCents) })
      : r.reasons.includes("no_income")
        ? t.noIncome
        : r.reasons.includes("dti_over_stretch") || r.reasons.includes("dti_over_cap")
          ? fmt(t.debtShare, { pct: pct(r.debtToIncome, 0) })
          : r.reasons.includes("stress_over_stretch")
            ? fmt(t.debtShareStress, { pct: pct(r.stress.debtToIncome, 0) })
            : null;
  const regionsByName = REGIONS.map((id) => ({ id, name: lookup(m, `options.${id}`) })).sort((x, y) => x.name.localeCompare(y.name, locale));

  // The scroll margins keep a control reached with the keyboard clear of the bars at the top and bottom.
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-6 [&_:is(button,select,summary,[role=slider])]:scroll-mt-32 [&_:is(button,select,summary,[role=slider])]:scroll-mb-24">
      {/* Always in view, so moving a slider shows what it does. */}
      <div role="status" className="sticky top-14 z-20 -mx-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card/95 px-3 py-2 shadow-sm backdrop-blur lg:top-4 lg:col-span-2" data-testid="verdict">
        <Badge variant={r.verdict === "ready" ? "success" : r.verdict === "stretch" ? "warning" : "destructive"} className="text-sm" data-testid="sim-verdict">
          {verdict}
        </Badge>
        <span className={cn("text-sm font-medium tabular-nums", r.verdict === "ready" ? "text-success" : r.verdict === "stretch" ? "text-warning" : "text-destructive")}>{obstacle ?? t.enough}</span>
        <span className="text-sm text-muted-foreground tabular-nums">{fmt(t.perMonth, { payment: eur(r.monthlyPaymentCents) })}</span>
      </div>

      <Card className="self-start">
        <CardHeader className="flex-row items-start justify-between gap-2">
          <CardTitle>{m.common.simulation}</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setS(fromInitial(initial))}>
            <RotateCcw />
            {t.resetToPassport}
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          <Control id="sim-price" label={t.price} value={s.price} display={eur(s.price * 100)} min={50_000} max={1_500_000} step={5_000} onChange={set("price")} />
          <div className="space-y-1">
            <label htmlFor="sim-region" className="text-sm font-medium">
              {t.region}
            </label>
            <select
              id="sim-region"
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-base md:text-sm"
              value={s.region ?? ""}
              onChange={(e) => setS((prev) => ({ ...prev, region: (e.target.value || null) as State["region"] }))}
            >
              {(initial.region === null || s.region === null) && <option value="">{t.regionChoose}</option>}
              {regionsByName.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
              <option value="own">{t.regionOwn}</option>
            </select>
            {regionName && r.taxCents !== null ? (
              <p className="text-xs text-muted-foreground" data-testid="sim-region-tax">
                {fmt(t.regionHint, { region: regionName, tax: eur(r.taxCents), pct: pct(r.taxCents / Math.max(1, r.priceCents), 2) })}
              </p>
            ) : s.region === "own" ? (
              <div className="pt-2">
                <Control id="sim-costs" label={t.costs} value={s.costsRate} display={pct(s.costsRate / 100)} min={0} max={15} step={0.5} onChange={set("costsRate")} />
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{fmt(t.regionPick, { pct: pct(a.purchaseCostsRate) })}</p>
            )}
            {region && <Explain question={t.regionWhat}>{t.regionWhatBody}</Explain>}
          </div>
          <Control
            id="sim-savings"
            label={t.savings}
            value={s.savings}
            display={eur(s.savings * 100)}
            min={0}
            max={500_000}
            step={500}
            onChange={set("savings")}
            hint={initial.reserveCents > 0 ? fmt(t.savingsHint, { reserve: eur(initial.reserveCents) }) : undefined}
          />
          <Control id="sim-income" label={t.income} value={s.income} display={eur(s.income * 100)} min={0} max={15_000} step={50} onChange={set("income")} />
          <Control id="sim-debts" label={t.debts} value={s.debts} display={eur(s.debts * 100)} min={0} max={5_000} step={10} onChange={set("debts")} />
          <Control id="sim-term" label={t.term} value={s.term} display={fmt(t.years, { n: s.term })} min={5} max={Math.max(5, initial.maxTermYears)} step={1} onChange={set("term")} />
          <details className="group/advanced border-t pt-3" data-testid="sim-advanced">
            <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
              {t.advanced}
              <ChevronDown aria-hidden className="size-4 transition-transform group-open/advanced:rotate-180" />
            </summary>
            <div className="space-y-5 pt-3">
              <Control id="sim-fixed" label={t.fixedRate} value={s.fixedRate} display={pct(s.fixedRate / 100, 2)} min={0} max={8} step={0.05} onChange={set("fixedRate")}>
                <Explain question={t.whatTin}>{t.whatTinBody}</Explain>
              </Control>
              <Control id="sim-euribor" label={t.euribor} value={s.euribor} display={pct(s.euribor / 100, 2)} min={-0.5} max={6} step={0.05} onChange={set("euribor")}>
                <Explain question={t.whatEuribor}>{t.whatEuriborBody}</Explain>
              </Control>
              <Control id="sim-spread" label={t.spread} value={s.spread} display={pct(s.spread / 100, 2)} min={0} max={3} step={0.05} onChange={set("spread")}>
                <Explain question={t.whatSpread}>{t.whatSpreadBody}</Explain>
              </Control>
            </div>
          </details>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>{fmt(t.forPrice, { price: eur(r.priceCents) })}</CardTitle>
            {r.reasons.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm">
                {r.reasons.map((reason) => (
                  <li key={reason}>{t[`reason_${reason}`]}</li>
                ))}
              </ul>
            )}
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-sm font-medium">{t.cashNeeded}</p>
              <p className="text-2xl font-semibold tabular-nums" data-testid="sim-cash">{eur(r.cashNeededCents)}</p>
              <dl className="space-y-0.5 text-sm text-muted-foreground">
                <div className="flex justify-between"><dt>{fmt(t.deposit, { pct: pct(1 - a.maxLtv, 0) })}</dt><dd className="tabular-nums">{eur(r.depositCents)}</dd></div>
                {r.taxCents === null || r.otherCostsCents === null ? (
                  <div className="flex justify-between gap-3"><dt>{t.purchaseCosts}</dt><dd className="tabular-nums">{eur(r.costsCents)}</dd></div>
                ) : (
                  <>
                    <div className="flex justify-between gap-3"><dt>{t.tax}</dt><dd className="tabular-nums" data-testid="sim-tax">{eur(r.taxCents)}</dd></div>
                    <div className="flex justify-between gap-3"><dt>{t.otherCosts}</dt><dd className="tabular-nums">{eur(r.otherCostsCents)}</dd></div>
                  </>
                )}
                <div className="flex justify-between"><dt>{t.youHave}</dt><dd className="tabular-nums">{eur(r.availableSavingsCents)}</dd></div>
              </dl>
              <p className={cn("text-sm font-medium", r.cashGapCents > 0 ? "text-destructive" : "text-success")}>
                {r.cashGapCents > 0 ? `${t.gap}: ${eur(r.cashGapCents)}` : t.noGap}
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">{t.monthlyPayment}</p>
              <p className="text-2xl font-semibold tabular-nums" data-testid="sim-payment">{eur(r.monthlyPaymentCents)}</p>
              <p className="text-sm">
                {t.dti}: <span className="font-semibold tabular-nums">{pct(r.debtToIncome)}</span>
              </p>
              <DtiBar dti={r.debtToIncome} cap={a.maxPaymentToIncome} stretch={a.stretchPaymentToIncome} />
              <p className="text-xs text-muted-foreground">{t.dtiHint}</p>
            </div>
            <div className="rounded-lg bg-muted/60 p-3 sm:col-span-2">
              <p className="text-sm font-medium">{fmt(t.stressTitle, { delta: a.stressRateDelta * 100 })}</p>
              <p className="text-sm text-muted-foreground">
                {fmt(t.stressBody, { rate: pct(r.stress.annualRate, 2), payment: eur(r.stress.monthlyPaymentCents), dti: pct(r.stress.debtToIncome) })}
              </p>
            </div>
            <div>
              <p className="text-sm font-medium">{t.maxPrice}</p>
              <p className="text-xl font-semibold tabular-nums">{eur(aff.maxPriceCents)}</p>
              <p className="text-xs text-muted-foreground">{aff.limitedBy === "income" ? t.limitedByIncome : t.limitedBySavings}</p>
            </div>
            <div>
              <p className="text-sm font-medium">{fmt(t.totalCost, { years: s.term })}</p>
              <p className="text-xl font-semibold tabular-nums">{whole(r.totalCostCents)}</p>
              <p className="text-xs text-muted-foreground">{t.totalCostHint}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.compareTitle}</CardTitle>
            <CardDescription>{fmt(t.compareNote, { euribor: pct(a.euribor12m, 2) })}</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground">
                  <th scope="col" className="py-1 font-medium" />
                  <th scope="col" className="py-1 pl-3 text-right font-medium">{t.rate}</th>
                  <th scope="col" className="py-1 pl-3 text-right font-medium">{t.payment}</th>
                  <th scope="col" className="py-1 pl-3 text-right font-medium">{t.totalInterest}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {[
                  { label: t.fixed, row: compare.fixed },
                  { label: t.variable, row: compare.variable },
                  { label: fmt(t.variableStressed, { delta: a.stressRateDelta * 100 }), row: compare.variableStressed },
                ].map(({ label, row }) => (
                  <tr key={label} className="border-t">
                    <th scope="row" className="py-2 text-left font-medium">{label}</th>
                    <td className="py-2 pl-3 text-right whitespace-nowrap">{pct(row.annualRate, 2)}</td>
                    <td className="py-2 pl-3 text-right whitespace-nowrap">{eur(row.monthlyPaymentCents)}</td>
                    <td className="py-2 pl-3 text-right whitespace-nowrap">{whole(row.totalInterestCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t.assumptions}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              <li>{fmt(t.assumptionLtv, { pct: pct(a.maxLtv, 0) })}</li>
              <li>{fmt(t.assumptionCap, { cap: pct(a.maxPaymentToIncome, 0), stretch: pct(a.stretchPaymentToIncome, 0) })}</li>
              <li>{fmt(t.assumptionAge, { age: a.maxAgeAtEnd })}</li>
              {region ? (
                <>
                  <li>{fmt(t.assumptionTax, { region: regionName ?? "", source: t.taxSource[TRANSFER_TAX[region].source], date: formatDate(TAX_AS_OF[TRANSFER_TAX[region].source], locale) })}</li>
                  <li>{fmt(t.assumptionOther, { pct: pct(OTHER_COSTS.rate, 0), min: eur(OTHER_COSTS.minCents) })}</li>
                </>
              ) : (
                <li>{fmt(s.region === "own" ? t.assumptionOwn : t.assumptionFlat, { pct: pct(a.purchaseCostsRate) })}</li>
              )}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">{t.disclaimer}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
