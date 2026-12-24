import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Fixed-window rate limiting (DECISIONS.md D12, D35).
 *
 * Counted in Postgres (`ops.rate_limits` through `rate_limit_hit`), so a limit
 * holds across every server instance. If that call fails (the migration isn't
 * applied yet, or the database is unreachable), it falls back to counting in
 * this instance's memory, which slows abuse rather than stopping it. Keys are
 * hashed with the salt before they're stored: a key may contain an email.
 */
export type RateLimitResult = { ok: boolean; retryAfterSeconds: number };
type Hit = { count: number; resetAt: number };
export type SharedHit = (storedKey: string, windowSeconds: number) => Promise<Hit | null>;

class MemoryWindows {
  private windows = new Map<string, Hit>();
  hit(key: string, windowMs: number): Hit {
    const now = Date.now();
    const cur = this.windows.get(key);
    if (!cur || cur.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      this.windows.set(key, fresh);
      if (this.windows.size > 10_000) this.sweep(now);
      return fresh;
    }
    cur.count += 1;
    return cur;
  }
  private sweep(now: number) {
    for (const [k, v] of this.windows) if (v.resetAt <= now) this.windows.delete(k);
  }
}

const salt = () => process.env.BORGIO_RATE_LIMIT_SALT ?? "borgio";

/** "magic:ana@example.com" -> "magic:<40 hex>": the kind of limit stays readable, the rest doesn't. */
export function storedKey(key: string): string {
  const prefix = key.split(":", 1)[0].slice(0, 20);
  return `${prefix}:${createHash("sha256").update(`${salt()}:${key}`).digest("hex").slice(0, 40)}`;
}

let warned = false;
const supabaseHit: SharedHit = async (key, windowSeconds) => {
  if (!process.env.SUPABASE_SECRET_KEY && !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const { data, error } = await createAdminClient().rpc("rate_limit_hit", { p_key: key, p_window_seconds: windowSeconds });
    const row = data?.[0];
    if (error || !row) throw error ?? new Error("no row");
    return { count: row.total, resetAt: Date.parse(row.reset_at) };
  } catch (err) {
    if (!warned) {
      warned = true;
      console.warn(`[rate-limit] shared counter unavailable, counting in memory: ${err instanceof Error ? err.message : String(err)}`);
    }
    return null;
  }
};

/** Builds a limiter over a shared store (tests pass their own). */
export function createRateLimiter(shared: SharedHit) {
  const memory = new MemoryWindows();
  return async function rateLimit(key: string, limit: number, windowMs: number, opts: { shared?: boolean } = {}): Promise<RateLimitResult> {
    const windowSeconds = Math.min(86_400, Math.max(1, Math.ceil(windowMs / 1000)));
    const hit = (opts.shared === false ? null : await shared(storedKey(key), windowSeconds)) ?? memory.hit(key, windowMs);
    return { ok: hit.count <= limit, retryAfterSeconds: Math.max(0, Math.ceil((hit.resetAt - Date.now()) / 1000)) };
  };
}

/**
 * Counts one hit for `key`. `shared: false` keeps the count in memory: for
 * the mission tick, which a screen calls every couple of seconds and which
 * only needs a loose ceiling.
 */
export const rateLimit = createRateLimiter(supabaseHit);

/** A salted hash of the caller's IP: enough to rate-limit, not enough to identify. */
export function fingerprintFrom(h: Headers): string {
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return createHash("sha256").update(`${salt()}:${ip}`).digest("hex").slice(0, 32);
}

export async function clientFingerprint(): Promise<string> {
  return fingerprintFrom(await headers());
}
