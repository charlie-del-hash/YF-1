import { describe, expect, it } from "vitest";
import { luciaPassportAsOf } from "@/lib/demo/lucia";
import { completeness } from "./completeness";
import { PASSPORT_FIELD_KEYS } from "./fields";
import { parsePassportFields } from "./schema";

describe("completeness", () => {
  it("is 0 for an empty passport and lists every mortgage-critical field as missing", () => {
    const c = completeness({});
    expect(c.score).toBe(0);
    expect(c.filled).toBe(0);
    expect(c.missingCritical).toContain("employment.net_monthly_income");
    expect(c.missingCritical).toContain("accounts.liquid_savings");
  });

  it("scores the demo profile high, with verification measured separately", () => {
    const c = completeness(luciaPassportAsOf(new Date("2026-12-19T12:00:00Z")));
    expect(c.score).toBeGreaterThanOrEqual(90);
    expect(c.score).toBeLessThan(100); // partner income, home value are absent
    expect(c.missingCritical).toEqual([]);
    expect(c.verifiedScore).toBeGreaterThan(0);
    expect(c.verifiedScore).toBeLessThan(50);
  });
});

describe("parsePassportFields", () => {
  it("drops unknown keys and values that break the field's rules", () => {
    const parsed = parsePassportFields({
      "personal.age": { value: 12, source: "manual", as_of: "2026-12-01", confidence: "self_reported" },
      "personal.region": { value: "madrid", source: "manual", as_of: "2026-12-01", confidence: "self_reported" },
      "not.a.field": { value: 1, source: "manual", as_of: "2026-12-01", confidence: "self_reported" },
      "employment.net_monthly_income": { value: 1.5, source: "manual", as_of: "2026-12-01", confidence: "self_reported" },
    });
    expect(Object.keys(parsed)).toEqual(["personal.region"]);
  });

  it("knows every field it defines", () => {
    expect(PASSPORT_FIELD_KEYS.length).toBeGreaterThan(20);
  });
});
