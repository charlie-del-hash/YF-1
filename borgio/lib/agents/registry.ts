import type { AgentId, AgentPermissions, Capability } from "./types";

/** Which capabilities each agent uses, so the permissions screen only shows real toggles. */
export const AGENT_CAPABILITIES: Record<AgentId, Capability[]> = {
  coordinator: [],
  passport: ["read_passport", "propose_actions", "prepare_sharing"],
  mortgage: ["read_passport", "propose_actions"],
  savings: ["read_passport", "propose_actions"],
  investment: ["read_passport"],
  insurance: ["read_passport"],
  documents: ["read_passport", "request_documents"],
};

/** Accent colour per agent (Tailwind classes), used for avatars and feed dots. */
export const AGENT_COLORS: Record<AgentId, string> = {
  coordinator: "bg-[oklch(0.45_0.09_170)] text-white",
  passport: "bg-[oklch(0.5_0.12_250)] text-white",
  mortgage: "bg-[oklch(0.5_0.13_30)] text-white",
  savings: "bg-[oklch(0.5_0.12_145)] text-white",
  investment: "bg-[oklch(0.48_0.13_300)] text-white",
  insurance: "bg-[oklch(0.5_0.1_200)] text-white",
  documents: "bg-[oklch(0.48_0.08_80)] text-white",
};

export function isAllowed(perms: AgentPermissions, agent: AgentId, capability: Capability | null): boolean {
  if (capability === null) return true;
  return perms[agent]?.[capability] !== false;
}
