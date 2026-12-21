import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

const recent = new Map<string, number>();

/**
 * Records a server error in `ops.app_errors`, listed on /admin (DECISIONS.md
 * D35, D36), and writes it to the platform log too. Best-effort: never
 * throws. The same error is recorded at most once a minute per server
 * instance, so a failure on a polling path (mission ticks) can't flood the
 * table. The path is kept without its query string, here and in the
 * database.
 */
export async function logServerError(kind: string, path: string | null, err: unknown): Promise<void> {
  const message =
    err instanceof Error ? err.message : typeof err === "string" ? err : (safeJson(err) ?? "(no message)");
  const digest = typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : null;
  // Never the query string: sign-in links carry codes there.
  const cleanPath = path ? path.split("?")[0] : "";
  console.error(`[${kind}] ${cleanPath} ${message}`);

  const key = `${kind}|${cleanPath}|${message}`;
  const now = Date.now();
  if ((recent.get(key) ?? 0) > now - 60_000) return;
  recent.set(key, now);
  if (recent.size > 500) for (const [k, t] of recent) if (t < now - 60_000) recent.delete(k);

  try {
    await createAdminClient().rpc("log_app_error", {
      p_kind: kind.slice(0, 40),
      p_path: cleanPath.slice(0, 300),
      p_message: message.slice(0, 1000),
      ...(digest ? { p_digest: digest.slice(0, 100) } : {}),
    });
  } catch {
    // Logging must never break the request that failed.
  }
}

function safeJson(v: unknown): string | null {
  try {
    return JSON.stringify(v)?.slice(0, 1000) ?? null;
  } catch {
    return null;
  }
}
