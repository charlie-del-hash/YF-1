import { describe, expect, it } from "vitest";
import { taskId } from "./ids";

describe("ids of tasks created by a mission", () => {
  const cut = (costId: string) => ({ titleKey: "cuts.cancel_membership", params: { costId } });

  it("a cut keeps its id wherever it comes in the list, so a retry with fewer cuts repeats none", () => {
    expect(taskId("m1", cut("glovo"), 0)).toBe(taskId("m1", cut("glovo"), 3));
    expect(taskId("m1", cut("glovo"), 0)).not.toBe(taskId("m1", cut("uber"), 0));
    expect(taskId("m1", cut("glovo"), 0)).not.toBe(taskId("m2", cut("glovo"), 0));
  });

  it("tells apart the plan's tasks with the same title, by their place", () => {
    const upload = { titleKey: "plan.uploadDoc", params: { week: 1 } };
    expect(taskId("m1", upload, 0)).not.toBe(taskId("m1", upload, 1));
    expect(taskId("m1", upload, 0)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
