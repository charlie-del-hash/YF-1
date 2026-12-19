import { z } from "zod";

export const waitlistSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  locale: z.enum(["es", "en"]).default("es"),
  source: z.string().trim().max(40).regex(/^[a-z0-9_-]*$/).default("landing"),
  // Honeypot: real people never fill a field they can't see.
  website: z.string().max(0).optional(),
});
