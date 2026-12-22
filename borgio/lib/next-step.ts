/**
 * The one thing to do next (DECISIONS.md D37). Home shows it first, so nobody
 * has to work out where to start. Pure: the caller loads the facts.
 */
import type { MissionKind } from "./agents/types";
import { ASSESSMENT_FIELDS, requiredDocuments } from "./calculators/readiness";
import { stringField, type DocType, type PassportFieldKey, type PassportFields } from "./passport/fields";

export type NextStep =
  | { kind: "approve"; count: number }
  | { kind: "resume" }
  | { kind: "complete_data"; fields: PassportFieldKey[] }
  | { kind: "wait"; mission: MissionKind; missionId: string }
  | { kind: "start_plan" }
  | { kind: "upload_document"; doc: DocType; missing: number }
  | { kind: "cut_spending" }
  | { kind: "all_set" };

export type NextStepInput = {
  passport: PassportFields;
  documentTypes: DocType[];
  /** Demo visitors can't upload (D27), so they're never asked to. */
  canUpload: boolean;
  paused: boolean;
  pendingApprovals: number;
  /** Missions the agents are still working on, newest first. */
  working: { id: string; kind: MissionKind }[];
  /** The latest 90-day plan: none yet, approved, or turned down. */
  plan: "none" | "active" | "declined";
  /** Whether a "cut spending" mission has already finished. */
  cutsReviewed: boolean;
};

/**
 * In order: what blocks the agents, what they're doing, then the most useful
 * thing not done yet. Data someone chose not to give in onboarding is only
 * asked for again when a calculation can't run without it.
 */
export function nextStep(i: NextStepInput): NextStep {
  if (i.pendingApprovals > 0) return { kind: "approve", count: i.pendingApprovals };
  if (i.paused && i.working.length > 0) return { kind: "resume" };

  const missing = ASSESSMENT_FIELDS.filter((k) => i.passport[k] === undefined);
  if (missing.length > 0) return { kind: "complete_data", fields: missing };

  const [current] = i.working;
  if (current) return { kind: "wait", mission: current.kind, missionId: current.id };

  const wantsHome = stringField(i.passport, "goals.home_intent") !== "none";
  if (wantsHome && i.plan === "none") return { kind: "start_plan" };

  if (wantsHome && i.canUpload) {
    const docs = requiredDocuments(stringField(i.passport, "employment.status")).filter((d) => !i.documentTypes.includes(d));
    if (docs.length > 0) return { kind: "upload_document", doc: docs[0], missing: docs.length };
  }
  if (!i.cutsReviewed) return { kind: "cut_spending" };
  return { kind: "all_set" };
}
