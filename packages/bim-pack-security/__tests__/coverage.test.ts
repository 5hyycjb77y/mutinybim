/** @jest-environment node */
import { asRevision, DEFAULT_SETTINGS } from "@permitzip/bim-kernel";
import { PACK_READ_POINT, PackSet } from "@permitzip/bim-pack";
import { coverageSummary, SECURITY_PACK, type CoverageScene, type MovingLeafSweepProvider } from "@permitzip/bim-pack-security";

const observer = { id: "alpha", positionM: [0, 0, 0], direction: [0, 0, 2], halfAngleDeg: 30, rangeM: 4 } as const;
const cube = {
  observers: [observer], samplesM: [[0, 0, 2], [0, 0, 4]], obstructionsM: [], requiredFraction: 1,
} as const satisfies CoverageScene;
const volume = { min: [-1, -1, 1], max: [1, 1, 1.5] } as const;

test("evaluates the full 3D aim, range, and inclusive segment/solid intersection", () => {
  expect(coverageSummary(cube)).toEqual({
    samples: 2, observers: 1, obstructionModel: "static", coveredSamples: 2, coveredFraction: 1,
    nominal: "pass", nMinusOne: "fail",
  });
  expect(coverageSummary({ ...cube, samplesM: [[2, 0, 0], [0, 0, -2], [0, 0, 4.1]] }).coveredSamples).toBe(0);
  expect(coverageSummary({ ...cube, obstructionsM: [volume] }).coveredSamples).toBe(0);
  const disjoint = { min: [2, -1, 1], max: [3, 1, 2] } as const;
  expect(coverageSummary({ ...cube, obstructionsM: [disjoint] }).coveredSamples).toBe(2);
  const touching = { min: [0, 0, 2], max: [1, 1, 3] } as const;
  expect(coverageSummary({ ...cube, obstructionsM: [touching] }).coveredSamples).toBe(0);
});

test("N−1 evaluates each single observer loss against the aggregate fraction", () => {
  // Each observer in this abstract fixture sees half. Removing either still meets a one-half target.
  const split: CoverageScene = {
    ...cube, observers: [observer, { ...observer, id: "beta", direction: [0, 0, -1] }], samplesM: [[0, 0, 2], [0, 0, -2]],
    requiredFraction: 0.5,
  };
  expect(coverageSummary(split)).toMatchObject({ nominal: "pass", nMinusOne: "pass" });
  expect(coverageSummary({ ...split, requiredFraction: 1 })).toMatchObject({ nominal: "pass", nMinusOne: "fail" });
  expect(coverageSummary({ ...cube, observers: [observer, { ...observer, id: "gamma" }] }).nMinusOne).toBe("pass");
});

test("a caller-supplied conservative sweep changes only the aggregate assessment", () => {
  const sweep: MovingLeafSweepProvider = { sweptBoundsM: () => [volume] };
  expect(coverageSummary(cube, sweep)).toEqual({
    samples: 2, observers: 1, obstructionModel: "static_and_swept_bounds", coveredSamples: 0, coveredFraction: 0,
    nominal: "fail", nMinusOne: "fail",
  });
  const malformed = { min: [0, 0, 2], max: [0, 1, 3] } as const;
  expect(() => coverageSummary(cube, { sweptBoundsM: () => [malformed] })).toThrow();
  for (const bad of [{ samplesM: [] }, { requiredFraction: 0 }, { observers: [] }, { observers: [observer, observer] },
    { observers: [{ ...observer, direction: [0, 0, 0] as const }] }]) {
    expect(() => coverageSummary({ ...cube, ...bad })).toThrow();
  }
});

test("the scoped pack read returns counts and refuses malformed geometry", () => {
  const model = { modelId: "synthetic-cube", revision: asRevision(0), elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const read = PackSet.create([SECURITY_PACK]).items(PACK_READ_POINT).find(x => x.id === "security.static_coverage")!;
  expect(read.run(model, cube)).toEqual(coverageSummary(cube));
  expect(read.run(model, { ...cube, samplesM: [[0, Infinity, 2]] })).toEqual({ refused: expect.any(String) });
});
