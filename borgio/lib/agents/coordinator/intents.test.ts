import { describe, expect, it } from "vitest";
import { SUGGESTED_PROMPTS, classifyIntent } from "./intents";

describe("classifyIntent", () => {
  it.each([
    ["¿Puedo comprar una casa de 220.000 €?", { kind: "home_affordability", priceCents: 22_000_000 }],
    ["Can I buy a €220,000 home?", { kind: "home_affordability", priceCents: 22_000_000 }],
    ["¿Cuánta entrada necesito?", { kind: "deposit_needed" }],
    ["How much deposit do I need for €300,000?", { kind: "deposit_needed", priceCents: 30_000_000 }],
    ["Recorta 200 €/mes de mis gastos", { kind: "cut_spending", targetMonthlyCents: 20_000 }],
    ["Cut €200/month from my spending", { kind: "cut_spending", targetMonthlyCents: 20_000 }],
    ["quiero gastar menos", { kind: "cut_spending", targetMonthlyCents: 20_000 }],
    ["¿Estoy listo para una hipoteca?", { kind: "mortgage_readiness" }],
    ["Am I ready for a mortgage?", { kind: "mortgage_readiness" }],
    ["Empieza el plan de 90 días", { kind: "mortgage_ready_90" }],
    ["Quiero un fondo de emergencia de 10.000 €", { kind: "emergency_fund", targetCents: 1_000_000 }],
    ["I want an emergency fund", { kind: "emergency_fund", targetCents: 1_000_000 }],
    ["¿Qué documentos me faltan?", { kind: "documents" }],
    ["Upload my payslip", { kind: "documents" }],
    ["¿Qué tengo pendiente de aprobar?", { kind: "approvals" }],
    ["What's waiting for my approval?", { kind: "approvals" }],
    ["Hola", { kind: "greeting" }],
    ["¿y una de 250.000 €?", { kind: "home_affordability", priceCents: 25_000_000 }],
    ["cuéntame un chiste", { kind: "unknown" }],
  ])("%s", (text, expected) => {
    expect(classifyIntent(text)).toEqual(expected);
  });

  it("recognises every suggested prompt in both languages", () => {
    for (const p of [...SUGGESTED_PROMPTS.es, ...SUGGESTED_PROMPTS.en]) expect(classifyIntent(p).kind, p).not.toBe("unknown");
  });
});
