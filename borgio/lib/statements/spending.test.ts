import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findBills } from "./recurring";
import { spendingIn, totals, type Spending, type Use } from "./spending";
import type { Movement } from "./types";

const sixMonths = JSON.parse(readFileSync("test/statements/six-months.json", "utf8")) as Movement[];
const spending = (m: Movement[]) => spendingIn(m, findBills(m));
const lines = (l: Spending["essential"]) => Object.fromEntries(l.map((x) => [x.label, x.cents]));
/** Every month of 2026 from July to November, and a day before and after so that they're whole. */
const MONTHS = ["07", "08", "09", "10", "11"];
const edges: Movement[] = [
  { date: "2026-06-30", description: "COMPRA MERCADONA", amountCents: -100 },
  { date: "2026-12-01", description: "COMPRA MERCADONA", amountCents: -100 },
];
const each = (description: string, cents: number | number[], day = 10): Movement[] => MONTHS.map((m, i) => ({ date: `2026-${m}-${String(day).padStart(2, "0")}`, description, amountCents: Array.isArray(cents) ? cents[i] : cents }));

describe("a typical month in the six sample months", () => {
  const s = spending(sixMonths);

  it("uses whole months only", () => {
    expect(s.months).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
  });

  it("places what it knows, worked out by hand", () => {
    // Groceries, July to November: 126,53 + 124,58 + 121,82 + 138,28 + 132,48 = 643,69 €, between 5.
    // The yearly insurance is a twelfth of 412,50 €, not a fifth. The gym cancelled in September isn't there.
    expect(lines(s.essential)).toEqual({ groceries: 12_874, telecom: 4_500, utilities: 4_300, insurance: 3_438 });
    // Amazon: 23,99 + 54,90 + 12,75 + 89,99 = 181,63 €, between 5, and 4,99 € of Prime. The refund cancels the clothes.
    expect(lines(s.variable)).toEqual({ shopping: 3_633 + 499, gym: 3_500, streaming: 1_799, music: 1_199, restaurants: 640, fees: 400 });
    expect(s.income).toMatchObject({ cents: 265_000, extraIn: null });
  });

  it("asks about what it can't place, and says what it leaves out", () => {
    expect(s.unplaced.map((u) => [u.key, u.cents])).toEqual([
      ["transfer_repeat", 95_000], // the rent
      ["credit_card", 19_066], // (220,10 + 189,45 + 301,20 + 99,50 + 143,05) / 5
      ["cash", 5_000],
      ["bizum", 2_000],
    ]);
    expect(lines(s.leftOut)).toEqual({ own_transfers: 30_000, loans: 18_000 });
  });

  it("adds up once the user has placed the rest", () => {
    expect(totals(s, {})).toEqual({ essential: 25_112, variable: 11_670, pending: 4 });
    const rent = s.unplaced[0].id;
    expect(totals(s, { [rent]: "essential", credit_card: "variable", cash: "variable", bizum: "leave_out" })).toEqual({ essential: 120_112, variable: 35_736, pending: 0 });
  });

  it("gives no person's name", () => {
    expect(JSON.stringify(s)).not.toMatch(/JOSE|GARCIA|LOPEZ|MARIA|PEREZ|RUIZ/i);
  });
});

describe("income", () => {
  it("shares extra pay over twelve months when there's a whole year, as the Passport asks", () => {
    const year = Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2025, 9 + i, 28)).toISOString().slice(0, 10)).map((date) => ({ date, description: "NOMINA EMPRESA SL", amountCents: ["06", "12"].includes(date.slice(5, 7)) ? 400_000 : 200_000 }));
    const s = spending([...year, { date: "2026-12-01", description: "x", amountCents: -1 }]);
    expect(s.income).toMatchObject({ cents: Math.round((10 * 200_000 + 2 * 400_000) / 12), extraIn: null });
  });

  it("with less than a year, takes the usual month and points out the one with more", () => {
    expect(spending([...edges, ...each("NOMINA EMPRESA SL", [200_000, 200_000, 200_000, 390_000, 200_000], 28)]).income).toMatchObject({ cents: 200_000, extraIn: "2026-10" });
  });

  it("two salaries, pensions and benefits count; a friend's Bizum or a transfer is only asked about", () => {
    expect(spending([...edges, ...each("NOMINA A SL", 100_000), ...each("NOMINA B SL", 50_000, 28)]).income.cents).toBe(150_000);
    expect(spending([...edges, ...each("ABONO PENSION SEGURIDAD SOCIAL", 120_000)]).income.cents).toBe(120_000);
    const s = spending([...edges, ...each("TRANSFERENCIA DE CLIENTE SL", 90_000), ...each("BIZUM DE ANA", 1_000)]);
    expect(s.income).toMatchObject({ cents: null, otherCents: 91_000 });
  });
});

describe("whole months", () => {
  it("needs two; the first and the last count if the file covers them", () => {
    expect(spending([{ date: "2026-07-20", description: "MERCADONA", amountCents: -1_000 }, { date: "2026-08-25", description: "MERCADONA", amountCents: -1_000 }]).months).toEqual([]);
    expect(spending([{ date: "2026-07-01", description: "MERCADONA", amountCents: -1_000 }, { date: "2026-08-31", description: "MERCADONA", amountCents: -1_000 }]).months).toEqual(["2026-07", "2026-08"]);
    expect(spending([{ date: "2026-07-03", description: "MERCADONA", amountCents: -1_000 }, { date: "2026-08-29", description: "MERCADONA", amountCents: -1_000 }]).months).toEqual(["2026-07", "2026-08"]);
  });
});

describe("two repeated transfers", () => {
  it("are two questions: the rent isn't the money for the family", () => {
    const s = spending([...edges, ...each("TRANSFERENCIA A JUAN PEREZ", 70_000 * -1, 2), ...each("TRANSFERENCIA A ANA PEREZ", -20_000, 15)]);
    expect(s.unplaced.map((u) => [u.key, u.cents])).toEqual([["transfer_repeat", 70_000], ["transfer_repeat", 20_000]]);
    const uses: Record<string, Use> = { [s.unplaced[0].id]: "essential", [s.unplaced[1].id]: "leave_out" };
    expect(totals(s, uses)).toMatchObject({ essential: 70_000, pending: 0 });
  });
});

describe("the words of each bank", () => {
  const near = (m: Movement[]) => spending([...edges, ...m]);
  it("pay, however it's written or in a column of its own", () => {
    for (const text of ["Nomina Empresa Sl", "ABONO DE NOMINA POR TRANSFERENCIA EMPRESA", "TRANSFERENCIA DE EMPRESA SL CONCEPTO NOMINA JULIO", "PENSION INSS", "PRESTACION SEPE"]) expect(near(each(text, 150_000)).income.cents, text).toBe(150_000);
    expect(near(each("Empresa SL", 150_000).map((m) => ({ ...m, type: "Nómina" }))).income.cents).toBe(150_000);
  });

  it("Santander's purchases, a transfer without the word, and money moved to savings or funds", () => {
    const s = near([
      ...each("Compra Mercadona Gran Via, Madrid, Tarjeta 5489010203040506 , Comision 0,00", -10_000, 4),
      ...each("TRF. A FAVOR DE AITANA ZUBIRI", [-5_000, -9_000, -2_000, -1_000, -3_000], 9),
      ...each("TRASP. AHORRO", -30_000, 12),
      ...each("APORTACION PERIODICA FONDO INDEXADO", -10_000, 14),
      ...each("RECIBO VISA CLASSIC", [-40_000, -30_000, -20_000, -10_000, -50_000], 20),
      ...each("RECIBO COFIDIS SA", -9_000, 21),
    ]);
    expect(lines(s.essential)).toMatchObject({ groceries: 10_000 });
    expect(s.unplaced.map((u) => [u.key, u.cents])).toEqual([["credit_card", 30_000], ["transfers", 4_000]]);
    expect(lines(s.leftOut)).toEqual({ own_transfers: 40_000, loans: 9_000 });
    expect(JSON.stringify(s)).not.toMatch(/AITANA|ZUBIRI/i);
  });

  it("a school is education, and people, unions and parties are never given as examples", () => {
    expect(lines(near(each("RECIBO COLEGIO ALUMNO YERAY BENCOMO", -12_000)).essential)).toMatchObject({ education: 12_000 });
    const s = near([...each("RECIBO NEKANE OTXOA", [-1_000, -9_000, -400, -7_000, -300]), ...each("COMPRA TARJ. 1234 MIRIAM VIDAL", [-1_000, -9_000, -400, -7_000, -300], 12), ...each("RECIBO CUOTA CCOO", [-1_000, -4_000, -900, -7_000, -300], 14)]);
    expect(s.unplaced.flatMap((u) => u.examples)).toEqual([]);
  });
});

describe("whatever the statement", () => {
  it("every euro spent in the whole months is somewhere, and nothing fails", () => {
    let seed = 11;
    const random = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    const texts = ["RECIBO VODAFONE", "RECIBO ENDESA", "RECIBO MAPFRE", "CUOTA PRESTAMO 1", "NETFLIX.COM", "COMPRA RENFE", "TRANSFERENCIA A ANA", "BIZUM", "CAJERO", "COMPRA TARJ. 1234 KIWOKO", "RECIBO COLEGIO", "RECIBO VISA", "DEVOLUCION ZARA", "NOMINA", "", "123"];
    for (let i = 0; i < 2_000; i++) {
      const m = Array.from({ length: random(40) }, (): Movement => ({ date: new Date(Date.UTC(2026, random(8), 1 + random(28))).toISOString().slice(0, 10), description: texts[random(texts.length)], amountCents: random(6) ? -(100 + random(9_000)) : 5_000 }));
      const s = spending(m);
      for (const l of [...s.essential, ...s.variable, ...s.leftOut, ...s.unplaced]) {
        expect(Number.isSafeInteger(l.cents), JSON.stringify(m)).toBe(true);
        expect(l.cents).toBeGreaterThan(0);
      }
      expect(new Set(s.unplaced.map((u) => u.id)).size).toBe(s.unplaced.length);
    }
    // With no bills to share out by month, it adds up to the cent.
    const plain = ["COMPRA MERCADONA", "COMPRA ZARA", "CAJERO", "BIZUM A PEPE", "TRASPASO", "COMPRA CEPSA"];
    const m = [...edges, ...Array.from({ length: 200 }, (_, i): Movement => ({ date: `2026-${MONTHS[i % 5]}-${String(1 + (i % 28)).padStart(2, "0")}`, description: plain[i % 6], amountCents: -5 * (100 + ((i * 37) % 900)) }))];
    const s = spending(m);
    const all = [...s.essential, ...s.variable, ...s.leftOut, ...s.unplaced].reduce((t, l) => t + l.cents, 0);
    expect(all).toBe(m.slice(2).reduce((t, x) => t - x.amountCents, 0) / 5);
  });
});

describe("placing purchases", () => {
  it("shops it doesn't know are asked about, with examples but no people", () => {
    const s = spending([...edges, ...each("COMPRA TARJ. 1234 FERRETERIA LOPEZ E HIJOS", [-1_000, -2_000, -500, -4_000, -300]), ...each("COMPRA TARJ. 1234 MARIA GARCIA PEREZ", [-900, -800, -700, -650, -300], 17)]);
    expect(s.unplaced).toEqual([{ id: "card", key: "card", cents: Math.round((7_800 + 3_350) / 5), times: 10, examples: ["Ferreteria Lopez Hijos"] }]);
  });

  it("knows everyday places", () => {
    const of = (text: string) => {
      const s = spending([...edges, ...each(text, [-1_100, -2_300, -1_700, -900, -3_100])]);
      return [...s.essential.filter((l) => l.label !== "groceries").map((l) => `essential ${l.label}`), ...s.variable.map((l) => `variable ${l.label}`), ...s.unplaced.map((u) => `ask ${u.key}`)];
    };
    expect(of("COMPRA FARMACIA SAN JUAN")).toEqual(["essential health"]);
    expect(of("COMPRA CEPSA ES 1234")).toEqual(["essential transport"]);
    expect(of("RECIBO COLEGIO SANTA ANA")).toEqual(["essential education"]);
    expect(of("RECIBO AYUNTAMIENTO DE MADRID IBI")).toEqual(["essential taxes"]);
    expect(of("COMPRA RESTAURANTE EL PUERTO")).toEqual(["variable restaurants"]);
    expect(of("COMPRA ZARA ESPANA")).toEqual(["variable shopping"]);
    expect(of("COMPRA RYANAIR")).toEqual(["variable leisure"]);
    expect(of("RECIBO ALGO SIN PISTAS SL")).toEqual(["ask charges"]);
    expect(of("TRANSFERENCIA A PEDRO")).toEqual(["ask transfers"]);
  });

  it("a refund larger than the month's purchases never leaves a negative figure", () => {
    const s = spending([...edges, { date: "2026-07-10", description: "DEVOLUCION COMPRA ZARA", amountCents: 9_000 }]);
    expect(s.variable).toEqual([]);
  });
});
