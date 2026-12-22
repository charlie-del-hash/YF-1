/**
 * Finds the movements in a table, whatever bank it's from: looks for the row
 * with the headings we need and reads what's below it. Banks put a few lines
 * with the account's details on top; those are ignored and never kept.
 */
import { MAX_COLUMNS, MAX_ROWS, StatementError, type Cell, type Movement, type Read } from "./types";
import { dateOrder, parseAmount, parseDate, plain } from "./values";

/** In order of preference, when a file has more than one. */
const DATE = ["fecha operacion", "fecha de operacion", "fecha de finalizacion", "fecha finalizacion", "fecha apunte", "fecha contabilizacion", "fecha de contabilizacion", "f operacion", "fecha de la operacion", "fecha movimiento", "fecha", "f contable", "fecha contable", "completed date", "booking date", "transaction date", "date", "data operacio", "data", "fecha valor", "f valor", "fecha de valor", "value date", "data valor", "started date", "fecha de inicio", "fecha inicio"];
/** Joined, because some banks spread the text over several columns. */
const TEXT = ["concepto", "descripcion", "movimiento", "detalle", "description", "concept", "concepte", "descripcio", "comercio", "establecimiento", "payee", "partner name", "beneficiario", "concepto ampliado", "mas datos", "informacion adicional", "observaciones", "payment reference", "referencia de pago"];
const AMOUNT = ["importe", "importe eur", "importe euros", "importe en euros", "importe de la operacion", "importe operacion", "amount", "amount eur", "import", "import eur", "cantidad", "cuantia"];
const OUT = ["cargos", "cargo", "debe", "gastos", "gasto", "pagos", "salidas", "adeudos", "money out", "paid out", "debit", "carrecs"];
const IN = ["abonos", "abono", "haber", "ingresos", "ingreso", "entradas", "money in", "paid in", "credit", "abonaments"];
/** What kind of movement it is, in the bank's words. */
const TYPE = ["type", "tipo", "tipo de movimiento", "tipo movimiento", "tipo de operacion", "tipo operacion", "transaction type", "payment type"];
/** Some banks give every amount as positive, and whether it's a charge in another column. */
const SIGN = ["d h", "debe haber", "signo", "cargo abono", "sentido"];
const CHARGE = /^(-|d|dr|debe|cargo|debito|debit|adeudo|gasto)$/i;
const CREDIT = /^(\+|h|c|cr|haber|abono|credito|credit|ingreso)$/i;
const CURRENCY = ["divisa", "moneda", "currency"];
const STATE = ["state", "estado", "status"];
const FINISHED = ["completed", "completado", "completada", "realizado", "realizada", "contabilizado", "contabilizada", "ejecutado", "ejecutada", "finalizado", "finalizada", "booked"];

type Columns = { date: number; text: number[]; amount: number; out: number; in: number; currency: number; state: number; type: number; sign: number };

function headings(row: Cell[]): Columns | null {
  const names = row.map((c) => (typeof c === "string" && c.length < 60 ? plain(c) : ""));
  const best = (wanted: string[]) => {
    for (const w of wanted) {
      const i = names.indexOf(w);
      if (i !== -1) return i;
    }
    return -1;
  };
  const text = TEXT.map((w) => names.indexOf(w)).filter((i) => i !== -1);
  const c = { date: best(DATE), text, amount: best(AMOUNT), out: best(OUT), in: best(IN), currency: best(CURRENCY), state: best(STATE), type: best(TYPE), sign: best(SIGN) };
  return c.date !== -1 && text.length > 0 && (c.amount !== -1 || (c.out !== -1 && c.in !== -1)) ? c : null;
}

const asText = (c: Cell | undefined) => (c === undefined ? "" : typeof c === "object" ? c.date : String(c)).replace(/\s+/g, " ").trim();

/** The movements of every table that has them. Throws `no_columns` if none does. */
export function movementsFrom(tables: Cell[][][]): Read {
  const all: Read = { movements: [], skipped: 0 };
  let found = false;
  for (const rows of tables) {
    const at = rows.findIndex((r) => headings(r.slice(0, MAX_COLUMNS)) !== null);
    if (at === -1) continue;
    found = true;
    const { movements, skipped } = read(rows.slice(at + 1), headings(rows[at].slice(0, MAX_COLUMNS))!);
    // Another sheet can repeat some of the movements, or all: each one already counted is taken off once.
    const seen = new Map<string, number>();
    for (const m of all.movements) seen.set(same(m), (seen.get(same(m)) ?? 0) + 1);
    for (const m of movements) {
      const times = seen.get(same(m)) ?? 0;
      if (times > 0) seen.set(same(m), times - 1);
      else all.movements.push(m);
    }
    all.skipped += skipped;
    if (all.movements.length > MAX_ROWS) throw new StatementError("too_big");
  }
  if (!found) throw new StatementError("no_columns");
  return all;
}
const same = (m: Movement) => `${m.date} ${m.amountCents} ${m.description}`;

function read(rows: Cell[][], first: Columns): Read {
  if (rows.length > MAX_ROWS) throw new StatementError("too_big");
  let c = first;
  const order = dateOrder(rows.map((r) => r[c.date] ?? ""));
  // When some amounts have a sign, the signs are right, and the type can only spoil them: a returned bill is still an "adeudo".
  // "C" is a charge next to "A" (cargo, abono), and a credit next to "D".
  const cargo = c.sign !== -1 && rows.some((r) => /^a$/i.test(asText(r[c.sign])));
  const signed = c.amount !== -1 && rows.some((r) => (parseAmount(r[c.amount] ?? "") ?? 0) < 0 && parseDate(r[c.date] ?? "", order) !== null);
  const movements: Movement[] = [];
  let skipped = 0;
  for (const row of rows) {
    const state = c.state === -1 ? "" : plain(asText(row[c.state]));
    const date = parseDate(row[c.date] ?? "", order);
    if (date === null) {
      // Printed pages and second accounts repeat the headings, sometimes in another order.
      const again = headings(row.slice(0, MAX_COLUMNS));
      if (again) {
        c = again;
        continue;
      }
    }
    // Still pending, or undone. It may not even have a date yet.
    if (state && !FINISHED.includes(state)) {
      skipped += 1;
      continue;
    }
    const plainAmount = c.amount === -1 ? null : parseAmount(row[c.amount] ?? "");
    const amount = c.amount === -1 ? split(row[c.out], row[c.in]) : withSign(plainAmount, cargo ? asText(row[c.sign]).replace(/^c$/i, "cargo").replace(/^a$/i, "abono") : asText(row[c.sign]), signed ? "" : asText(row[c.type]));
    if (date === null || amount === null) {
      // Blank lines and the total at the bottom aren't movements left out.
      if (date !== null || asText(row[c.date])) skipped += 1;
      continue;
    }
    const currency = c.currency === -1 ? "" : plain(asText(row[c.currency]));
    if (currency && !["eur", "euro", "euros", "978"].includes(currency)) {
      skipped += 1;
      continue;
    }
    const parts = c.text.map((i) => asText(row[i])).filter(Boolean);
    const description = parts.filter((p, i) => !parts.some((q, j) => j < i && q.includes(p))).join(" ").slice(0, 300);
    const type = c.type === -1 ? "" : asText(row[c.type]).slice(0, 60);
    if (amount !== 0) movements.push({ date, description, amountCents: amount, ...(type && { type }) });
  }
  return { movements, skipped };
}

/** A column that's only for the sign always counts. What kind of movement it is only says it when nothing else does. */
function withSign(amount: number | null, sign: string, type: string): number | null {
  if (amount === null) return null;
  for (const mark of [sign, type]) {
    if (CHARGE.test(mark)) return -Math.abs(amount);
    if (CREDIT.test(mark)) return Math.abs(amount);
  }
  return amount;
}

/** Charges and credits in two columns. Some banks write the charges with a minus, others don't. */
function split(out: Cell | undefined, into: Cell | undefined): number | null {
  const o = parseAmount(out ?? "");
  const i = parseAmount(into ?? "");
  if (o === null && i === null) return null;
  return Math.abs(i ?? 0) - Math.abs(o ?? 0);
}
