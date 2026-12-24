/**
 * The messaging layer (DECISIONS.md D9). Agents never talk to a transport
 * directly: inbound text goes to the Coordinator's `respond()`, and replies
 * are stored as chat messages. A channel only decides how a reply reaches
 * the person. The in-app chat reads the stored messages; WhatsApp would send
 * them through the Cloud API. Swapping the simulator for a real WhatsApp
 * number means implementing `send` and linking phone numbers to users —
 * no agent logic changes.
 */
export type OutboundMessage = { text: string; approvalId?: string };

export interface MessagingChannel {
  readonly kind: "in_app" | "whatsapp";
  /** Whether the channel can deliver right now (credentials present, number linked...). */
  available(): boolean;
  send(to: string, message: OutboundMessage): Promise<{ delivered: boolean; reason?: string }>;
}

/** v1: the in-app chat is the WhatsApp simulator. Replies are already stored; nothing to send. */
export const inAppChannel: MessagingChannel = {
  kind: "in_app",
  available: () => true,
  send: async () => ({ delivered: true }),
};

/**
 * Phase 2 stub. With WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID set,
 * `send` would POST to the Cloud API's /messages endpoint; until then it says
 * so instead of pretending.
 */
export const whatsAppChannel: MessagingChannel = {
  kind: "whatsapp",
  available: () => Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
  send: async () => ({ delivered: false, reason: "not_configured" }),
};
