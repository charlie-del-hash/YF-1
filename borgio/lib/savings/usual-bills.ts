import type { RecurringCostInput } from "../calculators/savings";

export const COST_CATEGORIES = ["streaming", "music", "software", "gym", "telecom", "utilities", "insurance", "transport", "delivery", "shopping", "loan", "other"] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];
export type UsualBill = { category: CostCategory; essential: RecurringCostInput["essential"] };

/** What people can't simply cancel, such as a travel pass or car insurance, starts as essential. The user can change it. */
const ESSENTIAL: readonly CostCategory[] = ["telecom", "utilities", "insurance", "transport"];
export const startsEssential = (category: CostCategory) => ESSENTIAL.includes(category);

/** The usual bills, to start a list from. */
export const USUAL_BILLS: UsualBill[] = ([...ESSENTIAL, "streaming", "music", "gym"] as const).map((category) => ({ category, essential: startsEssential(category) }));
