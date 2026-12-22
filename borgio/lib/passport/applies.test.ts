import { describe, expect, it } from "vitest";
import { DEFAULT_ASSUMPTIONS } from "@/lib/calculators/assumptions";
import { mortgageReadiness } from "@/lib/calculators/readiness";
import { luciaPassportAsOf } from "@/lib/demo/lucia";
import { completeness } from "./completeness";
import type { PassportFields } from "./fields";

const lucia = luciaPassportAsOf(new Date("2026-12-19T12:00:00Z"));
const retired = (tenure?: number): PassportFields => {
  const f = { ...lucia, "employment.status": { ...lucia["employment.status"]!, value: "retired" } } as PassportFields;
  if (tenure === undefined) delete f["employment.tenure_months"];
  else f["employment.tenure_months"] = { ...lucia["employment.tenure_months"]!, value: tenure };
  return f;
};

describe("months in the job, without a job", () => {
  it("isn't missing for someone retired, and is for someone employed", () => {
    expect(completeness(retired()).missingCritical).toEqual([]);
    const employed = { ...lucia };
    delete employed["employment.tenure_months"];
    expect(completeness(employed).missingCritical).toEqual(["employment.tenure_months"]);
  });

  it("never becomes a gap in the mortgage check", () => {
    const gaps = (f: PassportFields) => mortgageReadiness({ fields: f, documentTypes: [], emergencyReserveCents: 0, assumptions: DEFAULT_ASSUMPTIONS }).gaps.map((g) => g.kind);
    expect(gaps(retired())).not.toContain("data");
    expect(gaps(retired(0))).not.toContain("tenure");
  });
});
