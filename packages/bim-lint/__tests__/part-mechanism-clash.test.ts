/**
 * @jest-environment node
 *
 * Clash reads a part that moves where its joints put it. A pair of folding
 * leaves lies flat along its track with a duct running clear beside it; half
 * folded, a leaf stands across the duct. Fails before part model schema 3:
 * a part had one drawn position and nothing turned.
 */
import { MeshCache } from "@permitzip/bim-geometry";
import { exampleFoldingLeaves, setPartMeshProvider, withUpgradePolicy } from "@permitzip/bim-kernel";
import { nodeManifoldEngine } from "../../bim-geometry/testing/node-manifold";
import { FT, IN, Model, rulesFired, SUPPLY } from "./fixtures";

beforeAll(async () => {
  setPartMeshProvider(new MeshCache(await nodeManifoldEngine()));
});
afterAll(() => setPartMeshProvider(null));

const small = { shape: "rect", width: 6 * IN, height: 4 * IN } as const;

/** The leaves at (20 ft, 20 ft) on level 1, folded by `fold_q`, with a duct 600 mm to their left (the side they fold toward), 3 ft up. */
function withLeaves(foldQ: number): Model {
  const m = new Model();
  // The peer reads solid programs and parts that move.
  withUpgradePolicy(() => true, () => m.ok({ type: "place_part", partId: "leaves-1", typeId: "folding-leaves", partType: exampleFoldingLeaves(), levelId: "lvl-1", position: { x: 20 * FT, y: 20 * FT }, mark: "FP-1", values: { fold_q: foldQ } }));
  m.duct("sa", SUPPLY, [[20 - 1, 20 + 600 / FT], [20 + 9, 20 + 600 / FT]], 3, small, "lvl-1");
  return m;
}

describe("part-mechanism-clash", () => {
  it("flat along the track, the duct beside the leaves is clear", () => {
    expect(rulesFired(withLeaves(0).head, []).get("clash-hard") ?? []).toEqual([]);
  });

  it("half folded, a leaf stands across the duct", () => {
    const hits = rulesFired(withLeaves(0.5).head, []).get("clash-hard") ?? [];
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.join("\n")).toMatch(/FP-1/);
  });

  it("flat, the duct is still in the way of the fold: the travel's swept space is worked out from the leaves", () => {
    // No envelope is drawn on the type. Its travel position sweeps fold_q, and the kernel boxes what the leaves pass through.
    const hits = rulesFired(withLeaves(0).head, []).get("clearance-intrusion") ?? [];
    expect(hits.join("\n")).toMatch(/into FP-1's folding travel/);
  });

  it("fully folded, the leaves stand at the pivot, across the near end of the duct", () => {
    expect((rulesFired(withLeaves(1).head, []).get("clash-hard") ?? []).length).toBeGreaterThan(0);
  });
});
