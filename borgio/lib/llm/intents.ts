/** Intent names the LLM classifier may return. Kept apart from anthropic.ts so non-server code can import it. */
export const LLM_INTENTS = [
  "home_affordability",
  "deposit_needed",
  "mortgage_readiness",
  "mortgage_ready_90",
  "cut_spending",
  "emergency_fund",
  "documents",
  "approvals",
  "next_step",
  "progress",
  "greeting",
  "unknown",
] as const;
