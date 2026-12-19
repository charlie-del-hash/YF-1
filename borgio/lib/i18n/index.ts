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

/**
 * Looks up a dotted key ("agents.mortgage.name") for data-driven labels.
 * Keys may themselves contain dots ("fields.employment.net_monthly_income"),
 * so at each level the longest matching key wins.
 */
export function lookup(m: Messages, key: string): string {
  const walk = (cur: unknown, parts: string[]): string | undefined => {
    if (parts.length === 0) return typeof cur === "string" ? cur : undefined;
    if (!cur || typeof cur !== "object") return undefined;
    const obj = cur as Record<string, unknown>;
    for (let i = parts.length; i >= 1; i--) {
      const candidate = parts.slice(0, i).join(".");
      if (Object.prototype.hasOwnProperty.call(obj, candidate)) {
        const found = walk(obj[candidate], parts.slice(i));
        if (found !== undefined) return found;
      }
    }
    return undefined;
  };
  return walk(m, key.split(".")) ?? key;
}
