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
  if (year < 2010 || year > 2100 || m < 1 || m > 12 || d < 1) return null;
  const date = new Date(Date.UTC(year, m - 1, d));
  // 31 February rolls over to March: not a date.
  return date.getUTCMonth() === m - 1 ? date.toISOString().slice(0, 10) : null;
}

/** Excel counts days from 1900, with a leap day that never was. */
export const excelDate = (serial: number, from1904 = false): string | null => {
  const days = Math.floor(serial) + (from1904 ? 1_462 : 0);
  if (days < 40_179 || days > 73_415) return null; // 2010 to 2100
  return new Date(Date.UTC(1899, 11, 30) + days * 86_400_000).toISOString().slice(0, 10);
};

export type DateOrder = "day" | "month" | "year";

/** Day first, as in Spain, unless the file as a whole says otherwise. */
export function parseDate(cell: Cell, order: DateOrder = "day"): string | null {
  if (typeof cell === "object") return cell.date;
  if (typeof cell === "number") return excelDate(cell) ?? (Number.isInteger(cell) ? parseDate(String(cell).padStart(8, "0")) : null);
  // Nothing longer is a date, and patterns get slow on very long text.
  if (cell.length > 60) return null;
  const s = cell.trim();
  if (/^\d{8}$/.test(s)) return iso(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6)) ?? iso(+s.slice(4), +s.slice(2, 4), +s.slice(0, 2));
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(s);
  if (m) return order === "month" ? iso(+m[3], +m[1], +m[2]) : order === "year" && m[3].length === 2 ? iso(+m[1], +m[2], +m[3]) : iso(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})[\s-]+(?:de\s+)?([a-zñ]{3,10})\.?[\s-]+(?:de\s+)?(\d{4}|\d{2})(?!\d)/i.exec(s);
  if (m) return iso(+m[3], monthNumber(m[2]), +m[1]);
  return null;
}

/** The order all the dates in a file are in. One date can be read two ways ("26-12-10"); many can't. */
export function dateOrder(cells: Cell[]): DateOrder {
  const found = cells.flatMap((c) => {
    const m = typeof c === "string" && c.length <= 60 ? /^\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(c) : null;
    return m ? [{ a: +m[1], b: +m[2], c: +m[3], short: m[3].length === 2 }] : [];
  });
  if (found.length === 0) return "day";
  if (found.some((d) => d.b > 12) && found.every((d) => d.a <= 12)) return "month";
  // Read with the day first, the years would be impossible or all over the place; read the other way, they aren't.
  const spread = (years: number[]) => Math.max(...years) - Math.min(...years);
  const wrong = found.some((d) => iso(d.c, d.b, d.a) === null) || (spread(found.map((d) => d.c)) > 3 && spread(found.map((d) => d.a)) <= 3);
  if (found.every((d) => d.short && iso(d.a, d.b, d.c) !== null) && wrong) return "year";
  return "day";
}

/** Signed cents from "-1.234,56 €", "1,234.56", "12,50-" or "(12,50)". Null if it isn't an amount. */
export function parseAmount(cell: Cell): number | null {
  if (typeof cell === "object") return null;
  if (typeof cell === "number") return Number.isFinite(cell) ? Math.round(cell * 100) : null;
  const text = cell.trim();
  if (text.length > 40) return null;
  const s = text.replace(/€|eur(os?)?/gi, "").replace(/[−–]/g, "-").replace(/[\s'\u00a0]/g, "");
  if (!s) return null;
  const negative = /^-|-$|^\(.*\)$/.test(s);
  const n = normaliseNumber(s.replace(/^[-+(]+|[-+)]+$/g, ""));
  if (n === null) return null;
  const cents = Math.round(n * 100);
  return cents === 0 ? 0 : negative ? -cents : cents;
}
