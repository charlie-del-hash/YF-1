"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { JsonObject } from "@/lib/agents/types";
import { requireViewer } from "@/lib/auth";
import { DATA_TASKS } from "@/lib/plan/state";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import { createAdminClient } from "@/lib/supabase/admin";

export type PlanResult = { ok: true } | { ok: false; error: "invalid" | "failed" };

const schema = z.object({ id: z.string().uuid(), done: z.boolean() });

/**
 * Ticks one of the user's own plan tasks, or un-ticks it. Agent tasks are
 * written only by the server (D3). An agent's task, or one that follows the
 * data (an upload), can't be ticked by hand.
 */
export async function setPlanTaskDone(input: z.input<typeof schema>): Promise<PlanResult> {
  const viewer = await requireViewer("/app/mortgage");
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const { data, error } = await createAdminClient()
    .from("agent_tasks")
    .update({ status: p.data.done ? "done" : "queued" })
    .eq("id", p.data.id)
    .eq("user_id", viewer.id)
    .like("title_key", "plan.%")
    .eq("params->>owner", "you")
    .not("title_key", "in", `(${DATA_TASKS.map((k) => `plan.${k}`).join(",")})`)
    .neq("status", p.data.done ? "done" : "queued")
    .select("title_key, params")
    .maybeSingle();
  if (error) return { ok: false, error: "failed" };
  // Already in that state: a double tap, not an error.
  if (data) {
    await new SupabaseEngineStore(viewer.id).audit(viewer.id, {
      actor: "user",
      event: p.data.done ? "plan.task_done" : "plan.task_reopened",
      details: { ...(data.params as JsonObject), task: data.title_key },
    });
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}
