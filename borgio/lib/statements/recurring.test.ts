import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findBills, type FoundBill } from "./recurring";
import type { Movement } from "./types";

const sixMonths = JSON.parse(readFileSync("test/statements/six-months.json", "utf8")) as Movement[];
/** Charges on these days, all of `cents` or one amount each. */
const charges = (description: string, cents: number | number[], ...dates: string[]): Movement[] => dates.map((date, i) => ({ date, description, amountCents: -(Array.isArray(cents) ? cents[i] : cents) }));
const monthly = (description: string, cents: number | number[], day = 5, months = [7, 8, 9, 10, 11, 12]) => charges(description, cents, ...months.map((m) => `2026-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`));
/** So that the statement ends on 20 December. */
const end: Movement = { date: "2026-12-20", description: "NOMINA", amountCents: 200_000 };
const find = (...m: Movement[][]) => findBills([...m.flat(), end]).bills;
const short = (b: FoundBill) => [b.name ?? b.label, b.category, b.amountCents, b.frequency, b.every, b.sure ? "sure" : "look"];

describe("the bills in the six sample months", () => {
  const found = findBills(sixMonths);

  it("finds each one, for the right money and pace, and nothing else", () => {
    // In the statement on purpose, and not bills: a gym cancelled in September, a monthly Bizum, savings,
    // the credit card's total, cash, a supermarket, a café twice a month, loose purchases and a refund.
    expect(found.bills.map(short)).toEqual([
      ["loan", "loan", 18_000, "monthly", 1, "sure"],
      ["Vodafone", "telecom", 4_500, "monthly", 1, "sure"],
      ["Iberdrola", "utilities", 4_300, "monthly", 2, "sure"], // (84,10 + 97,30 + 76,60) / 3 = 86 € every two months
      ["Estudio Pilates La Latina", "gym", 3_500, "monthly", 1, "sure"],
      ["Netflix", "streaming", 1_799, "monthly", 1, "sure"],
      ["Spotify", "music", 1_199, "monthly", 1, "sure"], // the new price
      ["Amazon Prime", "shopping", 499, "monthly", 1, "sure"],
      ["fee", "other", 400, "monthly", 3, "sure"], // 12 € every three months
      ["transfer", "other", 95_000, "monthly", 1, "look"],
      ["Mapfre", "insurance", 41_250, "yearly", 12, "look"], // seen once
    ]);
    expect([found.from, found.to, found.days]).toEqual(["2026-06-22", "2026-12-19", 181]);
  });

  it("says what each charge was when it's shared out by month", () => {
    const light = found.bills.find((b) => b.name === "Iberdrola")!;
    expect(light).toMatchObject({ chargeCents: 8_600, average: true, times: 3, last: "2026-11-10", essential: true });
    expect(found.bills.find((b) => b.label === "fee")).toMatchObject({ chargeCents: 1_200, average: false });
  });

  it("never gives a person's name", () => {
    expect(JSON.stringify(found)).not.toMatch(/JOSE|GARCIA|LOPEZ|MARIA|PEREZ|RUIZ/i);
  });
});

describe("what counts as a bill", () => {
  it("a new price is the price; amounts that come and go are an average", () => {
    expect(find(monthly("NETFLIX.COM", [1299, 1299, 1299, 1299, 1299, 1399]))[0]).toMatchObject({ amountCents: 1_399, average: false });
    expect(find(monthly("RECIBO NATURGY", [5000, 6000, 4000, 7000, 3000, 5000]))[0]).toMatchObject({ amountCents: 5_000, average: true });
  });

  it("weekends and one missing month don't break the pace; a stopped bill is left out", () => {
    expect(find(charges("RECIBO DIGI SPAIN TELECOM", 2_000, "2026-06-05", "2026-07-07", "2026-08-05", "2026-10-05", "2026-11-05", "2026-12-07"))).toHaveLength(1);
    expect(find(monthly("BASIC-FIT", 2_999, 3, [5, 6, 7, 8]))).toEqual([]);
    expect(find(charges("RECIBO MAPFRE", 40_000, "2025-01-10", "2026-01-10"))[0]).toMatchObject({ frequency: "yearly", amountCents: 40_000, sure: true });
  });

  it("two charges are enough for a company we know, and three for one we don't", () => {
    expect(find(monthly("NETFLIX.COM", 1_299, 5, [11, 12]))).toHaveLength(1);
    expect(find(monthly("ESTUDIO CERAMICA", 3_000, 5, [11, 12]))).toEqual([]);
    expect(find(monthly("ESTUDIO CERAMICA", 3_000, 5, [10, 11, 12])).map(short)).toEqual([["Estudio Ceramica", "other", 3_000, "monthly", 1, "sure"]]);
  });

  it("a shop someone goes to every month isn't a bill", () => {
    expect(find(monthly("COMPRA TARJ. 1234 MERCADONA", [6100, 7200, 5800, 9300, 4100, 6600]))).toEqual([]);
    expect(find(charges("CAFETERIA SOL", 320, ...["07", "08", "09", "10", "11", "12"].flatMap((m) => [`2026-${m}-04`, `2026-${m}-13`])))).toEqual([]);
  });

  it("two receipts for nearly the same don't make a subscription", () => {
    expect(find(...[4, 12, 21].map((day, k) => monthly("COMPRA LIBRERIA CERVANTES", [2100, 2110, 2095, 2120, 2105, 2099].map((c) => c + k * 900), day)))).toEqual([]);
  });

  it("finds a subscription among the purchases in the same shop", () => {
    const shop = [...monthly("PAYPAL *STEAM GAMES", 999, 8), ...charges("PAYPAL *STEAM GAMES", [5_999, 1_450, 2_375], "2026-07-19", "2026-09-02", "2026-11-23")];
    expect(find(shop).map(short)).toEqual([["Paypal Steam Games", "other", 999, "monthly", 1, "sure"]]);
  });

  it("two loans are two bills", () => {
    expect(find(monthly("CUOTA PRESTAMO 111", 18_000, 5), monthly("CUOTA PRESTAMO 222", 42_000, 20, [7, 8, 9, 10, 11])).map((b) => b.amountCents)).toEqual([42_000, 18_000]);
  });

  it("people aren't companies, however the bank writes it", () => {
    for (const who of ["JUAN GARCIA PEREZ", "GARCIA PEREZ, JUAN", "MARIA DEL CARMEN RUIZ"]) {
      const [b] = find(monthly(`RECIBO ${who}`, 60_000));
      expect(b, who).toMatchObject({ name: null, label: "debit", amountCents: 60_000 });
    }
    expect(find(monthly("RECIBO TALLERES JUAN GARCIA SL", 60_000))[0].name).toBe("Talleres Juan Garcia");
    expect(find(monthly("RECIBO COMUNIDAD DE PROPIETARIOS SAN JOSE 4", 7_500))[0]).toMatchObject({ name: null, label: "community", essential: true });
  });

  it("money to oneself, to friends or in cash isn't a bill", () => {
    for (const text of ["TRASPASO A CUENTA AHORRO", "BIZUM ENVIADO A PEPE", "REINTEGRO CAJERO", "RECIBO TARJETA DE CREDITO", "TRANSFERENCIA ENTRE MIS CUENTAS"]) expect(find(monthly(text, 10_000)), text).toEqual([]);
  });

  it("nobody proposes cancelling what people can't cancel, and memberships stay cancellable", () => {
    const essential = (text: string) => find(monthly(text, 2_000))[0].essential;
    expect(["RECIBO SANITAS SA", "RECIBO VODAFONE", "CUOTA PRESTAMO 1", "RENFE ABONO", "CUOTA AUTONOMOS TGSS"].map(essential)).toEqual([true, true, true, true, true]);
    expect(["UBER ONE", "NETFLIX.COM", "GLOVO PRIME"].map(essential)).toEqual([false, false, false]);
  });

  it("knows what's already on the list, by name or by kind and amount", () => {
    const known = [
      { name: "Netflix", category: "streaming", amountCents: 1_299, frequency: "monthly" as const },
      { name: "Fibra + móvil", category: "telecom", amountCents: 4_550, frequency: "monthly" as const },
      { name: "Seguro del coche", category: "insurance", amountCents: 41_250, frequency: "yearly" as const },
    ];
    expect(findBills(sixMonths, known).bills.filter((b) => b.already).map((b) => b.name)).toEqual(["Vodafone", "Netflix", "Mapfre"]);
  });

  it("copes with a statement of one day, or with only income", () => {
    expect(findBills([{ date: "2026-12-01", description: "NETFLIX", amountCents: -1_299 }])).toMatchObject({ bills: [], days: 1 });
    expect(findBills([end]).bills).toEqual([]);
  });
});
