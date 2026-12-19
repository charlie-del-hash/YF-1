"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireViewer } from "@/lib/auth";
import { getMessages } from "@/lib/i18n";
import { ONBOARDING, nextStep } from "@/lib/passport/onboarding";
import { parsePassportFields, fieldValueSchema } from "@/lib/passport/schema";
import { stringField } from "@/lib/passport/fields";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import { createClient } from "@/lib/supabase/server";
import { setSelfReportedField } from "@/features/passport/write";

export type AnswerResult = { ok: true; done: boolean } | { ok: false; error: "invalid" | "required" | "failed" };

const input = z.object({ step: z.number().int().min(0), value: z.unknown().optional(), skip: z.boolean().optional() });

/** Saves one onboarding answer and moves to the next applicable question. */
export async function answerOnboarding(raw: { step: number; value?: unknown; skip?: boolean }): Promise<AnswerResult> {
  const viewer = await requireViewer("/onboarding");
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { step, value, skip } = parsed.data;
  const q = ONBOARDING[step];
  if (!q || step > viewer.onboardingStep) return { ok: false, error: "invalid" };
  if (skip && q.required) return { ok: false, error: "required" };

  const supabase = await createClient();
  if (!skip) {
    if (q.id === "name") {
      const name = z.string().trim().min(1).max(80).safeParse(value);
      if (!name.success) return { ok: false, error: "invalid" };
      const { error } = await supabase.from("profiles").update({ display_name: name.data }).eq("id", viewer.id);
      if (error) return { ok: false, error: "failed" };
    } else {
      const v = fieldValueSchema(q.id).safeParse(value);
      if (!v.success) return { ok: false, error: "invalid" };
      if (!(await setSelfReportedField(supabase, viewer.id, q.id, v.data, "onboarding"))) return { ok: false, error: "failed" };
    }
  }

  const { data: pp } = await supabase.from("financial_passports").select("fields").eq("user_id", viewer.id).maybeSingle();
  const fields = parsePassportFields(pp?.fields ?? {});
  const next = nextStep(step + 1, fields);
  const done = next >= ONBOARDING.length;
  const { error } = await supabase
    .from("profiles")
    .update({ onboarding_step: Math.max(viewer.onboardingStep, next), ...(done && { onboarding_completed_at: new Date().toISOString() }) })
    .eq("id", viewer.id);
  if (error) return { ok: false, error: "failed" };

  if (done && !viewer.onboardingCompleted) {
    const store = new SupabaseEngineStore(viewer.id);
    await store.audit(viewer.id, { actor: "user", event: "onboarding.completed" });
    const m = getMessages(viewer.locale);
    const intent = stringField(fields, "goals.home_intent");
    await store.postChat(viewer.id, {
      agent: "coordinator",
      body: intent === "within_6_months" || intent === "within_12_months" ? m.onboarding.welcomeMessageHome : m.onboarding.welcomeMessage,
      card: { type: "suggestions", prompts: [] },
      missionId: null,
    });
  }
  revalidatePath("/onboarding");
  return { ok: true, done };
}
