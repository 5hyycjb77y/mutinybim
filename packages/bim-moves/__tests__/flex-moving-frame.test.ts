// SPDX-License-Identifier: Apache-2.0
import { MOVING_FLEX_PRESETS as presets, movingFlexAnchors, movingFlexEnvelope, proveMovingFlex } from "../src/geometry/flex-moving-frame";
import { checkMovingFlexWitness, sealMovingFlex, type MovingFlexAnswer, type MovingFlexFixture } from "../src/geometry/flex-moving-frame-witness";
import { tierFixture } from "../src/geometry/tier-pave-templates";

const solve = (f: MovingFlexFixture = presets.met) => proveMovingFlex(f);
const force = { stiffnessNPerM: [100, 101], restM: 1, bandN: [-1, 204] } as const;

describe("synthetic M146 moving canopy", () => {
  test.each(Object.keys(presets) as (keyof typeof presets)[])("reader accepts %s after JSON round trip", key => {
    expect(checkMovingFlexWitness(JSON.parse(JSON.stringify(solve(presets[key]))))).toBe(true);
  });
  test("pins five actual driver intervals but not an unmodeled canopy", () => {
    const tier = tierFixture("M146");
    expect(tier.drivers.map(d => d.range)).toEqual(presets.met.drivers);
    expect(tier.bodies.map(b => b.id)).toEqual(["rigid cabin"]);
  });
  test("closed form at wheel 360°, ring 60°, tilt 6°, extension 2 m, screw 720°", () => {
    const [a, b] = movingFlexAnchors([[360,360], [60,60], [6,6], [2,2], [720,720]]);
    const tilt = Math.PI / 30, yaw = Math.PI / 6, x = Math.PI / 2;
    const rho = 2 * Math.cos(tilt) + 0.02 * Math.sin(tilt);
    const expected = [x + rho * Math.cos(yaw), rho * Math.sin(yaw), 1.5 - 2 * Math.sin(tilt) + 0.02 * Math.cos(tilt)];
    expect(a[0][0]).toBeLessThanOrEqual(x);
    expect(a[0][1]).toBeGreaterThanOrEqual(x);
    b.forEach(([lo, hi], i) => {
      expect(lo - 1e-14).toBeLessThanOrEqual(expected[i]!);
      expect(hi + 1e-14).toBeGreaterThanOrEqual(expected[i]!);
      expect(hi - lo).toBeLessThan(1e-11);
    });
  });
  test("stroke short names an actual corner; overlap has no physical hit witness", () => {
    expect(solve(presets.short)).toMatchObject({ verdict: "Clear", verified: null });
    expect(solve(presets.short).rows[2]).toMatchObject({ grade: "short", edge: "high" });
    expect(solve(presets.unknown)).toMatchObject({ verdict: "Not proven", verified: null });
    expect(solve(presets.unknown).rows[0]).toMatchObject({ grade: "not proven", band: null, edge: null });
  });
  test("optional declared linear force spans positive, zero, and negative with named rows", () => {
    const r = solve({ ...presets.met, force });
    expect(r.rows.slice(3).map(x => x.grade)).toEqual(["met", "met"]);
    expect(checkMovingFlexWitness(r)).toBe(true);
    const q = solve({ ...presets.met, force: { ...force, bandN: [-10, 199] } });
    expect(q.rows[4]).toMatchObject({ grade: "short", edge: "high" });
    expect(checkMovingFlexWitness(q)).toBe(true);
  });
  test("obstacle can intersect mid-travel though both fixed endpoint envelopes clear", () => {
    const base = { ...presets.met, obstacle: [[1.9,2.0], [-0.02,0.02], [1.48,1.52]] } as const;
    const f = { ...base, drivers: [[0,720],[0,0],[0,0],[1,1],[0,0]] } as const;
    for (const v of [0, 720]) {
      expect(solve({ ...f, drivers: [[v,v], f.drivers[1], f.drivers[2], f.drivers[3], f.drivers[4]] }).verdict).toBe("Clear");
    }
    expect(solve(f).verdict).toBe("Not proven");
  });
  test("force band handles both tension and compression; allowance cannot shrink an envelope", () => {
    const f = { ...presets.met, force: { ...force, restM: 2, bandN: [-102, 102] } } as const;
    const r = solve(f);
    expect(r.rows[3]!.band![0]).toBeLessThan(-101);
    expect(r.rows[4]!.band![1]).toBeGreaterThan(101);
    expect(checkMovingFlexWitness(r)).toBe(true);
    const [a, b] = movingFlexAnchors(f.drivers);
    expect(() => movingFlexEnvelope(a, b, -0.1)).toThrow(RangeError);
    expect(() => movingFlexEnvelope(a, b, NaN)).toThrow(RangeError);
  });
  test("proof keeps its old saved fixture when authoring sliders change", () => {
    const f = JSON.parse(JSON.stringify(presets.met));
    const old = solve(f); f.strokeM[1] = 2.5;
    expect(old.fixture.strokeM[1]).toBe(3.1);
    expect(solve(f).declaredDigest).not.toBe(old.declaredDigest);
    expect(checkMovingFlexWitness(old)).toBe(true);
  });
});

// Mutate a checked receipt, recompute both hashes, then insist that the
// independent reader reject it on substance, not because its bytes changed.
type Draft = {
  [P in keyof MovingFlexAnswer]: MovingFlexAnswer[P] extends readonly unknown[] ? unknown[] : unknown;
};
type Mutable = Record<string, any>; // Adversarial test data is intentionally schema-invalid.

const tamper: [string, (a: Mutable) => void, MovingFlexFixture?][] = [
  ["schema", a => { a.schema = "mutiny.spatial/1"; }],
  ["model", a => { a.model = "actual-canopy"; }],
  ["requested range shortened", a => { a.requested[0][1] = 719; }],
  ["verified range shortened", a => { a.verified[0][1] = 719; }],
  ["envelope x shaved", a => { a.envelopeM[0][1] = 4; }],
  ["envelope y shaved", a => { a.envelopeM[1][0] = -1; }],
  ["envelope z shaved", a => { a.envelopeM[2][1] = 1.7; }],
  ["allowance silently enlarged", a => { a.fixture.allowanceM = 1; }],
  ["replace obstacle", a => { a.fixture.obstacle = [[0,1],[0,1],[1.4,1.5]]; }],
  ["slip past declared stroke", a => { a.fixture.strokeM[1] = 2.5; a.rows[2].limit = 2.5; }],
  ["strict clearance relabelled inclusive", a => { a.rows[0].relation = ">="; }],
  ["fabricated minimum band", a => { a.rows[1].band = [2, 3.1]; }],
  ["fabricated clearance margin", a => { a.rows[0].band = [10, 11]; }],
  ["reversed short corner", a => { a.rows[2].edge = "low"; }, presets.short],
  ["short made met at same limit", a => { a.rows[2].grade = "met"; a.rows[2].edge = null; }, presets.short],
  ["invent contact", a => { a.verdict = "Blocked"; }, presets.unknown],
  ["claim overlap is clear", a => { a.verdict = "Clear"; }, presets.unknown],
  ["attach value to unproved row", a => { a.rows[0].band = [0, 0]; }, presets.unknown],
  ["hide declared force row", a => { a.rows.pop(); }, { ...presets.met, force }],
  ["alter stiffness at same declared answer", a => { a.fixture.force.stiffnessNPerM = [300, 310]; }, { ...presets.met, force }],
  ["reckless pose rebind", a => { a.fixture.anchorBoxes = a.envelopeM; }],
  ["lying stop", a => { a.stop = null; }, presets.unknown],
];
test.each(tamper.map(([label, mutate, fixture]) => [label, mutate, fixture ?? presets.met] as const))("rejects recomputed receipt: %s", (_, mutate, fixture) => {
  const original = solve(fixture);
  const answer: Draft = JSON.parse(JSON.stringify(original));
  delete (answer as Record<string,unknown>).declaredDigest;
  delete (answer as Record<string,unknown>).storedDigest;
  mutate(answer as Mutable);
  const recomputed = sealMovingFlex(answer as unknown as MovingFlexAnswer);
  expect(checkMovingFlexWitness(recomputed)).toBe(false);
});
