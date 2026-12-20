import { describe, expect, it } from "vitest";
import { en } from "./en";
import { es } from "./es";
import { fmt, lookup } from "./index";
import { formatEUR, formatEURCompact, formatPercent } from "./format";

function leaves(obj: unknown, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else for (const [kk, vv] of leaves(v, key)) out.set(kk, vv);
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("dictionaries", () => {
  const esLeaves = leaves(es);
  const enLeaves = leaves(en);

  it("have exactly the same keys", () => {
    expect([...enLeaves.keys()].sort()).toEqual([...esLeaves.keys()].sort());
  });

  it("use the same placeholders in both languages", () => {
    for (const [key, value] of esLeaves) {
      expect(placeholders(enLeaves.get(key) ?? ""), key).toEqual(placeholders(value));
    }
  });

  it("have no empty strings", () => {
    for (const [key, value] of [...esLeaves, ...enLeaves]) expect(value.trim(), key).not.toBe("");
  });
});

describe("fmt / lookup", () => {
  it("fills placeholders and leaves unknown ones visible", () => {
    expect(fmt("Hola {name}, {x}", { name: "Lucía" })).toBe("Hola Lucía, {x}");
  });
  it("looks up dotted keys and falls back to the key", () => {
    expect(lookup(es, "nav.chat")).toBe("Chat");
    expect(lookup(es, "nav.nope")).toBe("nav.nope");
    // Keys that contain dots themselves.
    expect(lookup(es, "fields.employment.net_monthly_income")).toBe("Ingresos netos al mes");
    expect(lookup(es, "onboarding.q.accounts.liquid_savings")).toMatch(/ahorrado/);
    expect(lookup(es, "auditEvents.mission.completed")).toMatch(/completada/);
  });
});

describe("formatting", () => {
  it("formats euros the Spanish way", () => {
    expect(formatEUR(22000000, "es")).toMatch(/^220\.000\s€$/);
    expect(formatEUR(1799, "es")).toMatch(/^17,99\s€$/);
    expect(formatEUR(150000, "es")).toMatch(/^1\.500\s€$/);
    expect(formatEUR(22000000, "en")).toBe("€220,000");
  });
  it("formats compact axis labels without Intl's compact notation", () => {
    expect(formatEURCompact(5_000_000, "es")).toBe("50 k€");
    expect(formatEURCompact(12_500_000, "es")).toBe("125 k€");
    expect(formatEURCompact(125_000_000, "es")).toBe("1,3 M€");
    expect(formatEURCompact(5_000_000, "en")).toBe("€50k");
    expect(formatEURCompact(0, "es")).toBe("0 €");
  });
  it("formats ratios as percentages", () => {
    expect(formatPercent(0.344, "es")).toMatch(/^34,4\s%$/);
  });
});
