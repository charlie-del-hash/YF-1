import "server-only";
import { latestOutcomes, listMissions, listTodos, pendingApprovals } from "@/features/missions/queries";
import { getDocuments, getPassport } from "@/features/passport/queries";
import { currentPlan } from "@/features/plan/queries";
import { getRecurringCosts } from "@/features/savings/queries";
import { requireViewer } from "@/lib/auth";
import { nextStep } from "@/lib/next-step";
import { numberField } from "@/lib/passport/fields";

/** Everything the next step depends on, and the step itself. For home, and for "¿qué hago ahora?" in the chat. */
export async function loadStatus() {
  const viewer = await requireViewer("/app");
  const [passport, documents, active, approvals, todos, outcomes, costs, plan] = await Promise.all([
    getPassport(viewer.id),
    getDocuments(),
    listMissions({ statuses: ["running", "waiting_approval", "blocked"], limit: 20 }),
    pendingApprovals(),
    listTodos(),
    latestOutcomes(),
    getRecurringCosts(),
    currentPlan(),
  ]);
  const runningPlan = plan && !plan.view.finished ? plan.view : null;
  const inStatus = (status: string) => active.filter((x) => x.status === status).map((x) => ({ id: x.id, kind: x.kind }));
  const step = nextStep({
    passport,
    documentTypes: documents.map((d) => d.docType),
    canUpload: !viewer.isAnonymous,
    paused: viewer.agentsPaused,
    pendingApprovals: approvals.length,
    working: inStatus("running"),
    blocked: inStatus("blocked"),
    openTodos: todos.filter((t) => t.status !== "done").length,
    hasSpendingData: costs.length > 0 || (numberField(passport, "expenses.discretionary_monthly") ?? 0) > 0,
    planTasks: runningPlan?.mine ?? [],
    waitingTasks: runningPlan?.waiting ?? [],
    skippedDocs: plan?.view.skippedDocs ?? [],
    cutsReviewed: outcomes.cutsReviewed,
    plan: outcomes.plan === "active" && plan?.view.finished ? "finished" : outcomes.plan,
  });
  return { step, passport, active, approvals, todos, plan, runningPlan, targetPriceCents: numberField(passport, "goals.target_home_price") };
}
