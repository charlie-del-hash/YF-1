/**
 * Finds the movements in a table, whatever bank it's from: looks for the row
 * with the headings we need and reads what's below it. Banks put a few lines
 * with the account's details on top; those are ignored and never kept.
 */
import { MAX_COLUMNS, MAX_ROWS, StatementError, type Cell, type Movement, type Read } from "./types";
import { isMonthFirst, parseAmount, parseDate, plain } from "./values";

/** In order of preference, when a file has more than one. */
const DATE = ["fecha operacion", "fecha de operacion", "f operacion", "fecha de la operacion", "fecha movimiento", "fecha", "f contable", "fecha contable", "completed date", "booking date", "transaction date", "date", "data operacio", "data", "fecha valor", "f valor", "fecha de valor", "value date", "data valor", "started date"];
/** Joined, because some banks spread the text over several columns. */
const TEXT = ["concepto", "descripcion", "movimiento", "detalle", "description", "concept", "concepte", "descripcio", "comercio", "establecimiento", "payee", "partner name", "beneficiario", "concepto ampliado", "mas datos", "informacion adicional", "observaciones", "payment reference", "referencia de pago"];
const AMOUNT = ["importe", "importe eur", "importe euros", "importe en euros", "importe de la operacion", "importe operacion", "amount", "amount eur", "import", "import eur", "cantidad", "cuantia"];
const OUT = ["cargos", "cargo", "debe", "gastos", "gasto", "pagos", "salidas", "adeudos", "money out", "paid out", "debit", "carrecs"];
const IN = ["abonos", "abono", "haber", "ingresos", "ingreso", "entradas", "money in", "paid in", "credit", "abonaments"];
const CURRENCY = ["divisa", "moneda", "currency"];
const STATE = ["state", "estado", "status"];
const FINISHED = ["completed", "completado", "completada", "realizado", "realizada", "contabilizado", "contabilizada", "ejecutado", "ejecutada", "finalizado", "finalizada", "booked"];

type Columns = { date: number; text: number[]; amount: number; out: number; in: number; currency: number; state: number };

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
  const c = { date: best(DATE), text, amount: best(AMOUNT), out: best(OUT), in: best(IN), currency: best(CURRENCY), state: best(STATE) };
  return c.date !== -1 && text.length > 0 && (c.amount !== -1 || (c.out !== -1 && c.in !== -1)) ? c : null;
}

const asText = (c: Cell | undefined) => (c === undefined ? "" : typeof c === "object" ? c.date : String(c)).replace(/\s+/g, " ").trim();

/** The movements of the first table that has them. Throws `no_columns` if none does. */
export function movementsFrom(tables: Cell[][][]): Read {
  for (const rows of tables) {
    const at = rows.findIndex((r) => headings(r.slice(0, MAX_COLUMNS)) !== null);
    if (at !== -1) return read(rows.slice(at + 1), headings(rows[at].slice(0, MAX_COLUMNS))!);
  }
  throw new StatementError("no_columns");
}

function read(rows: Cell[][], c: Columns): Read {
  if (rows.length > MAX_ROWS) throw new StatementError("too_big");
  const monthFirst = isMonthFirst(rows.map((r) => r[c.date] ?? ""));
  const movements: Movement[] = [];
  let skipped = 0;
  for (const row of rows) {
    const state = c.state === -1 ? "" : plain(asText(row[c.state]));
    // Still pending, or undone. It may not even have a date yet.
    if (state && !FINISHED.includes(state)) {
      skipped += 1;
      continue;
    }
    const date = parseDate(row[c.date] ?? "", monthFirst);
    const amount = c.amount !== -1 ? parseAmount(row[c.amount] ?? "") : split(row[c.out], row[c.in]);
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
    if (amount !== 0) movements.push({ date, description, amountCents: amount });
  }
  return { movements, skipped };
}

/** Charges and credits in two columns. Some banks write the charges with a minus, others don't. */
function split(out: Cell | undefined, into: Cell | undefined): number | null {
  const o = parseAmount(out ?? "");
  const i = parseAmount(into ?? "");
  if (o === null && i === null) return null;
  return Math.abs(i ?? 0) - Math.abs(o ?? 0);
}
