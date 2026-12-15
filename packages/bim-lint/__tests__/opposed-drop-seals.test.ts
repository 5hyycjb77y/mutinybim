// SPDX-License-Identifier: Apache-2.0
import { solveOpposedDropSeals, readOpposedDropSeals, type DropSealInput } from "../src/geometry/opposed-drop-seals";
import { readGraph } from "../src/geometry/joint-graph-witness";
const a: DropSealInput["seals"][0] = { leadMPerTurn: .002, nutDatumM: .2, shoeFaceFromNutM: .01, reactionPlaneM: .211,
  stopTravelM: [0,.006], compressionM: [.002,.004], maxConstitutiveCompressionM: .006,
  linearNPerM: [3000,4000], quadraticNPerM2: [150000,160000], forceN: [5,20] };
const b: DropSealInput["seals"][1] = { ...a, leadMPerTurn: .0015, nutDatumM: -.2, shoeFaceFromNutM: -.01,
  reactionPlaneM: -.2105, compressionM: [.002,.003] };
const x: DropSealInput = { angleDeg: [720,756], seals: [a,b], maxDepth: 6 };
it("proves opposed unequal lead compression and preload using the native graph", () => {
  const proof = solveOpposedDropSeals(x);
  const result = readOpposedDropSeals(x, proof);
  expect(result?.summary.verdict).toBe("clear");
  expect(proof.request.graph.joints.filter(j => j.kind === "H").map(j => j.lead)).toEqual([.002,-.0015]);
  const bound = result?.rows.find(r => r.id === "B preload N min")?.achieved;
  // 0.0025 m at 720° and 0.00265 m at 756° with independent k1 and k2.
  expect(bound?.[0]).toBeCloseTo(8.4375, 9);
  expect(bound?.[1]).toBeCloseTo(11.7236, 9);
});
it("reports the failing A preload, and withholds an unresolved B or A value past the prefix", () => {
  const short: DropSealInput = { ...x, seals: [{ ...a, forceN: [100,150] },b] };
  const uncertain: DropSealInput = { ...x, maxDepth: 0, seals: [{ ...a, forceN: [12,14] },b] };
  const s = readOpposedDropSeals(short, solveOpposedDropSeals(short));
  expect(s?.summary).toMatchObject({ verdict: "blocked", failure: "A preload N min", verified: null });
  expect(s?.rows.every(row => row.achieved === null)).toBe(true);
  const u = readOpposedDropSeals(uncertain, solveOpposedDropSeals(uncertain));
  expect(u?.summary).toMatchObject({ verdict: "not_proven", verified: null });
  expect(u?.rows.every(row => row.achieved === null)).toBe(true);
});
it("pins the declaration and rejects tampered native geometry or preload with the native reader", () => {
  const proof = solveOpposedDropSeals(x);
  const changed: DropSealInput = { ...x, seals: [a, { ...b, reactionPlaneM: -.214 }] };
  expect(readOpposedDropSeals(x, solveOpposedDropSeals(changed))).toBeNull();
  const g = proof.request.graph;
  const opposed = { ...proof, request: { ...proof.request, graph: { ...g, joints: g.joints.map((j,i) => i === 2 ? { ...j, lead: .0015 } : j) } } };
  expect(readGraph(opposed).status).not.toBe("ok");
  const preload = { ...proof, request: { ...proof.request, graph: { ...g, lash: g.lash!.map((v,i) => i === 0 ? [0,0] as const : v) } } };
  expect(readGraph(preload).status).not.toBe("ok");
});
