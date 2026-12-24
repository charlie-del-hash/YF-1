import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyWhatsAppSignature } from "./signature";

const secret = "test-app-secret";
const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
const sign = (b: string, s = secret) => `sha256=${createHmac("sha256", s).update(b).digest("hex")}`;

describe("verifyWhatsAppSignature", () => {
  it("accepts a correct signature", () => {
    expect(verifyWhatsAppSignature(body, sign(body), secret)).toBe(true);
  });
  it("rejects a tampered body, a wrong secret and malformed headers", () => {
    expect(verifyWhatsAppSignature(`${body} `, sign(body), secret)).toBe(false);
    expect(verifyWhatsAppSignature(body, sign(body, "other"), secret)).toBe(false);
    expect(verifyWhatsAppSignature(body, null, secret)).toBe(false);
    expect(verifyWhatsAppSignature(body, "sha1=abc", secret)).toBe(false);
    expect(verifyWhatsAppSignature(body, "sha256=zz", secret)).toBe(false);
    expect(verifyWhatsAppSignature(body, sign(body), "")).toBe(false);
  });
});
