import "server-only";
/**
 * The engine's store on Supabase. Uses the service role (agent state is not
 * writable by users, DECISIONS.md D3), so EVERY query here is filtered by the
 * user id the caller verified with requireViewer(). Never construct this with
 * an id that came from the request body.
 */
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EngineStore, MissionPatch, NewStep, PlanTaskRecord, StepPatch } from "@/lib/agents/store";
import type {
  AgentId,
  AgentPermissions,
  ApprovalAction,
  ApprovalRecord,
  AuditEntry,
  ChatCard,
  DecisionChannel,
  EngineData,
  Evidence,
  GoalRecord,
  JsonObject,
  MissionKind,
  MissionRecord,
  MissionSource,
  MissionStatus,
  StepRecord,
  StepStatus,
  TaskStatus,
} from "@/lib/agents/types";
import { cutsToCount, type ApprovedCut, type RecurringCostInput } from "@/lib/calculators/savings";
import { todayMadrid } from "@/lib/i18n/format";
import { isLocale } from "@/lib/i18n/types";
import type { DocType } from "@/lib/passport/fields";
import { parsePassportFields } from "@/lib/passport/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

type Admin = SupabaseClient<Database>;
type MissionRow = Database["public"]["Tables"]["missions"]["Row"];
type StepRow = Database["public"]["Tables"]["mission_steps"]["Row"];
type ApprovalRow = Database["public"]["Tables"]["approvals"]["Row"];

type Res = { data: unknown; error: { message: string } | null };

/** Throws on error; for queries that always return data. */
function check<R extends Res>(res: R): NonNullable<R["data"]> {
  if (res.error) throw new Error(res.error.message);
  if (res.data === null || res.data === undefined) throw new Error("no data returned");
  return res.data as NonNullable<R["data"]>;
}

/** Throws on error; for .maybeSingle() and writes without a returning clause. */
function maybe<R extends Res>(res: R): R["data"] {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export const toMission = (r: MissionRow): MissionRecord => ({
  id: r.id,
  userId: r.user_id,
  kind: r.kind as MissionKind,
  status: r.status as MissionStatus,
  inputs: (r.inputs ?? {}) as JsonObject,
  result: (r.result ?? null) as JsonObject | null,
  source: r.source as MissionSource,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  completedAt: r.completed_at,
});

export const toStep = (r: StepRow): StepRecord => ({
  id: r.id,
  missionId: r.mission_id,
  userId: r.user_id,
  idx: r.idx,
  key: r.key,
  agent: r.agent as AgentId,
  kind: r.kind as StepRecord["kind"],
  status: r.status as StepStatus,
  output: (r.output ?? null) as JsonObject | null,
  evidence: (r.evidence ?? []) as Evidence[],
  startedAt: r.started_at,
  finishedAt: r.finished_at,
});

export const toApproval = (r: ApprovalRow): ApprovalRecord => ({
  id: r.id,
  userId: r.user_id,
  missionId: r.mission_id,
  stepId: r.step_id,
  agent: r.agent as AgentId,
  action: r.action as ApprovalAction,
  payload: (r.payload ?? {}) as JsonObject,
  status: r.status as ApprovalRecord["status"],
  decidedAt: r.decided_at,
  decidedVia: r.decided_via as DecisionChannel | null,
  createdAt: r.created_at,
});

function stepPatchToRow(p: StepPatch) {
  return {
    ...(p.status !== undefined && { status: p.status }),
    ...(p.output !== undefined && { output: p.output }),
    ...(p.evidence !== undefined && { evidence: p.evidence }),
    ...(p.startedAt !== undefined && { started_at: p.startedAt }),
    ...(p.finishedAt !== undefined && { finished_at: p.finishedAt }),
  };
}

const toPlanTask = (r: { id: string; title_key: string; agent: string; status: string; params: unknown; updated_at: string }): PlanTaskRecord => ({
  id: r.id,
  titleKey: r.title_key,
  agent: r.agent as AgentId,
  status: r.status as TaskStatus,
  params: (r.params ?? {}) as JsonObject,
  updatedAt: r.updated_at,
});

/** The same key always gives the same id (a version 8 UUID). */
function idFrom(key: string): string {
  const h = createHash("sha256").update(key).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export class SupabaseEngineStore implements EngineStore {
  constructor(
    private readonly scopedUserId: string,
    private readonly db: Admin = createAdminClient(),
  ) {}

  private own(userId: string) {
    if (userId !== this.scopedUserId) throw new Error("engine store used for a different user");
  }

  async loadData(userId: string): Promise<EngineData> {
    this.own(userId);
    const [profile, passport, docs, costs, goals, cuts, todos] = await Promise.all([
      this.db.from("profiles").select("locale, is_demo, agents_paused, agent_permissions").eq("id", userId).single(),
      this.db.from("financial_passports").select("fields").eq("user_id", userId).maybeSingle(),
      this.db.from("documents").select("doc_type").eq("user_id", userId),
      this.db.from("recurring_costs").select("*").eq("user_id", userId),
      this.db.from("savings_goals").select("*").eq("user_id", userId),
      this.db.from("missions").select("result").eq("user_id", userId).eq("kind", "cut_spending").eq("status", "completed"),
      this.db.from("agent_tasks").select("status, params, updated_at").eq("user_id", userId).like("title_key", "cuts.%"),
    ]);
    const p = check(profile);
    const fields = parsePassportFields(maybe(passport)?.fields ?? {});
    const essential = new Set((check(costs) ?? []).filter((c) => c.essential).map((c) => c.id));
    // Each approved cut left a to-do that says what became of it.
    const made = (check(todos) ?? []).map((t): ApprovedCut => {
      const p = (t.params ?? {}) as JsonObject;
      const spending = typeof p.costId === "string" && essential.has(p.costId) ? "expenses.essential_monthly" : "expenses.discretionary_monthly";
      return {
        amountCents: typeof p.amount === "number" ? p.amount : 0,
        savedCents: typeof p.saved === "number" ? p.saved : null,
        dropped: p.dropped === true,
        doneOn: t.status === "done" ? todayMadrid(new Date(t.updated_at)) : null,
        spendingOn: fields[spending]?.as_of.slice(0, 10) ?? null,
      };
    });
    const noLonger = made.reduce((sum, c) => sum + c.amountCents, 0) - cutsToCount(made);
    const approvedCuts = (check(cuts) ?? []).reduce((sum, m) => {
      const r = m.result as JsonObject | null;
      return r?.applied === true && typeof r.totalMonthlyCents === "number" ? sum + r.totalMonthlyCents : sum;
    }, 0);
    return {
      locale: isLocale(p.locale) ? p.locale : "es",
      isDemo: p.is_demo,
      paused: p.agents_paused,
      permissions: (p.agent_permissions ?? {}) as AgentPermissions,
      passport: fields,
      documentTypes: [...new Set((check(docs) ?? []).map((d) => d.doc_type as DocType))],
      recurringCosts: (check(costs) ?? []).map(
        (c): RecurringCostInput => ({
          id: c.id,
          name: c.name,
          category: c.category,
          amountCents: c.amount_cents,
          frequency: c.frequency as RecurringCostInput["frequency"],
          essential: c.essential,
          status: c.status as RecurringCostInput["status"],
        }),
      ),
      goals: (check(goals) ?? []).map(
        (g): GoalRecord => ({
          id: g.id,
          kind: g.kind as GoalRecord["kind"],
          name: g.name,
          targetCents: g.target_cents,
          savedCents: g.saved_cents,
          monthlyContributionCents: g.monthly_contribution_cents,
        }),
      ),
      approvedCutsMonthlyCents: Math.max(0, approvedCuts - noLonger),
    };
  }

  async insertMission(userId: string, m: { kind: MissionKind; inputs: JsonObject; source: MissionSource }, steps: NewStep[]) {
    this.own(userId);
    const mission = check(
      await this.db.from("missions").insert({ user_id: userId, kind: m.kind, inputs: m.inputs, source: m.source }).select("*").single(),
    );
    const rows = check(
      await this.db
        .from("mission_steps")
        .insert(steps.map((s) => ({ mission_id: mission.id, user_id: userId, idx: s.idx, key: s.key, agent: s.agent, kind: s.kind })))
        .select("*"),
    );
    return { mission: toMission(mission), steps: rows.map(toStep).sort((a, b) => a.idx - b.idx) };
  }

  async getMission(userId: string, id: string) {
    this.own(userId);
    const row = maybe(await this.db.from("missions").select("*").eq("id", id).eq("user_id", userId).maybeSingle());
    return row ? toMission(row) : null;
  }

  async listMissions(userId: string, statuses: MissionStatus[]) {
    this.own(userId);
    const rows = check(await this.db.from("missions").select("*").eq("user_id", userId).in("status", statuses).order("created_at"));
    return rows.map(toMission);
  }

  async updateMission(userId: string, id: string, patch: MissionPatch) {
    this.own(userId);
    maybe(
      await this.db
        .from("missions")
        .update({
          ...(patch.status !== undefined && { status: patch.status }),
          ...(patch.result !== undefined && { result: patch.result }),
          ...(patch.completedAt !== undefined && { completed_at: patch.completedAt }),
        })
        .eq("id", id)
        .eq("user_id", userId),
    );
  }

  async listSteps(userId: string, missionId: string) {
    this.own(userId);
    const rows = check(await this.db.from("mission_steps").select("*").eq("mission_id", missionId).eq("user_id", userId).order("idx"));
    return rows.map(toStep);
  }

  async updateStep(userId: string, id: string, patch: StepPatch) {
    this.own(userId);
    maybe(await this.db.from("mission_steps").update(stepPatchToRow(patch)).eq("id", id).eq("user_id", userId));
  }

  async transitionStep(userId: string, id: string, from: StepStatus, to: StepStatus, patch: StepPatch = {}) {
    this.own(userId);
    const rows = check(
      await this.db
        .from("mission_steps")
        .update({ ...stepPatchToRow(patch), status: to })
        .eq("id", id)
        .eq("user_id", userId)
        .eq("status", from)
        .select("id"),
    );
    return rows.length === 1;
  }

  async insertApproval(userId: string, a: { missionId: string; stepId: string; agent: AgentId; action: ApprovalAction; payload: JsonObject }) {
    this.own(userId);
    const row = check(
      await this.db
        .from("approvals")
        .insert({ user_id: userId, mission_id: a.missionId, step_id: a.stepId, agent: a.agent, action: a.action, payload: a.payload })
        .select("*")
        .single(),
    );
    return toApproval(row);
  }

  async getApproval(userId: string, id: string) {
    this.own(userId);
    const row = maybe(await this.db.from("approvals").select("*").eq("id", id).eq("user_id", userId).maybeSingle());
    return row ? toApproval(row) : null;
  }

  async decideApproval(userId: string, id: string, status: "approved" | "rejected" | "expired", via: DecisionChannel, at: string) {
    this.own(userId);
    const rows = check(
      await this.db
        .from("approvals")
        .update({ status, decided_via: via, decided_at: at })
        .eq("id", id)
        .eq("user_id", userId)
        .eq("status", "pending")
        .select("id"),
    );
    return rows.length === 1;
  }

  async upsertStepTask(userId: string, step: StepRecord, status: TaskStatus, titleKey: string) {
    this.own(userId);
    const existing = maybe(await this.db.from("agent_tasks").select("id").eq("step_id", step.id).eq("user_id", userId).maybeSingle());
    if (existing) {
      maybe(await this.db.from("agent_tasks").update({ status }).eq("id", existing.id).eq("user_id", userId));
    } else {
      maybe(await this.db
          .from("agent_tasks")
          .insert({ user_id: userId, agent: step.agent, mission_id: step.missionId, step_id: step.id, title_key: titleKey, status }),
      );
    }
  }

  async insertTasks(userId: string, missionId: string, tasks: { agent: AgentId; titleKey: string; params?: JsonObject }[]) {
    this.own(userId);
    if (!tasks.length) return;
    maybe(
      await this.db
        .from("agent_tasks")
        .insert(tasks.map((t) => ({ user_id: userId, agent: t.agent, mission_id: missionId, title_key: t.titleKey, params: t.params ?? {}, status: "queued" }))),
    );
  }

  async listPlanTasks(userId: string, missionId: string) {
    this.own(userId);
    return check(
      await this.db.from("agent_tasks").select("id, title_key, agent, status, params, updated_at").eq("user_id", userId).eq("mission_id", missionId).like("title_key", "plan.%").limit(200),
    ).map(toPlanTask);
  }

  async updatePlanTask(userId: string, seen: PlanTaskRecord, patch: { status: TaskStatus; params: JsonObject }) {
    this.own(userId);
    const [row] = check(
      await this.db
        .from("agent_tasks")
        .update({ status: patch.status, params: patch.params })
        .eq("id", seen.id)
        .eq("user_id", userId)
        .eq("status", seen.status)
        .eq("updated_at", seen.updatedAt)
        .select("id, title_key, agent, status, params, updated_at"),
    );
    return row ? toPlanTask(row) : null;
  }

  async audit(userId: string, e: AuditEntry) {
    this.own(userId);
    maybe(
      await this.db.from("audit_log").insert({
        user_id: userId,
        actor: e.actor,
        agent: e.agent ?? null,
        event: e.event,
        entity_type: e.entityType ?? null,
        entity_id: e.entityId ?? null,
        details: e.details ?? {},
      }),
    );
  }

  async postChat(userId: string, msg: { agent: AgentId; body: string; card: ChatCard | null; missionId: string | null }) {
    this.own(userId);
    maybe(
      await this.db
        .from("chat_messages")
        .insert({ user_id: userId, sender: "agent", agent: msg.agent, body: msg.body, card: msg.card, mission_id: msg.missionId }),
    );
  }

  async postChatOnce(userId: string, key: string, msg: { agent: AgentId; body: string; card: ChatCard | null; missionId: string | null }) {
    this.own(userId);
    // The row's id comes from the key, so the database itself refuses a second one.
    const { error } = await this.db
      .from("chat_messages")
      .insert({ id: idFrom(`${userId}:${key}`), user_id: userId, sender: "agent", agent: msg.agent, body: msg.body, card: msg.card, mission_id: msg.missionId });
    if (error?.code === "23505") return false;
    if (error) throw new Error(error.message);
    return true;
  }

  async setRecurringCostStatus(userId: string, ids: string[], status: "to_cancel") {
    this.own(userId);
    maybe(await this.db.from("recurring_costs").update({ status }).in("id", ids).eq("user_id", userId).eq("status", "active"));
  }

  async upsertGoal(userId: string, goal: Omit<GoalRecord, "id" | "savedCents">) {
    this.own(userId);
    const existing =
      goal.kind === "custom"
        ? null
        : maybe(await this.db.from("savings_goals").select("id").eq("user_id", userId).eq("kind", goal.kind).limit(1).maybeSingle());
    if (existing) {
      maybe(
        await this.db
          .from("savings_goals")
          .update({ name: goal.name, target_cents: goal.targetCents, monthly_contribution_cents: goal.monthlyContributionCents })
          .eq("id", existing.id)
          .eq("user_id", userId),
      );
    } else {
      maybe(
        await this.db.from("savings_goals").insert({
          user_id: userId,
          kind: goal.kind,
          name: goal.name,
          target_cents: goal.targetCents,
          monthly_contribution_cents: goal.monthlyContributionCents,
        }),
      );
    }
  }
}
