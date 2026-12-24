import type { MissionDef, MissionKind } from "../types";
import { depositNeeded, homeAffordability, mortgageReadinessMission, mortgageReady90 } from "./mortgage";
import { cutSpending, documentCollection, emergencyFund, sharePassport } from "./savings";

export const MISSIONS: Record<MissionKind, MissionDef> = {
  mortgage_ready_90: mortgageReady90,
  home_affordability: homeAffordability,
  deposit_needed: depositNeeded,
  mortgage_readiness: mortgageReadinessMission,
  cut_spending: cutSpending,
  emergency_fund: emergencyFund,
  document_collection: documentCollection,
  share_passport: sharePassport,
};

export function missionDef(kind: MissionKind): MissionDef {
  return MISSIONS[kind];
}
