"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { JsonObject } from "@/lib/agents/types";
import { tick } from "@/lib/agents/engine";
import { engineFor } from "@/lib/agents/runtime";
import { requireViewer } from "@/lib/auth";
import { logServerError } from "@/lib/ops";
import { runPlanTasks } from "@/lib/plan/runner";
import { DATA_TASKS, planKey } from "@/lib/plan/state";
import { rateLimit } from "@/lib/rate-limit";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import { createAdminClient } from "@/lib/supabase/admin";

export type PlanResult = { ok: true } | { ok: false; error: "invalid" | "failed" };

const schema = z.object({ id: z.string().uuid(), state: z.enum(["open", "done", "skipped"]) });
const EVENTS = { open: "plan.task_reopened", done: "plan.task_done", skipped: "plan.task_skipped" } as const;

/** What the user may do with a task. Agents' tasks can't be ticked, only skipped while they wait for the user. */
function allowed(task: { key: string; owner: unknown; status: string; skipped: boolean }, state: "open" | "done" | "skipped"): boolean {
  if (task.owner === "you") return state !== "done" || !(DATA_TASKS as readonly string[]).includes(task.key);
  return state === "skipped" ? task.status === "waiting" : state === "open" && task.skipped;
}

/**
 * Ticks one of the user's plan tasks, skips it, or opens it again. Tasks are
 * written only by the server (D3), so ownership is checked here. One that
 * follows the data (an upload) can be skipped but not ticked by hand.
 */
export async function setPlanTask(input: z.input<typeof schema>): Promise<PlanResult> {
  const viewer = await requireViewer("/app/mortgage");
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const { id, state } = p.data;
  const admin = createAdminClient();
  const { data: task, error } = await admin
    .from("agent_tasks")
    .select("title_key, params, status, updated_at")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .like("title_key", "plan.%")
    .maybeSingle();
  if (error) return { ok: false, error: "failed" };
  const { skipped, ...params } = (task?.params ?? {}) as JsonObject;
  if (!task || !allowed({ key: planKey(task.title_key), owner: params.owner, status: task.status, skipped: skipped === true }, state)) return { ok: false, error: "invalid" };

  const before = task.status !== "done" ? "open" : skipped === true ? "skipped" : "done";
  // Already in that state: a double tap, not an error.
  if (before !== state) {
    const { data: changed, error: updateError } = await admin
      .from("agent_tasks")
      .update({ status: state === "open" ? "queued" : "done", params: state === "skipped" ? { ...params, skipped: true } : params })
      .eq("id", id)
      .eq("user_id", viewer.id)
      // Only if an agent, or another tab, hasn't changed it meanwhile.
      .eq("updated_at", task.updated_at)
      .select("id")
      .maybeSingle();
    if (updateError || !changed) return { ok: false, error: "failed" };
    await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: EVENTS[state], details: { ...params, task: task.title_key } });
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Runs the agents' plan tasks that are due (D40). Called by an open screen; the daily cron does the same. */
export async function runPlanAction(): Promise<{ ok: true; changed: number } | { ok: false }> {
  const viewer = await requireViewer("/app");
  if (!(await rateLimit(`plan:${viewer.id}`, 60, 60_000, { shared: false })).ok) return { ok: false };
  try {
    const deps = engineFor(viewer.id);
    const run = await runPlanTasks(deps, viewer.id);
    // The open screen moves a new mission on from here, step by step.
    for (const id of run.startedMissions) await tick(deps, viewer.id, id);
    if (run.changed > 0) revalidatePath("/app", "layout");
    return { ok: true, changed: run.changed };
  } catch (err) {
    await logServerError("action", "plan: run due tasks", err);
    return { ok: false };
  }
}
