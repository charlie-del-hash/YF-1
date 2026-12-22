"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2, ChevronDown, FileSearch, Lock, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addRecurringCosts } from "@/features/savings/actions";
import { fmt } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { formatDate, formatEUR, todayMadrid } from "@/lib/i18n/format";
import { parseEuroInput } from "@/lib/i18n/parse";
import { COST_CATEGORIES, type CostCategory } from "@/lib/savings/usual-bills";
import type { Found, FoundBill, KnownBill } from "@/lib/statements/recurring";
import type { MonthBase, Said } from "@/lib/statements/spending";
import { MAX_FILE_BYTES, type ReadError } from "@/lib/statements/types";
import { StatementMonth, type CurrentFigures } from "./statement-month";

/** What phones and computers call the files we read. Some don't know Norma 43, so the last ones stay open. */
const ACCEPT = ".csv,.txt,.tsv,.xlsx,.xls,.n43,.q43,.c43,.aeb,.pdf,text/csv,text/plain,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/octet-stream";

type Row = Omit<FoundBill, "rows"> & { on: boolean; text: string; money: string; wrong: boolean; open: boolean };
/** The page is open, but a part of it can't be downloaded any more. */
const offline = (): never => {
  throw new Error("offline");
};

type Step =
  | { at: "choose"; error?: ReadError | "offline" }
  | { at: "reading" }
  | { at: "review"; found: Omit<Found, "bills">; rows: Row[]; skipped: number; month: MonthBase | null }
  | { at: "saved"; count: number; month: MonthBase | null; said: Said }
  | { at: "month"; month: MonthBase; said: Said };

export function StatementImport({ known, current, debtsCents, sample }: { known: KnownBill[]; current: CurrentFigures; debtsCents: number; sample: boolean }) {
  const { m, locale } = useI18n();
  const t = m.statementImport;
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState<Step>({ at: "choose" });
  const [failed, setFailed] = useState<"refused" | "unsure" | null>(null);
  /** The field to go to, once it's on screen. */
  const [goTo, setGoTo] = useState<{ id: string } | null>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const [showKnown, setShowKnown] = useState(false);
  const started = useRef(false);
  const [saving, start] = useTransition();
  const eur = (c: number) => formatEUR(c, locale);
  const nameOf = (b: Pick<FoundBill, "name" | "label">) => b.name ?? t.labels[b.label ?? "debit"];

  // Once a new step is on screen, screen readers and keyboards go on from there.
  useEffect(() => {
    if (step.at === "review" || step.at === "saved") heading.current?.focus();
    else if (step.at === "choose" && started.current) choose.current?.focus();
    started.current = true;
  }, [step.at]);
  useEffect(() => {
    if (goTo) document.getElementById(goTo.id)?.focus();
  }, [goTo]);

  /** Everything happens here, on the device. The readers load when they're needed. */
  async function open(bytes: () => Promise<Uint8Array>) {
    setFailed(null);
    setStep({ at: "reading" });
    try {
      const [{ readStatement }, { findBills }, { spendingIn }] = await Promise.all([import("@/lib/statements/read"), import("@/lib/statements/recurring"), import("@/lib/statements/spending")]).catch(offline);
      const read = await readStatement(await bytes());
      if (!read.ok) return setStep({ at: "choose", error: read.error });
      const { bills, ...found } = findBills(read.movements, known);
      const month = spendingIn(read.movements, { bills, ...found });
      setStep({ at: "review", found, skipped: read.skipped, month: month.months.length > 0 ? month : null, rows: bills.slice(0, 50).map((b) => ({ ...b, on: b.sure && !b.already, text: b.name ?? "", money: eur(b.amountCents).replace(/\s?€/, ""), wrong: false, open: false })) });
    } catch (e) {
      // Whatever happens, the screen never stays on "reading".
      setStep({ at: "choose", error: e instanceof Error && e.message === "offline" ? "offline" : "unknown" });
    }
  }

  async function onFile(file: File) {
    if (file.size > MAX_FILE_BYTES) setStep({ at: "choose", error: "too_big" });
    else await open(async () => new Uint8Array(await file.arrayBuffer()));
    if (input.current) input.current.value = "";
  }
  const openSample = () =>
    open(async () => {
      const { luciaStatement } = await import("@/lib/demo/statement").catch(offline);
      return new TextEncoder().encode(luciaStatement(todayMadrid()));
    });

  if (step.at === "month") return <StatementMonth month={step.month} current={current} debtsCents={debtsCents} said={step.said} />;

  if (step.at === "saved")
    return (
      <Card data-testid="import-saved">
        <CardHeader>
          <h2 ref={heading} tabIndex={-1} className="flex scroll-mt-20 items-center gap-2 font-semibold outline-none">
            <CheckCircle2 aria-hidden className="size-5 text-success" />
            {step.count === 1 ? t.savedOne : fmt(t.saved, { count: step.count })}
          </h2>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {t.savedBody} {step.month && m.statementMonth.offer}
          </p>
          <div className="flex flex-wrap items-start gap-2">
            {step.month && (
              <Button onClick={() => setStep({ at: "month", month: step.month!, said: step.said })} data-testid="to-month">
                {m.statementMonth.cta}
              </Button>
            )}
            <StartMissionButton kind="cut_spending" inputs={{ targetMonthlyCents: 20_000 }} label={m.savings.cutsStart} variant={step.month ? "outline" : "default"} goTo />
            <Button asChild variant="outline">
              <Link href="/app/savings">{t.seeBills}</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );

  if (step.at !== "review")
    return (
      <div className="space-y-4">
        <Card>
          <CardContent className="space-y-4">
            {step.at === "choose" && step.error && (
              <div role="alert" className="space-y-1 rounded-lg bg-warning-soft p-3 text-sm" data-testid="import-error" data-error={step.error}>
                <p className="font-medium">{t.errors[step.error].title}</p>
                <p>{t.errors[step.error].body}</p>
              </div>
            )}
            <p className="flex gap-2 text-sm">
              <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>{t.privacy}</span>
            </p>
            <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden data-testid="statement-file" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button ref={choose} disabled={step.at === "reading"} onClick={() => input.current?.click()} data-testid="choose-statement">
                <Upload />
                {step.at === "reading" ? t.reading : t.choose}
              </Button>
              {sample && (
                <Button variant="outline" disabled={step.at === "reading"} onClick={openSample} data-testid="sample-statement">
                  <FileSearch />
                  {t.sample}
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{t.formats}</p>
          </CardContent>
        </Card>
        <details className="group rounded-xl border bg-card px-4" open={step.at === "choose" && step.error !== undefined}>
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
            {t.howTitle}
            <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <ol className="list-decimal space-y-1.5 pb-4 pl-5 text-sm text-muted-foreground">
            {t.how.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
        </details>
      </div>
    );

  const { rows, found, skipped, month } = step;
  const change = (id: string, patch: Partial<Row>) => setStep({ ...step, rows: rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const chosen = rows.filter((r) => r.on);
  const perMonth = (r: Row) => {
    const cents = parseEuroInput(r.money) ?? r.amountCents;
    return r.frequency === "yearly" ? cents / 12 : cents;
  };

  function save() {
    const checked = rows.map((r) => {
      const wrong = r.on && !(parseEuroInput(r.money) ?? 0);
      return { ...r, wrong, open: r.open || wrong };
    });
    const first = checked.find((r) => r.wrong);
    if (first) {
      setStep({ ...step, rows: checked } as Step);
      if (first.already) setShowKnown(true);
      return setGoTo({ id: `bill-${first.id}-money` });
    }
    setFailed(null);
    start(async () => {
      // Without an answer they may have been saved or not, so trying again could add them twice.
      const r = await addRecurringCosts(
        chosen.map((c) => ({ name: c.text.trim() || nameOf(c), category: c.category, amountCents: parseEuroInput(c.money)!, frequency: c.frequency, essential: c.essential })),
      ).catch(() => null);
      if (!r?.ok) return setFailed(r ? "refused" : "unsure");
      // As they've just left it: how much, what kind, whether it's essential. The month counts that, and doesn't ask again.
      const said: Said = Object.fromEntries(chosen.map((c) => [c.id, { name: c.text.trim() || nameOf(c), monthlyCents: Math.round(perMonth(c)), category: c.category, essential: c.essential }]));
      setStep({ at: "saved", count: chosen.length, month, said });
      router.refresh();
    });
  }

  const row = (r: Row) => {
    const id = `bill-${r.id}`;
    const each = { 1: t.every1, 2: t.every2, 3: t.every3, 6: t.every6, 12: t.every12 }[r.every];
    return (
      <li key={r.id} className="space-y-1 py-3" data-bill={nameOf(r)} data-on={r.on}>
        <div className="flex items-start gap-3">
          <input id={id} type="checkbox" checked={r.on} onChange={(e) => change(r.id, { on: e.target.checked })} className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" />
          <label htmlFor={id} className="min-w-0 flex-1">
            <span className="block font-medium">{r.text.trim() || nameOf(r)}</span>
            <span className="block text-xs text-muted-foreground">
              {r.every !== 1 && r.every !== 12 ? fmt(r.average ? t.sharedAverage : t.shared, { each, amount: eur(r.chargeCents) }) : r.average ? fmt(t.average, { each }) : each}
              {" · "}
              {fmt(t.last, { date: formatDate(r.last, locale) })}
            </span>
            {!r.sure && !r.already && <span className="block text-xs">{r.maybe !== null ? fmt(t.hintSame, { name: r.maybe }) : r.label === "transfer" ? t.hintTransfer : r.name === null ? t.hintUnknown : r.times === 1 ? t.hintOnce : t.hintMaybe}</span>}
          </label>
          <span className="shrink-0 text-right font-semibold tabular-nums">
            {eur(parseEuroInput(r.money) ?? r.amountCents)}
            <span className="text-xs font-normal text-muted-foreground">{r.frequency === "yearly" ? m.common.perYear : m.common.perMonth}</span>
          </span>
        </div>
        <details className="group pl-8" open={r.open} onToggle={(e) => e.currentTarget.open !== r.open && change(r.id, { open: e.currentTarget.open })}>
          <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1 text-sm text-primary [&::-webkit-details-marker]:hidden">
            {t.edit}
            <span className="sr-only">: {nameOf(r)}</span>
            <ChevronDown aria-hidden className="size-3.5 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <div className="grid gap-3 pt-1 pb-2 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-name`}>{m.savings.costName}</Label>
              <Input id={`${id}-name`} value={r.text} placeholder={nameOf(r)} maxLength={80} onChange={(e) => change(r.id, { text: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-money`}>{r.frequency === "yearly" ? t.amountYear : t.amountMonth}</Label>
              <Input id={`${id}-money`} value={r.money} inputMode="decimal" aria-invalid={r.wrong} onChange={(e) => change(r.id, { money: e.target.value, wrong: false })} aria-describedby={r.wrong ? `${id}-error` : undefined} />
              {r.wrong && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{t.badAmount}</p>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-type`}>{m.savings.costCategory}</Label>
              <select id={`${id}-type`} value={r.category} onChange={(e) => change(r.id, { category: e.target.value as CostCategory })} className="h-10 rounded-md border border-input bg-card px-3 text-base md:text-sm">
                {COST_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{m.costCategories[c]}</option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={r.essential} onChange={(e) => change(r.id, { essential: e.target.checked })} className="size-4 accent-[var(--primary)]" />
              {m.savings.costEssential}
            </label>
          </div>
        </details>
      </li>
    );
  };

  const fresh = rows.filter((r) => r.sure && !r.already);
  const look = rows.filter((r) => !r.sure && !r.already);
  const already = rows.filter((r) => r.already);
  const notes = [found.days < 80 && fmt(t.short, { days: found.days }), skipped === 1 ? t.skippedOne : skipped > 1 && fmt(t.skipped, { count: skipped })].filter((x): x is string => Boolean(x));
  return (
    <div className="space-y-4" data-testid="import-review">
      <div className="space-y-1">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 text-lg font-semibold outline-none">
          {fresh.length + look.length === 0 ? (already.length ? t.allKnown : t.none) : fresh.length + look.length === 1 ? t.foundOne : fmt(t.found, { count: fresh.length + look.length })}
        </h2>
        <p className="text-sm text-muted-foreground">
          {fmt(t.period, { from: formatDate(found.from, locale), to: formatDate(found.to, locale) })} {fresh.length + look.length === 0 && !already.length ? t.noneBody : t.reviewBody}
        </p>
        {notes.map((n) => (
          <p key={n} className="text-sm text-muted-foreground">{n}</p>
        ))}
        <Button variant="link" size="sm" className="h-auto px-0 py-1" disabled={saving} onClick={() => setStep({ at: "choose" })}>
          {t.another}
        </Button>
      </div>

      {fresh.length > 0 && (
        <Card>
          <CardContent>
            <ul className="divide-y" data-testid="bills-new">{fresh.map(row)}</ul>
          </CardContent>
        </Card>
      )}
      {look.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t.lookTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y" data-testid="bills-look">{look.map(row)}</ul>
          </CardContent>
        </Card>
      )}
      {already.length > 0 && (
        <details className="group rounded-xl border bg-card px-4" open={showKnown} onToggle={(e) => setShowKnown(e.currentTarget.open)} data-testid="bills-already">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
            <span>
              {t.alreadyTitle} <Badge variant="secondary">{already.length}</Badge>
            </span>
            <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <ul className="divide-y pb-2">{already.map(row)}</ul>
        </details>
      )}

      {/* With bills still ticked it comes after saving them, so that none is lost. */}
      {month && chosen.length === 0 && (
        <Card>
          <CardContent className="space-y-3">
            <p className="text-sm">{m.statementMonth.offer}</p>
            <Button onClick={() => setStep({ at: "month", month, said: {} })} data-testid="to-month">
              {m.statementMonth.cta}
            </Button>
          </CardContent>
        </Card>
      )}
      {(fresh.length + look.length > 0 || chosen.length > 0) && (
        <div className="sticky bottom-16 z-20 -mx-4 space-y-2 border-t bg-background/95 px-4 py-3 backdrop-blur lg:bottom-0">
          {failed === "refused" && <p role="alert" className="text-sm text-destructive">{t.saveError}</p>}
          {failed === "unsure" && (
            <p role="alert" className="text-sm text-destructive">
              {t.saveUnsure}{" "}
              <Link href="/app/savings" className="font-medium underline underline-offset-4">{t.seeBills}</Link>
            </p>
          )}
          <Button disabled={saving || chosen.length === 0} onClick={save} className="w-full sm:w-auto" data-testid="save-bills">
            {saving ? m.common.saving : chosen.length === 0 ? t.saveNone : fmt(chosen.length === 1 ? t.saveOne : t.save, { count: chosen.length, total: eur(Math.round(chosen.reduce((s, r) => s + perMonth(r), 0))) })}
          </Button>
        </div>
      )}
    </div>
  );
}
