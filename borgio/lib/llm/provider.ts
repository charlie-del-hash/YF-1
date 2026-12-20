import "server-only";
import type { Phraser } from "@/lib/agents/engine";
import { llmConfigured, rephrase } from "./anthropic";
import { guardRephrasing } from "./guard";

/**
 * The LLM provider interface (DECISIONS.md D7). Without ANTHROPIC_API_KEY,
 * every message is the scripted text, word for word. With a key, mission
 * results are rephrased by Claude and kept only if the guard finds no number
 * the calculators didn't produce. Kick-off and approval messages stay
 * scripted: they are short, and an approval is no place for creative wording.
 */
export const scriptedPhraser: Phraser = async (p) => p.text;

const llmPhraser: Phraser = async (p) => {
  if (p.purpose !== "result") return p.text;
  const candidate = await rephrase({ text: p.text, facts: p.facts, locale: p.locale });
  if (!candidate) return p.text;
  const checked = guardRephrasing(candidate, p.text, p.facts);
  return checked.ok ? checked.text : p.text;
};

export function getPhraser(): Phraser {
  return llmConfigured() ? llmPhraser : scriptedPhraser;
}
