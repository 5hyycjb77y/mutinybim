/**
 * #718: the repair pass of an auto-tag run. A tag with no clear spot may take
 * one held by up to two tags of the same run, when each of those has another
 * clear spot of its own. Boxes here are plain paper rectangles.
 */
import { RunTags, repairRun, type RunSlot } from "../src/annotation/auto-tag";

const box = (x: number, y = 0, w = 10, h = 4) => ({ itemId: "t", min: { x, y }, max: { x: x + w, y: y + h } });

/** The first pass: each slot in order takes its first clear spot no placed tag overlaps. */
function greedy(slots: readonly RunSlot[]): { at: Map<number, number>; ours: RunTags } {
  const at = new Map<number, number>();
  const ours = new RunTags();
  for (const s of slots) {
    const i = s.boxes.findIndex((b, k) => s.clear[k] && ours.hits(b).length === 0);
    if (i < 0) continue;
    at.set(s.order, i);
    ours.add(s.order, s.boxes[i]!);
  }
  return { at, ours };
}

describe("auto-tag repair pass", () => {
  it("moves the window mark aside so the fixture mark gets the only spot it has", () => {
    const window: RunSlot = { order: 0, boxes: [box(0), box(20)], clear: [true, true] };
    const fixture: RunSlot = { order: 1, boxes: [box(5), box(40)], clear: [true, false] };
    const { at, ours } = greedy([window, fixture]);
    expect([...at]).toEqual([[0, 0]]);
    expect(repairRun([window, fixture], at, ours)).toBe(1);
    expect([...at].sort()).toEqual([[0, 1], [1, 0]]);
    expect(ours.hits(box(-100, -100, 1000, 1000))).toEqual([0, 1]);
  });

  it("leaves both where they are when the one in the way has nowhere else to go", () => {
    const window: RunSlot = { order: 0, boxes: [box(0), box(20)], clear: [true, false] };
    const fixture: RunSlot = { order: 1, boxes: [box(5)], clear: [true] };
    const { at, ours } = greedy([window, fixture]);
    expect(repairRun([window, fixture], at, ours)).toBe(0);
    expect([...at]).toEqual([[0, 0]]);
  });

  it("never moves a tag onto another placed tag, and pushes at most two aside", () => {
    // a's only other spot is where c sits: a can't move, so b stays out.
    const a: RunSlot = { order: 0, boxes: [box(0), box(30)], clear: [true, true] };
    const c: RunSlot = { order: 1, boxes: [box(30)], clear: [true] };
    const b: RunSlot = { order: 2, boxes: [box(2)], clear: [true] };
    const first = greedy([a, c, b]);
    expect(repairRun([a, c, b], first.at, first.ours)).toBe(0);
    // Three tags under the one spot d has: past the cap, nothing moves.
    const row = [0, 1, 2].map((k): RunSlot => ({ order: k, boxes: [box(k * 4, 0, 4), box(k * 4, 20, 4)], clear: [true, true] }));
    const d: RunSlot = { order: 3, boxes: [box(0, 0, 12)], clear: [true] };
    const second = greedy([...row, d]);
    expect(repairRun([...row, d], second.at, second.ours)).toBe(0);
    expect([...second.at]).toEqual([[0, 0], [1, 0], [2, 0]]);
  });

  it("moves two at once when both are in the way, the same way every time", () => {
    const left: RunSlot = { order: 0, boxes: [box(0), box(0, 20)], clear: [true, true] };
    const right: RunSlot = { order: 1, boxes: [box(12), box(12, 20)], clear: [true, true] };
    const wide: RunSlot = { order: 2, boxes: [box(4, 0, 12)], clear: [true] };
    const runOnce = () => {
      const { at, ours } = greedy([left, right, wide]);
      repairRun([left, right, wide], at, ours);
      return [...at].sort();
    };
    expect(runOnce()).toEqual([[0, 1], [1, 1], [2, 0]]);
    expect(runOnce()).toEqual(runOnce());
  });

  it("stops when the run's limit is reached", () => {
    const window: RunSlot = { order: 0, boxes: [box(0), box(20)], clear: [true, true] };
    const fixture: RunSlot = { order: 1, boxes: [box(5)], clear: [true] };
    const { at, ours } = greedy([window, fixture]);
    expect(repairRun([window, fixture], at, ours, () => false)).toBe(0);
  });
});
