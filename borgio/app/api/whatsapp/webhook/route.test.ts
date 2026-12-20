import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const SECRET = "app-secret-for-tests";
const sign = (body: string) => `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
const inbound = JSON.stringify({
  object: "whatsapp_business_account",
  entry: [{ changes: [{ value: { messages: [{ from: "34600000000", id: "wamid.1", type: "text", text: { body: "¿Puedo comprar una casa de 220.000 €?" } }] } }] }],
});

describe("WhatsApp webhook stub", () => {
  beforeEach(() => {
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "verify-me");
    vi.stubEnv("WHATSAPP_APP_SECRET", SECRET);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("answers Meta's verification handshake only with the right token", async () => {
    const ok = await GET(new NextRequest("http://x/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42"));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("42");
    const bad = await GET(new NextRequest("http://x/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42"));
    expect(bad.status).toBe(403);
  });

  it("refuses unsigned or mis-signed deliveries before parsing", async () => {
    const unsigned = await POST(new NextRequest("http://x/api/whatsapp/webhook", { method: "POST", body: inbound }));
    expect(unsigned.status).toBe(401);
    const tampered = await POST(
      new NextRequest("http://x/api/whatsapp/webhook", { method: "POST", body: inbound.replace("220.000", "990.000"), headers: { "x-hub-signature-256": sign(inbound) } }),
    );
    expect(tampered.status).toBe(401);
  });

  it("acknowledges a correctly signed message without processing it in v1", async () => {
    const res = await POST(new NextRequest("http://x/api/whatsapp/webhook", { method: "POST", body: inbound, headers: { "x-hub-signature-256": sign(inbound) } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, received: 1, processed: 0, channel: "not_configured" });
  });

  it("is unavailable when no app secret is configured", async () => {
    vi.stubEnv("WHATSAPP_APP_SECRET", "");
    const res = await POST(new NextRequest("http://x/api/whatsapp/webhook", { method: "POST", body: inbound, headers: { "x-hub-signature-256": sign(inbound) } }));
    expect(res.status).toBe(503);
  });
});
