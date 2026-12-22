import { describe, expect, it } from "vitest";
import { REGIONS } from "../passport/fields";
import { affordability } from "./affordability";
import { DEFAULT_ASSUMPTIONS, withAssumptions } from "./assumptions";
import { maxPriceForCash, purchaseCash } from "./mortgage";
import { otherCosts, transferTax, TRANSFER_TAX, type Region } from "./purchase-costs";

const eur = (n: number) => Math.round(n * 100);

/** Worked by hand from "Tributación autonómica. Medidas 2026" (Ministry of Finance, 23 September 2026) and the pages named in purchase-costs.ts. */
describe("transfer tax by region, on official rates", () => {
  it.each<[Region, number, number]>([
    ["andalucia", 220_000, 15_400],
    ["aragon", 220_000, 17_600],
    ["aragon", 450_000, 36_250], // The table's own running total.
    ["aragon", 750_000, 64_500],
    ["asturias", 300_000, 24_000],
    ["aragon", 850_000, 74_500],
    ["asturias", 300_001, 27_000.09], // One euro more and the whole price pays 9%.
    ["asturias", 480_000, 43_200], // 9% of all of it, as in ruling 1/2018.
    ["asturias", 500_000, 45_000],
    ["asturias", 500_001, 50_000.1],
    ["baleares", 600_000, 50_000],
    ["baleares", 1_000_000, 90_000],
    ["baleares", 2_000_000, 210_000],
    ["baleares", 2_500_000, 275_000],
    ["canarias", 200_000, 13_000],
    ["cantabria", 200_000, 18_000],
    ["castilla_la_mancha", 200_000, 18_000],
    ["castilla_y_leon", 250_000, 20_000],
    ["castilla_y_leon", 300_000, 25_000],
    ["cataluna", 220_000, 22_000],
    ["cataluna", 900_000, 93_000],
    ["cataluna", 600_000, 60_000],
    ["cataluna", 1_500_000, 165_000],
    ["cataluna", 2_000_000, 230_000],
    ["ceuta", 200_000, 6_000],
    ["comunidad_valenciana", 200_000, 18_000],
    ["comunidad_valenciana", 1_000_000, 90_000],
    ["comunidad_valenciana", 1_000_001, 110_000.11],
    ["comunidad_valenciana", 1_100_000, 121_000],
    ["extremadura", 360_000, 28_800],
    ["extremadura", 600_000, 52_800],
    ["extremadura", 700_000, 63_800],
    ["galicia", 200_000, 16_000],
    ["la_rioja", 200_000, 14_000],
    ["madrid", 220_000, 13_200],
    ["melilla", 200_000, 6_000],
    ["murcia", 200_000, 15_500],
    ["navarra", 200_000, 12_000],
    ["pais_vasco", 200_000, 8_000],
  ])("%s, %d € → %d €", (region, price, tax) => {
    expect(transferTax(eur(price), region)).toBe(eur(tax));
  });

  it("has a rate and a law for every region the Passport offers", () => {
    for (const r of REGIONS) {
      expect(TRANSFER_TAX[r].law, r).not.toBe("");
      expect(TRANSFER_TAX[r].bands.at(-1)!.upTo, r).toBe(Number.POSITIVE_INFINITY);
    }
  });

  it("never charges less for a dearer home", () => {
    for (const r of REGIONS) {
      let before = 0;
      for (let price = 0; price <= 2_500_000; price += 12_345) {
        const tax = transferTax(eur(price), r);
        expect(tax, `${r} at ${price}`).toBeGreaterThanOrEqual(before);
        before = tax;
      }
    }
  });
});

describe("cash needed with regional costs", () => {
  const madrid = withAssumptions({ region: "madrid" });

  it("adds the region's tax and the estimate for everything else", () => {
    expect(purchaseCash(eur(220_000), madrid)).toMatchObject({
      depositCents: eur(44_000),
      taxCents: eur(13_200),
      otherCostsCents: eur(2_200),
      costsCents: eur(15_400),
      cashNeededCents: eur(59_400),
    });
    expect(otherCosts(eur(60_000))).toBe(eur(1_500));
  });

  it("keeps the flat 10% when the region isn't known, or the user sets their own figure", () => {
    expect(purchaseCash(eur(220_000), DEFAULT_ASSUMPTIONS)).toMatchObject({ taxCents: null, costsCents: eur(22_000) });
    expect(purchaseCash(eur(220_000), withAssumptions({ region: null, purchaseCostsRate: 0.12 })).costsCents).toBe(eur(26_400));
  });

  it("finds the dearest home some savings can pay for, in every region", () => {
    for (const region of [null, ...REGIONS]) {
      const a = withAssumptions({ region });
      for (const cash of [0, 1_000, 5_000, 59_400, 88_123.45, 120_000, 400_000]) {
        const price = maxPriceForCash(eur(cash), a);
        expect(purchaseCash(price, a).cashNeededCents, `${region} ${cash}`).toBeLessThanOrEqual(eur(cash));
        // A euro more wouldn't fit.
        expect(purchaseCash(price + 100, a).cashNeededCents, `${region} ${cash}`).toBeGreaterThan(eur(cash));
      }
    }
    const i = { netMonthlyIncomeCents: eur(9_000), monthlyDebtCents: 0, availableSavingsCents: eur(59_400), annualRate: 0.029, termYears: 30, assumptions: madrid };
    expect(affordability(i)).toMatchObject({ limitedBy: "savings", maxPriceBySavingsCents: eur(220_000) });
  });
});
