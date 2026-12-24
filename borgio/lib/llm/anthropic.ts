import "server-only";
/**
 * Claude, used for two narrow jobs (DECISIONS.md D7):
 *   1. rephrasing a scripted agent message so it reads naturally, and
 *   2. classifying a chat message the rules didn't recognise.
 * It never computes or chooses a number: rephrasings go through guard.ts,
 * and an extracted amount is kept only if the user literally typed it.
 *
 * Configured by ANTHROPIC_API_KEY (and optionally BORGIO_LLM_MODEL). Without a
 * key none of this runs and every message is the scripted text.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Locale } from "@/lib/i18n/types";
import { LLM_INTENTS } from "./intents";

const MODEL = process.env.BORGIO_LLM_MODEL || "claude-opus-5-5";

let client: Anthropic | null = null;
function anthropic() {
  // Short timeout, one retry: these calls sit inside a user's request.
  client ??= new Anthropic({ timeout: 8_000, maxRetries: 1 });
  return client;
}

export function llmConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

const PHRASE_SYSTEM = `You rewrite short messages from a personal-finance assistant called Borgio so they read naturally in the user's language.
Rules:
- Keep the meaning exactly. Do not add advice, promises or recommendations.
- Use only the figures given. Do not add, remove, round or recalculate any number; copy each figure exactly as written.
- Keep it to at most three short sentences. Plain text, no markdown, no emojis.
- Borgio is not a bank and does not give regulated financial advice; never imply otherwise.
Reply with the rewritten message only.`;

/** Returns a natural rewording, or null on refusal, error or empty output. The caller must still run the guard. */
export async function rephrase(input: { text: string; facts: string[]; locale: Locale }): Promise<string | null> {
  try {
    const res = await anthropic().beta.messages.create({
      model: MODEL,
      max_tokens: 400,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: PHRASE_SYSTEM,
      messages: [
        {
          role: "user",
          content: `Language: ${input.locale === "en" ? "English" : "Spanish (Spain)"}\nFigures you may use: ${input.facts.join(" | ") || "(none)"}\nMessage:\n${input.text}`,
        },
      ],
    });
    if (res.stop_reason === "refusal") return null;
    const text = res.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("")
      .trim();
    return text || null;
  } catch (error) {
    if (error instanceof Anthropic.APIError) console.warn(`LLM rephrase failed (${error.status ?? "network"})`);
    else console.warn("LLM rephrase failed");
    return null;
  }
}

export { LLM_INTENTS };

const IntentSchema = z.object({
  intent: z.enum(LLM_INTENTS),
  amount_eur: z.number().nullable(),
});

const CLASSIFY_SYSTEM = `Classify a message sent to Borgio, a Spanish personal-finance assistant, into one intent:
home_affordability (can I buy/afford a home of some price), deposit_needed (how much deposit/down payment), mortgage_readiness (am I ready for a mortgage), mortgage_ready_90 (start the 90-day mortgage plan), cut_spending (cut or reduce monthly spending), emergency_fund (build an emergency fund), documents (documents to upload or missing), approvals (what is waiting for my approval), next_step (what should I do now, what is next), progress (how am I doing, how is my plan going), greeting, unknown.
amount_eur: the euro amount the user wrote, as a plain number (220.000 € -> 220000), or null if they wrote none. Never infer an amount.`;

/** Fallback classifier for messages the rules didn't match. Null on any failure. */
export async function classifyWithLlm(text: string): Promise<z.infer<typeof IntentSchema> | null> {
  try {
    const res = await anthropic().beta.messages.parse({
      model: MODEL,
      max_tokens: 200,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(IntentSchema) },
      system: CLASSIFY_SYSTEM,
      messages: [{ role: "user", content: text.slice(0, 1000) }],
    });
    if (res.stop_reason === "refusal") return null;
    return res.parsed_output ?? null;
  } catch {
    return null;
  }
}
