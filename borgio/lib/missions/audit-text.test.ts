import { describe, expect, it } from "vitest";
import { getMessages } from "@/lib/i18n";
import { auditLine, type AuditRow } from "./audit-text";

const row = (event: string, details: AuditRow["details"] = {}): AuditRow => ({
  id: 1,
  actor: "agent",
  agent: "mortgage",
  event,
  entityType: null,
  entityId: null,
  details,
  createdAt: "2026-12-19T12:00:00Z",
});

describe("auditLine", () => {
  const es = getMessages("es");
  it("renders dotted event names with their details", () => {
    expect(auditLine(row("mission.completed", { kind: "home_affordability" }), es, "es")).toBe("Misión «¿Puedo comprar esta casa?» completada");
    expect(auditLine(row("approval.approved", { action: "apply_spending_cuts" }), es, "es")).toBe("Aprobaste: Aplicar los recortes propuestos");
    expect(auditLine(row("step.completed", { step: "cash" }), es, "es")).toBe("Calcular entrada y gastos de compra");
  });
  it("falls back to the raw event for unknown ones", () => {
    expect(auditLine(row("something.new"), es, "es")).toBe("something.new");
  });
  it("has an English line for every Spanish event", () => {
    expect(Object.keys(getMessages("en").auditEvents).sort()).toEqual(Object.keys(es.auditEvents).sort());
  });
});
