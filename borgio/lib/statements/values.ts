import { normaliseNumber } from "../i18n/parse";
import type { Cell } from "./types";

/** Lower case, no accents, no punctuation: "F. Valor" and "f valor" are the same heading. */
export const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const MONTHS = ["ene jan", "feb", "mar", "abr apr", "may", "jun", "jul", "ago aug", "sep set", "oct", "nov", "dic dec"];
const monthNumber = (word: string) => MONTHS.findIndex((names) => names.split(" ").includes(plain(word).slice(0, 3))) + 1;

function iso(y: number, m: number, d: number): string | null {
  const year = y < 100 ? 2000 + y : y;
  if (year < 2000 || year > 2100 || m < 1 || m > 12 || d < 1) return null;
  const date = new Date(Date.UTC(year, m - 1, d));
  // 31 February rolls over to March: not a date.
  return date.getUTCMonth() === m - 1 ? date.toISOString().slice(0, 10) : null;
}

/** Excel counts days from 1900, with a leap day that never was. */
export const excelDate = (serial: number, from1904 = false): string | null => {
  const days = Math.floor(serial) + (from1904 ? 1_462 : 0);
  if (days < 36_526 || days > 73_415) return null; // 2000 to 2100
  return new Date(Date.UTC(1899, 11, 30) + days * 86_400_000).toISOString().slice(0, 10);
};

/** Day first, as in Spain, unless the file as a whole can only be month first. */
export function parseDate(cell: Cell, monthFirst = false): string | null {
  if (typeof cell === "object") return cell.date;
  if (typeof cell === "number") return excelDate(cell);
  const s = cell.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(s);
  if (m) return monthFirst ? iso(+m[3], +m[1], +m[2]) : iso(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[\s-]+(?:de\s+)?([a-zñ]{3,10})\.?[\s-]+(?:de\s+)?(\d{4}|\d{2})(?!\d)/i.exec(s);
  if (m) return iso(+m[3], monthNumber(m[2]), +m[1]);
  return null;
}

/** Whether these dates only make sense with the month first: some second number is over 12, and no first one is. */
export function isMonthFirst(cells: Cell[]): boolean {
  let first = 0;
  let second = 0;
  for (const c of cells) {
    const m = typeof c === "string" ? /^\s*(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(c) : null;
    if (!m) continue;
    first = Math.max(first, +m[1]);
    second = Math.max(second, +m[2]);
  }
  return second > 12 && first <= 12;
}

/** Signed cents from "-1.234,56 €", "1,234.56", "12,50-" or "(12,50)". Null if it isn't an amount. */
export function parseAmount(cell: Cell): number | null {
  if (typeof cell === "object") return null;
  if (typeof cell === "number") return Number.isFinite(cell) ? Math.round(cell * 100) : null;
  const s = cell.replace(/€|eur(os?)?/gi, "").replace(/[−–]/g, "-").replace(/[\s'\u00a0]/g, "");
  if (!s) return null;
  const negative = /^-|-$|^\(.*\)$/.test(s);
  const n = normaliseNumber(s.replace(/^[-+(]+|[-+)]+$/g, ""));
  if (n === null) return null;
  const cents = Math.round(n * 100);
  return cents === 0 ? 0 : negative ? -cents : cents;
}
