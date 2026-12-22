/** The next step in words, for home and for the chat. */
import { fmt, lookup, type Messages } from "./i18n";
import { formatEUR } from "./i18n/format";
import type { Locale } from "./i18n/types";
import type { NextStep } from "./next-step";
import { agentResultText } from "./plan/agent-tasks";
import { planTaskText } from "./plan/text";

/** Approvals have their own card, with what they would do. */
export type ShownStep = Exclude<NextStep, { kind: "approve" }>;

export function nextStepText(step: ShownStep, m: Messages, locale: Locale, targetPriceCents?: number): { title: string; body: string } {
  const t = m.nextStep;
  switch (step.kind) {
    case "resume":
      return { title: t.resumeTitle, body: t.resumeBody };
    case "blocked":
      return { title: t.blockedTitle, body: fmt(t.blockedBody, { mission: lookup(m, `missionKinds.${step.mission}`) }) };
    case "todos":
      return { title: step.count === 1 ? t.todosTitleOne : fmt(t.todosTitle, { count: step.count }), body: t.todosBody };
    case "add_costs":
      return { title: t.costsTitle, body: t.costsBody };
    case "complete_data":
      return { title: t.dataTitle, body: fmt(t.dataBody, { fields: step.fields.map((k) => lookup(m, `fields.${k}`)).join(", ") }) };
    case "wait":
      return { title: t.waitTitle, body: fmt(t.waitBody, { mission: lookup(m, `missionKinds.${step.mission}`) }) };
    case "start_plan":
      return { title: targetPriceCents ? fmt(t.planTitlePrice, { price: formatEUR(targetPriceCents, locale) }) : t.planTitle, body: t.planBody };
    case "plan_finished":
      return { title: t.finishedTitle, body: t.finishedBody };
    case "plan_task":
      return {
        title: planTaskText(step.task.key, step.task.params, m, locale),
        body: fmt(step.task.state === "late" ? m.planView.late : t.taskBody, { n: step.task.week }),
      };
    case "agent_waiting":
      return {
        title: m.planNeeds[step.need].title,
        body: `${lookup(m, `agents.${step.task.agent}.name`)}: ${agentResultText(step.task.result ?? {}, m, locale)}`,
      };
    case "upload_document":
      return { title: fmt(t.docTitle, { doc: lookup(m, `docTypes.${step.doc}`) }), body: step.missing === 1 ? t.docBodyOne : fmt(t.docBody, { count: step.missing }) };
    case "cut_spending":
      return { title: t.cutTitle, body: t.cutBody };
    case "all_set":
      return { title: t.doneTitle, body: t.doneBody };
  }
}
