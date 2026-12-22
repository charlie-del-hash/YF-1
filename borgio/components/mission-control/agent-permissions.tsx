"use client";

import { useOptimistic, useState, useTransition } from "react";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { Switch } from "@/components/ui/switch";
import { setPermissionAction } from "@/features/missions/actions";
import { AGENT_CAPABILITIES, isAllowed } from "@/lib/agents/registry";
import { AGENTS, type AgentId, type AgentPermissions, type Capability } from "@/lib/agents/types";
import { fmt } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";

export function AgentPermissionsPanel({ permissions }: { permissions: AgentPermissions }) {
  const { m } = useI18n();
  const router = useRouter();
  // Once a save ends, well or badly, this falls back to what the server says is in force.
  const [local, show] = useOptimistic(permissions, (now, c: { agent: AgentId; cap: Capability; allowed: boolean }) => ({ ...now, [c.agent]: { ...(now[c.agent] ?? {}), [c.cap]: c.allowed } }));
  const [saving, setSaving] = useState<string[]>([]);
  const [, start] = useTransition();
  const [error, setError] = useState(false);
  // An agent with something turned off starts open: it may be what's holding up a mission.
  const [startOpen] = useState(() => AGENTS.filter((a) => AGENT_CAPABILITIES[a].some((cap) => !isAllowed(permissions, a, cap))));

  const allowance = (agent: AgentId) => {
    const all = AGENT_CAPABILITIES[agent];
    const on = all.filter((cap) => isAllowed(local, agent, cap)).length;
    if (all.length === 0) return m.missionControl.noCapabilities;
    return on === all.length ? m.missionControl.allAllowed : fmt(m.missionControl.someAllowed, { on, total: all.length });
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{m.missionControl.agentsHint}</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {m.missionControl.permissionError}
        </p>
      )}
      <ul className="divide-y">
        {AGENTS.map((agent) => (
          <li key={agent}>
            <details className="group" open={startOpen.includes(agent)} data-testid={`agent-${agent}`}>
              <summary className="flex cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
                <AgentAvatar agent={agent} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{m.agents[agent].name}</span>
                  <span className="block text-xs text-muted-foreground">{allowance(agent)}</span>
                </span>
                <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <p className="pl-12 text-xs text-muted-foreground">{m.agents[agent].role}</p>
              <ul className="space-y-2 pt-2 pb-3 pl-12">
                {AGENT_CAPABILITIES[agent].map((cap) => {
                  const id = `perm-${agent}-${cap}`;
                  const allowed = isAllowed(local, agent, cap);
                  return (
                    <li key={cap} className="flex items-center justify-between gap-3">
                      <label htmlFor={id} className="text-sm">
                        {m.capabilities[cap]}
                      </label>
                      <Switch
                        id={id}
                        checked={allowed}
                        data-testid={id}
                        aria-busy={saving.includes(id)}
                        onCheckedChange={(next) => {
                          if (saving.includes(id)) return;
                          setError(false);
                          setSaving((prev) => [...prev, id]);
                          start(async () => {
                            show({ agent, cap, allowed: next });
                            const r = await setPermissionAction({ agent, capability: cap, allowed: next }).catch(() => ({ ok: false }));
                            start(() => {
                              if (!r.ok) setError(true);
                              setSaving((prev) => prev.filter((x) => x !== id));
                              router.refresh();
                            });
                          });
                        }}
                      />
                    </li>
                  );
                })}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
