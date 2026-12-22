/**
 * A typical month from a statement (DECISIONS.md D45): what comes in, what's
 * essential and what's variable. Plain rules over whole months. What they
 * can't place is asked about, never guessed, and people have no name here.
 */
import { startsEssential, type CostCategory } from "../savings/usual-bills";
import { beforePeople, businessIn, categoryOf, companyIn, PRIVATE } from "./companies";
import { incomeFrom, median, type Income, type Pay } from "./income";
import { kindOf, ruleText, title, withoutRefund, wordsOf, type Kind } from "./kinds";
import { ESSENTIAL_LABELS, placeIn, placeWord, visitIn, type SpendingLabel } from "./places";
import type { Found, FoundBill } from "./recurring";
import { upper } from "./text";
import type { Movement } from "./types";

/** `name` is what the user calls it, for a bill with no type of its own. */
export type Line = { label: SpendingLabel; cents: number; name?: string };
/** What only the user can say: which kind of spending these are, or that they aren't. */
export type AskKey = "transfer_repeat" | "transfers" | "bizum" | "cash" | "credit_card" | "card" | "charges" | "others";
export type Ask = {
  /** The group's key or, for a bill or a repeated transfer, its own: one can be the rent and another money for the family. */
  id: string;
  key: AskKey;
  cents: number;
  times: number;
  examples: string[];
};
export type Use = "essential" | "variable" | "leave_out";
type List = "essential" | "variable" | "leftOut";
type Place = { list: List; label: SpendingLabel } | { ask: AskKey };

export type Spending = {
  essential: Line[];
  variable: Line[];
  unplaced: Ask[];
  /** Not spending, no longer paid, or already in the Passport's debts. */
  leftOut: Line[];
  income: Income & {
    /** Other money that comes in most months, per month. It may be income, or a flatmate paying their half. */
    otherCents: number;
    /** The rest: a car sold, a tax refund. In total, and when, if it was all in one month. Never offered as monthly income. */
    single: { cents: number; times: number; month: string | null } | null;
  };
  /** The whole months it's worked out from. None if there aren't two. */
  months: string[];
};
/** Everything but the bills, which the user can still correct. */
export type MonthBase = Spending & { bills: { id: string; place: Place; cents: number; times: number; name: string | null }[] };
/** The bills the user has just saved, as they left them. */
export type Said = Partial<Record<string, { name: string; monthlyCents: number; category: CostCategory; essential: boolean }>>;

const PAY = /\b(NOMINAS?|SALARIO|SALARY|PAYROLL|HABERES|PAGA EXTRA|PENSION(ES)?|PRESTACION(ES)?(?! (DE )?SERVICIOS?)|SUBSIDIO|SEPE|INSS)\b/;
/** Whatever the text says, these aren't pay. */
const NOT_PAY: ReadonlySet<Kind> = new Set(["own_money", "bizum", "cash", "loan", "card_total", "refund"]);
/** Neither spending nor income when it comes in. */
const NOT_INCOME: ReadonlySet<Kind> = new Set(["own_money", "loan", "card_total"]);

const dayOf = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
const next = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 7);

/** Months the statement covers from start to end, give or take a couple of quiet days. */
function wholeMonths(from: string, to: string): string[] {
  const months: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = next(m)) {
    if (m === from.slice(0, 7) && Number(from.slice(8)) > 3) continue;
    if (m === to.slice(0, 7) && Number(to.slice(8)) < lastDay(m) - 2) continue;
    months.push(m);
  }
  return months.length >= 2 ? months : [];
}

const placed = (label: SpendingLabel): Place => ({ list: ESSENTIAL_LABELS.has(label) ? "essential" : "variable", label });
const labelOf = (category: Exclude<CostCategory, "other" | "loan">): SpendingLabel => (category === "delivery" ? "restaurants" : category);

function placeOf(text: string, kind: Kind): Place {
  switch (kind) {
    case "own_money":
      return { list: "leftOut", label: "own_transfers" };
    case "loan":
      return { list: "leftOut", label: "loans" };
    case "bizum":
    case "cash":
      return { ask: kind };
    case "card_total":
      return { ask: "credit_card" };
    case "transfer":
      return { ask: "transfers" };
    case "groceries":
      return placed("groceries");
    case "fuel":
      return placed("transport");
    case "fee":
      return placed("fees");
  }
  const bill = kind === "debit";
  const company = companyIn(text, bill);
  if (company?.category === "loan") return { list: "leftOut", label: "loans" };
  // On a direct debit the company is what counts ("Seguros El Corte Inglés"); elsewhere, the place they went to.
  const visit = visitIn(text);
  if (visit && !bill) return placed(visit);
  if (company && company.category !== "other") return { list: company.essential ? "essential" : "variable", label: labelOf(company.category as Exclude<CostCategory, "other" | "loan">) };
  if (/\b(TGSS|SEGURIDAD SOCIAL|CUOTA (DE )?AUTONOMOS?)\b/.test(text)) return placed("social_security");
  const place = placeIn(text, kind === "card");
  if (place) return placed(place);
  const category = bill ? categoryOf(text) : "other";
  if (category !== "other" && category !== "loan") return { list: startsEssential(category) ? "essential" : "variable", label: labelOf(category) };
  if (visit) return placed(visit);
  return { ask: kind === "card" ? "card" : bill || company ? "charges" : "others" };
}

/** Where a bill goes. Its own mark decides: a membership in transport isn't essential. */
function placeOfBill(b: FoundBill): Place {
  if (b.label === "transfer") return { ask: "transfer_repeat" };
  if (b.category === "loan") return { list: "leftOut", label: "loans" };
  if (b.label === "fee") return placed("fees");
  if (b.label === "community" || b.label === "social_security") return placed(b.label);
  if (b.category === "other") {
    const place = b.name ? placeIn(upper(b.name)) : null;
    return place ? placed(place) : { ask: "charges" };
  }
  return { list: b.essential ? "essential" : "variable", label: labelOf(b.category) };
}

/** A place to jog the user's memory. Only what the bills would show too: never a person. */
function exampleOf(text: string, kind: Kind): string | null {
  if (PRIVATE.test(text)) return null;
  const words = kind === "card" ? beforePeople(wordsOf(text)) : kind === "debit" || kind === "other" ? businessIn(text, wordsOf) : null;
  return words && words.length > 0 ? title(words) : null;
}

/** Who it was paid to, for finding what a refund gives back. It stays here. */
function payeeOf(text: string, kind: Kind): string {
  if (kind === "transfer" || kind === "bizum") return `${kind}:${wordsOf(text).filter((w) => !/^(TRANSF\w*|TRANS|TRF|BIZUM|ENVIAD[AO]|EMITIDA|REALIZADA|RECIBID[AO])$/.test(w)).slice(0, 3).join(" ")}`;
  return companyIn(text, true)?.name ?? placeWord(text) ?? wordsOf(text)[0] ?? text;
}

const MONTH_NAMES = /^(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|SETIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE|MES)$/;
/** Tells one payer from another. It stays here. */
const payerOf = (text: string) =>
  wordsOf(withoutRefund(text))
    .filter((w) => !PAY.test(w) && !MONTH_NAMES.test(w) && w !== "ABONO")
    .slice(0, 2)
    .join(" ");

type Charge = { date: string; cents: number; kind: Kind; text: string; payee: string; place: Place; inMonths: boolean; billed: boolean };

export function spendingIn(movements: Movement[], found: Found): MonthBase {
  const months = wholeMonths(found.from, found.to);
  const out: MonthBase = { months, income: { ...incomeFrom([], [], ""), otherCents: 0, single: null }, essential: [], variable: [], unplaced: [], leftOut: [], bills: [] };
  if (months.length === 0) return out;
  const whole = new Set(months);
  const perMonth = (cents: number) => Math.round(cents / months.length);

  // Bills count for what they cost a month, not for how many happened to fall in these months.
  const billed = new Set([...found.stopped, ...found.bills].flatMap((b) => b.rows));
  const charges: Charge[] = [];
  const credits: { date: string; cents: number; kind: Kind; real: Kind; payee: string; inMonths: boolean }[] = [];
  const pays: Pay[] = [];
  for (const [row, m] of movements.entries()) {
    const type = upper(m.type ?? "");
    const said = ruleText(m);
    const kind = kindOf(said, type);
    // A payslip, or one being undone.
    if ((m.amountCents > 0 ? !NOT_PAY.has(kind) : kind === "refund") && PAY.test(`${type} ${said}`)) {
      pays.push({ date: m.date, cents: m.amountCents, payer: payerOf(said) });
      continue;
    }
    // A refund goes back to where the money was spent, so it's read without that word.
    const text = withoutRefund(said);
    const real = kind === "refund" ? kindOf(text, withoutRefund(type)) : kind;
    const inMonths = whole.has(m.date.slice(0, 7));
    if (m.amountCents > 0) credits.push({ date: m.date, cents: m.amountCents, kind, real, payee: payeeOf(text, real), inMonths });
    else charges.push({ date: m.date, cents: -m.amountCents, kind: real, text, payee: payeeOf(text, real), place: placeOf(text, real), inMonths, billed: billed.has(row) });
  }

  const income: { date: string; cents: number; payee: string }[] = [];
  for (const c of credits.sort((a, b) => a.date.localeCompare(b.date))) {
    if (NOT_INCOME.has(c.kind)) continue;
    const rest = takeBack(c, charges);
    if (rest > 0 && c.inMonths) income.push({ ...c, cents: rest });
  }

  const loose = charges.filter((c) => !c.billed && c.cents > 0);
  const repeated = repeatedTransfers(loose, found.to);
  out.unplaced = repeated.map((r, i) => ({ id: `transfer-${i}`, key: "transfer_repeat", cents: r.at(-1)!.cents, times: r.length, examples: [] }));

  const lines: Record<List, Map<SpendingLabel, number>> = { essential: new Map(), variable: new Map(), leftOut: new Map() };
  const asks = new Map<AskKey, { total: number; times: number; names: Map<string, number> }>();
  for (const c of loose) {
    if (!c.inMonths || repeated.some((r) => r.includes(c))) continue;
    if ("list" in c.place) {
      lines[c.place.list].set(c.place.label, (lines[c.place.list].get(c.place.label) ?? 0) + c.cents);
      continue;
    }
    const ask = asks.get(c.place.ask) ?? { total: 0, times: 0, names: new Map() };
    asks.set(c.place.ask, ask);
    ask.total += c.cents;
    ask.times += 1;
    const name = exampleOf(c.text, c.kind);
    if (name) ask.names.set(name, (ask.names.get(name) ?? 0) + c.cents);
  }
  for (const [key, a] of asks) out.unplaced.push({ id: key, key, cents: perMonth(a.total), times: a.times, examples: [...a.names].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([name]) => name) });
  for (const list of ["essential", "variable", "leftOut"] as const) out[list] = [...lines[list]].map(([label, total]) => ({ label, cents: perMonth(total) }));

  const gone = found.stopped.filter((s) => s.rows.some((row) => whole.has(movements[row].date.slice(0, 7)))).reduce((sum, s) => sum + s.monthlyCents, 0);
  if (gone > 0) out.leftOut.push({ label: "stopped", cents: gone });
  out.bills = found.bills.map((b) => ({ id: b.id, place: placeOfBill(b), cents: b.frequency === "yearly" ? Math.round(b.amountCents / 12) : b.amountCents, times: b.times, name: b.name }));
  // What comes from someone most months can be counted on. A car sold in September can't.
  // Nor can much more than someone usually sends, even if they send something every month.
  const usual = income.filter((x) => x.cents <= 3 * median(income.filter((y) => y.payee === x.payee).map((y) => y.cents)));
  const monthsOf = (payee: string) => new Set(usual.filter((x) => x.payee === payee).map((x) => x.date.slice(0, 7))).size;
  const often = usual.filter((x) => monthsOf(x.payee) >= months.length / 2 && monthsOf(x.payee) >= 2);
  const once = income.filter((x) => !often.includes(x));
  const when = new Set(once.map((x) => x.date.slice(0, 7)));
  out.income = {
    ...incomeFrom(pays, months, found.to),
    otherCents: perMonth(often.reduce((sum, x) => sum + x.cents, 0)),
    single: once.length > 0 ? { cents: once.reduce((sum, x) => sum + x.cents, 0), times: once.length, month: when.size === 1 ? [...when][0] : null } : null,
  };
  return out;
}

/**
 * Takes money back off what was bought, and gives what's left of it. It has to
 * be from the same payee, bought before. If the bank says it's a refund it can
 * cover several purchases; if not, only one that cost as much or more, because
 * a shop can also be who pays someone.
 */
function takeBack(credit: { date: string; cents: number; kind: Kind; real: Kind; payee: string }, charges: Charge[]): number {
  const refund = credit.kind === "refund";
  if (!refund && ["transfer", "bizum", "cash"].includes(credit.kind)) return credit.cents;
  // "Devolución transferencia", without saying whose: the one for that money.
  const nameless = credit.payee === `${credit.real}:`;
  const bought = charges.filter((x) => (nameless ? x.kind === credit.real && x.cents === credit.cents : x.payee === credit.payee) && x.date <= credit.date && x.cents > 0).sort((a, b) => b.date.localeCompare(a.date));
  const exact = bought.find((x) => x.cents === credit.cents) ?? bought.find((x) => x.cents > credit.cents);
  if (exact) {
    // A bill sent back and paid again: the bill stays, and the second payment is the one too many.
    const again = exact.billed ? charges.find((x) => !x.billed && x.payee === exact.payee && x.cents === credit.cents && Math.abs(dayOf(x.date) - dayOf(credit.date)) <= 45) : undefined;
    (again ?? exact).cents -= credit.cents;
    return 0;
  }
  if (!refund) return credit.cents;
  let rest = credit.cents;
  for (const x of bought) {
    const back = Math.min(rest, x.cents);
    x.cents -= back;
    rest -= back;
  }
  // A few cents more are the exchange rate, or the postage.
  return rest <= Math.max(100, 0.05 * credit.cents) ? 0 : rest;
}

/** Two transfers a month apart, for the same money and to the same person, still coming: too few to be a bill, but it may be the new rent. */
function repeatedTransfers(charges: Charge[], to: string): Charge[][] {
  const groups = new Map<string, Charge[]>();
  for (const c of charges) if (c.kind === "transfer") groups.set(`${c.payee} ${c.cents}`, [...(groups.get(`${c.payee} ${c.cents}`) ?? []), c]);
  return [...groups.values()].filter((g) => {
    g.sort((a, b) => a.date.localeCompare(b.date));
    const apart = g.slice(1).map((c, i) => dayOf(c.date) - dayOf(g[i].date));
    return g.length >= 2 && apart.every((d) => d >= 25 && d <= 36) && dayOf(g.at(-1)!.date) + 45 >= dayOf(to);
  });
}

/** The month with its bills in: as the user saved them or, for the rest, as they were found. */
export function withBills(base: MonthBase, said: Said): Spending {
  const lists: Record<List, Line[]> = { essential: [...base.essential], variable: [...base.variable], leftOut: [...base.leftOut] };
  const unplaced = [...base.unplaced];
  const add = (list: List, line: Line) => {
    const i = line.name === undefined ? lists[list].findIndex((l) => l.label === line.label && l.name === undefined) : -1;
    if (i === -1) lists[list].push(line);
    else lists[list][i] = { ...line, cents: lists[list][i].cents + line.cents };
  };
  for (const b of base.bills) {
    const s = said[b.id];
    if (s) {
      const list = s.essential ? "essential" : "variable";
      if (s.category === "loan") add("leftOut", { label: "loans", cents: s.monthlyCents });
      else if (s.category === "other") add(list, { label: "other_bills", cents: s.monthlyCents, name: s.name });
      else add(list, { label: labelOf(s.category), cents: s.monthlyCents });
    } else if ("list" in b.place) add(b.place.list, { label: b.place.label, cents: b.cents });
    else unplaced.push({ id: `bill-${b.id}`, key: b.place.ask, cents: b.cents, times: b.times, examples: b.name ? [b.name] : [] });
  }
  const tidy = <T extends { cents: number }>(l: T[]) => l.filter((x) => x.cents > 0).sort((a, b) => b.cents - a.cents);
  return { months: base.months, income: base.income, essential: tidy(lists.essential), variable: tidy(lists.variable), leftOut: tidy(lists.leftOut), unplaced: tidy(unplaced) };
}

/** The two figures for the Passport, with what the user has said about the rest. */
export function totals(s: Spending, uses: Partial<Record<string, Use>>): { essential: number; variable: number; pending: number } {
  const sum = (l: { cents: number }[]) => l.reduce((t, x) => t + x.cents, 0);
  const said = (use: Use) => sum(s.unplaced.filter((u) => uses[u.id] === use));
  return { essential: sum(s.essential) + said("essential"), variable: sum(s.variable) + said("variable"), pending: s.unplaced.filter((u) => !uses[u.id]).length };
}
