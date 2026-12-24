/**
 * The rule that keeps money maths deterministic (DECISIONS.md D7): text from a
 * model may not contain any number that the calculators didn't produce. A
 * rephrasing that introduces, drops-and-replaces or "rounds" a figure is
 * thrown away and the scripted text is used instead.
 */

/** Numeric tokens, normalised so "1.500", "1500" and "1,500" compare equal. */
export function numberTokens(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\d(?:[\d.,\u00a0\u202f ]*\d)?/g)) {
    const digits = m[0].replace(/[^\d]/g, "").replace(/^0+(?=\d)/, "");
    if (digits) out.push(digits);
  }
  return out;
}

export type GuardResult = { ok: true; text: string } | { ok: false; reason: "empty" | "too_long" | "new_number" };

export function guardRephrasing(candidate: string, scripted: string, facts: string[]): GuardResult {
  const text = candidate.trim();
  if (!text) return { ok: false, reason: "empty" };
  if (text.length > Math.max(400, scripted.length * 3)) return { ok: false, reason: "too_long" };
  const allowed = new Set([...numberTokens(scripted), ...facts.flatMap(numberTokens)]);
  for (const n of numberTokens(text)) if (!allowed.has(n)) return { ok: false, reason: "new_number" };
  return { ok: true, text };
}

/** An amount a model extracted from the user's words must literally be in those words. */
export function amountWasStated(amountCents: number, statedCents: number[]): boolean {
  return statedCents.includes(amountCents);
}
