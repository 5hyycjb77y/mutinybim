// SPDX-License-Identifier: Apache-2.0
/** @jest-environment node */
import { installedFirstPartyPacks, PackSet, withPackSet } from "@permitzip/bim-pack";
import type { Beam, BimElement, ModelState, Slab, Vec2 } from "@permitzip/bim-kernel/types";
import { to } from "@permitzip/bim-units";
import { structuralLoadPath } from "../src";
import { deckSpans } from "../src/deck-check";
import { FT, twoBayFrame } from "./two-bay-frame";

/** The two-bay roof (beams at 0, 25 and 50 ft, the deck spanning between them), with some beams taken out or changed. */
function roof(without: readonly string[], change: (elements: Record<string, BimElement>) => void = () => {}): ModelState {
  const model = twoBayFrame();
  const elements: Record<string, BimElement> = { ...model.elements };
  for (const id of [...without, "RTU-1"]) delete elements[id];
  change(elements);
  return { ...model, elements };
}
/** What the load path says of deck edges, and each beam's live load, plf. */
function read(model: ModelState) {
  const path = withPackSet(PackSet.create(installedFirstPartyPacks()), () => structuralLoadPath(model));
  return {
    said: path.problems.filter((p) => p.includes("no beam under")),
    live: Object.fromEntries(path.beams.map((b) => [b.id, Math.round(to(b.uniformLive, "plf"))])),
  };
}
const beamTo = (elements: Record<string, BimElement>, id: string, start: Vec2, end: Vec2) => {
  const beam = elements[id] as Beam;
  if (beam.placement?.kind !== "line") throw new Error("expected a placed beam");
  elements[id] = { ...beam, start, end, placement: { ...beam.placement, start, end } };
};
const at = (x: number, y: number): Vec2 => ({ x: x * FT, y: y * FT });

it("says nothing when a beam holds each edge", () => {
  expect(read(roof([])).said).toEqual([]);
});

it("names the edge nothing in the load path holds, where the last beam takes that whole bay", () => {
  const between = read(roof(["B3"], (els) => {
    const deck = els["DECK-1"] as Slab, outline = [at(0, 0), at(30, 0), at(30, 25), at(0, 25)];
    if (deck.placement?.kind !== "area") throw new Error("expected a placed deck");
    els["DECK-1"] = { ...deck, outline, placement: { ...deck.placement, outline } };
  }));
  expect(between.said).toEqual([]);
  const past = read(roof(["B3"]));
  expect(past.said).toEqual([
    "DECK-1 runs 25'-0\" past B2 with no beam under that edge, so B2 is given all of that part's load. If a wall or another support holds the edge, B2's real load is less.",
  ]);
  // Half its own bay, then the whole of the next one.
  expect(past.live.B2).toBe((between.live.B2 ?? 0) * 3);
});

it("names both edges of a deck on one beam", () => {
  expect(read(roof(["B1", "B3"])).said).toEqual([expect.stringContaining("runs 25'-0\" past B2"), expect.stringContaining("runs 25'-0\" past B2")]);
});

it("leaves a cantilever up to half the next bay alone, and names a longer one", () => {
  const moved = (y: number) => read(roof([], (els) => beamTo(els, "B3", at(0, y), at(30, y)))).said;
  expect(moved(42)).toEqual([]);
  expect(moved(40)).toEqual([expect.stringContaining("runs 10'-0\" past B3")]);
  // One beam has no next bay to balance it.
  const one = (y: number) => read(roof(["B2", "B3"], (els) => beamTo(els, "B1", at(0, y), at(30, y)))).said.map((s) => s.split(" past")[0]);
  expect(one(49.5)).toEqual(["DECK-1 runs 49'-6\""]);
});

it("names an edge only part of which has a beam", () => {
  expect(read(roof([], (els) => beamTo(els, "B3", at(0, 50), at(15, 50)))).said).toEqual([expect.stringContaining("runs 25'-0\" past B2")]);
  // A beam that stops a little short of the deck's side still holds its edge.
  expect(read(roof([], (els) => beamTo(els, "B3", at(0.5, 50), at(29.5, 50)))).said).toEqual([]);
});

it("reads a beam cut short of the deck's side the same whichever way the deck spans", () => {
  const spans = (turn: (p: Vec2) => Vec2, spanDirectionDeg: number) => deckSpans(
    { outline: [at(0, 0), at(30, 0), at(30, 50), at(0, 50)].map(turn), spanDirectionDeg },
    [0, 25, 50].map((y) => ({ start: turn(at(y === 50 ? 0.5 : 0, y)), end: turn(at(y === 50 ? 29.5 : 30, y)) })),
  );
  for (const read of [spans((p) => p, 90), spans(({ x, y }) => ({ x: y, y: x }), 0)]) {
    expect(read.unsupported).toBe(false);
    expect(read.overhangMm).toBeCloseTo(0, 6);
    expect(read.spanMm).toBeCloseTo(25 * FT, 6);
  }
});
