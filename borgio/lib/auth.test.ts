import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

const { safeNext, unwrapCallbackNext } = await import("./auth");

describe("safeNext", () => {
  it("keeps same-origin relative paths", () => {
    expect(safeNext("/app/chat")).toBe("/app/chat");
    expect(safeNext("/app?x=1")).toBe("/app?x=1");
  });
  it("refuses open redirects", () => {
    expect(safeNext("//evil.com")).toBe("/app");
    expect(safeNext("/\\evil.com")).toBe("/app");
    expect(safeNext("https://evil.com/app")).toBe("/app");
    expect(safeNext("https://evil.com/app", "http://localhost:3000")).toBe("/app");
    expect(safeNext("javascript:alert(1)")).toBe("/app");
  });
  it("accepts a full URL on our own origin (the email template sends one)", () => {
    expect(safeNext("http://localhost:3000/app", "http://localhost:3000")).toBe("/app");
  });
  it("defaults to /app", () => {
    expect(safeNext(null)).toBe("/app");
  });
});

describe("unwrapCallbackNext", () => {
  it("goes straight to the destination inside a callback path", () => {
    expect(unwrapCallbackNext("/auth/callback?next=%2Fapp%2Fchat")).toBe("/app/chat");
    expect(unwrapCallbackNext("/auth/callback?next=/onboarding")).toBe("/onboarding");
  });
  it("leaves other paths alone and never loops back into /auth", () => {
    expect(unwrapCallbackNext("/app")).toBe("/app");
    expect(unwrapCallbackNext("/auth/callback")).toBe("/app");
    expect(unwrapCallbackNext("/auth/callback?next=/auth/callback")).toBe("/app");
    expect(unwrapCallbackNext("/auth/callback?next=//evil.com")).toBe("/app");
  });
});
