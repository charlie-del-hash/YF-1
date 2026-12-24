/**
 * Norma 43 ("Cuaderno 43"), the Spanish banks' own text format: records of 80
 * characters that start with their type. 11 opens an account, 22 is a
 * movement, 23 its text, 33 and 88 close. Amounts have two decimals and no
 * point; 1 is a charge and 2 a credit.
 */
import { MAX_ROWS, StatementError, type Movement, type Read } from "./types";

const EURO = "978";
const OPENING = /^11\d{18}\d{12}[12]\d{14}/;

/** What the bank's own code says when the text doesn't. */
const CONCEPTS: Record<string, string> = { "03": "RECIBO", "04": "TRANSFERENCIA", "05": "CUOTA PRESTAMO", "11": "REINTEGRO CAJERO", "12": "COMPRA TARJETA", "15": "NOMINA", "17": "COMISION" };
const KNOWN = /RECIBO|ADEUDO|TRANSF|TRASPASO|BIZUM|PRESTAMO|HIPOTECA|CAJERO|REINTEGRO|COMPRA|TARJ|NOMINA|SEGUROS SOCIALES|COMISION|INTERES|LIQUIDACION|IMPUESTO/i;

function records(text: string): string[] {
  const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim());
  // Some files are one long line.
  return lines.length === 1 && lines[0].length > 80 ? (lines[0].match(/.{1,80}/g) ?? []) : lines;
}

export const isNorma43 = (text: string) => OPENING.test(text.trimStart());

export function readNorma43(text: string): Read {
  const movements: Movement[] = [];
  let skipped = 0;
  let euros = true;
  let current: { date: string | null; amountCents: number; concept: string; text: string } | null = null;

  const finish = () => {
    if (!current) return;
    const { date, amountCents, concept, text } = current;
    current = null;
    if (!euros || date === null || !Number.isSafeInteger(amountCents)) {
      skipped += 1;
      return;
    }
    const body = text.replace(/\s+/g, " ").trim();
    const kind = CONCEPTS[concept];
    if (amountCents !== 0) movements.push({ date, description: (kind && !KNOWN.test(body) ? `${kind} ${body}` : body).trim().slice(0, 300), amountCents });
  };

  for (const line of records(text)) {
    const type = line.slice(0, 2);
    if (type === "23" && current) {
      // Fixed-width fields: a word can start in one and end in the next.
      current.text += line.slice(4, 80).padEnd(76);
      continue;
    }
    if (type === "24") continue; // The same amount in another currency.
    finish();
    if (type === "11") euros = [EURO, "", "000"].includes(line.slice(47, 50).trim());
    else if (type === "22") {
      const day = /^(\d\d)(\d\d)(\d\d)$/.exec(line.slice(10, 16));
      const amount = /^\d{14}$/.test(line.slice(28, 42)) ? Number(line.slice(28, 42)) : NaN;
      current = {
        date: day ? validDay(`20${day[1]}-${day[2]}-${day[3]}`) : null,
        amountCents: line[27] === "1" ? -amount : line[27] === "2" ? amount : NaN,
        concept: line.slice(22, 24),
        text: "",
      };
      if (movements.length + skipped > MAX_ROWS) throw new StatementError("too_big");
    }
  }
  finish();
  return { movements, skipped };
}

function validDay(day: string): string | null {
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(day) ? day : null;
}
