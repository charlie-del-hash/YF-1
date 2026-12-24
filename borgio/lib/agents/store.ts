/**
 * Persistence the engine needs, as an interface: Supabase in the app
 * (lib/store/supabase.ts, service role, always scoped to one user id) and
 * memory in tests (lib/store/memory.ts). Every method takes the user id, so a
 * store implementation can enforce the scope on every query.
 */
import type {
  AgentId,
  ApprovalAction,
  ApprovalRecord,
  ApprovalStatus,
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
  StepKind,
  StepRecord,
  StepStatus,
  TaskStatus,
} from "./types";

export type NewStep = { idx: number; key: string; agent: AgentId; kind: StepKind };
export type MissionPatch = Partial<Pick<MissionRecord, "status" | "result" | "completedAt">>;
export type StepPatch = Partial<Pick<StepRecord, "status" | "output" | "evidence" | "startedAt" | "finishedAt">>;

/** A task from an approved plan (`plan.*`), the user's or an agent's. */
export type PlanTaskRecord = { id: string; titleKey: string; agent: AgentId; status: TaskStatus; params: JsonObject; updatedAt: string };

export interface EngineStore {
  loadData(userId: string): Promise<EngineData>;

  insertMission(
    userId: string,
    m: { kind: MissionKind; inputs: JsonObject; source: MissionSource },
    steps: NewStep[],
  ): Promise<{ mission: MissionRecord; steps: StepRecord[] }>;
  getMission(userId: string, missionId: string): Promise<MissionRecord | null>;
  listMissions(userId: string, statuses: MissionStatus[]): Promise<MissionRecord[]>;
  updateMission(userId: string, missionId: string, patch: MissionPatch): Promise<void>;

  listSteps(userId: string, missionId: string): Promise<StepRecord[]>;
  updateStep(userId: string, stepId: string, patch: StepPatch): Promise<void>;
  /** Atomically moves a step from `from` to `to`; false if it was no longer in `from`. */
  transitionStep(userId: string, stepId: string, from: StepStatus, to: StepStatus, patch?: StepPatch): Promise<boolean>;

  insertApproval(
    userId: string,
    a: { missionId: string; stepId: string; agent: AgentId; action: ApprovalAction; payload: JsonObject },
  ): Promise<ApprovalRecord>;
  getApproval(userId: string, approvalId: string): Promise<ApprovalRecord | null>;
  /** Atomically decides a pending approval; false if it was already decided. */
  decideApproval(userId: string, approvalId: string, status: Exclude<ApprovalStatus, "pending">, via: DecisionChannel, at: string): Promise<boolean>;

  upsertStepTask(userId: string, step: StepRecord, status: TaskStatus, titleKey: string): Promise<void>;
  insertTasks(userId: string, missionId: string, tasks: { agent: AgentId; titleKey: string; params?: JsonObject }[]): Promise<void>;

  listPlanTasks(userId: string, missionId: string): Promise<PlanTaskRecord[]>;
  /** Writes only if nobody has changed the task since it was read. Returns it as written, or null. */
  updatePlanTask(userId: string, seen: PlanTaskRecord, patch: { status: TaskStatus; params: JsonObject }): Promise<PlanTaskRecord | null>;

  audit(userId: string, entry: AuditEntry): Promise<void>;
  postChat(userId: string, msg: { agent: AgentId; body: string; card: ChatCard | null; missionId: string | null }): Promise<void>;
  /** Posts a message that must appear only once, whoever tries again. False if it was already there. */
  postChatOnce(userId: string, key: string, msg: { agent: AgentId; body: string; card: ChatCard | null; missionId: string | null }): Promise<boolean>;

  setRecurringCostStatus(userId: string, costIds: string[], status: "to_cancel"): Promise<void>;
  upsertGoal(userId: string, goal: Omit<GoalRecord, "id" | "savedCents">): Promise<void>;
}
