/** The plan in a few sentences: the weekly check-in, and the answer to "¿cómo voy?" in the chat. */
import { fmt, lookup, type Messages } from "../i18n";
import type { Locale } from "../i18n/types";
import { agentResultText } from "./agent-tasks";
import { PLAN_WEEKS, type PlanItem, type PlanView } from "./state";
import { planTaskText } from "./text";

const NEWS = 3;

export function planSummary(view: PlanView, m: Messages, locale: Locale): string {
  const t = m.planSummary;
  const agent = (i: PlanItem) => lookup(m, `agents.${i.agent}.name`);
  const found = (i: PlanItem) => `• ${agent(i)}: ${agentResultText(i.result ?? {}, m, locale)}`;

  const parts = [
    `${view.finished ? t.finished : fmt(t.week, { n: view.week, total: PLAN_WEEKS })} ${fmt(m.planView.progress, { done: view.done, total: view.total })}.`,
  ];
  if (view.news.length) {
    // The latest ones: after a long pause there can be many, and the plan has them all.
    const byDay = [...view.news].sort((a, b) => String(a.result?.on ?? "").localeCompare(String(b.result?.on ?? "")));
    const older = view.news.length - NEWS;
    parts.push([t.news, ...byDay.slice(-NEWS).map(found), ...(older > 0 ? [`• ${older === 1 ? t.newsMoreOne : fmt(t.newsMore, { count: older })}`] : [])].join("\n"));
  }
  if (view.waiting.length) parts.push([t.waiting, ...view.waiting.map(found)].join("\n"));

  const [next, ...rest] = view.mine;
  if (view.finished) parts.push(t.finishedNext);
  else if (next) {
    const more = rest.length === 0 ? "" : ` ${rest.length === 1 ? m.nextStep.taskMoreOne : fmt(m.nextStep.taskMore, { count: rest.length })}.`;
    parts.push(`${fmt(t.next, { task: planTaskText(next.key, next.params, m, locale) })}${more}`);
  } else if (!view.waiting.length) parts.push(m.planView.nothingNow);
  return parts.join("\n\n");
}
