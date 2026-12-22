import type { RecurringCostInput } from "../calculators/savings";

export const COST_CATEGORIES = ["streaming", "music", "software", "gym", "telecom", "utilities", "insurance", "transport", "delivery", "shopping", "loan", "other"] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];
export type UsualBill = { category: CostCategory; essential: RecurringCostInput["essential"] };

/**
 * The usual bills, to start a list from. The ones people can't simply cancel
 * (a travel pass, car or home insurance) start as essential, so the Savings
 * agent never proposes dropping them. The user can change it.
 */
export const USUAL_BILLS: UsualBill[] = [
  { category: "telecom", essential: true },
  { category: "utilities", essential: true },
  { category: "insurance", essential: true },
  { category: "transport", essential: true },
  { category: "streaming", essential: false },
  { category: "music", essential: false },
  { category: "gym", essential: false },
];
