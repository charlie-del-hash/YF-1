/**
 * In-memory EngineStore for tests. Mirrors the Supabase store's behaviour,
 * including the atomic transitions, so engine tests exercise the real rules.
 */
import { randomUUID } from "node:crypto";
import type { EngineStore, MissionPatch, NewStep, StepPatch } from "../agents/store";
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

export type MemoryTask = { id: string; agent: AgentId; missionId: string | null; stepId: string | null; titleKey: string; params: JsonObject; status: TaskStatus };
export type MemoryChat = { agent: AgentId; body: string; card: ChatCard | null; missionId: string | null };

export class MemoryStore implements EngineStore {
  data: EngineData;
  missions = new Map<string, MissionRecord>();
  steps = new Map<string, StepRecord>();
  approvals = new Map<string, ApprovalRecord>();
  tasks: MemoryTask[] = [];
  auditLog: (AuditEntry & { userId: string })[] = [];
  chat: MemoryChat[] = [];
  private clock = 0;

  constructor(
    public readonly userId: string,
    data: EngineData,
  ) {
    this.data = data;
  }

  private stamp() {
    this.clock += 1;
    return new Date(Date.UTC(2026, 11, 19, 12, 0, this.clock)).toISOString();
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
    if (existing) existing.status = status;
    else this.tasks.push({ id: randomUUID(), agent: step.agent, missionId: step.missionId, stepId: step.id, titleKey, params: {}, status });
  }

  async insertTasks(userId: string, missionId: string, tasks: { agent: AgentId; titleKey: string; params?: JsonObject }[]) {
    this.own(userId);
    for (const t of tasks) this.tasks.push({ id: randomUUID(), agent: t.agent, missionId, stepId: null, titleKey: t.titleKey, params: t.params ?? {}, status: "queued" });
  }

  async audit(userId: string, entry: AuditEntry) {
    this.own(userId);
    this.auditLog.push({ ...entry, userId });
  }

  async postChat(userId: string, msg: MemoryChat) {
    this.own(userId);
    this.chat.push(msg);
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
