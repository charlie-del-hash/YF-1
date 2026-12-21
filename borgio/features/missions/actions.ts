"use server";

import { revalidatePath } from "next/cache";
import { decide, startMission, tick, tickAll } from "@/lib/agents/engine";
import { engineFor } from "@/lib/agents/runtime";
import { AGENTS, CAPABILITIES, type AgentPermissions, type MissionKind } from "@/lib/agents/types";
import { requireViewer } from "@/lib/auth";
import { logServerError } from "@/lib/ops";
import { rateLimit } from "@/lib/rate-limit";
import { MISSION_INPUTS, decideSchema, startMissionSchema } from "@/lib/schemas/missions";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: "invalid" | "rate_limited" | "not_found" | "already_decided" | "failed" };

function refresh() {
  revalidatePath("/app", "layout");
}

/** Starts a mission for the signed-in user and runs its first step. */
export async function startMissionAction(input: {
  kind: MissionKind;
  inputs?: Record<string, unknown>;
  source?: "chat" | "mission_control" | "onboarding";
}): Promise<ActionResult<{ missionId: string }>> {
  const viewer = await requireViewer();
  const parsed = startMissionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const inputs = MISSION_INPUTS[parsed.data.kind].safeParse(parsed.data.inputs);
  if (!inputs.success) return { ok: false, error: "invalid" };
  if (!(await rateLimit(`mission:${viewer.id}`, 30, 60 * 60_000)).ok) return { ok: false, error: "rate_limited" };

  try {
    const deps = engineFor(viewer.id);
    const mission = await startMission(deps, viewer.id, parsed.data.kind, inputs.data, parsed.data.source);
    await tick(deps, viewer.id, mission.id);
    refresh();
    return { ok: true, missionId: mission.id };
  } catch (err) {
    await logServerError("action", "missions: start mission", err);
    return { ok: false, error: "failed" };
  }
}

/** Advances every running mission one step. Called by the open screen while work is in progress. */
export async function tickAction(): Promise<ActionResult<{ advanced: number; active: number; paused: boolean }>> {
  const viewer = await requireViewer();
  if (!(await rateLimit(`tick:${viewer.id}`, 240, 60_000, { shared: false })).ok) return { ok: false, error: "rate_limited" };
  try {
    const r = await tickAll(engineFor(viewer.id), viewer.id);
    if (r.advanced > 0) refresh();
    return { ok: true, ...r };
  } catch (err) {
    await logServerError("action", "missions: tick", err);
    return { ok: false, error: "failed" };
  }
}

/** Approve or reject: the only way an approval is ever decided. */
export async function decideAction(input: { approvalId: string; decision: "approved" | "rejected"; via?: "mission_control" | "chat" }): Promise<ActionResult> {
  const viewer = await requireViewer();
  const parsed = decideSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    const deps = engineFor(viewer.id);
    const r = await decide(deps, viewer.id, parsed.data.approvalId, parsed.data.decision, parsed.data.via);
    if (!r.ok) return { ok: false, error: r.reason };
    if (r.mission) await tick(deps, viewer.id, r.mission.id);
    refresh();
    return { ok: true };
  } catch (err) {
    await logServerError("action", "missions: decide", err);
    return { ok: false, error: "failed" };
  }
}

/** The kill switch. Writes as the user (RLS), audits through the engine store. */
export async function setPausedAction(paused: boolean): Promise<ActionResult> {
  const viewer = await requireViewer();
  if (typeof paused !== "boolean") return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ agents_paused: paused }).eq("id", viewer.id);
  if (error) return { ok: false, error: "failed" };
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: paused ? "agents.paused" : "agents.resumed" });
  refresh();
  return { ok: true };
}

const permissionSchema = z.object({ agent: z.enum(AGENTS), capability: z.enum(CAPABILITIES), allowed: z.boolean() });

export async function setPermissionAction(input: { agent: string; capability: string; allowed: boolean }): Promise<ActionResult> {
  const viewer = await requireViewer();
  const parsed = permissionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { agent, capability, allowed } = parsed.data;
  const perms: AgentPermissions = structuredClone(viewer.agentPermissions) as AgentPermissions;
  perms[agent] = { ...(perms[agent] ?? {}), [capability]: allowed };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ agent_permissions: perms }).eq("id", viewer.id);
  if (error) return { ok: false, error: "failed" };
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, {
    actor: "user",
    event: "permission.changed",
    agent,
    details: { capability, allowed },
  });
  refresh();
  return { ok: true };
}
