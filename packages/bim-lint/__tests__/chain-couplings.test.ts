/** @jest-environment node */
import { certifyChain, type ChainProof, type PlanarChain } from "../src/geometry/chain";
import { fourBar, fourBarPose } from "../src/geometry/chain-templates";
import { checkChainWitness } from "../src/geometry/chain-witness";

// Fixed-ratio couplings between joint values: Σ ratio · value = offset, degrees for R and
// mm for P. Synthetic mechanisms; every expected value is a closed form.
const R = 60; // pinion pitch radius, mm
const rackPinion = (stops?: { max?: number }): PlanarChain => ({
  ground: "ground", driver: "pinion",
  links: [{ id: "ground" }, { id: "gear" }, { id: "rack", corners: [[-500, -R], [500, -R], [500, -R - 40], [-500, -R - 40]] }],
  joints: [
    { id: "pinion", kind: "R", a: "ground", b: "gear", at: { a: [0, 0], b: [0, 0] } },
    { id: "rack", kind: "P", a: "ground", b: "rack", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0], ...(stops ? { stops } : {}) },
  ],
  // The rack runs under the pinion, so turning it counter-clockwise drives the rack in −x.
  couplings: [{ id: "mesh", terms: [{ joint: "rack", ratio: 1 }, { joint: "pinion", ratio: R * Math.PI / 180 }] }],
});
const rackStart = { gear: { x: 0, y: 0, deg: 0 }, rack: { x: 0, y: 0, deg: 0 } };

const done = (p: ChainProof) => { if (p.state !== "certified") throw new Error(`${p.state}: ${"detail" in p ? p.detail : ""}`); return p; };
const last = (p: ChainProof) => p.segments.at(-1)!;
const contains = (iv: readonly [number, number], x: number, tol = 1e-9) => iv[0] - tol <= x && x <= iv[1] + tol;

describe("couplings between joints", () => {
  it("a rack and pinion: 90° of pinion drives the rack exactly −r·π/2, and the checker agrees", () => {
    const ch = rackPinion(), p = done(certifyChain(ch, { from: 0, to: 90, start: rackStart }));
    expect(contains(last(p).joints.rack!, -R * Math.PI / 2)).toBe(true);
    for (const s of p.segments) {
      // The rack's travel over each segment is the ratio times the pinion's, as an enclosure.
      expect(contains(s.joints.rack!, -R * Math.PI / 180 * s.to, 1e-6) || contains(s.joints.rack!, -R * Math.PI / 180 * s.from, 1e-6)).toBe(true);
    }
    expect(checkChainWitness(ch, { from: 0, to: 90 }, p.segments)).toMatchObject({ ok: true, to: 90 });
  });

  it("a stop on the coupled rack halts the pinion where the rack would reach it", () => {
    const ch = rackPinion({ max: 1e9 });
    const stopped: PlanarChain = { ...ch, joints: ch.joints.map((j) => (j.id === "rack" ? { ...j, stops: { min: -50 } } : j)) };
    const p = certifyChain(stopped, { from: 0, to: 90, start: rackStart });
    expect(p).toMatchObject({ state: "not-proven", reason: "end-stop" });
    if (p.state !== "not-proven") throw new Error();
    const atStop = 50 / (R * Math.PI / 180); // 47.746°
    expect(p.certifiedTo).toBeLessThanOrEqual(atStop);
    expect(p.certifiedTo).toBeGreaterThan(atStop - 0.01);
    expect(checkChainWitness(stopped, { from: 0, to: 90 }, p.segments)).toMatchObject({ ok: true });
  });

  it("an external spur pair, 18 and 45 teeth: 150° on the pinion turns the wheel −60°", () => {
    const ch: PlanarChain = {
      ground: "ground", driver: "g1",
      links: [{ id: "ground" }, { id: "p1" }, { id: "p2" }],
      joints: [
        { id: "g1", kind: "R", a: "ground", b: "p1", at: { a: [0, 0], b: [0, 0] } },
        { id: "g2", kind: "R", a: "ground", b: "p2", at: { a: [157.5, 0], b: [0, 0] } },
      ],
      couplings: [{ id: "mesh", terms: [{ joint: "g1", ratio: 18 }, { joint: "g2", ratio: 45 }] }],
    };
    const p = done(certifyChain(ch, { from: 0, to: 150, start: { p1: { x: 0, y: 0, deg: 0 }, p2: { x: 157.5, y: 0, deg: 0 } } }));
    expect(contains(last(p).joints.g2!, -60)).toBe(true);
    expect(checkChainWitness(ch, { from: 0, to: 150 }, p.segments)).toMatchObject({ ok: true, to: 150 });
  });

  it("a pinion driving the crank of a four-bar: the rocker follows the closed form at the geared angle", () => {
    const D = { ground: 400, crank: 100, coupler: 400, rocker: 300 }, fb = fourBar(D);
    // Pinion (20 teeth) at (−150, 0) meshes the crank's wheel (40 teeth): crank = −pinion / 2.
    const ch: PlanarChain = { ...fb.chain, driver: "pin",
      links: [...fb.chain.links, { id: "pinion" }],
      joints: [...fb.chain.joints, { id: "pin", kind: "R", a: "ground", b: "pinion", at: { a: [-150, 0], b: [0, 0] } }],
      couplings: [{ id: "mesh", terms: [{ joint: "pin", ratio: 20 }, { joint: "input", ratio: 40 }] }] };
    const p = done(certifyChain(ch, { from: 0, to: -360, start: { ...fb.start, pinion: { x: -150, y: 0, deg: 0 } } }));
    const end = last(p);
    expect(contains(end.joints.input!, 180)).toBe(true);
    const at = fourBarPose(D, 180);
    expect(contains(end.poses.rocker!.deg, at.rockerDeg, 1e-6)).toBe(true);
    expect(checkChainWitness(ch, { from: 0, to: -360 }, p.segments)).toMatchObject({ ok: true, to: -360 });
  });

  it("many turns: two geared 400 mm arms over twelve turns, and the checker still agrees", () => {
    // After 12 turns φ is about 75 rad; slack on a stored angle swings a long arm's tip
    // further than slack on its own box, and the checker carries that through the arm.
    const bar = [[0, -20], [400, -20], [400, 20], [0, 20]] as const;
    const ch: PlanarChain = {
      ground: "bowl", driver: "left",
      links: [{ id: "bowl" }, { id: "l", corners: bar.map((p) => [p[0], p[1]] as const) }, { id: "r", corners: bar.map((p) => [p[0], p[1]] as const) }],
      joints: [
        { id: "left", kind: "R", a: "bowl", b: "l", at: { a: [0, 0], b: [0, 0] } },
        { id: "right", kind: "R", a: "bowl", b: "r", at: { a: [500, 0], b: [0, 0] } },
      ],
      couplings: [{ id: "mesh", terms: [{ joint: "left", ratio: 49 }, { joint: "right", ratio: 51 }] }],
    };
    const p = done(certifyChain(ch, { from: 0, to: 4320, start: { l: { x: 0, y: 0, deg: 0 }, r: { x: 500, y: 0, deg: 0 } } }));
    expect(contains(last(p).joints.right!, -4320 * 49 / 51, 1e-6)).toBe(true);
    expect(checkChainWitness(ch, { from: 0, to: 4320 }, p.segments)).toMatchObject({ ok: true, to: 4320 });
  });

  it("the checker refuses a proof replayed against a different ratio", () => {
    const ch = rackPinion(), p = done(certifyChain(ch, { from: 0, to: 90, start: rackStart }));
    const other: PlanarChain = { ...ch, couplings: [{ id: "mesh", terms: [{ joint: "rack", ratio: 1 }, { joint: "pinion", ratio: 1.001 * R * Math.PI / 180 }] }] };
    expect(checkChainWitness(other, { from: 0, to: 90 }, p.segments)).toMatchObject({ ok: false });
    const dropped: PlanarChain = { ...ch, couplings: [] };
    expect(checkChainWitness(dropped, { from: 0, to: 90 }, p.segments)).toEqual({ ok: false, segment: -1, reason: "bad-input" });
  });

  it("refuses couplings that don't make a one-input chain or name no joint", () => {
    const ch = rackPinion();
    const run = { from: 0, to: 90, start: rackStart };
    expect(certifyChain({ ...ch, couplings: [] }, run)).toMatchObject({ state: "not-proven", reason: "not-square" });
    expect(certifyChain({ ...ch, couplings: [{ id: "x", terms: [{ joint: "nope", ratio: 1 }] }] }, run)).toMatchObject({ state: "not-proven", reason: "not-square" });
    expect(certifyChain({ ...ch, couplings: [{ id: "x", terms: [{ joint: "rack", ratio: 0 }, { joint: "pinion", ratio: 1 }] }] }, run)).toMatchObject({ reason: "not-square" });
  });
});
