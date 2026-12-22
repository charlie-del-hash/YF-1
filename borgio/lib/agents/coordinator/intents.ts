/**
 * Deterministic intent routing for the Coordinator, Spanish and English. The
 * LLM is only consulted when these rules find nothing (and only if a key is
 * configured). Amounts are parsed from the user's own words.
 */
import { extractEuroAmounts } from "../../i18n/parse";

export type Intent =
  | { kind: "home_affordability"; priceCents?: number }
  | { kind: "deposit_needed"; priceCents?: number }
  | { kind: "mortgage_readiness" }
  | { kind: "mortgage_ready_90" }
  | { kind: "cut_spending"; targetMonthlyCents: number }
  | { kind: "emergency_fund"; targetCents: number }
  /** Monthly payment, fixed vs variable: answered directly from the calculators. `amountIsPrice`: the amount is a home price, not a loan. */
  | { kind: "mortgage_payment"; amountCents?: number; amountIsPrice?: boolean }
  | { kind: "documents" }
  | { kind: "approvals" }
  /** "¿Qué hago ahora?" */
  | { kind: "next_step" }
  /** "¿Cómo voy?": how the 90-day plan is going. */
  | { kind: "progress" }
  | { kind: "greeting" }
  | { kind: "thanks" }
  | { kind: "unknown" };

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!.,;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const RULES: { kind: Intent["kind"]; re: RegExp }[] = [
  // Before the missions: "¿cómo va mi plan de 90 días?" asks about it, and doesn't start another.
  { kind: "progress", re: /\b(como (va|llevo) (el|mi) plan|como (voy|vamos|lo llevo)( con (el|mi) plan| hasta ahora| de momento)?$|como (voy|vamos) con (los |mis |el )?ahorros?$|que tal (voy|vamos|va (el|mi) plan)|voy (bien|al dia)$|mi progreso|en que semana (estoy|voy|estamos)|how am i doing|how are we doing|how.?s (my|the) plan|how is (my|the) plan|my progress|which week am i)\b|\bam i on track( with (my|the) (plan|savings))?$/ },
  { kind: "next_step", re: /^(y )?que me falta$|\b(que (hago|hacemos|me toca|nos toca|toca|tengo que hacer|tenemos que hacer|debo hacer|deberia hacer)( hacer)?( ahora( mismo)?| hoy| esta semana| primero| despues)?$|(siguiente|proximo) paso|por donde (empiezo|empezamos|sigo)( ahora| hoy)?( con (el|mi) plan)?$|ahora que$|que (tengo|hay|me queda) pendiente$|que me (falta|queda) por hacer|what (do|should|can) (i|we) (need to |have to )?do( now| next| today| first| this week)?$|what now$|(what.?s|what is) next( (in|on|with) (my|the) plan)?$|next step|where do i start( today| now)?( (in|on|with) (my|the) plan)?$|what.?s left to do)/ },
  { kind: "approvals", re: /\b(aprobaci|aprobar|pendiente de aprobar|approv|waiting for (my )?approval|pending)/ },
  { kind: "documents", re: /\b(documento|documentacion|subir|nomina|declaracion de la renta|irpf|vida laboral|extracto|dni|nie|upload|document|payslip|tax return|bank statement)/ },
  { kind: "deposit_needed", re: /\b(entrada|deposito|down ?payment|deposit)\b/ },
  { kind: "mortgage_ready_90", re: /\b(90 dias|90 days|noventa dias|ninety days|mortgage[- ]ready|plan de (la )?hipoteca)/ },
  { kind: "mortgage_readiness", re: /\b(estoy (list[oa]|preparad[oa])|estamos list|listo para (una |la )?hipoteca|lista para (una |la )?hipoteca|preparad[oa] para (una |la )?hipoteca|ready for a mortgage|am i ready|are we ready|mortgage ready)\b/ },
  { kind: "mortgage_payment", re: /\b(cuota (de (la )?)?(hipoteca|prestamo)|cuota mensual|cuanto (pagaria|pagare|pagariamos|tendria que pagar|me saldria|saldria)|pago mensual|mensualidad|fijo o variable|variable o fijo|tipo (fijo|variable)|euribor|monthly (payment|repayment)s?|how much would (i|we) (pay|repay)|mortgage repayments?|fixed or variable|variable or fixed|(fixed|variable)[- ]rate)\b/ },
  { kind: "emergency_fund", re: /\b(emergencia|colchon|fondo de reserva|emergency|rainy day)\b/ },
  { kind: "cut_spending", re: /\b(recort|reduc\w* (mis |los )?gastos|gastar menos|ahorrar( \S+){1,3} al mes|ayudame a ahorrar|quiero ahorrar|(empiezo|empezar|empezamos) a ahorrar|ahorrar mas|bajar (mis |los )?gastos|cut|reduce (my )?spend|spend less|save( \S+){1,3} (a|per) month|help me save|save more|lower (my )?(bills|spending))/ },
  { kind: "home_affordability", re: /\b(puedo comprar|podria comprar|puedo permitirme|me puedo permitir|me llega para|cuanta hipoteca|cuanto me (prestar|dar)\w*|cuanto (dinero )?me (prestar|dar)\w*|hasta cuanto puedo (gastar|pagar|permitirme)|can i (buy|afford)|could i (buy|afford)|afford|how much (of a )?mortgage|how much (can|could) (i|we) borrow)\b/ },
  { kind: "greeting", re: /^(hola|buenas|buenos dias|buenas tardes|hey|hi|hello|good (morning|afternoon|evening))\b/ },
  { kind: "thanks", re: /\b(gracias|thanks|thank you|cheers)\b/ },
];

const HOME_WORDS = /\b(casa|piso|vivienda|apartamento|home|house|flat|apartment|property)\b/;
const LOAN_WORDS = /\b(hipoteca|prestamo|mortgage|loan)\b/;

export function classifyIntent(text: string): Intent {
  const t = norm(text);
  const amounts = extractEuroAmounts(text);
  const first = amounts[0];

  for (const rule of RULES) {
    if (!rule.re.test(t)) continue;
    switch (rule.kind) {
      case "home_affordability":
      case "deposit_needed":
        return { kind: rule.kind, ...(first ? { priceCents: first } : {}) };
      case "cut_spending":
        return { kind: "cut_spending", targetMonthlyCents: first && first <= 1_000_000 ? first : 20_000 };
      case "mortgage_payment": {
        // A loan or a price, not a monthly figure: €10,000 or more.
        const amount = amounts.find((a) => a >= 1_000_000);
        if (!amount) return { kind: "mortgage_payment" };
        return { kind: "mortgage_payment", amountCents: amount, amountIsPrice: HOME_WORDS.test(t) && !LOAN_WORDS.test(t) };
      }
      case "emergency_fund":
        return { kind: "emergency_fund", targetCents: first ?? 1_000_000 };
      default:
        return { kind: rule.kind } as Intent;
    }
  }
  // "¿Y una de 250.000 €?" / "a €300,000 flat" — a price next to a home word.
  if (first && first >= 2_000_000 && (HOME_WORDS.test(t) || /\b(y una|and one|what about)\b/.test(t))) {
    return { kind: "home_affordability", priceCents: first };
  }
  return { kind: "unknown" };
}

export const SUGGESTED_PROMPTS = {
  es: [
    "¿Qué hago ahora?",
    "¿Puedo comprar una casa de 220.000 €?",
    "¿Cuánta entrada necesito?",
    "Recorta 200 €/mes de mis gastos",
    "¿Estoy listo para una hipoteca?",
    "¿Cuánto pagaría al mes por una hipoteca de 200.000 €?",
    "¿Qué documentos me faltan?",
    "Quiero un fondo de emergencia de 10.000 €",
    "¿Cómo va mi plan?",
    "¿Qué tengo pendiente de aprobar?",
  ],
  en: [
    "What should I do now?",
    "Can I buy a €220,000 home?",
    "How much deposit do I need?",
    "Cut €200/month from my spending",
    "Am I ready for a mortgage?",
    "How much would I pay a month on a €200,000 mortgage?",
    "Which documents am I missing?",
    "I want a €10,000 emergency fund",
    "How's my plan going?",
    "What's waiting for my approval?",
  ],
} as const;
