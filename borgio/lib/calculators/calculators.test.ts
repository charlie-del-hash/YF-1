import { describe, expect, it } from "vitest";
import { luciaPassportAsOf, LUCIA_RECURRING_COSTS } from "@/lib/demo/lucia";
import { affordability, assessPurchase, availableForPurchase } from "./affordability";
import { DEFAULT_ASSUMPTIONS, withAssumptions } from "./assumptions";
import { compareFixedVariable, effectiveTermYears, loanSummary, maxPrincipalForPayment, monthlyPayment, purchaseCash } from "./mortgage";
import { coverageGaps, mortgageReadiness, ninetyDayPlan, requiredDocuments } from "./readiness";
import { type ApprovedCut, cutsToCount, emergencyFundPlan, findSpendingCuts, investmentProjection, monthlyAmount, monthlySurplus, monthsToGoal } from "./savings";

const A = DEFAULT_ASSUMPTIONS;
const eur = (n: number) => Math.round(n * 100);

describe("monthlyPayment (French amortisation)", () => {
  it("matches standard reference values", () => {
    expect(monthlyPayment(eur(100_000), 0.03, 30)).toBe(eur(421.6)); // 421,60 €
    expect(monthlyPayment(eur(200_000), 0.05, 30)).toBe(eur(1073.64)); // 1.073,64 €
    expect(monthlyPayment(eur(150_000), 0.04, 25)).toBe(eur(791.76)); // 791,76 €
  });
  it("handles a zero rate as straight division", () => {
    expect(monthlyPayment(eur(150_000), 0, 25)).toBe(eur(500));
  });
  it("is zero for no loan", () => {
    expect(monthlyPayment(0, 0.03, 30)).toBe(0);
  });
  it("inverts with maxPrincipalForPayment to within a euro", () => {
    const p = monthlyPayment(eur(176_000), 0.029, 30);
    const back = maxPrincipalForPayment(p, 0.029, 30);
    // Rounding the payment to the cent moves the principal by up to ~€1.20 (0.5¢ × annuity factor).
    expect(Math.abs(back - eur(176_000))).toBeLessThan(150);
  });
  it("total interest = payments − principal", () => {
    const s = loanSummary(eur(100_000), 0.03, 30);
    expect(s.totalPaidCents).toBe(eur(421.6) * 360);
    expect(s.totalInterestCents).toBe(eur(421.6) * 360 - eur(100_000));
  });
});

describe("purchase cash and terms", () => {
  it("needs 20% deposit plus ~10% costs for a €220,000 home", () => {
    const c = purchaseCash(eur(220_000), A);
    expect(c.loanCents).toBe(eur(176_000));
    expect(c.depositCents).toBe(eur(44_000));
    expect(c.costsCents).toBe(eur(22_000));
    expect(c.cashNeededCents).toBe(eur(66_000));
  });
  it("caps the term at the lender's maximum age", () => {
    expect(effectiveTermYears(30, 34, A)).toBe(30);
    expect(effectiveTermYears(30, 55, A)).toBe(20);
    expect(effectiveTermYears(30, undefined, A)).toBe(30);
  });
  it("clamps nonsense assumptions", () => {
    const a = withAssumptions({ maxLtv: 2, euribor12m: Number.NaN });
    expect(a.maxLtv).toBe(0.95);
    expect(a.euribor12m).toBe(-0.01);
  });
});

describe("affordability and the €220,000 question (Lucía)", () => {
  const base = {
    netMonthlyIncomeCents: eur(2650),
    monthlyDebtCents: eur(180),
    availableSavingsCents: availableForPurchase(eur(67_500), eur(3_000)),
    annualRate: A.fixedRate,
    termYears: 30,
    assumptions: A,
  };

  it("keeps the emergency fund out of the deposit", () => {
    expect(base.availableSavingsCents).toBe(eur(64_500));
  });

  it("finds she is €1,500 short in cash, and a stretch under stress", () => {
    const r = assessPurchase({ ...base, priceCents: eur(220_000) });
    expect(r.cashGapCents).toBe(eur(1_500));
    expect(r.monthlyPaymentCents).toBe(eur(732.56)); // 732,5648 € to 50 digits
    expect(r.debtToIncome).toBeCloseTo(0.3444, 3);
    expect(r.stress.annualRate).toBeCloseTo(0.049, 10);
    expect(r.stress.debtToIncome).toBeGreaterThan(0.4);
    expect(r.verdict).toBe("not_yet");
    expect(r.reasons).toEqual(["cash_gap", "stress_over_stretch"]);
    expect(r.totalCostCents).toBe(r.monthlyPaymentCents * 360 + eur(44_000) + eur(22_000));
  });

  it("becomes 'stretch' once the cash is there", () => {
    const r = assessPurchase({ ...base, availableSavingsCents: eur(66_000), priceCents: eur(220_000) });
    expect(r.cashGapCents).toBe(0);
    expect(r.verdict).toBe("stretch");
  });

  it("is limited by savings, not income", () => {
    const a = affordability(base);
    expect(a.maxMonthlyPaymentCents).toBe(Math.floor(eur(2650) * 0.35) - eur(180));
    expect(a.limitedBy).toBe("savings");
    expect(a.maxPriceBySavingsCents).toBe(Math.floor(eur(64_500) / 0.3));
    expect(a.maxPriceCents).toBe(a.maxPriceBySavingsCents);
  });

  it("says not yet with no income at all", () => {
    const r = assessPurchase({ ...base, netMonthlyIncomeCents: 0, priceCents: eur(100_000) });
    expect(r.verdict).toBe("not_yet");
    expect(r.reasons).toContain("no_income");
  });

  it("compares fixed and variable with the editable Euribor", () => {
    const c = compareFixedVariable(eur(176_000), 30, A);
    expect(c.variable.annualRate).toBeCloseTo(0.03, 10);
    expect(c.fixed.annualRate).toBe(0.029);
    expect(c.monthlyDifferenceCents).toBeGreaterThan(0);
    const cheaperEuribor = compareFixedVariable(eur(176_000), 30, withAssumptions({ euribor12m: 0.01 }));
    expect(cheaperEuribor.monthlyDifferenceCents).toBeLessThan(0);
    expect(c.variableStressed.monthlyPaymentCents).toBe(monthlyPayment(eur(176_000), 0.05, 30));
  });
});

describe("readiness and the 90-day plan", () => {
  const fields = luciaPassportAsOf(new Date("2026-12-19T12:00:00Z"));

  it("finds Lucía's actual gaps", () => {
    const r = mortgageReadiness({ fields, documentTypes: ["payslip"], emergencyReserveCents: eur(3000), assumptions: A });
    expect(r.assessable).toBe(true);
    expect(r.targetPriceCents).toBe(eur(220_000));
    expect(r.monthlySurplusCents).toBe(eur(360));
    expect(r.gaps.map((g) => g.kind)).toEqual(["deposit", "stress", "documents"]);
    expect(r.gaps[0].amountCents).toBe(eur(1_500));
    expect(r.missingDocs).toEqual(["id_document", "tax_return", "work_history", "bank_statement"]);
    expect(r.verdict).toBe("not_yet");
    expect(r.score).toBe(100 - 25 - 8 - 8);
  });

  it("cannot assess without income, savings and debts", () => {
    const r = mortgageReadiness({ fields: {}, documentTypes: [], emergencyReserveCents: 0, assumptions: A });
    expect(r.assessable).toBe(false);
    expect(r.verdict).toBe("unknown");
    expect(r.gaps[0]).toMatchObject({ kind: "data", severity: "blocker" });
  });

  it("plans the deposit gap at €500/month", () => {
    const r = mortgageReadiness({ fields, documentTypes: ["payslip"], emergencyReserveCents: eur(3000), assumptions: A });
    expect(ninetyDayPlan(r).monthlySavingNeededCents).toBe(eur(500));
  });
});

describe("readiness edge: closability", () => {
  const fields = luciaPassportAsOf(new Date("2026-12-19T12:00:00Z"));
  const r = mortgageReadiness({ fields, documentTypes: ["payslip"], emergencyReserveCents: eur(3000), assumptions: A });

  it("is not closable on €360/month, and suggests the cut-spending mission", () => {
    const plan = ninetyDayPlan(r);
    expect(plan.depositClosable).toBe(false);
    expect(plan.projectedGapAt90Cents).toBe(eur(1_500) - eur(360) * 3);
    const week2 = plan.weeks.find((w) => w.week === 2)!;
    expect(week2.tasks.map((t) => t.key)).toContain("runCutSpending");
  });

  it("is closable once ~€200/month of cuts are approved", () => {
    const plan = ninetyDayPlan(r, { cutsMonthlyCents: eur(200) });
    expect(plan.depositClosable).toBe(true);
    expect(plan.projectedGapAt90Cents).toBe(0);
    expect(plan.weeks.flatMap((w) => w.tasks).map((t) => t.key)).not.toContain("runCutSpending");
  });

  const tasksOf = (plan: ReturnType<typeof ninetyDayPlan>) => plan.weeks.flatMap((w) => w.tasks.map((t) => ({ week: w.week, ...t })));

  it("never asks anyone to transfer more than they have left each month", () => {
    const plan = ninetyDayPlan(r, { potentialCutsMonthlyCents: eur(155) });
    const tasks = tasksOf(plan);
    // 500 € a month would close the gap; 360 € is what's left.
    expect(plan.monthlySavingNeededCents).toBe(eur(500));
    expect(tasks.find((t) => t.key === "automateSaving")?.params).toEqual({ amount: eur(360) });
    expect(tasks.filter((t) => t.key === "checkSavings").map((t) => t.params?.amount)).toEqual([eur(360), eur(720), eur(1080)]);
    expect(tasks.find((t) => t.key === "runCutSpending")?.params).toEqual({ amount: eur(150) });
    expect(plan.reachable).toBe(true); // with the cuts
    expect(tasks.find((t) => t.key === "considerLowerPrice")?.week).toBe(3);
  });

  it("says a gap can't close in 90 days, and puts the lower price in week 1", () => {
    const modest = { ...fields, "employment.net_monthly_income": { ...fields["employment.net_monthly_income"]!, value: eur(2_000) }, "accounts.liquid_savings": { ...fields["accounts.liquid_savings"]!, value: eur(20_000) }, "expenses.essential_monthly": { ...fields["expenses.essential_monthly"]!, value: eur(1_000) }, "expenses.discretionary_monthly": { ...fields["expenses.discretionary_monthly"]!, value: eur(420) } };
    const far = mortgageReadiness({ fields: modest, documentTypes: [], emergencyReserveCents: 0, assumptions: A });
    const plan = ninetyDayPlan(far, { potentialCutsMonthlyCents: eur(105) });
    const tasks = tasksOf(plan);
    expect(plan.reachable).toBe(false);
    expect(tasks.find((t) => t.key === "automateSaving")?.params).toEqual({ amount: eur(400) });
    expect(tasks.find((t) => t.key === "runCutSpending")?.params).toEqual({ amount: eur(200) }); // not 14.950 €
    expect(tasks.find((t) => t.key === "considerLowerPrice")).toMatchObject({ week: 1, params: { price: eur(71_000) } }); // 26% of 71.153 € plus 1.500 € is 20.000 €; rounded down
    expect(plan.projectedGapAt90Cents).toBe(eur(39_400) - eur(1_200));
  });

  it("asks for no transfer, and checks none, when nothing is left at the end of the month", () => {
    const tight = { ...fields, "expenses.essential_monthly": { ...fields["expenses.essential_monthly"]!, value: eur(2_600) } };
    const keys = tasksOf(ninetyDayPlan(mortgageReadiness({ fields: tight, documentTypes: [], emergencyReserveCents: eur(3000), assumptions: A }))).map((t) => t.key);
    expect(keys).not.toContain("automateSaving");
    expect(keys).not.toContain("checkSavings");
    expect(keys).toContain("runCutSpending");
  });

  it("doesn't call it saving when approved cuts still leave them short", () => {
    const over = { ...fields, "expenses.essential_monthly": { ...fields["expenses.essential_monthly"]!, value: eur(1_490 + 560) } }; // 200 € short a month
    const short = mortgageReadiness({ fields: over, documentTypes: [], emergencyReserveCents: eur(3000), assumptions: A });
    expect(short.monthlySurplusCents).toBe(eur(-200));
    const plan = ninetyDayPlan(short, { cutsMonthlyCents: eur(150), potentialCutsMonthlyCents: eur(600) });
    expect(plan.monthlyTransferCents).toBe(0);
    expect(plan.projectedGapAt90Cents).toBe(eur(1_500));
    expect(plan.monthsToClose).toBeNull();
    expect(plan.reachable).toBe(true); // 550 € a month once those cuts are made too
    expect(ninetyDayPlan(short, { potentialCutsMonthlyCents: eur(600) }).reachable).toBe(false); // 400 € isn't enough
  });

  it("asks what they spend instead of assuming it's nothing", () => {
    const unknown = { ...fields };
    delete unknown["expenses.discretionary_monthly"];
    const plan = ninetyDayPlan(mortgageReadiness({ fields: unknown, documentTypes: [], emergencyReserveCents: eur(3000), assumptions: A }));
    const keys = tasksOf(plan).map((t) => t.key);
    expect(plan.monthlyTransferCents).toBe(0);
    expect(keys).toEqual(expect.arrayContaining(["addSpending", "automateWhatsLeft"]));
    expect(keys).not.toContain("automateSaving");
    expect(keys).not.toContain("checkSavings");
  });

  it("suggests no price that isn't a home's, and says how long saving would take", () => {
    const poor = { ...fields, "accounts.liquid_savings": { ...fields["accounts.liquid_savings"]!, value: eur(8_000) } }; // 5.000 € after the reserve: a 13.461 € home
    const plan = ninetyDayPlan(mortgageReadiness({ fields: poor, documentTypes: [], emergencyReserveCents: eur(3000), assumptions: A }), { potentialCutsMonthlyCents: 0 });
    expect(plan.reachable).toBe(false);
    expect(tasksOf(plan).map((t) => t.key)).not.toContain("considerLowerPrice");
    expect(plan.monthsToClose).toBe(Math.ceil(54_400 / 360));
    const indebted = { ...fields, "employment.net_monthly_income": { ...fields["employment.net_monthly_income"]!, value: eur(1_300) }, "debts.monthly_payments": { ...fields["debts.monthly_payments"]!, value: eur(460) } };
    expect(tasksOf(ninetyDayPlan(mortgageReadiness({ fields: indebted, documentTypes: [], emergencyReserveCents: eur(3000), assumptions: A }))).map((t) => t.key)).not.toContain("reduceDti");
  });

  it("doesn't make a task of time passing in the job", () => {
    const fresh = { ...fields, "employment.tenure_months": { ...fields["employment.tenure_months"]!, value: 4 } };
    const newJob = mortgageReadiness({ fields: fresh, documentTypes: [], emergencyReserveCents: eur(3000), assumptions: A });
    expect(newJob.gaps.map((g) => g.kind)).toContain("tenure");
    expect(tasksOf(ninetyDayPlan(newJob)).map((t) => t.key)).not.toContain("tenureWait");
  });

  it("asks for each missing document in week 1 and ends with a final check", () => {
    const plan = ninetyDayPlan(r);
    const week1 = plan.weeks[0];
    expect(week1.week).toBe(1);
    expect(week1.tasks.filter((t) => t.key === "uploadDoc")).toHaveLength(4);
    expect(plan.weeks.at(-1)).toMatchObject({ week: 13 });
  });

  it("knows which documents each employment type needs", () => {
    expect(requiredDocuments("self_employed")).not.toContain("payslip");
    expect(requiredDocuments("permanent")).toContain("payslip");
  });
});

describe("savings and spending", () => {
  const costs = LUCIA_RECURRING_COSTS.map((c, i) => ({
    id: `c${i}`,
    name: c.name,
    category: c.category,
    amountCents: c.amount_cents,
    frequency: c.frequency,
    essential: c.essential,
    status: "active" as const,
  }));

  it("computes the monthly surplus", () => {
    expect(
      monthlySurplus({ netMonthlyIncomeCents: eur(2650), essentialMonthlyCents: eur(1490), discretionaryMonthlyCents: eur(620), monthlyDebtCents: eur(180) }),
    ).toBe(eur(360));
  });

  it("finds at least €200/month of concrete cuts for Lucía, biggest first, never the loan", () => {
    const r = findSpendingCuts(costs, { targetMonthlyCents: eur(200), discretionaryMonthlyCents: eur(620) });
    expect(r.reachedTarget).toBe(true);
    expect(r.totalMonthlyCents).toBeGreaterThanOrEqual(eur(200));
    const savings = r.actions.map((a) => a.monthlySavingCents);
    expect(savings).toEqual([...savings].sort((x, y) => y - x));
    expect(r.actions.map((a) => a.kind)).toEqual([
      "cap_discretionary",
      "renegotiate_telecom",
      "switch_gym",
      "cancel_duplicate_streaming",
      "cancel_duplicate_streaming",
    ]);
    // €125,00 + €32,00 + €24,90 + €10,99 + €9,99
    expect(r.totalMonthlyCents).toBe(eur(202.88));
    expect(r.allCandidates.some((a) => a.costName === "Préstamo coche")).toBe(false);
    // Keeps Netflix (the most expensive streaming), suggests cancelling HBO Max first.
    expect(r.actions.find((a) => a.kind === "cancel_duplicate_streaming")?.costName).toBe("HBO Max");
  });

  it("reports honestly when the target can't be reached", () => {
    const r = findSpendingCuts(costs.slice(0, 2), { targetMonthlyCents: eur(500), discretionaryMonthlyCents: 0 });
    expect(r.reachedTarget).toBe(false);
    expect(r.totalMonthlyCents).toBe(eur(10.99));
  });

  it("normalises yearly costs", () => {
    expect(monthlyAmount({ amountCents: eur(49.9), frequency: "yearly" })).toBe(416);
  });

  it("plans the emergency fund", () => {
    const p = emergencyFundPlan({ targetCents: eur(10_000), savedCents: eur(3_000), monthlyCents: eur(560), essentialMonthlyCents: eur(1490) });
    expect(p.remainingCents).toBe(eur(7_000));
    expect(p.monthsToGoal).toBe(13);
    expect(p.coverageMonths).toBe(2);
    expect(monthsToGoal(100, 0)).toBe(Infinity);
    expect(monthsToGoal(0, 0)).toBe(0);
  });

  it("projects investments with contributions and inflation", () => {
    const pts = investmentProjection({ initialCents: eur(1000), monthlyCents: eur(100), annualReturn: 0, years: 2, inflation: 0 });
    expect(pts.at(-1)).toMatchObject({ year: 2, contributedCents: eur(3400), valueCents: eur(3400) });
    const grown = investmentProjection({ initialCents: eur(10_000), monthlyCents: 0, annualReturn: 0.05, years: 10, inflation: 0.02 });
    expect(grown.at(-1)!.valueCents).toBeCloseTo(eur(10_000) * Math.pow(1.05, 10), -2);
    expect(grown.at(-1)!.realValueCents).toBeLessThan(grown.at(-1)!.valueCents);
  });
});

describe("coverage gaps", () => {
  it("flags home and life cover for someone buying with a mortgage", () => {
    const gaps = coverageGaps(luciaPassportAsOf(new Date("2026-12-19T12:00:00Z")));
    expect(gaps.map((g) => g.kind)).toEqual(["home_for_mortgage", "life_for_mortgage"]);
  });
});

describe("approved cuts on top of the spending in the Passport", () => {
  const cut = (over: Partial<ApprovedCut> = {}): ApprovedCut => ({ amountCents: 2_000, savedCents: null, dropped: false, doneOn: null, spendingOn: "2026-12-01", ...over });

  it("counts a cut until the spending figure is newer than the day it was made", () => {
    expect(cutsToCount([cut()])).toBe(2_000); // Still to be made: no figure can include it.
    expect(cutsToCount([cut({ spendingOn: "2026-12-30" })])).toBe(2_000);
    expect(cutsToCount([cut({ doneOn: "2026-12-10" })])).toBe(2_000); // The figure is from before.
    expect(cutsToCount([cut({ doneOn: "2026-12-10", spendingOn: "2026-12-30" })])).toBe(0); // Already in the figure.
    expect(cutsToCount([cut({ doneOn: "2026-12-10", spendingOn: "2026-12-10" })])).toBe(2_000); // Signed up, cut and done in one sitting.
    expect(cutsToCount([cut({ doneOn: "2026-12-10", spendingOn: null })])).toBe(2_000);
  });

  it("counts what was really saved, and nothing for a cut that was dropped", () => {
    expect(cutsToCount([cut({ savedCents: 700, doneOn: "2026-12-10" }), cut({ dropped: true, doneOn: "2026-12-10" }), cut()])).toBe(2_700);
    expect(cutsToCount([])).toBe(0);
  });
});
