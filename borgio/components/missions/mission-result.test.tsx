import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { JsonObject, StepRecord } from "@/lib/agents/types";
import { getMessages } from "@/lib/i18n";
import { evidenceLine, stepSummary } from "@/lib/missions/present";
import { MissionResult } from "./mission-result";

const m = getMessages("es");
const text = (result: JsonObject) => renderToStaticMarkup(<MissionResult kind="deposit_needed" result={result} m={m} locale="es" />).replace(/<[^>]+>/g, " ");

/** Results stay in the database: missions finished before costs went by region (D41) have no tax or region. */
describe("a mission finished before costs went by region", () => {
  const before: JsonObject = { status: "ok", priceCents: 22_000_000, depositCents: 4_400_000, costsCents: 2_200_000, cashNeededCents: 6_600_000, cashGapCents: 150_000 };

  it("still shows its costs, in one figure", () => {
    expect(text(before)).toMatch(/Impuestos y gastos\s+22\.000\s€\s+Efectivo necesario\s+66\.000\s€/);
    expect(text(before)).not.toMatch(/ITP|undefined|NaN/);
    expect(text({ ...before, taxCents: 1_320_000, otherCostsCents: 220_000 })).toMatch(/Impuesto de compra \(ITP\)\s+13\.200\s€/);
  });

  it("still words its step and its sources", () => {
    expect(stepSummary({ key: "cash", output: before } as unknown as StepRecord, m, "es")).toMatch(/44\.000\s€.*22\.000\s€.*66\.000\s€/);
    expect(evidenceLine({ kind: "assumption", key: "purchaseCostsRate", value: 0.1 }, m, "es")).toMatch(/^Supuesto: impuestos y gastos sobre el precio, 10\s?%$/);
  });
});

describe("a cuts proposal that wasn't applied", () => {
  const cuts = (over: JsonObject) =>
    renderToStaticMarkup(<MissionResult kind="cut_spending" result={{ actions: [{ kind: "cancel_membership", costName: "Glovo Prime", monthlySavingCents: 599 }], totalMonthlyCents: 599, applied: false, ...over }} m={m} locale="es" />).replace(/<[^>]+>/g, " ");

  it("says so above the list, and says nothing while it waits for an answer or once it's applied", () => {
    expect(cuts({ declined: true })).toMatch(/^\s*No se ha aplicado nada\./);
    expect(cuts({ outdated: true })).toMatch(/^\s*No se han creado tareas nuevas\./);
    for (const r of [cuts({ applied: true }), cuts({})]) expect(r).not.toMatch(/No se ha/);
  });
});
