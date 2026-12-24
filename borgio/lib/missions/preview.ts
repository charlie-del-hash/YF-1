/**
 * What a mission has worked out so far, in the shape of its final result, so
 * people can read a plan before they approve it (DECISIONS.md D37). The
 * result itself is only stored when the mission ends.
 */
import type { JsonObject, MissionKind, StepRecord } from "../agents/types";

export function provisionalResult(mission: { kind: MissionKind; result: JsonObject | null; steps: Pick<StepRecord, "key" | "output">[] }): JsonObject | null {
  if (mission.result) return mission.result;
  const out: Record<string, JsonObject | undefined> = Object.fromEntries(mission.steps.map((s) => [s.key, s.output ?? undefined]));
  switch (mission.kind) {
    case "mortgage_ready_90":
      return out.assess && out.plan ? { status: "ok", ...out.assess, plan: out.plan } : null;
    case "cut_spending":
      return out.cuts ? { status: "ok", ...out.cuts } : null;
    case "emergency_fund":
      return out.plan ? { status: "ok", ...out.plan } : null;
    default:
      return null;
  }
}
