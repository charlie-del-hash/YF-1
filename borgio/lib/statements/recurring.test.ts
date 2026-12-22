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
      ["Estudio Pilates", "gym", 3_500, "monthly", 1, "sure"],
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
    // Two rises in a year: today's price.
    expect(find(monthly("NETFLIX.COM", [1299, 1299, 1399, 1399, 1499, 1499]))[0]).toMatchObject({ amountCents: 1_499, average: false });
  });

  it("weekends and one missing month don't break the pace; a stopped bill is left out", () => {
    expect(find(charges("RECIBO DIGI SPAIN TELECOM", 2_000, "2026-06-05", "2026-07-07", "2026-08-05", "2026-10-05", "2026-11-05", "2026-12-07"))).toHaveLength(1);
    expect(find(monthly("BASIC-FIT", 2_999, 3, [5, 6, 7, 8]))).toEqual([]);
    expect(find(charges("RECIBO MAPFRE", 40_000, "2025-01-10", "2026-01-10"))[0]).toMatchObject({ frequency: "yearly", amountCents: 40_000, sure: true });
  });

  it("two charges are enough for a company we know if they're the same, and three for one we don't", () => {
    expect(find(monthly("NETFLIX.COM", 1_299, 5, [11, 12])).map(short)).toEqual([["Netflix", "streaming", 1_299, "monthly", 1, "sure"]]);
    // Different amounts, twice: maybe.
    expect(find(monthly("RECIBO NATURGY", [5_000, 6_200], 5, [11, 12]))[0]).toMatchObject({ name: "Naturgy", sure: false });
    expect(find(monthly("COMPRA ESTUDIO CERAMICA", 3_000, 5, [11, 12]))).toEqual([]);
    expect(find(monthly("COMPRA ESTUDIO CERAMICA", 3_000, 5, [10, 11, 12])).map(short)).toEqual([["Estudio", "other", 3_000, "monthly", 1, "sure"]]);
  });

  it("nobody has a train or a PayPal bill for buying twice, a month apart", () => {
    for (const shop of ["COMPRA RENFE VIAJEROS", "PAYPAL *COMPRA", "RECIBO PAYPAL EUROPE", "KLARNA BANK AB", "COMPRA MICROSOFT STORE", "APPLE.COM/BILL"]) {
      expect(find(charges(shop, [6_180, 6_180], "2026-10-20", "2026-11-20")), shop).toEqual([]);
      expect(find(monthly(shop, [2_100, 6_180, 900, 4_400, 3_050, 1_200])), shop).toEqual([]);
    }
    expect(find(monthly("APPLE.COM/BILL", 299))[0]).toMatchObject({ name: "Apple", sure: true });
  });

  it("two insurances with the same company are two yearly bills, not one every two months", () => {
    expect(find(charges("RECIBO MAPFRE ESPANA", [41_200, 25_000], "2026-09-10", "2026-11-10")).map(short)).toEqual([
      ["Mapfre", "insurance", 41_200, "yearly", 12, "look"],
      ["Mapfre", "insurance", 25_000, "yearly", 12, "look"],
    ]);
    // Something else for a lot of money, once, isn't a yearly bill.
    expect(find(charges("RECIBO VODAFONE", 41_200, "2026-09-10"))).toEqual([]);
    expect(find(charges("RECIBO MAPFRE", 4_000, "2026-09-10"))).toEqual([]);
  });

  it("light and gas from the same company add up; every six months is a pace too", () => {
    const naturgy = [...monthly("RECIBO NATURGY LUZ", [5_000, 5_100, 4_900, 5_200, 5_300, 5_100], 6), ...monthly("RECIBO NATURGY GAS", [2_000, 2_100, 1_900, 2_600, 3_400, 3_900], 19)];
    expect(find(naturgy)[0]).toMatchObject({ name: "Naturgy", every: 1, average: true, sure: true });
    expect(find(charges("RECIBO LINEA DIRECTA", 18_000, "2025-12-20", "2026-06-18", "2026-12-19"))[0]).toMatchObject({ every: 6, amountCents: 3_000, frequency: "monthly", sure: true });
  });

  it("something bought once from the phone or light company doesn't raise the bill", () => {
    const extra = (text: string, cents: number) => charges(text, cents, "2026-12-08");
    expect(find(monthly("RECIBO MOVISTAR", 6_500, 4), extra("COMPRA TIENDA MOVISTAR", 12_000)).map((b) => b.amountCents)).toEqual([6_500]);
    expect(find(monthly("MOVISTAR", 6_500, 4), extra("MOVISTAR ARENA", 9_000)).map((b) => b.amountCents)).toEqual([6_500]);
    expect(find(monthly("RECIBO VODAFONE", 4_500, 4), extra("RECIBO VODAFONE", 8_500)).map((b) => b.amountCents)).toEqual([4_500]);
    // The same when the amount changes every month.
    expect(find(monthly("RECIBO ENDESA", [5_000, 5_300, 4_800, 5_100, 5_600, 5_400], 4), extra("RECIBO ENDESA", 15_000))[0]).toMatchObject({ amountCents: 5_200, average: true });
  });

  it("light every month and gas every two months, whatever the day", () => {
    const both = [...monthly("RECIBO NATURGY LUZ", [5_000, 5_100, 4_900, 5_000, 5_100, 4_900], 3), ...charges("RECIBO NATURGY GAS", [6_000, 6_200, 6_400], "2026-08-20", "2026-10-20", "2026-12-20")];
    // 50 € a month and 62 € every two.
    expect(find(both)).toMatchObject([{ name: "Naturgy", every: 1, amountCents: 8_100, sure: true }]);
  });

  it("subscriptions with a plan aren't investments, and a company's name alone is enough", () => {
    expect(find(monthly("SUSCRIPCION NETFLIX PLAN ESTANDAR", 1_399))[0]).toMatchObject({ name: "Netflix", sure: true });
    for (const [text, name] of [["DIGI", "Digi"], ["ORANGE ESPAÑA", "Orange"], ["O2", "O2"], ["AXA", "AXA"]]) expect(find(monthly(text, 2_500))[0], text).toMatchObject({ name, sure: true });
  });

  it("petrol, bars and kiosks aren't the companies they're called like", () => {
    const petrol = [5_167, 4_800, 5_510, 5_200, 4_950, 5_375];
    for (const text of ["REPSOL ALCALA", "REPSOL", "COMPRA REPSOL", "BAR ORANGE", "BAR OCASO", "COMPRA BAR OCASO", "ZURICH CAFE", "CAFE O2", "PELAYO GARCIA", "BAZAR EL MUNDO", "RESTAURANTE EL MUNDO", "KIOSCO EL PAIS"]) expect(find(monthly(text, petrol)), text).toEqual([]);
    expect(find(monthly("SUSCRIPCION EL PAIS DIGITAL", 1_200))[0]).toMatchObject({ name: "El País", sure: true });
    expect(find(monthly("RECIBO EL MUNDO", 1_200))[0]).toMatchObject({ name: "El Mundo", sure: true });
  });

  it("a small fixed charge doesn't hide the bill that varies", () => {
    const amounts = (...m: Movement[][]) => find(...m).map((b) => [b.name, b.amountCents, b.sure]);
    expect(amounts(monthly("RECIBO ENDESA", [5_800, 7_200, 6_500, 6_100, 6_900, 7_000], 4), monthly("RECIBO ENDESA", 795, 15))).toEqual([["Endesa", 6_583, true], ["Endesa", 795, true]]);
    expect(amounts(monthly("RECIBO VODAFONE", [4_100, 4_500, 4_300, 4_200, 4_400, 4_250], 4), monthly("RECIBO VODAFONE", 1_500, 15))).toEqual([["Vodafone", 4_292, true], ["Vodafone", 1_500, true]]);
  });

  it("two lines with the same phone company, before and after a price rise", () => {
    const amounts = (...m: Movement[][]) => find(...m).map((b) => [b.amountCents, b.sure]);
    expect(amounts(monthly("RECIBO VODAFONE", 4_000, 5), monthly("RECIBO VODAFONE", 1_500, 20))).toEqual([[4_000, true], [1_500, true]]);
    expect(amounts(monthly("RECIBO VODAFONE", [4_500, 4_500, 4_500, 4_500, 4_750, 4_750], 5), monthly("RECIBO VODAFONE", [1_500, 1_500, 1_500, 1_500, 1_600, 1_600], 20))).toEqual([[6_350, true]]);
    // A single charge at the new price: it's the price once the old one hasn't come for a month and a half.
    const december: Movement[] = [...monthly("RECIBO VODAFONE", [4_500, 4_500, 4_500, 4_500, 4_500, 4_750], 5), ...monthly("RECIBO VODAFONE", 1_500, 20)];
    expect(amounts(december)).toEqual([[4_500, true], [1_500, true]]);
    expect(amounts(december, [{ date: "2026-12-28", description: "NOMINA", amountCents: 200_000 }])).toEqual([[4_750, true], [1_500, true]]);
  });

  it("a fixed light bill that went up, with gas that varies; and water every two months with one odd bill", () => {
    // 60 € four months and 66 € two, plus gas: (240 + 132 + 181) / 6 = 92,17 €.
    expect(find(monthly("RECIBO ENDESA", [6_000, 6_000, 6_000, 6_000, 6_600, 6_600], 5), monthly("RECIBO ENDESA", [2_800, 2_900, 3_000, 3_050, 3_150, 3_200], 19))[0]).toMatchObject({ amountCents: 9_217, average: true });
    expect(find(charges("RECIBO CANAL DE ISABEL II", 3_000, "2026-08-05", "2026-10-05", "2026-12-05"), charges("RECIBO CANAL DE ISABEL II", 9_000, "2026-09-18"))[0]).toMatchObject({ every: 2, amountCents: 1_500 });
  });

  it("no mix of charges makes it fail, or gives a bill that makes no sense", () => {
    // Always the same "random" statements, so a failure can be repeated.
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    const texts = ["RECIBO VODAFONE", "RECIBO ENDESA", "RECIBO MAPFRE", "CUOTA PRESTAMO 1", "NETFLIX.COM", "COMPRA RENFE", "RECIBO CANAL DE ISABEL II", "TRANSFERENCIA A ANA", "COMPRA TARJ. 1234 KIWOKO", "RECIBO COLEGIO", "COMISION", "", "123"];
    const prices = [795, 1_500, 4_000, 4_500, 4_750, 12_000];
    for (let i = 0; i < 4_000; i++) {
      const some = [texts[random(texts.length)], texts[random(texts.length)]];
      const statement = Array.from({ length: random(26) }, (): Movement => ({ date: new Date(Date.UTC(2026, random(12), 1 + random(28))).toISOString().slice(0, 10), description: some[random(2)], amountCents: random(12) ? -(prices[random(prices.length)] + (random(3) ? 0 : random(900))) : 10_000 }));
      for (const b of findBills(statement, [{ name: "Luz", category: "utilities", amountCents: 4_000, frequency: "monthly" }]).bills) {
        const spent = statement.reduce((sum, m) => sum + Math.max(0, -m.amountCents), 0);
        expect(b.times, JSON.stringify(statement)).toBeGreaterThan(0);
        expect(b.amountCents, JSON.stringify(statement)).toBeGreaterThan(0);
        expect(b.amountCents, JSON.stringify(statement)).toBeLessThanOrEqual(spent);
      }
    }
  });

  it("light every month and gas in some of them still adds up", () => {
    const months = ["02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
    const light = months.map((m, i): Movement => ({ date: `2026-${m}-03`, description: "RECIBO NATURGY LUZ", amountCents: -(5_000 + (i % 3) * 100) }));
    const gas = ["03", "05", "07", "09", "11"].map((m): Movement => ({ date: `2026-${m}-20`, description: "RECIBO NATURGY GAS", amountCents: -6_000 - Number(m) }));
    expect(find(light, gas)[0]).toMatchObject({ name: "Naturgy", every: 1, average: true });
  });

  it("a gestoría for the self-employed isn't Social Security", () => {
    expect(find(monthly("RECIBO GESTORIA AUTONOMOS SL", 6_000))[0]).toMatchObject({ name: "Gestoria Autonomos", label: null });
    expect(find(monthly("RECIBO SEGURO AUTONOMOS", 3_000))[0]).toMatchObject({ name: "Seguro", label: null });
    expect(find(monthly("CUOTA AUTONOMOS", 30_000))[0]).toMatchObject({ label: "social_security" });
  });

  it("a long summer break doesn't end a bill, and charges that jump about aren't one", () => {
    expect(find(charges("RECIBO COMEDOR COLEGIO SANTA ANA", 9_000, "2026-03-05", "2026-04-05", "2026-05-05", "2026-06-05", "2026-10-05", "2026-11-05", "2026-12-05"))).toHaveLength(1);
    expect(find(charges("RECIBO DIGI SPAIN", 2_000, "2026-08-05", "2026-10-05", "2026-11-05", "2026-12-05"))).toEqual([]);
    expect(find(monthly("RECIBO EMPRESA DE AGUAS", [1_000, 9_000, 1_500, 8_000, 1_200, 9_500]))).toEqual([]);
  });

  it("a shop someone goes to every month isn't a bill", () => {
    expect(find(monthly("COMPRA TARJ. 1234 MERCADONA", [6100, 7200, 5800, 9300, 4100, 6600]))).toEqual([]);
    expect(find(charges("CAFETERIA SOL", 320, ...["07", "08", "09", "10", "11", "12"].flatMap((m) => [`2026-${m}-04`, `2026-${m}-13`])))).toEqual([]);
  });

  it("a chemist's or a restaurant isn't ticked for going every month, and a school is essential", () => {
    expect(find(monthly("COMPRA TARJ. 1234 FARMACIA LDA RUIZ", 1_233))[0]).toMatchObject({ name: "Farmacia Lda Ruiz", sure: false });
    expect(find(monthly("RESTAURANTE EL PUERTO", 2_500))[0]).toMatchObject({ sure: false });
    expect(find(monthly("COMPRA TARJ. 1234 LA TAGLIATELLA", [3_120, 4_510, 3_120, 4_510, 3_120, 4_510]))).toEqual([]);
    expect(find(monthly("RECIBO COLEGIO SAN JOSE", 12_000))[0]).toMatchObject({ name: "Colegio", essential: true, sure: true });
  });

  it("two receipts for nearly the same don't make a subscription", () => {
    expect(find(...[4, 12, 21].map((day, k) => monthly("COMPRA LIBRERIA CERVANTES", [2100, 2110, 2095, 2120, 2105, 2099].map((c) => c + k * 900), day)))).toEqual([]);
  });

  it("finds a subscription among the purchases in the same shop, to look at", () => {
    const shop = [...monthly("PAYPAL *STEAM GAMES", 999, 8), ...charges("PAYPAL *STEAM GAMES", [5_999, 1_450, 2_375], "2026-07-19", "2026-09-02", "2026-11-23")];
    expect(find(shop).map(short)).toEqual([["Paypal Steam Games", "other", 999, "monthly", 1, "look"]]);
  });

  it("two loans are two bills", () => {
    expect(find(monthly("CUOTA PRESTAMO 111", 18_000, 5), monthly("CUOTA PRESTAMO 222", 42_000, 20, [7, 8, 9, 10, 11])).map((b) => b.amountCents)).toEqual([42_000, 18_000]);
  });

  it.each([
    "RECIBO JUAN GARCIA PEREZ",
    "RECIBO GARCIA PEREZ, JUAN",
    "RECIBO GARCIA PEREZ JUAN ALQUILER PISO CALLE MAYOR 3",
    "TRANS /YERAY BENCOMO DORTA",
    "TRF. A FAVOR DE AITANA ZUBIRI ECHEVARRIA",
    "TRF.YERAY BENCOMO DORTA",
    "To Miriam Vidal",
    "Oriol Puigdomenech Serra",
    "ENVIO DE DINERO YERAY BENCOMO",
    "Pago Juan Garcia Perez Juan",
    "ORDEN PERMANENTE NEKANE OTXOA",
    "RECIBO WIKTORIA NOWAK",
    "COMPRA TARJ. 1234 MARIA GARCIA PEREZ",
  ])("%s: no name, and not ticked", (text) => {
    const [b] = find(monthly(text, 60_000));
    expect(b).toMatchObject({ name: null, sure: false, essential: true, amountCents: 60_000 });
    // The type, in its own column, says it too.
    const typed = findBills([...monthly(text, 60_000).map((m) => ({ ...m, type: "Outgoing Transfer" })), end]).bills[0];
    expect(typed).toMatchObject({ name: null, label: text.includes("COMPRA") ? "debit" : "transfer", sure: false });
  });

  it.each([
    ["RECIBO SEGURO JUAN GARCIA PEREZ", "Seguro"],
    ["RECIBO GARAJE JUAN GARCIA PEREZ", "Garaje"],
    ["RECIBO GARAJE WIKTORIA NOWAK", "Garaje"],
    ["RECIBO NEKANE OTXOA GARAJE", "Garaje"],
    ["RECIBO COLEGIO ALUMNO YERAY BENCOMO", "Colegio"],
    ["RECIBO CLUB NATACION SOCIO JUAN GARCIA", "Club"],
    ["RECIBO FINCAS LOPEZ SL JUAN GARCIA PEREZ", "Fincas Lopez"],
    ["RECIBO FINCAS LOPEZ S.L. INQUILINO WIKTORIA NOWAK", "Fincas Lopez"],
    ["RECIBO TALLERES JUAN GARCIA SL", "Talleres"],
    ["RECIBO JUAN GARCIA PEREZ SL", null],
    ["RECIBO ANA SA COSTA", null],
    ["RECIBO MARIA DE SA", null],
    ["COMPRA TARJ. 1234 PELUQUERIA MARIA GARCIA", "Peluqueria"],
    ["COMPRA TARJ. 1234 FARMACIA SAN JUAN", "Farmacia San Juan"],
    ["COMPRA TARJ. 1234 WIKTORIA NOWAK PILATES", "Pilates"],
    ["SUMUP *NEKANE OTXOA YOGA", "Yoga"],
    ["COMPRA TARJ. 1234 ESTUDIO NEKANE OTXOA", "Estudio"],
    ["RECIBO PELAYO GARCIA RUIZ", null],
    ["TRANSFERENCIA A NEKANE OTXOA CONCEPTO COMPRA SEMANAL", null],
    ["COMPRA SEMANAL TRANSFERENCIA REALIZADA NEKANE OTXOA", null],
  ])("%s is shown as %s", (text, name) => {
    expect(find(monthly(text, 6_000)).map((b) => b.name)).toEqual([name]);
  });

  it("a name is only shown when something says it's a company", () => {
    const named = (text: string) => find(monthly(text, 6_000)).map((b) => [b.name, b.sure]);
    expect(named("RECIBO GESTORIA MARTINEZ SL")).toEqual([["Gestoria Martinez", true]]);
    expect(named("RECIBO ACADEMIA OXFORD")).toEqual([["Academia", true]]); // the word that says it, and no more
    expect(named("COMPRA TARJ. 1234 KIWOKO")).toEqual([["Kiwoko", false]]); // a shop, but which?
    expect(named("RECIBO KIWOKO")).toEqual([[null, false]]); // it could be anyone
    expect(find(monthly("RECIBO COMUNIDAD DE PROPIETARIOS SAN JOSE 4", 7_500))[0]).toMatchObject({ name: null, label: "community", essential: true, sure: true });
    for (const text of ["RECIBO COM. PROP. CALLE MAYOR 3", "RECIBO CDAD. PROP. EL OLIVO"]) expect(find(monthly(text, 7_500))[0], text).toMatchObject({ label: "community" });
  });

  it("a union, a party or a church isn't named or ticked: it says something about someone", () => {
    for (const text of ["RECIBO CUOTA SINDICATO CCOO", "RECIBO UGT", "RECIBO PARTIDO EJEMPLO CUOTA AFILIADO", "RECIBO PARROQUIA SAN PEDRO"]) expect(find(monthly(text, 1_500))[0], text).toMatchObject({ name: null, sure: false });
  });

  it("the card's monthly total isn't a bill: its purchases are", () => {
    for (const text of ["RECIBO VISA CLASSIC", "RECIBO TARJETA VISA 1234", "PAGO RECIBO TARJETA MASTERCARD", "ADEUDO MENSUAL TARJETA 5489", "RECIBO WIZINK BANK", "LIQUIDACION TARJETA DE CREDITO", "LIQUIDACION TARJETAS", "RECIBO ONEY", "RECIBO BANKINTERCARD"]) expect(find(monthly(text, [53_623, 41_200, 60_010, 48_000, 51_515, 70_020])), text).toEqual([]);
    expect(find(monthly("CUOTA ANUAL TARJETA VISA", 400))[0]).toMatchObject({ label: "fee" });
  });

  it("Santander's purchases, which mention a commission of 0, aren't bank fees", () => {
    const b = find(monthly("COMPRA GIMNASIO EL PARQUE, MADRID, TARJETA 5489010203040506 , COMISION 0,00", 3_500));
    expect(b.map(short)).toEqual([["Gimnasio", "gym", 3_500, "monthly", 1, "sure"]]);
    expect(find(monthly("COMISION MANTENIMIENTO", 800))[0]).toMatchObject({ label: "fee", sure: true });
  });

  it("knows lenders, short names on a bill, and money that's being invested", () => {
    const of = (text: string) => find(monthly(text, 9_000)).map((b) => [b.name, b.category, b.essential]);
    expect(of("RECIBO COFIDIS SA")).toEqual([["Cofidis", "loan", true]]);
    expect(of("RECIBO SANTANDER CONSUMER FINANCE")).toEqual([["Santander Consumer", "loan", true]]);
    expect(of("RECIBO ORANGE")).toEqual([["Orange", "telecom", true]]);
    expect(of("RECIBO DIGI")).toEqual([["Digi", "telecom", true]]);
    expect(of("RECIBO O2")).toEqual([["O2", "telecom", true]]);
    expect(of("RECIBO AXA")).toEqual([["AXA", "insurance", true]]);
    for (const text of ["APORTACION PERIODICA FONDO INDEXADO", "SUSCRIPCION FONDO DE INVERSION", "RECIBO INDEXA CAPITAL", "TRADE REPUBLIC"]) expect(of(text), text).toEqual([]);
    // A bar called Orange isn't the phone company.
    expect(of("COMPRA TARJ. 1234 ORANGE")[0]?.[1]).not.toBe("telecom");
  });

  it("money to oneself, to friends or in cash isn't a bill", () => {
    for (const text of ["TRASPASO A CUENTA AHORRO", "BIZUM ENVIADO A PEPE", "REINTEGRO CAJERO", "RECIBO TARJETA DE CREDITO", "TRANSFERENCIA ENTRE MIS CUENTAS", "TRASP. AHORRO"]) expect(find(monthly(text, 10_000)), text).toEqual([]);
  });

  it("nobody proposes cancelling what people can't cancel, and memberships stay cancellable", () => {
    const essential = (text: string) => find(monthly(text, 2_000))[0].essential;
    expect(["RECIBO SANITAS SA", "RECIBO VODAFONE", "CUOTA PRESTAMO 1", "RENFE ABONO", "CUOTA AUTONOMOS TGSS", "TRANSFERENCIA A PEDRO"].map(essential)).toEqual([true, true, true, true, true, true]);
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

  it("never hides a forgotten bill behind another that costs the same", () => {
    const already = (known: { name: string; category: string; amountCents: number }[], ...m: Movement[][]) => findBills([...m.flat(), end], known.map((k) => ({ ...k, frequency: "monthly" as const }))).bills.filter((b) => b.already).map((b) => b.name ?? b.label);
    expect(already([{ name: "HBO Max", category: "streaming", amountCents: 1_099 }], monthly("HBO MAX", 1_099), monthly("DISNEY PLUS", 1_099, 12))).toEqual(["HBO Max"]);
    // The closest one, and only that one.
    const loans = findBills([...monthly("PRESTAMO 1", 18_000), ...monthly("PRESTAMO 2", 18_700, 19), end], [{ name: "Coche", category: "loan", amountCents: 18_000, frequency: "monthly" }]).bills;
    expect(loans.map((b) => [b.amountCents, b.already])).toEqual([[18_700, false], [18_000, true]]);
    const insurances = findBills([...charges("RECIBO MAPFRE", [41_200, 25_000], "2026-09-10", "2026-11-10"), end], [{ name: "Mapfre hogar", category: "insurance", amountCents: 25_000, frequency: "yearly" }]).bills;
    expect(insurances.map((b) => [b.amountCents, b.already])).toEqual([[41_200, false], [25_000, true]]);
    // Costing about half as much isn't "about the same".
    expect(already([{ name: "Seguro", category: "insurance", amountCents: 3_000 }], monthly("RECIBO SANITAS", 5_400))).toEqual([]);
    expect(already([{ name: "Apple Music", category: "music", amountCents: 1_099 }], monthly("ICLOUD", 299))).toEqual([]);
    expect(already([{ name: "Gas", category: "utilities", amountCents: 4_000 }], monthly("RECIBO VEGASPORT SL", 3_000))).toEqual([]);
    expect(already([{ name: "Netflix familiar", category: "other", amountCents: 1_799 }], monthly("NETFLIX.COM", 1_299))).toEqual(["Netflix"]);
    expect(already([{ name: "iCloud+", category: "software", amountCents: 299 }], monthly("APPLE.COM/BILL", 299))).toEqual(["Apple"]);
  });

  it("one word isn't enough to say it's on the list: the money has to fit too", () => {
    const car = { name: "Seguro del coche", category: "insurance", amountCents: 41_200, frequency: "yearly" as const };
    const already = (text: string, cents: number) => findBills([...monthly(text, cents), end], [car]).bills[0].already;
    expect(already("RECIBO SEGURO DECESOS", 1_500)).toBe(false);
    expect(already("RECIBO SEGURO AUTO", 3_500)).toBe(true); // 420 € a year
  });

  it("the water bill isn't the light bill", () => {
    const luz = { name: "Luz", category: "utilities", amountCents: 6_000, frequency: "monthly" as const };
    expect(findBills([...monthly("RECIBO CANAL DE ISABEL II", 2_200), end], [luz]).bills[0]).toMatchObject({ maybe: null, sure: true });
  });

  it("asks when the list has a bill of that kind for other money, instead of adding a second one", () => {
    const [light] = findBills([...monthly("RECIBO IBERDROLA", [6_900, 7_000, 6_800, 7_100, 6_950, 6_950]), end], [{ name: "Luz", category: "utilities", amountCents: 6_000, frequency: "monthly" }]).bills;
    expect(light).toMatchObject({ already: false, sure: false, maybe: "Luz" });
    // Another company we know is another bill.
    const [phone] = findBills([...monthly("RECIBO DIGI SPAIN", 2_000), end], [{ name: "Movistar", category: "telecom", amountCents: 6_500, frequency: "monthly" }]).bills;
    expect(phone).toMatchObject({ already: false, sure: true, maybe: null });
  });

  it("copes with a statement of one day, or with only income", () => {
    expect(findBills([{ date: "2026-12-01", description: "NETFLIX", amountCents: -1_299 }])).toMatchObject({ bills: [], days: 1 });
    expect(findBills([end]).bills).toEqual([]);
  });
});
