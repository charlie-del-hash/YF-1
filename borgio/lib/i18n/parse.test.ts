import { describe, expect, it } from "vitest";
import { extractEuroAmounts, parseEuroAnswer, parseEuroInput, parseIntegerAnswer } from "./parse";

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

describe("parseEuroAnswer", () => {
  it.each([
    ["25.000", 2_500_000],
    ["unos 25.000", 2_500_000],
    ["25.000 € más o menos", 2_500_000],
    ["about €25,000", 2_500_000],
    ["entre 20.000 y 25.000", null],
    ["no sé", null],
  ])("%s", (text, cents) => {
    expect(parseEuroAnswer(text)).toBe(cents);
  });
});

describe("parseIntegerAnswer", () => {
  it.each([
    ["35", 35],
    ["35 años", 35],
    ["unos 3", 3],
    ["entre 30 y 35", null],
    ["treinta", null],
  ])("%s", (text, n) => {
    expect(parseIntegerAnswer(text)).toBe(n);
  });
});
