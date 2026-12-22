"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { respond } from "@/lib/agents/coordinator/respond";
import { engineFor } from "@/lib/agents/runtime";
import { requireViewer } from "@/lib/auth";
import { classifyWithLlm, llmConfigured } from "@/lib/llm/anthropic";
import { logServerError } from "@/lib/ops";
import { rateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { loadStatus } from "@/features/home/queries";
import { pendingApprovals } from "@/features/missions/queries";

export type ChatResult = { ok: true } | { ok: false; error: "invalid" | "rate_limited" | "failed" };

const textSchema = z.string().trim().min(1).max(1000);

/** One message to the Coordinator: stored as the user, then routed. */
export async function sendChatMessage(raw: string): Promise<ChatResult> {
  const viewer = await requireViewer("/app/chat");
  const parsed = textSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (!(await rateLimit(`chat:${viewer.id}`, 20, 60_000)).ok) return { ok: false, error: "rate_limited" };

  const supabase = await createClient();
  const { error } = await supabase.from("chat_messages").insert({ user_id: viewer.id, sender: "user", body: parsed.data, channel: "in_app" });
  if (error) return { ok: false, error: "failed" };
  try {
    await respond(engineFor(viewer.id), viewer.id, parsed.data, {
      source: "chat",
      classifyWithLlm: llmConfigured() ? classifyWithLlm : undefined,
      pendingApprovals: async () => (await pendingApprovals()).map((a) => ({ id: a.id, missionId: a.missionId, action: a.action })),
      status: async () => {
        const s = await loadStatus();
        return { step: s.step, targetPriceCents: s.targetPriceCents, plan: s.plan?.view ?? null };
      },
    });
  } catch (err) {
    await logServerError("action", "/app/chat", err);
    return { ok: false, error: "failed" };
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}
