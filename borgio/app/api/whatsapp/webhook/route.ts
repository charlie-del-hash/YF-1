import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { verifyWhatsAppSignature } from "@/lib/messaging/signature";
import { whatsAppChannel } from "@/lib/messaging/channel";
import { fingerprintFrom, rateLimit } from "@/lib/rate-limit";

/**
 * WhatsApp Business Platform webhook (stub, DECISIONS.md D9).
 *
 * GET  — Meta's verification handshake (hub.mode / hub.verify_token / hub.challenge).
 * POST — inbound messages. The signature is verified on the raw body before
 *        anything is parsed. In v1 no phone number is linked to a Borgio
 *        account, so a verified message is acknowledged and not processed;
 *        once numbers are linked, the text goes to the same Coordinator
 *        `respond()` the in-app chat uses.
 */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === token) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

const payloadSchema = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          value: z.object({
            messages: z
              .array(z.object({ from: z.string(), id: z.string(), type: z.string(), text: z.object({ body: z.string().max(4096) }).optional() }))
              .optional(),
          }),
        }),
      ),
    }),
  ),
});

export async function POST(request: NextRequest) {
  const fp = fingerprintFrom(request.headers);
  if (!(await rateLimit(`wa:${fp}`, 120, 60_000)).ok) return new NextResponse("Too Many Requests", { status: 429 });

  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return new NextResponse("Not configured", { status: 503 });
  const raw = await request.text();
  if (raw.length > 256_000) return new NextResponse("Payload too large", { status: 413 });
  if (!verifyWhatsAppSignature(raw, request.headers.get("x-hub-signature-256"), secret)) {
    return new NextResponse("Invalid signature", { status: 401 });
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new NextResponse("Bad Request", { status: 400 });
  }
  const parsed = payloadSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ ok: true, processed: 0 });

  const messages = parsed.data.entry.flatMap((e) => e.changes.flatMap((c) => c.value.messages ?? []));
  // Meta retries anything but a 2xx, so acknowledge. Nothing is processed
  // until phone numbers can be linked to accounts (Phase 2).
  return NextResponse.json({ ok: true, received: messages.length, processed: 0, channel: whatsAppChannel.available() ? "ready" : "not_configured" });
}
