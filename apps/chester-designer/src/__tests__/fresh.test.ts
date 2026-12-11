// A newer baked house: when a returning visitor's saved copy is offered the new house, and where "keep a copy" puts hers.
import { freeSlot, isStale, keepCopy } from "../fresh";
import type { ModelState } from "@permitzip/bim-kernel";

const state = { elements: { a: { id: "a" } }, connections: [] } as unknown as ModelState;
const opt = (note: string) => ({ state, note, savedAt: "2026-12-01T00:00:00.000Z" });

describe("a newer baked house", () => {
  it("offers the new house when her copy was made from an older one", () => {
    expect(isStale({ baked: "old" }, "new")).toBe(true);
  });
  it("counts a copy kept before the stamps as older", () => {
    expect(isStale({}, "new")).toBe(true);
  });
  it("leaves her alone when her copy is from this house", () => {
    expect(isStale({ baked: "same" }, "same")).toBe(false);
  });
  it("never asks a first-time visitor, or on a site built without a stamp", () => {
    expect(isStale(null, "new")).toBe(false);
    expect(isStale(undefined, "new")).toBe(false);
    expect(isStale({ baked: "old" }, undefined)).toBe(false);
  });
});

describe("keeping a copy of hers", () => {
  it("goes into the first free option, and keeps the others", () => {
    const k = keepCopy({ A: opt("mine") }, state, new Date("2026-12-11T10:00:00Z"));
    expect(k.slot).toBe("B");
    expect(k.options.A!.note).toBe("mine");
    expect(k.options.B!.state).toBe(state);
    expect(k.options.B!.note).toMatch(/before the house was updated/);
  });
  it("overwrites nothing when A, B and C are full (the file still carries it)", () => {
    const full = { A: opt("a"), B: opt("b"), C: opt("c") };
    const k = keepCopy(full, state);
    expect(k.slot).toBeUndefined();
    expect(k.options).toEqual(full);
    expect(freeSlot(full)).toBeUndefined();
  });
});
