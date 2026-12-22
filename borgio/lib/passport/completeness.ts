import {
  PASSPORT_FIELDS,
  PASSPORT_FIELD_KEYS,
  PASSPORT_SECTIONS,
  appliesTo,
  type PassportFieldKey,
  type PassportFields,
  type PassportSection,
} from "./fields";

export type Completeness = {
  /** 0–100: weighted share of fields that have a value. */
  score: number;
  filled: number;
  total: number;
  /** 0–100: weighted share of filled fields backed by a document or a bank. */
  verifiedScore: number;
  missingCritical: PassportFieldKey[];
  bySection: Record<PassportSection, { filled: number; total: number }>;
};

export function completeness(fields: PassportFields): Completeness {
  let weightTotal = 0;
  let weightFilled = 0;
  let weightVerified = 0;
  let filled = 0;
  let total = 0;
  const missingCritical: PassportFieldKey[] = [];
  const bySection = Object.fromEntries(
    PASSPORT_SECTIONS.map((s) => [s, { filled: 0, total: 0 }]),
  ) as Completeness["bySection"];

  for (const key of PASSPORT_FIELD_KEYS) {
    const def = PASSPORT_FIELDS[key];
    const rec = fields[key];
    // Nobody is asked for what doesn't apply to them, so it can't hold their score down.
    if (rec === undefined && !appliesTo(key, fields)) continue;
    total += 1;
    weightTotal += def.weight;
    bySection[def.section].total += 1;
    if (rec !== undefined) {
      filled += 1;
      weightFilled += def.weight;
      bySection[def.section].filled += 1;
      if (rec.confidence !== "self_reported") weightVerified += def.weight;
    } else if ("mortgageCritical" in def && def.mortgageCritical) {
      missingCritical.push(key);
    }
  }

  return {
    score: Math.round((weightFilled / weightTotal) * 100),
    filled,
    total,
    verifiedScore: weightFilled === 0 ? 0 : Math.round((weightVerified / weightFilled) * 100),
    missingCritical,
    bySection,
  };
}
