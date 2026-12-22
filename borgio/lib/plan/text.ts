import { fmt, lookup, type Messages } from "@/lib/i18n";
import { formatEUR } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";

/** A plan task in words, with its amounts and documents filled in. */
export function planTaskText(key: string, params: Record<string, unknown>, m: Messages, locale: Locale): string {
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params)) {
    if (k === "amount" || k === "price") vars[k] = formatEUR(Number(v), locale);
    else if (k === "doc") vars[k] = lookup(m, `docTypes.${String(v)}`);
    else if (typeof v === "number" || typeof v === "string") vars[k] = v;
  }
  const one = key === "completeData" && vars.count === 1;
  return fmt(one ? m.plan.completeDataOne : lookup(m, `plan.${key}`), vars);
}

/** Banco de España's page for the public on how to ask for the CIRBE report. */
const CIRBE_URL = "https://clientebancario.bde.es/pcb/es/menu-horizontal/podemosayudarte/cirbe/";

/** Where a task of the user's is carried out. Links outside Borgio start with https. */
export function planTaskHref(key: string): string | null {
  switch (key) {
    case "confirmPassport":
    case "completeData":
    case "shareWithBroker":
      return "/app/passport";
    case "uploadDoc":
      return "/app/passport#documentos";
    case "considerLowerPrice":
    case "reduceDti":
      return "/app/mortgage#simulador";
    case "requestCirbe":
      return CIRBE_URL;
    default:
      return null;
  }
}
