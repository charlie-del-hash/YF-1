/**
 * Finds the bills in a statement (DECISIONS.md D44): charges from the same
 * company that come at a steady pace. Plain rules, no AI, and always a
 * proposal: the user checks every one before anything is saved.
 *
 * People's names never leave this file. A transfer, or a bill from someone
 * with a person's name, comes out without one for the user to name.
 */
import { startsEssential, type CostCategory } from "../savings/usual-bills";
import { categoryOf, companyIn, FUEL, GROCERIES, looksLikePerson } from "./companies";
import type { Movement } from "./types";

export type BillLabel = "loan" | "fee" | "transfer" | "debit" | "community" | "social_security";
export type FoundBill = {
  id: string;
  /** Null when it could be someone's name: `label` says what it is instead. */
  name: string | null;
  label: BillLabel | null;
  category: CostCategory;
  essential: boolean;
  /** What to save: per month, or per year if it's yearly. */
  amountCents: number;
  frequency: "monthly" | "yearly";
  /** Months between charges, and what each one was if that isn't what's saved. */
  every: 1 | 2 | 3 | 12;
  chargeCents: number;
  /** The charges aren't all the same, so the amount is an average. */
  average: boolean;
  times: number;
  last: string;
  /** Ticked from the start. The others need a look: a transfer, or something seen only once. */
  sure: boolean;
  /** Something like it is already on the list. */
  already: boolean;
};
export type Found = { bills: FoundBill[]; from: string; to: string; days: number };
export type KnownBill = { name: string; category: string; amountCents: number; frequency: "monthly" | "yearly" };

type Kind = "ignore" | "transfer" | "loan" | "fee" | "debit" | "card";
type Charge = { day: number; date: string; cents: number };

export const upper = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();

/** Money that isn't a bill: between people, between own accounts, cash, and the card's monthly total (its purchases count one by one). */
const NOT_A_BILL =
  /\bBIZUM\b|\bTRASPASO\b|\bCAJERO\b|\bREINTEGRO\b|\bATM\b|\bRETIRADA\b|\bEFECTIVO\b|\bHUCHA\b|\bCUENTA (DE )?AHORRO\b|\bENTRE (MIS )?CUENTAS\b|\bFONDO DE INVERSION\b|\bPLAN DE PENSIONES\b|\bDEVOLUCION\b|(LIQUIDACION|EXTRACTO|RECIBO|PAGO|ADEUDO).{0,20}\bTARJETA (DE )?CREDITO\b/;

function kindOf(text: string): Kind {
  if (NOT_A_BILL.test(text) || GROCERIES.test(text) || FUEL.test(text)) return "ignore";
  if (/\b(PRESTAMO|PTMO|HIPOTECA|HIPOTECARIO)\b/.test(text) && !/\bSEGUROS?\b/.test(text)) return "loan";
  if (/\bTRANSF(ERENCIA|ER)?\b|\bORDEN PERMANENTE\b/.test(text)) return "transfer";
  if (/\bCOMISION(ES)?\b|\bMANTENIMIENTO (DE )?CUENTA\b/.test(text)) return "fee";
  if (/\b(RECIBO|ADEUDO|DOMICILIACION|DOMICILIADO|DIRECT DEBIT)\b/.test(text)) return "debit";
  return "card";
}

const NOISE = new Set("COMPRA COMPRAS TARJ TARJETA PAGO PAGOS MOVIL CONTACTLESS INTERNET ONLINE RECIBO RECIBOS ADEUDO ADEUDOS DIRECTO SEPA DOMICILIACION DOMICILIADO CARGO CARD PAYMENT DIRECT DEBIT A EN CON DE DEL FAVOR POR SU CTA NUM NUMERO CLIENTE ES ESP SL SA SAU SLU SLL WWW COM HTTPS".split(" "));
/** What comes after these is a reference, a contract, or a note. */
const REFERENCES = /\b(REF|REFERENCIA|MANDATO|CONTRATO|POLIZA|N[ºO°]|FACTURA|CONCEPTO|CUOTA MES)\b.*$/;

/** The words that say who it is, without card numbers, dates or references. */
function wordsOf(text: string): string[] {
  return text
    .replace(REFERENCES, "")
    .split(/[^A-ZÑ0-9&+'-]+/)
    .filter((w) => w.length > 1 && !/\d|X{3,}/.test(w) && !NOISE.has(w));
}
const title = (words: string[]) => words.slice(0, 4).map((w) => w[0] + w.slice(1).toLowerCase()).join(" ").slice(0, 60);

type Who = { key: string; name: string | null; label: BillLabel | null; category: CostCategory; essential: boolean; known: boolean };

function whoIs(text: string, kind: Kind): Who {
  const company = kind === "transfer" ? null : companyIn(text);
  if (company) return { key: company.name, name: company.name, label: null, category: company.category, essential: company.essential, known: true };
  const as = (key: string, label: BillLabel, category: CostCategory, essential: boolean): Who => ({ key, name: null, label, category, essential, known: true });
  if (kind === "loan") return as("loan", "loan", "loan", true);
  if (kind === "fee") return as("fee", "fee", "other", false);
  if (/\b(TGSS|SEGURIDAD SOCIAL|CUOTA AUTONOMOS?)\b/.test(text)) return as("tgss", "social_security", "other", true);
  if (/\b(COMUNIDAD|CDAD|COM) (DE )?(PROP|PROPIETARIOS|VECINOS)\b/.test(text)) return as("community", "community", "other", true);
  const words = wordsOf(text);
  // The key stays here; it's only used to tell people apart.
  const key = `${kind}:${words.slice(0, 3).join(" ")}`;
  if (kind === "transfer") return { key, name: null, label: "transfer", category: "other", essential: true, known: false };
  if (words.length === 0 || looksLikePerson(words.join(" "))) return { key, name: null, label: "debit", category: "other", essential: false, known: false };
  const category = categoryOf(text);
  return { key, name: title(words), label: null, category, essential: startsEssential(category), known: false };
}

const PACE: [FoundBill["every"], number, number][] = [
  [1, 25, 36],
  [2, 54, 68],
  [3, 84, 100],
  [12, 345, 385],
];

/** How often it comes, if it comes steadily. One charge can be missing in the middle. */
function paceOf(charges: Charge[]): FoundBill["every"] | null {
  const gaps = charges.slice(1).map((c, i) => c.day - charges[i].day);
  const middle = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  const pace = PACE.find(([, min, max]) => middle >= min && middle <= max);
  if (!pace) return null;
  const [every, min, max] = pace;
  const odd = gaps.filter((g) => g < min || g > max);
  return odd.length === 0 || (odd.length === 1 && gaps.length >= 4 && odd[0] >= 2 * min && odd[0] <= 2 * max) ? every : null;
}

const close = (a: number, b: number, share: number) => Math.abs(a - b) <= share * Math.max(a, b);
const distinct = (charges: Charge[]) => charges.reduce<number[]>((seen, c) => (seen.some((s) => close(s, c.cents, 0.01)) ? seen : [...seen, c.cents]), []).length;

/** Enough to go on: a shop someone visits once a month isn't a bill, so companies we don't know must charge the same. */
function steady(charges: Charge[], who: Who, kind: Kind): FoundBill["every"] | null {
  if (charges.length < 2) return null;
  const every = paceOf(charges);
  if (every === null) return null;
  const trusted = who.known || kind === "debit";
  if (charges.length < (every === 12 || trusted ? 2 : 3)) return null;
  const cents = charges.map((c) => c.cents);
  if (trusted) return Math.max(...cents) <= 3 * Math.min(...cents) ? every : null;
  return distinct(charges) <= 2 ? every : null;
}

/** Charges of the very same amount, for shops where someone has a subscription and also buys things. */
function byAmount(charges: Charge[], share: number): Charge[][] {
  const groups: Charge[][] = [];
  for (const c of charges) {
    const g = groups.find((x) => close(x[0].cents, c.cents, share));
    if (g) g.push(c);
    else groups.push([c]);
  }
  return groups.filter((g) => g.length >= 2);
}

const DAY = 86_400_000;
const dayOf = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY;
const DAYS: Record<FoundBill["every"], number> = { 1: 30.4, 2: 60.9, 3: 91.3, 12: 365 };

export function findBills(movements: Movement[], known: KnownBill[] = []): Found {
  const days = movements.map((m) => dayOf(m.date));
  const [start, end] = [Math.min(...days), Math.max(...days)];
  const groups = new Map<string, { who: Who; kind: Kind; charges: Charge[] }>();
  for (const m of movements) {
    if (m.amountCents >= 0) continue;
    const text = upper(m.description);
    const kind = kindOf(text);
    if (kind === "ignore") continue;
    const who = whoIs(text, kind);
    const group = groups.get(who.key) ?? { who, kind, charges: [] };
    group.charges.push({ day: dayOf(m.date), date: m.date, cents: -m.amountCents });
    groups.set(who.key, group);
  }

  const bills: FoundBill[] = [];
  const add = (who: Who, charges: Charge[], every: FoundBill["every"], sure: boolean) => {
    const last = charges.at(-1)!;
    // It has stopped coming.
    if (last.day + 1.5 * DAYS[every] < end) return;
    // Light and water change with the season; elsewhere, one change is a new price.
    const average = charges.length > 1 && distinct(charges) > (who.category === "utilities" ? 1 : 2);
    const recent = charges.filter((c) => c.day > last.day - 380);
    const chargeCents = average ? Math.round(recent.reduce((s, c) => s + c.cents, 0) / recent.length) : last.cents;
    const frequency = every === 12 ? "yearly" : "monthly";
    const amountCents = every === 12 ? chargeCents : Math.round(chargeCents / every);
    if (amountCents <= 0) return;
    const { name, label, category, essential } = who;
    bills.push({ id: String(bills.length), name, label, category, essential, amountCents, frequency, every, chargeCents, average, times: charges.length, last: last.date, sure, already: known.some((k) => same(k, { name, category, amountCents, frequency })) });
  };

  for (const { who, kind, charges } of groups.values()) {
    charges.sort((a, b) => a.day - b.day);
    const every = steady(charges, who, kind);
    if (every !== null) add(who, charges, every, kind !== "transfer");
    else {
      const parts = byAmount(charges, who.label === "loan" ? 0.02 : 0).flatMap((part) => {
        const pace = part.length >= 3 || who.label === "loan" ? steady(part, who, kind) : null;
        return pace === null ? [] : [{ part, pace }];
      });
      for (const { part, pace } of parts) add(who, part, pace, kind !== "transfer");
      // Insurance is often paid once a year, so a statement of a few months shows it once.
      if (parts.length === 0 && who.category === "insurance" && charges.length === 1 && charges[0].cents >= 10_000) add(who, charges, 12, false);
    }
  }
  const perMonth = (b: FoundBill) => (b.frequency === "yearly" ? b.amountCents / 12 : b.amountCents);
  bills.sort((a, b) => Number(b.sure) - Number(a.sure) || perMonth(b) - perMonth(a));
  return { bills, from: new Date(start * DAY).toISOString().slice(0, 10), to: new Date(end * DAY).toISOString().slice(0, 10), days: end - start + 1 };
}

/** The same name, or the same kind of bill for about the same money ("Fibra y móvil", 72 €, is Vodafone's 71,90 €). */
function same(k: KnownBill, b: { name: string | null; category: string; amountCents: number; frequency: string }): boolean {
  const [x, y] = [upper(k.name), b.name ? upper(b.name) : ""];
  if (y.length > 2 && x.length > 2 && (x.includes(y) || y.includes(x))) return true;
  const monthly = (cents: number, frequency: string) => (frequency === "yearly" ? cents / 12 : cents);
  return k.category === b.category && close(monthly(k.amountCents, k.frequency), monthly(b.amountCents, b.frequency), 0.05);
}
