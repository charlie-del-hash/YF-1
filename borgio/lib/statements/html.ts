import { movementsFrom } from "./columns";
import { attr, decodeEntities, tokens } from "./markup";
import { MAX_CELLS, MAX_COLUMNS, MAX_ROWS, StatementError, type Read } from "./types";

/** The tables of a web page. Some banks save one with an .xls name. */
export function parseTables(html: string): string[][][] {
  const tables: string[][][] = [];
  let row: string[] | null = null;
  let cell: string | null = null;
  let hidden = "";
  let count = 0;
  let cells = 0;
  let span = 1;
  for (const t of tokens(html)) {
    if ("text" in t) {
      if (cell !== null && !hidden) cell += decodeEntities(t.text);
      continue;
    }
    const tag = t.tag.toLowerCase();
    if (tag === "script" || tag === "style") hidden = t.close ? "" : tag;
    else if (tag === "table" && !t.close) tables.push([]);
    else if (tag === "tr") {
      if (!t.close) row = [];
      else if (row) {
        if (tables.length === 0) tables.push([]);
        tables[tables.length - 1].push(row);
        row = null;
        if (++count > MAX_ROWS + 100) throw new StatementError("too_big");
      }
    } else if (tag === "td" || tag === "th") {
      if (!t.close) {
        cell = "";
        span = Math.min(MAX_COLUMNS, Math.max(1, Number(attr(t.attrs, "colspan") ?? 1) || 1));
        if (++cells > MAX_CELLS) throw new StatementError("too_big");
      } else {
        // A cell across several columns takes up their place, so the next ones stay under their heading.
        if (cell !== null && row) for (let i = 0; i < span && row.length < MAX_COLUMNS; i++) row.push(i === 0 ? cell.replace(/\s+/g, " ").trim() : "");
        cell = null;
      }
    } else if (tag === "br" && cell !== null) cell += " ";
  }
  return tables;
}

/** The headings can be in a table of their own, right above the movements. */
export function readHtml(html: string): Read {
  const tables = parseTables(html);
  try {
    const read = movementsFrom(tables);
    if (read.movements.length + read.skipped > 0) return read;
  } catch (e) {
    if (!(e instanceof StatementError) || e.reason === "too_big") throw e;
  }
  return movementsFrom([tables.flat()]);
}
