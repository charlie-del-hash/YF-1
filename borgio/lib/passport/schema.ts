import { z } from "zod";
import {
  CONFIDENCE_LEVELS,
  FIELD_SOURCES,
  PASSPORT_FIELDS,
  isPassportFieldKey,
  type FieldValue,
  type PassportFieldKey,
  type PassportFields,
} from "./fields";

/** Zod schema for one field's value, derived from its definition. */
export function fieldValueSchema(key: PassportFieldKey): z.ZodType<FieldValue> {
  const def = PASSPORT_FIELDS[key];
  switch (def.type) {
    case "money":
    case "integer":
      return z.number().int().min(def.min).max(def.max);
    case "enum":
      return z.enum(def.options as unknown as [string, ...string[]]);
    case "boolean":
      return z.boolean();
  }
}

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const passportFieldRecordSchema = z.object({
  value: z.union([z.number(), z.string(), z.boolean()]),
  source: z.enum(FIELD_SOURCES),
  as_of: isoDate,
  confidence: z.enum(CONFIDENCE_LEVELS),
  document_id: z.string().uuid().optional(),
});

/** Parses a stored `fields` blob, dropping unknown keys and invalid values. */
export function parsePassportFields(raw: unknown): PassportFields {
  const out: PassportFields = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, rec] of Object.entries(raw as Record<string, unknown>)) {
    if (!isPassportFieldKey(key)) continue;
    const parsed = passportFieldRecordSchema.safeParse(rec);
    if (!parsed.success) continue;
    if (!fieldValueSchema(key).safeParse(parsed.data.value).success) continue;
    out[key] = parsed.data;
  }
  return out;
}

/** Input from a user edit: a key and a value, validated server-side. */
export const fieldUpdateSchema = z
  .object({ key: z.string(), value: z.unknown() })
  .transform((input, ctx) => {
    if (!isPassportFieldKey(input.key)) {
      ctx.addIssue({ code: "custom", message: "unknown_field" });
      return z.NEVER;
    }
    const parsed = fieldValueSchema(input.key).safeParse(input.value);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: "invalid_value" });
      return z.NEVER;
    }
    return { key: input.key, value: parsed.data };
  });
