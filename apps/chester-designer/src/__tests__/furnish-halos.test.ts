// @mutinybim-bare-kernel: synthetic envelopes in metres
import { halos, summarize, sweptArc, travelZones, type Context } from "../furnish-halos";
import { rectangle } from "../furnish-geometry";
import { DEFAULT_CARD_INPUTS } from "../bookcases-card-model";
import { savedSlides } from "./bookcase-report";

const at = { x: 0, y: 0 }, item = { at, depth: .6, width: .6, turn: 0 };
const context: Context = { obstacles: [], kitchen: [], swings: [], travel: [], missing: [] };
const box = (x: number, y: number) => rectangle({ at: { x, y }, depth: .1, width: .1, turn: 0 });

it("distinguishes pull-back behind the seat from the front walkway, including rotation", () => {
  const c = { ...context, obstacles: [{ name: "wall", ring: box(0, -.85) }] };
  const turned = { ...item, turn: 90 };
  expect(halos(turned, "chair", c)[1]).toMatchObject({ verdict: "fail", reason: "Overlaps wall" });
  expect(halos(turned, "walk", c)[1].verdict).toBe("pass");
  expect(halos({ ...item, turn: -90 }, "walk", c)[1].verdict).toBe("fail");
  expect(halos(item, "chair", c)[1].verdict).toBe("pass");
});

it("tests the sweep between both end poses and keeps kitchen guidance independent", () => {
  const c = { ...context, swings: [{ name: "hinge", ring: sweptArc(at, .9, 0, 90) }],
    kitchen: [{ name: "sink work zone", ring: box(1.2, .5) }] };
  const p = { ...item, at: { x: .5, y: .5 }, depth: .15, width: .15 };
  const a = halos(p, "walk", c);
  expect(a.find(h => h.name === "Door swing")?.verdict).toBe("fail");
  expect(a.find(h => h.name.startsWith("Kitchen"))?.verdict).toBe("pass");
  const b = halos({ ...p, at: { x: 1.2, y: .5 } }, "walk", c);
  expect(b.find(h => h.name === "Door swing")?.verdict).toBe("pass");
  expect(b.find(h => h.name.startsWith("Kitchen"))?.verdict).toBe("fail");
});

it("blocks the book leaf's signed travel from a matching saved report only", () => {
  const report = savedSlides();
  const zones = travelZones(at, DEFAULT_CARD_INPUTS, report, "recessed");
  expect(zones).toHaveLength(2);
  const book = halos({ ...item, at: { x: .18, y: 1.8 } }, "walk", { ...context, travel: zones }).at(-1);
  expect(book).toMatchObject({ verdict: "fail", reason: "Overlaps Book leaf travel" });
  expect(halos({ ...item, at: { x: 1.8, y: .18 } }, "walk", { ...context, travel: zones }).at(-1)?.verdict).toBe("pass");
  expect(travelZones(at, { ...DEFAULT_CARD_INPUTS, openingWidth: 56.5 }, report, "recessed")).toEqual([]);
  expect(travelZones(undefined, DEFAULT_CARD_INPUTS, report, "recessed")).toEqual([]);
  expect(travelZones(at, DEFAULT_CARD_INPUTS, undefined, "recessed")).toEqual([]);
});

it("never passes an empty check or room", () => {
  expect(summarize([])).toBe("not proven");
  expect(summarize(halos(item, "chair", context))).toBe("not proven");
});
