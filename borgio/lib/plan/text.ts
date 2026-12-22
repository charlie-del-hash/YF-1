import type { Need } from "./agent-tasks";
import type { JsonObject } from "@/lib/agents/types";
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

/** Where the user gives an agent what it's waiting for. */
export const NEED_HREF: Record<Need, string> = {
  savings: "/app/passport#datos-accounts",
  costs: "/app/savings",
  data: "/app/passport",
  price: "/app/passport#datos-goals",
  permission: "/app/settings#agentes",
};

/** When 90 days isn't enough for the deposit, how long it would take. Null when it is. */
export function outOfReachText(plan: JsonObject, m: Messages): { text: string; fact: string | null } | null {
  if (plan.reachable !== false) return null;
  const months = Number(plan.monthsToClose ?? 0);
  if (!months) return { text: m.planView.noRoomToSave, fact: null };
  const time = months < 24 ? fmt(m.planView.months, { n: months }) : fmt(m.planView.years, { n: Math.round(months / 12) });
  return { text: fmt(m.planView.outOfReach, { time }), fact: time };
}

/** Banco de España's page for the public on how to ask for the CIRBE report. */
const CIRBE_URL = "https://clientebancario.bde.es/pcb/es/menu-horizontal/podemosayudarte/cirbe/";

/** Where a task of the user's is carried out. Links outside Borgio start with https. */
export function planTaskHref(key: string): string | null {
  switch (key) {
    case "confirmPassport":
    case "completeData":
    case "addSpending":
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
