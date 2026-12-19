"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { affordability, assessPurchase } from "@/lib/calculators/affordability";
import { withAssumptions } from "@/lib/calculators/assumptions";
import { compareFixedVariable } from "@/lib/calculators/mortgage";
import { fmt } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { formatEUR, formatPercent } from "@/lib/i18n/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  const set = (k: keyof State) => (v: number) => setS((prev) => ({ ...prev, [k]: v }));
  const eur = (c: number) => formatEUR(c, locale);
  const pct = (x: number, d = 1) => formatPercent(x, locale, d);

  const calc = useMemo(() => {
    const a = withAssumptions({
      fixedRate: s.fixedRate / 100,
      euribor12m: s.euribor / 100,
      variableSpread: s.spread / 100,
      purchaseCostsRate: s.costsRate / 100,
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

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-2">
          <CardTitle>{m.common.simulation}</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setS(fromInitial(initial))}>
            <RotateCcw />
            {t.resetToPassport}
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          <Control id="sim-price" label={t.price} value={s.price} display={eur(s.price * 100)} min={50_000} max={1_500_000} step={5_000} onChange={set("price")} />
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
          <Control id="sim-fixed" label={t.fixedRate} value={s.fixedRate} display={pct(s.fixedRate / 100, 2)} min={0} max={8} step={0.05} onChange={set("fixedRate")} />
          <Control id="sim-euribor" label={t.euribor} value={s.euribor} display={pct(s.euribor / 100, 2)} min={-0.5} max={6} step={0.05} onChange={set("euribor")} />
          <Control id="sim-spread" label={t.spread} value={s.spread} display={pct(s.spread / 100, 2)} min={0} max={3} step={0.05} onChange={set("spread")} />
          <Control id="sim-costs" label={t.costs} value={s.costsRate} display={pct(s.costsRate / 100)} min={0} max={15} step={0.5} onChange={set("costsRate")} />
        </CardContent>
      </Card>

      <div className="space-y-4" aria-live="polite">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={r.verdict === "ready" ? "success" : r.verdict === "stretch" ? "warning" : "destructive"} className="text-sm" data-testid="sim-verdict">
                {verdict}
              </Badge>
              <span className="text-sm text-muted-foreground">{eur(r.priceCents)}</span>
            </div>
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
                <div className="flex justify-between"><dt>{t.purchaseCosts}</dt><dd className="tabular-nums">{eur(r.costsCents)}</dd></div>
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
              <p className="text-xl font-semibold tabular-nums">{eur(r.totalCostCents)}</p>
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
                <tr className="text-left text-muted-foreground">
                  <th scope="col" className="py-1 font-medium" />
                  <th scope="col" className="py-1 font-medium">{t.rate}</th>
                  <th scope="col" className="py-1 font-medium">{t.payment}</th>
                  <th scope="col" className="py-1 font-medium">{t.totalInterest}</th>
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
                    <td className="py-2">{pct(row.annualRate, 2)}</td>
                    <td className="py-2">{eur(row.monthlyPaymentCents)}</td>
                    <td className="py-2">{eur(row.totalInterestCents)}</td>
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
            <ul className="space-y-1 text-sm text-muted-foreground">
              <li><Badge variant="outline" className="mr-2">{m.common.assumption}</Badge>{fmt(t.assumptionLtv, { pct: pct(a.maxLtv, 0) })}</li>
              <li><Badge variant="outline" className="mr-2">{m.common.assumption}</Badge>{fmt(t.assumptionCap, { cap: pct(a.maxPaymentToIncome, 0), stretch: pct(a.stretchPaymentToIncome, 0) })}</li>
              <li><Badge variant="outline" className="mr-2">{m.common.assumption}</Badge>{fmt(t.assumptionAge, { age: a.maxAgeAtEnd })}</li>
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">{t.disclaimer}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
