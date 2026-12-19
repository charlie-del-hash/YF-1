import "server-only";
import { getPhraser } from "@/lib/llm/provider";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import type { EngineDeps } from "./engine";

/** Engine dependencies for one verified user. */
export function engineFor(userId: string): EngineDeps {
  return { store: new SupabaseEngineStore(userId), phrase: getPhraser() };
}
