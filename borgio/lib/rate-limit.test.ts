import { describe, expect, it, vi } from "vitest";
import { createRateLimiter, storedKey, type SharedHit } from "./rate-limit";

/** A stand-in for ops.rate_limits: one store, shared by every limiter built on it. */
function fakeDatabase() {
  const rows = new Map<string, { count: number; resetAt: number }>();
  const hit: SharedHit = async (key, windowSeconds) => {
    const now = Date.now();
    const cur = rows.get(key);
    const next = !cur || cur.resetAt <= now ? { count: 1, resetAt: now + windowSeconds * 1000 } : { ...cur, count: cur.count + 1 };
    rows.set(key, next);
    return next;
  };
  return { rows, hit };
}

describe("rate limiting", () => {
  it("holds across server instances when the counter is shared", async () => {
    const db = fakeDatabase();
    const instanceA = createRateLimiter(db.hit);
    const instanceB = createRateLimiter(db.hit);
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await (i % 2 ? instanceB : instanceA)("waitlist:ip", 3, 60_000)).ok);
    expect(results).toEqual([true, true, true, false]);
  });

  it("falls back to counting in memory when the shared counter is unavailable", async () => {
    const limiter = createRateLimiter(async () => null);
    const results = [];
    for (let i = 0; i < 3; i++) results.push((await limiter("chat:user", 2, 60_000)).ok);
    expect(results).toEqual([true, true, false]);
  });

  it("never calls the shared counter for in-memory-only limits", async () => {
    const shared = vi.fn<SharedHit>(async () => null);
    const limiter = createRateLimiter(shared);
    await limiter("tick:user", 240, 60_000, { shared: false });
    expect(shared).not.toHaveBeenCalled();
  });

  it("sends whole-second windows and a retry-after", async () => {
    const shared = vi.fn<SharedHit>(async (_k, s) => ({ count: 9, resetAt: Date.now() + s * 1000 }));
    const r = await createRateLimiter(shared)("magic:x", 8, 10 * 60_000);
    expect(shared).toHaveBeenCalledWith(storedKey("magic:x"), 600);
    expect(r.ok).toBe(false);
    expect(r.retryAfterSeconds).toBeGreaterThan(590);
  });

  it("stores keys hashed: the kind of limit stays readable, an email doesn't", () => {
    const k = storedKey("magic:ana@example.com");
    expect(k).toMatch(/^magic:[0-9a-f]{40}$/);
    expect(k).not.toContain("ana");
    expect(storedKey("magic:ana@example.com")).toBe(k);
    expect(storedKey("magic:otra@example.com")).not.toBe(k);
  });
});
