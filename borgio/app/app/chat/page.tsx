import type { Metadata } from "next";
import Link from "next/link";
import { Check, CheckCheck, X } from "lucide-react";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { ChatComposer } from "@/components/chat/composer";
import { RealtimeRefresh } from "@/components/mission-control/realtime-refresh";
import { ApprovalButtons } from "@/components/missions/approval-buttons";
import { MissionCard } from "@/components/missions/mission-card";
import { MissionResult } from "@/components/missions/mission-result";
import { ScrollToBottom } from "@/components/scroll-to-bottom";
import { Button } from "@/components/ui/button";
import { loadChat, type ChatMessage } from "@/features/chat/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { AGENTS, type AgentId } from "@/lib/agents/types";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import { formatTime } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { provisionalResult } from "@/lib/missions/preview";
import type { Locale } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.nav.chat };
}

const isAgent = (a: string | null): a is AgentId => a !== null && (AGENTS as readonly string[]).includes(a);

function Card({ msg, data, m, locale, paused }: { msg: ChatMessage; data: Awaited<ReturnType<typeof loadChat>>; m: Messages; locale: Locale; paused: boolean }) {
  const card = msg.card;
  if (!card) return null;
  if (card.type === "mission") {
    const mission = data.missions.get(card.missionId);
    if (!mission) return null;
    // Show the live card on the latest message about a mission; the result on the completion message.
    // The approval has its own message, with what it would do.
    const asksInChat = data.messages.some((x) => x.card?.type === "approval" && x.card.missionId === mission.id);
    const isResult = mission.status === "completed" && msg.body && msg.id === lastMessageFor(data.messages, mission.id)?.id;
    return (
      <div className="mt-2 space-y-2">
        {isResult ? (
          <div className="rounded-lg border bg-card p-3">
            <MissionResult kind={mission.kind} result={mission.result} m={m} locale={locale} />
            <Link href={`/app/missions/${mission.id}`} className="mt-2 inline-block text-xs font-medium text-primary underline-offset-4 hover:underline" data-testid="mission-detail-link">
              {m.missionUi.viewMission}
            </Link>
          </div>
        ) : msg.id === firstMessageFor(data.messages, mission.id)?.id && mission.status !== "completed" ? (
          <MissionCard mission={mission} m={m} locale={locale} paused={paused} compact via="chat" showApproval={!asksInChat} />
        ) : null}
      </div>
    );
  }
  if (card.type === "approval") {
    const approval = data.approvals.get(card.approvalId);
    if (!approval) return null;
    const mission = approval.missionId ? data.missions.get(approval.missionId) : undefined;
    const preview = mission ? provisionalResult(mission) : null;
    return (
      <div className="mt-2 rounded-lg border border-warning/40 bg-warning-soft p-3" data-testid="chat-approval">
        <p className="text-sm font-medium">{lookup(m, `approvalActions.${approval.action}`)}</p>
        <p className="mb-2 text-xs text-muted-foreground">{lookup(m, `approvalExplain.${approval.action}`)}</p>
        {approval.status === "pending" && mission && preview && (
          <div className="mb-2 rounded-lg bg-card p-3" data-testid="approval-preview">
            <MissionResult kind={mission.kind} result={preview} m={m} locale={locale} brief />
            <Link href={`/app/missions/${mission.id}`} className="mt-2 inline-block py-1 text-xs font-medium text-primary underline-offset-4 hover:underline">
              {mission.kind === "mortgage_ready_90" ? m.missionUi.readPlan : m.missionUi.viewMission}
            </Link>
          </div>
        )}
        {approval.status === "pending" ? (
          <ApprovalButtons approvalId={approval.id} via="chat" />
        ) : (
          <p className="flex items-center gap-1 text-sm font-medium">
            {approval.status === "approved" ? <Check className="size-4 text-success" /> : <X className="size-4 text-destructive" />}
            {fmt(m.chat.decided, { decision: lookup(m, `stepStatus.${approval.status}`) })}
          </p>
        )}
      </div>
    );
  }
  if (card.type === "documents") {
    return card.missing.length ? (
      <div className="mt-2 space-y-2">
        <ul className="list-disc space-y-0.5 pl-5 text-sm">
          {card.missing.map((d) => (
            <li key={d}>{lookup(m, `docTypes.${d}`)}</li>
          ))}
        </ul>
        <Button asChild size="sm" variant="outline">
          <Link href="/app/passport">{m.chat.uploadInPassport}</Link>
        </Button>
      </div>
    ) : null;
  }
  if (card.type === "open") {
    return (
      <Button asChild size="sm" variant="outline" className="mt-2">
        <Link href={card.screen === "plan" ? "/app/mortgage" : "/app"} data-testid={`chat-open-${card.screen}`}>
          {card.screen === "plan" ? m.chat.openPlan : m.chat.openHome}
        </Link>
      </Button>
    );
  }
  return null;
}

function firstMessageFor(messages: ChatMessage[], missionId: string) {
  return messages.find((x) => x.card?.type === "mission" && x.card.missionId === missionId);
}
function lastMessageFor(messages: ChatMessage[], missionId: string) {
  return [...messages].reverse().find((x) => x.card?.type === "mission" && x.card.missionId === missionId);
}

export default async function ChatPage() {
  const viewer = await requireOnboardedViewer("/app/chat");
  const [{ m, locale }, data] = await Promise.all([getI18n(), loadChat()]);

  return (
    // As tall as what's left between the bars, so a short chat needs no scrolling. The margin undoes the shell's padding.
    <div className={cn("-mb-8 flex flex-col", viewer.isDemo ? "min-h-[calc(100dvh-9.5rem)] lg:min-h-[calc(100dvh-2rem)]" : "min-h-[calc(100dvh-7.5rem)] lg:min-h-dvh")}>
      <RealtimeRefresh userId={viewer.id} />
      <ScrollToBottom token={data.messages.length} />
      <header className="sticky top-14 z-20 flex items-center gap-3 bg-chat-header px-4 py-2.5 text-white lg:top-0">
        <AgentAvatar agent="coordinator" />
        <div className="min-w-0">
          <h1 className="font-semibold leading-tight">{m.chat.title}</h1>
          <p className="truncate text-xs opacity-80">{m.chat.status}</p>
        </div>
      </header>
      <div className="chat-wallpaper flex flex-1 flex-col">
        <p className="mx-auto mt-3 rounded-md bg-card/80 px-3 py-1 text-center text-xs text-muted-foreground shadow-xs">{m.chat.simulatorNote}</p>
        <ol className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-end gap-2 p-3" aria-live="polite" data-testid="chat-thread">
          {data.messages.length === 0 && <li className="text-center text-sm text-muted-foreground">{m.chat.empty}</li>}
          {data.messages.map((msg) =>
            msg.sender === "user" ? (
              <li key={msg.id} className="flex justify-end" data-sender="user">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-chat-out px-3 py-2 shadow-xs">
                  <p className="whitespace-pre-wrap text-sm">{msg.body}</p>
                  <p className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-muted-foreground">
                    {formatTime(msg.createdAt, locale)} <CheckCheck aria-hidden className="size-3 text-primary" />
                  </p>
                </div>
              </li>
            ) : (
              <li key={msg.id} className="flex items-end gap-2" data-sender="agent" data-agent={msg.agent ?? ""}>
                {isAgent(msg.agent) && <AgentAvatar agent={msg.agent} size="sm" />}
                <div className="max-w-[88%] rounded-2xl rounded-bl-sm bg-chat-in px-3 py-2 shadow-xs">
                  {isAgent(msg.agent) && <p className="text-xs font-semibold text-primary">{m.agents[msg.agent].name}</p>}
                  {msg.body && <p className="whitespace-pre-wrap text-sm">{msg.body}</p>}
                  <Card msg={msg} data={data} m={m} locale={locale} paused={viewer.agentsPaused} />
                  <p className="mt-0.5 text-right text-[10px] text-muted-foreground">{formatTime(msg.createdAt, locale)}</p>
                </div>
              </li>
            ),
          )}
        </ol>
      </div>
      <ChatComposer />
    </div>
  );
}
