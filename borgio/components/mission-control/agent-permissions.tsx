"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { Switch } from "@/components/ui/switch";
import { setPermissionAction } from "@/features/missions/actions";
import { AGENT_CAPABILITIES, isAllowed } from "@/lib/agents/registry";
import { AGENTS, type AgentPermissions } from "@/lib/agents/types";
import { useI18n } from "@/lib/i18n/client";

export function AgentPermissionsPanel({ permissions }: { permissions: AgentPermissions }) {
  const { m } = useI18n();
  const router = useRouter();
  const [local, setLocal] = useState(permissions);
  const [, start] = useTransition();
  const [error, setError] = useState(false);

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
          <li key={agent} className="py-3">
            <div className="flex items-center gap-3">
              <AgentAvatar agent={agent} />
              <div className="min-w-0">
                <p className="font-medium">{m.agents[agent].name}</p>
                <p className="text-xs text-muted-foreground">{m.agents[agent].role}</p>
              </div>
            </div>
            {AGENT_CAPABILITIES[agent].length === 0 ? (
              <p className="mt-2 pl-12 text-xs text-muted-foreground">{m.missionControl.noCapabilities}</p>
            ) : (
              <ul className="mt-2 space-y-2 pl-12">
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
                        onCheckedChange={(next) => {
                          setError(false);
                          setLocal((prev) => ({ ...prev, [agent]: { ...(prev[agent] ?? {}), [cap]: next } }));
                          start(async () => {
                            try {
                              const r = await setPermissionAction({ agent, capability: cap, allowed: next });
                              if (!r.ok) setError(true);
                            } catch {
                              setError(true);
                            }
                            router.refresh();
                          });
                        }}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
