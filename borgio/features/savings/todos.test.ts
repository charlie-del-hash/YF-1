import { describe, expect, it } from "vitest";
import { isAboutBill } from "./todos";

describe("isAboutBill", () => {
  const bill = { id: "b1", name: "Móvil" };
  it("matches by bill, so two bills with the same name aren't confused", () => {
    expect(isAboutBill({ costId: "b1", name: "Móvil" }, bill)).toBe(true);
    expect(isAboutBill({ costId: "b2", name: "Móvil" }, bill)).toBe(false);
  });
  it("falls back to the name for older to-dos", () => {
    expect(isAboutBill({ name: "Móvil" }, bill)).toBe(true);
    expect(isAboutBill({ name: "Gimnasio" }, bill)).toBe(false);
  });
});
