import { z } from "zod";
import { MISSION_KINDS, type JsonObject, type MissionKind } from "@/lib/agents/types";

const cents = (max: number) => z.number().int().positive().max(max);

/** Inputs each mission accepts, validated on the server before anything runs. */
export const MISSION_INPUTS: Record<MissionKind, z.ZodType<JsonObject>> = {
  mortgage_ready_90: z.object({ priceCents: cents(5_000_000_000).optional() }).strict(),
  home_affordability: z.object({ priceCents: cents(5_000_000_000).optional() }).strict(),
  deposit_needed: z.object({ priceCents: cents(5_000_000_000).optional() }).strict(),
  mortgage_readiness: z.object({}).strict(),
  cut_spending: z.object({ targetMonthlyCents: cents(10_000_000).optional() }).strict(),
  emergency_fund: z.object({ targetCents: cents(100_000_000).optional() }).strict(),
  document_collection: z.object({}).strict(),
  share_passport: z.object({}).strict(),
};

export const startMissionSchema = z.object({
  kind: z.enum(MISSION_KINDS),
  inputs: z.record(z.string(), z.unknown()).default({}),
  source: z.enum(["chat", "mission_control", "onboarding"]).default("mission_control"),
});

export const decideSchema = z.object({
  approvalId: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
  via: z.enum(["mission_control", "chat"]).default("mission_control"),
});
