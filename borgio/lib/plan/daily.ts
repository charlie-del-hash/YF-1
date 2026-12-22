import "server-only";
import { runUntilSettled } from "@/lib/agents/engine";
import { engineFor } from "@/lib/agents/runtime";
import { logServerError } from "@/lib/ops";
import { createAdminClient } from "@/lib/supabase/admin";
import { postCheckin, runPlanTasks } from "./runner";

/** A mission nobody has moved for this long was left half-way: its screen is closed. */
const STALLED_MS = 10 * 60_000;
const DAY_MS = 86_400_000;
/** A plan lasts 13 weeks; one more for its closing message, and a few in case agents were paused. */
const PLAN_MAX_AGE_MS = 20 * 7 * DAY_MS;
const AT_ONCE = 5;

export type DailyWork = { missionsResumed: number; plans: number; tasksDone: number; checkins: number; failed: number; left: number };

/**
 * What agents do while nobody has the app open (DECISIONS.md D40): run the
 * plan tasks that are due, post the weekly check-in in the in-app chat, and
 * finish missions left half-way. One user's failure is recorded and doesn't
 * stop the rest. What doesn't fit in the budget waits a day; each day starts
 * at a different place, so it isn't always the same people who wait.
 */
export async function runDailyAgentWork(opts: { budgetMs: number }): Promise<DailyWork> {
  const start = Date.now();
  const db = createAdminClient();
  const work: DailyWork = { missionsResumed: 0, plans: 0, tasksDone: 0, checkins: 0, failed: 0, left: 0 };
  // Demo visitors older than a day are deleted by this same cron, right after.
  const demoSince = `is_demo.eq.false,created_at.gt.${new Date(start - DAY_MS).toISOString()}`;

  async function each<T>(items: T[], what: string, until: number, run: (item: T) => Promise<void>) {
    const first = Math.floor(Math.random() * items.length);
    const queue = [...items.slice(first), ...items.slice(0, first)];
    for (let i = 0; i < queue.length; i += AT_ONCE) {
      if (Date.now() > until) {
        work.left += queue.length - i;
        await logServerError("cron", "/api/cron/daily", `${queue.length - i} ${what} left for tomorrow: out of time`);
        return;
      }
      await Promise.all(
        queue.slice(i, i + AT_ONCE).map((item) =>
          run(item).catch(async (err) => {
            work.failed += 1;
            await logServerError("cron", `/api/cron/daily ${what}`, err);
          }),
        ),
      );
    }
  }

  const plans = await db
    .from("missions")
    .select("user_id, profiles!inner(id)")
    .eq("kind", "mortgage_ready_90")
    .eq("status", "completed")
    .eq("result->>activated", "true")
    .gt("completed_at", new Date(start - PLAN_MAX_AGE_MS).toISOString())
    .eq("profiles.agents_paused", false)
    .or(demoSince, { referencedTable: "profiles" })
    .limit(1000);
  if (plans.error) await logServerError("cron", "/api/cron/daily plans", plans.error.message);
  await each([...new Set((plans.data ?? []).map((p) => p.user_id))], "plans", start + opts.budgetMs * 0.7, async (userId) => {
    const deps = engineFor(userId);
    const run = await runPlanTasks(deps, userId);
    for (const id of run.startedMissions) await runUntilSettled(deps, userId, id);
    work.plans += 1;
    work.tasksDone += run.changed;
    if (!run.paused && (await postCheckin(deps, userId))) work.checkins += 1;
  });

  const stalled = await db
    .from("missions")
    .select("id, user_id, profiles!inner(id)")
    .eq("status", "running")
    .lt("updated_at", new Date(start - STALLED_MS).toISOString())
    .eq("profiles.agents_paused", false)
    .or(demoSince, { referencedTable: "profiles" })
    .limit(1000);
  if (stalled.error) await logServerError("cron", "/api/cron/daily missions", stalled.error.message);
  await each(stalled.data ?? [], "missions", start + opts.budgetMs, async (m) => {
    const r = await runUntilSettled(engineFor(m.user_id), m.user_id, m.id);
    if (r.status !== "paused" && r.status !== "noop") work.missionsResumed += 1;
  });
  return work;
}
