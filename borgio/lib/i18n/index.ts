import { en } from "./en";
import { es } from "./es";
import type { Locale, Messages } from "./types";

export * from "./types";

const DICTIONARIES: Record<Locale, Messages> = { es, en };

export function getMessages(locale: Locale): Messages {
  return DICTIONARIES[locale];
}

/** Fills {placeholders}. Unknown placeholders are left visible on purpose. */
export function fmt(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
  );
}

/** Looks up a dotted key ("agents.mortgage.name") for data-driven labels. */
export function lookup(m: Messages, key: string): string {
  let cur: unknown = m;
  for (const part of key.split(".")) {
    if (cur && typeof cur === "object" && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof cur === "string" ? cur : key;
}
