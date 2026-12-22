import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findBills } from "./recurring";
import { spendingIn, totals, withBills, type Said, type Spending, type Use } from "./spending";
import type { Movement } from "./types";

const sixMonths = JSON.parse(readFileSync("test/statements/six-months.json", "utf8")) as Movement[];
const spending = (m: Movement[], said: Said = {}) => withBills(spendingIn(m, findBills(m)), said);
const on = (description: string, cents: number, ...dates: string[]): Movement[] => dates.map((date) => ({ date, description, amountCents: cents }));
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
    expect(s.income).toMatchObject({ cents: 265_000, state: "steady", extraIn: null });
  });

  it("asks about what it can't place, and says what it leaves out", () => {
    expect(s.unplaced.map((u) => [u.key, u.cents])).toEqual([
      ["transfer_repeat", 95_000], // the rent
      ["credit_card", 19_066], // (220,10 + 189,45 + 301,20 + 99,50 + 143,05) / 5
      ["cash", 5_000],
      ["bizum", 2_000],
    ]);
    expect(lines(s.leftOut)).toEqual({ own_transfers: 30_000, loans: 18_000, stopped: 2_999 }); // the gym cancelled in September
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
  /** Pay on these days, and a statement of whole months from `from` to `to`. */
  const pay = (from: string, to: string, ...payments: [string, number, string?][]) =>
    spending([...on("COMPRA MERCADONA", -100, from, to), ...payments.map(([date, cents, text]): Movement => ({ date, description: text ?? "NOMINA EMPRESA SL", amountCents: cents }))]).income;

  it("shares extra pay over twelve months when there's a whole year, as the Passport asks", () => {
    const year = Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2025, 9 + i, 28)).toISOString().slice(0, 10)).map((date): [string, number] => [date, ["06", "12"].includes(date.slice(5, 7)) ? 400_000 : 200_000]);
    expect(pay("2025-10-01", "2026-11-30", ...year)).toMatchObject({ cents: Math.round((10 * 200_000 + 2 * 400_000) / 12), extraIn: null, state: "steady" });
  });

  it("with less than a year, takes the usual month and works out what the extra pay adds", () => {
    const with40More = [200_000, 200_000, 200_000, 280_000, 200_000];
    expect(spending([...edges, ...each("NOMINA EMPRESA SL", with40More, 28)]).income).toMatchObject({ cents: 200_000, extraIn: "2026-10", extraCents: Math.round(80_000 / 12) });
    // A little more isn't extra pay.
    expect(spending([...edges, ...each("NOMINA EMPRESA SL", [200_000, 200_000, 200_000, 220_000, 200_000], 28)]).income).toMatchObject({ cents: 200_000, extraIn: null, extraCents: 0 });
    // In the first month, or the last.
    expect(pay("2026-06-01", "2026-08-31", ["2026-06-28", 300_000], ["2026-07-28", 150_000], ["2026-08-28", 150_000])).toMatchObject({ cents: 150_000, extraIn: "2026-06", state: "steady" });
    expect(pay("2026-10-01", "2026-12-31", ["2026-10-28", 150_000], ["2026-11-28", 150_000], ["2026-12-22", 300_000])).toMatchObject({ cents: 150_000, extraIn: "2026-12", state: "steady" });
  });

  it("a payslip that comes a day early or late still belongs to its month", () => {
    expect(pay("2026-10-01", "2026-12-01", ["2026-10-01", 150_000], ["2026-10-31", 150_000], ["2026-12-01", 150_000])).toMatchObject({ cents: 150_000, state: "steady", extraIn: null });
    expect(pay("2026-08-01", "2026-10-31", ["2026-08-01", 150_000], ["2026-08-31", 150_000], ["2026-10-01", 150_000])).toMatchObject({ cents: 150_000, state: "steady", extraIn: null });
    expect(pay("2026-08-01", "2026-10-31", ["2026-09-01", 150_000], ["2026-09-30", 150_000], ["2026-10-30", 150_000])).toMatchObject({ cents: 150_000, state: "steady", extraIn: null });
    // Paid on the 1st, for the month before.
    expect(pay("2026-09-15", "2026-12-02", ["2026-10-01", 150_000], ["2026-11-02", 150_000], ["2026-12-01", 150_000])).toMatchObject({ cents: 150_000, state: "steady" });
  });

  it("says so when pay has stopped, instead of giving the old one", () => {
    const until = (months: string[]) => months.map((m): [string, number] => [`2026-${m}-28`, 180_000]);
    expect(pay("2026-07-01", "2026-11-30", ...until(["07", "08", "09"]))).toMatchObject({ cents: null, state: "stopped", since: "2026-10" });
    // Extra pay with the last payslip isn't next month's.
    expect(pay("2026-08-01", "2026-10-31", ...until(["08", "09"]), ["2026-09-28", 180_000])).toMatchObject({ cents: null, state: "stopped", since: "2026-10" });
  });

  it("a new job, a rise or a benefit is what they're paid now, for them to confirm", () => {
    const m = (cents: number[], text?: string) => cents.map((c, i): [string, number, string?] => [`2026-${String(7 + i).padStart(2, "0")}-28`, c, text]);
    expect(pay("2026-07-01", "2026-11-30", ...m([180_000, 180_000, 180_000, 100_000, 100_000]))).toMatchObject({ cents: 100_000, state: "changed", since: "2026-10" });
    expect(pay("2026-07-01", "2026-11-30", ...m([150_000, 150_000, 150_000, 220_000, 220_000]))).toMatchObject({ cents: 220_000, state: "changed", since: "2026-10", extraIn: null });
    expect(pay("2026-07-01", "2026-11-30", ...m([180_000, 180_000, 180_000, 180_000, 90_000]))).toMatchObject({ cents: 90_000, state: "changed", since: "2026-11" });
    // Pay that goes up and down every month hasn't changed.
    expect(pay("2026-07-01", "2026-11-30", ...m([150_000, 190_000, 170_000, 200_000, 160_000]))).toMatchObject({ cents: 170_000, state: "steady" });
  });

  it.each([
    // What each month brought, what they're paid now, and whether it can be ticked.
    [[2_000, 2_000, 2_000, 1_500, 1_500, 1_500], 1_500, "changed"],
    [[1_500, 1_500, 1_500, 2_000, 2_000, 2_000], 2_000, "changed"],
    [[2_000, 2_000, 2_000, 2_000, 2_000, 2_000, 1_500, 1_500, 1_500, 1_500, 1_500, 1_500], 1_500, "changed"],
    [[1_800, 900, 1_800], 1_800, "steady"], // sick pay
    [[1_800, 1_800, 1_800, 1_100, 1_800], 1_800, "steady"],
    [[1_800, 1_100, 1_100, 1_800, 1_800], 1_800, "steady"],
    [[1_500, 0, 1_500], 1_500, "steady"], // unpaid leave
    [[1_800, 900], 900, "changed"], // two months can't settle it
    [[900, 1_800], 1_800, "changed"],
    [[1_800, 1_850], 1_825, "steady"],
  ] as const)("%j is %d, %s", (euros, now, state) => {
    const payments = euros.flatMap((e, i): [string, number][] => (e ? [[`2026-${String(i + 1).padStart(2, "0")}-28`, e * 100]] : []));
    const end = new Date(Date.UTC(2026, euros.length, 0)).toISOString().slice(0, 10);
    expect(pay("2026-01-01", end, ...payments)).toMatchObject({ cents: now * 100, state, extraIn: null, extraCents: 0 });
  });

  it("a corrected payslip counts once", () => {
    const months = ["07", "08", "09", "10", "11"].map((m): [string, number] => [`2026-${m}-28`, 150_000]);
    const fixed = pay("2026-07-01", "2026-11-30", ...months, ["2026-11-29", -150_000, "ANULACION NOMINA EMPRESA SL"], ["2026-11-30", 160_000]);
    expect(fixed).toMatchObject({ cents: 150_000, state: "steady", extraIn: null });
    const s = spending([...edges, ...months.map(([date, cents]): Movement => ({ date, description: "NOMINA EMPRESA SL", amountCents: cents })), ...on("ANULACION NOMINA EMPRESA SL", -150_000, "2026-08-29"), ...on("NOMINA EMPRESA SL", 150_000, "2026-08-30")]);
    expect([s.income.cents, s.income.extraIn, s.unplaced]).toEqual([150_000, null, []]);
  });

  it("each payer has their own payday", () => {
    const ana = (dates: string[]) => dates.map((d): [string, number, string] => [`2026-${d}`, 120_000, "NOMINA TALLERES NORTE SL"]);
    const luis = (dates: string[]) => dates.map((d): [string, number, string] => [`2026-${d}`, 180_000, "NOMINA ACADEMIA SUR SL"]);
    // One of the two is paid a day late the last month.
    expect(pay("2026-09-01", "2026-12-02", ...ana(["09-25", "10-26", "11-25"]), ...luis(["09-30", "10-30", "12-01"]))).toMatchObject({ cents: 300_000, state: "steady" });
    // One is paid on the 1st and started in September; the other, on the last day.
    const others = ["08-31", "09-30", "10-30", "11-30"];
    expect(pay("2026-08-01", "2026-11-30", ...luis(others), ...ana(["09-01", "10-01", "11-02"]))).toMatchObject({ cents: 300_000, state: "changed", since: "2026-09" });
    const named = [["2026-09-01", "SEPTIEMBRE"], ["2026-10-01", "OCTUBRE"], ["2026-11-02", "NOVIEMBRE"]].map(([d, n]): [string, number, string] => [d, 120_000, `NOMINA ${n} TALLERES NORTE SL`]);
    expect(pay("2026-08-01", "2026-11-30", ...luis(others), ...named)).toMatchObject({ cents: 300_000, state: "changed", since: "2026-09" });
    // Half on the 15th and half on the 30th.
    const half = (...dates: string[]) => dates.map((d): [string, number] => [`2026-${d}`, 75_000]);
    expect(pay("2026-09-01", "2026-12-02", ...half("09-15", "09-30", "10-15", "10-30", "11-15", "12-01"))).toMatchObject({ cents: 150_000, state: "steady" });
    // Someone paid on the 1st, with an extra in October, doesn't get two in November.
    expect(pay("2026-09-01", "2026-12-02", ["2026-09-01", 150_000], ["2026-10-01", 150_000], ["2026-10-15", 150_000], ["2026-11-02", 150_000], ["2026-12-01", 150_000])).toMatchObject({ cents: 150_000, state: "steady", extraIn: "2026-10" });
    // June's pay on 1 July isn't extra pay.
    expect(pay("2026-07-01", "2026-10-31", ["2026-07-01", 150_000], ["2026-07-31", 150_000], ["2026-08-31", 150_000], ["2026-09-30", 150_000], ["2026-10-30", 150_000])).toMatchObject({ cents: 150_000, state: "steady", extraIn: null });
  });

  it("doesn't say pay has stopped or gone down when the file ends before payday", () => {
    expect(pay("2026-08-01", "2026-11-29", ["2026-08-31", 150_000], ["2026-09-30", 150_000], ["2026-10-30", 150_000])).toMatchObject({ cents: 150_000, state: "steady" });
    expect(pay("2026-09-01", "2026-11-29", ...["09-15", "09-30", "10-15", "10-30", "11-15"].map((d): [string, number] => [`2026-${d}`, 75_000]))).toMatchObject({ cents: 150_000, state: "steady" });
    // But if the month is over, it has.
    expect(pay("2026-08-01", "2026-11-30", ["2026-08-28", 150_000], ["2026-09-28", 150_000], ["2026-10-28", 150_000])).toMatchObject({ cents: null, state: "stopped", since: "2026-11" });
  });

  it("a last month whose payday has passed counts, even if the file ends a day early", () => {
    const on25 = (months: string[], cents: number, text?: string) => months.map((m): [string, number, string?] => [`2026-${m}-25`, cents, text]);
    expect(pay("2026-07-01", "2026-11-29", ...on25(["07", "08", "09", "10"], 180_000))).toMatchObject({ cents: null, state: "stopped", since: "2026-11" });
    // One of two people has lost the job.
    expect(pay("2026-07-01", "2026-11-29", ...on25(["07", "08", "09", "10", "11"], 120_000, "NOMINA TALLERES NORTE SL"), ...on25(["07", "08", "09", "10"], 180_000, "NOMINA ACADEMIA SUR SL"))).toMatchObject({ cents: 120_000, state: "changed", since: "2026-11" });
  });

  it("what comes after a month without pay is what they're paid now", () => {
    expect(pay("2026-08-01", "2026-12-15", ["2026-08-28", 180_000], ["2026-09-28", 180_000], ["2026-10-28", 180_000], ["2026-12-10", 100_000, "PRESTACION SEPE"])).toMatchObject({ cents: 100_000, state: "changed", since: "2026-12" });
    // The same pay, only late.
    expect(pay("2026-08-01", "2026-12-15", ["2026-08-28", 180_000], ["2026-09-28", 180_000], ["2026-10-28", 180_000], ["2026-12-10", 180_000])).toMatchObject({ cents: 180_000, state: "steady" });
  });

  it("with as many paydays at the start as at the end, no month gets two", () => {
    expect(pay("2026-10-01", "2026-11-29", ["2026-10-01", 150_000], ["2026-10-31", 150_000])).toMatchObject({ cents: 150_000, state: "steady" });
    expect(pay("2026-07-01", "2026-10-31", ["2026-07-31", 150_000], ["2026-09-01", 150_000], ["2026-09-30", 150_000], ["2026-11-02", 150_000])).toMatchObject({ cents: 150_000, state: "steady", extraIn: null });
  });

  it("the month's name in the text doesn't make another payer", () => {
    const names = ["JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE"];
    expect(pay("2026-07-01", "2026-10-31", ...names.map((n, i): [string, number, string] => [["2026-07-31", "2026-08-31", "2026-10-01", "2026-10-30"][i], 150_000, `NOMINA ${n} EMPRESA SL`]))).toMatchObject({ cents: 150_000, state: "steady", extraIn: null });
  });

  it("a first job isn't shared over the months before it", () => {
    expect(pay("2026-01-01", "2026-12-31", ...["08", "09", "10", "11", "12"].map((m): [string, number] => [`2026-${m}-28`, 200_000]))).toMatchObject({ cents: 200_000, state: "steady" });
  });

  it("two salaries, pensions and benefits count; a friend's Bizum or a transfer is only asked about", () => {
    expect(spending([...edges, ...each("NOMINA A SL", 100_000), ...each("NOMINA B SL", 50_000, 28)]).income.cents).toBe(150_000);
    expect(spending([...edges, ...each("ABONO PENSION SEGURIDAD SOCIAL", 120_000)]).income.cents).toBe(120_000);
    const s = spending([...edges, ...each("TRANSFERENCIA DE CLIENTE SL", 90_000), ...each("BIZUM DE ANA", 1_000)]);
    expect(s.income).toMatchObject({ cents: null, state: "none", otherCents: 91_000 });
  });

  it("isn't own money, a Bizum, cash, a loan, or someone's invoices", () => {
    for (const text of ["RESCATE PLAN DE PENSIONES", "TRASPASO NOMINA", "PRESTAMO CONCEDIDO"]) expect(spending([...edges, ...each(text, 100_000)]).income, text).toMatchObject({ cents: null, otherCents: 0 });
    for (const text of ["BIZUM DE ANA CONCEPTO NOMINA CANGURO", "INGRESO EFECTIVO NOMINA", "TRANSFERENCIA CLIENTE PRESTACION DE SERVICIOS", "PRESTACION SERVICIOS JULIO"]) expect(spending([...edges, ...each(text, 100_000)]).income, text).toMatchObject({ cents: null, otherCents: 100_000 });
  });
});

describe("money back", () => {
  it("takes off what was bought in that shop, even in another month", () => {
    const s = spending([...edges, ...on("COMPRA ZARA GRAN VIA", -9_000, "2026-08-20"), ...on("COMPRA ZARA GRAN VIA", -5_000, "2026-09-02"), ...on("DEVOLUCION COMPRA ZARA GRAN VIA", 9_000, "2026-09-10"), ...on("ABONO ZARA ONLINE", 2_000, "2026-10-10")]);
    expect(lines(s.variable)).toEqual({ shopping: 600 }); // (90 + 50 − 90 − 20) / 5
    expect([s.income.otherCents, s.income.single]).toEqual([0, null]);
    // Bought before the first whole month: neither spending nor income.
    const before = spending([{ date: "2026-06-29", description: "COMPRA ZARA", amountCents: -9_000 }, ...edges, ...on("DEVOLUCION COMPRA ZARA", 9_000, "2026-07-03"), ...each("COMPRA LIDL", -1_000)]);
    expect([lines(before.variable), before.income.otherCents, before.income.single]).toEqual([{}, 0, null]);
  });

  it("more than was spent isn't money back: the spending stays, and what came once isn't offered as monthly income", () => {
    const of = (income: [string, number], ...m: Movement[]) => spending([...edges, ...m, ...on(income[0], income[1], "2026-09-15")]);
    const pay = of(["ABONO MERCADONA SA", 150_000], ...each("COMPRA MERCADONA", [-6_000, -5_500, -7_000, -6_200, -5_300]));
    expect([lines(pay.essential).groceries, pay.income.otherCents, pay.income.single]).toEqual([6_000, 0, { cents: 150_000, times: 1, month: "2026-09" }]);
    const phone = of(["TELEFONICA DE ESPANA", 250_000], ...each("RECIBO MOVISTAR", -6_500));
    expect([lines(phone.essential).telecom, phone.income.single?.cents]).toEqual([6_500, 250_000]);
    const claim = of(["MAPFRE INDEMNIZACION", 300_000], ...each("RECIBO MAPFRE", -4_000));
    expect([lines(claim.essential).insurance, claim.income.single?.cents]).toEqual([4_000, 300_000]);
    const council = of(["AYUNTAMIENTO DE MADRID", 200_000], ...on("RECIBO AYUNTAMIENTO DE MADRID IBI", -40_000, "2026-10-05"));
    expect([lines(council.essential).taxes, council.income.single?.cents]).toEqual([8_000, 200_000]);
    const sale = of(["WALLAPOP", 60_000], ...each("COMPRA WALLAPOP", [-3_000, -2_000, -4_000, -5_000, -1_000]), ...each("COMPRA ZARA", [-7_000, -6_000, -8_000, -9_000, -5_000], 14));
    expect([lines(sale.variable).shopping, sale.income.single?.cents]).toEqual([10_000, 60_000]);
  });

  it("what comes most months can be added; the rest is only mentioned", () => {
    const s = spending([...edges, ...each("TRANSFERENCIA DE CLIENTE SL", 90_000), ...on("TRANSFERENCIA VENTA COCHE", 1_200_000, "2026-09-10"), ...on("BIZUM DE ANA", 2_000, "2026-08-03", "2026-10-04")]);
    expect(s.income).toMatchObject({ otherCents: 90_000, single: { cents: 1_204_000, times: 3, month: null } });
  });

  it("a large sum from someone who sends a little every month is still a one-off", () => {
    const s = spending([...edges, ...each("TRANSF. A SU FAVOR", 6_000), ...on("TRANSF. A SU FAVOR", 1_200_000, "2026-09-15")]);
    expect(s.income).toMatchObject({ otherCents: 6_000, single: { cents: 1_200_000, times: 1, month: "2026-09" } });
    const parents = spending([...edges, ...each("TRANSFERENCIA DE ANA RUIZ", 10_000), ...on("TRANSFERENCIA DE ANA RUIZ", 1_000_000, "2026-10-15")]);
    expect(parents.income).toMatchObject({ otherCents: 10_000, single: { cents: 1_000_000 } });
    // Work that pays more one month and less another does come every month.
    expect(spending([...edges, ...each("TRANSFERENCIA DE CLIENTE SL", [50_000, 120_000, 80_000, 100_000, 90_000])]).income).toMatchObject({ otherCents: 88_000, single: null });
  });

  it("one refund can give back several purchases, and a few cents more", () => {
    const of = (...m: Movement[]) => {
      const s = spending([...edges, ...m]);
      return [lines(s.variable).shopping ?? lines(s.variable).leisure ?? 0, s.income.otherCents, s.income.single];
    };
    expect(of(...on("COMPRA ZARA", -5_000, "2026-08-10"), ...on("COMPRA ZARA", -6_000, "2026-08-11"), ...on("DEVOLUCION ZARA", 11_000, "2026-08-20"))).toEqual([0, 0, null]);
    expect(of(...on("COMPRA RYANAIR", -30_000, "2026-08-10", "2026-08-11"), ...on("REEMBOLSO RYANAIR", 60_000, "2026-09-20"))).toEqual([0, 0, null]);
    expect(of(...on("COMPRA IKEA", -9_900, "2026-08-10"), ...on("DEVOLUCION IKEA", 9_950, "2026-08-20"))).toEqual([0, 0, null]);
    // Three instalments at once.
    expect(of(...on("COMPRA IKEA", -5_000, "2026-08-10", "2026-09-10", "2026-10-10"), ...on("DEVOLUCION IKEA", 15_000, "2026-10-20"))).toEqual([0, 0, null]);
    // More than they ever spent there: the rest came from somewhere else.
    expect(of(...on("COMPRA IKEA", -5_000, "2026-08-10"), ...on("DEVOLUCION IKEA", 20_000, "2026-08-20"))).toEqual([0, 0, { cents: 15_000, times: 1, month: "2026-08" }]);
    // The purchase it fits, and not a later one.
    expect(of(...on("COMPRA ZARA", -5_000, "2026-08-10"), ...on("COMPRA ZARA", -9_000, "2026-08-11"), ...on("DEVOLUCION ZARA", 5_000, "2026-08-20"), ...on("COMPRA ZARA", -7_000, "2026-09-11"))).toEqual([3_200, 0, null]);
  });

  it("a transfer sent back without a name", () => {
    const s = spending([...edges, ...on("TRANSFERENCIA A ANA RUIZ", -40_000, "2026-08-10"), ...on("DEVOLUCION TRANSFERENCIA", 40_000, "2026-08-12")]);
    expect([s.unplaced, s.income.single]).toEqual([[], null]);
  });

  it("a bill sent back and paid again is one bill", () => {
    const s = spending([...edges, ...each("RECIBO ENDESA", [-5_000, -5_200, -4_900, -5_100, -5_300]), ...on("DEVOLUCION RECIBO ENDESA", 5_200, "2026-08-12")]);
    expect([lines(s.essential).utilities, s.income.otherCents]).toEqual([5_100, 0]);
    // Paid again days later.
    const again = spending([...edges, ...each("RECIBO MOVISTAR", -6_500), ...on("DEVOLUCION RECIBO MOVISTAR", 6_500, "2026-08-12"), ...on("RECIBO MOVISTAR", -6_500, "2026-08-20")]);
    expect([lines(again.essential).telecom, again.income.single]).toEqual([6_500, null]);
  });
});

describe("moving house, and bills that have stopped", () => {
  const until = (text: string, cents: number, months: string[]) => on(text, -cents, ...months.map((m) => `2026-${m}-02`));
  const close = on("COMPRA MERCADONA", -100, "2026-06-30", "2026-11-30");

  it("the new rent is asked about at what it costs now, and the old one is named as gone", () => {
    const s = spending([...close, ...until("TRANSFERENCIA A JUAN PEREZ", 70_000, ["07", "08", "09"]), ...until("TRANSFERENCIA A ANA RUIZ", 90_000, ["10", "11"])]);
    expect(s.unplaced.map((u) => [u.key, u.cents])).toEqual([["transfer_repeat", 90_000]]);
    expect(lines(s.leftOut)).toEqual({ stopped: 70_000 });
  });

  it("a rent that goes up, with one more payment to the landlord", () => {
    const s = spending([...close, ...until("TRANSFERENCIA A JUAN PEREZ", 70_000, ["07", "08", "09"]), ...until("TRANSFERENCIA A JUAN PEREZ", 75_000, ["10", "11"]), ...on("TRANSFERENCIA A JUAN PEREZ", -12_000, "2026-10-20")]);
    expect(s.unplaced.map((u) => [u.key, u.cents])).toEqual([["transfer_repeat", 75_000], ["transfers", 2_400]]);
  });

  it("two transfers of different amounts to someone aren't a rent", () => {
    const s = spending([...close, ...on("TRANSFERENCIA A ANA RUIZ", -5_000, "2026-10-02"), ...on("TRANSFERENCIA A ANA RUIZ", -9_000, "2026-11-02")]);
    expect(s.unplaced.map((u) => [u.key, u.cents])).toEqual([["transfers", 2_800]]);
  });
});

describe("what the user corrected in a bill", () => {
  it("is what counts: how much, what kind, whether it's essential, and its name", () => {
    const bills = findBills(sixMonths).bills;
    const id = (name: string) => bills.find((b) => (b.name ?? b.label) === name)!.id;
    const s = withBills(spendingIn(sixMonths, findBills(sixMonths)), {
      [id("transfer")]: { name: "Mi mitad del alquiler", monthlyCents: 47_500, category: "other", essential: true },
      [id("Vodafone")]: { name: "Vodafone", monthlyCents: 2_000, category: "telecom", essential: true },
      [id("Estudio Pilates")]: { name: "Rehabilitación", monthlyCents: 3_500, category: "gym", essential: true },
      [id("Spotify")]: { name: "Préstamo de música", monthlyCents: 1_199, category: "loan", essential: true },
    });
    expect(s.essential).toContainEqual({ label: "other_bills", name: "Mi mitad del alquiler", cents: 47_500 });
    expect(lines(s.essential)).toMatchObject({ telecom: 2_000, gym: 3_500 });
    expect(lines(s.variable)).not.toHaveProperty("music");
    expect(lines(s.leftOut)).toMatchObject({ loans: 18_000 + 1_199 });
    expect(s.unplaced.map((u) => u.key)).not.toContain("transfer_repeat");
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
    for (const text of ["PAGO A NEKANE OTXOA", "CHEQUE NEKANE OTXOA", "ORDEN DE PAGO NEKANE OTXOA", "NEKANE OTXOA", "RECIBO NEKANE OTXOA"]) expect(near(each(text, [-1_000, -9_000, -400, -7_000, -300])).unplaced.flatMap((u) => u.examples), text).toEqual([]);
    expect(JSON.stringify(near([...on("TRANSFERENCIA NEKANE OTXOA", -5_000, "2026-08-10"), ...on("DEVOLUCION TRANSFERENCIA NEKANE OTXOA", 5_000, "2026-08-12")]))).not.toMatch(/NEKANE/i);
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
    expect(totals(s, {}).pending).toBe(1);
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
    expect(of("CHEQUE 1234")).toEqual(["ask others"]);
    expect(of("RECIBO CARREFOUR PASS")).toEqual(["ask credit_card"]);
    expect(of("SERVICIOS FINANCIEROS CARREFOUR")).toEqual(["ask credit_card"]);
    expect(of("TRANSFERENCIA A PEDRO")).toEqual(["ask transfers"]);
  });

  it("isn't fooled by the name of the place", () => {
    const of = (text: string) => {
      const s = spending([...edges, ...each(text, [-1_100, -2_300, -1_700, -900, -3_100])]);
      return [...s.essential.filter((l) => l.label !== "groceries"), ...s.variable].map((l) => l.label).concat(s.unplaced.map((u) => u.key) as never[]);
    };
    for (const text of ["COMPRA RESTAURANTE LA HACIENDA", "COMPRA CAFETERIA UNIVERSIDAD", "COMPRA BAR HOSPITAL", "COMPRA BAR OCASO", "COMPRA BAR METRO", "COMPRA RODILLA GRAN VIA"]) expect(of(text), text).toEqual(["restaurants"]);
    expect(of("COMPRA CLINICA DE RODILLA")).toEqual(["health"]);
    expect(of("COMPRA HOTEL HACIENDA")).toEqual(["leisure"]);
    expect(of("COMPRA ZARA IBI")).toEqual(["shopping"]);
    expect(of("COMPRA PARKING AYUNTAMIENTO")).toEqual(["transport"]);
    expect(of("COMPRA TARJ. 1234 INSTITUTO DE BELLEZA")).toEqual(["card"]);
    expect(of("COMPRA TARJ. 1234 TIENDA LA HACIENDA")).toEqual(["card"]);
  });

  it("a refund larger than the month's purchases never leaves a negative figure", () => {
    const s = spending([...edges, { date: "2026-07-10", description: "DEVOLUCION COMPRA ZARA", amountCents: 9_000 }]);
    expect(s.variable).toEqual([]);
  });
});
