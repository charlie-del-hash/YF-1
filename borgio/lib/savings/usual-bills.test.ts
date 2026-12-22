import { describe, expect, it } from "vitest";
import { findSpendingCuts } from "@/lib/calculators/savings";
import { USUAL_BILLS } from "./usual-bills";

describe("bills added from the usual list", () => {
  it.each(["monthly", "yearly"] as const)("never leads to a proposal to cancel transport, insurance or supplies (%s)", (frequency) => {
    const costs = USUAL_BILLS.map((b) => ({ id: b.category, name: b.category, category: b.category, amountCents: frequency === "yearly" ? 120_000 : 10_000, frequency, essential: b.essential, status: "active" as const }));
    const { allCandidates } = findSpendingCuts(costs, { targetMonthlyCents: 1_000_000, discretionaryMonthlyCents: 0 });
    const about = (id: string) => allCandidates.filter((c) => c.costId === id).map((c) => c.kind);
    for (const id of ["transport", "insurance", "utilities"]) expect(about(id), id).toEqual([]);
    expect(about("telecom")).toEqual(["renegotiate_telecom"]);
  });

  it("never proposes dropping a yearly insurance, even one marked as not essential", () => {
    const yearly = (category: "insurance" | "software") => ({ id: category, name: category, category, amountCents: 60_000, frequency: "yearly" as const, essential: false, status: "active" as const });
    const { allCandidates } = findSpendingCuts([yearly("insurance"), yearly("software")], { targetMonthlyCents: 1_000_000, discretionaryMonthlyCents: 0 });
    expect(allCandidates.map((c) => c.costId)).toEqual(["software"]);
  });
});
