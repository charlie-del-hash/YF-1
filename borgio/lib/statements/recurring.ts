/**
 * Finds the bills in a statement (DECISIONS.md D44): charges from the same
 * company that come at a steady pace. Plain rules, no AI, and always a
 * proposal: the user checks every one before anything is saved.
 *
 * People have no name here. A company is only named when we know it or when the
 * text says it's a business; a transfer, or a bill that could be someone's,
 * comes out without a name and unticked. What can still get through is a shop
 * that is called like a person we have no name for.
 */
import { startsEssential, type CostCategory } from "../savings/usual-bills";
import { categoryOf, companyIn, FUEL, GROCERIES, hasFirstName, NEEDED, NOW_AND_THEN, PRIVATE, saysBusiness, VISITS } from "./companies";
import { upper } from "./text";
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
  every: 1 | 2 | 3 | 6 | 12;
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

type Kind = "ignore" | "card" | "loan" | "transfer" | "fee" | "debit" | "other";
type Charge = { day: number; date: string; cents: number };

/** Money that isn't a bill: between people, between own accounts, in cash, or being invested. */
const NOT_A_BILL =
  /\bBIZUM\b|\bTRASP(ASO)?\b|\bCAJERO\b|\bREINTEGRO\b|\bATM\b|\bRETIRADA\b|\bEFECTIVO\b|\bHUCHA\b|\bCUENTA (DE )?AHORRO\b|\bENTRE (MIS )?CUENTAS\b|\bPLAN DE PENSIONES\b|\bDEVOLUCION\b|\b(APORTACION(ES)?|SUSCRIPCION)\b.*\b(FONDOS?|PLAN|CARTERA)\b|\bFONDOS? (DE )?(INVERSION|INDEXADOS?)\b|\bCOMPRA (DE )?(VALORES|ACCIONES|TITULOS)\b|\b(INDEXA|MYINVESTOR|FINIZENS|INBESTME|TRADE REPUBLIC|DEGIRO|COINBASE|BINANCE|ETORO|BITPANDA|SCALABLE)\b/;
const CARD_FEE = /\bCUOTA (ANUAL )?(DE )?(LA )?TARJETA\b/;
/** The card's bill for the month. Its purchases are what matters, and some statements list them too. */
const CARD_TOTAL = /\b(RECIBO|ADEUDO|LIQUIDACION|EXTRACTO|CARGO MENSUAL)\b.*\b(TARJETAS?|TARJ|VISA|MASTERCARD|MASTER CARD|AMEX|AMERICAN EXPRESS|DINERS)\b|\b(WIZINK|CAIXABANK PAYMENTS|SERVICIOS FINANCIEROS CARREFOUR|CARREFOUR PASS)\b/;
const PURCHASE = /\b(COMPRAS?|TARJ|TARJETA|CARD PAYMENT|PRESENTMENT|MASTERCARD PAYMENT|VISA PAYMENT|TPV|CONTACTLESS|PAGO (CON|EN|MOVIL)|PAYPAL|SUMUP|ZETTLE|IZETTLE)\b/;
const TRANSFER = /\bTRANSF(ERENCIAS?|ER)?\b|\bTRANS\b|\bTRF\b|\bORDEN PERMANENTE\b|\bENVIO DE DINERO\b|\bMONEYBEAM\b|\bSENT MONEY\b|\bGIRO\b|^(TO|A|PARA) /;

/** What the bank says it is. Santander adds "comisión 0,00" to every purchase: that isn't a fee. */
function kindOf(text: string, type: string): Kind {
  const all = `${type} ${text}`;
  if (NOT_A_BILL.test(all) || GROCERIES.test(text) || FUEL.test(text)) return "ignore";
  if (CARD_FEE.test(text)) return "fee";
  if (CARD_TOTAL.test(text) && !/\bCOMPRA\b/.test(text)) return "ignore";
  if (PURCHASE.test(all)) return "card";
  if (/\b(PRESTAMO|PTMO|HIPOTECA|HIPOTECARIO)\b/.test(text) && !/\bSEGUROS?\b/.test(text)) return "loan";
  if (TRANSFER.test(text) || TRANSFER.test(type)) return "transfer";
  if (/\bCOMISION(ES)?\b|\bMANTENIMIENTO (DE )?CUENTA\b/.test(text)) return "fee";
  if (/\b(RECIBO|ADEUDO|DOMICILIACION|DOMICILIADO|DIRECT DEBIT)\b/.test(all)) return "debit";
  return "other";
}

const NOISE = new Set("COMPRA COMPRAS TARJ TARJETA PAGO PAGOS MOVIL CONTACTLESS INTERNET ONLINE RECIBO RECIBOS ADEUDO ADEUDOS DIRECTO SEPA DOMICILIACION DOMICILIADO CARGO CARD PAYMENT DIRECT DEBIT CON DE DEL FAVOR POR SU CTA NUM NUMERO CLIENTE CUOTA ES ESP SL SA SAU SLU SLL WWW COM HTTPS".split(" "));
/** What comes after these is a reference, a contract, or a note. */
const REFERENCES = /\b(REF|REFERENCIA|MANDATO|CONTRATO|POLIZA|N[ºO°]|FACTURA|CONCEPTO)\b.*$/;

/** The words that say who it is, without card numbers, dates or references. */
function wordsOf(text: string): string[] {
  return text
    .replace(REFERENCES, "")
    .split(" ")
    .filter((w) => w.length > 1 && !/\d|X{3,}/.test(w) && !NOISE.has(w));
}
const title = (words: string[]) => words.slice(0, 4).map((w) => w[0] + w.slice(1).toLowerCase()).join(" ").slice(0, 60);

type Who = {
  key: string;
  name: string | null;
  label: BillLabel | null;
  category: CostCategory;
  essential: boolean;
  /** We know the company, or what kind of bill it is. */
  known: boolean;
  /** Clear enough to come ticked. */
  clear: boolean;
};

function whoIs(text: string, kind: Kind): Who {
  const company = kind === "transfer" ? null : companyIn(text, kind === "debit");
  if (company) return { key: company.name, name: company.name, label: null, category: company.category, essential: company.essential, known: true, clear: true };
  const as = (key: string, label: BillLabel, category: CostCategory, essential: boolean): Who => ({ key, name: null, label, category, essential, known: true, clear: true });
  if (kind === "loan") return as("loan", "loan", "loan", true);
  if (kind === "fee") return as("fee", "fee", "other", false);
  if (/\b(TGSS|SEGURIDAD SOCIAL|AUTONOMOS?)\b/.test(text)) return as("tgss", "social_security", "other", true);
  if (/\b(COMUNIDAD|COMUNITAT|CDAD|COM) (DE )?(PROP|PROPIETARIOS|PROPIETARIS|VECINOS)\b/.test(text)) return as("community", "community", "other", true);
  const words = wordsOf(text);
  // The key stays here; it's only used to tell people apart.
  const key = `${kind}:${words.slice(0, 3).join(" ")}`;
  const unnamed = (label: BillLabel): Who => ({ key, name: null, label, category: "other", essential: true, known: false, clear: false });
  if (kind === "transfer") return unnamed("transfer");
  if (words.length === 0 || PRIVATE.test(text)) return unnamed("debit");
  const category = categoryOf(text);
  if (saysBusiness(text)) return { key, name: title(words), label: null, category, essential: startsEssential(category) || NEEDED.test(text), known: false, clear: !(kind === "card" && VISITS.test(text)) };
  // A shop we don't know can be shown, for the user to say. Anything else could be a person.
  if (kind === "card" && !hasFirstName(words)) return { key, name: title(words), label: null, category, essential: false, known: false, clear: false };
  return unnamed("debit");
}

const PACE: [FoundBill["every"], number, number][] = [
  [1, 25, 36],
  [2, 54, 68],
  [3, 84, 100],
  [6, 175, 190],
  [12, 345, 385],
];

/** How often it comes, if it comes steadily. In a long series there can be one break, such as school meals in summer. */
function paceOf(charges: Charge[]): FoundBill["every"] | null {
  const gaps = charges.slice(1).map((c, i) => c.day - charges[i].day);
  const middle = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
  const pace = PACE.find(([, min, max]) => middle >= min && middle <= max);
  if (!pace) return null;
  const [every, min, max] = pace;
  const odd = gaps.filter((g) => g < min || g > max);
  return odd.length === 0 || (odd.length === 1 && gaps.length >= 4 && odd[0] >= 2 * min && odd[0] <= 4 * max) ? every : null;
}

const close = (a: number, b: number, share: number) => Math.abs(a - b) <= share * Math.max(a, b);
const distinct = (charges: Charge[]) => charges.reduce<number[]>((seen, c) => (seen.some((s) => close(s, c.cents, 0.01)) ? seen : [...seen, c.cents]), []).length;

type Steady = { every: FoundBill["every"]; sure: boolean };

/**
 * Enough to go on: a shop someone visits once a month isn't a bill, so what
 * we don't know must charge the same three times. For a company we know, two
 * charges will do if they're the same; if they aren't, it's only a maybe.
 */
function steady(charges: Charge[], who: Who, kind: Kind, nowAndThen: boolean): Steady | null {
  if (charges.length < 2) return null;
  const every = paceOf(charges);
  if (every === null) return null;
  const cents = charges.map((c) => c.cents);
  if ((who.known || kind === "debit") && !nowAndThen) {
    if (charges.length === 2 && distinct(charges) > 1) return who.category === "insurance" ? null : Math.max(...cents) <= 3 * Math.min(...cents) ? { every, sure: false } : null;
    return Math.max(...cents) <= 3 * Math.min(...cents) ? { every, sure: true } : null;
  }
  // One new price is fine; two amounts that take turns are someone going shopping.
  const changes = charges.filter((c, i) => i > 0 && !close(c.cents, charges[i - 1].cents, 0.01)).length;
  return charges.length >= 3 && changes <= 1 ? { every, sure: true } : null;
}

/** Light and gas from the same company come as two bills a month: together they're one. */
function byMonth(charges: Charge[]): Charge[] {
  const months = new Map<string, Charge>();
  for (const c of charges) {
    const month = c.date.slice(0, 7);
    const seen = months.get(month);
    months.set(month, seen ? { ...c, cents: seen.cents + c.cents } : { ...c });
  }
  return [...months.values()];
}

/** Today's price if it has gone up in steps; the average if it comes and goes. */
function priceOf(charges: Charge[], seasonal: boolean): { cents: number; average: boolean } {
  const last = charges.at(-1)!;
  const steps = charges.filter((c, i) => i === 0 || !close(c.cents, charges[i - 1].cents, 0.01));
  const inSteps = distinct(steps) === steps.length && steps.length <= Math.max(2, charges.length / 2);
  if (distinct(charges) === 1 || (!seasonal && (distinct(charges) <= 2 || inSteps))) return { cents: last.cents, average: false };
  const recent = charges.filter((c) => c.day > last.day - 380);
  return { cents: Math.round(recent.reduce((s, c) => s + c.cents, 0) / recent.length), average: true };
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
const DAYS: Record<FoundBill["every"], number> = { 1: 30.4, 2: 60.9, 3: 91.3, 6: 182.6, 12: 365 };

export function findBills(movements: Movement[], known: KnownBill[] = []): Found {
  const days = movements.map((m) => dayOf(m.date));
  const [start, end] = [Math.min(...days), Math.max(...days)];
  const groups = new Map<string, { who: Who; kind: Kind; nowAndThen: boolean; charges: Charge[] }>();
  for (const m of movements) {
    if (m.amountCents >= 0) continue;
    const text = upper(m.description).replace(/\bCOMISION(ES)? 0( 0+)?\b/g, " ").replace(/\s+/g, " ");
    const kind = kindOf(text, upper(m.type ?? ""));
    if (kind === "ignore") continue;
    const who = whoIs(text, kind);
    const group = groups.get(who.key) ?? { who, kind, nowAndThen: NOW_AND_THEN.test(text), charges: [] };
    group.charges.push({ day: dayOf(m.date), date: m.date, cents: -m.amountCents });
    groups.set(who.key, group);
  }

  const bills: FoundBill[] = [];
  /** The ones from a company we know: their name is the company's. */
  const ofCompany = new Set<FoundBill>();
  const add = (who: Who, charges: Charge[], every: FoundBill["every"], sure: boolean) => {
    const last = charges.at(-1)!;
    // It has stopped coming.
    if (last.day + 1.5 * DAYS[every] < end) return;
    const { cents: chargeCents, average } = priceOf(charges, who.category === "utilities");
    const frequency = every === 12 ? "yearly" : "monthly";
    const amountCents = every === 12 ? chargeCents : Math.round(chargeCents / every);
    if (amountCents <= 0) return;
    const { name, label, category, essential } = who;
    const bill: FoundBill = { id: String(bills.length), name, label, category, essential, amountCents, frequency, every, chargeCents, average, times: charges.length, last: last.date, sure: sure && who.clear, already: false };
    bills.push(bill);
    if (who.known && name !== null) ofCompany.add(bill);
  };

  for (const { who, kind, nowAndThen, charges } of groups.values()) {
    charges.sort((a, b) => a.day - b.day);
    const whole = steady(charges, who, kind, nowAndThen);
    if (whole) {
      add(who, charges, whole.every, whole.sure);
      continue;
    }
    if (who.category === "utilities" || who.category === "telecom") {
      const months = byMonth(charges);
      const together = months.length >= 3 ? steady(months, who, kind, nowAndThen) : null;
      if (together) {
        add(who, months, together.every, together.sure);
        continue;
      }
    }
    const parts = byAmount(charges, who.label === "loan" ? 0.02 : 0).flatMap((part) => {
      const found = part.length >= 3 || who.label === "loan" || who.category === "insurance" ? steady(part, who, kind, nowAndThen) : null;
      // Among someone's purchases, only a monthly or yearly one is likely to be a subscription.
      return found && (who.known || found.every === 1 || found.every === 12) ? [{ part, found }] : [];
    });
    for (const { part, found } of parts) add(who, part, found.every, found.sure);
    // Insurance is often paid once a year, so a statement of a few months shows it once.
    if (who.category === "insurance") for (const c of charges) if (c.cents >= 10_000 && !parts.some(({ part }) => part.includes(c))) add(who, [c], 12, false);
  }
  const perMonth = (b: FoundBill) => (b.frequency === "yearly" ? b.amountCents / 12 : b.amountCents);
  bills.sort((a, b) => Number(b.sure) - Number(a.sure) || perMonth(b) - perMonth(a));
  markKnown(bills, known, ofCompany);
  return { bills, from: new Date(start * DAY).toISOString().slice(0, 10), to: new Date(end * DAY).toISOString().slice(0, 10), days: end - start + 1 };
}

/**
 * Marks what's already on the list. Each bill on the list stands for one, so a
 * second loan, or another service at the same price, still shows up as new.
 */
function markKnown(bills: FoundBill[], known: KnownBill[], ofCompany: Set<FoundBill>) {
  const left = [...known];
  const take = (matches: (b: FoundBill, k: KnownBill) => boolean) => {
    for (const b of bills) {
      if (b.already) continue;
      const i = left.findIndex((k) => matches(b, k));
      if (i === -1) continue;
      b.already = true;
      left.splice(i, 1);
    }
  };
  const words = (s: string) => upper(s).split(" ").filter((w) => w.length > 2);
  const within = (a: string[], b: string[]) => a.length > 0 && a.every((w) => b.includes(w));
  const monthly = (x: { amountCents: number; frequency: string }) => (x.frequency === "yearly" ? x.amountCents / 12 : x.amountCents);
  take((b, k) => {
    const listed = companyIn(upper(k.name), true);
    if (ofCompany.has(b) && listed) return b.name === listed.name;
    return b.name !== null && (within(words(b.name), words(k.name)) || within(words(k.name), words(b.name)));
  });
  // "Fibra y móvil", 72 €, is Vodafone's 71,90 €. But HBO at 10,99 € isn't Disney at 10,99 €.
  take((b, k) => !(ofCompany.has(b) && companyIn(upper(k.name), true)) && k.category === b.category && close(monthly(k), monthly(b), 0.05));
}
