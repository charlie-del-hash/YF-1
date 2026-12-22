import { createHash } from "node:crypto";
import type { JsonObject } from "@/lib/agents/types";

/** The same key always gives the same id (a version 8 UUID). */
export function idFrom(key: string): string {
  const h = createHash("sha256").update(key).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** A step that failed half-way runs again: its tasks get the same ids, so none is created twice. */
export function taskId(missionId: string, task: { titleKey: string; params?: JsonObject }, index: number): string {
  // A cut is known by its bill, because a second try can find fewer of them.
  const which = task.titleKey.startsWith("cuts.") ? (task.params?.costId ?? "") : index;
  return idFrom(`task:${missionId}:${task.titleKey}:${which}`);
}
