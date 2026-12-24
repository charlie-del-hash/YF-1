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

export type AnswerResult = { ok: true } | { ok: false; error: "invalid" | "required" | "failed" };

const input = z.object({ step: z.number().int().min(0), value: z.unknown().optional(), skip: z.boolean().optional() });

/**
 * Saves one onboarding answer and moves to the next applicable question.
 * After the last one comes the review: only finishOnboarding() opens the app.
 */
export async function answerOnboarding(raw: { step: number; value?: unknown; skip?: boolean }): Promise<AnswerResult> {
  const viewer = await requireViewer("/onboarding");
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { step, value, skip } = parsed.data;
  const q = ONBOARDING[step];
  if (!q || step > viewer.onboardingStep) return { ok: false, error: "invalid" };
  if (skip && q.required) return { ok: false, error: "required" };

  const supabase = await createClient();
  if (skip && q.id === "name") {
    // Signing up filled it with the start of the email address: not something the person told us.
    const { error } = await supabase.from("profiles").update({ display_name: null }).eq("id", viewer.id);
    if (error) return { ok: false, error: "failed" };
  }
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
  const { error } = await supabase.from("profiles").update({ onboarding_step: Math.max(viewer.onboardingStep, next) }).eq("id", viewer.id);
  if (error) return { ok: false, error: "failed" };
  revalidatePath("/onboarding");
  return { ok: true };
}

/** The user has looked over their answers: opens the app, once. */
export async function finishOnboarding(): Promise<AnswerResult> {
  const viewer = await requireViewer("/onboarding");
  if (viewer.onboardingCompleted) return { ok: true };
  if (viewer.onboardingStep < ONBOARDING.length) return { ok: false, error: "required" };

  const supabase = await createClient();
  const { data: pp } = await supabase.from("financial_passports").select("fields").eq("user_id", viewer.id).maybeSingle();
  const fields = parsePassportFields(pp?.fields ?? {});
  if (ONBOARDING.some((q) => q.required && q.id !== "name" && fields[q.id] === undefined)) return { ok: false, error: "required" };

  // Only the call that sets the date goes on, so a double tap doesn't greet twice.
  const { data: claimed, error } = await supabase
    .from("profiles")
    .update({ onboarding_completed_at: new Date().toISOString() })
    .eq("id", viewer.id)
    .is("onboarding_completed_at", null)
    .select("id");
  if (error) return { ok: false, error: "failed" };
  if (claimed.length === 1) {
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
  revalidatePath("/", "layout");
  return { ok: true };
}
