import { describe, expect, it } from "vitest";
import { luciaPassportAsOf } from "@/lib/demo/lucia";
import { addDays, doneByData, planView, planWeek, weekEnds, type PlanFacts, type StoredPlanTask } from "./state";

const START = "2026-12-22";
const facts = (over: Partial<PlanFacts> = {}): PlanFacts => ({ passport: luciaPassportAsOf(new Date("2026-12-19T12:00:00Z")), documentTypes: [], canUpload: true, ...over });
const task = (key: string, week: number, owner: "you" | "agent", over: Partial<StoredPlanTask> = {}): StoredPlanTask => ({
  id: `${key}-${week}`,
  titleKey: `plan.${key}`,
  agent: "coordinator",
  status: "queued",
  ...over,
  params: { week, owner, ...over.params },
});
const tasks = [
  task("confirmPassport", 1, "you"),
  task("uploadDoc", 1, "you", { params: { doc: "payslip" } }),
  task("trackDocs", 1, "agent"),
  task("requestCirbe", 2, "you"),
  task("checkSavings", 4, "agent"),
  task("shareWithBroker", 10, "you"),
  task("finalCheck", 13, "agent"),
];
const view = (today: string, list = tasks, f = facts()) => planView(START, list, f, today);

describe("plan calendar", () => {
  it("counts weeks from the day the plan starts", () => {
    expect(planWeek(START, START)).toBe(1);
    expect(planWeek(START, "2026-12-28")).toBe(1);
    expect(planWeek(START, "2026-12-29")).toBe(2);
    expect(planWeek(START, "2026-12-01")).toBe(1); // a clock that is behind never gives week 0
    expect(weekEnds(START, 1)).toBe("2026-12-28");
    expect(weekEnds(START, 13)).toBe("2027-03-22");
  });

  it("isn't thrown off by the clocks changing", () => {
    // 28 March 2027 has 23 hours in Madrid.
    expect(planWeek("2027-03-22", "2027-03-28")).toBe(1);
    expect(planWeek("2027-03-22", "2027-03-29")).toBe(2);
    expect(addDays("2027-03-27", 2)).toBe("2027-03-29");
  });
});

describe("planView", () => {
  it("opens on week 1 with the user's tasks for it", () => {
    const v = view(START);
    expect(v).toMatchObject({ week: 1, finished: false, done: 0, total: 4 }); // the user's own
    expect(v.mine.map((i) => i.key)).toEqual(["confirmPassport", "uploadDoc"]);
    expect(v.weeks.map((w) => [w.week, w.state])).toEqual([[1, "current"], [2, "future"], [4, "future"], [10, "future"], [13, "future"]]);
  });

  it("carries unfinished tasks forward as late, before this week's", () => {
    const v = view("2026-12-30", [task("confirmPassport", 1, "you", { status: "done" }), ...tasks.slice(1)]);
    expect(v.week).toBe(2);
    expect(v.mine.map((i) => [i.key, i.state])).toEqual([["uploadDoc", "late"], ["requestCirbe", "now"]]);
    expect(v.done).toBe(1);
  });

  it("ticks off what the data already answers, and un-ticks it if the data goes away", () => {
    expect(view(START, tasks, facts({ documentTypes: ["payslip"] })).weeks[0].items.find((i) => i.key === "uploadDoc")).toMatchObject({ state: "done", byData: true });
    expect(view(START).weeks[0].items.find((i) => i.key === "uploadDoc")).toMatchObject({ state: "now", byData: false });
  });

  it("keeps what was done this week in sight, so a tick can be undone", () => {
    const done = task("confirmPassport", 1, "you", { status: "done", changedOn: "2026-12-30" });
    const inWeek2 = view("2026-12-31", [done, ...tasks.slice(1)]);
    expect(inWeek2.now.map((i) => [i.key, i.state])).toEqual([["confirmPassport", "done"], ["uploadDoc", "late"], ["requestCirbe", "now"]]);
    expect(inWeek2.mine.map((i) => i.key)).toEqual(["uploadDoc", "requestCirbe"]);
    expect(view("2027-01-05", [done, ...tasks.slice(1)]).now.map((i) => i.key)).toEqual(["uploadDoc", "requestCirbe"]);
  });

  it("lets only the data say that a document is there", () => {
    const claimed = view(START, [task("uploadDoc", 1, "you", { status: "done", params: { doc: "payslip" } })]);
    expect(claimed.mine[0]).toMatchObject({ key: "uploadDoc", state: "now", tickable: false });
    expect(view(START).mine[0]).toMatchObject({ key: "confirmPassport", tickable: true });
    expect(view(START).weeks[0].items.find((i) => i.owner === "agent")).toMatchObject({ tickable: false });
  });

  it("follows the order the plan was written in", () => {
    const list = [task("requestCirbe", 1, "you", { params: { order: 2 } }), task("confirmPassport", 1, "you", { params: { order: 0 } }), task("tenureWait", 1, "you", { params: { order: 1 } })];
    expect(view(START, list).mine.map((i) => i.key)).toEqual(["confirmPassport", "tenureWait", "requestCirbe"]);
  });

  it("never asks a demo visitor to upload", () => {
    const v = view(START, tasks, facts({ canUpload: false }));
    expect(v.total).toBe(3);
    expect(v.mine.map((i) => i.key)).toEqual(["confirmPassport"]);
  });

  it("lets the user skip a task, which then neither counts nor comes back", () => {
    const skipped = task("requestCirbe", 1, "you", { status: "done", changedOn: START, params: { skipped: true } });
    const v = view(START, [task("confirmPassport", 1, "you"), skipped]);
    expect(v).toMatchObject({ done: 0, total: 1 });
    expect(v.mine.map((i) => i.key)).toEqual(["confirmPassport"]);
    expect(v.now.map((i) => [i.key, i.state])).toEqual([["confirmPassport", "now"], ["requestCirbe", "skipped"]]); // still there to bring back
    // A skipped upload stays skipped, unless the document arrives.
    const doc = task("uploadDoc", 1, "you", { status: "done", params: { doc: "payslip", skipped: true } });
    expect(view(START, [doc]).weeks[0].items[0].state).toBe("skipped");
    expect(view(START, [doc]).skippedDocs).toEqual(["payslip"]);
    expect(view(START, [doc], facts({ documentTypes: ["payslip"] })).weeks[0].items[0].state).toBe("done");
  });

  it("drops an upload the bank no longer asks for after a change of job", () => {
    const f = facts();
    const selfEmployed = { ...f.passport, "employment.status": { ...f.passport["employment.status"]!, value: "self_employed" } };
    const payslip = [task("uploadDoc", 1, "you", { params: { doc: "payslip" } })];
    expect(view(START, payslip).total).toBe(1);
    expect(view(START, payslip, facts({ passport: selfEmployed })).total).toBe(0);
  });

  it("counts the data missing today, not on the day of the approval", () => {
    const passport = { ...facts().passport };
    delete passport["personal.age"];
    const v = view(START, [task("completeData", 1, "you", { params: { count: 5 } })], facts({ passport }));
    expect(v.mine[0].params.count).toBe(1);
  });

  it("finishes after week 13 and leaves what wasn't done as late", () => {
    expect(view("2027-03-22")).toMatchObject({ week: 13, finished: false });
    const v = view("2027-03-23");
    expect(v).toMatchObject({ week: 13, finished: true });
    expect(v.weeks.every((w) => w.state === "past")).toBe(true);
    expect(v.mine.map((i) => i.key)).toEqual(["confirmPassport", "uploadDoc", "requestCirbe", "shareWithBroker"]);
  });

  it("ignores tasks without a valid week instead of breaking", () => {
    expect(view(START, [task("confirmPassport", 0, "you"), task("requestCirbe", 99, "you")]).total).toBe(0);
  });
});

describe("doneByData", () => {
  it("knows when the key data is complete and when there are no late payments", () => {
    const f = facts();
    expect(doneByData("completeData", {}, f)).toBe(true);
    const missing = { ...f.passport };
    delete missing["personal.age"];
    expect(doneByData("completeData", {}, { ...f, passport: missing })).toBe(false);
    expect(doneByData("fixCredit", {}, f)).toBe(f.passport["debts.missed_payments"]?.value === false);
    expect(doneByData("requestCirbe", {}, f)).toBe(false);
  });
});
