"use client";

import { useMemo, useState } from "react";
import { investmentProjection } from "@/lib/calculators/savings";
import { useI18n } from "@/lib/i18n/client";
import { formatEUR, formatPercent } from "@/lib/i18n/format";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { ProjectionChart } from "./projection-chart";

function Row({ id, label, display, value, min, max, step, onChange, assumption }: { id: string; label: string; display: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; assumption?: string }) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
          {label}
          {assumption && <Badge variant="outline">{assumption}</Badge>}
        </label>
        <output htmlFor={id} className="text-sm font-semibold tabular-nums">{display}</output>
      </div>
      <Slider id={id} aria-label={label} value={[value]} min={min} max={max} step={step} onValueChange={([v]) => onChange(v)} />
    </div>
  );
}

export function ScenarioSimulator({ initialCents }: { initialCents: number }) {
  const { m, locale } = useI18n();
  const t = m.investments;
  const [initial, setInitial] = useState(Math.round(initialCents / 100));
  const [monthly, setMonthly] = useState(150);
  const [ret, setRet] = useState(4);
  const [years, setYears] = useState(15);
  const [inflation, setInflation] = useState(2);
  const points = useMemo(
    () => investmentProjection({ initialCents: initial * 100, monthlyCents: monthly * 100, annualReturn: ret / 100, years, inflation: inflation / 100 }),
    [initial, monthly, ret, years, inflation],
  );
  const last = points[points.length - 1];
  const eur = (c: number) => formatEUR(c, locale, { decimals: false });
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <Row id="inv-initial" label={t.initial} value={initial} display={eur(initial * 100)} min={0} max={200_000} step={500} onChange={setInitial} />
        <Row id="inv-monthly" label={t.monthly} value={monthly} display={eur(monthly * 100)} min={0} max={3_000} step={25} onChange={setMonthly} />
        <Row id="inv-return" label={t.annualReturn} value={ret} display={formatPercent(ret / 100, locale)} min={0} max={8} step={0.5} onChange={setRet} assumption={m.common.assumption} />
        <Row id="inv-years" label={t.years} value={years} display={String(years)} min={1} max={40} step={1} onChange={setYears} />
        <Row id="inv-inflation" label={t.inflation} value={inflation} display={formatPercent(inflation / 100, locale)} min={0} max={6} step={0.5} onChange={setInflation} assumption={m.common.assumption} />
        <dl className="grid grid-cols-3 gap-2">
          {[
            { label: t.finalValue, v: last.valueCents },
            { label: t.finalContributed, v: last.contributedCents },
            { label: t.finalReal, v: last.realValueCents },
          ].map((s) => (
            <div key={s.label} className="rounded-lg bg-muted/60 p-2">
              <dt className="text-xs text-muted-foreground">{s.label}</dt>
              <dd className="font-semibold tabular-nums">{eur(s.v)}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground">{t.assumptionNote}</p>
      </div>
      <ProjectionChart points={points} />
    </div>
  );
}
