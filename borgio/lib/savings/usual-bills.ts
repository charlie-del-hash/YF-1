import type { RecurringCostInput } from "../calculators/savings";

export const COST_CATEGORIES = ["streaming", "music", "software", "gym", "telecom", "utilities", "insurance", "transport", "delivery", "shopping", "loan", "other"] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];
export type UsualBill = { category: CostCategory; essential: RecurringCostInput["essential"] };

/** What people can't simply cancel, such as a travel pass, car insurance or a loan, starts as essential. The user can change it. */
const ESSENTIAL: readonly CostCategory[] = ["telecom", "utilities", "insurance", "transport", "loan"];
export const startsEssential = (category: CostCategory) => ESSENTIAL.includes(category);

/** The usual bills, to start a list from. */
export const USUAL_BILLS: UsualBill[] = (["telecom", "utilities", "insurance", "transport", "streaming", "music", "gym"] as const).map((category) => ({ category, essential: startsEssential(category) }));
