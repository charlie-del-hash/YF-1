import "server-only";
import { runUntilSettled } from "@/lib/agents/engine";
import { engineFor } from "@/lib/agents/runtime";
import { logServerError } from "@/lib/ops";
import { createAdminClient } from "@/lib/supabase/admin";
import { postCheckin, runPlanTasks } from "./runner";

/** A mission nobody has moved for this long was left half-way: its screen is closed. */
const STALLED_MS = 10 * 60_000;
/** A plan lasts 13 weeks; one more for its closing message, and a few in case agents were paused. */
const PLAN_MAX_AGE_MS = 20 * 7 * 86_400_000;
const AT_ONCE = 5;

export type DailyWork = { missionsResumed: number; plans: number; tasksDone: number; checkins: number; failed: number; left: number };

/**
 * What agents do while nobody has the app open (DECISIONS.md D40): finish
 * missions left half-way, run the plan tasks that are due, and post the
 * weekly check-in in the in-app chat. One user's failure is recorded and
 * doesn't stop the rest; whatever doesn't fit in the budget waits a day.
 */
export async function runDailyAgentWork(opts: { budgetMs: number }): Promise<DailyWork> {
  const until = Date.now() + opts.budgetMs;
  const db = createAdminClient();
  const work: DailyWork = { missionsResumed: 0, plans: 0, tasksDone: 0, checkins: 0, failed: 0, left: 0 };

  async function each<T>(items: T[], what: string, run: (item: T) => Promise<void>) {
    for (let i = 0; i < items.length; i += AT_ONCE) {
      if (Date.now() > until) {
        work.left += items.length - i;
        await logServerError("cron", "/api/cron/daily", `${items.length - i} ${what} left for tomorrow: out of time`);
        return;
      }
      await Promise.all(
        items.slice(i, i + AT_ONCE).map((item) =>
          run(item).catch(async (err) => {
            work.failed += 1;
            await logServerError("cron", `/api/cron/daily ${what}`, err);
          }),
        ),
      );
    }
  }

  const stalled = await db
    .from("missions")
    .select("id, user_id")
    .eq("status", "running")
    .lt("updated_at", new Date(Date.now() - STALLED_MS).toISOString())
    .order("updated_at")
    .limit(500);
  if (stalled.error) await logServerError("cron", "/api/cron/daily missions", stalled.error.message);
  await each(stalled.data ?? [], "missions", async (m) => {
    const r = await runUntilSettled(engineFor(m.user_id), m.user_id, m.id);
    if (r.status !== "paused" && r.status !== "noop") work.missionsResumed += 1;
  });

  const plans = await db
    .from("missions")
    .select("user_id")
    .eq("kind", "mortgage_ready_90")
    .eq("status", "completed")
    .eq("result->>activated", "true")
    .gt("completed_at", new Date(Date.now() - PLAN_MAX_AGE_MS).toISOString())
    .order("completed_at", { ascending: false })
    .limit(1000);
  if (plans.error) await logServerError("cron", "/api/cron/daily plans", plans.error.message);
  await each([...new Set((plans.data ?? []).map((p) => p.user_id))], "plans", async (userId) => {
    const deps = engineFor(userId);
    const run = await runPlanTasks(deps, userId);
    for (const id of run.startedMissions) await runUntilSettled(deps, userId, id);
    work.plans += 1;
    work.tasksDone += run.changed;
    if (!run.paused && (await postCheckin(deps, userId))) work.checkins += 1;
  });
  return work;
}
