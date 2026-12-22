"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { JsonObject } from "@/lib/agents/types";
import { requireViewer } from "@/lib/auth";
import { DATA_TASKS, planKey } from "@/lib/plan/state";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import { createAdminClient } from "@/lib/supabase/admin";

export type PlanResult = { ok: true } | { ok: false; error: "invalid" | "failed" };

const schema = z.object({ id: z.string().uuid(), state: z.enum(["open", "done", "skipped"]) });
const EVENTS = { open: "plan.task_reopened", done: "plan.task_done", skipped: "plan.task_skipped" } as const;

/**
 * Ticks one of the user's own plan tasks, skips it, or opens it again. Agent
 * tasks are written only by the server (D3), so ownership is checked here. An
 * agent's task can't be touched, and one that follows the data (an upload)
 * can be skipped but not ticked by hand.
 */
export async function setPlanTask(input: z.input<typeof schema>): Promise<PlanResult> {
  const viewer = await requireViewer("/app/mortgage");
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const { id, state } = p.data;
  const admin = createAdminClient();
  const { data: task, error } = await admin
    .from("agent_tasks")
    .select("title_key, params, status")
    .eq("id", id)
    .eq("user_id", viewer.id)
    .like("title_key", "plan.%")
    .eq("params->>owner", "you")
    .maybeSingle();
  if (error) return { ok: false, error: "failed" };
  if (!task || (state === "done" && (DATA_TASKS as readonly string[]).includes(planKey(task.title_key)))) return { ok: false, error: "invalid" };

  const { skipped, ...params } = task.params as JsonObject;
  const before = task.status !== "done" ? "open" : skipped === true ? "skipped" : "done";
  // Already in that state: a double tap, not an error.
  if (before !== state) {
    const { data: changed, error: updateError } = await admin
      .from("agent_tasks")
      .update({ status: state === "open" ? "queued" : "done", params: state === "skipped" ? { ...params, skipped: true } : params })
      .eq("id", id)
      .eq("user_id", viewer.id)
      .eq("status", task.status)
      .select("id")
      .maybeSingle();
    if (updateError) return { ok: false, error: "failed" };
    if (changed) await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: EVENTS[state], details: { ...params, task: task.title_key } });
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}
