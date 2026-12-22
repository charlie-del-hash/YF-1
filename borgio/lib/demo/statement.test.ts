import { describe, expect, it } from "vitest";
import { findBills } from "../statements/recurring";
import { readStatement } from "../statements/read";
import { LUCIA_RECURRING_COSTS } from "./lucia";
import { luciaStatement } from "./statement";

describe("the demo's sample statement", () => {
  const known = LUCIA_RECURRING_COSTS.map((c) => ({ name: c.name, category: c.category, amountCents: c.amount_cents, frequency: c.frequency }));

  // Whatever day someone opens the demo, the 1st, the 31st and a leap day included.
  it.each(["2026-12-22", "2027-01-01", "2027-03-31", "2028-02-29", "2027-07-15"])("on %s has two forgotten subscriptions, and the rest is already on the list", async (today) => {
    const read = await readStatement(new TextEncoder().encode(luciaStatement(today)));
    if (!read.ok) throw new Error(read.error);
    const { bills } = findBills(read.movements, known);
    expect(bills.filter((b) => !b.already && b.sure).map((b) => [b.name, b.amountCents])).toEqual([["DAZN", 1_999], ["Dropbox", 1_199]]);
    expect(bills.filter((b) => !b.already && !b.sure).map((b) => b.label)).toEqual(["transfer"]); // the rent
    expect(bills.filter((b) => b.already)).toHaveLength(12);
  });
});
