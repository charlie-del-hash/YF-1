import { movementsFrom } from "./columns";
import { MAX_CELLS, MAX_COLUMNS, MAX_ROWS, StatementError, type Read } from "./types";

/** Rows of a delimited file. Quotes can hold the separator, a line break, and a doubled quote. */
export function parseDelimited(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  /** Something other than spaces has come: a quote from here on is just a quote. */
  let begun = false;
  let cells = 0;
  const endCell = () => {
    if (row.length < MAX_COLUMNS) row.push(cell);
    if (++cells > MAX_CELLS) throw new StatementError("too_big");
    cell = "";
    begun = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (ch === '"' && !begun) {
      cell = "";
      quoted = true;
      begun = true;
    } else if (ch === separator) endCell();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endCell();
      rows.push(row);
      row = [];
      if (rows.length > MAX_ROWS + 100) throw new StatementError("too_big");
    } else {
      cell += ch;
      if (ch !== " ") begun = true;
    }
  }
  if (cell || row.length) {
    endCell();
    rows.push(row);
  }
  return rows;
}

/** Nobody says which separator they use, so the right one is the one that gives us the headings. */
export function readCsv(text: string): Read {
  for (const separator of [";", "\t", ",", "|"]) {
    try {
      return movementsFrom([parseDelimited(text, separator)]);
    } catch (e) {
      if (!(e instanceof StatementError) || e.reason !== "no_columns") throw e;
    }
  }
  throw new StatementError("no_columns");
}
