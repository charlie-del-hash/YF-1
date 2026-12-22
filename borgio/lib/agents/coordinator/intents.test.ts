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
    ["¿Qué hago ahora?", { kind: "next_step" }],
    ["¿y ahora qué hago?", { kind: "next_step" }],
    ["¿Qué me toca hacer esta semana?", { kind: "next_step" }],
    ["¿Cuál es el siguiente paso?", { kind: "next_step" }],
    ["¿Qué tengo pendiente?", { kind: "next_step" }],
    ["What should I do next?", { kind: "next_step" }],
    ["What's next?", { kind: "next_step" }],
    ["¿Cómo voy?", { kind: "progress" }],
    ["¿Cómo va mi plan de 90 días?", { kind: "progress" }],
    ["¿Qué tal voy con el plan?", { kind: "progress" }],
    ["How am I doing?", { kind: "progress" }],
    ["How's my plan going?", { kind: "progress" }],
    ["¿Qué hago para ahorrar más?", { kind: "cut_spending", targetMonthlyCents: 20_000 }],
    ["¿Cómo voy a pagar la entrada?", { kind: "deposit_needed" }],
    ["Hola", { kind: "greeting" }],
    ["¿y una de 250.000 €?", { kind: "home_affordability", priceCents: 25_000_000 }],
    ["quiero ahorrar 300 euros al mes", { kind: "cut_spending", targetMonthlyCents: 30_000 }],
    ["ayúdame a ahorrar", { kind: "cut_spending", targetMonthlyCents: 20_000 }],
    ["help me save €150 a month", { kind: "cut_spending", targetMonthlyCents: 15_000 }],
    ["¿Cuánta hipoteca me darían?", { kind: "home_affordability" }],
    ["cuánto me prestaría el banco", { kind: "home_affordability" }],
    ["hasta cuánto puedo gastar en un piso", { kind: "home_affordability" }],
    ["How much can I borrow?", { kind: "home_affordability" }],
    ["¿Cuánto pagaría al mes por una hipoteca de 200.000 €?", { kind: "mortgage_payment", amountCents: 20_000_000, amountIsPrice: false }],
    ["¿cuánto pagaría por un piso de 250.000?", { kind: "mortgage_payment", amountCents: 25_000_000, amountIsPrice: true }],
    ["¿Tipo fijo o variable?", { kind: "mortgage_payment" }],
    ["What would my monthly payment be on a €180,000 loan?", { kind: "mortgage_payment", amountCents: 18_000_000, amountIsPrice: false }],
    ["¿Cuánto es la cuota del gimnasio?", { kind: "unknown" }],
    ["gracias", { kind: "thanks" }],
    ["Thanks!", { kind: "thanks" }],
    ["cuéntame un chiste", { kind: "unknown" }],
  ])("%s", (text, expected) => {
    expect(classifyIntent(text)).toEqual(expected);
  });

  it("recognises every suggested prompt in both languages", () => {
    for (const p of [...SUGGESTED_PROMPTS.es, ...SUGGESTED_PROMPTS.en]) expect(classifyIntent(p).kind, p).not.toBe("unknown");
  });
});
