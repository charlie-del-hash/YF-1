import { describe, expect, it } from "vitest";
import { extractEuroAmounts, parseEuroInput } from "./parse";

describe("parseEuroInput", () => {
  it.each([
    ["2650", 265000],
    ["2.650", 265000],
    ["2.650 €", 265000],
    ["2650,50", 265050],
    ["1.234.567,89", 123456789],
    ["€220,000", 22000000],
    ["220.000", 22000000],
    ["220k", 22000000],
    ["220 mil", 22000000],
    ["0", 0],
    ["17,99", 1799],
    ["1,5", 150],
  ])("%s → %d cents", (input, cents) => {
    expect(parseEuroInput(input)).toBe(cents);
  });
  it.each(["", "abc", "12-3", "€"])("rejects %s", (input) => {
    expect(parseEuroInput(input)).toBeNull();
  });
});

describe("extractEuroAmounts", () => {
  it("finds the price in the flagship questions", () => {
    expect(extractEuroAmounts("¿Puedo comprar una casa de 220.000 €?")).toEqual([22000000]);
    expect(extractEuroAmounts("Can I buy a €220,000 home?")).toEqual([22000000]);
    expect(extractEuroAmounts("¿y una de 250k?")).toEqual([25000000]);
    expect(extractEuroAmounts("Recorta 200 €/mes de mis gastos")).toEqual([20000]);
    expect(extractEuroAmounts("Cut €200/month from my spending")).toEqual([20000]);
    expect(extractEuroAmounts("fondo de emergencia de 10.000 euros")).toEqual([1000000]);
  });
  it("ignores small bare numbers like days and months", () => {
    expect(extractEuroAmounts("lista en 90 días")).toEqual([]);
    expect(extractEuroAmounts("en 3 meses")).toEqual([]);
  });
});
