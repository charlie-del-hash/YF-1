import { CircleUserRound, Cog } from "lucide-react";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { AGENTS, type AgentId } from "@/lib/agents/types";
import type { Messages } from "@/lib/i18n";
import { formatDateTime } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";
import { actorLabel, auditLine, type AuditRow } from "@/lib/missions/audit-text";

export function ActivityFeed({ rows, m, locale, emptyText }: { rows: AuditRow[]; m: Messages; locale: Locale; emptyText: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  return (
    <ol className="space-y-3" data-testid="activity-feed">
      {rows.map((row) => (
        <li key={row.id} className="flex gap-3">
          {row.actor === "agent" && row.agent && (AGENTS as readonly string[]).includes(row.agent) ? (
            <AgentAvatar agent={row.agent as AgentId} size="sm" />
          ) : row.actor === "user" ? (
            <CircleUserRound aria-hidden className="size-6 shrink-0 text-primary" />
          ) : (
            <Cog aria-hidden className="size-6 shrink-0 text-muted-foreground" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm">
              <span className="font-medium">{actorLabel(row, m)}</span> · {auditLine(row, m, locale)}
            </p>
            <time className="text-xs text-muted-foreground" dateTime={row.createdAt}>
              {formatDateTime(row.createdAt, locale)}
            </time>
          </div>
        </li>
      ))}
    </ol>
  );
}
