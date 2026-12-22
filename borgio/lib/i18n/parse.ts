/**
 * Parsing money the way people in Spain type it: "2.650", "2650,50 €",
 * "€220,000", "220k", "220 mil". Returns integer cents, or null.
 */

export function normaliseNumber(raw: string): number | null {
  let s = raw.trim().replace(/\s/g, "");
  if (!s) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // Both present: the later one is the decimal separator.
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma > -1) {
    // "2650,50" decimal; "220,000" thousands (exactly 3 digits after, more than one group or a leading group).
    const after = s.length - lastComma - 1;
    s = after === 3 && /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (lastDot > -1) {
    const after = s.length - lastDot - 1;
    if (after === 3 && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** One amount typed into a money field. */
export function parseEuroInput(text: string): number | null {
  const m = text
    .toLowerCase()
    .replace(/€|eur(os?)?/g, "")
    .trim()
    .match(/^([\d.,\s]+)\s*(k|mil)?$/);
  if (!m) return null;
  const n = normaliseNumber(m[1]);
  if (n === null) return null;
  const mult = m[2] ? 1000 : 1;
  return Math.round(n * mult * 100);
}

/**
 * An answer to a money question, typed the way people answer: a bare amount
 * ("25.000"), or one amount inside a short sentence ("unos 25.000",
 * "25.000 € más o menos"). Two or more amounts are ambiguous: null.
 */
export function parseEuroAnswer(text: string): number | null {
  const direct = parseEuroInput(text);
  if (direct !== null) return direct;
  const amounts = extractEuroAmounts(text);
  return amounts.length === 1 ? amounts[0] : null;
}

/** A whole number inside a short answer ("35", "35 años", "unos 3"). Two or more numbers: null. */
export function parseIntegerAnswer(text: string): number | null {
  const numbers = text.match(/\d+/g);
  return numbers?.length === 1 ? Number(numbers[0]) : null;
}

/** Every euro amount mentioned in free text (chat), in order. */
export function extractEuroAmounts(text: string): number[] {
  const out: number[] = [];
  const re = /(?:€\s*)?(\d[\d.,]*(?:\s\d{3})*)\s*(k|mil(?!l)|€|eur(?:os?)?)?/gi;
  for (const match of text.matchAll(re)) {
    const [whole, num, unit] = match;
    const hasEuro = whole.includes("€") || /eur/i.test(unit ?? "");
    const isK = /^(k|mil)$/i.test(unit ?? "");
    const n = normaliseNumber(num.replace(/\s/g, ""));
    if (n === null) continue;
    const value = n * (isK ? 1000 : 1);
    // Bare small numbers ("3 meses", "90 días") are not money unless marked as such.
    if (!hasEuro && !isK && value < 100) continue;
    out.push(Math.round(value * 100));
  }
  return out;
}
