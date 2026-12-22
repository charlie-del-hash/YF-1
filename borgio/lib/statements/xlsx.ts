import { movementsFrom } from "./columns";
import { attr, decodeEntities, tokens } from "./markup";
import { MAX_CELLS, MAX_COLUMNS, MAX_ROWS, StatementError, type Cell, type Read } from "./types";
import { excelDate, parseDate } from "./values";
import { Zip } from "./zip";

/** Excel's own number formats that are dates. */
const DATE_FORMATS = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 57, 58]);
/** A format written by the bank is a date if it has a day or a year, outside colours and quoted text. */
const looksLikeDate = (code: string) => /[dy]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"|\\./g, ""));

/** Which cell styles show a number as a date. */
function dateStyles(xml: string | null): Set<number> {
  const custom = new Set<number>();
  const styles = new Set<number>();
  let inCells = false;
  let i = 0;
  for (const t of tokens(xml ?? "")) {
    if ("text" in t) continue;
    if (t.tag === "numFmt" && !t.close && looksLikeDate(attr(t.attrs, "formatCode") ?? "")) custom.add(Number(attr(t.attrs, "numFmtId")));
    else if (t.tag === "cellXfs") inCells = !t.close;
    else if (t.tag === "xf" && inCells && !t.close) {
      const format = Number(attr(t.attrs, "numFmtId") ?? 0);
      if (DATE_FORMATS.has(format) || custom.has(format)) styles.add(i);
      i++;
    }
  }
  return styles;
}

/** Texts are kept apart and cells point to them. Each can be in several pieces, with a phonetic guide to leave out. */
function sharedStrings(xml: string | null): string[] {
  const out: string[] = [];
  let current: string | null = null;
  let inText = false;
  let phonetic = false;
  for (const t of tokens(xml ?? "")) {
    if ("text" in t) {
      if (current !== null && inText && !phonetic) current += decodeEntities(t.text);
    } else if (t.tag === "si") {
      if (!t.close) current = "";
      else {
        out.push(current ?? "");
        current = null;
      }
    } else if (t.tag === "t") inText = !t.close;
    else if (t.tag === "rPh") phonetic = !t.close;
  }
  return out;
}

/** "C12" is column 2. */
function columnOf(ref: string | null): number | null {
  const letters = /^([A-Z]{1,3})\d+$/i.exec(ref ?? "")?.[1];
  return letters ? [...letters.toUpperCase()].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : null;
}

function sheetRows(xml: string, strings: string[], dates: Set<number>, from1904: boolean): Cell[][] {
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let column = 0;
  let type = "";
  let style = -1;
  let value = "";
  let collecting = false;
  let cells = 0;
  for (const t of tokens(xml)) {
    if ("text" in t) {
      if (collecting) value += t.text;
      continue;
    }
    if (t.tag === "row") {
      if (!t.close) {
        row = [];
        column = 0;
      } else {
        rows.push(row);
        if (rows.length > MAX_ROWS + 100) throw new StatementError("too_big");
      }
    } else if (t.tag === "c") {
      if (!t.close) {
        if (++cells > MAX_CELLS) throw new StatementError("too_big");
        column = columnOf(attr(t.attrs, "r")) ?? column;
        type = attr(t.attrs, "t") ?? "n";
        style = Number(attr(t.attrs, "s") ?? -1);
        value = "";
      } else {
        if (column < MAX_COLUMNS && value !== "") {
          while (row.length < column) row.push("");
          row[column] = cellValue(decodeEntities(value), type, dates.has(style), strings, from1904);
        }
        column++;
      }
    } else if (t.tag === "v" || t.tag === "t") collecting = !t.close;
    else if (t.tag === "sheetData" && t.close) break;
  }
  return rows;
}

function cellValue(value: string, type: string, isDate: boolean, strings: string[], from1904: boolean): Cell {
  if (type === "s") return strings[Number(value)] ?? "";
  if (type === "n") {
    const n = Number(value);
    if (!Number.isFinite(n)) return "";
    const date = isDate ? excelDate(n, from1904) : null;
    return date ? { date } : n;
  }
  if (type === "d") {
    const date = parseDate(value);
    return date ? { date } : value;
  }
  return type === "e" || type === "b" ? "" : value;
}

/** The sheets in the order the bank put them; the movements can be in any. */
export async function readXlsx(bytes: Uint8Array): Promise<Read> {
  const zip = Zip.open(bytes);
  const workbook = await zip.text("xl/workbook.xml");
  if (workbook === null) throw new StatementError("unknown");
  const targets = new Map<string, string>();
  for (const t of tokens((await zip.text("xl/_rels/workbook.xml.rels")) ?? ""))
    if (!("text" in t) && t.tag === "Relationship" && !t.close) targets.set(attr(t.attrs, "Id") ?? "", attr(t.attrs, "Target") ?? "");
  const sheets: string[] = [];
  let from1904 = false;
  for (const t of tokens(workbook)) {
    if ("text" in t || t.close) continue;
    if (t.tag === "workbookPr") from1904 = ["1", "true"].includes(attr(t.attrs, "date1904") ?? "");
    if (t.tag === "sheet") {
      const target = targets.get(attr(t.attrs, "id") ?? "");
      if (target && !/^(very)?hidden$/i.test(attr(t.attrs, "state") ?? "")) sheets.push(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    }
  }
  const strings = sharedStrings(await zip.text("xl/sharedStrings.xml"));
  const dates = dateStyles(await zip.text("xl/styles.xml"));
  const tables: Cell[][][] = [];
  for (const path of sheets.slice(0, 20)) {
    const xml = await zip.text(path);
    if (xml !== null) tables.push(sheetRows(xml, strings, dates, from1904));
  }
  return movementsFrom(tables);
}
