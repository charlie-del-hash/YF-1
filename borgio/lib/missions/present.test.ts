import { describe, expect, it } from "vitest";
import { getMessages } from "@/lib/i18n";
import { missionNote } from "./present";

const m = getMessages("es");

describe("what a mission is waiting for", () => {
  it.each([
    ["running", false, m.missionUi.working],
    ["running", true, m.missionUi.pausedNotice],
    ["waiting_approval", false, m.missionUi.proposalReady],
    ["waiting_approval", true, m.missionUi.proposalReady], // It can be decided while paused.
    ["blocked", false, m.missionUi.blockedNotice],
    ["blocked", true, m.missionUi.pausedNotice], // The permission may be back on already.
    ["failed", false, m.missionUi.failedNotice],
    ["cancelled", false, m.missionUi.failedNotice],
    ["completed", false, null],
  ] as const)("%s, paused: %s", (status, paused, note) => {
    expect(missionNote(status, paused, m)).toBe(note);
  });
});
