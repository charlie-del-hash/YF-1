import "server-only";
import { logServerError } from "@/lib/ops";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Deletes demo visitors older than a day: their files first, then the auth
 * user (every row cascades). Runs in batches until there are none left or
 * the time budget is spent. Stops at the first failure, which it records,
 * so a user that can't be deleted isn't retried in a loop.
 */
export async function purgeStaleDemos(opts: { batch?: number; budgetMs?: number } = {}): Promise<{ deleted: number }> {
  const batch = opts.batch ?? 20;
  const until = Date.now() + (opts.budgetMs ?? 5_000);
  const admin = createAdminClient();
  let deleted = 0;
  for (;;) {
    const { data, error } = await admin.rpc("stale_demo_users", { max_age: "24 hours", max_rows: batch });
    if (error) {
      await logServerError("housekeeping", "demo purge", error.message);
      return { deleted };
    }
    const ids = (data as string[] | null) ?? [];
    for (const id of ids) {
      const { data: files } = await admin.storage.from("documents").list(id);
      if (files?.length) await admin.storage.from("documents").remove(files.map((f) => `${id}/${f.name}`));
      const { error: delErr } = await admin.auth.admin.deleteUser(id);
      if (delErr) {
        await logServerError("housekeeping", "demo purge", delErr.message);
        return { deleted };
      }
      deleted += 1;
      if (Date.now() > until) return { deleted };
    }
    if (ids.length < batch) return { deleted };
  }
}
