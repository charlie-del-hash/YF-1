/**
 * Agent engine types. Missions are data (a list of step definitions); the
 * engine is generic. Every value a step produces comes from a calculator.
 */
import type { MortgageAssumptions } from "../calculators/assumptions";
import type { RecurringCostInput } from "../calculators/savings";
import type { Confidence, DocType, FieldSource, PassportFieldKey, PassportFields } from "../passport/fields";
import type { Locale } from "../i18n/types";

export const AGENTS = ["coordinator", "passport", "mortgage", "savings", "investment", "insurance", "documents"] as const;
export type AgentId = (typeof AGENTS)[number];

/** What an agent may do. Absent from a user's settings means allowed. */
export const CAPABILITIES = ["read_passport", "propose_actions", "request_documents", "prepare_sharing"] as const;
export type Capability = (typeof CAPABILITIES)[number];

export const MISSION_KINDS = [
  "mortgage_ready_90",
  "home_affordability",
  "deposit_needed",
  "mortgage_readiness",
  "cut_spending",
  "emergency_fund",
  "document_collection",
  "share_passport",
] as const;
export type MissionKind = (typeof MISSION_KINDS)[number];

export type StepKind = "gather" | "compute" | "analyse" | "plan" | "approval" | "message" | "request";
export type StepStatus =
  | "pending"
  | "running"
  | "done"
  | "waiting_approval"
  | "approved"
  | "rejected"
  | "blocked"
  | "skipped"
  | "failed";
export type MissionStatus = "running" | "waiting_approval" | "blocked" | "completed" | "failed" | "cancelled";
export type MissionSource = "chat" | "mission_control" | "onboarding" | "whatsapp";
export type ApprovalAction =
  | "activate_plan"
  | "apply_spending_cuts"
  | "commit_savings_plan"
  | "share_passport_with_broker"
  | "request_documents";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired";
export type DecisionChannel = "mission_control" | "chat" | "whatsapp";

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

/** What a step looked at or relied on, shown next to its result. */
export type Evidence =
  | { kind: "passport_field"; field: PassportFieldKey; confidence: Confidence; source: FieldSource; as_of: string }
  | { kind: "missing_field"; field: PassportFieldKey }
  | { kind: "calculator"; name: string }
  | { kind: "assumption"; key: keyof MortgageAssumptions | string; value: number }
  /** Purchase costs for the region: the transfer tax, and our estimate for the other fees. */
  | { kind: "purchase_tax"; region: string; amountCents: number }
  | { kind: "other_costs"; amountCents: number }
  | { kind: "document"; docType: DocType; present: boolean }
  | { kind: "recurring_cost"; name: string; amountCents: number; frequency: "monthly" | "yearly" };

export type MissionRecord = {
  id: string;
  userId: string;
  kind: MissionKind;
  status: MissionStatus;
  inputs: JsonObject;
  result: JsonObject | null;
  source: MissionSource;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};

export type StepRecord = {
  id: string;
  missionId: string;
  userId: string;
  idx: number;
  key: string;
  agent: AgentId;
  kind: StepKind;
  status: StepStatus;
  output: JsonObject | null;
  evidence: Evidence[];
  startedAt: string | null;
  finishedAt: string | null;
};

export type ApprovalRecord = {
  id: string;
  userId: string;
  missionId: string | null;
  stepId: string | null;
  agent: AgentId;
  action: ApprovalAction;
  payload: JsonObject;
  status: ApprovalStatus;
  decidedAt: string | null;
  decidedVia: DecisionChannel | null;
  createdAt: string;
};

export type TaskStatus = "queued" | "in_progress" | "waiting" | "done" | "blocked";

export type AuditEntry = {
  actor: "user" | "agent" | "system";
  agent?: AgentId | null;
  event: string;
  entityType?: string | null;
  entityId?: string | null;
  details?: JsonObject;
};

export type ChatCard =
  | { type: "mission"; missionId: string; kind: MissionKind }
  | { type: "approval"; approvalId: string; missionId: string; action: ApprovalAction }
  | { type: "documents"; missing: DocType[] }
  | { type: "suggestions"; prompts: string[] }
  /** A button to one of the app's own screens. */
  | { type: "open"; screen: "home" | "plan" };

export type GoalRecord = {
  id: string;
  kind: "emergency_fund" | "home_deposit" | "custom";
  name: string;
  targetCents: number;
  savedCents: number;
  monthlyContributionCents: number;
};

export type AgentPermissions = Partial<Record<AgentId, Partial<Record<Capability, boolean>>>>;

/** Everything a step may read, loaded once per tick. */
export type EngineData = {
  locale: Locale;
  isDemo: boolean;
  paused: boolean;
  permissions: AgentPermissions;
  passport: PassportFields;
  documentTypes: DocType[];
  recurringCosts: RecurringCostInput[];
  goals: GoalRecord[];
  /** Monthly savings from approved spending cuts that aren't in the Passport's spending yet. */
  approvedCutsMonthlyCents: number;
  /** They already agreed to a limit on variable spending, and it isn't in that figure yet. */
  spendingCapped: boolean;
};

export type Effect =
  | { type: "recurring_costs_status"; costIds: string[]; status: "to_cancel" }
  | { type: "upsert_goal"; kind: GoalRecord["kind"]; name: string; targetCents: number; monthlyContributionCents: number }
  | { type: "create_tasks"; tasks: { agent: AgentId; titleKey: string; params?: JsonObject }[] }
  | { type: "audit"; event: string; details?: JsonObject };

export type StepOutcome = {
  output: JsonObject;
  evidence?: Evidence[];
  /** Ask the user before the mission may continue. */
  approval?: { action: ApprovalAction; payload: JsonObject };
  /** Changes to the user's data, applied by the engine and audited. */
  effects?: Effect[];
  /** End the mission here (e.g. not enough data): remaining steps are skipped. */
  stop?: boolean;
};

export type StepContext = {
  data: EngineData;
  inputs: JsonObject;
  /** Outputs of earlier steps, by step key. */
  outputs: Record<string, JsonObject>;
  assumptions: MortgageAssumptions;
  now: Date;
};

export type StepDef = {
  key: string;
  agent: AgentId;
  kind: StepKind;
  /** Checked against the user's per-agent permissions before the step runs. Null = always allowed (coordination). */
  capability: Capability | null;
  run: (ctx: StepContext) => StepOutcome;
};

export type MissionDef = {
  kind: MissionKind;
  steps: StepDef[];
  /** The structured result stored on the mission and rendered as its verdict card. */
  summarize: (ctx: StepContext) => JsonObject;
};
