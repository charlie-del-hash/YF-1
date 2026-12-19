import "server-only";
import type { Phraser } from "@/lib/agents/engine";

/**
 * The LLM provider interface (DECISIONS.md D7). With no ANTHROPIC_API_KEY,
 * every message is the scripted text, word for word. The Anthropic phraser is
 * wired in milestone 5; it may only rephrase, never introduce a number.
 */
export const scriptedPhraser: Phraser = async (p) => p.text;

export function getPhraser(): Phraser {
  return scriptedPhraser;
}
