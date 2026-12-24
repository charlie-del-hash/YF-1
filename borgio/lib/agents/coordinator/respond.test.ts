import { describe, expect, it } from "vitest";
import { DEFAULT_ASSUMPTIONS as A } from "@/lib/calculators/assumptions";
import { compareFixedVariable } from "@/lib/calculators/mortgage";
import { luciaPassportAsOf } from "@/lib/demo/lucia";
import { formatEUR } from "@/lib/i18n/format";
import { MemoryStore } from "@/lib/store/memory";
import type { EngineData } from "../types";
import { respond } from "./respond";

const USER = "22222222-2222-4222-8222-222222222222";
const eur = (n: number) => Math.round(n * 100);

function data(overrides: Partial<EngineData> = {}): EngineData {
  return {
    locale: "es",
    isDemo: false,
    paused: false,
    permissions: {},
    // Lucía: 41 years old, aiming at a €220,000 home.
    passport: luciaPassportAsOf(new Date("2026-12-19T12:00:00Z")),
    documentTypes: [],
    recurringCosts: [],
    goals: [],
    approvedCutsMonthlyCents: 0,
    spendingCapped: false,
    ...overrides,
  };
}

async function ask(text: string, overrides: Partial<EngineData> = {}) {
  const store = new MemoryStore(USER, data(overrides));
  const result = await respond({ store }, USER, text, { source: "chat" });
  return { result, store, last: store.chat.at(-1)! };
}

describe("respond: monthly payment and fixed vs variable", () => {
  it("answers for a stated loan with calculator figures, and starts no mission", async () => {
    const { result, store, last } = await ask("¿Cuánto pagaría al mes por una hipoteca de 200.000 €?");
    const c = compareFixedVariable(eur(200_000), 30, A);
    expect(result).toEqual({ kind: "mortgage_payment" });
    expect(store.missions.size).toBe(0);
    expect(last.agent).toBe("mortgage");
    for (const v of [eur(200_000), c.fixed.monthlyPaymentCents, c.variable.monthlyPaymentCents, c.variableStressed.monthlyPaymentCents]) {
      expect(last.body).toContain(formatEUR(v, "es"));
    }
    expect(last.body).toContain("30 años");
  });

  it("treats an amount next to a home word as the price, and lends 80% of it", async () => {
    const { last } = await ask("¿cuánto pagaría por un piso de 250.000 €?");
    const c = compareFixedVariable(eur(200_000), 30, A);
    expect(last.body).toContain(formatEUR(eur(250_000), "es"));
    expect(last.body).toContain(formatEUR(eur(200_000), "es"));
    expect(last.body).toContain(formatEUR(c.fixed.monthlyPaymentCents, "es"));
  });

  it("uses the Passport's target home price when no amount is given", async () => {
    const { last } = await ask("¿tipo fijo o variable?");
    expect(last.body).toContain(formatEUR(eur(220_000), "es"));
    expect(last.body).toContain(formatEUR(eur(176_000), "es"));
  });

  it("asks for an amount when there's none and no target price", async () => {
    const passport = luciaPassportAsOf(new Date("2026-12-19T12:00:00Z"));
    delete passport["goals.target_home_price"];
    const { last } = await ask("¿cuál sería la cuota de la hipoteca?", { passport });
    expect(last.body).toMatch(/Dime el importe/);
  });

  it("caps the term so the loan ends by the maximum age", async () => {
    const passport = luciaPassportAsOf(new Date("2026-12-19T12:00:00Z"));
    passport["personal.age"] = { ...passport["personal.age"]!, value: 55 };
    const { last } = await ask("¿Cuánto pagaría al mes por una hipoteca de 100.000 €?", { passport });
    expect(last.body).toContain(`${A.maxAgeAtEnd - 55} años`);
  });
});

describe("respond: thanks", () => {
  it("says you're welcome instead of the help message", async () => {
    const { result, last } = await ask("¡Muchas gracias!");
    expect(result).toEqual({ kind: "thanks" });
    expect(last.body).toMatch(/De nada/);
  });
});
