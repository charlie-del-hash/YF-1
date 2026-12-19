import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";

/**
 * Fixed-window rate limiting behind a small interface (DECISIONS.md D12).
 *
 * v1 implementation: in memory. On a serverless host each instance keeps its
 * own counters, so this slows abuse rather than stopping it outright. Swap
 * `store` for a shared one (Upstash Redis, a Postgres table) before launch;
 * nothing that calls `rateLimit()` has to change.
 */
export interface RateLimitStore {
  hit(key: string, windowMs: number): { count: number; resetAt: number };
}

class MemoryStore implements RateLimitStore {
  private windows = new Map<string, { count: number; resetAt: number }>();
  hit(key: string, windowMs: number) {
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

const store: RateLimitStore = new MemoryStore();

export type RateLimitResult = { ok: boolean; retryAfterSeconds: number };

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const { count, resetAt } = store.hit(key, windowMs);
  return { ok: count <= limit, retryAfterSeconds: Math.max(0, Math.ceil((resetAt - Date.now()) / 1000)) };
}

/** A salted hash of the caller's IP: enough to rate-limit, not enough to identify. */
export function fingerprintFrom(h: Headers): string {
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const salt = process.env.BORGIO_RATE_LIMIT_SALT ?? "borgio";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

export async function clientFingerprint(): Promise<string> {
  return fingerprintFrom(await headers());
}
