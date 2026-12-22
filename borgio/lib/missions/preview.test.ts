import { describe, expect, it } from "vitest";
import { startMission, runUntilSettled } from "@/lib/agents/engine";
import type { EngineData, MissionKind } from "@/lib/agents/types";
import { LUCIA_RECURRING_COSTS, luciaPassportAsOf } from "@/lib/demo/lucia";
import { MemoryStore } from "@/lib/store/memory";
import { provisionalResult } from "./preview";

const USER = "33333333-3333-4333-8333-333333333333";
const data: EngineData = {
  locale: "es",
  isDemo: true,
  paused: false,
  permissions: {},
  passport: luciaPassportAsOf(new Date("2026-12-19T12:00:00Z")),
  documentTypes: ["payslip"],
  recurringCosts: LUCIA_RECURRING_COSTS.map((c, i) => ({ id: `c${i}`, name: c.name, category: c.category, amountCents: c.amount_cents, frequency: c.frequency, essential: c.essential, status: "active" })),
  goals: [],
  approvedCutsMonthlyCents: 0,
  spendingCapped: false,
};

async function upToApproval(kind: MissionKind) {
  const store = new MemoryStore(USER, structuredClone(data));
  const m = await startMission({ store }, USER, kind, {}, "chat");
  const r = await runUntilSettled({ store }, USER, m.id);
  expect(r.status).toBe("waiting");
  const mission = (await store.getMission(USER, m.id))!;
  expect(mission.result).toBeNull();
  return provisionalResult({ ...mission, steps: await store.listSteps(USER, m.id) });
}

describe("provisionalResult", () => {
  it("shows the verdict, the gap and every week of the plan before it's approved", async () => {
    const r = (await upToApproval("mortgage_ready_90"))!;
    expect(r).toMatchObject({ status: "ok", verdict: expect.any(String), cashGapCents: expect.any(Number) });
    expect((r.plan as { weeks: unknown[] }).weeks.length).toBeGreaterThan(5);
  });

  it("lists the cuts before they're approved", async () => {
    const r = (await upToApproval("cut_spending"))!;
    expect((r.actions as unknown[]).length).toBeGreaterThan(0);
    expect(r.totalMonthlyCents).toBeGreaterThan(0);
  });

  it("shows the savings plan before it's committed", async () => {
    expect(await upToApproval("emergency_fund")).toMatchObject({ status: "ok", targetCents: 1_000_000 });
  });

  it("has nothing to show before the numbers exist", () => {
    expect(provisionalResult({ kind: "mortgage_ready_90", result: null, steps: [] })).toBeNull();
  });
});
