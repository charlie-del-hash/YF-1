import { describe, expect, it } from "vitest";
import { guardRephrasing, numberTokens } from "./guard";

const scripted = "Todavía no. Para una casa de 220.000 € necesitas 66.000 € y tienes 64.500 €: te faltan 1500 €. La cuota sería de 732,56 € al mes (34,4 % de tus ingresos).";
const facts = ["220.000 €", "66.000 €", "64.500 €", "1500 €", "732,56 €", "34,4 %"];

describe("numberTokens", () => {
  it("normalises separators", () => {
    expect(numberTokens("1.500 € y 1500€ y 1,500")).toEqual(["1500", "1500", "1500"]);
    expect(numberTokens("732,56 €")).toEqual(["73256"]);
  });
});

describe("guardRephrasing", () => {
  it("accepts a rewording that keeps the calculator's figures", () => {
    const r = guardRephrasing("Aún no: te faltan 1.500 € de los 66.000 € que necesitas. La cuota rondaría 732,56 € (34,4 %).", scripted, facts);
    expect(r.ok).toBe(true);
  });
  it("rejects an invented or rounded number", () => {
    expect(guardRephrasing("Te faltan unos 2.000 €.", scripted, facts)).toEqual({ ok: false, reason: "new_number" });
    expect(guardRephrasing("La cuota sería de unos 733 € al mes.", scripted, facts)).toEqual({ ok: false, reason: "new_number" });
    expect(guardRephrasing("Con un 3,1 % de interés…", scripted, facts)).toEqual({ ok: false, reason: "new_number" });
  });
  it("rejects empty and runaway output", () => {
    expect(guardRephrasing("   ", scripted, facts).ok).toBe(false);
    expect(guardRephrasing("x".repeat(5000), scripted, facts).ok).toBe(false);
  });
});
