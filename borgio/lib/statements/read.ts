/**
 * Reads a bank statement on the user's device (DECISIONS.md D44). What a file
 * is comes from its first bytes, not its name: banks save web pages as .xls.
 * Nothing here talks to the network, and no error carries text from the file.
 */
import { companyIn, GROCERIES } from "./companies";
import { readCsv } from "./csv";
import { readHtml } from "./html";
import { isNorma43, readNorma43 } from "./n43";
import { upper } from "./text";
import { MAX_FILE_BYTES, StatementError, type Movement, type ReadResult } from "./types";
import { readXlsx } from "./xlsx";

const starts = (bytes: Uint8Array, ...signature: number[]) => signature.every((b, i) => bytes[i] === b);

function decode(bytes: Uint8Array): string {
  if (starts(bytes, 0xff, 0xfe)) return new TextDecoder("utf-16le").decode(bytes);
  if (starts(bytes, 0xfe, 0xff)) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Not UTF-8: the old Windows alphabet, still common in Spanish banks.
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export async function readStatement(bytes: Uint8Array): Promise<ReadResult> {
  try {
    if (bytes.length === 0) throw new StatementError("empty");
    if (bytes.length > MAX_FILE_BYTES) throw new StatementError("too_big");
    // PDF, PNG, JPEG, and the pictures of an iPhone.
    if (starts(bytes, 0x25, 0x50, 0x44, 0x46) || starts(bytes, 0x89, 0x50, 0x4e, 0x47) || starts(bytes, 0xff, 0xd8, 0xff) || starts(bytes.subarray(4), 0x66, 0x74, 0x79, 0x70)) throw new StatementError("pdf");
    if (starts(bytes, 0xd0, 0xcf, 0x11, 0xe0)) throw new StatementError("old_excel");
    const read = starts(bytes, 0x50, 0x4b) ? await readXlsx(bytes) : readText(decode(bytes));
    if (read.movements.length === 0) throw new StatementError(read.skipped > 0 ? "unreadable" : "empty");
    if (isCardStatement(read.movements)) throw new StatementError("card_statement");
    return { ok: true, movements: read.movements.sort((a, b) => a.date.localeCompare(b.date)), skipped: read.skipped };
  } catch (e) {
    return { ok: false, error: e instanceof StatementError ? e.reason : "unknown" };
  }
}

function readText(text: string) {
  // A text file has no zero bytes: this is some other program's file.
  if (text.includes("\u0000")) throw new StatementError("unknown");
  if (isNorma43(text)) return readNorma43(text);
  return /<table[\s>]/i.test(text) ? readHtml(text) : readCsv(text);
}

/**
 * In the card's own statement purchases are positive. Almost everything is,
 * and it's from shops: in an account that would be pay and refunds, which say so.
 */
function isCardStatement(movements: Movement[]): boolean {
  if (movements.filter((m) => m.amountCents > 0).length < 0.7 * movements.length) return false;
  const shops = movements.filter((m) => {
    const text = upper(`${m.type ?? ""} ${m.description}`);
    return !/\b(NOMINAS?|TRANSF\w*|DEVOLUCION|REEMBOLSO|REFUND|ABONO|SALARIO|PENSION)\b/.test(text) && (GROCERIES.test(text) || companyIn(text) !== null);
  });
  return shops.length >= 3 && shops.filter((m) => m.amountCents > 0).length > 0.8 * shops.length;
}
