/**
 * A typical month from a statement (DECISIONS.md D45): what comes in, what's
 * essential and what's variable. Plain rules over whole months. What they
 * can't place is asked about, never guessed, and people have no name here.
 */
import { beforePeople, businessIn, companyIn, PRIVATE } from "./companies";
import { kindOf, ruleText, title, wordsOf, type Kind } from "./kinds";
import { ESSENTIAL_LABELS, placeIn, type SpendingLabel } from "./places";
import type { Found, FoundBill } from "./recurring";
import { upper } from "./text";
import type { Movement } from "./types";

export type Line = { label: SpendingLabel; cents: number };
/** What only the user can say: which kind of spending these are, or that they aren't. */
export type AskKey = "transfer_repeat" | "transfers" | "bizum" | "cash" | "credit_card" | "card" | "charges";
export type Ask = {
  /** The group's key or, for a bill, `bill-` and its id: two transfers can be the rent and money for the family. */
  id: string;
  key: AskKey;
  cents: number;
  times: number;
  examples: string[];
};
export type Use = "essential" | "variable" | "leave_out";

export type Spending = {
  /** The whole months it's worked out from. None if there aren't two. */
  months: string[];
  income: {
    /** Pay, pensions and benefits, per month. Null if there are none. */
    cents: number | null;
    /** A month with clearly more: it may be extra pay. */
    extraIn: string | null;
    /** Other money coming in, per month: it may be income, or a friend paying back. */
    otherCents: number;
  };
  essential: Line[];
  variable: Line[];
  unplaced: Ask[];
  /** Not spending, or already in the Passport's debts. */
  leftOut: Line[];
};

const PAY = /\b(NOMINAS?|SALARIO|SALARY|PAYROLL|HABERES|PAGA EXTRA|PENSION(ES)?|PRESTACION(ES)?|SUBSIDIO|SEPE|INSS)\b/;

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

type Place = { list: "essential" | "variable" | "leftOut"; label: SpendingLabel } | { ask: AskKey };
const placed = (label: SpendingLabel): Place => ({ list: ESSENTIAL_LABELS.has(label) ? "essential" : "variable", label });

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
  const company = companyIn(text, kind === "debit");
  if (company?.category === "loan") return { list: "leftOut", label: "loans" };
  if (company && company.category !== "other") return { list: company.essential ? "essential" : "variable", label: company.category === "delivery" ? "restaurants" : company.category };
  if (/\b(TGSS|SEGURIDAD SOCIAL|CUOTA (DE )?AUTONOMOS?)\b/.test(text)) return placed("social_security");
  const place = placeIn(text);
  if (place) return placed(place);
  return { ask: kind === "debit" || (kind === "other" && company) ? "charges" : "card" };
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
  return { list: b.essential ? "essential" : "variable", label: b.category === "delivery" ? "restaurants" : b.category };
}

/** A place to jog the user's memory. Only what the bills would show too: never a person. */
function exampleOf(text: string, ask: AskKey): string | null {
  if ((ask !== "card" && ask !== "charges") || PRIVATE.test(text)) return null;
  const words = ask === "card" ? beforePeople(wordsOf(text)) : businessIn(text, wordsOf);
  return words && words.length > 0 ? title(words) : null;
}

const median = (n: number[]) => {
  const s = [...n].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

export function spendingIn(movements: Movement[], found: Found): Spending {
  const months = wholeMonths(found.from, found.to);
  const out: Spending = { months, income: { cents: null, extraIn: null, otherCents: 0 }, essential: [], variable: [], unplaced: [], leftOut: [] };
  if (months.length === 0) return out;
  const whole = new Set(months);
  const perMonth = (cents: number) => Math.round(cents / months.length);

  // Bills count for what they cost a month, not for how many happened to fall in these months.
  const billed = new Set([...found.stopped, ...found.bills.flatMap((b) => b.rows)]);
  const lines = { essential: new Map<SpendingLabel, number>(), variable: new Map<SpendingLabel, number>(), leftOut: new Map<SpendingLabel, number>() };
  const asks = new Map<AskKey, { total: number; times: number; names: Map<string, number> }>();
  const askAbout = (key: AskKey) => asks.get(key) ?? asks.set(key, { total: 0, times: 0, names: new Map() }).get(key)!;

  const pay = new Map(months.map((m) => [m, 0]));
  let other = 0;
  for (const [row, m] of movements.entries()) {
    if (!whole.has(m.date.slice(0, 7)) || billed.has(row)) continue;
    const text = ruleText(m);
    const kind = kindOf(text, upper(m.type ?? ""));
    // A refund goes back to where the money was spent.
    const place = placeOf(text, kind === "refund" ? "card" : kind);
    if (m.amountCents > 0 && kind !== "refund") {
      if (PAY.test(`${upper(m.type ?? "")} ${text}`)) pay.set(m.date.slice(0, 7), pay.get(m.date.slice(0, 7))! + m.amountCents);
      else if (!("list" in place)) other += m.amountCents;
      // Money back from a shop, without saying so.
      else if (place.list !== "leftOut") lines[place.list].set(place.label, (lines[place.list].get(place.label) ?? 0) - m.amountCents);
      continue;
    }
    const cents = -m.amountCents;
    if ("list" in place) {
      lines[place.list].set(place.label, (lines[place.list].get(place.label) ?? 0) + cents);
      continue;
    }
    const ask = askAbout(place.ask);
    ask.total += cents;
    if (cents > 0) ask.times += 1;
    const name = exampleOf(text, place.ask);
    if (name) ask.names.set(name, (ask.names.get(name) ?? 0) + cents);
  }

  const bills = found.bills.map((b) => ({ b, place: placeOfBill(b), cents: b.frequency === "yearly" ? Math.round(b.amountCents / 12) : b.amountCents }));

  for (const list of ["essential", "variable", "leftOut"] as const) {
    const cents = new Map([...lines[list]].map(([label, total]) => [label, perMonth(total)]));
    for (const { place, cents: amount } of bills) if ("list" in place && place.list === list) cents.set(place.label, (cents.get(place.label) ?? 0) + amount);
    out[list] = [...cents].filter(([, c]) => c > 0).map(([label, c]) => ({ label, cents: c })).sort((a, b) => b.cents - a.cents);
  }
  const groups = [...asks].map(([key, a]): Ask => ({ id: key, key, cents: perMonth(a.total), times: a.times, examples: [...a.names].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([name]) => name) }));
  const each = bills.flatMap(({ b, place, cents }): Ask[] => ("list" in place ? [] : [{ id: `bill-${b.id}`, key: place.ask, cents, times: b.times, examples: b.name ? [b.name] : [] }]));
  out.unplaced = [...each, ...groups].filter((a) => a.cents > 0).sort((a, b) => b.cents - a.cents);

  const paid = [...pay.values()].filter((c) => c > 0);
  if (paid.length > 0) {
    const lastYear = [...pay.values()].slice(-12);
    const usual = median(paid);
    out.income.cents = lastYear.length === 12 ? Math.round(lastYear.reduce((s, c) => s + c, 0) / 12) : usual;
    out.income.extraIn = lastYear.length === 12 ? null : ([...pay].filter(([, c]) => c > 1.3 * usual).at(-1)?.[0] ?? null);
  }
  out.income.otherCents = perMonth(other);
  return out;
}

/** The two figures for the Passport, with what the user has said about the rest. */
export function totals(s: Spending, uses: Partial<Record<string, Use>>): { essential: number; variable: number; pending: number } {
  const sum = (l: { cents: number }[]) => l.reduce((t, x) => t + x.cents, 0);
  const said = (use: Use) => sum(s.unplaced.filter((u) => uses[u.id] === use));
  return { essential: sum(s.essential) + said("essential"), variable: sum(s.variable) + said("variable"), pending: s.unplaced.filter((u) => !uses[u.id]).length };
}
