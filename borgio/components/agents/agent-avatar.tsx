import { Bot, FileText, House, IdCard, PiggyBank, Shield, TrendingUp, type LucideIcon } from "lucide-react";
import { AGENT_COLORS } from "@/lib/agents/registry";
import type { AgentId } from "@/lib/agents/types";
import { cn } from "@/lib/utils";

const ICONS: Record<AgentId, LucideIcon> = {
  coordinator: Bot,
  passport: IdCard,
  mortgage: House,
  savings: PiggyBank,
  investment: TrendingUp,
  insurance: Shield,
  documents: FileText,
};

export function AgentAvatar({ agent, size = "md", label }: { agent: AgentId; size?: "sm" | "md"; label?: string }) {
  const Icon = ICONS[agent];
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full", AGENT_COLORS[agent], size === "sm" ? "size-6" : "size-9")}
    >
      <Icon className={size === "sm" ? "size-3.5" : "size-4.5"} />
    </span>
  );
}
