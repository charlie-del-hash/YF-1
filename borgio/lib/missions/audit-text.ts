import type { JsonObject } from "@/lib/agents/types";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/types";
import { formatEUR } from "@/lib/i18n/format";
import { planTaskText } from "@/lib/plan/text";

export type AuditRow = {
  id: number;
  actor: "user" | "agent" | "system";
  agent: string | null;
  event: string;
  entityType: string | null;
  entityId: string | null;
  details: JsonObject;
  createdAt: string;
};

/** Human sentence for an audit event, in the viewer's language. */
export function auditLine(row: AuditRow, m: Messages, locale: Locale, missionKind?: string): string {
  const d = row.details ?? {};
  // Event names contain dots ("mission.completed"), so index directly rather than via lookup().
  const events = m.auditEvents as Record<string, string>;
  const template = Object.prototype.hasOwnProperty.call(events, row.event) ? events[row.event] : events.unknown;
  const vars: Record<string, string | number> = { event: row.event };
  if (typeof d.kind === "string") vars.mission = lookup(m, `missionKinds.${d.kind}`);
  else if (missionKind) vars.mission = lookup(m, `missionKinds.${missionKind}`);
  if (typeof d.step === "string") vars.step = lookup(m, `steps.${d.step}`);
  if (typeof d.action === "string") vars.action = lookup(m, `approvalActions.${d.action}`);
  if (typeof d.count === "number") vars.count = d.count;
  if (typeof d.capability === "string") vars.capability = lookup(m, `capabilities.${d.capability}`);
  if (typeof d.allowed === "boolean") vars.value = d.allowed ? m.common.yes : m.common.no;
  if (typeof d.field === "string") vars.field = lookup(m, `fields.${d.field}`);
  if (typeof d.doc === "string") vars.doc = lookup(m, `docTypes.${d.doc}`);
  if (typeof d.name === "string") vars.name = d.name;
  if (typeof d.task === "string" && d.task.startsWith("plan.")) vars.task = planTaskText(d.task.slice(5), d, m, locale);
  if (typeof d.amountCents === "number") vars.amount = formatEUR(d.amountCents, locale);
  return fmt(template, vars);
}

export function actorLabel(row: AuditRow, m: Messages): string {
  if (row.actor === "user") return m.audit.actor_user;
  if (row.actor === "system") return m.audit.actor_system;
  return row.agent ? lookup(m, `agents.${row.agent}.name`) : m.audit.actor_system;
}
