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
    expect(r.movements.map(({ date, description, amountCents }) => ({ date, description, amountCents }))).toEqual(expected);
    expect(r.skipped).toBe(2);
    // The type column is kept apart: it says what's a transfer when the text doesn't.
    expect(r.movements.find((m) => m.description.includes("ALQUILER"))!.type).toBe("TRANSFER");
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

  it("compact dates, and two-figure years written first", async () => {
    expect(await dates("20261203", "03122026", "26-12-03")).toEqual(["2026-12-03", "2026-12-03", "2026-12-03"]);
  });

  it("says it can't make out the rows, instead of saying there are none", async () => {
    expect(await error(csv("03/12;x;-1", "04/12;x;-2"))).toBe("unreadable");
  });

  it("charges and credits marked in a column of their own", async () => {
    const r = await read(text("Fecha;Concepto;Importe;D/H\n01/02/2026;Luz;45,00;D\n02/02/2026;Nómina;2.000,00;H\n"));
    expect(r.movements.map((m) => m.amountCents)).toEqual([-4_500, 200_000]);
    const signs = await read(text("Fecha;Concepto;Importe;Signo\n01/02/2026;Luz;45,00;-\n02/02/2026;Nómina;2.000,00;+\n"));
    expect(signs.movements.map((m) => m.amountCents)).toEqual([-4_500, 200_000]);
    const debe = await read(text("Fecha;Concepto;Debe;Haber\n01/02/2026;Luz;45,00;\n02/02/2026;Nómina;;2.000,00\n"));
    expect(debe.movements.map((m) => m.amountCents)).toEqual([-4_500, 200_000]);
  });

  it("knows Revolut's headings in Spanish", async () => {
    const r = await read(text("Tipo,Producto,Fecha de inicio,Fecha de finalización,Descripción,Importe,Comisión,Divisa,State,Saldo\nTransferencia,Actual,2026-12-03 10:00:00,2026-12-04 10:00:00,To Miriam Vidal,-20.00,0.00,EUR,COMPLETADO,80.00\n"));
    expect(r.movements).toEqual([{ date: "2026-12-04", description: "To Miriam Vidal", amountCents: -2_000, type: "Transferencia" }]);
  });

  it("goes on after the headings are repeated, even if the columns change", async () => {
    const r = await read(csv("01/02/2026;x;-1", "Fecha;Concepto;Importe", "02/02/2026;y;-2", "Concepto;Fecha;Importe", "z;03/02/2026;-3"));
    expect([r.movements.map((m) => m.description), r.skipped]).toEqual([["x", "y", "z"], 0]);
  });

  it("two-figure years are read the same way all through the file", async () => {
    expect(await dates("26-12-03", "26-12-10", "26-12-28")).toEqual(["2026-12-03", "2026-12-10", "2026-12-28"]);
    expect(await dates("03-12-26", "10-12-26", "28-12-26")).toEqual(["2026-12-03", "2026-12-10", "2026-12-28"]);
    expect(await dates("12-10-21", "15-11-23", "28-12-26")).toEqual(["2021-10-12", "2023-11-15", "2026-12-28"]);
    expect(await dates("12/11/25", "12/12/25", "12/01/26")).toEqual(["2025-11-12", "2025-12-12", "2026-01-12"]);
  });

  it("the marks of charge and credit only count when no amount has a sign", async () => {
    const r = await read(text("Fecha;Concepto;Tipo;Importe\n01/02/2026;Luz;Adeudo;-45,00\n02/02/2026;Devolución luz;Adeudo;45,00\n03/02/2026;Comisión;Ingreso;-1,00\n"));
    expect(r.movements.map((m) => m.amountCents)).toEqual([-4_500, 4_500, -100]);
    // A column that's only for that always counts, and a negative total at the bottom isn't a movement.
    const dh = await read(text("Fecha;Concepto;Importe;D/H\n01/02/2026;Luz;45,00;D\n02/02/2026;Nómina;2.000,00;H\n03/02/2026;Corrección;-5,00;D\n;Total;-1.950,00;\n"));
    expect(dh.movements.map((m) => m.amountCents)).toEqual([-4_500, 200_000, -500]);
    const total = await read(text("Fecha;Concepto;Tipo;Importe\n01/02/2026;Luz;Cargo;45,00\n;Total;;-45,00\n"));
    expect(total.movements.map((m) => m.amountCents)).toEqual([-4_500]);
    // C and A are "cargo" and "abono"; C and D, "credit" and "debit".
    const ca = await read(text("Fecha;Concepto;Importe;Cargo/Abono\n01/02/2026;Luz;45,00;C\n02/02/2026;Nómina;2.000,00;A\n"));
    expect(ca.movements.map((m) => m.amountCents)).toEqual([-4_500, 200_000]);
    const cd = await read(text("Fecha;Concepto;Importe;Signo\n01/02/2026;Luz;45,00;D\n02/02/2026;Nómina;2.000,00;C\n"));
    expect(cd.movements.map((m) => m.amountCents)).toEqual([-4_500, 200_000]);
    // A minus in the column of charges is still a charge.
    expect((await read(text("Fecha;Concepto;Cargo;Abono\n01/02/2026;Luz;-45,00;\n02/02/2026;Agua;20,00;\n"))).movements.map((m) => m.amountCents)).toEqual([-4_500, -2_000]);
  });

  it("an amount with spaces around it, however many, and nothing longer", async () => {
    expect(await amounts(`${" ".repeat(60)}-3,00${" ".repeat(60)}`)).toEqual([-300]);
    expect((await read(csv(`01/02/2026;x;-${"1".repeat(60)}`, "02/02/2026;x;-1"))).movements).toHaveLength(1);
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

  const sheet = (rows: string) => `<worksheet><sheetData>${rows}</sheetData></worksheet>`;
  const two = (first: string, second: string, hidden = "") => ({
    "xl/workbook.xml": `<workbook><sheets><sheet name="A" ${hidden} r:id="rId1"/><sheet name="B" r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml": sheet(first),
    "xl/worksheets/sheet2.xml": sheet(second),
  });
  const line = (day: number, what: string) => row(day, `<c r="A2"><v>${46_053 + day}</v></c>`, inline("C2", what), '<c r="D2"><v>-1</v></c>');

  it("joins the sheets that have movements, but not a copy, and ignores the hidden ones", async () => {
    expect((await read(zip(two(head + line(1, "x"), head + line(2, "y"))))).movements.map((m) => m.description)).toEqual(["x", "y"]);
    expect((await read(zip(two(head + line(1, "x") + line(2, "y"), head + line(2, "y"))))).movements).toHaveLength(2);
    // The second sheet has the first one's rows and more; two equal charges on a day are two.
    expect((await read(zip(two(head + line(1, "x") + line(2, "y") + line(2, "y"), head + line(2, "y") + line(3, "z"))))).movements.map((m) => m.description)).toEqual(["x", "y", "y", "z"]);
    expect((await read(zip(two(head + line(1, "template"), head + line(2, "y"), 'state="hidden"')))).movements.map((m) => m.description)).toEqual(["y"]);
  });

  it("reads dates written as text, and leaves out the ones that don't exist", async () => {
    const at = (r: number, day: string) => row(r, `<c r="A${r}" t="d"><v>${day}</v></c>`, inline(`C${r}`, "x"), `<c r="D${r}"><v>-1</v></c>`);
    const r = await read(zip(book(head + at(2, "2026-02-01T00:00:00") + at(3, "2026-13-45"))));
    expect([r.movements.map((m) => m.date), r.skipped]).toEqual([["2026-02-01"], 1]);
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

  it("the statement of a card, where purchases are positive, isn't taken for income", async () => {
    const card = (...more: string[]) => csv("01/02/2026;NETFLIX.COM;12,99", "03/02/2026;MERCADONA;45,10", "05/02/2026;SPOTIFY;11,99", "09/02/2026;LIBRERIA;20,00", "11/02/2026;ZARA;39,95", ...more);
    expect(await error(card())).toBe("card_statement");
    expect(await error(card("28/02/2026;PAGO RECIBIDO GRACIAS;-129,98"))).toBe("card_statement");
    // Someone who works for a company we know, or gets refunds, has an account.
    const salary = ["01/02/2026;NOMINA MERCADONA;1.500,00", "01/03/2026;NOMINA MERCADONA;1.500,00", "01/04/2026;NOMINA MERCADONA;1.500,00", "02/04/2026;ALQUILER;-600,00"];
    expect((await read(csv(...salary))).movements).toHaveLength(4);
    expect((await read(csv("01/02/2026;ADESLAS REEMBOLSO;30,00", "01/03/2026;ADESLAS REEMBOLSO;40,00", "01/04/2026;ADESLAS;20,00", "02/04/2026;ALQUILER;-600,00", "02/05/2026;LUZ;-60,00"))).movements).toHaveLength(5);
    expect((await read(csv("01/03/2026;MERCADONA;40,00", "01/04/2026;NETFLIX;12,00", "02/04/2026;SPOTIFY;12,00", "02/05/2026;ALQUILER;-600,00", "03/05/2026;LUZ;-60,00", "04/05/2026;BAR;-6,00"))).movements).toHaveLength(6);
    // An account with one refund is an account.
    expect((await read(csv("01/02/2026;NETFLIX.COM;-12,99", "03/02/2026;MERCADONA;45,10", "05/02/2026;NOMINA;1.500,00"))).movements).toHaveLength(3);
  });

  it("an amount across two columns doesn't move the rest", async () => {
    const html = "<table><tr><td>Fecha</td><td>Concepto</td><td>Importe</td><td>Saldo</td></tr><tr><td>01/02/2026</td><td colspan=1>Luz</td><td>-5</td><td>99</td></tr><tr><td colspan='2'>02/02/2026</td><td>-6</td><td>88</td></tr></table>";
    expect((await read(text(html))).movements.map((m) => m.amountCents)).toEqual([-500, -600]);
  });

  it("headings in a table of their own, above the movements", async () => {
    const html = "<table><tr><td>Fecha</td><td>Concepto</td><td>Importe</td></tr></table><table><tr><td>01/02/2026</td><td>Luz</td><td>-5</td></tr></table>";
    expect((await read(text(html))).movements).toHaveLength(1);
  });

  it("says when the browser is too old to open an Excel", async () => {
    const real = globalThis.DecompressionStream;
    try {
      // @ts-expect-error -- as in Safari before 16.4
      delete globalThis.DecompressionStream;
      expect(await error(file("openpyxl.xlsx"))).toBe("old_browser");
    } finally {
      globalThis.DecompressionStream = real;
    }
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

  it.each([
    ["a line full of quotes", () => text(`{"a":${'"b c":"d e",'.repeat(60_000)}}`)],
    ["an amount of closing brackets", () => csv(`01/02/2026;x;${")".repeat(300_000)}`)],
    ["a date without end", () => csv(`${"1 ".repeat(300_000)};x;-1`)],
    ["a million empty cells", () => zip(book(`<row>${"<c/>".repeat(3_000_000)}</row>`))],
    ["a table of empty cells", () => text(`<table><tr>${"<td></td>".repeat(500_000)}</tr></table>`)],
  ])("%s doesn't freeze the phone", async (_what, make) => {
    const bytes = make();
    const started = performance.now();
    await readStatement(bytes);
    // A fraction of a second on its own; more when the other checks share the machine.
    expect(performance.now() - started).toBeLessThan(3_000);
  });

  it("a table with too many rows is refused, whatever it's inside", async () => {
    const rows = Array.from({ length: 20_200 }, () => "<tr><td>01/02/2026</td><td>x</td><td>-1</td></tr>").join("");
    expect(await error(text(`<table><tr><td>Fecha</td><td>Concepto</td><td>Importe</td></tr>${rows}</table>`))).toBe("too_big");
    expect(await error(text(["Fecha;Concepto;Importe", ...Array.from({ length: 20_050 }, () => "01/02/2026;x;-1")].join("\n")))).toBe("too_big");
  });
});
