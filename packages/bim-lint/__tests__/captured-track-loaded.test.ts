// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { captureG5Requirements, solveLoadedYoke, loadedYokeRows, capturedTrackRows, type LoadedYoke } from "../src/geometry/captured-track-loaded";
import { solveGraph } from "../src/geometry/joint-graph";
import { inspectGraph, readGraph, type JointGraph } from "../src/geometry/joint-graph-witness";
import { verifyLoadedYoke } from "../src/geometry/captured-track-loaded-witness";

const x: LoadedYoke = {
  range: [.3, .7], radiusMm: 100,
  guide: { halfWidthMm: 7, endsMm: [0, 115], pinRadiusMm: 5, headRadiusMm: 11,
    unloadedOffsetMm: [-.1,.1], normalLoadN: [30,50], lateralStiffnessNPerMm: [100,120] },
  preloadN: [30,35], rateNPerMm: [.25,.3], strokeMm: [0,105], axialResistanceN: [8,10],
  friction: [.02,.05], maxReturnTorqueNm: 8, maxDepth: 9,
};
const load = (normalLoadN: readonly [number, number]): LoadedYoke => ({ ...x, guide: { ...x.guide, normalLoadN } });
const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
it("captures and returns through the fully loaded request, matching the independent reader", () => {
  const receipt = solveLoadedYoke(x);
  expect(receipt.verdict).toBe("met");
  expect(receipt.verifiedRange).toEqual(x.range);
  expect(verifyLoadedYoke(receipt, x)).toBe(true);
  const b = loadedYokeRows({ ...load([40,40]), preloadN: [30,30], rateNPerMm: [.25,.25],
    axialResistanceN: [10,10], friction: [.05,.05] }, [.5,.5])!;
  // At t=1/2, x=60, y=80. ((30+15-10)*80-2*60)/1000=2.68 Nm.
  expect(b[7]![0]).toBeLessThanOrEqual(2.68);
  expect(b[7]![1]).toBeGreaterThanOrEqual(2.68);
  expect(b[7]![0]).toBeCloseTo(2.68, 12);
  expect(b[7]![1]).toBeCloseTo(2.68, 12);
});
it("witnesses both flank directions, loss of retention, and return stall", () => {
  for (const [v, key] of [
    [load([300,350]), "right-gap"],
    [load([-350,-300]), "left-gap"],
    [{ ...x, guide: { ...x.guide, headRadiusMm: 6.5 } }, "retainer-overlap"],
    [{ ...x, axialResistanceN: [100,120] }, "positive-return"],
  ] as const) {
    const w = solveLoadedYoke(v);
    expect(w.failure).toMatchObject({ row: key });
    expect(w.verifiedRange).toBeNull();
    expect(verifyLoadedYoke(w, v)).toBe(true);
  }
});
it("never upgrades uncertainty to a jam or a safe fit", () => {
  const w = solveLoadedYoke(load([190,210]));
  expect(w.verdict).toBe("not proven");
  expect(w.verifiedRange).toBeNull();
  expect(verifyLoadedYoke(w)).toBe(true);
  expect(capturedTrackRows({ ...x.guide, lateralStiffnessNPerMm: [0,1] }, [20,30])).toBeNull();
});
type Receipt = ReturnType<typeof solveLoadedYoke>;
const rewrites: readonly ((r: Receipt) => unknown)[] = [
  r => ({ ...r, input: { ...x, guide: { ...x.guide, halfWidthMm: 5 } }}),
  r => ({ ...r, input: { ...x, guide: { ...x.guide, pinRadiusMm: 7 } }}),
  r => ({ ...r, input: { ...x, guide: { ...x.guide, headRadiusMm: 1 } }}),
  r => ({ ...r, input: { ...x, guide: { ...x.guide, lateralStiffnessNPerMm: [1,2] } }}),
  r => ({ ...r, input: { ...x, guide: { ...x.guide, unloadedOffsetMm: [2,4] } }}),
  r => ({ ...r, input: load([-500,-400]) }),
  r => ({ ...r, input: { ...x, guide: { ...x.guide, endsMm: [25,50] } }}),
  r => ({ ...r, input: { ...x, radiusMm: 200 } }),
  r => ({ ...r, input: { ...x, friction: [9,10] } }),
  r => ({ ...r, input: { ...x, axialResistanceN: [100,120] } }),
  r => ({ ...r, input: { ...x, preloadN: [1,2], rateNPerMm: [0,0] } }),
  r => ({ ...r, input: { ...x, maxReturnTorqueNm: .01 } }),
  r => ({ ...r, input: { ...x, strokeMm: [0,10] } }),
  r => ({ ...r, cells: [] }),
  r => ({ ...r, cells: [{ range: x.range, bounds: [[1,1]] }] }),
  r => ({ ...r, verifiedRange: [x.range[0], 1] }),
];
it.each(rewrites.map((fn,i) => [i,fn] as const))("rejects rehashed physical tamper %i", (_, edit) => {
  const { digest: _old, storedDigest: _stored, cells, ...head } = edit(solveLoadedYoke(x)) as Receipt;
  const body = { ...head, cells, digest: sha(head) };
  expect(verifyLoadedYoke({ ...body, storedDigest: sha(body) })).toBe(false);
});

it("routes the reusable capture rows through the pinned native G5 solver and reader", () => {
  const guide = x.guide;
  const graph: JointGraph = {
    drivers: [{ id: "chart tangent mm", range: [20,40] }],
    lash: [guide.unloadedOffsetMm, guide.normalLoadN, guide.lateralStiffnessNPerMm],
    joints: [], constraints: [], seed: [], rows: [], bodies: [], pairs: [],
    hooks: { inflate: [], require: captureG5Requirements("pin", guide, { d: 0 }, { lash: 0 }, { lash: 1 }, { lash: 2 }) },
    excludeAdjacent: false, maxDepth: 2, maxLeaves: 8,
  };
  const proof = solveGraph({ graph, motion: { kind: "box" } });
  expect(proof.summary.verdict).toBe("clear");
  expect(readGraph(proof).status).toBe("ok");
  expect(inspectGraph(proof).rows.find(r => r.id === "pin right gap")?.relation).toBe(">");
});
