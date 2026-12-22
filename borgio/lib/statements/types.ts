/** One line of a bank statement. Negative amounts are money going out. */
export type Movement = {
  date: string;
  description: string;
  amountCents: number;
  /** What the bank calls it ("Transfer", "Pago con tarjeta"), if it says so in a column of its own. */
  type?: string;
};

/** Why a file couldn't be read. Each has its own explanation on screen. */
export type ReadError =
  | "too_big"
  | "pdf" // a PDF or a photo
  | "old_excel" // the .xls of before 2007, or an Excel with a password
  | "old_browser" // one that can't unpack an .xlsx: Safari before 16.4
  | "card_statement" // purchases are positive: it's the card's, not the account's
  | "unknown" // not a format we know, or a damaged file
  | "no_columns" // a table, but no date, description and amount in it
  | "unreadable" // the table is there, but its dates or amounts aren't in a form we know
  | "empty";

export type Read = {
  movements: Movement[];
  /** Rows left out: another currency, still pending, or without a date or an amount we understand. */
  skipped: number;
};
export type ReadResult = ({ ok: true } & Read) | { ok: false; error: ReadError };

/** A cell as the file gives it. Spreadsheets have real numbers and dates; the rest is text. */
export type Cell = string | number | { date: string };

export class StatementError extends Error {
  constructor(readonly reason: ReadError) {
    super(reason);
  }
}

/** Generous for years of movements, and small enough for any phone. */
export const MAX_FILE_BYTES = 5_000_000;
export const MAX_ROWS = 20_000;
export const MAX_COLUMNS = 100;
/** Cells, empty ones too: a small file can hold millions. */
export const MAX_CELLS = 500_000;
