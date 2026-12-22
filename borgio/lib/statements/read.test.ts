import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readStatement } from "./read";
import type { Movement } from "./types";

/** Made by scripts/make-statement-fixtures.py: the same made-up six months, in every format. */
const file = (name: string) => new Uint8Array(readFileSync(`test/statements/${name}`));
const expected = JSON.parse(readFileSync("test/statements/six-months.json", "utf8")) as Movement[];
const text = (s: string) => new TextEncoder().encode(s);
const read = async (bytes: Uint8Array) => {
  const r = await readStatement(bytes);
  if (!r.ok) throw new Error(r.error);
  return r;
};
const error = async (bytes: Uint8Array) => {
  const r = await readStatement(bytes);
  return r.ok ? `read ${r.movements.length}` : r.error;
};
const csv = (...lines: string[]) => text(["Fecha;Concepto;Importe", ...lines].join("\n"));

/** A zip with these files, as small as it can be. */
function zip(files: Record<string, string>, { flags = 0, claim }: { flags?: number; claim?: number } = {}): Uint8Array {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const packed = deflateRawSync(Buffer.from(content));
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(flags, 8);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(claim ?? content.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(header, Buffer.from(name), packed);
    central.push(entry, Buffer.from(name));
    offset += 30 + name.length + packed.length;
  }
  const list = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, list, end]));
}
const book = (sheet: string, more: Record<string, string> = {}) => ({
  "xl/workbook.xml": '<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${sheet}</sheetData></worksheet>`,
  ...more,
});

describe("reading a statement", () => {
  it("the six months add up to what was worked out by hand", () => {
    const sum = (f: (m: Movement) => boolean) => expected.filter(f).reduce((s, m) => s + m.amountCents, 0);
    expect(expected).toHaveLength(111);
    expect(sum((m) => m.description.startsWith("NOMINA"))).toBe(6 * 265_000);
    expect(sum((m) => m.description.includes("ALQUILER"))).toBe(-6 * 95_000);
    expect(sum(() => true)).toBe(319_902);
  });

  it.each(["spanish.csv", "openpyxl.xlsx", "libreoffice.xlsx", "web-table.xls", "norma43.txt"])("%s gives the same movements", async (name) => {
    const r = await read(file(name));
    expect(r.movements).toEqual(expected);
    expect(r.skipped).toBe(0);
  });

  it("leaves out other currencies and what's still pending, and says how many", async () => {
    const r = await read(file("english.csv"));
    expect(r.movements).toEqual(expected);
    expect(r.skipped).toBe(2);
  });

  it("keeps nothing of the account's details above the headings", async () => {
    for (const name of ["spanish.csv", "openpyxl.xlsx", "norma43.txt"]) expect(JSON.stringify(await read(file(name)))).not.toContain("PERSONA DE EJEMPLO");
  });
});

describe("dates and amounts", () => {
  const amounts = async (...values: string[]) => (await read(csv(...values.map((v) => `01/02/2026;x;${v}`)))).movements.map((m) => m.amountCents);
  const dates = async (...values: string[]) => (await read(csv(...values.map((v) => `${v};x;-1`)))).movements.map((m) => m.date);

  it("understands amounts however they're written", async () => {
    expect(await amounts("-1.234,56", "1.234,56 €", "-1234.56", '"-1,234.56"', "12,5-", "(12,50)", "−3", "+7,00", "-2.650", "1 234,00 EUR")).toEqual([-123_456, 123_456, -123_456, -123_456, -1_250, -1_250, -300, 700, -265_000, 123_400]);
  });

  it("understands dates however they're written, day first", async () => {
    expect((await dates("03/12/2026", "3-12-26", "2026-12-03", "03.12.2026 10:15", "3 dic 2026", "3 de diciembre de 2026", "03-Dec-2026")).every((d) => d === "2026-12-03")).toBe(true);
    expect((await read(csv("31/02/2026;x;-1", "01/03/2026;x;-1"))).movements).toHaveLength(1);
  });

  it("takes the month first only when nothing else is possible", async () => {
    expect(await dates("12/03/2026", "12/25/2026")).toEqual(["2026-12-03", "2026-12-25"]);
    expect(await dates("03/12/2026", "25/12/2026")).toEqual(["2026-12-03", "2026-12-25"]);
  });

  it("counts the rows it doesn't understand, but not blank lines or the total", async () => {
    const r = await read(csv("01/02/2026;x;-1", ";;", "", "02/02/2026;x;n/a", "sin fecha;x;-3", ";Total;-1"));
    expect([r.movements.length, r.skipped]).toEqual([1, 2]);
  });

  it("joins the columns of text, without repeating them", async () => {
    const r = await read(text("Fecha,Concepto,Observaciones,Importe\n01/02/2026,Netflix,Netflix,-1\n02/02/2026,Recibo,\"Luz, enero\",-2\n"));
    expect(r.movements.map((m) => m.description)).toEqual(["Netflix", "Recibo Luz, enero"]);
  });

  it("an amount column with more than one candidate isn't the balance", async () => {
    expect((await read(text("Fecha;Concepto;Saldo;Importe\n01/02/2026;x;999;-5\n"))).movements[0].amountCents).toBe(-500);
  });
});

describe("spreadsheets", () => {
  const row = (r: number, ...cells: string[]) => `<row r="${r}">${cells.join("")}</row>`;
  const inline = (ref: string, s: string) => `<c r="${ref}" t="inlineStr"><is><t>${s}</t></is></c>`;
  const head = row(1, inline("A1", "Fecha"), inline("C1", "Concepto"), inline("D1", "Importe"));

  it("reads text inside the cell, gaps, prefixed names and plain day numbers", async () => {
    const sheet = `${head}${row(2, '<c r="A2"><v>46054</v></c>', inline("C2", "Caf&#233; &amp; t&#xE9;"), '<c r="D2"><v>-2.5</v></c>')}`;
    expect((await read(zip(book(sheet)))).movements).toEqual([{ date: "2026-02-01", description: "Café & té", amountCents: -250 }]);
    const prefixed = Object.fromEntries(Object.entries(book(sheet)).map(([k, v]) => [k, v.replace(/<(\/?)(\w)/g, "<$1x:$2")]));
    expect((await read(zip(prefixed))).movements).toHaveLength(1);
  });

  it("dates from the calendar that starts in 1904", async () => {
    const b = book(`${head}${row(2, '<c r="A2" s="0"><v>44592</v></c>', inline("C2", "x"), '<c r="D2"><v>-1</v></c>')}`, { "xl/styles.xml": '<styleSheet><cellXfs><xf numFmtId="14"/></cellXfs></styleSheet>' });
    b["xl/workbook.xml"] = b["xl/workbook.xml"].replace("<sheets>", '<workbookPr date1904="1"/><sheets>');
    expect((await read(zip(b))).movements[0].date).toBe("2026-02-01");
  });
});

describe("Norma 43", () => {
  const line = (s: string) => s.padEnd(80).slice(0, 80);
  const open = (currency: string) => line(`11018212340001234567260101260131${"2"}${"0".repeat(14)}${currency}3NOMBRE`);
  const move = (code: string, sign: string, cents: number) => line(`22    1234260105260105${code}000${sign}${String(cents).padStart(14, "0")}`);

  it("puts in words what only the bank's code says, and leaves out accounts in other currencies", async () => {
    const n43 = [open("978"), move("03", "1", 4_500), line("2301IBERDROLA CLIENTES"), move("15", "2", 200_000), line("2301EMPRESA SL"), open("840"), move("12", "1", 100), line("2301SHOP")].join("\n");
    const r = await read(text(n43));
    expect(r.movements.map((m) => [m.description, m.amountCents])).toEqual([["RECIBO IBERDROLA CLIENTES", -4_500], ["NOMINA EMPRESA SL", 200_000]]);
    expect(r.skipped).toBe(1);
  });

  it("reads a file without line breaks", async () => {
    expect((await read(text([open("978"), move("99", "1", 1), line("2301A")].join("")))).movements).toHaveLength(1);
  });
});

describe("files it can't read", () => {
  it("says what each one is", async () => {
    expect(await error(new Uint8Array())).toBe("empty");
    expect(await error(text("%PDF-1.7 …"))).toBe("pdf");
    expect(await error(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("pdf");
    expect(await error(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1]))).toBe("old_excel");
    expect(await error(text("hola"))).toBe("no_columns");
    expect(await error(text("Fecha;Concepto\n01/02/2026;x"))).toBe("no_columns");
    expect(await error(text("<html><table><tr><td>Hola</td></tr></table></html>"))).toBe("no_columns");
    expect(await error(csv())).toBe("empty");
    expect(await error(new Uint8Array(5_000_001).fill(65))).toBe("too_big");
    expect(await error(new Uint8Array([1, 0, 2, 0, 3]))).toBe("unknown");
  });

  it("damaged or hostile spreadsheets end in an error, never in a crash", async () => {
    const good = file("openpyxl.xlsx");
    expect(await error(good.slice(0, good.length / 2))).toBe("unknown");
    expect(await error(new Uint8Array([0x50, 0x4b, 3, 4]))).toBe("unknown");
    const corrupt = good.slice();
    for (let i = 100; i < corrupt.length - 200; i += 37) corrupt[i] ^= 0xff;
    expect(["unknown", "no_columns", "empty"]).toContain(await error(corrupt));
    expect(await error(zip({ "word/document.xml": "<w/>" }))).toBe("unknown");
    expect(await error(zip(book(""), { flags: 1 }))).toBe("old_excel");
    // 60 MB of nothing in a few KB, saying it's small.
    expect(await error(zip(book(" ".repeat(60_000_000)), { claim: 10 }))).toBe("too_big");
  });

  it("a long file takes a moment, and one too long is refused", async () => {
    const lines = (n: number) => Array.from({ length: n }, (_, i) => `${String((i % 28) + 1).padStart(2, "0")}/02/2026;COMPRA ${i};-${i % 90},10`);
    const started = performance.now();
    expect((await read(csv(...lines(10_000)))).movements).toHaveLength(10_000);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(await error(csv(...lines(20_200)))).toBe("too_big");
  });

  it("text made to slow down the reader doesn't", async () => {
    const started = performance.now();
    for (const nasty of ["<".repeat(400_000), `<table>${"<td ".repeat(100_000)}`, `Fecha;Concepto;Importe\n${"(".repeat(200_000)}`, `<table><tr><td>${"&#".repeat(200_000)}`, `"${"\"\"".repeat(200_000)}`]) await readStatement(text(nasty));
    expect(performance.now() - started).toBeLessThan(3_000);
  });
});
