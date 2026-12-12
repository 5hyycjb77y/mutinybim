// @mutinybim-bare-kernel: synthetic metres, an empty room and a saved slide fixture.
import { rectangle, snap } from "../furnish-geometry";
import { halos, sweptArc, travelZones, type Context } from "../furnish-halos";
import { DEFAULT_CARD_INPUTS } from "../bookcases-card-model";
import { savedSlides } from "./bookcase-report";

const item = { at: { x: 3, y: 3 }, depth: .6, width: .6, turn: 0 };
const empty: Context = { obstacles: [], kitchen: [], swings: [], travel: [], missing: [] };

it("cannot prove a footprint in an empty house from a placeholder obstacle without geometry", () => {
  const obstacles = [{ name: "unresolved wall", ring: [] }];
  expect(halos(item, "chair", { ...empty, obstacles }).find(h => h.name === "Footprint")?.verdict).toBe("not proven");
});

it("cannot count the same stored bookcase stroke twice while the other leaf is absent", () => {
  const origin = { x: 0, y: 0 };
  const travel = travelZones(origin, DEFAULT_CARD_INPUTS, savedSlides(), "recessed");
  const verdict = (zones: typeof travel) => halos(item, "walk", { ...empty, travel: zones })
    .find(h => h.name === "Bookcase travel")?.verdict;
  expect(verdict(travel)).toBe("pass");
  expect(verdict([travel[0], { ...travel[0] }])).toBe("not proven");
});

it("preserves an uncertain swing when a piece misses the estimated arc", () => {
  const hinge = { x: 0, y: 0 };
  const arc = { name: "hall door", ring: sweptArc(hinge, .9, 0, 90) };
  const verdict = (uncertain: boolean) => halos(item, "walk", { ...empty, swings: [{ ...arc, uncertain }] })
    .find(h => h.name === "Door swing")?.verdict;
  expect(verdict(false)).toBe("pass");
  expect(verdict(true)).toBe("not proven");
});

it("keeps the last rug grid snap on the rug so a second identical drop stays snapped", () => {
  const rug = { at: { x: 0, y: 0 }, turn: 0, depth: 1.96, width: 2 };
  const first = snap({ ...item, at: { x: .97, y: 0 } }, [], [rug]);
  expect(first.guide).toBe("rug grid");
  expect(first.at.x).toBeLessThanOrEqual(rectangle(rug)[1].x);
  expect(snap({ ...item, at: first.at }, [], [rug])).toEqual(first);
});
