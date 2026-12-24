/**
 * What a movement is, from the bank's words: a purchase, a direct debit, a
 * transfer... Shared by the bills (recurring.ts) and the typical month
 * (spending.ts), so they never disagree.
 */
import { FUEL, GROCERIES } from "./companies";
import { upper } from "./text";
import type { Movement } from "./types";

export type Kind = "own_money" | "bizum" | "cash" | "card_total" | "refund" | "groceries" | "fuel" | "card" | "loan" | "transfer" | "fee" | "debit" | "other";

/** Between someone's own accounts, or being saved or invested. */
const OWN_MONEY =
  /\bTRASP(ASO)?\b|\bHUCHA\b|\bCUENTA (DE )?AHORRO\b|\bENTRE (MIS )?CUENTAS\b|\bPLAN DE PENSIONES\b|\bAPORTACION(ES)?\b.*\b(FONDOS?|PLAN|CARTERA)\b|\bSUSCRIPCION\b.*\b(FONDOS?|PARTICIPACIONES)\b|\bFONDOS? (DE )?(INVERSION|INDEXADOS?)\b|\bCOMPRA (DE )?(VALORES|ACCIONES|TITULOS)\b|\b(INDEXA|MYINVESTOR|FINIZENS|INBESTME|TRADE REPUBLIC|DEGIRO|COINBASE|BINANCE|ETORO|BITPANDA|SCALABLE)\b/;
const CASH = /\bCAJERO\b|\bREINTEGRO\b|\bATM\b|\bRETIRADA\b|\bEFECTIVO\b/;
const REFUND = /\bDEVOLUCION(ES)?\b|\bREEMBOLSO\b|\bREFUND\b|\bANULACION\b/;
const CARD_FEE = /\bCUOTA (ANUAL )?(DE )?(LA )?TARJETA\b/;
/** The card's bill for the month: a total, without saying on what. */
const CARD_TOTAL = /\b(RECIBO|ADEUDO|LIQUIDACION|EXTRACTO|CARGO MENSUAL)\b.*\b(TARJETAS?|TARJ|VISA|MASTERCARD|MASTER CARD|AMEX|AMERICAN EXPRESS|DINERS)\b|\b(WIZINK|ONEY|BANKINTERCARD|CAIXABANK PAYMENTS|SERVICIOS FINANCIEROS CARREFOUR|CARREFOUR PASS)\b/;
const PURCHASE = /\b(COMPRAS?|TARJ|TARJETA|CARD PAYMENT|PRESENTMENT|MASTERCARD PAYMENT|VISA PAYMENT|TPV|CONTACTLESS|PAGO (CON|EN|MOVIL)|PAYPAL|SUMUP|ZETTLE|IZETTLE)\b/;
const TRANSFER = /\bTRANSF(ERENCIAS?|ER)?\b|\bTRANS\b|\bTRF\b|\bORDEN PERMANENTE\b|\bENVIO DE DINERO\b|\bMONEYBEAM\b|\bSENT MONEY\b|\bGIRO\b|^(TO|A|PARA) /;

/** The text the rules read. Santander adds "comisión 0,00" to every purchase: that isn't a fee. */
export const ruleText = (m: Movement) => upper(m.description).replace(/\bCOMISION(ES)? 0( 0+)?\b/g, " ").replace(/\s+/g, " ").trim();

export const withoutRefund = (text: string) => text.replace(new RegExp(REFUND, "g"), " ").replace(/\s+/g, " ").trim();

export function kindOf(text: string, type: string): Kind {
  const all = `${type} ${text}`;
  if (/\bBIZUM\b/.test(all)) return "bizum";
  if (OWN_MONEY.test(all)) return "own_money";
  if (REFUND.test(all)) return "refund";
  if (CASH.test(all)) return "cash";
  if (CARD_FEE.test(text)) return "fee";
  // Before the shops: "Carrefour Pass" is a card.
  if (CARD_TOTAL.test(text) && !/\bCOMPRA\b/.test(text)) return "card_total";
  if (GROCERIES.test(text)) return "groceries";
  if (FUEL.test(text)) return "fuel";
  // A note such as "compra semanal" doesn't turn a transfer into a purchase; a card's number does.
  if (PURCHASE.test(type) || (PURCHASE.test(text) && (!TRANSFER.test(`${type} ${text}`) || /\bTARJ(ETA)?\b/.test(text)))) return "card";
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
export function wordsOf(text: string): string[] {
  return text
    .replace(REFERENCES, "")
    .split(" ")
    .filter((w) => w.length > 1 && !/\d|X{3,}/.test(w) && !NOISE.has(w));
}
export const title = (words: string[]) => words.slice(0, 4).map((w) => w[0] + w.slice(1).toLowerCase()).join(" ").slice(0, 60);
