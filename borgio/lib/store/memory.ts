/**
 * In-memory EngineStore for tests. Mirrors the Supabase store's behaviour,
 * including the atomic transitions, so engine tests exercise the real rules.
 */
import { randomUUID } from "node:crypto";
import { taskId } from "./ids";
import type { EngineStore, MissionPatch, NewStep, PlanTaskRecord, StepPatch } from "../agents/store";
import type {
  AgentId,
  ApprovalAction,
  ApprovalRecord,
  AuditEntry,
  ChatCard,
  DecisionChannel,
  EngineData,
  GoalRecord,
  JsonObject,
  MissionKind,
  MissionRecord,
  MissionSource,
  MissionStatus,
  StepRecord,
  StepStatus,
  TaskStatus,
} from "../agents/types";

export type MemoryTask = { id: string; agent: AgentId; missionId: string | null; stepId: string | null; titleKey: string; params: JsonObject; status: TaskStatus; updatedAt: string };
export type MemoryChat = { agent: AgentId; body: string; card: ChatCard | null; missionId: string | null };

/** Postgres jsonb gives keys back in its own order: shortest first, then by name. */
function asJsonb<T>(v: T): T {
  if (Array.isArray(v)) return v.map(asJsonb) as T;
  if (typeof v !== "object" || v === null) return v;
  const keys = Object.entries(v).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1));
  return Object.fromEntries(keys.map(([k, x]) => [k, asJsonb(x)])) as T;
}

const planTask = (t: MemoryTask): PlanTaskRecord => structuredClone({ id: t.id, titleKey: t.titleKey, agent: t.agent, status: t.status, params: t.params, updatedAt: t.updatedAt });

export class MemoryStore implements EngineStore {
  data: EngineData;
  missions = new Map<string, MissionRecord>();
  steps = new Map<string, StepRecord>();
  approvals = new Map<string, ApprovalRecord>();
  tasks: MemoryTask[] = [];
  auditLog: (AuditEntry & { userId: string })[] = [];
  chat: MemoryChat[] = [];
  private clock = 0;
  private readonly posted = new Set<string>();

  constructor(
    public readonly userId: string,
    data: EngineData,
    /** For tests that move the calendar. */
    private readonly now: () => Date = () => new Date(Date.UTC(2026, 11, 19, 12)),
  ) {
    this.data = data;
  }

  private stamp() {
    this.clock += 1;
    return new Date(this.now().getTime() + this.clock).toISOString();
  }
  private own(userId: string) {
    if (userId !== this.userId) throw new Error("cross-user access in MemoryStore");
  }

  async loadData(userId: string) {
    this.own(userId);
    return structuredClone(this.data);
  }

  async insertMission(userId: string, m: { kind: MissionKind; inputs: JsonObject; source: MissionSource }, steps: NewStep[]) {
    this.own(userId);
    const t = this.stamp();
    const mission: MissionRecord = { id: randomUUID(), userId, ...m, status: "running", result: null, createdAt: t, updatedAt: t, completedAt: null };
    this.missions.set(mission.id, mission);
    const created = steps.map((s) => {
      const rec: StepRecord = { id: randomUUID(), missionId: mission.id, userId, ...s, status: "pending", output: null, evidence: [], startedAt: null, finishedAt: null };
      this.steps.set(rec.id, rec);
      return rec;
    });
    return { mission: { ...mission }, steps: created.map((s) => ({ ...s })) };
  }

  async getMission(userId: string, id: string) {
    this.own(userId);
    const m = this.missions.get(id);
    return m ? { ...m } : null;
  }

  async listMissions(userId: string, statuses: MissionStatus[]) {
    this.own(userId);
    return [...this.missions.values()].filter((m) => statuses.includes(m.status)).map((m) => ({ ...m }));
  }

  async updateMission(userId: string, id: string, patch: MissionPatch) {
    this.own(userId);
    const m = this.missions.get(id);
    if (m) this.missions.set(id, { ...m, ...patch, updatedAt: this.stamp() });
  }

  async listSteps(userId: string, missionId: string) {
    this.own(userId);
    return [...this.steps.values()].filter((s) => s.missionId === missionId).sort((a, b) => a.idx - b.idx).map((s) => ({ ...s }));
  }

  async updateStep(userId: string, id: string, patch: StepPatch) {
    this.own(userId);
    const s = this.steps.get(id);
    if (s) this.steps.set(id, { ...s, ...patch });
  }

  async transitionStep(userId: string, id: string, from: StepStatus, to: StepStatus, patch: StepPatch = {}) {
    this.own(userId);
    const s = this.steps.get(id);
    if (!s || s.status !== from) return false;
    this.steps.set(id, { ...s, ...patch, status: to });
    return true;
  }

  async insertApproval(userId: string, a: { missionId: string; stepId: string; agent: AgentId; action: ApprovalAction; payload: JsonObject }) {
    this.own(userId);
    const rec: ApprovalRecord = { id: randomUUID(), userId, ...a, status: "pending", decidedAt: null, decidedVia: null, createdAt: this.stamp() };
    this.approvals.set(rec.id, rec);
    return { ...rec };
  }

  async getApproval(userId: string, id: string) {
    this.own(userId);
    const a = this.approvals.get(id);
    return a ? { ...a } : null;
  }

  async decideApproval(userId: string, id: string, status: "approved" | "rejected" | "expired", via: DecisionChannel, at: string) {
    this.own(userId);
    const a = this.approvals.get(id);
    if (!a || a.status !== "pending") return false;
    this.approvals.set(id, { ...a, status, decidedVia: via, decidedAt: at });
    return true;
  }

  async upsertStepTask(userId: string, step: StepRecord, status: TaskStatus, titleKey: string) {
    this.own(userId);
    const existing = this.tasks.find((t) => t.stepId === step.id);
    if (existing) Object.assign(existing, { status, updatedAt: this.stamp() });
    else this.tasks.push({ id: randomUUID(), agent: step.agent, missionId: step.missionId, stepId: step.id, titleKey, params: {}, status, updatedAt: this.stamp() });
  }

  async insertTasks(userId: string, missionId: string, tasks: { agent: AgentId; titleKey: string; params?: JsonObject }[]) {
    this.own(userId);
    for (const [i, t] of tasks.entries()) if (!this.tasks.some((x) => x.id === taskId(missionId, t, i))) this.tasks.push({ id: taskId(missionId, t, i), agent: t.agent, missionId, stepId: null, titleKey: t.titleKey, params: t.params ?? {}, status: "queued", updatedAt: this.stamp() });
  }

  async listPlanTasks(userId: string, missionId: string) {
    this.own(userId);
    return this.tasks.filter((t) => t.missionId === missionId && t.titleKey.startsWith("plan.")).map(planTask);
  }

  async updatePlanTask(userId: string, seen: PlanTaskRecord, patch: { status: TaskStatus; params: JsonObject }) {
    this.own(userId);
    const t = this.tasks.find((x) => x.id === seen.id);
    if (!t || t.status !== seen.status || t.updatedAt !== seen.updatedAt) return null;
    Object.assign(t, { status: patch.status, params: asJsonb(patch.params), updatedAt: this.stamp() });
    return planTask(t);
  }

  async audit(userId: string, entry: AuditEntry) {
    this.own(userId);
    this.auditLog.push({ ...entry, userId });
  }

  async postChat(userId: string, msg: MemoryChat) {
    this.own(userId);
    this.chat.push(msg);
  }

  async postChatOnce(userId: string, key: string, msg: MemoryChat) {
    this.own(userId);
    if (this.posted.has(key)) return false;
    this.posted.add(key);
    this.chat.push(msg);
    return true;
  }

  async setRecurringCostStatus(userId: string, ids: string[], status: "to_cancel") {
    this.own(userId);
    for (const c of this.data.recurringCosts) if (ids.includes(c.id)) c.status = status;
  }

  async upsertGoal(userId: string, goal: Omit<GoalRecord, "id" | "savedCents">) {
    this.own(userId);
    const existing = this.data.goals.find((g) => g.kind === goal.kind && goal.kind !== "custom");
    if (existing) Object.assign(existing, goal);
    else this.data.goals.push({ id: randomUUID(), savedCents: 0, ...goal });
  }
}
